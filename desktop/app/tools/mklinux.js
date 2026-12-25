// Сборка FoxyNet для Linux (Ubuntu, x64) на любой системе с Node.js.
// Берём официальный Electron для Linux, переименовываем исполняемый файл, кладём
// приложение (resources/app) и движки (resources/engines: mihomo, tpws, списки zapret, TG WS Proxy),
// добавляем установщик в ~/.local/opt и упаковываем в tar.gz.
// Запуск: node tools/mklinux.js [--out dist-linux/FoxyNet-<версия>-linux-x64.tar.gz] [--dev-engines]
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib'), crypto = require('crypto');
const { spawnSync } = require('child_process');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const PROJECT = path.resolve(__dirname, '..');
const pj = JSON.parse(fs.readFileSync(path.join(PROJECT, 'package.json'), 'utf8').replace(/^\uFEFF/, ''));
const VER = pj.version, NAME = pj.productName || 'FoxyNet';
const EV = arg('electron-version', require(path.join(PROJECT, 'node_modules', 'electron', 'package.json')).version);
const CACHE = path.resolve(arg('cache', path.join(PROJECT, '..', '.cache', 'linux')));
const OUT = path.resolve(arg('out', path.join(PROJECT, 'dist-linux', `${NAME}-${VER}-linux-x64.tar.gz`)));
const APP_FILES = ['main.js', 'preload.js', 'package.json', 'src', 'ui', 'assets'];
const TPWS = path.join(PROJECT, 'tools', 'linux-x64', 'tpws');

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
    const ent = { method: buf.readUInt16LE(off + 10), crc: buf.readUInt32LE(off + 16),
      csize: buf.readUInt32LE(off + 20), usize: buf.readUInt32LE(off + 24), mode: buf.readUInt32LE(off + 38) >>> 16, lo: buf.readUInt32LE(off + 42),
      name: buf.toString('utf8', off + 46, off + 46 + nl) };
    const ln = buf.readUInt16LE(ent.lo + 26), le = buf.readUInt16LE(ent.lo + 28), ds = ent.lo + 30 + ln + le;
    ent.data = buf.subarray(ds, ds + ent.csize); list.push(ent); off += 46 + nl + el + cl;
  }
  return list;
}
const unpack = (e) => (e.method === 0 ? Buffer.from(e.data) : zlib.inflateRawSync(e.data));

