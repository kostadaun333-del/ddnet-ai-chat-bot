'use strict';

// Single page control panel. Kept as one string so the packaged exe has no assets to lose.
const html = `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>DDNet AI Chat — панель управления</title>
<style>
:root{--bg:#12141a;--panel:#1a1e27;--panel2:#222836;--line:#2c3446;--text:#e6e9f0;--muted:#8b95a8;--accent:#4ea1ff;--ok:#39d98a;--warn:#ffb020;--err:#ff5c6c;}
*{box-sizing:border-box;}
body{margin:0;background:var(--bg);color:var(--text);font:14px/1.45 "Segoe UI",system-ui,sans-serif;}
header{padding:14px 20px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:14px;flex-wrap:wrap;}
header h1{font-size:16px;margin:0;font-weight:600;letter-spacing:.2px;}
.badge{font-size:12px;padding:3px 10px;border-radius:20px;background:#2a3243;color:var(--muted);}
.badge.on{background:rgba(57,217,138,.16);color:var(--ok);}
.badge.off{background:rgba(255,92,108,.14);color:var(--err);}
main{display:grid;grid-template-columns:minmax(420px,1fr) minmax(380px,1fr);gap:18px;padding:18px;align-items:start;}
@media (max-width:1000px){main{grid-template-columns:1fr;}}
.card{background:var(--panel);border:1px solid var(--line);border-radius:12px;overflow:hidden;}
.card h2{margin:0;padding:12px 16px;font-size:13px;text-transform:uppercase;letter-spacing:.8px;color:var(--muted);background:var(--panel2);border-bottom:1px solid var(--line);}
.card .body{padding:16px;display:flex;flex-direction:column;gap:12px;}
label{display:flex;flex-direction:column;gap:6px;font-size:13px;color:var(--muted);}
label span.hint{font-size:11px;color:#6f7a8d;}
input,select,textarea{background:#0f1218;border:1px solid var(--line);border-radius:8px;color:var(--text);padding:9px 10px;font:13px/1.4 "Segoe UI",system-ui,sans-serif;width:100%;}
textarea{resize:vertical;min-height:70px;}
input:focus,select:focus,textarea:focus{outline:none;border-color:var(--accent);}
.row{display:grid;grid-template-columns:1fr 1fr;gap:12px;}
.row3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;}
button{background:var(--accent);color:#08101c;border:0;border-radius:8px;padding:10px 16px;font:600 13px "Segoe UI",system-ui,sans-serif;cursor:pointer;}
button:hover{filter:brightness(1.08);}
button.ghost{background:#2a3243;color:var(--text);}
button.danger{background:var(--err);color:#1a0205;}
button:disabled{opacity:.45;cursor:default;}
.actions{display:flex;gap:10px;flex-wrap:wrap;}
.logbox{height:420px;overflow:auto;padding:10px 14px;font:12px/1.5 Consolas,"Courier New",monospace;background:#0c0e13;}
.logline{white-space:pre-wrap;word-break:break-word;}
.logline .t{color:#5a6478;}
.logline.info .m{color:#a9b4c8;}
.logline.ok .m{color:var(--ok);}
.logline.warn .m{color:var(--warn);}
.logline.error .m{color:var(--err);}
.logline.chat .m{color:#8fc7ff;}
.servers{display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--muted);}
.servers div{display:flex;justify-content:space-between;gap:10px;}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:7px;background:#4a5468;}
.dot.on{background:var(--ok);}
#toast{position:fixed;right:18px;bottom:18px;background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:10px 14px;font-size:13px;opacity:0;transition:opacity .2s;pointer-events:none;max-width:420px;}
#toast.show{opacity:1;}
</style>
</head>
<body>
<header>
  <h1>DDNet AI Chat</h1>
  <span id="state" class="badge off">остановлен</span>
  <span id="stats" class="badge">ответов: 0 · ошибок: 0</span>
  <span style="flex:1"></span>
  <button id="btnStart">Запустить</button>
  <button id="btnStop" class="danger">Остановить</button>
</header>
<main>
  <div style="display:flex;flex-direction:column;gap:18px;">
    <div class="card">
      <h2>Подключение к API</h2>
      <div class="body">
        <label>Провайдер
          <select id="provider">
            <option value="https://openrouter.ai/api/v1">OpenRouter (есть бесплатные модели)</option>
            <option value="https://api.openai.com/v1">OpenAI</option>
            <option value="https://api.deepseek.com/v1">DeepSeek</option>
            <option value="https://api.groq.com/openai/v1">Groq</option>
            <option value="https://generativelanguage.googleapis.com/v1beta/openai">Google Gemini</option>
            <option value="custom">Свой адрес…</option>
          </select>
        </label>
        <label>API base URL
          <input id="apiBase" placeholder="https://openrouter.ai/api/v1">
          <span class="hint">К запросу добавится /chat/completions</span>
        </label>
        <label>API key
          <input id="apiKey" type="password" placeholder="sk-or-v1-..." autocomplete="off">
        </label>
        <label>Модель
          <input id="model" list="models" placeholder="deepseek/deepseek-chat-v3-0324:free">
          <datalist id="models">
            <option value="gemini-flash-lite-latest">
            <option value="gemini-3.5-flash-lite">
            <option value="openai/gpt-oss-120b">
            <option value="openai/gpt-oss-20b">
            <option value="qwen/qwen3.8-27b">
            <option value="deepseek/deepseek-chat-v3-0324:free">
            <option value="gpt-4o-mini">
          </datalist>
        </label>
        <div class="actions">
          <button id="btnTest" class="ghost">Проверить ключ</button>
          <button id="btnSave" class="ghost">Сохранить настройки</button>
        </div>
      </div>
    </div>

    <div class="card">
      <h2>Серверы и аккаунт бота</h2>
      <div class="body">
        <label>Серверы (по одному в строке: ip:порт)
          <textarea id="servers" rows="4" placeholder="5.199.135.196:8304&#10;127.0.0.1:8303"></textarea>
        </label>
        <div class="row">
          <label>Ник бота <input id="nick" placeholder="AI Chat"></label>
          <label>Клан <input id="clan" placeholder="(необязательно)"></label>
        </div>
        <div class="servers" id="serverList"></div>
      </div>
    </div>

    <div class="card">
      <h2>Поведение</h2>
      <div class="body">
        <div class="row">
          <label>Когда отвечать
            <select id="replyMode">
              <option value="all">На все сообщения</option>
              <option value="mention">Только если упомянули ник или есть вопрос</option>
              <option value="prefix">Только по префиксу</option>
              <option value="off">Не отвечать (только ручная рассылка)</option>
            </select>
          </label>
          <label>Префикс <input id="prefix" placeholder="!ai"></label>
        </div>
        <div class="row3">
          <label>Пауза между ответами, мс <input id="cooldownMs" type="number" min="0" step="500"></label>
          <label>Задержка перед отправкой, мс <input id="replyDelayMs" type="number" min="0" step="250"></label>
          <label>Макс. длина ответа <input id="maxReplyChars" type="number" min="20" max="256"></label>
        </div>
        <div class="row3">
          <label>max_tokens <input id="maxTokens" type="number" min="16" max="1024"></label>
          <label>temperature <input id="temperature" type="number" min="0" max="2" step="0.1"></label>
          <label>Доп. имена для «упомянули» <input id="mentionNames" placeholder="через запятую"></label>
        </div>
        <label>Системный промпт
          <textarea id="systemPrompt" rows="4"></textarea>
        </label>
        <label>Игнорировать сообщения со словами
          <input id="ignoreWords">
          <span class="hint">через запятую, регистр не важен</span>
        </label>
      </div>
    </div>
  </div>

  <div style="display:flex;flex-direction:column;gap:18px;">
    <div class="card">
      <h2>Живой лог</h2>
      <div class="logbox" id="log"></div>
      <div class="body" style="border-top:1px solid var(--line);">
        <label>Рассылка от бота на все серверы
          <input id="broadcast" placeholder="текст сообщения">
        </label>
        <div class="actions">
          <button id="btnBroadcast" class="ghost">Отправить</button>
          <button id="btnClear" class="ghost">Очистить лог</button>
        </div>
      </div>
    </div>
  </div>
</main>
<div id="toast"></div>
<script>
(function(){
  var fields = ["apiBase","apiKey","model","nick","clan","prefix","mentionNames","ignoreWords","systemPrompt"];
  var numbers = ["cooldownMs","replyDelayMs","maxReplyChars","maxTokens","temperature"];
  var select = {replyMode:"replyMode"};
  var lastSeq = 0;
  var toastTimer = null;

  function $(id){ return document.getElementById(id); }

  function toast(text){
    var el = $("toast");
    el.textContent = text;
    el.className = "show";
    if(toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ el.className = ""; }, 4000);
  }

  function readForm(){
    var cfg = {};
    fields.forEach(function(k){ cfg[k] = $(k).value.trim(); });
    numbers.forEach(function(k){ cfg[k] = Number($(k).value); });
    for(var k in select){ cfg[k] = $(select[k]).value; }
    cfg.servers = $("servers").value.split("\\n").map(function(s){ return s.trim(); }).filter(Boolean);
    return cfg;
  }

  function fillForm(cfg){
    fields.forEach(function(k){ if(cfg[k] !== undefined) $(k).value = cfg[k]; });
    numbers.forEach(function(k){ if(cfg[k] !== undefined) $(k).value = cfg[k]; });
    for(var k in select){ if(cfg[k] !== undefined) $(select[k]).value = cfg[k]; }
    $("servers").value = (cfg.servers || []).map(function(s){ return s.host ? s.host + ":" + s.port : s; }).join("\\n");
    var base = cfg.apiBase || "";
    var match = false;
    Array.prototype.forEach.call($("provider").options, function(opt){
      if(opt.value === base){ match = true; $("provider").value = base; }
    });
    if(!match) $("provider").value = "custom";
  }

  function api(path, body){
    var opts = {method: "GET", headers: {}};
    if(body !== undefined){
      opts.method = "POST";
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    return fetch(path, opts).then(function(r){ return r.json(); });
  }

  function renderStatus(st){
    var state = $("state");
    state.textContent = st.running ? "работает" : "остановлен";
    state.className = "badge " + (st.running ? "on" : "off");
    $("stats").textContent = "ответов: " + st.stats.replies + " · ошибок: " + st.stats.errors + " · в очереди: " + st.queue;
    var list = $("serverList");
    list.innerHTML = "";
    (st.servers || []).forEach(function(s){
      var div = document.createElement("div");
      var left = document.createElement("span");
      var dot = document.createElement("span");
      dot.className = "dot" + (s.connected ? " on" : "");
      left.appendChild(dot);
      left.appendChild(document.createTextNode(s.label));
      var right = document.createElement("span");
      right.textContent = s.connected ? "подключён" : (s.reconnects ? "переподключений: " + s.reconnects : "нет связи");
      div.appendChild(left);
      div.appendChild(right);
      list.appendChild(div);
    });
  }

  function addLog(line){
    var box = $("log");
    var div = document.createElement("div");
    div.className = "logline " + line.level;
    var t = document.createElement("span");
    t.className = "t";
    t.textContent = line.t.slice(11, 19) + "  ";
    var m = document.createElement("span");
    m.className = "m";
    m.textContent = line.text;
    div.appendChild(t);
    div.appendChild(m);
    var stick = box.scrollTop + box.clientHeight >= box.scrollHeight - 40;
    box.appendChild(div);
    while(box.childNodes.length > 400) box.removeChild(box.firstChild);
    if(stick) box.scrollTop = box.scrollHeight;
  }

  function poll(){
    api("/api/status").then(renderStatus).catch(function(){});
    api("/api/logs?since=" + lastSeq).then(function(res){
      (res.lines || []).forEach(function(line){ addLog(line); lastSeq = line.seq; });
    }).catch(function(){});
  }

  $("provider").addEventListener("change", function(){
    var value = this.value;
    if(value !== "custom") $("apiBase").value = value;
  });

  // The key prefix identifies the provider, so a pasted key fixes the URL and
  // suggests a model instead of leaving the user guessing which base goes where.
  var KEY_HINTS = [
    {test: /^gsk_/, base: "https://api.groq.com/openai/v1", model: "openai/gpt-oss-120b"},
    {test: /^sk-or-v1-/, base: "https://openrouter.ai/api/v1", model: "deepseek/deepseek-chat-v3-0324:free"},
    {test: /^(AQ\.|AIza)/, base: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-flash-lite-latest"},
    {test: /^sk-/, base: "https://api.openai.com/v1", model: "gpt-4o-mini"}
  ];

  $("apiKey").addEventListener("change", function(){
    var key = this.value.trim();
    if(!key) return;
    for(var i = 0; i < KEY_HINTS.length; i++)
    {
      if(!KEY_HINTS[i].test.test(key)) continue;
      var base = KEY_HINTS[i].base;
      var known = false;
      Array.prototype.forEach.call($("provider").options, function(opt){
        if(opt.value === base){ known = true; $("provider").value = opt.value; }
      });
      if(!known) $("provider").value = "custom";
      $("apiBase").value = base;
      if(!$("model").value.trim()) $("model").value = KEY_HINTS[i].model;
      toast("Ключ распознан — URL подставлен: " + base);
      break;
    }
  });

  $("btnSave").addEventListener("click", function(){
    api("/api/config", readForm()).then(function(res){
      if(res.ok){ toast("Настройки сохранены"); } else { toast("Ошибка: " + res.error); }
    });
  });

  $("btnTest").addEventListener("click", function(){
    var btn = this;
    btn.disabled = true;
    toast("Проверяю ключ...");
    api("/api/test", readForm()).then(function(res){
      if(res.ok){ toast("Работает. Ответ модели: " + res.reply); }
      else { toast("Ошибка: " + res.error); }
    }).catch(function(err){ toast("Ошибка: " + err.message); }).then(function(){ btn.disabled = false; });
  });

  $("btnStart").addEventListener("click", function(){
    api("/api/start", readForm()).then(function(res){
      if(res.ok){ toast("Бот запущен"); } else { toast("Ошибка: " + res.error); }
      poll();
    });
  });

  $("btnStop").addEventListener("click", function(){
    api("/api/stop", {}).then(function(){ toast("Остановлен"); poll(); });
  });

  $("btnBroadcast").addEventListener("click", function(){
    var text = $("broadcast").value.trim();
    if(!text) return;
    api("/api/broadcast", {text: text}).then(function(res){
      if(res.ok){ $("broadcast").value = ""; toast("Отправлено на серверов: " + res.sent); }
      else { toast("Не отправлено: " + (res.error || "бот не подключён")); }
    });
  });

  $("btnClear").addEventListener("click", function(){
    $("log").innerHTML = "";
  });

  api("/api/config").then(fillForm).catch(function(){});
  poll();
  setInterval(poll, 1500);
})();
</script>
</body>
</html>`;

module.exports = {html};
