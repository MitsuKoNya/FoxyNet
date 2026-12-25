'use strict';

// Автообновление компонентов, вопрос «через VPN?», откат и Telegram-прокси.
const test = require('node:test');
// поддельные .exe и файлы релизов для Windows — на macOS эти проверки не запускаются
const WIN_ONLY = process.platform !== 'win32' && 'проверка поведения под Windows';
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const { Components } = require('../src/components');
const { AutoUpdate } = require('../src/autoupdate');
const { TgWs } = require('../src/tgws');
const { JsonFile, DEFAULT_SETTINGS } = require('../src/store');

// zip для тестов собираем python (в Windows приложение распаковывает tar/PowerShell)
function makeZip(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zipsrc-'));
  for (const [n, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, n)), { recursive: true }); fs.writeFileSync(path.join(dir, n), c); }
  const out = dir + '.zip';
  execFileSync('python3', ['-c', 'import shutil,sys;shutil.make_archive(sys.argv[1][:-4],"zip",sys.argv[2])', out, dir]);
  return fs.readFileSync(out);
}
const pyUnzip = (file, dest) => { fs.rmSync(dest, { recursive: true, force: true }); execFileSync('python3', ['-c', 'import zipfile,sys;zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])', file, dest]); };

function fakeGithub(rel, { offline = false } = {}) {
  return async (url) => {
    if (offline) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ETIMEDOUT' } });
    const m = url.match(/api\.github\.com\/repos\/(.+)\/releases\/latest/);
    const res = (status, body, json) => ({ ok: status === 200, status, json: async () => json, headers: { get: (k) => k === 'content-length' ? String(body?.length || 0) : null },
      body: (async function* () { if (body) { yield body.subarray(0, 10); yield body.subarray(10); } })() });
    if (m) {
      const r = rel[m[1]]; if (!r) return res(404);
      return res(200, null, { tag_name: r.tag, assets: [{ name: r.name, browser_download_url: 'https://dl/' + r.name, size: r.data.length, digest: 'sha256:' + crypto.createHash('sha256').update(r.data).digest('hex') }] });
    }
    const f = Object.values(rel).find(r => url === 'https://dl/' + r.name);
    return f ? res(200, f.data) : res(404);
  };
}

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'comp-'));
  const eng = path.join(root, 'engines');
  fs.mkdirSync(path.join(eng, 'mihomo'), { recursive: true });
  fs.writeFileSync(path.join(eng, 'mihomo', 'mihomo.zip'), 'bundled');
  fs.mkdirSync(path.join(eng, 'tgws'), { recursive: true });
  fs.writeFileSync(path.join(eng, 'tgws', 'TgWsProxy.exe'), 'bundled-tg');
  fs.writeFileSync(path.join(eng, 'versions.json'), JSON.stringify({ mihomo: 'v1.19.32', zapret: '1.10.3', tgws: 'v1.11.2' }));
  const c = new Components({ dataDir: path.join(root, 'data'), enginesDir: eng, unzip: pyUnzip });
  return { root, eng, c };
}

const REL = () => ({
  'MetaCubeX/mihomo': { tag: 'v1.19.40', name: 'mihomo-windows-amd64-compatible-v1.19.40.zip', data: makeZip({ 'mihomo-windows-amd64-compatible.exe': 'MZ-new' }) },
  'Flowseal/zapret-discord-youtube': { tag: '2.0.0', name: 'zapret-discord-youtube-2.0.0.zip', data: makeZip({ 'zapret-discord-youtube-2.0.0/general.bat': 'x', 'zapret-discord-youtube-2.0.0/bin/winws2.exe': 'w', 'zapret-discord-youtube-2.0.0/lua/blobs.lua': 'l' }) },
  'Flowseal/tg-ws-proxy': { tag: 'v1.12.0', name: 'TgWsProxy_windows.exe', data: Buffer.from('MZ-tg-new') },
});

test('компоненты: новые версии с GitHub ставятся рядом и включаются', { skip: WIN_ONLY }, async () => {
  const { c, eng } = setup();
  assert.strictEqual(c.version('mihomo'), 'v1.19.32');
  assert.strictEqual(c.dir('mihomo'), path.join(eng, 'mihomo'));
  const f = fakeGithub(REL());
  for (const n of ['mihomo', 'zapret', 'tgws']) assert.strictEqual((await c.update(n, f)).status, 'updated', n);
  assert.strictEqual(c.version('mihomo'), 'v1.19.40');
  assert.strictEqual(fs.readFileSync(path.join(c.dir('mihomo'), 'mihomo.exe'), 'utf8'), 'MZ-new');
  assert.ok(fs.existsSync(path.join(c.dir('zapret'), 'bin', 'winws2.exe')));
  assert.strictEqual(c.version('tgws'), 'v1.12.0');
  assert.strictEqual((await c.update('mihomo', f)).status, 'current');
  assert.ok(c.isFresh('mihomo'));
  c.markGood('mihomo'); assert.ok(!c.isFresh('mihomo'));
});

