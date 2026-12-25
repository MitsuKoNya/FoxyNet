'use strict';
/* FoxyNet — интерфейс. Все действия идут в главный процесс через window.foxynet.
   Если открыть файл просто в браузере — работает демо-режим (DemoAPI внизу). */

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));

const API = window.foxynet || DemoAPI();
// без перетаскивания картинок/текста и без выделения двойным кликом
document.addEventListener('dragstart', e => e.preventDefault());
document.addEventListener('selectstart', e => { if (!e.target.closest || !e.target.closest('input,textarea')) e.preventDefault(); });
const DEMO = !window.foxynet;
// macOS и Linux (в демо-режиме — адрес с ?mac): свои подписи и без разделов, которых там нет
const PLATFORM = (window.foxynet && window.foxynet.platform) || '';
const MAC = PLATFORM === 'darwin' || new URLSearchParams(location.search).has('mac');
const LINUX = PLATFORM === 'linux';
const UNIX = MAC || LINUX;
if (MAC) document.body.classList.add('mac');
if (LINUX) document.body.classList.add('linux');
if (UNIX) $$('[data-mac]').forEach(el => { el.textContent = el.dataset.mac; });
if (LINUX) $$('[data-linux]').forEach(el => { el.textContent = el.dataset.linux; });
translateDom();

let ST = null, PINGS = {}, WANT = null, BUSY = false, MODE_SEQ = 0, picking = false, statTimer = null, clockTimer = null;

function toast(t) { const e = $('#toast'); e.textContent = tm(t); e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), 2600); }
function log(cls, msg) {
  const l = $('#log'); const t = new Date().toTimeString().slice(0, 8);
  l.insertAdjacentHTML('beforeend', `<div><span class="ts">${t}</span> <span class="${cls}">${esc(tm(msg))}</span></div>`);
  while (l.children.length > 600) l.firstChild.remove();
  l.scrollTop = l.scrollHeight;
}
const SET_PAGES = ['profiles', 'routes', 'dpi', 'share', 'tg', 'logs', 'settings'];
let settingsOpen = false, transitioning = false, currentPage = null;
const raceTimeout = (p, ms, value = null) => Promise.race([p, sleep(ms).then(() => value)]);
function canSnapshot() {
  return !DEMO && API && typeof API.snapshot === 'function' && API.win && typeof API.win.opacity === 'function'
    && window.ParticleFX && typeof window.ParticleFX.runImage === 'function';
}
function applySettingsPage(p, opts = {}) {
  const prev = currentPage;
  settingsOpen = true; currentPage = p;
  $('#app').classList.add('settings-open');
  $$('.set-tab').forEach(n => n.classList.toggle('on', n.dataset.p === p));
  const pi = SET_PAGES.indexOf(prev), ni = SET_PAGES.indexOf(p);
  const dir = opts.animate && prev && prev !== p ? (ni >= pi ? 'from-right' : 'from-left') : '';
  $$('.page').forEach(x => {
    const on = x.id === 'p-' + p;
    x.classList.toggle('on', on);
    x.classList.remove('from-right', 'from-left');
    if (on && dir) { void x.offsetWidth; x.classList.add(dir); }
  });
  const pages = $('.set-pages'); if (pages) pages.scrollTop = 0;
  if (p === 'logs') setTimeout(() => { const l = $('#log'); if (l) l.scrollTop = l.scrollHeight; }, 30);
  const sv = $('#settingsView'); if (sv) sv.classList.remove('fx-hide');
}
function applyHomeView() {
  settingsOpen = false;
  $('#app').classList.remove('settings-open');
  const hv = $('#homeView'); if (hv) hv.classList.remove('fx-hide');
}

// Сборка экрана из пикселей. Для настоящего приложения делаем точный снимок готового экрана
// (окно на это время прозрачно), поэтому после сборки не происходит «перестройки» вёрстки.
async function runAssembly(target, duration, capture) {
  let dataUrl = null;
  const wasCapture = capture;
  if (capture && canSnapshot()) {
    try {
      document.documentElement.classList.add('fx-capture');
      target.classList.remove('fx-hide');
      void target.offsetWidth;
      await raceTimeout(new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))), 90);
      dataUrl = await raceTimeout(API.snapshot(), 1800, null);
      document.documentElement.classList.remove('fx-capture');
      if (!dataUrl) capture = false;
    } catch { document.documentElement.classList.remove('fx-capture'); dataUrl = null; capture = false; }
  }
  target.classList.add('fx-hide');
  let shown = false;
  const show = () => { if (!shown) { shown = true; target.classList.remove('fx-hide'); } };
  let opacityRestored = !wasCapture;
  const restore = () => { if (!opacityRestored && canSnapshot()) { opacityRestored = true; API.win.opacity(1).catch(() => {}); } };
  const allowFx = window.ParticleFX && !(DEMO && !window.FOX_PARTICLES_DEMO);
  if (!allowFx) { restore(); show(); return; }
  try {
    if (dataUrl) {
      await window.ParticleFX.runImage(dataUrl, {
        duration, step: 5, minAlpha: 24, minLum: 5, size: 0.9,
        onStart: restore, onFinish: show,
      });
    } else {
      restore();
      await window.ParticleFX.run((ctx, W, H) => window.ParticleFX.paintDOM(ctx, target, W, H), {
        duration, step: 4, minAlpha: 24, minLum: 7, size: 0.8,
        onStart: restore, onFinish: show,
      });
    }
  } catch { restore(); }
  restore();
  show();
}
async function revealCurrent(target, duration = 1100) {
  const capture = canSnapshot();
  transitioning = true;
  let hidden = false;
  try {
    try { await document.fonts.ready; } catch {}
    if (capture) { try { await raceTimeout(API.win.opacity(0), 500); hidden = true; } catch {} }
    document.documentElement.classList.add('fx-capture');
    target.classList.remove('fx-hide');
    await runAssembly(target, duration, capture);
  } finally {
    document.documentElement.classList.remove('fx-capture');
    if (hidden) { try { await raceTimeout(API.win.opacity(1), 500); } catch {} }
    transitioning = false;
  }
}
function go(p, opts = {}) {
  if (!SET_PAGES.includes(p)) p = 'settings';
  if (settingsOpen) {
    if (p === currentPage) return Promise.resolve();
    applySettingsPage(p, { animate: !opts.silent });
    return Promise.resolve();
  }
  applySettingsPage(p, { animate: false });
  return Promise.resolve();
}
function openSettings(p = 'profiles') { if (!settingsOpen) return go(p); }
function closeSettings() {
  if (!settingsOpen) return;
  settingsOpen = false;
  $('#app').classList.remove('settings-open');
  const hv = $('#homeView'); if (hv) hv.classList.remove('fx-hide');
}
$$('.set-tab').forEach(b => b.onclick = () => go(b.dataset.p));
function fmtB(n) { if (n < 1024) return n + ' ' + t('Б'); if (n < 1048576) return (n / 1024).toFixed(1) + ' ' + t('КБ'); if (n < 1073741824) return (n / 1048576).toFixed(1) + ' ' + t('МБ'); return (n / 1073741824).toFixed(2) + ' ' + t('ГБ'); }
function ago(ts) { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? t('только что') : m < 60 ? t('{0} мин назад', m) : m < 1440 ? t('{0} ч назад', Math.round(m / 60)) : t('{0} дн назад', Math.round(m / 1440)); }
const exeName = p => String(p).split(/[\\/]/).pop();

