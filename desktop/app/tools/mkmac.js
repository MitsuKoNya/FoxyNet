// Сборка FoxyNet для macOS (Apple Silicon, arm64) на ЛЮБОЙ системе, включая Windows. Без зависимостей — только Node.js.
// Подход тот же, что в Mirta (scripts/mkmac.js):
//   берём готовый Electron для Mac (zip с GitHub) и, не распаковывая на диск (Windows теряет служебные ссылки внутри .app),
//   переписываем архив «на лету»: Electron.app → FoxyNet.app, переименовываем исполняемые файлы и помощников,
//   правим Info.plist, кладём иконку, приложение (Contents/Resources/app) и движок mihomo для Mac (Contents/Resources/engines).
// Подпись ставится уже на Mac — «Установить FoxyNet.command» внутри архива. Windows этого сделать не может.
//
// Запуск:  node tools/mkmac.js --out ..\dist-mac\FoxyNet-0.1.0-arm64-mac.zip [--cache <папка кэша>]
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const { spawnSync } = require('child_process');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const PROJECT = path.resolve(__dirname, '..');
const pj = JSON.parse(fs.readFileSync(path.join(PROJECT, 'package.json'), 'utf8').replace(/^\uFEFF/, ''));
const VER = pj.version, NAME = pj.productName || 'FoxyNet', ID = pj.build.appId;
const EV = arg('electron-version', require(path.join(PROJECT, 'node_modules', 'electron', 'package.json')).version);
const CACHE = path.resolve(arg('cache', path.join(PROJECT, '..', '.cache', 'mac')));
const OUT = path.resolve(arg('out', path.join(PROJECT, 'dist-mac', `${NAME}-${VER}-arm64-mac.zip`)));
// что входит в приложение — как в build.files из package.json
const APP_FILES = ['main.js', 'preload.js', 'package.json', 'src', 'ui', 'assets'];

/* ---------- crc32 ---------- */
const T = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; T[n] = c >>> 0; }
const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

/* ---------- чтение zip ---------- */
function readZip(buf) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('это не zip-архив');
  const count = buf.readUInt16LE(e + 10); let off = buf.readUInt32LE(e + 16);
  if (count === 0xFFFF || off === 0xFFFFFFFF) throw new Error('zip64 не поддерживается');
  const list = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error('повреждённый zip');
    const nl = buf.readUInt16LE(off + 28), el = buf.readUInt16LE(off + 30), cl = buf.readUInt16LE(off + 32);
    const ent = { method: buf.readUInt16LE(off + 10), time: buf.readUInt16LE(off + 12), date: buf.readUInt16LE(off + 14), crc: buf.readUInt32LE(off + 16),
      csize: buf.readUInt32LE(off + 20), usize: buf.readUInt32LE(off + 24), mode: buf.readUInt32LE(off + 38) >>> 16, lo: buf.readUInt32LE(off + 42), name: buf.toString('utf8', off + 46, off + 46 + nl) };
    const ln = buf.readUInt16LE(ent.lo + 26), le = buf.readUInt16LE(ent.lo + 28), ds = ent.lo + 30 + ln + le;
    ent.data = buf.subarray(ds, ds + ent.csize); list.push(ent); off += 46 + nl + el + cl;
  }
  return list;
}
const unpack = (e) => (e.method === 0 ? Buffer.from(e.data) : zlib.inflateRawSync(e.data));

