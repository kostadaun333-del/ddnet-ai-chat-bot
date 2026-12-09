'use strict';

// End-to-end probe: real server, real chat, real API. Logs every chat line the
// bot receives and asks the model once, so parsing and reply generation are both
// proven before the exe is rebuilt.
const {BotManager} = require('./src/bot');

const apiBase = process.env.API_BASE || '';
const apiKey = process.env.API_KEY || '';
const apiModel = process.env.API_MODEL || '';
const server = process.env.TEST_SERVER || '46.174.54.240:8445';
const duration = Number(process.env.PROBE_SECONDS || 30000);

const manager = new BotManager();
manager.config = {
	apiBase,
	apiKey,
	model: apiModel,
	systemPrompt: 'Ты дружелюбный игрок в чате DDNet. Отвечай одной короткой фразой, до 160 символов, на языке собеседника. Без эмодзи и markdown.',
	maxTokens: 300,
	maxReplyChars: 200,
	temperature: 0.9,
	nick: 'ollie probe',
	clan: '',
	servers: [server],
	replyMode: 'off', // never talk to strangers during a probe
	prefix: '!ai',
	cooldownMs: 4000,
	replyDelayMs: 1500,
	mentionNames: '',
	ignoreWords: 'joined,left',
};

console.log('start:', JSON.stringify(manager.start(manager.config)));

setTimeout(async () => {
	const st = manager.status();
	console.log('status:', JSON.stringify(st));
	console.log('--- log ---');
	for(const line of manager.logsSince(0))
		console.log(line.level + ': ' + line.text);

	if(apiKey && apiModel)
	{
		const sw = Date.now();
		try
		{
			const reply = await manager.askAi('Тестер', 'привет, как настроение?');
			console.log('api reply (' + (Date.now() - sw) + 'ms): ' + reply);
		}
		catch(err)
		{
			console.log('api error: ' + err.message);
		}
	}

	manager.stop(false);
	setTimeout(() => process.exit(0), 400);
}, duration);