test('компоненты: испорченный файл не ставится, откат при сбое запуска', { skip: WIN_ONLY }, async () => {
  const { c } = setup();
  const rel = REL();
  rel['Flowseal/tg-ws-proxy'].data = Buffer.from('x'); // размер/хеш не совпадут с заявленными
  const bad = fakeGithub(rel);
  const good = REL();
  const orig = good['Flowseal/tg-ws-proxy'];
  const tamper = async (url, o) => { const r = await fakeGithub(good)(url, o); if (url.startsWith('https://dl/TgWs')) { r.body = (async function* () { yield Buffer.from('MZ-evil!!'); })(); } return r; };
  const r = await c.update('tgws', tamper);
  assert.strictEqual(r.status, 'failed'); assert.match(r.error, /контрольная сумма|не полностью/);
  assert.strictEqual(c.version('tgws'), 'v1.11.2');
  assert.ok(orig && bad);
  await c.update('mihomo', fakeGithub(REL()));
  assert.ok(c.rollback('mihomo'));
  assert.strictEqual(c.version('mihomo'), 'v1.19.32');
  assert.strictEqual((await c.update('mihomo', fakeGithub(REL()))).status, 'current', 'плохую версию повторно не ставим');
});

function auSetup(opts = {}) {
  const { root, c } = setup();
  const settings = new JsonFile(path.join(root, 'settings.json'), DEFAULT_SETTINGS);
  settings.data.app.updatesViaVpn = opts.policy || 'ask';
  const calls = { vpn: 0 };
  const au = new AutoUpdate({
    components: c, engines: { updateIpset: async () => 1 }, settings, geoDir: path.join(root, 'geo'),
    directFetch: fakeGithub(REL(), { offline: true }),
    withVpnFetch: async (fn) => { calls.vpn++; return fn(fakeGithub(REL())); },
    canUseVpn: () => true,
  });
  return { au, c, settings, calls };
}

test('автообновление: напрямую не скачалось → вопрос → через VPN', { skip: WIN_ONLY }, async () => {
  const { au, c, calls } = auSetup();
  let asked = null;
  au.on('ask-vpn', (d) => { asked = d.items; setTimeout(() => au.answer('once'), 5); });
  const res = await au.run();
  assert.deepStrictEqual(asked, ['mihomo', 'zapret', 'tgws']);
  assert.strictEqual(calls.vpn, 1);
  assert.strictEqual(res.mihomo.status, 'updated'); assert.strictEqual(res.mihomo.viaVpn, true);
  assert.strictEqual(c.version('zapret'), '2.0.0');
});

test('автообновление: «Нет» — без VPN, «Всегда» — запоминается', async () => {
  let { au, calls } = auSetup();
  au.on('ask-vpn', () => setTimeout(() => au.answer('no'), 5));
  const r1 = await au.run();
  assert.strictEqual(calls.vpn, 0); assert.strictEqual(r1.mihomo.status, 'failed');
  const s2 = auSetup();
  s2.au.on('ask-vpn', () => setTimeout(() => s2.au.answer('always'), 5));
  await s2.au.run();
  assert.strictEqual(s2.settings.data.app.updatesViaVpn, 'always');
  let asked = false; s2.au.on('ask-vpn', () => { asked = true; });
  await s2.au.run();
  assert.strictEqual(asked, false, 'второй раз не спрашиваем');
  const s3 = auSetup({ policy: 'never' });
  await s3.au.run(); assert.strictEqual(s3.calls.vpn, 0);
});

test('Telegram-прокси: портативные настройки, запуск и остановка', { timeout: 20000 }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-'));
  const src = path.join(root, 'src');
  fs.mkdirSync(src);
  // подставной TgWsProxy: читает свой config.json и слушает порт (на macOS — внутри «TG WS Proxy.app»)
  const MAC = process.platform === 'darwin', LINUX = process.platform === 'linux';
  const rel = MAC ? path.join('TG WS Proxy.app', 'Contents', 'MacOS', 'TgWsProxy') : LINUX ? 'TgWsProxy' : 'TgWsProxy.exe';
  fs.mkdirSync(path.dirname(path.join(src, rel)), { recursive: true });
  const D = path.join(root, 'tgws', path.dirname(rel), 'TgWsProxy_data');
  fs.writeFileSync(path.join(src, rel), '#!' + process.execPath + `
const fs=require('fs'),path=require('path'),net=require('net');
const cfg=JSON.parse(fs.readFileSync(path.join(__dirname,'TgWsProxy_data','config.json'),'utf8'));
net.createServer(s=>s.end()).listen(cfg.port,'127.0.0.1');`);
  fs.chmodSync(path.join(src, rel), 0o755);
  const t = new TgWs({ dataDir: root });
  const port = 30000 + Math.floor(Math.random() * 20000);
  const secret = TgWs.newSecret();
  fs.mkdirSync(D, { recursive: true });
  fs.writeFileSync(path.join(D, 'config.json'), JSON.stringify({ dc_ip: ['4:149.154.167.220'], port: 1 }));
  await t.start({ srcDir: src, version: 'v1', port, secret });
  assert.strictEqual(t.state.status, 'on');
  const cfg = JSON.parse(fs.readFileSync(path.join(D, 'config.json'), 'utf8'));
  assert.strictEqual(cfg.port, port); assert.strictEqual(cfg.secret, secret); assert.strictEqual(cfg.check_updates, false);
  assert.deepStrictEqual(cfg.dc_ip, ['4:149.154.167.220'], 'настройки пользователя сохранены');
  assert.ok(fs.existsSync(path.join(D, '.first_run_done_mtproto')));
  assert.strictEqual(t.link({ port, secret }), `tg://proxy?server=127.0.0.1&port=${port}&secret=dd${secret}`);
  await assert.rejects(new TgWs({ dataDir: path.join(root, 'b') }).start({ srcDir: src, version: 'v1', port, secret }), /занят/);
  await t.stop();
  assert.strictEqual(t.state.status, 'off');
});