/* ---------------- запуск приложения ---------------- */
async function enterApp() {
  await loadState();
  $('#app').classList.add('on');
  let reloaded = false; try { reloaded = sessionStorage.getItem('foxynet.reloaded') === '1'; sessionStorage.removeItem('foxynet.reloaded'); } catch {}
  if (reloaded) go('settings', { silent: true });
  const want = ST.settings.app.restoreMode && ST.settings.lastMode !== 'off' ? ST.settings.lastMode : null;
  if (want && ST.engine.mode === 'off' && ST.isAdmin) {
    log('in', t('Восстанавливаю режим: {0}', want === 'vpn' ? 'VPN' : t('Обход DPI')));
    setMode(want);
  }
  const firstView = reloaded ? $('#settingsView') : $('#homeView');
  firstView.classList.add('fx-hide');
  const sp = window.FoxySplash;
  if (sp && sp.canStart) {
    const snapshotCapable = canSnapshot();
    // На Android/телефоне снимок недоступен: сразу закрываем экран чёрной заставкой,
    // чтобы главный экран не мелькал до появления логотипа.
    if (!snapshotCapable) {
      sp.start();
      document.documentElement.classList.remove('booting');
    }
    // 1) Точный снимок главного экрана, пока окно ещё скрыто (пользователь не видит мигания)
    let dataUrl = null;
    try {
      try { await raceTimeout(document.fonts.ready, 1200); } catch {}
      if (snapshotCapable) document.documentElement.classList.remove('booting');
      firstView.classList.remove('fx-hide');
      void firstView.offsetWidth;
      if (snapshotCapable) {
        await sleep(70);
        dataUrl = await raceTimeout(API.snapshot(), 1400, null);
      }
    } catch {}
    firstView.classList.add('fx-hide');
    // 2) Показываем окно сразу с частицами, собирающими логотип
    const logoReady = sp.start();
    await sleep(30);
    try { if (API.win && API.win.show) await raceTimeout(API.win.show(), 400); } catch {}
    try {
      await raceTimeout(logoReady, 5000);
      if (dataUrl) {
        // 3) Те же частицы превращаются в главный экран
        const ok = await sp.morph(dataUrl, { duration: 1000 });
        if (ok) {
          firstView.classList.remove('fx-hide');
          await sp.finish();
          document.documentElement.classList.remove('booting');
          return;
        }
      }
    } catch {}
    document.documentElement.classList.remove('booting');
    firstView.classList.remove('fx-hide');
    await sp.finish();
    return;
  }
  // повторная загрузка страницы (например, смена языка) — без заставки
  try { await (window.__foxySplashDone || Promise.resolve()); } catch {}
  document.documentElement.classList.remove('booting');
  firstView.classList.remove('fx-hide');
}

/* ---------------- состояние ---------------- */
async function loadState() {
  ST = await API.state();
  $('#adminBar').classList.toggle('on', !ST.isAdmin);
  $('#swAuto').classList.toggle('on', !!ST.autostart);
  $('#swRestore').classList.toggle('on', ST.settings.app.restoreMode);
  $('#swStrict').classList.toggle('on', ST.settings.app.strict);
  $('#swAutoUpd').classList.toggle('on', ST.settings.app.autoUpdate);
  $('#vpnUpdSel').value = ST.settings.app.updatesViaVpn || 'ask';
  $('#langSel').value = ST.settings.app.lang || 'auto';
  renderEngine(ST.engine); renderProfiles(); renderRoutes(); renderDpi(); renderTg(ST.tg); renderComps(ST.components); { const av = $('#appVer'); if (av) av.textContent = ST.version; }
  const updDesc = $('#updDesc');
  if (updDesc) updDesc.textContent = ST.platform === 'android'
    ? t('Приложение: проверка при запуске и каждые 6 часов, установка APK через GitHub Releases. По умолчанию выключено')
    : t('Приложение и движки: проверка при запуске и каждые 6 часов, установка автоматически. По умолчанию выключено');
  setupAutoPing();
  if (API.shareGet) { renderShare(await API.shareGet()); LAN = await API.lanDevices(); renderNearby(); loadHotspot(); }
}

/* ---------------- раздача ---------------- */
let LAN = [], SHARE = null, lanTarget = null;
function renderShare(s) {
  if (!s) return; SHARE = s;
  $('#swLan').classList.toggle('on', s.lan);
  $('#lanStatus').textContent = !s.lan ? t('Выключено') : s.active ? t('Раздаётся — устройства в сети видят этот ПК') : t('Включится вместе с VPN');
  $('#lanStatus').style.color = s.active ? 'var(--green)' : '';
  $('#lanName').textContent = s.name;
  $('#lanAddr').textContent = s.ips.length ? s.ips.map(ip => ip + ':' + s.port).join(', ') : '—';
  if (document.activeElement !== $('#lanPw')) $('#lanPw').value = s.password;
  if (document.activeElement !== $('#wifiPw')) $('#wifiPw').value = s.wifiPassword;
}
async function shareSet(patch) {
  const r = await API.shareSet(patch);
  if (!r.ok) return toast(r.error);
  renderShare(r.share);
  if (patch.regen || patch.password) toast(t('Пароль изменён'));
  if (patch.wifiRegen || patch.wifiPassword) toast(SHARE.wifi ? t('Пароль Wi-Fi сохранён — выключите и включите точку доступа') : t('Пароль Wi-Fi сохранён'));
}
async function toggleLan(b) {
  const on = !b.classList.contains('on');
  await shareSet({ lan: on });
  if (on && ST.engine.mode !== 'vpn') toast(t('Раздача начнётся, когда вы включите VPN'));
}
async function loadHotspot() {
  if (DEMO) { $('#wifiStatus').textContent = t('Демо'); return; }
  const h = await API.hotspotStatus();
  renderHotspot(h);
}
function renderHotspot(h) {
  const sw = $('#swWifi');
  if (!h || !h.ok) { $('#wifiStatus').textContent = t('Не удалось проверить: {0}', tm((h && h.error) || '')); sw.disabled = true; return; }
  if (!h.available) { $('#wifiStatus').textContent = tm(h.reason); sw.disabled = true; sw.style.opacity = .4; sw.classList.remove('on'); return; }
  sw.disabled = false; sw.style.opacity = 1;
  sw.classList.toggle('on', !!h.on);
  $('#wifiStatus').textContent = h.on ? t('Работает · сеть «{0}»', h.ssid || 'FoxyNet') : t('Выключено · адаптер {0}', h.adapter);
  $('#wifiStatus').style.color = h.on ? 'var(--green)' : '';
  $('#wifiClients').textContent = h.on ? t('{0} из {1}', h.clients, h.max) : '—';
}
async function toggleWifi(b) {
  if (b.disabled) return;
  const on = !b.classList.contains('on');
  $('#wifiStatus').textContent = on ? t('Включаю…') : t('Выключаю…');
  const r = await API.hotspotSet(on);
  if (!r.ok) { toast(r.error); log('wr', 'Wi-Fi: ' + r.error); return loadHotspot(); }
  renderHotspot(r.hotspot);
  if (on) log('ok', t('Точка доступа FoxyNet включена'));
}
function renderNearby() {
  const el = $('#nearby'); if (!el) return;
  el.innerHTML = LAN.length ? '<div class="mini" style="font-weight:700;color:var(--muted)">' + t('Рядом в сети') + '</div>' + LAN.map(d => `<div class="near"><div class="ico"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg></div><div class="grow"><div class="t">${esc(d.name)}</div><div class="d">${esc(t('Делится VPN · {0}', d.ip))}</div></div><button class="btn" onclick="lanConnect('${esc(d.id)}')">${t('Подключиться')}</button></div>`).join('') : '';
}
function lanConnect(id) {
  lanTarget = LAN.find(d => d.id === id); if (!lanTarget) return;
  $('#lanMTitle').textContent = t('Подключиться к {0}', lanTarget.name);
  $('#lanMPw').value = ''; $('#lanMErr').textContent = ''; $('#lanModal').classList.add('on');
  setTimeout(() => $('#lanMPw').focus(), 50);
}
async function lanConnectGo() {
  const b = $('#lanMGo'); b.disabled = true; $('#lanMErr').className = 'det'; $('#lanMErr').textContent = t('Проверяю пароль…');
  const r = await API.lanConnect({ id: lanTarget.id, password: $('#lanMPw').value });
  b.disabled = false;
  if (!r.ok) { $('#lanMErr').className = 'det bad'; $('#lanMErr').textContent = tm(r.error); return; }
  $('#lanModal').classList.remove('on');
  ST.profiles = r.profiles; renderProfiles();
  toast(t('Подключено к {0}', lanTarget.name)); log('ok', t('VPN через устройство в сети: {0}', lanTarget.name));
  setMode('vpn');
}

