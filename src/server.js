'use strict';

const http = require('http');
const {html} = require('./ui');
const configStore = require('./config');

const HOST = '127.0.0.1';
const PORT_FIRST = 8770;
const PORT_LAST = 8785;
const MAX_BODY = 64 * 1024;

function sendJson(res, status, payload)
{
	const body = JSON.stringify(payload);
	res.writeHead(status, {
		'Content-Type': 'application/json; charset=utf-8',
		'Content-Length': Buffer.byteLength(body),
		'Cache-Control': 'no-store',
	});
	res.end(body);
}

function readBody(req)
{
	return new Promise((resolve, reject) => {
		let size = 0;
		const chunks = [];
		req.on('data', chunk => {
			size += chunk.length;
			if(size > MAX_BODY)
			{
				reject(new Error('тело запроса слишком большое'));
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on('end', () => {
			if(chunks.length === 0)
			{
				resolve({});
				return;
			}
			try
			{
				const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
				resolve(parsed && typeof parsed === 'object' ? parsed : {});
			}
			catch(err)
			{
				reject(new Error('некорректный JSON в запросе'));
			}
		});
		req.on('error', reject);
	});
}

function createServer(manager)
{
	return http.createServer(async (req, res) => {
		// The panel is local only, but a stray browser tab from elsewhere could
		// still reach it, so reject anything that is not loopback.
		const remote = req.socket.remoteAddress || '';
		if(!(remote.includes('127.0.0.1') || remote === '::1' || remote === '::ffff:127.0.0.1'))
		{
			sendJson(res, 403, {ok: false, error: 'только локальный доступ'});
			return;
		}

		const url = new URL(req.url, 'http://localhost');
		const path = url.pathname;

		if(req.method === 'GET' && (path === '/' || path === '/index.html'))
		{
			res.writeHead(200, {
				'Content-Type': 'text/html; charset=utf-8',
				'Cache-Control': 'no-store',
			});
			res.end(html);
			return;
		}

		if(req.method === 'GET' && path === '/api/config')
		{
			sendJson(res, 200, manager.config || configStore.load());
			return;
		}

		if(req.method === 'GET' && path === '/api/status')
		{
			sendJson(res, 200, manager.status());
			return;
		}

		if(req.method === 'GET' && path === '/api/logs')
		{
			const since = Number(url.searchParams.get('since')) || 0;
			sendJson(res, 200, {lines: manager.logsSince(since)});
			return;
		}

		if(req.method === 'POST')
		{
			let body;
			try
			{
				body = await readBody(req);
			}
			catch(err)
			{
				sendJson(res, 400, {ok: false, error: err.message});
				return;
			}

			try
			{
				if(path === '/api/config')
				{
					const saved = configStore.save(body);
					manager.config = saved;
					manager.log('info', 'Настройки сохранены в config.json');
					sendJson(res, 200, {ok: true, config: saved});
					return;
				}
				if(path === '/api/start')
				{
					const saved = configStore.save(body);
					const result = manager.start(saved);
					sendJson(res, 200, result);
					return;
				}
				if(path === '/api/stop')
				{
					manager.stop(false);
					sendJson(res, 200, {ok: true});
					return;
				}
				if(path === '/api/test')
				{
					const result = await manager.testApi(body);
					sendJson(res, 200, result);
					return;
				}
				if(path === '/api/broadcast')
				{
					const text = String(body.text || '').trim();
					if(!text)
					{
						sendJson(res, 400, {ok: false, error: 'пустое сообщение'});
						return;
					}
					sendJson(res, 200, manager.broadcast(text.slice(0, 200)));
					return;
				}
			}
			catch(err)
			{
				sendJson(res, 500, {ok: false, error: err && err.message ? err.message : String(err)});
				return;
			}
		}

		sendJson(res, 404, {ok: false, error: 'не найдено'});
	});
}

// Tries ports in order and resolves with the one that bound, so a second
// instance of the exe does not silently fail to open the panel.
function listen(server)
{
	return new Promise((resolve, reject) => {
		let port = PORT_FIRST;
		const attempt = () => {
			const onError = err => {
				server.removeListener('listening', onListening);
				if(err.code === 'EADDRINUSE' && port < PORT_LAST)
				{
					port++;
					attempt();
					return;
				}
				reject(err);
			};
			const onListening = () => {
				server.removeListener('error', onError);
				resolve(port);
			};
			server.once('error', onError);
			server.once('listening', onListening);
			server.listen(port, HOST);
		};
		attempt();
	});
}

module.exports = {createServer, listen, HOST};
