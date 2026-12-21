'use strict';

// Профили VPN → прокси mihomo.
// Поддержка: vpn:// (Amnezia, AmneziaWG 1.x/2.0/3.x), .conf WireGuard/AmneziaWG,
// vless://, vmess://, trojan://, ss://, hy2:// / hysteria2://, tuic://, wireguard:// / wg://

const amnezia = require('./amnezia');
const formats = require('./formats');

const PROTO_LABEL = {
  wireguard: 'WireGuard', vless: 'VLESS', vmess: 'VMess', trojan: 'Trojan',
  ss: 'Shadowsocks', ssr: 'ShadowsocksR', hysteria2: 'Hysteria 2', hysteria: 'Hysteria', tuic: 'TUIC',
  socks5: 'SOCKS5', http: 'HTTP', anytls: 'AnyTLS', snell: 'Snell', mieru: 'Mieru', ssh: 'SSH',
};

const b64decode = (s) => Buffer.from(String(s).trim().replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
const int = (v, d) => { const n = parseInt(String(v ?? ''), 10); return Number.isFinite(n) ? n : d; };
const truthy = (v) => /^(1|true|on|yes)$/i.test(String(v ?? '').trim());
const list = (v) => String(v || '').split(',').map(s => s.trim()).filter(Boolean);
const decodeName = (h, fallback) => { try { return decodeURIComponent(h || '').trim() || fallback; } catch { return h || fallback; } };

function splitHostPort(s) {
  s = String(s).trim();
  let m = s.match(/^\[([^\]]+)\]:(\d+)$/);
  if (m) return { host: m[1], port: +m[2] };
  m = s.match(/^([^:]+):(\d+)$/);
  if (m) return { host: m[1], port: +m[2] };
  throw new Error('Неверный адрес сервера: ' + s);
}