/* ---------------- Telegram ---------------- */
function renderTg(tg) {
  if (!tg) return;
  ST.tg = tg; const T = tg;
  $('#swTg').classList.toggle('on', !!T.enabled);
  $('#tgAddr').textContent = '127.0.0.1:' + T.port;
  $('#tgStatus').textContent = T.status === 'on' ? t('Работает') : T.status === 'connecting' ? t('Запуск…') : T.status === 'error' ? tm(T.error) : t('Выключен');
  $('#tgStatus').style.color = T.status === 'on' ? 'var(--green)' : T.status === 'error' ? 'var(--red)' : '';
  if (ST.components) $('#tgVer').textContent = ST.components.tgws.version;
}
async function toggleTg(b) {
  const on = !b.classList.contains('on');
  b.classList.toggle('on', on);
  const r = await API.tgSet(on);
  if (!r.ok) { b.classList.toggle('on', !on); toast(r.error); log('wr', 'Telegram-прокси: ' + r.error); return; }
  renderTg(r.tg);
  if (on) { log('ok', t('Telegram-прокси запущен')); toast(t('Готово — нажмите «Подключить в Telegram»')); }
}
async function tgOpen() { if (ST.tg?.status !== 'on') return toast(t('Сначала включите Telegram-прокси')); await API.tgOpen(); }
async function tgCopy() { await API.tgCopy(); toast(t('Ссылка скопирована — отправьте её себе в Telegram и нажмите')); }

/* ---------------- обновления ---------------- */
// macOS: от zapret обновляются только списки сайтов (tpws встроен в программу и обновляется вместе с ней)
const COMP_ORDER = [['mihomo', 'VPN-движок mihomo'], ['zapret', UNIX ? 'Списки zapret (flowseal)' : 'zapret (flowseal)'], ['tgws', 'TG WS Proxy (flowseal)']];
const COMP_ORDER_ANDROID = [['mihomo', 'VPN-движок mihomo'], ['zapret', 'Обход DPI ByeDPI']];
function renderComps(c) {
  if (!c) return;
  ST.components = c;
  const av = $('#appVer'); if (av && ST.version) av.textContent = ST.version;
  const order = ST.platform === 'android' ? COMP_ORDER_ANDROID : COMP_ORDER;
  $('#compList').innerHTML = order.map(([id, name]) => {
    const v = c[id]?.version;
    const d = c[id]?.updated ? t('обновлено {0}', ago(c[id].updated)) : t('встроенная версия');
    return `<div class="comp"><div class="grow"><div class="t">${esc(t(name))}</div><div class="d" id="cd-${id}">${esc(d)}</div></div><span class="tag">${esc(v || '—')}</span></div>`;
  }).join('');
  if (ST.tg) $('#tgVer').textContent = c.tgws.version;
}
async function runUpdates() {
  const b = $('#updBtn'); b.disabled = true; b.textContent = t('Проверяю…');
  const r = await API.runUpdates();
  b.disabled = false; b.textContent = t('Проверить сейчас');
  if (!r.ok) return toast(r.error);
  renderComps(r.components);
  const res = r.results || {};
  const upd = Object.values(res).filter(x => x.status === 'updated');
  const fail = Object.values(res).filter(x => x.status === 'failed');
  const names = (l) => l.map(x => t(COMP_NAMES[x.name] || x.name)).join(', ');
  toast(upd.length ? t('Обновлено: {0}', names(upd)) : fail.length ? t('Не удалось проверить: {0}', names(fail)) : t('Всё актуально'));
}
// Смена языка: сохраняем и перезагружаем окно (режимы и приветствие при этом не трогаем)
async function setLang(v) {
  const r = await API.setSettings({ app: { lang: v } });
  if (!r.ok) return toast(r.error);
  try { sessionStorage.setItem('foxynet.reloaded', '1'); } catch {}
  if (API.win && API.win.reload) API.win.reload(); else location.reload();
}
async function setVpnUpd(v) { const r = await API.setSettings({ app: { updatesViaVpn: v } }); if (r.ok) ST.settings = r.settings; }
function answerVpn(choice) { $('#askVpn').classList.remove('on'); API.answerUpdateVpn(choice); if (choice === 'always') $('#vpnUpdSel').value = 'always'; }
const COMP_NAMES = { app: 'FoxyNet', mihomo: 'VPN-движок', zapret: 'zapret', tgws: 'TG WS Proxy', geo: 'списки сайтов РФ', ipset: 'список IP zapret' };
async function openGithub() { if (API.openGithub) await API.openGithub(); else if (API.openChannel) await API.openChannel(); }
async function relaunchAdmin() { const ok = await API.relaunchAdmin(); if (!ok) toast(t('Права не выданы — VPN и обход DPI не смогут запуститься')); }

/* ---------------- режимы ---------------- */
$('#orb').onclick = () => {
  const m = ST?.engine.mode || 'off';
  if (m !== 'off' || ST?.engine.status === 'connecting') setMode('off');
  else setMode('vpn');
};
$$('#modeSwitch button').forEach(b => b.onclick = () => {
  if (!ST) return;
  const m = b.dataset.m;
  const cur = WANT || (ST.engine.status === 'connecting' || ST.engine.status === 'on' ? ST.engine.mode : 'off');
  if (m === cur) return;
  setMode(m);
});
async function toggleDpi() {
  if (!ST) return;
  if (BUSY) { toast(t('Подождите, идёт переключение')); return; }
  const on = ST.engine.mode === 'dpi' && (ST.engine.status === 'on' || ST.engine.status === 'connecting' || WANT === 'dpi');
  setMode(on ? 'off' : 'dpi');
}
function renderDpiToggle() {
  const b = $('#dpiToggle'); if (!b || !ST) return;
  const on = ST.engine.mode === 'dpi' && (ST.engine.status === 'on' || ST.engine.status === 'connecting' || WANT === 'dpi');
  b.textContent = on ? t('Выключить обход DPI') : t('Включить обход DPI');
}

async function setMode(m) {
  if (!ST) return;
  if (BUSY && m !== 'off') { toast(t('Подождите, идёт переключение')); return; }
  if (m !== 'off' && !ST.isAdmin) { toast(t('Нужны права администратора')); $('#adminBar').classList.add('on'); return; }
  if (m === 'vpn' && !activeItem()) { toast(t('Сначала добавьте свой VPN-ключ')); Promise.resolve(go('profiles')).then(() => openAdd()); return; }
  const seq = ++MODE_SEQ;
  WANT = m; BUSY = m !== 'off';
  renderEngine(ST.engine);
  if (m === 'vpn') log('in', t('VPN: подключаю «{0}», маршруты — {1}', activeItem()?.name || '', t(RT[ST.settings.routes.mode])));
  if (m === 'dpi') log('in', t('Обход DPI: запускаю стратегию {0}', stratName(ST.settings.dpi.strategy)));
  if (m === 'off' && ST.engine.mode !== 'off') log('wr', t('Отключаю'));
  const r = await API.setMode(m);
  if (seq !== MODE_SEQ) { renderEngine(ST.engine); return; }
  BUSY = false; WANT = null;
  if (!r.ok && !r.cancelled) { toast(r.error); log('wr', r.error); }
  else if (r.ok) ST.settings.lastMode = m;
  renderEngine(ST.engine);
}

const RT = { all: 'весь трафик', noru: 'кроме российских', blocked: 'только заблокированные', only: 'только выбранные', except: 'все, кроме выбранных' };
const RT_SUB = { all: 'Весь трафик через VPN', noru: 'Российские сайты — напрямую', blocked: 'Через VPN только заблокированное', only: 'Через VPN только ваш список', except: 'Ваш список — напрямую' };


