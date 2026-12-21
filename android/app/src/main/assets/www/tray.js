'use strict';
// Окно в трее: режимы, Telegram-прокси, открыть, выход
const API = window.foxynet;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
let pending = null;
document.addEventListener('dragstart', e => e.preventDefault());
translateDom();

function renderEngine(e) {
  const m = pending || (e.status === 'on' || e.status === 'connecting' ? e.mode : 'off');
  $$('.mode').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  const st = $('#st');
  st.className = 's ' + (e.status === 'on' ? 'on' : e.status === 'connecting' || pending ? 'wait' : e.status === 'error' ? 'err' : '');
  st.textContent = t(e.status === 'connecting' || (pending && pending !== 'off') ? 'Подключение…'
    : e.status === 'on' ? (e.mode === 'vpn' ? 'VPN включён' : 'Обход DPI включён')
    : e.status === 'error' ? 'Ошибка' : 'Выключено');
}
function renderTg(t) { if ($('#tgSw')) $('#tgSw').classList.toggle('on', !!t.enabled && t.status !== 'error'); }

async function refresh() {
  const s = await API.state();
  pending = null;
  renderEngine(s.engine); renderTg(s.tg);
}

$$('.mode').forEach(b => b.onclick = () => { pending = b.dataset.m; $$('.mode').forEach(x => x.classList.toggle('on', x === b)); API.trayMode(b.dataset.m); });
if ($('#tgRow')) $('#tgRow').onclick = async () => { const on = !$('#tgSw').classList.contains('on'); $('#tgSw').classList.toggle('on', on); const r = await API.tgSet(on); if (!r.ok) $('#tgSw').classList.toggle('on', !on); };
$('#open').onclick = () => API.trayOpen();
$('#quit').onclick = () => API.quit();

API.on('engine-state', (e) => { if (e.status !== 'connecting') pending = null; renderEngine(e); });
API.on('tg-state', renderTg);
API.on('tray-shown', refresh);
refresh();