/* ---------- запись zip ---------- */
function dosNow() { const d = new Date(); return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() }; }
class Out {
  constructor(file) { this.fd = fs.openSync(file, 'w'); this.pos = 0; this.cd = []; }
  w(b) { fs.writeSync(this.fd, b); this.pos += b.length; }
  // e: {name, method, crc, csize, usize, data, mode, time, date}
  add(e) {
    const nb = Buffer.from(e.name, 'utf8'), h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(e.method, 8); h.writeUInt16LE(e.time, 10); h.writeUInt16LE(e.date, 12);
    h.writeUInt32LE(e.crc, 14); h.writeUInt32LE(e.csize, 18); h.writeUInt32LE(e.usize, 22); h.writeUInt16LE(nb.length, 26);
    const lo = this.pos; this.w(h); this.w(nb); this.w(e.data); this.cd.push({ e, nb, lo });
  }
  file(name, content, mode) {
    const d = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8'), z = zlib.deflateRawSync(d, { level: 6 }), t = dosNow();
    const st = z.length < d.length; this.add({ name, method: st ? 8 : 0, crc: crc32(d), csize: st ? z.length : d.length, usize: d.length, data: st ? z : d, mode: 0o100000 | mode, ...t });
  }
  link(name, target) {
    const d = Buffer.from(target, 'utf8'), t = dosNow();
    this.add({ name, method: 0, crc: crc32(d), csize: d.length, usize: d.length, data: d, mode: 0o120000 | 0o755, ...t });
  }
  dir(name, mode) { const t = dosNow(); this.add({ name: name.endsWith('/') ? name : name + '/', method: 0, crc: 0, csize: 0, usize: 0, data: Buffer.alloc(0), mode: 0o040000 | mode, ...t }); }
  close() {
    const start = this.pos;
    for (const { e, nb, lo } of this.cd) {
      const h = Buffer.alloc(46);
      h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE((3 << 8) | 20, 4); h.writeUInt16LE(20, 6); h.writeUInt16LE(0x0800, 8); h.writeUInt16LE(e.method, 10);
      h.writeUInt16LE(e.time, 12); h.writeUInt16LE(e.date, 14); h.writeUInt32LE(e.crc, 16); h.writeUInt32LE(e.csize, 20); h.writeUInt32LE(e.usize, 24);
      h.writeUInt16LE(nb.length, 28); h.writeUInt32LE(((e.mode << 16) >>> 0), 38); h.writeUInt32LE(lo, 42);
      this.w(h); this.w(nb);
    }
    const eo = Buffer.alloc(22); eo.writeUInt32LE(0x06054b50, 0); eo.writeUInt16LE(this.cd.length, 8); eo.writeUInt16LE(this.cd.length, 10);
    eo.writeUInt32LE(this.pos - start, 12); eo.writeUInt32LE(start, 16); this.w(eo); fs.closeSync(this.fd);
  }
}

/* ---------- «предохранители» Electron (fuses) ---------- */
// В Electron Framework после метки идут байты-флаги: '1' — включено, '0' — выключено.
// Выключаем запуск как Node.js (ELECTRON_RUN_AS_NODE), NODE_OPTIONS и флаги --inspect —
// иначе к собранной программе можно подключить отладчик в обход запрета инструментов разработчика.
const FUSE_SENTINEL = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX', 'ascii');
const FUSES_OFF = [0, 2, 3]; // RunAsNode, EnableNodeOptionsEnvironmentVariable, EnableNodeCliInspectArguments
function flipFuses(bin) {
  const at = bin.indexOf(FUSE_SENTINEL);
  if (at < 0 || bin.indexOf(FUSE_SENTINEL, at + 1) >= 0) throw new Error('не нашёл (или нашёл дважды) метку fuses в Electron Framework');
  const len = bin[at + FUSE_SENTINEL.length + 1], base = at + FUSE_SENTINEL.length + 2;
  for (const i of FUSES_OFF) { if (i >= len || ![0x30, 0x31].includes(bin[base + i])) throw new Error('неожиданный формат fuses'); bin[base + i] = 0x30; }
  return bin;
}