/* ---------------- пиксельный поток данных под кнопкой ---------------- */
const FLOW_W = 180, FLOW_H = 30, FLOW_PKT = 14, FLOW_SPAN = FLOW_W + 28;
let pulseRaf = 0, pulseDown = 0, pulseUp = 0, pulseTargetDown = 0, pulseTargetUp = 0;
let flowD = 0, flowU = 0, flowD_last = 0;
const flowPackets = [];
(function initFlow() {
  for (let lane = 0; lane < 2; lane++) for (let i = 0; i < FLOW_PKT; i++) {
    flowPackets.push({
      lane, idx: i, off: Math.random() * FLOW_SPAN,
      mult: 0.78 + Math.random() * 0.44, len: 1 + ((Math.random() * 3) | 0),
    });
  }
})();
function stopPulse() { if (pulseRaf) cancelAnimationFrame(pulseRaf); pulseRaf = 0; }
function startPulse() {
  stopPulse();
  const cv = $('#pulse'); if (!cv) return;
  cv.width = FLOW_W; cv.height = FLOW_H;
  const ctx = cv.getContext('2d');
  pulseDown = 0; pulseUp = 0; pulseTargetDown = 0; pulseTargetUp = 0; flowD = 0; flowU = 0; flowD_last = 0;
  const mod = (x, m) => ((x % m) + m) % m;
  const loop = (now) => {
    if (!ST || ST.engine.status !== 'on') { pulseRaf = 0; return; }
    if (!flowD_last) flowD_last = now;
    const dt = Math.min(0.05, (now - flowD_last) / 1000); flowD_last = now;
    pulseDown += (pulseTargetDown - pulseDown) * Math.min(1, dt * 1.6);
    pulseUp += (pulseTargetUp - pulseUp) * Math.min(1, dt * 1.6);
    const levelD = Math.min(1, Math.log10(1 + Math.max(0, pulseDown) / 2000) / 2.8);
    const levelU = Math.min(1, Math.log10(1 + Math.max(0, pulseUp) / 500) / 2.8);
    flowD += dt * (10 + levelD * 190);
    flowU += dt * (10 + levelU * 190);
    const countD = 3 + 11 * levelD, countU = 3 + 11 * levelU;
    ctx.clearRect(0, 0, FLOW_W, FLOW_H);
    // исходящие — слева направо (нижняя строка), входящие — справа налево (верхняя)
    for (const p of flowPackets) {
      const down = p.lane === 0;
      const level = down ? levelD : levelU;
      const count = down ? countD : countU;
      const vis = Math.max(0, Math.min(1, count - p.idx));
      if (vis <= 0.01) continue;
      const flow = down ? flowD : flowU;
      const x = Math.round(mod(p.off + (down ? -flow : flow) * p.mult, FLOW_SPAN) - 14);
      const y = down ? 7 : 20;
      const alpha = (0.20 + 0.76 * Math.min(1, level * 1.25)) * vis;
      ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
      for (let k = 0; k < p.len; k++) {
        const bx = x + k * 4;
        if (bx > -3 && bx < FLOW_W) ctx.fillRect(bx, y, 3, 3);
      }
      // пиксельный шлейф пакета
      for (let t = 0; t < 2; t++) {
        const bx = down ? x + (p.len + t) * 4 : x - (t + 1) * 4;
        const ta = alpha * (t === 0 ? .38 : .16);
        if (ta > .04 && bx > -3 && bx < FLOW_W) {
          ctx.fillStyle = `rgba(255,255,255,${ta.toFixed(2)})`;
          ctx.fillRect(bx, y, 3, 3);
        }
      }
    }
    pulseRaf = requestAnimationFrame(loop);
  };
  pulseRaf = requestAnimationFrame(loop);
}
const rnd2 = (a, b) => a + Math.random() * (b - a);

function renderEngine(s) {
  ST.engine = s;
  const home = $('#homeView');
  const mode = WANT || (s.status === 'connecting' || s.status === 'on' ? s.mode : 'off');
  clearInterval(statTimer); clearInterval(clockTimer);
  stopPulse(); pulseTargetDown = 0; pulseTargetUp = 0;
  home.classList.remove('active', 'active-dpi', 'connecting', 'err');
  const connecting = s.status === 'connecting' || (WANT && WANT !== 'off');
  if (connecting) home.classList.add('connecting');
  else if (s.status === 'on') { home.classList.add('active'); if (s.mode === 'dpi') home.classList.add('active-dpi'); }
  else if (s.status === 'error') home.classList.add('err');
  glow(s.status === 'on');
  const segMode = mode;
  $$('#modeSwitch button').forEach(b => b.classList.toggle('on', b.dataset.m === segMode));
  const stT = $('#stateT'), stS = $('#stateS'), cap = $('#powerCap'), v1 = $('#v1'), v2 = $('#v2'), rx = $('#rx'), tx = $('#tx');
  if (connecting) {
    const m = WANT || s.mode;
    stT.textContent = m === 'vpn' ? t('Подключение…') : t('Запуск обхода…');
    stS.textContent = m === 'vpn' ? (activeItem() ? t(activeItem().label || '') + ' · ' + (activeItem().name || '') : '') : stratName(ST.settings.dpi.strategy);
    cap.textContent = t('Отмена');
    v1.textContent = m === 'vpn' ? 'VPN' : 'DPI';
  } else if (s.status === 'on') {
    stT.innerHTML = '<span class="g">' + (s.mode === 'vpn' ? t('VPN подключён') : t('Обход DPI активен')) + '</span>';
    stS.textContent = s.mode === 'vpn' ? t(RT_SUB[ST.settings.routes.mode]) + (activeItem() ? ' · ' + (activeItem().name || '') : '') : t('Стратегия: {0}', stratName(s.strategy || ST.settings.dpi.strategy));
    cap.textContent = s.mode === 'vpn' ? t('Выключить VPN') : t('Выключить обход DPI');
    v1.textContent = s.mode === 'vpn' ? 'VPN' : 'DPI';
    const tick = () => { const t0 = Math.floor((Date.now() - s.since) / 1000); v2.textContent = [t0 / 3600, t0 / 60 % 60, t0 % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':'); };
    tick(); clockTimer = setInterval(tick, 1000);
    startPulse();
    let lastStats = null;
    const pull = async () => {
      let x = null; try { x = await API.stats(); } catch {}
      if (x) {
        rx.textContent = fmtB(x.down); tx.textContent = fmtB(x.up);
        const now = performance.now();
        if (lastStats) {
          const dt = (now - lastStats.t) / 1000;
          if (dt > 0.2) {
            pulseTargetDown = Math.max(0, (x.down - lastStats.down) / dt);
            pulseTargetUp = Math.max(0, (x.up - lastStats.up) / dt);
          }
        }
        lastStats = { t: now, down: x.down, up: x.up };
      } else {
        if (s.mode !== 'vpn') rx.textContent = tx.textContent = '—';
        pulseTargetDown = 0; pulseTargetUp = 0;
      }
    };
    pull(); statTimer = setInterval(pull, 1200);
  } else {
    stT.textContent = s.status === 'error' ? t('Ошибка') : t('Отключено');
    stS.textContent = s.status === 'error' ? tm(s.error) : t('Трафик идёт напрямую');
    cap.textContent = t('Включить VPN');
    v1.textContent = '—'; v2.textContent = '00:00:00'; rx.textContent = tx.textContent = '0 ' + t('Б');
  }
  renderDpiToggle();
}
function glow(on) { const g1 = $('#g1'), g2 = $('#g2'); if (!g1 || !g2) return; g1.style.opacity = on ? .7 : .45; g2.style.opacity = on ? .5 : .28; g1.style.background = on ? '#555555' : '#444444'; }
/* ---------------- профили ---------------- */
const allItems = () => ST.profiles.groups.flatMap(g => g.items);
const activeItem = () => ST && (allItems().find(i => i.id === ST.profiles.active) || allItems()[0]);
const pingCls = v => v == null ? '' : v < 0 ? 'r' : v < 120 ? 'g' : v < 250 ? 'y' : 'r';
const pingTxt = v => v === undefined ? t('— мс') : v === null ? 'UDP' : v < 0 ? t('нет') : t('{0} мс', v);

