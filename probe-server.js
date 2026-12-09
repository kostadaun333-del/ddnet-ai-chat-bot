'use strict';

// Finds live vanilla DDNet servers from the official master and probes the bot
// against a few of them, one at a time, to prove the handshake works.
const teeworlds = require('teeworlds');

const PROBE_MS = 12000;

function normalizeAddress(entry)
{
	const clean = String(entry || '').replace(/^tw-0\.[67]\+udp:\/\//, '');
	return /^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(clean) ? clean : null;
}

async function pickServers()
{
	const res = await fetch('https://master1.ddnet.org/ddnet/15/servers.json');
	const data = await res.json();
	const out = [];
	for(const s of data.servers || [])
	{
		const info = s.info || {};
		if(info.passworded || info.requires_login)
			continue;
		const clients = Array.isArray(info.clients) ? info.clients.length : Number(info.clients) || 0;
		if(clients < 3)
			continue;
		const type = String(info.game_type || info.gametype || '');
		if(!/DDNet|DDrace|Block|Race/i.test(type))
			continue;
		const addr = (s.addresses || []).map(normalizeAddress).find(Boolean);
		if(!addr)
			continue;
		out.push({addr, clients, map: info.map && info.map.name ? info.map.name : '?', type});
	}
	out.sort((a, b) => b.clients - a.clients);
	return out;
}

function probe(address, nick)
{
	return new Promise(resolve => {
		const [host, port] = address.split(':');
		let done = false;
		const client = new teeworlds.Client(host, Number(port), nick, '');
		const finish = result => {
			if(done)
				return;
			done = true;
			clearTimeout(timer);
			try { Promise.resolve(client.Disconnect()).catch(() => {}); } catch(err) { /* gone */ }
			resolve(result);
		};
		const timer = setTimeout(() => finish({address, ok: false, reason: 'timeout ' + PROBE_MS + 'ms'}), PROBE_MS);
		client.on('connected', () => finish({address, ok: true, reason: 'connected'}));
		client.on('error', err => finish({address, ok: false, reason: 'error: ' + (err && err.message ? err.message : err)}));
		client.on('disconnect', reason => finish({address, ok: false, reason: 'disconnect: ' + (reason || 'no reason')}));
		try { client.connect(); } catch(err) { finish({address, ok: false, reason: 'connect threw: ' + err.message}); }
	});
}

(async () => {
	const servers = await pickServers();
	console.log('candidates: ' + servers.length);
	for(const s of servers.slice(0, 12))
		console.log('  ' + s.addr + '  c=' + s.clients + '  map=' + s.map + '  type=' + s.type);
	console.log('--- probing ---');
	const results = [];
	for(const s of servers.slice(0, 8))
	{
		const result = await probe(s.addr, 'ollie probe');
		console.log((result.ok ? 'OK   ' : 'FAIL ') + result.address + ' — ' + result.reason);
		results.push(result);
		if(results.filter(r => r.ok).length >= 3)
			break;
	}
	console.log('connected servers: ' + results.filter(r => r.ok).length);
	process.exit(0);
})().catch(err => {
	console.error('fatal: ' + err.message);
	process.exit(1);
});