/* ---------- Info.plist (текстовый XML) ---------- */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function setKey(xml, key, val) {
  const re = new RegExp('(<key>' + key + '</key>\\s*)(<string>[\\s\\S]*?</string>|<true/>|<false/>)');
  const v = typeof val === 'boolean' ? (val ? '<true/>' : '<false/>') : '<string>' + esc(val) + '</string>';
  if (re.test(xml)) return xml.replace(re, (_, a) => a + v);
  return xml.replace(/<\/dict>\s*<\/plist>/, '\t<key>' + key + '</key>\n\t' + v + '\n</dict>\n</plist>');
}
const dropAsarIntegrity = (xml) => xml.replace(/<key>ElectronAsarIntegrity<\/key>\s*<dict>\s*<key>[^<]*<\/key>\s*<dict>[\s\S]*?<\/dict>\s*<\/dict>\s*/, '');
function mainPlist(xml) {
  xml = dropAsarIntegrity(xml);
  const set = { CFBundleDisplayName: NAME, CFBundleName: NAME, CFBundleExecutable: NAME, CFBundleIdentifier: ID, CFBundleShortVersionString: VER, CFBundleVersion: VER,
    LSApplicationCategoryType: 'public.app-category.utilities', LSMinimumSystemVersion: '12.0' };
  for (const k in set) xml = setKey(xml, k, set[k]);
  return xml;
}
function helperPlist(xml, helper) {
  xml = xml.replace(/com\.github\.Electron/g, ID).replace(/Electron Helper/g, NAME + ' Helper');
  xml = setKey(xml, 'CFBundleName', helper); xml = setKey(xml, 'CFBundleDisplayName', helper); xml = setKey(xml, 'CFBundleExecutable', helper);
  return xml;
}

// .icns из PNG: macOS понимает PNG внутри icns (ic07 — 128, ic08 — 256, ic09 — 512, ic10 — 1024)
function icnsFromPng(png) {
  const w = png.readUInt32BE(16);
  const type = { 128: 'ic07', 256: 'ic08', 512: 'ic09', 1024: 'ic10' }[w];
  if (!type) return null;
  const ent = Buffer.concat([Buffer.from(type, 'ascii'), Buffer.alloc(4), png]); ent.writeUInt32BE(ent.length, 4);
  const head = Buffer.alloc(8); head.write('icns', 0, 'ascii'); head.writeUInt32BE(8 + ent.length, 4);
  return Buffer.concat([head, ent]);
}

/* ---------- файлы приложения ---------- */
function walk(abs, rel, fn) {
  const st = fs.statSync(abs);
  if (!st.isDirectory()) return fn(rel, abs, false);
  fn(rel, null, true);
  for (const n of fs.readdirSync(abs).sort()) walk(path.join(abs, n), rel + '/' + n, fn);
}

/* ---------- загрузка с кэшем ---------- */
async function cached(file, url, minSize, what) {
  if (fs.existsSync(file) && fs.statSync(file).size >= minSize) return fs.readFileSync(file);
  console.log(`Скачиваю ${what} (один раз): ${url}`);
  const r = await fetch(url); if (!r.ok) throw new Error(`не удалось скачать ${what}: HTTP ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer()); fs.writeFileSync(file + '.part', b); fs.renameSync(file + '.part', file);
  return b;
}

/* ---------- обход DPI и Telegram-прокси (только при сборке на Mac) ---------- */
// tpws из zapret: готовый из релиза падает на новых macOS (мало стека у потоков поиска адресов) —
// собираем из исходников того же релиза с увеличенным стеком. Нужны инструменты командной строки Xcode.
const ZAPRET_VER = 'v72.13';
async function buildTpws() {
  const out = path.join(CACHE, `tpws-${ZAPRET_VER}`);
  if (fs.existsSync(out)) return fs.readFileSync(out);
  const tgz = await cached(path.join(CACHE, `zapret-${ZAPRET_VER}.tar.gz`), `https://github.com/bol-van/zapret/releases/download/${ZAPRET_VER}/zapret-${ZAPRET_VER}.tar.gz`, 1e6, `zapret ${ZAPRET_VER} (исходники tpws)`);
  const work = path.join(CACHE, 'tpws-build');
  fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true });
  fs.writeFileSync(path.join(work, 'z.tgz'), tgz);
  const run = (cmd, args, cwd) => { const r = spawnSync(cmd, args, { cwd, encoding: 'utf8' }); if (r.status !== 0) throw new Error(`${cmd}: ${(r.stderr || r.stdout || '').trim().slice(-400)}`); };
  run('tar', ['-xzf', 'z.tgz', `zapret-${ZAPRET_VER}/tpws`], work);
  const src = path.join(work, `zapret-${ZAPRET_VER}`, 'tpws');
  const res = path.join(src, 'resolver.c');
  const code = fs.readFileSync(res, 'utf8'), fixed = code.replace('PTHREAD_STACK_MIN>32768 ? PTHREAD_STACK_MIN : 32768', 'PTHREAD_STACK_MIN>524288 ? PTHREAD_STACK_MIN : 524288');
  if (fixed === code) throw new Error('tpws: не нашёл размер стека в resolver.c — проверьте новую версию zapret');
  fs.writeFileSync(res, fixed);
  console.log(`Собираю tpws ${ZAPRET_VER} для Mac…`);
  run('make', ['mac'], src);
  fs.copyFileSync(path.join(src, 'tpws'), out);
  fs.rmSync(work, { recursive: true, force: true });
  return fs.readFileSync(out);
}

