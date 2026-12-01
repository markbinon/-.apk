/* Фоновая проверка замен для Android-приложения (Capacitor Background Runner).
   Работает вне WebView, когда приложение закрыто или свёрнуто. Android запускает проверку примерно
   раз в 15+ минут (точное время решает система и экономия батареи).

   События:
   - checkReplacements: по расписанию. Скачивает /api/replacements, сравнивает замены выбранной группы
     с уже виденными и показывает уведомление, если появилось новое или изменилось старое.
   - configure: от сайта. Передаёт группу, включены ли уведомления, адрес API и список виденного.
   - notify: от сайта. Показать уведомление (когда замену заметила сама страница).

   Список «виденного» и формат подписи совпадают с app-notify.js на сайте, иначе уведомления дублировались бы.
   В движке нет DOM и части веб-API, поэтому код простой: промисы вместо await, var вместо let. */

var MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

function kvGet(key) {
  try {
    var r = CapacitorKV.get(key);
    return r && typeof r.value === 'string' ? r.value : '';
  } catch (e) { return ''; }
}

function kvSet(key, value) {
  try { CapacitorKV.set(key, value); } catch (e) {}
}

function readJson(key, fallback) {
  var raw = kvGet(key);
  if (!raw) return fallback;
  try {
    var v = JSON.parse(raw);
    return v && typeof v === 'object' ? v : fallback;
  } catch (e) { return fallback; }
}

function todayStr() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function dateLabel(iso) {
  var p = iso.split('-');
  return Number(p[2]) + ' ' + MONTHS[Number(p[1]) - 1];
}

function signature(rows) {
  return rows.map(function (r) {
    return [Number(r.pair) || 0, r.sub || 0, r.to ? JSON.stringify(r.to) : ''].join(':');
  }).sort().join('|');
}

function pairsText(rows) {
  var nums = [];
  rows.forEach(function (r) {
    var n = Number(r.pair);
    if (n && nums.indexOf(n) < 0) nums.push(n);
  });
  nums.sort(function (a, b) { return a - b; });
  return nums.length ? (nums.length === 1 ? 'пара ' : 'пары ') + nums.join(', ') : '';
}

function showNotification(title, body) {
  try {
    CapacitorNotifications.schedule([{
      id: Math.floor(Date.now() / 1000) % 2147483647,
      title: title,
      body: body,
      scheduleAt: new Date(Date.now() + 1000)
    }]);
  } catch (e) {}
}

/* То же сравнение, что в app-notify.js: возвращает текст уведомления или '' и обновляет seen. */
function diff(repl, groupId, seen) {
  var today = todayStr();
  var baseKey = '__g:' + groupId;
  var firstForGroup = !seen[baseKey];
  var parts = [];

  Object.keys(seen).forEach(function (k) {
    if (k.indexOf('__g:') === 0) return;
    var date = k.split('|')[1];
    if (date && date < today) delete seen[k];
  });

  Object.keys(repl).sort().forEach(function (date) {
    if (date < today) return;
    var rows = (repl[date] || {})[groupId];
    var key = groupId + '|' + date;
    if (!Array.isArray(rows) || !rows.length) { delete seen[key]; return; }
    var sig = signature(rows);
    if (seen[key] !== sig) {
      var pairs = pairsText(rows);
      parts.push(dateLabel(date) + (pairs ? ': ' + pairs : ''));
      seen[key] = sig;
    }
  });

  seen[baseKey] = 1;
  return firstForGroup ? '' : parts.join('. ');
}

addEventListener('configure', function (resolve, reject, args) {
  try {
    var a = args || {};
    kvSet('cfg', JSON.stringify({
      group: String(a.group || ''),
      enabled: !!a.enabled,
      api: String(a.api || '')
    }));
    if (typeof a.seen === 'string') kvSet('seen', a.seen);
  } catch (e) {}
  resolve();
});

addEventListener('notify', function (resolve, reject, args) {
  try {
    var a = args || {};
    if (a.title) showNotification(String(a.title), String(a.body || ''));
  } catch (e) {}
  resolve();
});

addEventListener('checkReplacements', function (resolve, reject) {
  var cfg = readJson('cfg', null);
  if (!cfg || !cfg.enabled || !cfg.group || !/^https:\/\//.test(cfg.api || '')) { resolve(); return; }

  fetch(cfg.api.replace(/\/+$/, '') + '/api/replacements', { method: 'GET', headers: { Accept: 'application/json' } })
    .then(function (res) {
      if (!res || !res.ok) return null;
      return res.json();
    })
    .then(function (repl) {
      if (!repl || typeof repl !== 'object' || Array.isArray(repl)) return;
      var seen = readJson('seen', {});
      var text = diff(repl, cfg.group, seen);
      kvSet('seen', JSON.stringify(seen));
      if (text) showNotification('Новые замены в расписании', text);
    })
    .catch(function () { /* нет сети или сервер недоступен: попробуем в следующий раз */ })
    .then(function () { resolve(); });
});
