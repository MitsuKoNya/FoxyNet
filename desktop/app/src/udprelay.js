'use strict';

// macOS, обход DPI для UDP (голос Discord): маленький SOCKS5-сервер, умеющий только UDP ASSOCIATE.
// mihomo отдаёт сюда голосовой трафик Discord, а мы отправляем его напрямую, мимо туннеля
// (сокет привязан к адресу основного интерфейса). Перед первым пакетом к каждому серверу шлём
// несколько пустых «обманок» — как winws на Windows (--dpi-desync=fake --dpi-desync-repeats=6):
// DPI видит непонятный поток и пропускает его, а сервер обманки просто отбрасывает.

const net = require('net');
const dgram = require('dgram');
const dns = require('dns');
const { EventEmitter } = require('events');

// Заголовок UDP-пакета SOCKS5: RSV(2) FRAG(1) ATYP(1) ADDR PORT(2) DATA
function parseUdp(b) {
  if (b.length < 10 || b[2] !== 0) return null; // фрагменты не поддерживаем
  let i = 4, host;
  if (b[3] === 1) { host = [...b.subarray(4, 8)].join('.'); i = 8; }
  else if (b[3] === 3) { const n = b[4]; host = b.toString('utf8', 5, 5 + n); i = 5 + n; }
  else if (b[3] === 4) { host = [...Array(8)].map((_, k) => b.readUInt16BE(4 + k * 2).toString(16)).join(':'); i = 20; }
  else return null;
  if (b.length < i + 2) return null;
  return { host, port: b.readUInt16BE(i), data: b.subarray(i + 2) };
}
function packUdp(ip, port, data) {
  const h = Buffer.alloc(10); h[3] = 1;
  ip.split('.').forEach((x, k) => { h[4 + k] = +x; });
  h.writeUInt16BE(port, 8);
  return Buffer.concat([h, data]);
}

class UdpRelay extends EventEmitter {
  constructor({ bindAddr, fakes = 6, fakeSize = 64 }) {
    super();
    this.bindAddr = bindAddr; this.fakes = fakes; this.fakeSize = fakeSize;
    this.server = null; this.assocs = new Set();
  }

  start() {
    return new Promise((resolve, reject) => {
      const srv = net.createServer((c) => this._control(c));
      srv.once('error', reject);
      srv.listen(0, '127.0.0.1', () => { this.server = srv; resolve(srv.address().port); });
    });
  }

  // Сеть сменилась: новые соединения пойдут с нового адреса, старые закрываем (mihomo откроет заново)
  setBindAddr(addr) { this.bindAddr = addr; for (const a of [...this.assocs]) a.close(); }

  stop() {
    for (const a of [...this.assocs]) a.close();
    if (this.server) { try { this.server.close(); } catch {} this.server = null; }
  }

  _control(c) {
    let buf = Buffer.alloc(0), stage = 0, assoc = null;
    c.setNoDelay(true);
    c.on('error', () => {});
    c.on('close', () => assoc && assoc.close());
    c.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (stage === 0) {                                   // приветствие: без пароля
        if (buf.length < 2 || buf.length < 2 + buf[1]) return;
        if (buf[0] !== 5) return c.destroy();
        buf = buf.subarray(2 + buf[1]); c.write(Buffer.from([5, 0])); stage = 1;
      }
      if (stage === 1) {                                   // запрос: только UDP ASSOCIATE
        if (buf.length < 4) return;
        const need = buf[3] === 1 ? 10 : buf[3] === 4 ? 22 : buf[3] === 3 ? 7 + (buf[4] || 0) : 0;
        if (!need) return c.destroy();
        if (buf.length < need) return;
        if (buf[1] !== 3) { c.end(Buffer.from([5, 7, 0, 1, 0, 0, 0, 0, 0, 0])); return; }
        stage = 2;
        this._associate().then((a) => {
          if (c.destroyed) return a.close();
          assoc = a;
          const r = Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 0]); r.writeUInt16BE(a.port, 8);
          c.write(r);
        }, () => c.end(Buffer.from([5, 1, 0, 1, 0, 0, 0, 0, 0, 0])));
      }
    });
  }

  async _associate() {
    const local = dgram.createSocket('udp4'), remote = dgram.createSocket('udp4');
    await new Promise((res, rej) => { local.once('error', rej); local.bind(0, '127.0.0.1', res); });
    await new Promise((res, rej) => { remote.once('error', rej); remote.bind(0, this.bindAddr, res); });
    local.on('error', () => {}); remote.on('error', () => {});
    let client = null; const seen = new Set();
    const a = {
      port: local.address().port,
      close: () => { this.assocs.delete(a); try { local.close(); } catch {} try { remote.close(); } catch {} },
    };
    this.assocs.add(a);
    const fake = Buffer.alloc(this.fakeSize);
    local.on('message', (msg, rinfo) => {
      if (rinfo.address !== '127.0.0.1') return;
      client = rinfo;
      const p = parseUdp(msg);
      if (!p) return;
      const send = (ip) => {
        if (!net.isIPv4(ip)) return;
        const key = ip + ':' + p.port;
        if (!seen.has(key)) {
          seen.add(key);
          for (let i = 0; i < this.fakes; i++) remote.send(fake, p.port, ip);
        }
        remote.send(p.data, p.port, ip);
      };
      if (net.isIP(p.host)) send(p.host);
      else dns.lookup(p.host, { family: 4 }, (e, ip) => { if (!e) send(ip); });
    });
    remote.on('message', (msg, rinfo) => {
      if (client) local.send(packUdp(rinfo.address, rinfo.port, msg), client.port, client.address);
    });
    return a;
  }
}

module.exports = { UdpRelay, parseUdp, packUdp };
