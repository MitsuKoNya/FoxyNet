'use strict';

// Автообновление компонентов: mihomo, zapret, tg-ws-proxy, списки сайтов РФ, список IP zapret.
// Если напрямую не скачивается — по настройке спрашиваем, можно ли качать через VPN.

const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const geodata = require('./geodata');
const { PLATFORM_COMPONENTS } = require('./components');

const DAY = 86400e3;

class AutoUpdate extends EventEmitter {
  constructor({ components, engines, settings, geoDir, directFetch, withVpnFetch, canUseVpn }) {
    super();
    Object.assign(this, { components, engines, settings, geoDir, directFetch, withVpnFetch, canUseVpn });
    this.running = null;
    this.pendingAsk = null;
  }

  _log(level, msg) { this.emit('log', { level, msg }); }

  // Один проход по всем компонентам с заданным способом загрузки. Возвращает результаты.
  async _pass(names, fetchFn) {
    const out = [];
    for (const name of names) {
      try {
        if (name === 'geo') {
          const res = await geodata.ensureGeo(this.geoDir, { fetchImpl: fetchFn, onProgress: (n, g, t) => this.emit('progress', { name, got: g, total: t }) });
          if (res.some(x => x.status === 'stale')) throw new Error('fetch failed');
          out.push({ name, status: res.some(x => x.status === 'updated') ? 'updated' : 'current' });
        } else if (name === 'ipset') {
          const n = await this.engines.updateIpset(fetchFn);
          this.settings.data.lastIpsetUpdate = Date.now(); this.settings.save();
          out.push({ name, status: 'updated', count: n });
        } else {
          const r = await this.components.update(name, fetchFn, (n, g, t) => this.emit('progress', { name: n, got: g, total: t }));
          if (r.status === 'failed') out.push({ ...r, status: 'failed' });
          else out.push(r);
        }
      } catch (e) {
        const msg = e.message || String(e);
        out.push({ name, status: 'failed', error: msg, net: /fetch failed|ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|timeout|aborted|network|socket|Нет связи|ERR_|HTTP (403|429|5\d\d)/i.test(msg + ' ' + (e.cause?.code || '')) });
      }
    }
    return out;
  }

  _names(force) {
    const s = this.settings.data;
    const names = [...PLATFORM_COMPONENTS];
    // списки РФ — только если уже скачивались и устарели (иначе скачаются при первом подключении)
    const gi = geodata.geoInfo(this.geoDir);
    if (gi && (force || Date.now() - gi.updated > DAY)) names.push('geo');
    if (PLATFORM_COMPONENTS.includes('zapret') && s.dpi.ipset === 'list' && (force || Date.now() - (s.lastIpsetUpdate || 0) > DAY)) names.push('ipset');
    return names;
  }

  // Ответ пользователя на вопрос «качать через VPN?»: 'once' | 'always' | 'no'
  answer(choice) {
    if (choice === 'always') { this.settings.data.app.updatesViaVpn = 'always'; this.settings.save(); }
    if (this.pendingAsk) { const f = this.pendingAsk; this.pendingAsk = null; f(choice); }
  }

  async run({ force = false } = {}) {
    if (this.running) return this.running;
    this.running = (async () => {
      const results = {};
      const allNames = this._names(force);
      // списки сайтов/IP всегда качаем через VPN (если есть активный профиль), движки — как раньше
      const listNames = allNames.filter(n => n === 'geo' || n === 'ipset');
      const compNames = allNames.filter(n => n !== 'geo' && n !== 'ipset');
      const first = await this._pass(compNames, this.directFetch);
      for (const r of first) results[r.name] = r;
      if (listNames.length) {
        let listRes = [];
        if (this.canUseVpn()) {
          try {
            this._log('info', 'Скачиваю списки через VPN: ' + listNames.join(', '));
            listRes = await this.withVpnFetch((fetchFn) => this._pass(listNames, fetchFn));
          } catch (e) { this._log('warn', 'Списки через VPN не скачались: ' + e.message); }
        }
        const done = new Set(listRes.filter(r => r.status !== 'failed').map(r => r.name));
        const rest = listNames.filter(n => !done.has(n));
        if (rest.length) listRes = [...listRes.filter(r => r.status !== 'failed'), ...(await this._pass(rest, this.directFetch))];
        for (const r of listRes) results[r.name] = r;
      }
      const netFailed = first.filter(r => r.status === 'failed' && r.net).map(r => r.name);
      for (const r of first.filter(x => x.status === 'failed' && !x.net)) this._log('warn', `Обновление ${r.name}: ${r.error}`);
      for (const r of Object.values(results).filter(x => (x.name === 'geo' || x.name === 'ipset') && x.status === 'failed')) this._log('warn', `Обновление ${r.name}: ${r.error}`);

      if (netFailed.length) {
        let policy = this.settings.data.app.updatesViaVpn || 'ask';
        let go = false;
        if (policy === 'always') go = true;
        else if (policy === 'ask' && this.canUseVpn()) {
          const choice = await new Promise((resolve) => { this.pendingAsk = resolve; this.emit('ask-vpn', { items: netFailed }); });
          go = choice === 'once' || choice === 'always';
        }
        if (go && this.canUseVpn()) {
          this._log('info', 'Скачиваю обновления через VPN: ' + netFailed.join(', '));
          try {
            const second = await this.withVpnFetch((fetchFn) => this._pass(netFailed, fetchFn));
            for (const r of second) results[r.name] = { ...r, viaVpn: true };
          } catch (e) { this._log('warn', 'VPN для обновлений не запустился: ' + e.message); }
        } else {
          this._log('warn', 'Не удалось скачать обновления: ' + netFailed.join(', '));
        }
      }
      this.settings.data.lastUpdateCheck = Date.now(); this.settings.save();
      this.emit('done', results);
      return results;
    })().finally(() => { this.running = null; });
    return this.running;
  }
}

module.exports = { AutoUpdate };
