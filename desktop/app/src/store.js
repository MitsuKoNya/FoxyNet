'use strict';

// Настройки (обычный JSON) и свои профили (зашифрованы — внутри ключи серверов).

const fs = require('fs');
const path = require('path');

const DEFAULT_SETTINGS = {
  settingsVer: 0,
  lastMode: 'off',
  activeProfile: null, // id своего профиля
  routes: { mode: 'noru', sites: [], apps: [] }, // apps: [{ path, on }]
  dpi: { strategy: 'general.bat', game: 'off', ipset: 'none', youtubeWs: true },
  app: { lang: 'auto', restoreMode: false, strict: false, autoUpdate: false, updatesViaVpn: 'ask', autoPing: 0 }, // autoPing: минуты, 0 — выкл // ask | always | never
  tg: { enabled: false, port: 1443, secret: '' },
  lastIpsetUpdate: 0,
  lastUpdateCheck: 0,
  deviceId: '',
  welcomed: false, // экран приветствия показан
  share: { lan: false, port: 7891, password: '', wifi: false, wifiPassword: '' },
};

const DEFAULT_PROFILES = { groups: [{ id: 'mine', name: 'Мои профили', type: 'manual', items: [] }] };

function merge(def, val) {
  if (Array.isArray(def)) return Array.isArray(val) ? val : def;
  if (def && typeof def === 'object') {
    const o = {};
    for (const k of Object.keys(def)) o[k] = merge(def[k], val ? val[k] : undefined);
    return o;
  }
  return val === undefined ? def : val;
}

class JsonFile {
  constructor(file, defaults, { encrypt, decrypt } = {}) {
    this.file = file; this.defaults = defaults; this.encrypt = encrypt; this.decrypt = decrypt;
    this.data = this._load();
  }
  _load() {
    try {
      const buf = fs.readFileSync(this.file);
      const text = this.decrypt ? this.decrypt(buf) : buf.toString('utf8');
      return merge(this.defaults, JSON.parse(text));
    } catch { return merge(this.defaults, undefined); }
  }
  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const text = JSON.stringify(this.data, null, 2);
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, this.encrypt ? this.encrypt(text) : text);
    fs.renameSync(tmp, this.file);
  }
}

module.exports = { JsonFile, DEFAULT_SETTINGS, DEFAULT_PROFILES, merge };
