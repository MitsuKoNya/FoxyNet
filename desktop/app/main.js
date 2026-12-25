'use strict';

const { app, BrowserWindow, ipcMain, shell, safeStorage, Tray, nativeImage, dialog, session, screen, clipboard, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');

const { JsonFile, DEFAULT_SETTINGS, DEFAULT_PROFILES } = require('./src/store');
const profiles = require('./src/profiles');
const { Engines, checkSites, probeSites, tcpPing } = require('./src/engines');
const geodata = require('./src/geodata');
const mcfg = require('./src/mihomo-config');
const admin = require('./src/admin');
const country = require('./src/country');
const { LanShare, testAuth, randomPassword, localIps, BEACON_PORT, USER: SHARE_USER } = require('./src/lanshare');
const hotspot = require('./src/hotspot');
const dns = require('dns').promises;
const { Components } = require('./src/components');
const { AutoUpdate } = require('./src/autoupdate');
const { AppUpdate, isNetError } = require('./src/appupdate');
const { GITHUB_URL } = require('./src/github');
const { TgWs } = require('./src/tgws');

// Внутреннее имя AELINK оставляем прежним: от него зависят папка данных пользователя
// (%APPDATA%/AELINK, ~/Library/Application Support/AELINK) и ключ шифрования профилей
// (Keychain «AELINK Safe Storage»). Так подписки и настройки сохраняются после переименования в FoxyNet.
app.setName('AELINK');

if (!app.requestSingleInstanceLock()) { app.quit(); }

const MAC = process.platform === 'darwin';
const LINUX = process.platform === 'linux';
const UNIX = MAC || LINUX;

// Собранная программа: без инструментов разработчика (при запуске без сборки они остаются для отладки).
// Запуск с флагами отладки сразу закрывается, в меню нет «Toggle Developer Tools» и перезагрузки,
// а если инструменты всё же откроются — тут же закрываем их в любом окне.
if (app.isPackaged) {
  if (process.argv.some((a) => /^--(remote-debugging-(port|pipe)|inspect(-brk|-port)?)\b/.test(a))) app.exit(0);
  app.on('web-contents-created', (_e, wc) => wc.on('devtools-opened', () => wc.closeDevTools()));
  app.whenReady().then(() => Menu.setApplicationMenu(Menu.buildFromTemplate([...(MAC ? [{ role: 'appMenu' }] : []), { role: 'editMenu' }, { role: 'windowMenu' }])));
}

let win = null, tray = null, trayWin = null, canShowWindow = false, rendererReadyToShow = false;
let components = null, autoupd = null, appUpdate = null, tgws = null, updTimer = null, lan = null;
let engines = null;
let settings = null, profStore = null;
let quitting = false;
const startHidden = process.argv.includes('--hidden');

const enc = (text) => {
  try { if (safeStorage.isEncryptionAvailable()) return safeStorage.encryptString(text); }
  catch (e) { if (!LINUX) throw e; }
  if (LINUX) return Buffer.concat([Buffer.from('FOXPLAIN:'), Buffer.from(text, 'utf8')]);
  throw new Error('Шифрование Windows недоступно');
};
const dec = (buf) => {
  if (LINUX && buf.subarray(0, 9).toString() === 'FOXPLAIN:') return buf.subarray(9).toString('utf8');
  return safeStorage.decryptString(buf);
};

// Язык интерфейса: из настроек или как в Windows
function uiLang() {
  const l = settings && settings.data.app.lang;
  if (l === 'ru' || l === 'en') return l;
  return /^ru/i.test(app.getLocale()) ? 'ru' : 'en';
}
const L = (ru, en) => (uiLang() === 'en' ? en : ru);
ipcMain.on('app:lang', (e) => { e.returnValue = uiLang(); });

function send(ch, data) { for (const w of [win, trayWin]) if (w && !w.isDestroyed()) w.webContents.send(ch, data); }

// Команда для перезапуска/автозапуска (в разработке — electron.exe + папка приложения)
function selfCommand() {
  if (app.isPackaged && LINUX) {
    // Linux: запускаем через обёртку FoxyNet (она добавляет --no-sandbox для Ubuntu)
    const wrapper = path.join(path.dirname(process.execPath), 'FoxyNet');
    if (fs.existsSync(wrapper)) return { exe: wrapper, args: [] };
    return { exe: process.execPath, args: ['--no-sandbox'] };
  }
  return app.isPackaged ? { exe: process.execPath, args: [] } : { exe: process.execPath, args: [app.getAppPath()] };
}
function linuxAutostartFile() { return path.join(app.getPath('appData'), 'autostart', 'foxynet.desktop'); }
function autostartGet() {
  if (MAC) return app.getLoginItemSettings().openAtLogin;
  if (LINUX) return fs.existsSync(linuxAutostartFile());
  return admin.autostartGet();
}
function desktopQuote(v) { return '"' + String(v).replace(/([\\"`$])/g, '\\$1') + '"'; }
function autostartSet(on) {
  if (MAC) {
    if (typeof on === 'boolean') app.setLoginItemSettings({ openAtLogin: on });
    return app.getLoginItemSettings().openAtLogin;
  }
  if (LINUX) {
    const file = linuxAutostartFile();
    if (!on) { try { fs.unlinkSync(file); } catch {} return false; }
    const { exe, args } = selfCommand();
    const exec = [exe, ...args, '--hidden'].map(desktopQuote).join(' ');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `[Desktop Entry]\nType=Application\nName=FoxyNet\nComment=FoxyNet VPN client\nExec=${exec}\nIcon=${path.join(__dirname, 'assets', 'icon.png')}\nTerminal=false\nStartupNotify=false\nX-GNOME-Autostart-enabled=true\n`);
    return true;
  }
  if (!admin.isAdmin()) return admin.autostartGet();
  const { exe, args } = selfCommand();
  return admin.autostartSet(on, exe, [...args, '--hidden']);
}

// ---------- профили ----------
// Активный профиль всегда существует, если есть хоть один профиль
function ensureActive() {
  const all = profStore.data.groups.flatMap(g => g.items);
  if (!all.some(i => i.id === settings.data.activeProfile)) {
    settings.data.activeProfile = all.length ? all[0].id : null;
    settings.save();
  }
}

function profilesView() {
  const strip = (it) => ({ id: it.id, name: it.name, label: it.label, cc: it.cc || null, proto: it.proto || null, server: it.server || null, ip: it.ip || null });
  ensureActive();
  return {
    active: settings.data.activeProfile,
    groups: profStore.data.groups.map(g => ({ id: g.id, name: g.name, type: g.type, updated: g.updated || null, items: g.items.map(strip) })),
  };
}

function findItem(id) {
  for (const g of profStore.data.groups) { const it = g.items.find(i => i.id === id); if (it) return it; }
  return null;
}

function activeProxy() {
  ensureActive();
  const it = findItem(settings.data.activeProfile);
  if (!it) throw new Error('Нет VPN-профиля — добавьте свой ключ во вкладке «Профили»');
  return profiles.parse(it.link);
}

const newId = () => crypto.randomBytes(6).toString('hex');

function makeItem(link) {
  const r = profiles.parse(link);
  return { id: newId(), name: r.name, label: r.label, link, cc: country.fromName(r.name), proto: r.proxy.type, server: r.proxy.server };
}

// ---------- страна и IP серверов ----------
let geoLoading = null;
async function ensureGeoTable() {
  if (country.hasTable()) return true;
  if (!geoLoading) geoLoading = (async () => {
    const dir = path.join(app.getPath('userData'), 'mihomo');
    const file = path.join(dir, 'GeoIP.dat');
    if (!require('fs').existsSync(file)) { try { await geodata.ensureGeoIPOnly(dir); } catch { return false; } }
    try { country.loadGeoIP(file); return true; } catch { return false; }
  })().finally(() => { geoLoading = null; });
  return geoLoading;
}

let enriching = false;
async function enrichProfiles(force) {
  if (enriching) return; enriching = true;
  try {
    const items = profStore.data.groups.flatMap(g => g.items);
    let changed = false;
    for (const it of items) {
      if (!force && it.ip && it.cc) continue;
      let server;
      try { server = profiles.parse(it.link).proxy.server; } catch { continue; }
      if (it.server !== server) { it.server = server; changed = true; }
      let ip = require('net').isIP(server) ? server : null;
      if (!ip) { try { ip = (await dns.lookup(server, { family: 4 })).address; } catch {} }
      if (ip && ip !== it.ip) { it.ip = ip; changed = true; }
      if (!it.cc) { it.cc = country.fromName(it.name); if (it.cc) changed = true; }
      if (!it.cc && ip && await ensureGeoTable()) { it.cc = country.fromIp(ip); if (it.cc) changed = true; }
    }
    if (changed) { profStore.save(); send('profiles-updated', profilesView()); }
  } finally { enriching = false; }
}

async function fetchSubscription(url) {
  if (!/^https?:\/\//i.test(url)) throw new Error('Нужна ссылка http(s)://');
  const r = await fetch(url, { headers: { 'User-Agent': 'v2rayN/7.0 FoxyNet' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('Подписка ответила ' + r.status);
  let res;
  try { res = profiles.parseSubscription(await r.text()); } catch (e) { res = { items: [], bad: 0, err: e }; }
  if (!res.items.length) {
    // некоторые сервисы отдают полный список только клиентам Clash/mihomo
    const r2 = await fetch(url, { headers: { 'User-Agent': 'clash.meta/1.19 mihomo FoxyNet' }, signal: AbortSignal.timeout(20000) });
    if (r2.ok) { try { res = profiles.parseSubscription(await r2.text()); } catch (e) { if (!res.err) res.err = e; } }
  }
  if (res.err && !res.items.length) throw res.err;
  if (!res.items.length) throw new Error('В подписке нет поддерживаемых серверов');
  return res;
}

const subItems = (res) => res.items.map(i => { const p = profiles.parse(i.link).proxy; return { id: newId(), name: i.name, label: i.label, link: i.link, cc: country.fromName(i.name), proto: p.type, server: p.server }; });

// ---------- окно и трей ----------
function createWindow() {
  win = new BrowserWindow({
    width: 500, height: 500, minWidth: 500, minHeight: 500, maxWidth: 500, maxHeight: 500,
    resizable: false, maximizable: false, fullscreenable: false,
    frame: false, backgroundColor: '#000000', title: 'FoxyNet',
    // macOS: свои кнопки окна (светофор) поверх нашей шапки
    ...(MAC ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 14 } } : {}),
    icon: path.join(__dirname, 'assets', 'icon.png'),
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  // macOS: при запуске со входом в систему окно не показываем — FoxyNet остаётся в строке меню.
  // Обычный запуск: окно показывает рендерер после того, как заставка из частиц уже готова (без мигания).
  const atLogin = MAC && app.getLoginItemSettings().wasOpenedAtLogin;
  canShowWindow = !startHidden && !atLogin;
  setTimeout(() => { rendererReadyToShow = true; if (win && canShowWindow && !win.isVisible()) showWin(); }, 3500);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', (e) => {
    // при включённом режиме сворачиваемся в трей, а не выходим
    if (!quitting && engines.state.mode !== 'off' && (tray || MAC)) { e.preventDefault(); win.hide(); trayNotice(); }
  });
}

let noticeShown = false;
function trayNotice() {
  if (noticeShown || !tray) return;
  noticeShown = true;
  try { tray.displayBalloon({ title: L('FoxyNet работает в фоне', 'FoxyNet is running in the background'), content: L('Значок — в области уведомлений. Выход — через его меню.', 'The icon is in the notification area. Quit from its menu.'), iconType: 'info' }); } catch {}
}

function showWin() {
  if (!win || win.isDestroyed()) { createWindow(); if (win && !win.isDestroyed()) win.once('ready-to-show', () => { try { win.show(); win.focus(); } catch {} }); return; }
  if (win.isMinimized()) win.restore();
  win.show();
  if (!MAC) { try { win.moveTop(); } catch {} }
  try { win.focus(); } catch {}
}

function buildLinuxTrayMenu() {
  const m = engines ? engines.state.mode : 'off', st = engines ? engines.state.status : 'off';
  const mark = (on) => (on ? '● ' : '○ ');
  const status = st === 'connecting' ? L('подключение…', 'connecting…') : m === 'vpn' ? L('VPN включён', 'VPN on') : m === 'dpi' ? L('обход DPI включён', 'DPI bypass on') : L('выключено', 'off');
  const setMode = (mode) => setEngineMode(mode).catch((e) => { send('engine-log', { level: 'warn', msg: e.message }); showWin(); });
  return Menu.buildFromTemplate([
    { label: 'FoxyNet — ' + status, enabled: false },
    { type: 'separator' },
    { label: mark(m === 'off') + L('Выключить', 'Turn off'), click: () => setMode('off') },
    { label: mark(m === 'vpn') + 'VPN', click: () => setMode('vpn') },
    { label: mark(m === 'dpi') + L('Обход DPI', 'DPI bypass'), click: () => setMode('dpi') },
    { type: 'separator' },
    { label: L('Открыть FoxyNet', 'Open FoxyNet'), click: () => showWin() },
    { label: L('Выход', 'Quit'), click: () => { quitting = true; app.quit(); } },
  ]);
}

function updateTray() {
  if (!tray) return;
  const m = engines.state.mode, st = engines.state.status;
  const label = st === 'connecting' ? L('подключение…', 'connecting…') : m === 'vpn' ? L('VPN включён', 'VPN on') : m === 'dpi' ? L('обход DPI включён', 'DPI bypass on') : L('выключено', 'off');
  tray.setToolTip('FoxyNet — ' + label);
  if (LINUX) { try { tray.setContextMenu(buildLinuxTrayMenu()); } catch {} }
}

function createTrayWin() {
  trayWin = new BrowserWindow({
    width: 260, height: 344, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false,
    skipTaskbar: true, alwaysOnTop: true, show: false, transparent: true, backgroundColor: '#00000000', hasShadow: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  trayWin.loadFile(path.join(__dirname, 'ui', 'tray.html'));
  trayWin.on('blur', () => trayWin.hide());
  trayWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  trayWin.webContents.on('will-navigate', (e) => e.preventDefault());
}

function toggleTrayWin() {
  if (!trayWin) return;
  if (trayWin.isVisible()) { trayWin.hide(); return; }
  const b = tray.getBounds();
  const [w, h] = trayWin.getSize();
  const wa = screen.getDisplayNearestPoint({ x: b.x, y: b.y }).workArea;
  let x = Math.round(b.x + b.width / 2 - w / 2);
  let y = b.y > wa.y + wa.height / 2 ? b.y - h - 6 : b.y + b.height + 6; // панель задач снизу или сверху
  x = Math.max(wa.x + 6, Math.min(x, wa.x + wa.width - w - 6));
  y = Math.max(wa.y + 6, Math.min(y, wa.y + wa.height - h - 6));
  trayWin.setPosition(x, y);
  trayWin.show(); trayWin.focus();
  trayWin.webContents.send('tray-shown');
}

function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png')).resize({ width: MAC ? 18 : 16, height: MAC ? 18 : 16 });
  try { tray = new Tray(img); } catch (e) { tray = null; return; }
  if (LINUX) {
    // Ubuntu/GNOME: трей работает через AppIndicator — используем штатное контекстное меню
    updateTray();
    return;
  }
  tray.on('click', toggleTrayWin);
  tray.on('right-click', toggleTrayWin);
  // на Windows двойной клик по значку в трее должен открывать главное окно
  if (process.platform === 'win32') tray.on('double-click', () => { if (trayWin && !trayWin.isDestroyed()) trayWin.hide(); showWin(); });
  createTrayWin();
  updateTray();
}

// Свежеобновлённый движок не запустился → откат на прошлую версию и ещё одна попытка
async function withRollback(name, start) {
  try { const r = await start(); components.markGood(name); return r; }
  catch (e) {
    if (!components.isFresh(name) || /администратор|ключ|войдите/i.test(e.message)) throw e;
    components.rollback(name);
    const r = await start(); components.markGood(name); return r;
  }
}

// ---------- автообновление ----------
function directFetch(url, opts) { return fetch(url, opts); }

async function withVpnFetch(fn) {
  let port = engines.vpnProxyPort();
  let own = false;
  if (!port) { port = await engines.startProxyOnly(activeProxy().proxy); own = true; }
  const ses = session.fromPartition('foxynet-updates-vpn');
  await ses.setProxy({ proxyRules: `socks5://127.0.0.1:${port}` });
  try { return await fn((url, opts = {}) => ses.fetch(url, opts)); }
  finally { if (own) await engines.stopProxyOnly(); }
}

function canUseVpn() { try { return !!activeProxy(); } catch { return false; } }

// Скачивание списков (GeoSite/GeoIP, ipset zapret) — сначала через VPN, напрямую только если VPN недоступен
async function withVpnListFetch(fn) {
  if (canUseVpn()) {
    try { return await withVpnFetch(fn); }
    catch (e) { send('engine-log', { level: 'warn', msg: L('Списки через VPN не скачались: ', 'Could not download lists via VPN: ') + e.message }); }
  }
  return fn((url, opts = {}) => fetch(url, opts));
}
function geoNeedsUpdate(dir) {
  const now = Date.now();
  for (const f of ['GeoSite.dat', 'GeoIP.dat']) {
    try { if (now - fs.statSync(path.join(dir, f)).mtimeMs >= 24 * 3600e3) return true; } catch { return true; }
  }
  return false;
}

async function runUpdates(force) {
  if (!force && !settings.data.app.autoUpdate) return null;
  const res = await autoupd.run({ force });
  // tg-ws-proxy обновился — перезапускаем, это быстро
  if (res && res.tgws && res.tgws.status === 'updated' && tgws.state.status === 'on') startTg().catch(() => {});
  // Обновление самого приложения через GitHub Releases (Windows / macOS / Linux)
  if (appUpdate) {
    try {
      const u = await appUpdate.check();
      if (u.status === 'available' && u.asset) {
        send('engine-log', { level: 'info', msg: L(`Обновление FoxyNet: доступна версия ${u.version}, скачиваю…`, `FoxyNet update: version ${u.version} available, downloading…`) });
        const file = await appUpdate.download(u.asset, directFetch, (got, total) => send('update-progress', { name: 'app', got, total }));
        res.app = { name: 'app', status: 'updated', version: u.version };
        send('engine-log', { level: 'ok', msg: L(`Обновление FoxyNet ${u.version} скачано`, `FoxyNet update ${u.version} downloaded`) });
        if (app.isPackaged) {
          send('engine-log', { level: 'info', msg: L('Устанавливаю обновление FoxyNet и перезапускаю…', 'Installing FoxyNet update and restarting…') });
          appUpdate.install(file, app);
        } else {
          send('engine-log', { level: 'info', msg: L('Установка обновления доступна только в собранной версии', 'Update installation is only available in the packaged app') });
        }
      } else {
        res.app = { name: 'app', status: 'current', version: app.getVersion() };
      }
    } catch (e) {
      res.app = { name: 'app', status: 'failed', error: e.message, net: isNetError(e) };
      send('engine-log', { level: 'warn', msg: L('Обновление FoxyNet: ', 'FoxyNet update: ') + e.message });
    }
  }
  send('components', components.info());
  return res;
}

function scheduleUpdates() {
  clearTimeout(updTimer);
  const next = Math.max(60e3, (settings.data.lastUpdateCheck || 0) + 6 * 3600e3 - Date.now());
  updTimer = setTimeout(async () => { try { await runUpdates(false); } catch {} scheduleUpdates(); }, next);
}

// ---------- раздача: локальная сеть и Wi-Fi ----------
function sharePassword() {
  const sh = settings.data.share;
  if (!sh.password) { sh.password = randomPassword(10); settings.save(); }
  return sh.password;
}
function wifiPassword() {
  const sh = settings.data.share;
  if (!sh.wifiPassword) { sh.wifiPassword = randomPassword(10); settings.save(); }
  return sh.wifiPassword;
}
function shareView() {
  const sh = settings.data.share;
  const vpnOn = engines.state.mode === 'vpn' && engines.state.status === 'on';
  return { lan: sh.lan, port: sh.port, password: sharePassword(), wifi: sh.wifi, wifiPassword: wifiPassword(),
    active: sh.lan && vpnOn, vpnOn, ips: localIps(), name: lanName() };
}
function lanName() { return os.hostname(); }
function syncLanSharing() {
  const on = settings.data.share.lan && engines.state.mode === 'vpn' && engines.state.status === 'on';
  if (on) { admin.firewallAllow('FoxyNet Share', settings.data.share.port); lan.name = lanName(); lan.startSharing({ port: settings.data.share.port }); }
  else lan.stopSharing();
  send('share-state', shareView());
}
// у устройств из «Локальной сети» мог смениться IP
function updateLanProfiles(devs) {
  const g = profStore.data.groups.find(x => x.id === 'lan');
  if (!g) return;
  let ch = false;
  for (const it of g.items) {
    const d = devs.find(x => x.id === it.lanId);
    if (!d) continue;
    const p = JSON.parse(it.link.slice(7));
    if (p.server !== d.ip || p.port !== d.port) { p.server = d.ip; p.port = d.port; it.link = 'mihomo:' + JSON.stringify(p); it.ip = d.ip; it.server = d.ip; ch = true; }
  }
  if (ch) { profStore.save(); send('profiles-updated', profilesView()); }
}

// ---------- Telegram (tg-ws-proxy) ----------
function tgCfg() {
  const t = settings.data.tg;
  if (!/^[0-9a-f]{32}$/.test(t.secret || '')) { t.secret = TgWs.newSecret(); settings.save(); }
  return t;
}
async function startTg() {
  const t = tgCfg();
  await withRollback('tgws', () => tgws.start({ srcDir: components.dir('tgws'), version: components.version('tgws'), port: t.port, secret: t.secret }));
}
// Открыть ссылку с обычными правами (FoxyNet работает от администратора).
// Проводник не понимает ссылки с параметрами напрямую, поэтому отдаём ему временный ярлык .url
function openUrlUnelevated(url) {
  if (process.platform !== 'win32') { shell.openExternal(url); return; }
  if (/[\r\n]/.test(url)) throw new Error('Неверная ссылка');
  const file = path.join(app.getPath('temp'), `foxynet-open-${crypto.randomBytes(4).toString('hex')}.url`);
  require('fs').writeFileSync(file, `[InternetShortcut]\r\nURL=${url}\r\n`);
  spawn('explorer.exe', [file], { detached: true, stdio: 'ignore' }).unref();
  setTimeout(() => { try { require('fs').unlinkSync(file); } catch {} }, 15000);
}
const wrap = (fn) => async (_e, ...a) => { try { return { ok: true, ...(await fn(...a)) }; } catch (e) { return { ok: false, error: e.message }; } };

// ---------- старт фоновых задач ----------
let started = false;
function startBackground() {
  if (started) return; started = true;
  scheduleUpdates();
  if (settings.data.tg.enabled && tgws.state.status === 'off') startTg().catch((e) => send('engine-log', { level: 'warn', msg: 'Telegram-прокси: ' + e.message }));
}

// ---------- IPC: состояние ----------
ipcMain.handle('state:get', () => (startBackground(), setTimeout(() => enrichProfiles().catch(() => {}), 2000), {
  engine: engines.state,
  settings: settings.data,
  profiles: profilesView(),
  strategies: engines.strategies().map(s => ({ id: s.id, name: s.name })),
  lists: engines.listStats(),
  geo: geodata.geoInfo(path.join(app.getPath('userData'), 'mihomo')),
  isAdmin: admin.isAdmin(),
  autostart: autostartGet(),
  components: components.info(),
  version: app.getVersion(),
  tg: { ...tgws.state, port: settings.data.tg.port, enabled: settings.data.tg.enabled },
  platform: process.platform,
}));

// ---------- IPC: режимы ----------
async function setEngineMode(mode) {
  if (!['off', 'vpn', 'dpi'].includes(mode)) throw new Error('Неизвестный режим');
  if (mode === 'off') await engines.stop();
  if (mode === 'vpn') {
    const { proxy } = activeProxy();
    const s = settings.data;
    // списки РФ для маршрутов тоже качаем через VPN (временный локальный прокси на активном профиле)
    if (mcfg.needsGeo(s.routes.mode)) {
      const geoDir = path.join(app.getPath('userData'), 'mihomo');
      if (geoNeedsUpdate(geoDir)) {
        send('engine-log', { level: 'info', msg: L('Загружаю списки сайтов РФ через VPN…', 'Downloading Russian site lists via VPN…') });
        try {
          await withVpnListFetch((fetchFn) => geodata.ensureGeo(geoDir, { fetchImpl: fetchFn, onProgress: (name, got, total) => send('geo-progress', { name, got, total }) }));
        } catch (e) { send('engine-log', { level: 'warn', msg: L('Списки сайтов РФ: ', 'Russian site lists: ') + e.message }); }
      }
    }
    await withRollback('mihomo', () => engines.startVpn({
      proxy,
      routes: { mode: s.routes.mode, sites: s.routes.sites, apps: s.routes.apps.filter(a => a.on).map(a => a.path) },
      strict: s.app.strict,
      onGeoProgress: (name, got, total) => send('geo-progress', { name, got, total }),
      share: s.share.lan ? { port: s.share.port, password: sharePassword() } : null,
      hotspot: !!s.share.wifi,
    }));
  }
  if (mode === 'dpi') {
    const d = settings.data.dpi;
    // на macOS/Linux обход DPI работает через туннель mihomo (tpws встроен в программу)
    await withRollback(UNIX ? 'mihomo' : 'zapret', () => engines.startDpi({ strategy: d.strategy, game: d.game, ipset: d.ipset, youtubeWs: d.youtubeWs, strict: settings.data.app.strict }));
    if (UNIX) components.markGood('zapret'); // новые списки zapret заработали
  }
  settings.data.lastMode = mode; settings.save();
  return { state: engines.state };
}
ipcMain.handle('engine:set-mode', wrap(setEngineMode));
ipcMain.handle('engine:stats', () => engines.stats());
ipcMain.handle('engine:checks', () => checkSites());

// ---------- IPC: профили ----------
ipcMain.handle('profiles:check-link', (_e, text) => {
  const sub = profiles.subscriptionUrl(String(text || '').trim());
  if (sub) return { ok: true, label: 'Подписка', name: new URL(sub).host };
  try { const r = profiles.parse(String(text || '').trim()); return { ok: true, label: r.label, name: r.name }; }
  catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('profiles:add-link', wrap(async (text) => {
  const t = String(text || '');
  // ссылки на подписки (https://, happ://add/…) — сразу как подписку
  const subs = t.split(/\r?\n/).map(s => profiles.subscriptionUrl(s)).filter(Boolean);
  if (subs.length && !/\[interface\]/i.test(t)) {
    let added = 0;
    for (const url of subs) {
      const res = await fetchSubscription(url);
      profStore.data.groups.push({ id: newId(), name: new URL(url).host, type: 'sub', url, updated: Date.now(), items: subItems(res) });
      added += res.items.length;
    }
    profStore.save();
    setTimeout(() => enrichProfiles().catch(() => {}), 100);
    return { profiles: profilesView(), added, subscription: true };
  }
  let items;
  if (/\[interface\]/i.test(t)) items = [makeItem(t)];
  else if (/^\s*[{[]/.test(t) || /(^|\n)proxies\s*:/.test(t)) {
    // файл Clash YAML / sing-box JSON / Xray JSON
    const res = profiles.parseSubscription(t);
    items = res.items.map(i => makeItem(i.link));
  } else items = t.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(makeItem);
  if (!items.length) throw new Error('Пустая ссылка');
  profStore.data.groups.find(x => x.id === 'mine').items.push(...items);
  profStore.save();
  if (!findItem(settings.data.activeProfile)) { settings.data.activeProfile = items[0].id; settings.save(); } // первый профиль — сразу активный
  setTimeout(() => enrichProfiles().catch(() => {}), 100);
  return { profiles: profilesView(), added: items.length };
}));
ipcMain.handle('profiles:add-sub', wrap(async ({ name, url }) => {
  const res = await fetchSubscription(url);
  profStore.data.groups.push({ id: newId(), name: name || 'Подписка', type: 'sub', url, updated: Date.now(), items: subItems(res) });
  profStore.save();
  setTimeout(() => enrichProfiles().catch(() => {}), 100);
  return { profiles: profilesView(), added: res.items.length, skipped: res.bad };
}));
ipcMain.handle('profiles:update-sub', wrap(async (id) => {
  const g = profStore.data.groups.find(x => x.id === id && x.type === 'sub');
  if (!g) throw new Error('Подписка не найдена');
  const res = await fetchSubscription(g.url);
  const old = new Map(g.items.map(i => [i.link, i.id]));
  g.items = subItems(res).map(i => ({ ...i, id: old.get(i.link) || i.id }));
  g.updated = Date.now(); profStore.save();
  setTimeout(() => enrichProfiles().catch(() => {}), 100);
  return { profiles: profilesView() };
}));
ipcMain.handle('profiles:delete', wrap(async (id) => {
  for (const g of profStore.data.groups) g.items = g.items.filter(i => i.id !== id);
  profStore.data.groups = profStore.data.groups.filter(g => g.id !== id || g.id === 'mine');
  profStore.save();
  return { profiles: profilesView() };
}));
ipcMain.handle('profiles:select', wrap(async (id) => {
  if (!findItem(id)) throw new Error('Профиль не найден');
  settings.data.activeProfile = id; settings.save();
  return { profiles: profilesView() };
}));
ipcMain.handle('profiles:ping', async () => {
  const out = {};
  const items = profStore.data.groups.flatMap(g => g.items);
  await Promise.all(items.map(async (it) => {
    try {
      const { proxy } = profiles.parse(it.link);
      const isActive = it.id === settings.data.activeProfile && engines.state.mode === 'vpn' && engines.state.status === 'on';
      if (isActive) { out[it.id] = await engines.delay(); return; }
      // UDP-протоколы (WireGuard/AWG, Hysteria 2, TUIC) TCP-пингом не проверить
      out[it.id] = ['wireguard', 'hysteria2', 'tuic'].includes(proxy.type) ? null : await tcpPing(proxy.server, proxy.port);
    } catch { out[it.id] = -1; }
  }));
  enrichProfiles(true).catch(() => {});
  return out;
});

// ---------- IPC: настройки ----------
ipcMain.handle('settings:set', wrap(async (patch) => {
  const s = settings.data;
  if (patch.routes) {
    const r = patch.routes;
    if (['all', 'noru', 'blocked', 'only', 'except'].includes(r.mode)) s.routes.mode = r.mode;
    if (Array.isArray(r.sites)) s.routes.sites = r.sites.map(String).slice(0, 2000);
    if (Array.isArray(r.apps)) s.routes.apps = r.apps.filter(a => a && typeof a.path === 'string').map(a => ({ path: a.path, on: !!a.on })).slice(0, 500);
  }
  if (patch.dpi) {
    const d = patch.dpi;
    if (typeof d.strategy === 'string') s.dpi.strategy = d.strategy;
    if (['off', 'all', 'tcp', 'udp'].includes(d.game)) s.dpi.game = d.game;
    if (['list', 'any', 'none'].includes(d.ipset)) s.dpi.ipset = d.ipset;
    if (typeof d.youtubeWs === 'boolean') s.dpi.youtubeWs = d.youtubeWs;
  }
  if (patch.welcomed === true) s.welcomed = true;
  if (patch.app) {
    if (typeof patch.app.restoreMode === 'boolean') s.app.restoreMode = patch.app.restoreMode;
    if (typeof patch.app.strict === 'boolean') s.app.strict = patch.app.strict;
    if (typeof patch.app.autoUpdate === 'boolean') { s.app.autoUpdate = patch.app.autoUpdate; if (patch.app.autoUpdate) scheduleUpdates(); }
    if (['ask', 'always', 'never'].includes(patch.app.updatesViaVpn)) s.app.updatesViaVpn = patch.app.updatesViaVpn;
    if ([0, 1, 5, 15].includes(patch.app.autoPing)) s.app.autoPing = patch.app.autoPing;
    if (['auto', 'ru', 'en'].includes(patch.app.lang) && patch.app.lang !== s.app.lang) {
      s.app.lang = patch.app.lang;
      setTimeout(() => { updateTray(); if (trayWin && !trayWin.isDestroyed()) trayWin.webContents.reload(); }, 0);
    }
  }
  settings.save();
  return { settings: s };
}));

// ---------- IPC: обход DPI ----------
let autopickAbort = false, autopickRunning = false, autopickCtrl = null;
ipcMain.handle('dpi:autopick', wrap(async () => {
  if (autopickRunning) throw new Error('Автоподбор уже идёт');
  autopickAbort = false; autopickRunning = true;
  autopickCtrl = new AbortController();
  const signal = autopickCtrl.signal;
  const results = [];
  let found = null, tried = 0;
  try {
    const all = engines.strategies();
    if (!all.length) throw new Error('Не найдены стратегии DPI');
    const d = settings.data.dpi;
    // сначала проверяем уже выбранную стратегию, потом остальные
    const list = [...all.filter(s => s.id === d.strategy), ...all.filter(s => s.id !== d.strategy)];
    for (let i = 0; i < list.length && !autopickAbort; i++) {
      const s = list[i];
      send('autopick-progress', { i, n: list.length, id: s.id, name: s.name });
      tried++;
      try {
        await engines.startDpi({ strategy: s.id, game: d.game, ipset: d.ipset, youtubeWs: d.youtubeWs, strict: settings.data.app.strict, waitMs: 1500 });
        if (autopickAbort) break;
        const c = await probeSites({ timeoutMs: 2600, attempts: 2, signal });
        if (autopickAbort) break;
        const ok = c.youtube >= 0 && c.discord >= 0;
        results.push({ id: s.id, ok, ms: c });
        send('engine-log', { level: 'info', msg: `Автоподбор: ${s.name} — ${ok ? 'работает' : 'не подходит'}` });
        if (ok) { found = { id: s.id, name: s.name }; break; }
      } catch (e) {
        if (autopickAbort) break;
        results.push({ id: s.id, ok: false, error: e.message });
        send('engine-log', { level: 'info', msg: `Автоподбор: ${s.name} — ${e.message}` });
      }
    }
  } finally {
    await engines.stop();
    autopickRunning = false;
    autopickCtrl = null;
  }
  if (found && !autopickAbort) { settings.data.dpi.strategy = found.id; settings.save(); }
  return { found: autopickAbort ? null : found, tried, cancelled: autopickAbort, results };
}));
ipcMain.handle('dpi:autopick-stop', () => { autopickAbort = true; try { autopickCtrl?.abort(); } catch {} });
ipcMain.handle('dpi:update-ipset', wrap(async () => { const count = await withVpnListFetch((fetchFn) => engines.updateIpset(fetchFn)); settings.data.lastIpsetUpdate = Date.now(); settings.save(); return { count, lists: engines.listStats() }; }));

// ---------- IPC: обновления ----------
ipcMain.handle('updates:run', wrap(async () => ({ results: await runUpdates(true), components: components.info() })));
ipcMain.handle('app:update-check', wrap(async () => {
  if (!appUpdate) return { update: null };
  const u = await appUpdate.check();
  if (u.status !== 'available' || !u.asset) return { update: null };
  return { update: { version: u.version, size: u.asset.size || 0, notes: u.notes || '', url: GITHUB_URL } };
}));
ipcMain.handle('app:update-install', wrap(async () => {
  if (!appUpdate) throw new Error(L('Автообновление недоступно', 'Auto-update is unavailable'));
  const u = await appUpdate.check();
  if (u.status !== 'available' || !u.asset) return { installed: false };
  if (!app.isPackaged) throw new Error(L('Установка обновления доступна только в собранной версии', 'Update installation is only available in the packaged app'));
  send('engine-log', { level: 'info', msg: L(`Обновление FoxyNet: доступна версия ${u.version}, скачиваю…`, `FoxyNet update: version ${u.version} available, downloading…`) });
  const file = await appUpdate.download(u.asset, directFetch, (got, total) => send('update-progress', { name: 'app', got, total }));
  send('engine-log', { level: 'ok', msg: L(`Обновление FoxyNet ${u.version} скачано`, `FoxyNet update ${u.version} downloaded`) });
  appUpdate.install(file, app);
  return { started: true, version: u.version };
}));
ipcMain.handle('updates:answer', (_e, choice) => { autoupd.answer(choice); });

// ---------- IPC: Telegram ----------
ipcMain.handle('tg:set', wrap(async (on) => {
  settings.data.tg.enabled = !!on; settings.save();
  if (on) await startTg(); else await tgws.stop();
  return { tg: { ...tgws.state, port: settings.data.tg.port, enabled: settings.data.tg.enabled } };
}));
ipcMain.handle('tg:open', () => { const t = tgCfg(); openUrlUnelevated(tgws.link(t)); });
// GitHub FoxyNet (Настройки): адрес только отсюда, интерфейс не может открыть произвольную ссылку
ipcMain.handle('app:channel', () => { openUrlUnelevated(GITHUB_URL); });
ipcMain.handle('app:github', () => { openUrlUnelevated(GITHUB_URL); });
ipcMain.handle('tg:copy', () => { const t = tgCfg(); clipboard.writeText(tgws.link(t).replace('tg://proxy', 'https://t.me/proxy')); return true; });
ipcMain.handle('share:get', () => shareView());
ipcMain.handle('share:set', wrap(async (patch) => {
  const sh = settings.data.share;
  let restart = false;
  if (typeof patch.lan === 'boolean' && patch.lan !== sh.lan) { sh.lan = patch.lan; restart = true; if (!sh.lan) admin.firewallRemove('FoxyNet Share'); }
  if (patch.regen) { sh.password = randomPassword(10); restart = sh.lan; }
  if (typeof patch.password === 'string') {
    if (!/^[\x21-\x7e]{6,64}$/.test(patch.password)) throw new Error('Пароль: от 6 латинских символов, без пробелов');
    sh.password = patch.password; restart = sh.lan;
  }
  if (Number.isInteger(patch.port)) {
    if (patch.port < 1024 || patch.port > 65000) throw new Error('Порт: от 1024 до 65000');
    sh.port = patch.port; restart = sh.lan;
  }
  if (patch.wifiRegen) sh.wifiPassword = randomPassword(10);
  if (typeof patch.wifiPassword === 'string') {
    if (!/^[\x20-\x7e]{8,63}$/.test(patch.wifiPassword)) throw new Error('Пароль Wi-Fi: от 8 до 63 латинских символов');
    sh.wifiPassword = patch.wifiPassword;
  }
  settings.save();
  // вход для сети живёт внутри VPN-движка — перезапускаем VPN, если он включён
  if (restart && engines.state.mode === 'vpn' && engines.state.status === 'on') send('tray-mode', 'vpn');
  else syncLanSharing();
  return { share: shareView() };
}));
ipcMain.handle('lan:devices', () => lan.list());
ipcMain.handle('lan:refresh', () => { lan.refresh(); });
ipcMain.handle('lan:connect', wrap(async ({ id, password }) => {
  const d = lan.list().find(x => x.id === id);
  if (!d) throw new Error('Устройство пропало из сети');
  const t = await testAuth(d.ip, d.port, password);
  if (!t.ok) throw new Error(t.error);
  let g = profStore.data.groups.find(x => x.id === 'lan');
  if (!g) { g = { id: 'lan', name: 'Локальная сеть', type: 'lan', items: [] }; profStore.data.groups.splice(1, 0, g); }
  const proxy = { name: d.name, type: 'socks5', server: d.ip, port: d.port, username: SHARE_USER, password: String(password), udp: true };
  let it = g.items.find(x => x.lanId === d.id);
  if (it) { it.link = 'mihomo:' + JSON.stringify(proxy); it.name = d.name; it.ip = d.ip; it.server = d.ip; }
  else { it = { id: newId(), lanId: d.id, name: d.name, label: 'Через устройство в сети', link: 'mihomo:' + JSON.stringify(proxy), cc: null, proto: 'socks5', server: d.ip, ip: d.ip }; g.items.push(it); }
  profStore.save();
  settings.data.activeProfile = it.id; settings.save();
  return { profiles: profilesView(), id: it.id };
}));
ipcMain.handle('hotspot:status', () => hotspot.status());
ipcMain.handle('hotspot:set', wrap(async (on) => {
  const sh = settings.data.share;
  const r = on ? await hotspot.start({ ssid: 'FoxyNet', password: wifiPassword() }) : await hotspot.stop();
  if (!r.ok) throw new Error(r.error);
  if (on) send('engine-log', { level: 'info', msg: `Точка доступа: раздаю интернет с «${r.via || '?'}»${r.ics ? ' (' + r.ics + ')' : ''}` });
  const was = sh.wifi; sh.wifi = !!on; settings.save();
  // строгая маршрутизация мешает раздаче — перезапускаем VPN с нужными настройками
  if (was !== sh.wifi && sh.wifi && settings.data.app.strict && engines.state.mode === 'vpn' && engines.state.status === 'on') send('tray-mode', 'vpn');
  return { hotspot: await hotspot.status(), share: shareView() };
}));
ipcMain.handle('tray:mode', (_e, m) => { if (win && !win.isDestroyed()) win.webContents.send('tray-mode', m); });
ipcMain.handle('tray:open', () => { showWin(); if (trayWin && !trayWin.isDestroyed()) trayWin.hide(); return true; });
ipcMain.handle('app:quit', () => { quitting = true; app.quit(); });
ipcMain.handle('geo:update', wrap(async () => {
  const dir = path.join(app.getPath('userData'), 'mihomo');
  await withVpnListFetch((fetchFn) => geodata.ensureGeo(dir, { force: true, fetchImpl: fetchFn, onProgress: (name, got, total) => send('geo-progress', { name, got, total }) }));
  return { geo: geodata.geoInfo(dir) };
}));

// ---------- IPC: приложение ----------
ipcMain.handle('app:pick-exe', async () => {
  const opts = { title: L('Выберите приложение', 'Choose an app'), properties: ['openFile'] };
  if (MAC) { opts.defaultPath = '/Applications'; opts.filters = [{ name: L('Программы', 'Programs'), extensions: ['app'] }]; }
  else if (LINUX) opts.defaultPath = app.getPath('home');
  else opts.filters = [{ name: L('Программы', 'Programs'), extensions: ['exe'] }];
  const r = await dialog.showOpenDialog(win, opts);
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('app:relaunch-admin', () => {
  const { exe, args } = selfCommand();
  app.releaseSingleInstanceLock();
  if (admin.relaunchAsAdmin(exe, args)) { quitting = true; setTimeout(() => app.quit(), 300); return true; }
  app.requestSingleInstanceLock();
  return false;
});
ipcMain.handle('app:autostart', (_e, on) => {
  // macOS: «Открывать при входе»; Linux: ~/.config/autostart/foxynet.desktop; Windows: задача Планировщика
  if (typeof on !== 'boolean') return autostartGet();
  return autostartSet(on);
});
ipcMain.handle('app:info', () => ({ version: app.getVersion(), hidden: startHidden }));

ipcMain.handle('app:snapshot', async () => { if (!win || win.isDestroyed()) return null; const img = await win.webContents.capturePage(); return img.isEmpty() ? null : img.toDataURL(); });
ipcMain.handle('win:show', () => { rendererReadyToShow = true; if (win && canShowWindow && !win.isVisible()) showWin(); return true; });
ipcMain.handle('win:opacity', (_e, v) => { if (win && !win.isDestroyed()) { try { win.setOpacity(Math.max(0, Math.min(1, Number(v) || 0))); } catch {} } return true; });
ipcMain.on('win:min', () => win && win.minimize());
ipcMain.on('win:max', () => win && (win.isMaximized() ? win.unmaximize() : win.maximize()));
ipcMain.on('win:close', () => win && win.close());
ipcMain.on('win:reload', () => win && win.webContents.reload());

// ---------- запуск ----------
function showFromUser() { if (rendererReadyToShow) showWin(); }
app.on('second-instance', showFromUser);
app.on('activate', showFromUser); // macOS: клик по значку в Dock (не показываем окно раньше заставки)


// ---------- перенос данных из старых папок AELINK ----------
// Основная папка остаётся AELINK (см. app.setName выше). Если у пользователя данные лежали
// в старом имени с другим регистром (aelink) или в FoxyNet от ранней сборки — переносим недостающее.
function copyMissing(src, dst) {
  try {
    const st = fs.statSync(src);
    if (st.isDirectory()) {
      fs.mkdirSync(dst, { recursive: true });
      for (const name of fs.readdirSync(src)) copyMissing(path.join(src, name), path.join(dst, name));
    } else if (!fs.existsSync(dst)) {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
    }
  } catch {}
}
function migrateLegacyData() {
  const appData = app.getPath('appData');
  const cur = path.resolve(app.getPath('userData'));
  for (const dir of ['aelink', 'FoxyNet', 'Aelink']) {
    const old = path.resolve(appData, dir);
    if (old !== cur && fs.existsSync(old)) copyMissing(old, cur);
  }
}

app.whenReady().then(() => {
  app.setAppUserModelId('ru.aether.aelink');
  migrateLegacyData();
  const ud = app.getPath('userData');
  try { fs.unlinkSync(path.join(ud, 'session.bin')); } catch {} // старая сессия входа больше не используется
  settings = new JsonFile(path.join(ud, 'settings.json'), DEFAULT_SETTINGS);
  // Новый клиент: автообновление движков по умолчанию выключено (включается в настройках).
  if ((settings.data.settingsVer || 0) < 2) {
    settings.data.app.autoUpdate = false;
    settings.data.settingsVer = 2;
    settings.save();
  }
  profStore = new JsonFile(path.join(ud, 'profiles.bin'), DEFAULT_PROFILES, { encrypt: enc, decrypt: dec });
  const enginesDir = app.isPackaged ? path.join(process.resourcesPath, 'engines') : path.join(__dirname, 'engines');
  // macOS без сборки: tpws и TG WS Proxy для Mac лежат в кэше сборки (их готовит «run-dev.command»),
  // в app/engines их класть нельзя — эта папка целиком уходит в установщик Windows
  const macDev = MAC && !app.isPackaged ? path.join(__dirname, '..', '.cache', 'mac', 'dev-engines') : null;
  const linuxDev = LINUX && !app.isPackaged ? path.join(__dirname, '..', '.cache', 'linux', 'dev-engines') : null;
  const devEngines = macDev || linuxDev;
  const bundled = {};
  if (macDev) bundled.tgws = path.join(macDev, 'tgws');
  if (linuxDev) { bundled.mihomo = path.join(linuxDev, 'mihomo'); bundled.tgws = path.join(linuxDev, 'tgws'); }
  components = new Components({ dataDir: ud, enginesDir, bundled });
  components.on('log', (l) => send('engine-log', l));
  engines = new Engines({ enginesDir, dataDir: ud, components, tpwsExe: path.join(devEngines || enginesDir, 'tpws', 'tpws'), getLang: uiLang });
  engines.on('state', (s) => { send('engine-state', s); updateTray(); if (lan && (s.status === 'on' || s.status === 'off' || s.status === 'error')) syncLanSharing(); });
  engines.on('log', (l) => send('engine-log', l));
  // macOS/Linux: у tpws свои стратегии — вместо стратегии winws из настроек берём первую
  if (UNIX && !engines.strategies().some(s => s.id === settings.data.dpi.strategy)) { settings.data.dpi.strategy = engines.strategies()[0].id; settings.save(); }
  tgws = new TgWs({ dataDir: ud });
  tgws.on('state', (s) => send('tg-state', { ...s, port: settings.data.tg.port, enabled: settings.data.tg.enabled }));
  appUpdate = new AppUpdate({ currentVersion: app.getVersion(), dataDir: ud });
  autoupd = new AutoUpdate({
    components, engines, settings, geoDir: path.join(ud, 'mihomo'),
    directFetch, withVpnFetch, canUseVpn,
  });
  autoupd.on('log', (l) => send('engine-log', l));
  autoupd.on('ask-vpn', (d) => { send('update-ask-vpn', d); if (win && !win.isVisible()) showWin(); });
  autoupd.on('progress', (p) => send('update-progress', p));
  if (!settings.data.deviceId) { settings.data.deviceId = crypto.randomBytes(8).toString('hex'); settings.save(); }
  lan = new LanShare({ deviceId: settings.data.deviceId, deviceName: os.hostname() });
  lan.on('devices', (d) => { send('lan-devices', d); updateLanProfiles(d); });
  lan.on('log', (l) => send('engine-log', l));
  if (admin.isAdmin()) admin.firewallAllow('FoxyNet Discovery', BEACON_PORT, ['UDP']);
  lan.start();
  createWindow();
  createTray();
});

app.on('before-quit', () => { quitting = true; });
app.on('will-quit', (e) => {
  if ((engines && (engines.proc || engines.proxyOnly)) || (tgws && tgws.proc)) {
    e.preventDefault();
    try { lan && lan.stop(); } catch {}
    Promise.all([engines.stop(), engines.stopProxyOnly(), tgws.stop(), settings.data.share.wifi ? hotspot.stop() : null]).finally(() => app.exit(0));
  }
});
app.on('window-all-closed', () => { if (quitting || (LINUX && !tray) || !engines || engines.state.mode === 'off') app.quit(); });