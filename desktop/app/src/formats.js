'use strict';

// Дополнительные форматы (как в Happ / Hiddify):
// ssr://, socks:// socks5://, hysteria:// (v1), anytls://, happ://add/…,
// подписки Clash YAML (proxies:), sing-box JSON (outbounds), Xray JSON (массив конфигов),
// внутренний формат mihomo:{json} — прокси mihomo как есть.

// ---------- мини-YAML (подмножество, достаточное для proxies: в Clash) ----------
function parseScalar(v) {
  v = v.trim();
  if (v === '' || v === '~' || v === 'null') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?\d+$/.test(v)) return Number(v);
  if (/^-?\d+\.\d+$/.test(v)) return Number(v);
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) return unquote(v);
  return v;
}
function unquote(v) {
  if (v.startsWith("'")) return v.slice(1, -1).replace(/''/g, "'");
  return JSON.parse(v.replace(/\\'/g, "'"));
}
function stripComment(line) {
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === q && line[i - 1] !== '\\') q = null; continue; }
    if (c === '"' || c === "'") q = c;
    else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}
// flow: {a: 1, b: [x, y], c: {d: e}}
function parseFlow(s) {
  let i = 0;
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  function value() {
    ws();
    if (s[i] === '{') return map();
    if (s[i] === '[') return seq();
    if (s[i] === '"' || s[i] === "'") { const q = s[i]; let j = i + 1; while (j < s.length && !(s[j] === q && s[j - 1] !== '\\')) j++; const r = unquote(s.slice(i, j + 1)); i = j + 1; return r; }
    let j = i; let depth = 0;
    while (j < s.length && !(depth === 0 && /[,}\]]/.test(s[j]))) { j++; }
    const r = parseScalar(s.slice(i, j)); i = j; return r;
  }
  function key() {
    ws();
    if (s[i] === '"' || s[i] === "'") { const q = s[i]; let j = i + 1; while (j < s.length && s[j] !== q) j++; const k = s.slice(i + 1, j); i = j + 1; ws(); if (s[i] === ':') i++; return k; }
    let j = i; while (j < s.length && s[j] !== ':' ) j++; const k = s.slice(i, j).trim(); i = j + 1; return k;
  }
  function map() { i++; const o = {}; ws(); if (s[i] === '}') { i++; return o; }
    for (;;) { const k = key(); o[k] = value(); ws(); if (s[i] === ',') { i++; continue; } if (s[i] === '}') { i++; return o; } throw new Error('YAML: ошибка в {…}'); } }
  function seq() { i++; const a = []; ws(); if (s[i] === ']') { i++; return a; }
    for (;;) { a.push(value()); ws(); if (s[i] === ',') { i++; continue; } if (s[i] === ']') { i++; return a; } throw new Error('YAML: ошибка в […]'); } }
  return value();
}
function parseYaml(text) {
  const lines = String(text).replace(/\r/g, '').split('\n').map(stripComment)
    .map(l => l.replace(/\s+$/, '')).filter(l => l.trim() && !/^\s*---\s*$/.test(l))
    .map(l => ({ ind: l.match(/^ */)[0].length, t: l.trim() }));
  let p = 0;
  const val = (v) => (/^[{[]/.test(v) ? parseFlow(v) : parseScalar(v));
  function splitKV(t) {
    // ключ: значение (ключ может быть в кавычках)
    const m = t.match(/^("[^"]*"|'[^']*'|[^:]+?)\s*:(?:\s+(.*)|$)/);
    if (!m) return null;
    return [m[1].replace(/^["']|["']$/g, ''), m[2] === undefined ? '' : m[2]];
  }
  function block(ind) {
    if (p >= lines.length) return null;
    if (lines[p].t.startsWith('- ') || lines[p].t === '-') return seqBlock(lines[p].ind);
    return mapBlock(lines[p].ind);
  }
  function mapBlock(ind, first) {
    const o = first || {};
    while (p < lines.length && lines[p].ind === ind && !lines[p].t.startsWith('- ')) {
      const kv = splitKV(lines[p].t); p++;
      if (!kv) continue;
      const [k, v] = kv;
      if (v !== '') o[k] = val(v);
      else if (p < lines.length && (lines[p].ind > ind || (lines[p].ind === ind && lines[p].t.startsWith('- ')))) o[k] = block(lines[p].ind);
      else o[k] = null;
    }
    return o;
  }
  function seqBlock(ind) {
    const a = [];
    while (p < lines.length && lines[p].ind === ind && (lines[p].t.startsWith('- ') || lines[p].t === '-')) {
      const rest = lines[p].t.replace(/^-\s*/, '');
      if (!rest) { p++; a.push(block(lines[p]?.ind)); continue; }
      const kv = /^[{[]/.test(rest) ? null : splitKV(rest);
      if (kv) {
        // "- key: v" — словарь, остальные ключи с отступом ind+2
        const innerInd = ind + (lines[p].t.length - rest.length);
        lines[p] = { ind: innerInd, t: rest };
        a.push(mapBlock(innerInd));
      } else { a.push(val(rest)); p++; }
    }
    return a;
  }
  return block(0);
}

// ---------- ссылки ----------
const b64 = (s) => Buffer.from(String(s).trim().replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
const qs = (u) => Object.fromEntries(new URL(u).searchParams.entries());
const name = (h, d) => { try { return decodeURIComponent(h || '') || d; } catch { return h || d; } };
const truthy = (v) => /^(1|true|yes)$/i.test(String(v ?? ''));

function parseSSR(link) {
  const dec = b64(link.slice(6));
  const [main, query = ''] = dec.split('/?');
  const parts = main.split(':');
  const pass = b64(parts.pop()), obfs = parts.pop(), cipher = parts.pop(), protocol = parts.pop(), port = +parts.pop();
  const server = parts.join(':');
  const q = Object.fromEntries(new URLSearchParams(query));
  const p = { name: q.remarks ? b64(q.remarks) : server, type: 'ssr', server, port, cipher, password: pass, protocol, obfs, udp: true };
  if (q.obfsparam) p['obfs-param'] = b64(q.obfsparam);
  if (q.protoparam) p['protocol-param'] = b64(q.protoparam);
  return p;
}

function parseSocks(link) {
  const m = link.match(/^socks5?:\/\/(.*)$/i);
  let rest = m[1];
  const hash = rest.indexOf('#'); const nm = hash >= 0 ? name(rest.slice(hash + 1), '') : ''; if (hash >= 0) rest = rest.slice(0, hash);
  rest = rest.split('?')[0].replace(/\/$/, '');
  let user = '', pass = '', hp = rest;
  if (rest.includes('@')) {
    const at = rest.lastIndexOf('@'); let ui = rest.slice(0, at); hp = rest.slice(at + 1);
    ui = decodeURIComponent(ui); if (!ui.includes(':')) { try { ui = b64(ui); } catch {} }
    [user, pass] = [ui.slice(0, ui.indexOf(':')), ui.slice(ui.indexOf(':') + 1)];
  } else if (!/:\d+$/.test(rest)) { const d = b64(rest); if (d.includes('@')) return parseSocks('socks://' + d + (nm ? '#' + nm : '')); }
  const hm = hp.match(/^\[?([^\]]+?)\]?:(\d+)$/);
  if (!hm) throw new Error('Неверная ссылка socks');
  const p = { name: nm || hm[1], type: 'socks5', server: hm[1], port: +hm[2], udp: true };
  if (user) { p.username = user; p.password = pass; }
  return p;
}

function parseHysteria(link) {
  const u = new URL(link.replace(/^hysteria:/i, 'http:'));
  const q = qs(u.toString());
  const p = { name: name(u.hash.slice(1), u.hostname), type: 'hysteria', server: u.hostname.replace(/^\[|\]$/g, ''), port: +u.port || 443, udp: true };
  if (q.auth) p['auth-str'] = q.auth;
  if (q.peer || q.sni) p.sni = q.peer || q.sni;
  if (truthy(q.insecure)) p['skip-cert-verify'] = true;
  if (q.upmbps) p.up = q.upmbps + ' Mbps';
  if (q.downmbps) p.down = q.downmbps + ' Mbps';
  if (q.alpn) p.alpn = q.alpn.split(',');
  if (q.obfsParam || q.obfs) p.obfs = q.obfsParam || q.obfs;
  if (q.protocol) p.protocol = q.protocol;
  if (q.mport) p.ports = q.mport;
  return p;
}

function parseAnyTLS(link) {
  const u = new URL(link.replace(/^anytls:/i, 'http:'));
  const q = qs(u.toString());
  const p = { name: name(u.hash.slice(1), u.hostname), type: 'anytls', server: u.hostname.replace(/^\[|\]$/g, ''), port: +u.port || 443, password: decodeURIComponent(u.username), udp: true };
  if (q.sni) p.sni = q.sni;
  if (q.fp) p['client-fingerprint'] = q.fp;
  if (truthy(q.insecure) || truthy(q.allowInsecure)) p['skip-cert-verify'] = true;
  return p;
}

// ---------- sing-box outbound → mihomo ----------
function tlsFrom(t, p, sniKey = 'servername') {
  if (!t || !t.enabled) return;
  p.tls = true;
  if (t.server_name) p[sniKey] = t.server_name;
  if (t.insecure) p['skip-cert-verify'] = true;
  if (t.alpn) p.alpn = [].concat(t.alpn);
  if (t.utls && t.utls.fingerprint) p['client-fingerprint'] = t.utls.fingerprint;
  if (t.reality && t.reality.enabled) p['reality-opts'] = { 'public-key': t.reality.public_key, ...(t.reality.short_id ? { 'short-id': t.reality.short_id } : {}) };
}
function transportFrom(tr, p) {
  if (!tr) return;
  if (tr.type === 'ws') { p.network = 'ws'; p['ws-opts'] = { path: tr.path || '/', ...(tr.headers && tr.headers.Host ? { headers: { Host: tr.headers.Host } } : {}) }; }
  else if (tr.type === 'grpc') { p.network = 'grpc'; p['grpc-opts'] = { 'grpc-service-name': tr.service_name || '' }; }
  else if (tr.type === 'http') { p.network = 'h2'; p['h2-opts'] = { path: tr.path || '/', ...(tr.host ? { host: [].concat(tr.host) } : {}) }; }
  else if (tr.type === 'httpupgrade') { p.network = 'ws'; p['ws-opts'] = { path: tr.path || '/', 'v2ray-http-upgrade': true, ...(tr.host ? { headers: { Host: tr.host } } : {}) }; }
}
function fromSingbox(o) {
  const base = { name: o.tag || o.server, server: o.server, port: o.server_port, udp: true };
  switch (o.type) {
    case 'vless': { const p = { ...base, type: 'vless', uuid: o.uuid }; if (o.flow) p.flow = o.flow; tlsFrom(o.tls, p); transportFrom(o.transport, p); return p; }
    case 'vmess': { const p = { ...base, type: 'vmess', uuid: o.uuid, alterId: o.alter_id || 0, cipher: o.security || 'auto' }; tlsFrom(o.tls, p); transportFrom(o.transport, p); return p; }
    case 'trojan': { const p = { ...base, type: 'trojan', password: o.password }; tlsFrom(o.tls, p, 'sni'); delete p.tls; transportFrom(o.transport, p); return p; }
    case 'shadowsocks': return { ...base, type: 'ss', cipher: o.method, password: o.password };
    case 'hysteria2': { const p = { ...base, type: 'hysteria2', password: o.password }; if (o.obfs && o.obfs.type) { p.obfs = o.obfs.type; p['obfs-password'] = o.obfs.password; } tlsFrom(o.tls, p, 'sni'); delete p.tls; return p; }
    case 'hysteria': { const p = { ...base, type: 'hysteria', 'auth-str': o.auth_str, up: (o.up_mbps || 50) + ' Mbps', down: (o.down_mbps || 100) + ' Mbps' }; if (o.obfs) p.obfs = o.obfs; tlsFrom(o.tls, p, 'sni'); delete p.tls; return p; }
    case 'tuic': { const p = { ...base, type: 'tuic', uuid: o.uuid, password: o.password }; if (o.congestion_control) p['congestion-controller'] = o.congestion_control; tlsFrom(o.tls, p, 'sni'); delete p.tls; return p; }
    case 'anytls': { const p = { ...base, type: 'anytls', password: o.password }; tlsFrom(o.tls, p, 'sni'); delete p.tls; return p; }
    case 'socks': return { ...base, type: 'socks5', ...(o.username ? { username: o.username, password: o.password } : {}) };
    case 'http': return { ...base, type: 'http', ...(o.username ? { username: o.username, password: o.password } : {}) };
    default: return null;
  }
}

// ---------- Xray outbound → mihomo ----------
function fromXray(o, tag) {
  const ss = o.streamSettings || {};
  const p = { name: tag || o.tag || 'xray', udp: true };
  const tls = ss.security === 'tls' ? ss.tlsSettings || {} : ss.security === 'reality' ? ss.realitySettings || {} : null;
  const applyStream = () => {
    if (tls) {
      p.tls = true;
      if (tls.serverName) p.servername = tls.serverName;
      if (tls.fingerprint) p['client-fingerprint'] = tls.fingerprint;
      if (tls.allowInsecure) p['skip-cert-verify'] = true;
      if (tls.alpn) p.alpn = [].concat(tls.alpn);
      if (ss.security === 'reality') p['reality-opts'] = { 'public-key': tls.publicKey, ...(tls.shortId ? { 'short-id': tls.shortId } : {}) };
    }
    const n = ss.network || 'tcp';
    if (n === 'ws') { p.network = 'ws'; p['ws-opts'] = { path: (ss.wsSettings || {}).path || '/', ...((ss.wsSettings || {}).headers?.Host ? { headers: { Host: ss.wsSettings.headers.Host } } : {}) }; }
    else if (n === 'grpc') { p.network = 'grpc'; p['grpc-opts'] = { 'grpc-service-name': (ss.grpcSettings || {}).serviceName || '' }; }
    else if (n === 'xhttp' || n === 'splithttp') { const x = ss.xhttpSettings || ss.splithttpSettings || {}; p.network = 'xhttp'; p['xhttp-opts'] = { path: x.path || '/', ...(x.host ? { host: x.host } : {}), ...(x.mode ? { mode: x.mode } : {}) }; }
    else if (n === 'httpupgrade') { const x = ss.httpupgradeSettings || {}; p.network = 'ws'; p['ws-opts'] = { path: x.path || '/', 'v2ray-http-upgrade': true, ...(x.host ? { headers: { Host: x.host } } : {}) }; }
  };
  const vnext = o.settings && o.settings.vnext && o.settings.vnext[0];
  const srv = o.settings && o.settings.servers && o.settings.servers[0];
  if (o.protocol === 'vless' && vnext) { const u = vnext.users[0]; Object.assign(p, { type: 'vless', server: vnext.address, port: vnext.port, uuid: u.id }); if (u.flow) p.flow = u.flow; applyStream(); return p; }
  if (o.protocol === 'vmess' && vnext) { const u = vnext.users[0]; Object.assign(p, { type: 'vmess', server: vnext.address, port: vnext.port, uuid: u.id, alterId: u.alterId || 0, cipher: u.security || 'auto' }); applyStream(); return p; }
  if (o.protocol === 'trojan' && srv) { Object.assign(p, { type: 'trojan', server: srv.address, port: srv.port, password: srv.password }); applyStream(); if (p.servername) { p.sni = p.servername; delete p.servername; } delete p.tls; return p; }
  if (o.protocol === 'shadowsocks' && srv) return { ...p, type: 'ss', server: srv.address, port: srv.port, cipher: srv.method, password: srv.password };
  return null;
}

// Amnezia vpn:// с контейнером XRay → mihomo
function fromAmneziaXray(cfg) {
  const c = (cfg.containers || []).find(x => x.container === 'amnezia-xray' || x.xray);
  if (!c || !c.xray || !c.xray.last_config) return null;
  const j = JSON.parse(c.xray.last_config);
  const ob = (j.outbounds || []).find(o => ['vless', 'vmess', 'trojan', 'shadowsocks'].includes(o.protocol));
  const p = ob && fromXray(ob, cfg.description || 'Amnezia XRay');
  return p;
}

// Текст подписки в одном из форматов → массив прокси mihomo (или null, если формат не наш)
function subscriptionProxies(text) {
  const t = String(text || '').trim();
  if (/^\s*[{[]/.test(t)) {
    let j; try { j = JSON.parse(t); } catch { return null; }
    if (j && Array.isArray(j.outbounds)) return j.outbounds.map(fromSingbox).filter(Boolean);
    if (Array.isArray(j)) { // Xray: массив полных конфигов
      return j.map(c => { const ob = (c.outbounds || []).find(o => ['vless', 'vmess', 'trojan', 'shadowsocks'].includes(o.protocol)); return ob && fromXray(ob, c.remarks); }).filter(Boolean);
    }
    if (j && Array.isArray(j.proxies)) return j.proxies;
    return null;
  }
  if (/(^|\n)proxies\s*:/.test(t)) {
    const y = parseYaml(t);
    return Array.isArray(y && y.proxies) ? y.proxies.filter(x => x && x.type && x.server) : [];
  }
  return null;
}

const SUPPORTED_TYPES = new Set(['ss', 'ssr', 'vmess', 'vless', 'trojan', 'hysteria', 'hysteria2', 'tuic', 'wireguard', 'socks5', 'http', 'anytls', 'snell', 'mieru', 'ssh']);

module.exports = { parseYaml, parseFlow, parseSSR, parseSocks, parseHysteria, parseAnyTLS, fromSingbox, fromXray, fromAmneziaXray, subscriptionProxies, SUPPORTED_TYPES };