// ---------- WireGuard / AmneziaWG .conf ----------
function parseIni(text) {
  const out = { Interface: {}, Peer: [] };
  let cur = null;
  for (const raw of String(text).replace(/\r/g, '').split('\n')) {
    const line = raw.replace(/^\s+|\s+$/g, '');
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    const sec = line.match(/^\[(\w+)\]$/);
    if (sec) {
      if (/^interface$/i.test(sec[1])) cur = out.Interface;
      else if (/^peer$/i.test(sec[1])) { cur = {}; out.Peer.push(cur); }
      else cur = null;
      continue;
    }
    const i = line.indexOf('=');
    if (i < 0 || !cur) continue;
    cur[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return out;
}

const V3_KEYS = ['headerprotectionkey', 'contentpaddingaddition', 'rekeyaftertime', 'rekeytimeout',
  'rejectaftertime', 'keepalivetimeout', 'maxhandshakeattempts', 'randomtrailers', 'disablecookies'];

function confToProxy(name, text, extra = {}) {
  const ini = parseIni(text);
  const ifc = ini.Interface, peer = ini.Peer[0];
  if (!ifc.privatekey || !peer || !peer.publickey || !peer.endpoint) throw new Error('В конфигурации нет ключей или адреса сервера');
  const { host, port } = splitHostPort(peer.endpoint);
  const addrs = list(ifc.address).map(a => a.split('/')[0]);
  const p = {
    name, type: 'wireguard', server: host, port,
    'private-key': ifc.privatekey, 'public-key': peer.publickey,
    udp: true,
    'allowed-ips': list(peer.allowedips).length ? list(peer.allowedips) : ['0.0.0.0/0', '::/0'],
  };
  const v4 = addrs.find(a => !a.includes(':')); const v6 = addrs.find(a => a.includes(':'));
  if (v4) p.ip = v4;
  if (v6) p.ipv6 = v6;
  if (peer.presharedkey) p['pre-shared-key'] = peer.presharedkey;
  const mtu = int(ifc.mtu, int(extra.mtu, 0)); if (mtu) p.mtu = mtu;
  const ka = int(peer.persistentkeepalive, 0); if (ka) p['persistent-keepalive'] = ka; // "25-35" → 25
  const dns = list(ifc.dns).filter(d => /^[\d.:a-f]+$/i.test(d)); if (dns.length) p.dns = dns;

  const has = (k) => ifc[k] !== undefined && ifc[k] !== '';
  const awgKeys = ['jc', 'jmin', 'jmax', 's1', 's2', 's3', 's4', 'h1', 'h2', 'h3', 'h4', 'i1', 'i2', 'i3', 'i4', 'i5', ...V3_KEYS];
  if (awgKeys.some(has)) {
    const v3 = V3_KEYS.some(has);
    const o = {};
    if (v3) o.version = 3;
    for (const k of ['jc', 'jmin', 'jmax', 's1', 's2', 's3', 's4']) if (has(k)) o[k] = int(ifc[k], 0);
    for (const k of ['h1', 'h2', 'h3', 'h4', 'i1', 'i2', 'i3', 'i4', 'i5']) if (has(k)) o[k] = ifc[k];
    if (!v3) {
      for (const k of ['j1', 'j2', 'j3']) if (has(k)) o[k] = ifc[k];
      if (has('itime')) o.itime = int(ifc.itime, 0);
    } else {
      const map = {
        headerprotectionkey: 'header-protection-key', contentpaddingaddition: 'content-padding-addition',
        rekeyaftertime: 'rekey-after-time', rekeytimeout: 'rekey-timeout', rejectaftertime: 'reject-after-time',
        keepalivetimeout: 'keepalive-timeout', maxhandshakeattempts: 'max-handshake-attempts',
      };
      for (const [k, m] of Object.entries(map)) if (has(k)) o[m] = ifc[k];
      if (has('randomtrailers')) o['random-trailers'] = truthy(ifc.randomtrailers);
      if (has('disablecookies')) o['disable-cookies'] = truthy(ifc.disablecookies);
    }
    p['amnezia-wg-option'] = o;
  }
  return p;
}

function awgLabel(p, fallbackVersion) {
  const o = p['amnezia-wg-option'];
  if (!o) return 'WireGuard';
  if (fallbackVersion) return 'AmneziaWG ' + fallbackVersion;
  return o.version === 3 ? 'AmneziaWG 3' : 'AmneziaWG';
}

// ---------- ссылки ----------
function transportOpts(p, net, q) {
  net = (net || 'tcp').toLowerCase();
  if (net === 'tcp' || net === 'raw') {
    if ((q.headerType || q.type) === 'http') { p.network = 'http'; p['http-opts'] = { path: [q.path || '/'], headers: q.host ? { Host: [q.host] } : undefined }; }
    return;
  }
  p.network = net;
  if (net === 'ws') p['ws-opts'] = { path: q.path || '/', ...(q.host ? { headers: { Host: q.host } } : {}) };
  else if (net === 'grpc') p['grpc-opts'] = { 'grpc-service-name': q.serviceName || q.path || '' };
  else if (net === 'h2' || net === 'http') { p.network = 'h2'; p['h2-opts'] = { path: q.path || '/', ...(q.host ? { host: [q.host] } : {}) }; }
  else if (net === 'httpupgrade') { p.network = 'ws'; p['ws-opts'] = { path: q.path || '/', 'v2ray-http-upgrade': true, ...(q.host ? { headers: { Host: q.host } } : {}) }; }
  else if (net === 'xhttp' || net === 'splithttp') { p.network = 'xhttp'; p['xhttp-opts'] = { path: q.path || '/', ...(q.host ? { host: q.host } : {}), ...(q.mode ? { mode: q.mode } : {}) }; }
}

function parseUrlLike(link) {
  // URL() не любит некоторые схемы — подменяем на http
  const m = link.match(/^([a-z0-9]+):\/\/(.*)$/i);
  const u = new URL('http://' + m[2]);
  const q = Object.fromEntries(u.searchParams.entries());
  return { u, q, name: decodeName(u.hash.slice(1), '') };
}

function parseVless(link) {
  const { u, q, name } = parseUrlLike(link);
  const p = { name: name || u.hostname, type: 'vless', server: u.hostname.replace(/^\[|\]$/g, ''), port: +u.port || 443, uuid: decodeURIComponent(u.username), udp: true };
  if (q.flow) p.flow = q.flow;
  const sec = (q.security || '').toLowerCase();
  if (sec === 'tls' || sec === 'reality') {
    p.tls = true;
    if (q.sni) p.servername = q.sni;
    if (q.fp) p['client-fingerprint'] = q.fp;
    if (q.alpn) p.alpn = list(decodeURIComponent(q.alpn));
    if (truthy(q.allowInsecure) || truthy(q.insecure)) p['skip-cert-verify'] = true;
    if (sec === 'reality') { p['reality-opts'] = { 'public-key': q.pbk, ...(q.sid ? { 'short-id': q.sid } : {}) }; if (!p['client-fingerprint']) p['client-fingerprint'] = 'chrome'; }
  }
  if (q.encryption && q.encryption !== 'none') p.encryption = q.encryption;
  transportOpts(p, q.type, q);
  return p;
}

function parseTrojan(link) {
  const { u, q, name } = parseUrlLike(link);
  const p = { name: name || u.hostname, type: 'trojan', server: u.hostname.replace(/^\[|\]$/g, ''), port: +u.port || 443, password: decodeURIComponent(u.username), udp: true };
  if (q.sni || q.peer) p.sni = q.sni || q.peer;
  if (q.fp) p['client-fingerprint'] = q.fp;
  if (q.alpn) p.alpn = list(decodeURIComponent(q.alpn));
  if (truthy(q.allowInsecure) || truthy(q.insecure)) p['skip-cert-verify'] = true;
  if ((q.security || '') === 'reality') p['reality-opts'] = { 'public-key': q.pbk, ...(q.sid ? { 'short-id': q.sid } : {}) };
  transportOpts(p, q.type, q);
  return p;
}

function parseVmess(link) {
  const body = link.slice(8).split('#')[0];
  let j;
  try { j = JSON.parse(b64decode(body)); } catch { throw new Error('Неверная ссылка vmess://'); }
  const p = { name: j.ps || j.add, type: 'vmess', server: j.add, port: int(j.port, 443), uuid: j.id, alterId: int(j.aid, 0), cipher: j.scy || 'auto', udp: true };
  if (j.tls === 'tls') { p.tls = true; if (j.sni || j.host) p.servername = j.sni || j.host; if (j.fp) p['client-fingerprint'] = j.fp; if (j.alpn) p.alpn = list(j.alpn); }
  transportOpts(p, j.net, { path: j.path, host: j.host, serviceName: j.path, headerType: j.type });
  return p;
}

function parseSS(link) {
  let rest = link.slice(5);
  const hashI = rest.indexOf('#');
  const name = hashI >= 0 ? decodeName(rest.slice(hashI + 1), '') : '';
  if (hashI >= 0) rest = rest.slice(0, hashI);
  let query = '';
  const qi = rest.indexOf('?'); if (qi >= 0) { query = rest.slice(qi + 1); rest = rest.slice(0, qi); }
  let userinfo, hostport;
  if (rest.includes('@')) {
    [userinfo, hostport] = [rest.slice(0, rest.lastIndexOf('@')), rest.slice(rest.lastIndexOf('@') + 1)];
    userinfo = decodeURIComponent(userinfo);
    if (!userinfo.includes(':')) userinfo = b64decode(userinfo);
  } else {
    const dec = b64decode(rest);
    [userinfo, hostport] = [dec.slice(0, dec.lastIndexOf('@')), dec.slice(dec.lastIndexOf('@') + 1)];
  }
  const ci = userinfo.indexOf(':');
  const { host, port } = splitHostPort(hostport.replace(/\/$/, ''));
  const p = { name: name || host, type: 'ss', server: host, port, cipher: userinfo.slice(0, ci), password: userinfo.slice(ci + 1), udp: true };
  const plugin = new URLSearchParams(query).get('plugin');
  if (plugin) {
    const parts = plugin.split(';');
    const opts = Object.fromEntries(parts.slice(1).map(s => { const i = s.indexOf('='); return i < 0 ? [s, true] : [s.slice(0, i), s.slice(i + 1)]; }));
    if (/obfs/.test(parts[0])) { p.plugin = 'obfs'; p['plugin-opts'] = { mode: opts.obfs || 'http', ...(opts['obfs-host'] ? { host: opts['obfs-host'] } : {}) }; }
    else if (/v2ray/.test(parts[0])) { p.plugin = 'v2ray-plugin'; p['plugin-opts'] = { mode: opts.mode || 'websocket', ...(opts.host ? { host: opts.host } : {}), ...(opts.path ? { path: opts.path } : {}), ...(opts.tls ? { tls: true } : {}) }; }
    else throw new Error('Плагин Shadowsocks не поддерживается: ' + parts[0]);
  }
  return p;
}

function parseHy2(link) {
  const { u, q, name } = parseUrlLike(link);
  const p = { name: name || u.hostname, type: 'hysteria2', server: u.hostname.replace(/^\[|\]$/g, ''), port: +u.port || 443, password: decodeURIComponent(u.username + (u.password ? ':' + u.password : '')), udp: true };
  if (q.sni) p.sni = q.sni;
  if (truthy(q.insecure)) p['skip-cert-verify'] = true;
  if (q.obfs && q.obfs !== 'none') { p.obfs = q.obfs; if (q['obfs-password']) p['obfs-password'] = q['obfs-password']; }
  if (q.mport) p.ports = q.mport;
  if (q.alpn) p.alpn = list(decodeURIComponent(q.alpn));
  return p;
}

function parseTuic(link) {
  const { u, q, name } = parseUrlLike(link);
  const p = { name: name || u.hostname, type: 'tuic', server: u.hostname.replace(/^\[|\]$/g, ''), port: +u.port || 443, uuid: decodeURIComponent(u.username), password: decodeURIComponent(u.password), udp: true };
  if (q.sni) p.sni = q.sni;
  if (q.alpn) p.alpn = list(decodeURIComponent(q.alpn));
  if (q.congestion_control) p['congestion-controller'] = q.congestion_control;
  if (q.udp_relay_mode) p['udp-relay-mode'] = q.udp_relay_mode;
  if (truthy(q.allow_insecure) || truthy(q.insecure)) p['skip-cert-verify'] = true;
  return p;
}

function parseWgLink(link) {
  const { u, q, name } = parseUrlLike(link);
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const conf = `[Interface]\nPrivateKey = ${decodeURIComponent(u.username)}\nAddress = ${q.address || q.ip || '10.0.0.2/32'}\n${q.mtu ? 'MTU = ' + q.mtu + '\n' : ''}` +
    `[Peer]\nPublicKey = ${q.publickey || q.publicKey || q.peer}\n${q.presharedkey ? 'PresharedKey = ' + q.presharedkey + '\n' : ''}Endpoint = ${host.includes(':') ? '[' + host + ']' : host}:${u.port || 51820}\nAllowedIPs = 0.0.0.0/0, ::/0\n`;
  return confToProxy(name || host, conf);
}

function parseAmneziaKey(key) {
  const cfg = amnezia.decodeKey(key);
  const hasAwg = (cfg.containers || []).some(x => x.awg && x.awg.last_config);
  if (!hasAwg) {
    const x = formats.fromAmneziaXray(cfg);
    if (x) return { proxy: x, label: 'XRay (' + (PROTO_LABEL[x.type] || x.type) + ')' };
    throw new Error('В ключе Amnezia нет AmneziaWG или XRay');
  }
  const conf = amnezia.toAwgConf(cfg);
  const c = (cfg.containers || []).find(x => x.container === cfg.defaultContainer) || cfg.containers[0];
  let mtu;
  try { mtu = JSON.parse(c.awg.last_config).mtu; } catch {}
  const p = confToProxy(cfg.description || 'FoxyNet', conf, { mtu });
  return { proxy: p, label: awgLabel(p, c.awg.protocol_version) };
}

// Главная функция: текст ссылки/ключа/конфига → { proxy, label, name }
function parse(input) {
  const s = String(input || '').trim();
  const scheme = (s.match(/^([a-z0-9]+):\/\//i) || [])[1]?.toLowerCase();
  let proxy, label;
  if (/^\s*\[interface\]/im.test(s)) { proxy = confToProxy('WireGuard', s); label = awgLabel(proxy); }
  else if (scheme === 'vpn') ({ proxy, label } = parseAmneziaKey(s));
  else if (scheme === 'vless') proxy = parseVless(s);
  else if (scheme === 'vmess') proxy = parseVmess(s);
  else if (scheme === 'trojan') proxy = parseTrojan(s);
  else if (scheme === 'ss') proxy = parseSS(s);
  else if (scheme === 'hy2' || scheme === 'hysteria2') proxy = parseHy2(s);
  else if (scheme === 'tuic') proxy = parseTuic(s);
  else if (scheme === 'wireguard' || scheme === 'wg') { proxy = parseWgLink(s); label = awgLabel(proxy); }
  else if (scheme === 'ssr') proxy = formats.parseSSR(s);
  else if (scheme === 'socks' || scheme === 'socks5') proxy = formats.parseSocks(s);
  else if (scheme === 'hysteria') proxy = formats.parseHysteria(s);
  else if (scheme === 'anytls') proxy = formats.parseAnyTLS(s);
  else if (/^mihomo:/i.test(s)) {
    proxy = JSON.parse(s.slice(7));
    if (!formats.SUPPORTED_TYPES.has(proxy.type)) throw new Error('Тип не поддерживается: ' + proxy.type);
    if (proxy['amnezia-wg-option'] || proxy.type === 'wireguard') label = awgLabel(proxy);
  }
  else if (subscriptionUrl(s)) throw new Error('Это ссылка на подписку — добавьте её во вкладке «Подписка»');
  else throw new Error('Формат не поддерживается');
  if (!proxy.server || !proxy.port) throw new Error('В ссылке нет адреса сервера');
  return { proxy, label: label || PROTO_LABEL[proxy.type] || proxy.type, name: proxy.name };
}

const SCHEMES = ['vpn', 'vless', 'vmess', 'trojan', 'ss', 'ssr', 'hy2', 'hysteria2', 'hysteria', 'tuic', 'wireguard', 'wg', 'socks', 'socks5', 'anytls'];

// Ссылка на подписку: https://…, happ://add/https://…, hiddify://import/…
function subscriptionUrl(s) {
  s = String(s || '').trim();
  let m = s.match(/^(?:happ|hiddify|v2rayng|v2raytun|streisand|clash|clash-verge|sing-box)[:/]+(?:add|import|install-config|import-remote-profile)\/?\??(?:url=)?(.+)$/i);
  if (m) { try { s = decodeURIComponent(m[1]); } catch { s = m[1]; } s = s.split('#')[0]; }
  return /^https?:\/\/\S+$/i.test(s) ? s : null;
}

// Подписка: список ссылок (обычный или base64). Возвращает разобранные ссылки и число ошибок.
function parseSubscription(text) {
  let t = String(text || '').trim();
  // Clash YAML / sing-box JSON / Xray JSON
  const prox = formats.subscriptionProxies(t);
  if (prox) {
    const items = []; let bad = 0;
    for (const p of prox) {
      try { const link = 'mihomo:' + JSON.stringify(p); const r = parse(link); items.push({ link, name: r.name, label: r.label }); } catch { bad++; }
    }
    return { items, bad };
  }
  const looksLinks = (x) => SCHEMES.some(sc => new RegExp('(^|\\s)' + sc + '://', 'i').test(x));
  if (!looksLinks(t)) {
    const dec = b64decode(t.replace(/\s+/g, ''));
    if (looksLinks(dec)) t = dec;
    else throw new Error('Не удалось прочитать подписку: неизвестный формат');
  }
  const items = []; let bad = 0;
  for (const line of t.split(/\r?\n/).map(x => x.trim()).filter(Boolean)) {
    try { const r = parse(line); items.push({ link: line, name: r.name, label: r.label }); } catch { bad++; }
  }
  return { items, bad };
}

// Флаг-эмодзи в названии → код страны
function countryOf(name) {
  const m = String(name || '').match(/([\u{1F1E6}-\u{1F1FF}])([\u{1F1E6}-\u{1F1FF}])/u);
  if (!m) return null;
  return String.fromCharCode(m[1].codePointAt(0) - 0x1F1E6 + 65, m[2].codePointAt(0) - 0x1F1E6 + 65);
}

module.exports = { parse, parseSubscription, subscriptionUrl, confToProxy, parseIni, countryOf, PROTO_LABEL };
