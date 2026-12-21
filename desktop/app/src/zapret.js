'use strict';

// Стратегии zapret (flowseal 1.x и 2.0): читаем general*.bat и собираем аргументы winws/winws2.
// Новые версии flowseal можно просто положить в engines/zapret — стратегии подхватятся сами.

const fs = require('fs');
const path = require('path');

// Разбор командной строки cmd: пробелы разделяют, кавычки группируют (и убираются)
function tokenize(s) {
  const out = []; let cur = ''; let q = false; let has = false;
  for (const ch of s) {
    if (ch === '"') { q = !q; has = true; continue; }
    if (!q && /\s/.test(ch)) { if (has || cur) out.push(cur); cur = ''; has = false; continue; }
    cur += ch; has = true;
  }
  if (has || cur) out.push(cur);
  return out;
}

// Аргументы winws/winws2 из .bat (с переменными %BIN%, %LISTS%, %LUA%, %GameFilter...%).
// zapret 2.0 переносит команду на несколько строк через «^», иногда с пустыми строками между ними.
function parseBat(text) {
  const lines = String(text).replace(/\r/g, '').split('\n');
  const start = lines.findIndex(l => /^\s*start\b/i.test(l) && /\bwinws2?\.exe"?/i.test(l));
  if (start < 0) return null;
  let cmd = '';
  let more = true;
  for (let i = start; i < lines.length && more; i++) {
    const line = lines[i];
    if (!line.trim() && i > start) continue; // пустая строка внутри продолжения «^»
    more = /\^\s*$/.test(line);
    cmd += (cmd ? ' ' : '') + line.replace(/\s*\^\s*$/, '');
  }
  const m = cmd.match(/\bwinws2?\.exe"?/i);
  if (!m) return null;
  return tokenize(cmd.slice(m.index + m[0].length));
}

// Какие файлы движка лежат в папке zapret: 2.0 — winws2.exe + lua, 1.x — winws.exe
function engineFiles(dir) {
  const binDir = path.join(dir, 'bin');
  const exe = fs.existsSync(path.join(binDir, 'winws2.exe')) ? 'winws2.exe' : 'winws.exe';
  return { binDir, exe, luaDir: path.join(dir, 'lua') };
}

// YouTube WS из zapret 2.0 (профиль wssize для googlevideo). Режимы — как в service.bat flowseal.
const YOUTUBE_WS = {
  disabled: {},
  'ws-fake': {
    actions: '--lua-desync=fake:blob=gz:tcp_seq=-10000:tcp_ack=-66000:ip_id=zero:repeats=5 --lua-desync=multidisorder:pos=1,midsld:ip_id=zero',
    extra: '--blob=gz:0x00000000',
  },
  'ws-disorder': { actions: '--lua-desync=multidisorder:pos=1,midsld-1:ip_id=zero' },
  'ws-disorder2': { actions: '--lua-desync=multidisorder:pos=1,sld+2,midsld+2,endhost-3:ip_id=zero' },
};

function youtubeWsArgs(mode, luaDir) {
  // true/не задано — включён по умолчанию, как в zapret 2.0
  if (mode === false) mode = 'disabled';
  if (mode === true || mode == null) mode = 'ws-disorder';
  const m = YOUTUBE_WS[mode] || YOUTUBE_WS['ws-disorder'];
  if (!m.actions) return { options: [], profile: [] };
  const options = [
    '--wf-tcp-empty=1', '--ipcache-hostname=1',
    '--lua-init=@' + path.join(luaDir, 'wssize-compensate.lua'),
    '--lua-init=@' + path.join(luaDir, 'wssize-retry.lua'),
    ...tokenize(m.extra || ''),
  ];
  const profile = [
    '--name=GooglevideoWS', '--filter-tcp=443', '--hostlist-domains=googlevideo.com', '--payload=all',
    '--in-range=-s1', '--lua-desync=wssize_first_retry', '--lua-desync=wssize_compensate',
    '--in-range=x', '--lua-desync=wssize:wsize=1:scale=1', '--payload=tls_client_hello',
    ...tokenize(m.actions), '--new',
  ];
  return { options, profile };
}

function strategyName(file) {
  const base = path.basename(file, '.bat');
  const m = base.match(/^general\s*\((.+)\)$/i);
  if (!m) return base.toLowerCase() === 'general' ? 'Стандартная' : base;
  return m[1].replace(/^ALT(\d+)$/, 'ALT $1').replace(/ALT(\d+)$/, 'ALT $1');
}

function loadStrategies(zapretDir) {
  const files = fs.readdirSync(zapretDir).filter(f => /^general.*\.bat$/i.test(f));
  const order = (f) => {
    const n = strategyName(f);
    if (n === 'Стандартная') return [0, 0, n];
    const m = n.match(/^ALT(?: (\d+))?$/);
    if (m) return [1, +(m[1] || 1), n];
    return [2, 0, n];
  };
  return files.map(f => {
    const args = parseBat(fs.readFileSync(path.join(zapretDir, f), 'utf8'));
    return args ? { id: f, name: strategyName(f), args } : null;
  }).filter(Boolean).sort((a, b) => {
    const x = order(a.id), y = order(b.id);
    return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2]);
  });
}

