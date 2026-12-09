'use strict';

const http = require('http');
const readline = require('readline');
const {exec} = require('child_process');
const {BotManager} = require('./bot');
const configStore = require('./config');
const {createServer, listen, HOST} = require('./server');

const PANEL_PROBE_TIMEOUT = 1200;

function openBrowser(url)
{
	const cmd = process.platform === 'win32'
		? 'start "" "' + url + '"'
		: process.platform === 'darwin'
			? 'open "' + url + '"'
			: 'xdg-open "' + url + '"';
	exec(cmd, err => {
		if(err)
			console.log('Не удалось открыть браузер автоматически. Открой вручную: ' + url);
	});
}

// A second launch should focus the already running panel instead of
// failing on a busy port. A 200 from /api/status is our marker.
function findRunningPanel()
{
	return new Promise(resolve => {
		const req = http.get({host: HOST, port: 8770, path: '/api/status', timeout: PANEL_PROBE_TIMEOUT}, res => {
			let raw = '';
			res.setEncoding('utf8');
			res.on('data', chunk => { raw += chunk; });
			res.on('end', () => {
				try
				{
					const parsed = JSON.parse(raw);
					resolve(parsed && 'servers' in parsed && 'stats' in parsed);
				}
				catch(err)
				{
					resolve(false);
				}
			});
		});
		req.on('timeout', () => { req.destroy(); resolve(false); });
		req.on('error', () => resolve(false));
	});
}

function banner(url, port)
{
	console.log('');
	console.log('  DDNet AI Chat — бот-собеседник для чата');
	console.log('  ------------------------------------------------');
	console.log('  Панель управления: ' + url);
	console.log('  Порт: ' + port);
	console.log('  Файл настроек: ' + configStore.configPath());
	console.log('');
	console.log('  Команды в этом окне: /start  /stop  /status  /url  /exit');
	console.log('  Окно закрывать нельзя — пока оно открыто, бот работает.');
	console.log('');
}

function startConsole(manager, url)
{
	const rl = readline.createInterface({input: process.stdin, output: process.stdout});
	rl.on('line', line => {
		const text = line.trim();
		if(!text)
			return;
		if(text === '/exit' || text === '/quit' || text === 'exit')
		{
			manager.stop(false);
			rl.close();
			process.exit(0);
			return;
		}
		if(text === '/url')
		{
			console.log(url);
			return;
		}
		if(text === '/status')
		{
			const st = manager.status();
			console.log('Работает: ' + (st.running ? 'да' : 'нет') + ' | ответов: ' + st.stats.replies + ' | ошибок: ' + st.stats.errors);
			if(st.servers.length === 0)
				console.log('Серверы не подключены.');
			for(const s of st.servers)
				console.log('  ' + s.label + ' — ' + (s.connected ? 'подключён' : 'нет связи') + (s.reconnects ? ' (переподключений: ' + s.reconnects + ')' : ''));
			return;
		}
		if(text === '/stop')
		{
			manager.stop(false);
			console.log('Остановлено.');
			return;
		}
		if(text === '/start')
		{
			const cfg = configStore.load();
			manager.config = cfg;
			const result = manager.start(cfg);
			console.log(result.ok ? 'Запущено.' : 'Ошибка: ' + result.error);
			return;
		}
		if(text.startsWith('/'))
		{
			const reply = manager.broadcast(text.slice(1).trim());
			console.log(reply.ok ? 'Отправлено на серверов: ' + reply.sent : 'Не отправлено: ' + (reply.error || 'бот не запущен'));
			return;
		}
		const reply = manager.broadcast(text);
		console.log(reply.ok ? 'Отправлено на серверов: ' + reply.sent : 'Не отправлено: ' + (reply.error || 'бот не запущен'));
	});
	rl.on('SIGINT', () => {
		manager.stop(false);
		process.exit(0);
	});
}

async function main()
{
	if(await findRunningPanel())
	{
		const url = 'http://' + HOST + ':8770/';
		console.log('Панель уже запущена в другом окне: ' + url);
		openBrowser(url);
		return;
	}

	const config = configStore.load();
	const manager = new BotManager();
	manager.config = config;

	const server = createServer(manager);
	let port;
	try
	{
		port = await listen(server);
	}
	catch(err)
	{
		console.error('Не удалось занять локальный порт: ' + err.message);
		process.exit(1);
	}

	const url = 'http://' + HOST + ':' + port + '/';
	banner(url, port);
	manager.log('info', 'Панель управления запущена: ' + url);
	openBrowser(url);
	startConsole(manager, url);

	const shutdown = () => {
		manager.stop(false);
		server.close(() => process.exit(0));
		setTimeout(() => process.exit(0), 1500).unref();
	};
	process.on('SIGINT', shutdown);
	process.on('SIGTERM', shutdown);
}

process.on('uncaughtException', err => {
	console.error('Критическая ошибка: ' + (err && err.stack ? err.stack : String(err)));
});
process.on('unhandledRejection', err => {
	console.error('Необработанная ошибка: ' + (err && err.stack ? err.stack : String(err)));
});

main().catch(err => {
	console.error('Не удалось запустить: ' + (err && err.stack ? err.stack : String(err)));
	process.exitCode = 1;
});