// флаг страны (SVG) или нейтральный значок
const flagCache = {};
function flagImg(cc, cls = 'fl') {
  const svg = cc && window.FLAGS && window.FLAGS[cc];
  if (!svg) return `<span class="${cls} fl-none"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg></span>`;
  if (!flagCache[cc]) flagCache[cc] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  return `<img class="${cls}" src="${flagCache[cc]}" alt="${cc}" title="${cc}">`;
}
let PQ = '';
const cleanName = (n) => String(n || '').replace(/[\u{1F1E6}-\u{1F1FF}]{2}\s*/gu, '').trim() || n;
const COLLAPSED = (() => { try { return JSON.parse(localStorage.getItem('foxynet.collapsed') || '{}'); } catch { return {}; } })();
function toggleGroup(id) {
  COLLAPSED[id] = !isCollapsed({ id, type: 'sub' }); try { localStorage.setItem('foxynet.collapsed', JSON.stringify(COLLAPSED)); } catch {}
  renderProfiles();
}
const isCollapsed = (g) => g.id in COLLAPSED ? COLLAPSED[g.id] : g.type === 'sub'; // подписки по умолчанию свёрнуты
function setProfQuery(v) { PQ = v.trim().toLowerCase(); renderProfiles(); }
function profRow(g, p, active) {
  return `<button class="prof ${p.id === active ? 'on' : ''}" onclick="selProf('${p.id}')">
          ${flagImg(p.cc)}
          <div class="grow"><div class="t">${esc(cleanName(p.name))}</div><div class="d">${esc(t(p.label))}${p.ip ? ' · <span class="ipv">' + esc(p.ip) + '</span>' : p.server ? ' · ' + esc(p.server) : ''}</div></div>
          <span class="ping ${pingCls(PINGS[p.id])}" title="${PINGS[p.id] === null ? t('Пинг UDP-протоколов виден только при подключении') : ''}">${pingTxt(PINGS[p.id])}</span>
          <span class="pdel" title="${t('Удалить')}" onclick="event.stopPropagation();delProf('${p.id}')">×</span>
        </button>`;
}
function renderProfiles() {
  const P = ST.profiles;
  const total = P.groups.reduce((n, g) => n + g.items.length, 0);
  $('#profSearch').style.display = total > 3 ? '' : 'none';
  const match = (p) => !PQ || [p.name, p.label, p.ip, p.server, p.cc].some(x => x && String(x).toLowerCase().includes(PQ));
  let shown = 0;
  $('#profList').innerHTML = P.groups.map(g => {
    const items = g.items.filter(match);
    shown += items.length;
    if (PQ && !items.length) return '';
    const sub = g.type === 'sub';
    const closed = sub && !PQ && isCollapsed(g);
    const hasActive = g.items.some(p => p.id === P.active);
    const ccs = [...new Set(g.items.map(p => p.cc).filter(Boolean))].slice(0, 6);
    const head = sub
      ? `<div class="gh sub ${closed ? 'closed' : ''}" onclick="toggleGroup('${g.id}')"><span class="chev">›</span><span>${esc(t(g.name))}</span><span class="tag">${t('подписка')}</span>${hasActive ? '<span class="tag p">' + t('активный') + '</span>' : ''}
          <span class="gflags">${ccs.map(c => flagImg(c, 'fls')).join('')}</span>
          <span class="grow mini" style="font-weight:500">${t('{0} серв. · обновлено {1}', g.items.length, ago(g.updated))}</span>
          <button class="mini" onclick="event.stopPropagation();updSub('${g.id}')">${t('Обновить')}</button><button class="pdel" title="${t('Удалить подписку')}" onclick="event.stopPropagation();delProf('${g.id}')">×</button></div>`
      : `<div class="gh"><span>${esc(t(g.name))}</span></div>`;
    const body = closed ? '' : `<div class="plist">${items.length ? items.map(p => profRow(g, p, P.active)).join('') : (g.id !== 'mine' ? '<div class="mini">' + t('Пусто') + '</div>' : `<div class="empty"><div class="grow"><div class="t">${t('Добавьте свой VPN-ключ')}</div><div class="d">${t('Ключ Amnezia (vpn://), ссылка VLESS / Trojan / Hysteria 2 и др., файл .conf или подписка. Один ключ — одно устройство: для каждого устройства нужен свой ключ AmneziaWG.')}</div></div><button class="btn" style="height:42px;font-size:14px" onclick="openAdd()">${t('+ Добавить')}</button></div>`)}</div>`;
    return `<div class="pgroup">${head}${body}</div>`;
  }).join('') + (PQ && !shown ? '<div class="mini" style="padding:10px 2px">' + t('Ничего не найдено') + '</div>' : '');
  const a = activeItem();
  const hp = $('#hpName');
  if (hp) hp.textContent = a ? cleanName(a.name) : t('Добавить ключ');
  const hpProto = $('#hpProto'); if (hpProto) hpProto.textContent = a?.label ? t(a.label) : '—';
  const hpIp = $('#hpIp'); if (hpIp) hpIp.textContent = a?.ip || a?.server || '—';
  const hpPing = $('#hpPing'); if (hpPing) hpPing.textContent = pingTxt(PINGS[a?.id]);
  const hpRoute = $('#hpRoute'); if (hpRoute) { const rt = t(RT[ST.settings.routes.mode]); hpRoute.textContent = rt[0].toUpperCase() + rt.slice(1); }
}
async function selProf(id) {
  const r = await API.selectProfile(id);
  if (!r.ok) return toast(r.error);
  ST.profiles = r.profiles; renderProfiles();
  log('in', t('Активный профиль: {0}', activeItem().name));
  if (ST.engine.mode === 'vpn' && ST.engine.status === 'on') setMode('vpn');
}
async function delProf(id) {
  const r = await API.deleteProfile(id);
  if (!r.ok) return toast(r.error);
  ST.profiles = r.profiles; renderProfiles();
}
async function updSub(id) {
  toast(t('Обновляю подписку…'));
  const r = await API.updateSub(id);
  if (!r.ok) return toast(r.error);
  ST.profiles = r.profiles; renderProfiles(); toast(t('Подписка обновлена'));
}
async function pingAll(quiet) {
  if (!quiet) { PINGS = {}; renderProfiles(); }
  PINGS = await API.ping(); renderProfiles();
}
let autoPingT = null;
function setupAutoPing() {
  clearInterval(autoPingT);
  if (!ST || ST.platform === 'android') return;
  const n = ST.settings.app.autoPing || 0;
  $('#autoPingSel').value = String(n);
  if (n > 0) { pingAll(true); autoPingT = setInterval(() => pingAll(true), n * 60000); }
}
async function setAutoPing(n) {
  const r = await API.setSettings({ app: { autoPing: n } });
  if (!r.ok) return toast(r.error);
  ST.settings = r.settings; setupAutoPing();
  toast(n ? t('Пинг проверяется каждые {0} мин', n) : t('Автопинг выключен'));
}
function openAdd() { $('#modal').classList.add('on'); $('#linkIn').value = ''; detect(); setTimeout(() => $('#linkIn').focus(), 50); }
function closeAdd() { $('#modal').classList.remove('on'); }
$$('#addTabs button').forEach(b => b.onclick = () => { $$('#addTabs button').forEach(x => x.classList.toggle('on', x === b)); $$('.tpane').forEach(p => p.classList.toggle('on', p.id === 't-' + b.dataset.t)); });
let detT;
function detect() {
  clearTimeout(detT);
  detT = setTimeout(async () => {
    const v = $('#linkIn').value.trim(), d = $('#det');
    if (!v) { d.className = 'det'; d.textContent = t('Ключи Amnezia (vpn://), VLESS, VMess, Trojan, Shadowsocks, Hysteria 2, TUIC, WireGuard. Можно несколько строк.'); return; }
    const first = /\[interface\]/i.test(v) ? v : v.split(/\r?\n/)[0];
    const r = await API.checkLink(first);
    const n = /\[interface\]/i.test(v) ? 1 : v.split(/\r?\n/).filter(x => x.trim()).length;
    d.className = 'det ' + (r.ok ? 'ok' : 'bad');
    d.textContent = r.ok ? `✓ ${t(r.label)} · ${r.name}${n > 1 ? t(' и ещё {0}', n - 1) : ''}` : tm(r.error);
  }, 200);
}
$('#linkIn').addEventListener('input', detect);
async function paste() { try { const v = API.readClipboard ? await API.readClipboard() : await navigator.clipboard.readText(); $('#linkIn').value = v || ''; detect(); } catch { toast(t('Нет доступа к буферу — вставьте Ctrl+V')); } }
async function addLink() {
  const b = $('#linkBtn'); b.disabled = true;
  const r = await API.addLink($('#linkIn').value);
  b.disabled = false;
  if (!r.ok) return toast(r.error);
  ST.profiles = r.profiles; renderProfiles(); closeAdd(); toast(r.subscription ? t('Подписка добавлена: {0} серв.', r.added) : r.added > 1 ? t('Добавлено профилей: {0}', r.added) : t('Профиль добавлен'));
}
async function addSub() {
  const b = $('#subBtn'); b.disabled = true; b.textContent = t('Загрузка…');
  const r = await API.addSub({ name: $('#subName').value.trim(), url: $('#subUrl').value.trim() });
  b.disabled = false; b.textContent = t('Импортировать');
  if (!r.ok) return toast(r.error);
  ST.profiles = r.profiles; renderProfiles(); closeAdd();
  toast(t('Серверов из подписки: {0}', r.added) + (r.skipped ? t(' · пропущено: {0}', r.skipped) : ''));
}
async function addFile(inp) {
  const f = inp.files[0]; inp.value = '';
  if (!f) return;
  if (f.size > 1024 * 1024) return toast(t('Файл слишком большой'));
  const r = await API.addLink(await f.text());
  if (!r.ok) return toast(r.error);
  ST.profiles = r.profiles; renderProfiles(); closeAdd(); toast(t('Профиль добавлен из файла'));
}