// TG WS Proxy для Mac: .dmg из релиза (проверка контрольной суммы из GitHub), из него — «TG WS Proxy.app»
async function tgwsApp(tag) {
  const dir = path.join(CACHE, `tgws-${tag}`), app = path.join(dir, 'TG WS Proxy.app');
  if (fs.existsSync(path.join(app, 'Contents', 'MacOS', 'TgWsProxy'))) return app;
  const asset = 'TgWsProxy_macos_universal.dmg';
  const rel = await (await fetch(`https://api.github.com/repos/Flowseal/tg-ws-proxy/releases/tags/${tag}`, { headers: { 'User-Agent': 'FoxyNet' } })).json();
  const a = (rel.assets || []).find(x => x.name === asset);
  if (!a) throw new Error(`в релизе tg-ws-proxy ${tag} нет ${asset}`);
  const dmg = await cached(path.join(CACHE, `tgws-${tag}.dmg`), a.browser_download_url, 1e6, `TG WS Proxy ${tag} для Mac (≈36 МБ)`);
  const want = (a.digest || '').replace(/^sha256:/, '');
  if (want && crypto.createHash('sha256').update(dmg).digest('hex') !== want) { fs.unlinkSync(path.join(CACHE, `tgws-${tag}.dmg`)); throw new Error('TG WS Proxy: контрольная сумма не совпала'); }
  const mnt = path.join(CACHE, 'tgws-mnt');
  fs.mkdirSync(mnt, { recursive: true });
  let r = spawnSync('hdiutil', ['attach', '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', mnt, path.join(CACHE, `tgws-${tag}.dmg`)], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('не удалось открыть образ TG WS Proxy: ' + (r.stderr || '').trim());
  try {
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    r = spawnSync('ditto', [path.join(mnt, 'TG WS Proxy.app'), app]);
    if (r.status !== 0) throw new Error('не удалось скопировать TG WS Proxy.app');
  } finally { spawnSync('hdiutil', ['detach', mnt, '-force']); fs.rmSync(mnt, { recursive: true, force: true }); }
  return app;
}

// Папка (с символьными ссылками, как в .app) → zip
function addTree(out, abs, name) {
  const st = fs.lstatSync(abs);
  if (st.isSymbolicLink()) return out.link(name, fs.readlinkSync(abs));
  if (st.isDirectory()) { out.dir(name, 0o755); for (const n of fs.readdirSync(abs).sort()) addTree(out, path.join(abs, n), name + '/' + n); return; }
  out.file(name, fs.readFileSync(abs), st.mode & 0o111 ? 0o755 : 0o644);
}

/* ---------- установщик внутри архива ---------- */
const INSTALLER = `#!/bin/bash
# Установка ${NAME}: снимает «карантин», ставит подпись (без неё Apple Silicon не запустит приложение), копирует в «Программы» и открывает.
cd "$(dirname "$0")" || exit 1
echo "Ставим ${NAME}…"
pkill -x ${NAME} 2>/dev/null; pkill -x AELINK 2>/dev/null; sleep 1
xattr -cr ${NAME}.app
codesign --force --deep --sign - ${NAME}.app || { echo "Не удалось поставить подпись"; read -n 1 -p "Нажмите любую клавишу…"; exit 1; }
rm -rf /Applications/${NAME}.app
ditto ${NAME}.app /Applications/${NAME}.app || { echo "Не удалось скопировать в «Программы»"; read -n 1 -p "Нажмите любую клавишу…"; exit 1; }
xattr -cr /Applications/${NAME}.app
open /Applications/${NAME}.app
echo "Готово. Это окно можно закрыть."
echo "При первом включении VPN macOS спросит пароль администратора — это нужно, чтобы VPN мог управлять сетью."
`;

// --dev-engines: только подготовить tpws и TG WS Proxy для запуска без сборки (.cache/mac/dev-engines)
async function devEngines() {
  const versions = JSON.parse(fs.readFileSync(path.join(PROJECT, 'engines', 'versions.json'), 'utf8'));
  const dir = path.join(CACHE, 'dev-engines');
  fs.mkdirSync(path.join(dir, 'tpws'), { recursive: true }); fs.mkdirSync(path.join(dir, 'tgws'), { recursive: true });
  const exe = path.join(dir, 'tpws', 'tpws');
  if (!fs.existsSync(exe)) fs.writeFileSync(exe, await buildTpws(), { mode: 0o755 });
  const app = path.join(dir, 'tgws', 'TG WS Proxy.app');
  if (!fs.existsSync(app)) { const r = spawnSync('ditto', [await tgwsApp(versions.tgws), app]); if (r.status !== 0) throw new Error('не удалось скопировать TG WS Proxy'); }
}

async function main() {
  fs.mkdirSync(CACHE, { recursive: true });
  if (process.argv.includes('--dev-engines')) return devEngines();
  // 1. Electron для Mac
  const ez = await cached(path.join(CACHE, `electron-v${EV}-darwin-arm64.zip`),
    `https://github.com/electron/electron/releases/download/v${EV}/electron-v${EV}-darwin-arm64.zip`, 50e6, `Electron ${EV} для Mac (≈120 МБ)`);
  // 2. mihomo для Mac — той же версии, что встроена в Windows-сборку
  const versions = JSON.parse(fs.readFileSync(path.join(PROJECT, 'engines', 'versions.json'), 'utf8'));
  const mv = versions.mihomo;
  const mgz = await cached(path.join(CACHE, `mihomo-darwin-arm64-${mv}.gz`),
    `https://github.com/MetaCubeX/mihomo/releases/download/${mv}/mihomo-darwin-arm64-${mv}.gz`, 1e6, `mihomo ${mv} для Mac`);
  const mihomo = zlib.gunzipSync(mgz);
  if (mihomo.readUInt32LE(0) !== 0xFEEDFACF) throw new Error('скачанный mihomo — не программа для Mac');

  console.log(`Собираю ${NAME} ${VER} (Electron ${EV}, mihomo ${mv})`);
  const src = readZip(ez);
  const png = path.join(PROJECT, 'assets', 'icon.png');
  const icon = fs.existsSync(png) ? icnsFromPng(fs.readFileSync(png)) : null;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const out = new Out(OUT);
  const P = NAME + '.app/';
  for (const e of src) {
    if (!e.name.startsWith('Electron.app/')) {   // LICENSE и прочее из корня архива кладём внутрь приложения
      if (/^(LICENSE|LICENSES\.chromium\.html)$/.test(e.name)) out.add({ ...e, name: P + 'Contents/Resources/' + e.name });
      continue;
    }
    let name = P + e.name.slice('Electron.app/'.length);
    if (name === P + 'Contents/Resources/default_app.asar') continue;
    if (name === P + 'Contents/MacOS/Electron') name = P + 'Contents/MacOS/' + NAME;
    name = name.replace(/Electron Helper/g, NAME + ' Helper');
    if (name === P + 'Contents/Resources/electron.icns' && icon) { out.file(name, icon, 0o644); continue; }
    if (name === P + 'Contents/Info.plist') { out.file(name, mainPlist(unpack(e).toString('utf8')), 0o644); continue; }
    const hm = new RegExp('^' + NAME + '\\.app/Contents/Frameworks/(' + NAME + ' Helper[^/]*)\\.app/Contents/Info\\.plist$').exec(name);
    if (hm) { out.file(name, helperPlist(unpack(e).toString('utf8'), hm[1]), 0o644); continue; }
    if (name === P + 'Contents/Frameworks/Electron Framework.framework/Versions/A/Electron Framework') { out.file(name, flipFuses(unpack(e)), 0o755); continue; }
    out.add({ ...e, name });
  }
  // приложение
  let files = 0;
  const appDir = P + 'Contents/Resources/app';
  out.dir(appDir, 0o755);
  for (const f of APP_FILES) {
    walk(path.join(PROJECT, f), f, (rel, abs, isDir) => {
      const name = appDir + '/' + rel;
      if (isDir) out.dir(name, 0o755); else { out.file(name, fs.readFileSync(abs), 0o644); files++; }
    });
  }
  // движки: VPN (mihomo), обход DPI (tpws + списки zapret), Telegram-прокси (TG WS Proxy)
  const eng = P + 'Contents/Resources/engines';
  out.dir(eng, 0o755); out.dir(eng + '/mihomo', 0o755);
  out.file(eng + '/mihomo/mihomo', mihomo, 0o755);
  const ver = { mihomo: mv };
  let readme = `mihomo/mihomo — mihomo (Clash Meta) ${mv}, darwin-arm64\n  https://github.com/MetaCubeX/mihomo/releases/tag/${mv}\n  Лицензия GPL-3.0, исходный код — по ссылке выше.\n`;
  if (process.platform === 'darwin') {
    out.dir(eng + '/tpws', 0o755);
    out.file(eng + '/tpws/tpws', await buildTpws(), 0o755);
    out.dir(eng + '/zapret', 0o755);
    addTree(out, path.join(PROJECT, 'engines', 'zapret', 'lists'), eng + '/zapret/lists');
    const tv = versions.tgws;
    out.dir(eng + '/tgws', 0o755);
    addTree(out, await tgwsApp(tv), eng + '/tgws/TG WS Proxy.app');
    Object.assign(ver, { tpws: ZAPRET_VER, zapret: versions.zapret, tgws: tv });
    readme += `\ntpws/tpws — tpws из zapret ${ZAPRET_VER} (bol-van), собран из исходников с увеличенным стеком потоков\n  https://github.com/bol-van/zapret · лицензия MIT\n`
      + `zapret/lists — списки сайтов zapret-discord-youtube ${versions.zapret} (Flowseal) · лицензия MIT\n`
      + `tgws/TG WS Proxy.app — tg-ws-proxy ${tv} (Flowseal)\n  https://github.com/Flowseal/tg-ws-proxy · лицензия MIT\n`;
  } else console.warn('ВНИМАНИЕ: сборка не на Mac — обход DPI и Telegram-прокси в архив не входят (нужны инструменты macOS)');
  out.file(eng + '/versions.json', JSON.stringify(ver, null, 2), 0o644);
  out.file(eng + '/README.txt', readme, 0o644);
  out.file(`Установить ${NAME}.command`, INSTALLER, 0o755);
  out.close();
  console.log(`Готово: ${OUT}\n  файлов приложения: ${files}, ${(fs.statSync(OUT).size / 1048576).toFixed(0)} МБ`);
}
main().catch((e) => { console.error('ОШИБКА: ' + (e && e.message || e)); process.exit(1); });
