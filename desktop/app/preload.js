'use strict';

// Мост между интерфейсом и приложением. Наружу — только эти функции.
const { contextBridge, ipcRenderer } = require('electron');

const EVENTS = ['win-state', 'update-progress',
  'engine-state', 'engine-log', 'geo-progress', 'autopick-progress', 'tray-mode', 'tg-state', 'update-ask-vpn', 'components', 'tray-shown', 'profiles-updated', 'share-state', 'lan-devices'];

const inv = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);

contextBridge.exposeInMainWorld('foxynet', {
  lang: ipcRenderer.sendSync('app:lang'), // 'ru' | 'en'
  platform: process.platform, // 'win32' | 'darwin'
  state: inv('state:get'),
  setMode: inv('engine:set-mode'),
  stats: inv('engine:stats'),
  checks: inv('engine:checks'),

  checkLink: inv('profiles:check-link'),
  addLink: inv('profiles:add-link'),
  addSub: inv('profiles:add-sub'),
  updateSub: inv('profiles:update-sub'),
  deleteProfile: inv('profiles:delete'),
  selectProfile: inv('profiles:select'),
  ping: inv('profiles:ping'),

  setSettings: inv('settings:set'),
  autopick: inv('dpi:autopick'),
  autopickStop: inv('dpi:autopick-stop'),
  updateIpset: inv('dpi:update-ipset'),
  updateGeo: inv('geo:update'),

  pickExe: inv('app:pick-exe'),
  relaunchAdmin: inv('app:relaunch-admin'),
  autostart: inv('app:autostart'),
  info: inv('app:info'),
  snapshot: () => ipcRenderer.invoke('app:snapshot'),
  runUpdates: inv('updates:run'),
  checkAppUpdate: inv('app:update-check'),
  installAppUpdate: inv('app:update-install'),
  answerUpdateVpn: inv('updates:answer'),
  tgSet: inv('tg:set'),
  tgOpen: inv('tg:open'),
  openChannel: inv('app:channel'),
  openGithub: inv('app:github'),
  tgCopy: inv('tg:copy'),
  trayMode: inv('tray:mode'),
  trayOpen: inv('tray:open'),
  quit: inv('app:quit'),
  shareGet: inv('share:get'),
  shareSet: inv('share:set'),
  lanDevices: inv('lan:devices'),
  lanRefresh: inv('lan:refresh'),
  lanConnect: inv('lan:connect'),
  hotspotStatus: inv('hotspot:status'),
  hotspotSet: inv('hotspot:set'),

  win: {
    show: () => ipcRenderer.invoke('win:show'),
    min: () => ipcRenderer.send('win:min'),
    max: () => ipcRenderer.send('win:max'),
    close: () => ipcRenderer.send('win:close'),
    opacity: (v) => ipcRenderer.invoke('win:opacity', v),
    reload: () => ipcRenderer.send('win:reload'), // location.reload() блокирует запрет переходов в main.js
  },
  on: (event, cb) => {
    if (!EVENTS.includes(event)) return;
    ipcRenderer.on(event, (_e, data) => cb(data));
  },
});