/* ---------------- маршруты ---------------- */
let reconnectT;
function reconnectSoon() {
  if (ST.engine.mode !== 'vpn' || ST.engine.status !== 'on') return;
  clearTimeout(reconnectT);
  reconnectT = setTimeout(() => { log('in', t('Маршруты изменены — переподключаю VPN')); setMode('vpn'); }, 900);
}
async function saveRoutes(patch) {
  const r = await API.setSettings({ routes: patch });
  if (!r.ok) return toast(r.error);
  ST.settings = r.settings; renderRoutes(); renderProfiles(); reconnectSoon();
}
$$('#rmode button,#rmode2 button').forEach(b => b.onclick = () => saveRoutes({ mode: b.dataset.r }));
function renderRoutes() {
  const R = ST.settings.routes, m = R.mode;
  $$('#rmode button,#rmode2 button').forEach(b => b.classList.toggle('on', b.dataset.r === m));
  $('#rlists').classList.toggle('dis', m === 'all');
  const vpn = m === 'only' || m === 'blocked';
  const role = t(m === 'noru' ? 'доп. напрямую' : m === 'blocked' ? 'доп. через VPN' : vpn ? 'через VPN' : 'напрямую');
  $('#roleS').textContent = $('#roleA').textContent = role;
  $('#roleS').className = $('#roleA').className = 'tag ' + (vpn ? 'p' : '');
  const ac = $('#autocard'); ac.classList.toggle('hide', !(m === 'noru' || m === 'blocked'));
  if (m === 'noru') { $('#acIco').textContent = 'RU'; $('#acT').textContent = t('Российские сайты и IP — напрямую'); $('#acD').textContent = t('Зоны .ru .рф .su, category-ru, Госуслуги, банки, geoip:ru'); }
  if (m === 'blocked') { $('#acIco').textContent = '⛔'; $('#acT').textContent = t('Заблокированные в РФ — через VPN'); $('#acD').textContent = 'ru-blocked (antifilter + re:filter), YouTube, Discord, Telegram'; }
  $('#acN').textContent = 'runetfreedom';
  const isAndroid = ST.platform === 'android';
  $('#acU').textContent = isAndroid ? t('встроенные списки') : (ST.geo ? t('обновлено {0}', ago(ST.geo.updated)) : t('скачаются при подключении (~90 МБ)'));
  const gb = $('#geoBtn'); if (gb) gb.style.display = isAndroid ? 'none' : '';
  $('#sites').innerHTML = R.sites.map((s, i) => `<span class="chip">${esc(s)}<button onclick="delSite(${i})">×</button></span>`).join('') || '<span class="mini">' + t('Список пуст') + '</span>';
  $('#cntSites').textContent = R.sites.length;
  renderApps();
  renderSplit();
}
function addSite() {
  const v = $('#siteIn').value.split(/[\s,;]+/).map(x => x.trim().toLowerCase().replace(/^https?:\/\//, '')).map(x => /^[\d.]+\/\d+$|^[0-9a-f:]+\/\d+$/.test(x) ? x : x.replace(/\/.*$/, '')).filter(Boolean);
  const sites = [...ST.settings.routes.sites]; v.forEach(x => { if (!sites.includes(x)) sites.push(x); });
  $('#siteIn').value = ''; saveRoutes({ sites });
}
function delSite(i) { const sites = [...ST.settings.routes.sites]; sites.splice(i, 1); saveRoutes({ sites }); }
function renderApps() {
  const q = ($('#appIn').value || '').toLowerCase(), apps = ST.settings.routes.apps;
  $('#apps').innerHTML = apps.map((a, i) => {
    const n = exeName(a.path).replace(/\.(exe|app)$/i, '');
    if (q && !n.toLowerCase().includes(q)) return '';
    const hue = [...n].reduce((h, c) => h + c.charCodeAt(0), 0) % 360;
    return `<div class="app"><div class="ai" style="background:hsla(${hue},70%,60%,.15);color:hsl(${hue},70%,70%)">${esc(n[0] || '?')}</div><div class="grow"><div>${esc(n)}</div><div class="p">${esc(a.path)}</div></div>
      <span class="pdel" title="${t('Убрать')}" onclick="delApp(${i})">×</span><button class="sw ${a.on ? 'on' : ''}" onclick="togApp(${i})"></button></div>`;
  }).join('') || '<div class="mini" style="padding:6px 0">' + t(UNIX ? 'Добавьте программу кнопкой «Выбрать приложение»' : 'Добавьте программу кнопкой «Выбрать .exe»') + '</div>';
  $('#cntApps').textContent = t('{0} выбрано', apps.filter(a => a.on).length);
}
function togApp(i) { const apps = ST.settings.routes.apps.map(a => ({ ...a })); apps[i].on = !apps[i].on; saveRoutes({ apps }); }
function delApp(i) { const apps = ST.settings.routes.apps.filter((_, j) => j !== i); saveRoutes({ apps }); }
async function addExe() {
  const p = await API.pickExe(); if (!p) return;
  const apps = ST.settings.routes.apps.filter(a => a.path.toLowerCase() !== p.toLowerCase());
  apps.unshift({ path: p, on: true }); saveRoutes({ apps });
}

/* ---------------- раздельный VPN (Android) ---------------- */
let SPLIT_Q = '';
function splitMode() { return (ST && ST.settings.split && ST.settings.split.mode) || 'off'; }
function splitApps() { return (ST && ST.settings.split && Array.isArray(ST.settings.split.apps)) ? ST.settings.split.apps : []; }
function listApps() { return (ST && Array.isArray(ST.apps)) ? ST.apps : []; }
function renderSplit() {
  const card = $('#splitCard'); if (!card || !ST) return;
  const m = splitMode(), sel = splitApps();
  $$('#splitMode button').forEach(b => b.classList.toggle('on', b.dataset.s === m));
  const tag = $('#splitTag');
  if (tag) { tag.textContent = m === 'off' ? t('выключен') : m === 'only' ? t('только выбранные') : t('кроме выбранных'); tag.className = 'tag' + (m !== 'off' ? ' p' : ''); }
  const cnt = $('#splitCnt'); if (cnt) cnt.textContent = sel.length ? t('{0} прил.', sel.length) : '';
  renderSplitApps();
}
function renderSplitApps() {
  const box = $('#splitApps'); if (!box || !ST) return;
  const sel = splitApps();
  const q = (($('#splitSearch') && $('#splitSearch').value) || '').trim().toLowerCase();
  const apps = listApps();
  if (!apps.length) { box.innerHTML = '<div class="mini" style="padding:8px 0">' + t('Список приложений недоступен') + '</div>'; return; }
  const list = apps.filter(a => !q || ((a.name || '') + ' ' + (a.pkg || '')).toLowerCase().includes(q))
    .sort((a, b) => (sel.includes(b.pkg) - sel.includes(a.pkg)) || String(a.name).localeCompare(String(b.name), 'ru'));
  box.innerHTML = list.map(a => `<button class="sapp ${sel.includes(a.pkg) ? 'on' : ''}" onclick="toggleSplitApp('${esc(a.pkg).replace(/'/g, "\\'")}')" title="${esc(a.pkg)}"><span class="ai">${esc((String(a.name || '?').trim().charAt(0) || '?').toUpperCase())}</span><span class="grow"><span class="nm">${esc(a.name)}</span><span class="pk">${esc(a.pkg)}</span></span><span class="chk">✓</span></button>`).join('') || '<div class="mini" style="padding:8px 0">' + t('Ничего не найдено') + '</div>';
  const hint = $('#splitHint');
  if (hint) hint.textContent = splitMode() === 'off'
    ? t('Выберите «Только выбранные» или «Все, кроме выбранных», чтобы пускать через VPN не все приложения.')
    : t('Изменения применяются сразу — при включённом VPN он переподключится.');
}
async function saveSplit(mode, apps) {
  const r = await API.setSettings({ split: { mode, apps } });
  if (!r.ok) return toast(r.error);
  ST.settings = r.settings; renderSplit();
  if (ST.engine.mode === 'vpn' && ST.engine.status === 'on') reconnectSoon();
}
function setSplitMode(m) { saveSplit(m, splitApps()); }
function toggleSplitApp(pkg) {
  let list = splitApps().slice();
  const had = list.includes(pkg);
  if (had) list = list.filter(x => x !== pkg); else list.push(pkg);
  let mode = splitMode();
  if (!had && mode === 'off') mode = 'only';
  saveSplit(mode, list);
}
function clearSplitApps() { saveSplit(splitMode(), []); }
$$('#splitMode button').forEach(b => b.onclick = () => setSplitMode(b.dataset.s));
async function updAuto() {
  const b = $('#geoBtn'); b.disabled = true; b.textContent = t('Загрузка…');
  const r = await API.updateGeo();
  b.disabled = false; b.textContent = t('Обновить');
  if (!r.ok) return toast(r.error);
  ST.geo = r.geo; renderRoutes(); toast(t('Списки обновлены')); reconnectSoon();
}

/* ---------------- обход DPI ---------------- */
const stratName = id => t((ST?.strategies.find(s => s.id === id) || ST?.strategies[0] || { name: '—' }).name);
function renderDpi() {
  const d = ST.settings.dpi;
  $('#strats').innerHTML = ST.strategies.map(s => `<button class="strat ${s.id === d.strategy ? 'on' : ''}" onclick="saveDpi({strategy:'${esc(s.id).replace(/'/g, "\\'")}'})"><div class="radio"></div><div class="grow"><div class="t">${esc(t(s.name))}</div></div></button>`).join('')
    || '<div class="mini">' + t('Стратегии не найдены — нет папки engines/zapret') + '</div>';
  $('#gameSel').value = d.game; $('#ipsetSel').value = d.ipset;
  $('#ytwsSel').value = d.youtubeWs === false ? 'off' : 'on';
  $('#lsG').textContent = t('{0} доменов', ST.lists.general);
  $('#lsGg').textContent = t('{0} доменов', ST.lists.google);
  $('#lsIp').textContent = d.ipset === 'list' ? t('{0} подсетей', ST.lists.ipset.toLocaleString(LANG)) : d.ipset === 'any' ? t('любые IP') : t('выключен');
  renderDpiToggle();
}
async function saveDpi(patch) {
  const r = await API.setSettings({ dpi: patch });
  if (!r.ok) return toast(r.error);
  ST.settings = r.settings; renderDpi();
  if (patch.strategy) log('in', t('Стратегия DPI: {0}', stratName(patch.strategy)));
  if (ST.engine.mode === 'dpi' && ST.engine.status === 'on') setMode('dpi');
}
const pickEls = () => [[$('#autoBar'), $('#autoD'), $('#autoBtn'), t('Запустить')]];
function pickUi(text, pct, running) {
  for (const [bar, d, btn, idle] of pickEls()) {
    if (!bar || !d || !btn) continue;
    if (text != null) d.textContent = text;
    if (pct != null) { bar.style.display = 'block'; bar.querySelector('i').style.width = pct + '%'; }
    btn.textContent = running ? t('Стоп') : idle;
  }
}
async function autoPick(fromHome) {
  if (picking) { API.autopickStop(); pickUi(t('Останавливаю…'), null, true); return; }
  if (!ST.isAdmin) { toast(t('Нужны права администратора')); return; }
  if (BUSY) { toast(t('Подождите, идёт переключение')); return; }
  picking = true; BUSY = true;
  const before = ST.engine.status === 'on' ? ST.engine.mode : 'off';
  if (before === 'vpn') log('in', t('VPN временно выключен на время теста'));
  pickUi(t('Начинаю…'), 0, true);
  log('in', t('Автоподбор стратегии DPI'));
  let r;
  try { r = await API.autopick(); }
  finally { picking = false; BUSY = false; }
  ST = { ...ST, ...(await API.state()) };
  renderDpi(); renderEngine(ST.engine);
  if (!r.ok) { pickUi(tm(r.error), null, false); return toast(r.error); }
  if (r.found) {
    pickUi(t('Готово: {0} — YouTube и Discord открываются', r.found.name), 100, false);
    toast(t('Найдена рабочая стратегия: {0}', r.found.name)); log('ok', t('Автоподбор: {0}', r.found.name));
    // вернуть VPN, если был включён; иначе сразу включить обход DPI с найденной стратегией
    if (!r.cancelled) setMode(before === 'vpn' ? 'vpn' : 'dpi');
  } else {
    pickUi(r.cancelled ? t('Остановлено') : t('Не нашлось стратегии, при которой открываются и YouTube, и Discord'), null, false);
    log('wr', t('Автоподбор: рабочая стратегия не найдена (проверено {0})', r.tried));
    if (before !== 'off') setMode(before);
  }
}
async function updIpset() {
  const b = $('#ipsetBtn'); b.disabled = true; b.textContent = t('Загрузка…');
  const r = await API.updateIpset();
  b.disabled = false; b.textContent = t('Обновить список IP');
  if (!r.ok) return toast(r.error);
  ST.lists = r.lists; renderDpi(); toast(t('Список IP обновлён: {0}', r.count.toLocaleString(LANG)));
}

/* ---------------- настройки и обновления ---------------- */
async function toggleAuto(b) {
  const on = !b.classList.contains('on');
  if (!ST.isAdmin) return toast(t('Автозапуск настраивается с правами администратора'));
  const r = await API.autostart(on); b.classList.toggle('on', !!r);
  if (r !== on) toast(t('Не удалось изменить автозапуск'));
}
async function toggleSet(b, key) {
  const on = !b.classList.contains('on');
  const r = await API.setSettings({ app: { [key]: on } });
  if (!r.ok) return toast(r.error);
  ST.settings = r.settings; b.classList.toggle('on', on);
  if (key === 'strict') reconnectSoon();
}
/* ---------------- события главного процесса ---------------- */
/* ---------------- уведомление о новом обновлении ---------------- */
let UPD_INFO = null, updCheckTimer = null;
function renderUpdateFab() {
  const b = $('#updFab'); if (!b) return;
  if (!UPD_INFO) { b.classList.remove('on', 'busy'); return; }
  const label = t('Доступно обновление {0}', UPD_INFO.version);
  b.title = label; b.setAttribute('aria-label', label);
  b.classList.add('on');
}
async function checkAppUpdate() {
  if (!API.checkAppUpdate) return;
  try {
    const r = await API.checkAppUpdate();
    if (r && r.ok && r.update) { UPD_INFO = r.update; renderUpdateFab(); }
  } catch {}
}
async function installAppUpdate() {
  const b = $('#updFab'); if (!b || !UPD_INFO || b.classList.contains('busy')) return;
  b.classList.add('busy');
  let r = null;
  try { r = await API.installAppUpdate(); } catch (e) { r = { ok: false, error: e.message }; }
  if (r && r.ok && r.installed) {
    UPD_INFO = null; renderUpdateFab();
  } else if (r && r.ok && r.started) {
    // приложение перезапустится/откроет установщик — кнопку убираем
    b.classList.remove('busy');
    if (ST && ST.platform === 'android') { UPD_INFO = null; renderUpdateFab(); }
  } else {
    b.classList.remove('busy');
    toast((r && r.error) || t('Не удалось установить обновление'));
  }
}
function scheduleUpdateCheck() {
  clearInterval(updCheckTimer);
  setTimeout(() => { checkAppUpdate(); updCheckTimer = setInterval(checkAppUpdate, 6 * 3600 * 1000); }, 2200);
}

API.on('update-progress', p => { const el = p.name && $('#cd-' + p.name); if (el && p.total) el.textContent = t('скачивается {0}%', Math.round(p.got / p.total * 100)); });
API.on('engine-state', s => { if (!ST) return; const prev = ST.engine; renderEngine(s); if (s.status === 'error' && prev.status !== 'error') { toast(s.error); log('wr', s.error); } if (s.status === 'on' && prev.status !== 'on') log('ok', s.mode === 'vpn' ? t('VPN подключён') : t('Обход DPI активен')); });
API.on('engine-log', l => { if (l.level === 'info' && /\[(TCP|UDP)\]/.test(l.msg)) return; if (/wpad|\.igd_|\.local\b|\.lan\b/i.test(l.msg)) return; log(l.level === 'error' || l.level === 'fatal' || l.level === 'warn' ? 'wr' : l.level === 'ok' ? 'ok' : 'in', l.msg); });
API.on('geo-progress', p => { if (ST?.engine.status === 'connecting' || WANT === 'vpn') $('#stateS').textContent = t('Загружаю списки РФ: {0} МБ', p.total ? t('{0} из {1}', (p.got / 1048576).toFixed(0), (p.total / 1048576).toFixed(0)) : (p.got / 1048576).toFixed(0)); });
API.on('autopick-progress', p => pickUi(t('Проверяю «{0}» ({1}/{2})…', p.name, p.i + 1, p.n), (p.i + 1) / p.n * 100, true));
API.on('tray-mode', m => setMode(m));
API.on('tg-state', t => { if (ST) { renderTg(t); if (t.status === 'error') log('wr', 'Telegram-прокси: ' + t.error); } });
API.on('components', c => ST && renderComps(c));
API.on('profiles-updated', p => { if (ST) { ST.profiles = p; renderProfiles(); } });
API.on('share-state', s => ST && renderShare(s));
API.on('lan-devices', d => { LAN = d; renderNearby(); });
API.on('update-ask-vpn', d => { $('#askTxt').textContent = t('Напрямую не получилось скачать: {0}.', d.items.map(n => t(COMP_NAMES[n] || n)).join(', ')); $('#askVpn').classList.add('on'); });

/* ---------------- запуск ---------------- */
(async () => {
  const info = await API.info();
  log('in', t('FoxyNet {0} запущен', info.version) + (DEMO ? t(' (демо-режим в браузере)') : ''));
  try { await enterApp(); } catch (e) { toast(t('Ошибка запуска: {0}', tm(e.message))); }
  scheduleUpdateCheck();
})();

/* ---------------- демо-режим (браузер без приложения) ---------------- */
function DemoAPI() {
  const h = {}; const emit = (e, d) => (h[e] || []).forEach(f => f(d));
  const st = {
    engine: { mode: 'off', status: 'off', since: 0, error: null },
    settings: { lastMode: 'off', activeProfile: null, routes: { mode: 'noru', sites: ['youtube.com', 'discord.com'], apps: [{ path: 'C:\\Users\\User\\AppData\\Roaming\\Telegram Desktop\\Telegram.exe', on: true }] }, dpi: { strategy: 'general.bat', game: 'off', ipset: 'none', youtubeWs: true }, app: { restoreMode: false, strict: false, autoUpdate: false, updatesViaVpn: 'ask', autoPing: 0 } },
    profiles: { active: null, groups: [{ id: 'mine', name: 'Мои профили', type: 'manual', items: [] }] },
    strategies: ['Стандартная', 'ALT', 'ALT 2', 'FAKE TLS AUTO', 'SIMPLE FAKE'].map((n, i) => ({ id: i ? 'general (' + n + ').bat' : 'general.bat', name: n })),
    lists: { general: 59, google: 22, ipset: 33048 }, geo: null, isAdmin: true, autostart: false,
    version: '2.1.0',
    tg: { status: 'off', error: null, port: 1443, enabled: false },
    components: { mihomo: { version: 'v1.19.32' }, zapret: { version: '2.1.0' }, tgws: { version: 'v1.11.2' } },
  };
  st.settings.app.autoUpdate = false; st.settings.app.updatesViaVpn = 'ask'; st.settings.app.autoPing = 0;
  const setE = p => { st.engine = { ...st.engine, ...p }; emit('engine-state', st.engine); };
  return {
    state: async () => JSON.parse(JSON.stringify(st)),
    setMode: async (m) => { if (m === 'off') { setE({ mode: 'off', status: 'off' }); return { ok: true }; } setE({ mode: m, status: 'connecting' }); await sleep(1200); setE({ status: 'on', since: Date.now(), strategy: st.settings.dpi.strategy }); return { ok: true }; },
    stats: async () => ({ down: Math.floor(Math.random() * 5e7), up: Math.floor(Math.random() * 5e6) }),
    checks: async () => ({ youtube: 120, discord: 90, telegram: 60 }),
    checkLink: async (t) => /^(vpn|vless|vmess|trojan|ss|hy2|tuic|wireguard):\/\//i.test(t) ? { ok: true, label: t.split(':')[0].toUpperCase(), name: 'Сервер' } : { ok: false, error: 'Формат не поддерживается' },
    addLink: async () => { const id = 'd' + Date.now(); st.profiles.groups[0].items.push({ id, name: 'Мой сервер', label: 'AmneziaWG 3.1', cc: 'FI' }); if (!st.profiles.active) st.profiles.active = id; return { ok: true, profiles: st.profiles, added: 1 }; },
    addSub: async () => { const mk = (n, cc, ip) => ({ id: 's' + Math.random(), name: n, label: 'VLESS', cc, ip }); st.profiles.groups.push({ id: 'sub1', name: 'sub.example.com', type: 'sub', updated: Date.now(), items: [mk('🇫🇮 Helsinki', 'FI', '95.217.10.2'), mk('🇩🇪 Frankfurt', 'DE', '49.12.1.7'), mk('🇳🇱 Amsterdam', 'NL', '185.107.56.3'), mk('🇺🇸 New York', 'US', '104.21.5.9')] }); return { ok: true, profiles: st.profiles, added: 4 }; },
    updateSub: async () => ({ ok: true, profiles: st.profiles }),
    deleteProfile: async (id) => { st.profiles.groups.forEach(g => g.items = g.items.filter(i => i.id !== id)); return { ok: true, profiles: st.profiles }; },
    selectProfile: async (id) => { st.profiles.active = id; st.settings.activeProfile = id; return { ok: true, profiles: st.profiles }; },
    ping: async () => ({}),
    setSettings: async (p) => { for (const k of Object.keys(p)) { if (p[k] && typeof p[k] === 'object') Object.assign(st.settings[k], p[k]); else st.settings[k] = p[k]; } return { ok: true, settings: st.settings }; },
    autopick: async () => { for (let i = 0; i < 3; i++) { emit('autopick-progress', { i, n: 5, name: st.strategies[i].name }); await sleep(500); } st.settings.dpi.strategy = st.strategies[2].id; return { ok: true, found: st.strategies[2], tried: 3 }; },
    autopickStop: async () => {}, updateIpset: async () => ({ ok: true, count: 33048, lists: st.lists }),
    updateGeo: async () => { st.geo = { updated: Date.now() }; return { ok: true, geo: st.geo }; },
    pickExe: async () => 'C:\\Games\\game.exe', relaunchAdmin: async () => true, autostart: async (v) => !!v,
    info: async () => ({ version: '2.1.0' }),
    runUpdates: async () => { await sleep(600); emit('update-ask-vpn', { items: ['mihomo', 'zapret'] }); return { ok: true, results: { mihomo: { name: 'mihomo', status: 'current' } }, components: st.components }; },
    answerUpdateVpn: async () => {},
    tgSet: async (on) => { st.tg = { ...st.tg, enabled: on, status: on ? 'on' : 'off' }; return { ok: true, tg: st.tg }; },
    tgOpen: async () => {}, tgCopy: async () => true,
    trayMode: async () => {}, trayOpen: async () => {}, quit: async () => {}, openGithub: async () => {},
    shareGet: async () => ({ lan: false, port: 7891, password: 'demo-pass-123', wifi: false, wifiPassword: 'demo-wifi-123', active: false, vpnOn: false, ips: ['192.168.1.20'], name: 'FoxyNet · Desktop' }),
    shareSet: async (p) => ({ ok: true, share: { lan: !!p.lan, port: 7891, password: 'demo-pass-123', wifi: false, wifiPassword: 'demo-wifi-123', active: false, vpnOn: false, ips: ['192.168.1.20'], name: 'FoxyNet · Desktop' } }),
    lanDevices: async () => [{ id: 'n1', name: 'Максим · LAPTOP-7Q', ip: '192.168.1.34', port: 7891 }],
    lanRefresh: async () => {}, lanConnect: async () => ({ ok: false, error: 'Неверный пароль' }),
    hotspotStatus: async () => ({ ok: true, available: true, on: false, clients: 0, max: 8, ssid: 'FoxyNet', adapter: 'Wi-Fi' }),
    hotspotSet: async (on) => ({ ok: true, hotspot: { ok: true, available: true, on, clients: on ? 2 : 0, max: 8, ssid: 'FoxyNet', adapter: 'Wi-Fi' } }),
    win: { min() {}, max() {}, close() {} },
    on: (e, f) => { (h[e] = h[e] || []).push(f); },
  };
}