// Пользовательские списки и режим IPSet живут в папке данных (папка программы может быть только для чтения)
function prepareUserLists(userDir, { ipset = 'list', userDomains = [] } = {}, listsDir) {
  fs.mkdirSync(userDir, { recursive: true });
  const w = (name, lines) => fs.writeFileSync(path.join(userDir, name), lines.join('\n') + '\n');
  w('list-general-user.txt', ['# FoxyNet', ...(userDomains.length ? userDomains : ['domain.example.abc'])]);
  if (!fs.existsSync(path.join(userDir, 'list-exclude-user.txt'))) w('list-exclude-user.txt', ['domain.example.abc']);
  if (!fs.existsSync(path.join(userDir, 'ipset-exclude-user.txt'))) w('ipset-exclude-user.txt', ['203.0.113.113/32']);
  // IPSet: list — список flowseal; none — фильтр выключен; any — любые IP
  if (ipset === 'none') w('ipset-mode.txt', ['203.0.113.113/32']);
  else if (ipset === 'any') fs.writeFileSync(path.join(userDir, 'ipset-mode.txt'), '');
  else {
    // свежий список из «Обновить» → иначе полный список flowseal (.backup) → иначе как есть
    const src = [path.join(userDir, 'ipset-all.downloaded.txt'), path.join(listsDir, 'ipset-all.txt.backup'), path.join(listsDir, 'ipset-all.txt')].find(f => fs.existsSync(f));
    fs.copyFileSync(src, path.join(userDir, 'ipset-mode.txt'));
  }
}

// Подстановка переменных → готовые аргументы
function buildArgs(strategy, { binDir, listsDir, luaDir, userDir, game = 'off', youtubeWs = true }) {
  const tcp = game === 'all' || game === 'tcp' ? '1024-65535' : '12';
  const udp = game === 'all' || game === 'udp' ? '1024-65535' : '12';
  const yt = youtubeWsArgs(youtubeWs, luaDir || path.join(path.dirname(binDir), 'lua'));
  const vars = {
    BIN: binDir + path.sep, LISTS: listsDir + path.sep, LUA: (luaDir || path.join(path.dirname(binDir), 'lua')) + path.sep,
    GameFilter: game === 'off' ? '12' : '1024-65535', GameFilterTCP: tcp, GameFilterUDP: udp,
  };
  // целые переменные-списки (в .bat 2.0 занимают отдельный аргумент)
  const listVars = { YoutubeWSOptions: yt.options, YoutubeWSProfile: yt.profile };
  const out = [];
  for (const a of strategy.args) {
    const whole = a.match(/^%(\w+)%$/);
    if (whole && listVars[whole[1]]) { out.push(...listVars[whole[1]]); continue; }
    let s = a.replace(/%(\w+)%/g, (m, v) => {
      if (!(v in vars)) throw new Error(`Неизвестная переменная ${m} в стратегии ${strategy.name}`);
      return vars[v];
    });
    // свои списки и IPSet — из папки данных
    const lp = listsDir + path.sep;
    s = s.replace(lp + 'ipset-all.txt', path.join(userDir, 'ipset-mode.txt'));
    for (const f of ['list-general-user.txt', 'list-exclude-user.txt', 'ipset-exclude-user.txt']) s = s.replace(lp + f, path.join(userDir, f));
    if (s) out.push(s);
  }
  return out;
}

function listStats(listsDir, userDir) {
  const count = (f) => { try { return fs.readFileSync(f.includes('downloaded') ? path.join(userDir, f) : path.join(listsDir, f), 'utf8').split('\n').filter(l => l.trim() && !l.startsWith('#')).length; } catch { return 0; } };
  return { general: count('list-general.txt'), google: count('list-google.txt'), ipset: (userDir && count('ipset-all.downloaded.txt')) || Math.max(count('ipset-all.txt.backup'), count('ipset-all.txt')) };
}

const IPSET_URL = 'https://raw.githubusercontent.com/Flowseal/zapret-discord-youtube/refs/heads/main/.service/ipset-service.txt';

module.exports = { tokenize, parseBat, strategyName, engineFiles, youtubeWsArgs, loadStrategies, prepareUserLists, buildArgs, listStats, IPSET_URL };
