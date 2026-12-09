'use strict';

const fs = require('fs');
const path = require('path');

const DEFAULTS = {
	apiBase: 'https://generativelanguage.googleapis.com/v1beta/openai',
	apiKey: '',
	model: 'gemini-flash-lite-latest',
	systemPrompt: 'Ты дружелюбный игрок в чате DDNet. Отвечай коротко, одной фразой, до 160 символов, на языке собеседника. Без эмодзи, без markdown, без пояснений.',
	// Reasoning models (gpt-oss, qwen3) spend tokens on hidden thinking first,
	// so a low cap leaves content empty. 300 keeps short answers cheap and safe.
	maxTokens: 300,
	maxReplyChars: 200,
	temperature: 0.9,
	nick: 'AI Chat',
	clan: '',
	servers: [],
	replyMode: 'all',
	prefix: '!ai',
	cooldownMs: 4000,
	replyDelayMs: 1500,
	mentionNames: '',
	ignoreWords: 'joined,left,entered,muted,not permitted,version,visit,rules,welcome,spectator,connecting,disconnected',
};

// Writable directory: next to the exe when packaged, project root otherwise.
function dataDir()
{
	if(process.pkg)
		return path.dirname(process.execPath);
	return path.join(__dirname, '..');
}

function configPath()
{
	return path.join(dataDir(), 'config.json');
}

function sanitize(raw)
{
	const out = Object.assign({}, DEFAULTS);
	if(raw && typeof raw === 'object')
	{
		for(const key of Object.keys(DEFAULTS))
		{
			if(!(key in raw))
				continue;
			const def = DEFAULTS[key];
			const val = raw[key];
			if(typeof def === 'number')
			{
				const num = Number(val);
				if(Number.isFinite(num))
					out[key] = num;
			}
			else if(Array.isArray(def))
			{
				if(Array.isArray(val))
					out[key] = val;
			}
			else if(typeof val === 'string')
			{
				out[key] = val;
			}
		}
	}
	out.maxTokens = Math.min(Math.max(Math.round(out.maxTokens), 16), 1024);
	out.maxReplyChars = Math.min(Math.max(Math.round(out.maxReplyChars), 20), 256);
	out.temperature = Math.min(Math.max(out.temperature, 0), 2);
	out.cooldownMs = Math.min(Math.max(Math.round(out.cooldownMs), 0), 600000);
	out.replyDelayMs = Math.min(Math.max(Math.round(out.replyDelayMs), 0), 60000);
	if(!['all', 'mention', 'prefix', 'off'].includes(out.replyMode))
		out.replyMode = 'all';
	out.servers = normalizeServers(out.servers);
	return out;
}

// Accepts "ip:port", "ip" (defaults to 8303) and "tw-0.6+udp://ip:port".
function normalizeServers(list)
{
	const out = [];
	for(const entry of Array.isArray(list) ? list : [])
	{
		const addr = parseServer(entry);
		if(addr && !out.some(s => s.host === addr.host && s.port === addr.port))
			out.push(addr);
	}
	return out;
}

function parseServer(entry)
{
	if(typeof entry === 'string')
	{
		const clean = entry.trim().replace(/^tw-0\.[67]\+udp:\/\//, '');
		if(!clean)
			return null;
		const v6 = clean.match(/^\[(.*)\]:(\d+)$/);
		if(v6)
		{
			const port = Number(v6[2]);
			if(Number.isInteger(port) && port > 0 && port < 65536)
				return {host: v6[1], port};
			return null;
		}
		const idx = clean.lastIndexOf(':');
		const host = idx > 0 ? clean.slice(0, idx) : clean;
		const port = idx > 0 ? Number(clean.slice(idx + 1)) : 8303;
		if(!host)
			return null;
		if(!Number.isInteger(port) || port <= 0 || port >= 65536)
			return null;
		return {host, port};
	}
	if(entry && typeof entry === 'object')
	{
		const host = String(entry.host || '').trim();
		const port = Number(entry.port) || 8303;
		if(!host || port <= 0 || port >= 65536)
			return null;
		return {host, port};
	}
	return null;
}

function load()
{
	try
	{
		const raw = fs.readFileSync(configPath(), 'utf8');
		return sanitize(JSON.parse(raw));
	}
	catch(err)
	{
		if(err.code !== 'ENOENT')
			process.stderr.write('[config] cannot read config.json: ' + err.message + '\n');
		return sanitize(null);
	}
}

function save(config)
{
	const clean = sanitize(config);
	fs.writeFileSync(configPath(), JSON.stringify(clean, null, 2), 'utf8');
	return clean;
}

module.exports = {DEFAULTS, load, save, sanitize, parseServer, configPath, dataDir};