async function cached(file, url, minSize, what) {
  if (fs.existsSync(file) && fs.statSync(file).size >= minSize) return fs.readFileSync(file);
  console.log(`Скачиваю ${what} (один раз): ${url}`);
  const r = await fetch(url, { redirect: 'follow' }); if (!r.ok) throw new Error(`не удалось скачать ${what}: HTTP ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer()); fs.writeFileSync(file + '.part', b); fs.renameSync(file + '.part', file);
  return b;
}
function isElf(buf) { return buf.length > 64 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46; }

function copyTree(src, dst, mode) {
  const st = fs.statSync(src);
  if (st.isDirectory()) { fs.mkdirSync(dst, { recursive: true }); for (const n of fs.readdirSync(src)) copyTree(path.join(src, n), path.join(dst, n), mode); return; }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  fs.chmodSync(dst, mode || (st.mode & 0o777));
}

function writeFile(file, data, mode = 0o644) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  fs.chmodSync(file, mode);
}

// движки для Linux: mihomo и TG WS Proxy из релизов GitHub (в кэш), tpws — собранный из исходников zapret
async function downloadEngines() {
  fs.mkdirSync(CACHE, { recursive: true });
  const versions = JSON.parse(fs.readFileSync(path.join(PROJECT, 'engines', 'versions.json'), 'utf8'));
  const mv = versions.mihomo, tv = versions.tgws;
  const mgz = await cached(path.join(CACHE, `mihomo-linux-amd64-compatible-${mv}.gz`),
    `https://github.com/MetaCubeX/mihomo/releases/download/${mv}/mihomo-linux-amd64-compatible-${mv}.gz`, 1e6, `mihomo ${mv} для Linux`);
  const mihomo = zlib.gunzipSync(mgz);
  if (!isElf(mihomo)) throw new Error('скачанный mihomo — не ELF-программа Linux');
  const rel = await (await fetch(`https://api.github.com/repos/Flowseal/tg-ws-proxy/releases/tags/${tv}`, { headers: { 'User-Agent': 'FoxyNet' } })).json();
  const ta = (rel.assets || []).find(x => x.name === 'TgWsProxy_linux_amd64');
  if (!ta) throw new Error(`в релизе tg-ws-proxy ${tv} нет TgWsProxy_linux_amd64`);
  const tgws = await cached(path.join(CACHE, `TgWsProxy_linux_amd64-${tv}`), ta.browser_download_url, 1e6, `TG WS Proxy ${tv} для Linux (≈57 МБ)`);
  const want = (ta.digest || '').replace(/^sha256:/, '');
  if (want && crypto.createHash('sha256').update(tgws).digest('hex') !== want) {
    fs.unlinkSync(path.join(CACHE, `TgWsProxy_linux_amd64-${tv}`));
    throw new Error('TG WS Proxy: контрольная сумма не совпала');
  }
  if (!isElf(tgws)) throw new Error('скачанный TG WS Proxy — не ELF-программа Linux');
  return { versions, mv, tv, mihomo, tgws };
}

async function devEngines() {
  const { versions, mv, tv, mihomo, tgws } = await downloadEngines();
  const dir = path.join(CACHE, 'dev-engines');
  writeFile(path.join(dir, 'mihomo', 'mihomo'), mihomo, 0o755);
  writeFile(path.join(dir, 'tgws', 'TgWsProxy'), tgws, 0o755);
  writeFile(path.join(dir, 'tpws', 'tpws'), fs.readFileSync(TPWS), 0o755);
  writeFile(path.join(dir, 'versions.json'), JSON.stringify({ mihomo: mv, tgws: tv, tpws: versions.tpws || 'v72.13' }, null, 2));
  console.log('Движки для запуска без сборки готовы:', dir);
}

function installerText() {
  return `#!/bin/bash
# Установка FoxyNet (Linux x64) в ~/.local/opt/FoxyNet без прав root и ярлык в меню приложений.
set -e
cd "$(dirname "$0")"
APP_SRC="$PWD/FoxyNet"
DEST="$HOME/.local/opt/FoxyNet"
ICON_DIR="$HOME/.local/share/icons/hicolor/512x512/apps"
DESKTOP_DIR="$HOME/.local/share/applications"
echo "Устанавливаю FoxyNet…"
pkill -x FoxyNet.bin 2>/dev/null || true
pkill -x FoxyNet 2>/dev/null || true
sleep 1
mkdir -p "$(dirname "$DEST")" "$ICON_DIR" "$DESKTOP_DIR" "$HOME/.local/bin"
rm -rf "$DEST"
cp -a "$APP_SRC" "$DEST"
cp -f "$DEST/resources/app/assets/icon.png" "$ICON_DIR/foxynet.png"
MISSING="$(ldd "$DEST/FoxyNet.bin" 2>/dev/null | awk '/not found/{print $1}' | sort -u | paste -sd ' ' -)"
if [ -n "$MISSING" ]; then
  echo "Внимание: не найдены библиотеки Electron: $MISSING"
  echo "Установите: sudo apt install -y libnss3 libatk-bridge2.0-0 libgtk-3-0 libgbm1 libasound2t64 libxss1 libxtst6"
fi
cat > "$DESKTOP_DIR/foxynet.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=FoxyNet
Comment=FoxyNet VPN client
Exec="$DEST/FoxyNet"
Icon=foxynet
Terminal=false
Categories=Network;Utility;
StartupNotify=true
StartupWMClass=FoxyNet
DESKTOP
chmod 644 "$DESKTOP_DIR/foxynet.desktop"
ln -sf "$DEST/FoxyNet" "$HOME/.local/bin/foxynet" 2>/dev/null || true
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1 || true
echo "Готово: FoxyNet установлен в $DEST, ярлык — в меню приложений."
echo "Запуск: $DEST/FoxyNet (или foxynet, если ~/.local/bin в PATH)."
`;
}

const WRAPPER = `#!/bin/bash
DIR="$(cd "$(dirname "$0")" && pwd)"
exec "$DIR/FoxyNet.bin" --no-sandbox "$@"
`;

function addTree(outDir, srcDir, rel = '') {
  const st = fs.statSync(srcDir);
  if (st.isDirectory()) {
    fs.mkdirSync(path.join(outDir, rel), { recursive: true });
    for (const n of fs.readdirSync(srcDir).sort()) addTree(outDir, path.join(srcDir, n), path.join(rel, n));
    return;
  }
  writeFile(path.join(outDir, rel), fs.readFileSync(srcDir), st.mode & 0o111 ? 0o755 : 0o644);
}

async function main() {
  fs.mkdirSync(CACHE, { recursive: true });
  if (process.argv.includes('--dev-engines')) return devEngines();
  if (!fs.existsSync(TPWS)) throw new Error('Нет tools/linux-x64/tpws — соберите tpws из исходников zapret');
  const tpws = fs.readFileSync(TPWS);
  if (!isElf(tpws)) throw new Error('tools/linux-x64/tpws — не ELF-программа Linux');
  const { versions, mv, tv, mihomo, tgws } = await downloadEngines();
  const ez = await cached(path.join(CACHE, `electron-v${EV}-linux-x64.zip`),
    `https://github.com/electron/electron/releases/download/v${EV}/electron-v${EV}-linux-x64.zip`, 50e6, `Electron ${EV} для Linux (≈110 МБ)`);

  console.log(`Собираю ${NAME} ${VER} для Linux x64 (Electron ${EV}, mihomo ${mv})`);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'foxynet-linux-'));
  const appDir = path.join(work, 'FoxyNet');
  fs.mkdirSync(appDir, { recursive: true });
  let count = 0;
  for (const e of readZip(ez)) {
    const name = e.name.replace(/^\/+/, '');
    if (!name || name.endsWith('/')) continue;
    if (/^electron(-v[^/]+)?\/electron$/.test(name) || name === 'electron') {
      writeFile(path.join(appDir, 'FoxyNet.bin'), unpack(e), 0o755); count++; continue;
    }
    if (name === 'resources/default_app.asar') continue;
    const mode = (e.mode & 0xF000) === 0xA000 ? 0o777 : ((e.mode & 0o111) ? 0o755 : 0o644);
    const dest = path.join(appDir, name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if ((e.mode & 0xF000) === 0xA000) { try { fs.symlinkSync(unpack(e).toString('utf8'), dest); } catch {} }
    else { fs.writeFileSync(dest, unpack(e)); fs.chmodSync(dest, mode); }
    count++;
  }
  if (!fs.existsSync(path.join(appDir, 'FoxyNet.bin'))) throw new Error('в архиве Electron не найден electron');
  writeFile(path.join(appDir, 'FoxyNet'), WRAPPER, 0o755);

  // приложение в resources/app (распакованным деревом, без asar)
  const resApp = path.join(appDir, 'resources', 'app');
  for (const f of APP_FILES) addTree(resApp, path.join(PROJECT, f), f);

  // движки
  const eng = path.join(appDir, 'resources', 'engines');
  writeFile(path.join(eng, 'mihomo', 'mihomo'), mihomo, 0o755);
  writeFile(path.join(eng, 'tpws', 'tpws'), tpws, 0o755);
  writeFile(path.join(eng, 'tgws', 'TgWsProxy'), tgws, 0o755);
  const tgLicense = path.join(PROJECT, 'engines', 'tgws', 'LICENSE.txt');
  if (fs.existsSync(tgLicense)) fs.copyFileSync(tgLicense, path.join(eng, 'tgws', 'LICENSE.txt'));
  addTree(eng, path.join(PROJECT, 'engines', 'zapret', 'lists'), 'zapret/lists');
  const versionsOut = { mihomo: mv, tpws: versions.tpws || 'v72.13', zapret: versions.zapret, tgws: tv };
  fs.writeFileSync(path.join(eng, 'versions.json'), JSON.stringify(versionsOut, null, 2));
  const readme = `Движки FoxyNet для Linux x64

mihomo/mihomo — mihomo (Clash Meta) ${mv}, linux-amd64-compatible
  https://github.com/MetaCubeX/mihomo/releases/tag/${mv}
  Лицензия GPL-3.0.

tpws/tpws — tpws из zapret ${versionsOut.tpws} (bol-van), собран из исходников для Linux x86_64
  https://github.com/bol-van/zapret · лицензия MIT
  Дополнительно: --connect-bind-iface (SO_BINDTODEVICE), чтобы выходить мимо туннеля.

zapret/lists — списки сайтов zapret-discord-youtube ${versions.zapret} (Flowseal) · лицензия MIT

tgws/TgWsProxy — TG WS Proxy ${tv} (Flowseal), linux-amd64
  https://github.com/Flowseal/tg-ws-proxy · лицензия MIT
`;
  fs.writeFileSync(path.join(eng, 'README.txt'), readme);
  writeFile(path.join(work, 'Install FoxyNet.sh'), installerText(), 0o755);

  // tar.gz (без macOS-расширенных атрибутов)
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.rmSync(OUT, { force: true });
  const env = { ...process.env, COPYFILE_DISABLE: '1' };
  const r = spawnSync('tar', ['-czf', OUT, '-C', work, 'FoxyNet', 'Install FoxyNet.sh'], { env, encoding: 'utf8' });
  fs.rmSync(work, { recursive: true, force: true });
  if (r.status !== 0) throw new Error('tar: ' + (r.stderr || r.stdout || '').trim().slice(-400));
  console.log(`Готово: ${OUT}\n  файлов Electron: ${count}, ${(fs.statSync(OUT).size / 1048576).toFixed(0)} МБ`);
}
main().catch((e) => { console.error('ОШИБКА: ' + (e && e.message || e)); process.exit(1); });
