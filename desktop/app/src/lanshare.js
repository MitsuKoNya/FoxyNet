'use strict';

// «Поделиться VPN в локальной сети».
// Хост: mihomo открывает вход 0.0.0.0:<порт> (SOCKS5/HTTP) с паролем, весь трафик — через VPN хоста;
//        FoxyNet раз в 3 секунды сообщает о себе в сеть (UDP-широковещание).
// Клиент: слушает эти сообщения и показывает «устройства рядом». Подключение — по паролю,
//         сама подписка/ключ хоста никуда не передаются.

const dgram = require('dgram');
const net = require('net');
const os = require('os');
const crypto = require('crypto');
const { EventEmitter } = require('events');

const BEACON_PORT = 47391;
const MAGIC = 'FOXYNET-SHARE/1';
const USER = 'foxynet';

function broadcastAddrs() {
  const out = new Set(['255.255.255.255']);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('198.18.') || a.address.startsWith('169.254.')) continue;
      const ip = a.address.split('.').map(Number), mask = a.netmask.split('.').map(Number);
      out.add(ip.map((b, i) => (b & mask[i]) | (~mask[i] & 255)).join('.'));
    }
  }
  return [...out];
}

function localIps() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) {
    if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('198.18.') && !a.address.startsWith('169.254.')) out.push(a.address);
  }
  return out;
}

const randomPassword = (n = 10) => {
  const abc = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.randomBytes(n), b => abc[b % abc.length]).join('');
};

class LanShare extends EventEmitter {
  constructor({ deviceId, deviceName }) {
    super();
    this.id = deviceId; this.name = deviceName;
    this.sock = null; this.beaconTimer = null; this.sharing = null;
    this.devices = new Map(); // id → { id, name, ip, port, seen }
    this.pruneTimer = null;
  }

  // Слушаем сеть (и для поиска, и чтобы отвечать на запросы)
  start() {
    if (this.sock) return;
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    s.on('error', (e) => this.emit('log', { level: 'warn', msg: 'Поиск устройств в сети: ' + e.message }));
    s.on('message', (buf, rinfo) => this._onMessage(buf, rinfo));
    s.bind(BEACON_PORT, () => { try { s.setBroadcast(true); } catch {} this._query(); });
    this.sock = s;
    this.pruneTimer = setInterval(() => this._prune(), 4000);
  }

  stop() {
    this.stopSharing();
    clearInterval(this.pruneTimer);
    if (this.sock) { try { this.sock.close(); } catch {} this.sock = null; }
  }

  _send(obj, addr = null) {
    if (!this.sock) return;
    const b = Buffer.from(MAGIC + '\n' + JSON.stringify(obj));
    for (const a of addr ? [addr] : broadcastAddrs()) this.sock.send(b, BEACON_PORT, a, () => {});
  }

  _query() { this._send({ t: 'query', id: this.id }); }
  refresh() { this.devices.clear(); this.emit('devices', []); this._query(); }

  _announce(to) {
    if (!this.sharing) return;
    this._send({ t: 'here', id: this.id, name: this.name, port: this.sharing.port }, to);
  }

  _onMessage(buf, rinfo) {
    const s = buf.toString('utf8');
    if (!s.startsWith(MAGIC + '\n')) return;
    let m; try { m = JSON.parse(s.slice(MAGIC.length + 1)); } catch { return; }
    if (!m || m.id === this.id) return;
    if (m.t === 'query') { this._announce(rinfo.address); return; }
    if (m.t === 'here' && Number.isInteger(m.port) && m.port > 0 && m.port < 65536) {
      const d = { id: String(m.id).slice(0, 64), name: String(m.name || 'FoxyNet').slice(0, 60), ip: rinfo.address, port: m.port, seen: Date.now() };
      const prev = this.devices.get(d.id);
      this.devices.set(d.id, d);
      if (!prev || prev.ip !== d.ip || prev.port !== d.port || prev.name !== d.name) this.emit('devices', this.list());
    }
    if (m.t === 'bye') { if (this.devices.delete(m.id)) this.emit('devices', this.list()); }
  }

  _prune() {
    const now = Date.now(); let ch = false;
    for (const [k, d] of this.devices) if (now - d.seen > 12000) { this.devices.delete(k); ch = true; }
    if (ch) this.emit('devices', this.list());
    if (!this.sharing) this._query();
  }

  list() { return [...this.devices.values()].map(({ seen, ...d }) => d); }

  // Хост: начать сообщать о себе (сам вход открывает mihomo)
  startSharing({ port }) {
    this.start();
    this.sharing = { port };
    clearInterval(this.beaconTimer);
    this._announce();
    this.beaconTimer = setInterval(() => this._announce(), 3000);
  }

  stopSharing() {
    if (!this.sharing) return;
    this._send({ t: 'bye', id: this.id });
    clearInterval(this.beaconTimer); this.beaconTimer = null; this.sharing = null;
  }
}

// Проверка пароля: SOCKS5-рукопожатие с логином/паролем (RFC 1929)
function testAuth(host, port, password, user = USER, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const s = net.connect({ host, port, timeout: timeoutMs });
    let stage = 0; let buf = Buffer.alloc(0);
    const done = (v) => { s.destroy(); resolve(v); };
    s.once('timeout', () => done({ ok: false, error: 'Устройство не отвечает' }));
    s.once('error', (e) => done({ ok: false, error: 'Нет связи с устройством: ' + e.code }));
    s.once('connect', () => s.write(Buffer.from([5, 1, 2])));
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (stage === 0 && buf.length >= 2) {
        if (buf[0] !== 5 || buf[1] !== 2) return done({ ok: false, error: 'Устройство не принимает вход по паролю' });
        buf = buf.subarray(2); stage = 1;
        const u = Buffer.from(user), p = Buffer.from(String(password));
        s.write(Buffer.concat([Buffer.from([1, u.length]), u, Buffer.from([p.length]), p]));
      }
      if (stage === 1 && buf.length >= 2) done(buf[1] === 0 ? { ok: true } : { ok: false, error: 'Неверный пароль' });
    });
  });
}

module.exports = { LanShare, testAuth, randomPassword, localIps, BEACON_PORT, USER };
