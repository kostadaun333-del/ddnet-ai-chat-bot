const dns = require('dns');
'use strict';

const teeworlds = require('teeworlds');
const {parseServer} = require('./config');

const MAX_LOG_LINES = 400;
const MAX_QUEUE = 20;
const MAX_HISTORY = 12;
const API_TIMEOUT_MS = 30000;

// Chat lines wrapped in markdown noise look broken in game, so strip it.
function sanitizeReply(text, maxChars)
{
	let out = String(text || '');
	out = out.replace(/```[\s\S]*?```/g, ' ');
	out = out.replace(/[*`#>_~]/g, '');
	out = out.replace(/[\r\n\t]+/g, ' ');
	out = out.replace(/\s{2,}/g, ' ').trim();
	out = out.replace(/^["'В«]+|["'В»]+$/g, '');
	const chars = Array.from(out);
	if(chars.length > maxChars)
		out = chars.slice(0, Math.max(1, maxChars - 3)).join('').trimEnd() + '...';
	return out;
}

class BotManager
{
	constructor()
	{
		this.config = null;
		this.running = false;
		this.clients = [];
		this.queue = [];
		this.processing = false;
		this.logs = [];
		this.logSeq = 0;
		this.stats = {replies: 0, errors: 0, sent: 0};
		this.lastReplyAt = new Map();
		this.history = [];
		this.stopped = false;
	}

	log(level, text)
	{
		const line = {
			seq: ++this.logSeq,
			t: new Date().toISOString(),
			level,
			text: String(text),
		};
		this.logs.push(line);
		if(this.logs.length > MAX_LOG_LINES)
			this.logs.splice(0, this.logs.length - MAX_LOG_LINES);
	}

	logsSince(seq)
	{
		const since = Number(seq) || 0;
		return this.logs.filter(line => line.seq > since);
	}

	status()
	{
		return {
			running: this.running,
			stats: this.stats,
			queue: this.queue.length,
			servers: this.clients.map(entry => ({
				label: entry.label,
				connected: !!entry.connected,
				reconnects: entry.reconnects,
			})),
		};
	}

	start(config)
	{
		this.stop(true);
		this.config = config;
		this.stopped = false;
		this.stats = {replies: 0, errors: 0, sent: 0};
		this.history = [];
		this.clients = [];

		if(!config.apiKey)
		{
			this.log('error', 'РќРµ СѓРєР°Р·Р°РЅ API key вЂ” РѕС‚РєСЂРѕР№ РІРєР»Р°РґРєСѓ В«РџРѕРґРєР»СЋС‡РµРЅРёРµВ» Рё РІСЃС‚Р°РІСЊ РєР»СЋС‡.');
			return {ok: false, error: 'РќРµ СѓРєР°Р·Р°РЅ API key'};
		}
		if(!config.model)
		{
			this.log('error', 'РќРµ СѓРєР°Р·Р°РЅР° РјРѕРґРµР»СЊ.');
			return {ok: false, error: 'РќРµ СѓРєР°Р·Р°РЅР° РјРѕРґРµР»СЊ'};
		}
		const servers = (config.servers || []).map(parseServer).filter(Boolean);
		if(servers.length === 0)
		{
			this.log('error', 'РЎРїРёСЃРѕРє СЃРµСЂРІРµСЂРѕРІ РїСѓСЃС‚ вЂ” РґРѕР±Р°РІСЊ С…РѕС‚СЏ Р±С‹ РѕРґРёРЅ Р°РґСЂРµСЃ ip:port.');
			return {ok: false, error: 'РЎРїРёСЃРѕРє СЃРµСЂРІРµСЂРѕРІ РїСѓСЃС‚'};
		}

		this.running = true;
		this.log('info', 'Р—Р°РїСѓСЃРє: ' + servers.length + ' СЃРµСЂРІРµСЂ(РѕРІ), РЅРёРє В«' + config.nick + 'В»');
		for(const server of servers)
			this.connectTo(server);
		return {ok: true};
	}

	stop(quiet)
	{
		this.stopped = true;
		this.running = false;
		this.queue = [];
		for(const entry of this.clients)
		{
			if(entry.retryTimer)
			{
				clearTimeout(entry.retryTimer);
				entry.retryTimer = null;
			}
			try
			{
				if(entry.client)
					Promise.resolve(entry.client.Disconnect()).catch(() => {});
			}
			catch(err)
			{
				// already gone
			}
		}
		const had = this.clients.length;
		this.clients = [];
		if(!quiet && had > 0)
			this.log('info', 'РћСЃС‚Р°РЅРѕРІР»РµРЅРѕ.');
	}

	async connectTo(server)
	{
		const label = server.host + ':' + server.port;
		const entry = {
			label,
			server,
			client: null,
			connected: false,
			reconnects: 0,
			retryTimer: null,
			chatIgnore: false,
		};
		this.clients.push(entry);

		// The library resolves domains asynchronously inside connect() and races
		// its own socket setup, so resolution has to happen here first.
		let host = server.host;
		if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(host))
		{
			try
			{
				host = (await dns.promises.lookup(host, {family: 4})).address;
			}
			catch(err)
			{
				this.log('error', label + ': РЅРµ СѓРґР°Р»РѕСЃСЊ СЂР°Р·СЂРµС€РёС‚СЊ Р°РґСЂРµСЃ вЂ” ' + err.message);
				return;
			}
		}

		let client;
		try
		{
			client = new teeworlds.Client(host, server.port, this.config.nick, this.config.clan || '');
		}
		catch(err)
		{
			this.log('error', label + ': РЅРµ СѓРґР°Р»РѕСЃСЊ СЃРѕР·РґР°С‚СЊ РєР»РёРµРЅС‚Р° вЂ” ' + err.message);
			return;
		}
		entry.client = client;

		client.on('connected', () => {
			entry.connected = true;
			entry.reconnects = 0;
			this.log('ok', 'РџРѕРґРєР»СЋС‡С‘РЅ Рє ' + label);
		});

		client.on('disconnect', reason => {
			entry.connected = false;
			if(this.stopped)
				return;
			this.log('warn', label + ': РѕС‚РєР»СЋС‡С‘РЅ (' + (reason || 'Р±РµР· РїСЂРёС‡РёРЅС‹') + ')');
			this.scheduleReconnect(entry);
		});

		client.on('error', err => {
			this.log('error', label + ': ' + (err && err.message ? err.message : String(err)));
		});

		client.on('message', message => {
			this.handleMessage(entry, message);
		});

		try
		{
			client.connect();
			this.log('info', label + ': РїРѕРґРєР»СЋС‡РµРЅРёРµ...');
		}
		catch(err)
		{
			this.log('error', label + ': ' + err.message);
		}
	}

	scheduleReconnect(entry)
	{
		if(entry.retryTimer || this.stopped)
			return;
		entry.reconnects++;
		if(entry.reconnects > 8)
		{
			this.log('error', entry.label + ': СЃРґР°Р»СЃСЏ РїРѕСЃР»Рµ 8 РїРѕРїС‹С‚РѕРє.');
			return;
		}
		const delay = Math.min(60000, 5000 * entry.reconnects);
		this.log('info', entry.label + ': РїРµСЂРµРїРѕРґРєР»СЋС‡РµРЅРёРµ С‡РµСЂРµР· ' + Math.round(delay / 1000) + ' СЃ');
		entry.retryTimer = setTimeout(() => {
			entry.retryTimer = null;
			if(this.stopped)
				return;
			try
			{
				entry.client.connect();
			}
			catch(err)
			{
				this.log('error', entry.label + ': ' + err.message);
				this.scheduleReconnect(entry);
			}
		}, delay);
		if(entry.retryTimer.unref)
			entry.retryTimer.unref();
	}

	handleMessage(entry, message)
	{
		if(!this.running || this.stopped || !message)
			return;
		const text = typeof message.message === 'string' ? message.message : '';
		if(!text)
			return;
		const sender = message.author && message.author.ClientInfo ? String(message.author.ClientInfo.name || '') : '';
		if(sender && this.config.nick && sender.toLowerCase() === this.config.nick.toLowerCase())
			return; // never answer itself
		if(text.startsWith('/'))
			return;

		const cfg = this.config;
		const lower = text.toLowerCase();
		const ignored = cfg.ignoreWords.split(',').map(w => w.trim().toLowerCase()).filter(Boolean);
		if(ignored.some(word => lower.includes(word)))
			return;

		let prompt = text;
		let forced = false;
		if(cfg.replyMode === 'off')
			return;
		if(cfg.replyMode === 'prefix')
		{
			const prefix = cfg.prefix || '!ai';
			if(!lower.startsWith(prefix.toLowerCase()))
				return;
			prompt = text.slice(prefix.length).trim();
			forced = true;
			if(!prompt)
				prompt = 'РїСЂРёРІРµС‚';
		}
		else if(cfg.replyMode === 'mention')
		{
			const names = [cfg.nick].concat(cfg.mentionNames.split(',').map(n => n.trim())).filter(Boolean);
			const mentioned = names.some(name => lower.includes(name.toLowerCase()));
			if(!mentioned && !text.includes('?'))
				return;
		}

		this.log('chat', '[' + entry.label + '] ' + (sender || 'РєС‚Рѕ-С‚Рѕ') + ': ' + text.slice(0, 200));

		const now = Date.now();
		const last = this.lastReplyAt.get(entry.label) || 0;
		const wait = Math.max(0, last + cfg.cooldownMs - now) + cfg.replyDelayMs;
		this.lastReplyAt.set(entry.label, now + wait);

		if(this.queue.length >= MAX_QUEUE)
			this.queue.shift(); // drop the oldest, keep the bot from spamming after lag
		this.queue.push({entry, sender, prompt, forced, wait});
		this.processQueue();
	}

	async processQueue()
	{
		if(this.processing)
			return;
		this.processing = true;
		try
		{
			while(this.queue.length > 0 && !this.stopped)
			{
				const job = this.queue.shift();
				if(job.wait > 0)
					await new Promise(resolve => setTimeout(resolve, Math.min(job.wait, 60000)));
				if(this.stopped)
					break;
				if(!job.entry.connected)
					continue;
				try
				{
					const reply = await this.askAi(job.sender, job.prompt);
					if(!reply)
						continue;
					await Promise.resolve(job.entry.client.game.Say(reply));
					this.stats.sent++;
					this.stats.replies++;
					this.log('ok', '[' + job.entry.label + '] РѕС‚РїСЂР°РІР»РµРЅРѕ: ' + reply);
				}
				catch(err)
				{
					this.stats.errors++;
					this.log('error', '[' + job.entry.label + '] ' + (err && err.message ? err.message : String(err)));
				}
			}
		}
		finally
		{
			this.processing = false;
		}
	}

	buildMessages(sender, prompt)
	{
		const messages = [{role: 'system', content: this.config.systemPrompt}];
		for(const item of this.history)
			messages.push(item);
		const userText = sender ? sender + ': ' + prompt : prompt;
		messages.push({role: 'user', content: userText});
		return messages;
	}

	remember(userText, reply)
	{
		this.history.push({role: 'user', content: userText});
		this.history.push({role: 'assistant', content: reply});
		while(this.history.length > MAX_HISTORY)
			this.history.splice(0, this.history.length - MAX_HISTORY);
	}

	async askAi(sender, prompt)
	{
		const cfg = this.config;
		const userText = sender ? sender + ': ' + prompt : prompt;
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
		let response;
		try
		{
			response = await fetch(cfg.apiBase.replace(/\/+$/, '') + '/chat/completions', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: 'Bearer ' + cfg.apiKey,
				},
				body: JSON.stringify({
					model: cfg.model,
					messages: this.buildMessages(sender, prompt),
					max_tokens: cfg.maxTokens,
					temperature: cfg.temperature,
				}),
				signal: controller.signal,
			});
		}
		catch(err)
		{
			throw new Error(err.name === 'AbortError' ? 'Р·Р°РїСЂРѕСЃ Рє API РёСЃС‚С‘Рє РїРѕ С‚Р°Р№РјР°СѓС‚Сѓ' : 'СЃРµС‚СЊ: ' + err.message);
		}
		finally
		{
			clearTimeout(timer);
		}

		const body = await response.text();
		if(!response.ok)
		{
			let detail = body.slice(0, 200);
			try
			{
				const parsed = JSON.parse(body);
				if(parsed && parsed.error && parsed.error.message)
					detail = parsed.error.message;
			}
			catch(err)
			{
				// plain text body, keep the snippet
			}
			throw new Error('API ' + response.status + ': ' + detail);
		}

		let parsed;
		try
		{
			parsed = JSON.parse(body);
		}
		catch(err)
		{
			throw new Error('РѕС‚РІРµС‚ API РЅРµ JSON: ' + body.slice(0, 120));
		}
		const choice = parsed && parsed.choices && parsed.choices[0];
		const content = choice && choice.message ? choice.message.content : '';
		if(!content)
			throw new Error('РІ РѕС‚РІРµС‚Рµ РЅРµС‚ С‚РµРєСЃС‚Р°');
		const reply = sanitizeReply(content, cfg.maxReplyChars);
		this.remember(userText, reply);
		return reply;
	}

	async testApi(config)
	{
		const previous = this.config;
		this.config = config;
		try
		{
			const reply = await this.askAi('', 'РћС‚РІРµС‚СЊ РѕРґРЅРёРј СЃР»РѕРІРѕРј: СЂР°Р±РѕС‚Р°РµС‚');
			return {ok: true, reply};
		}
		catch(err)
		{
			return {ok: false, error: err.message};
		}
		finally
		{
			this.config = previous;
		}
	}

	broadcast(text)
	{
		if(!this.running)
			return {ok: false, error: 'Р‘РѕС‚ РЅРµ Р·Р°РїСѓС‰РµРЅ'};
		let sent = 0;
		for(const entry of this.clients)
		{
			if(!entry.connected)
				continue;
			try
			{
				Promise.resolve(entry.client.game.Say(text)).catch(() => {});
				sent++;
			}
			catch(err)
			{
				// ignore a dead socket, the disconnect handler will clean up
			}
		}
		if(sent > 0)
			this.log('ok', 'Р Р°СЃСЃС‹Р»РєР° (' + sent + '): ' + text);
		return {ok: sent > 0, sent};
	}
}

module.exports = {BotManager, sanitizeReply, parseServer};
