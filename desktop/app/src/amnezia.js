'use strict';

// Разбор ключей Amnezia (vpn://...).
// Формат: base64url( qCompress(JSON) ), где qCompress = 4 байта длины (big-endian) + zlib.

const zlib = require('zlib');

function decodeKey(key) {
  let s = String(key || '').trim();
  if (!s.toLowerCase().startsWith('vpn://')) throw new Error('Это не ключ Amnezia (нужен vpn://)');
  s = s.slice(6).replace(/-/g, '+').replace(/_/g, '/');
  const buf = Buffer.from(s, 'base64');
  if (buf.length < 8) throw new Error('Ключ повреждён');
  let raw;
  try { raw = zlib.inflateSync(buf.subarray(4)); }
  catch { raw = buf; } // на случай несжатого ключа
  try { return JSON.parse(raw.toString('utf8')); }
  catch { throw new Error('Ключ повреждён'); }
}

const LABELS = {
  'amnezia-awg': 'AmneziaWG', 'amnezia-awg2': 'AmneziaWG',
  'amnezia-wireguard': 'WireGuard', 'amnezia-openvpn': 'OpenVPN',
  'amnezia-xray': 'XRay', 'amnezia-shadowsocks': 'Shadowsocks',
};

function mainContainer(cfg) {
  const list = cfg.containers || [];
  return list.find(c => c.container === cfg.defaultContainer) || list[0] || null;
}

// Безопасная сводка для интерфейса — без ключей и адресов
function summarize(cfg) {
  const c = mainContainer(cfg);
  if (!c) throw new Error('В ключе нет ни одного протокола');
  const proto = c.awg || c.wireguard || c.xray || c.openvpn || {};
  let label = LABELS[c.container] || c.container;
  if (c.awg && proto.protocol_version) label += ' ' + proto.protocol_version;
  return {
    name: cfg.description || 'FoxyNet',
    protocol: label,
    container: c.container,
    transport: proto.transport_proto || null,
    dns: [cfg.dns1, cfg.dns2].filter(Boolean),
  };
}

// Готовый .conf для движка AmneziaWG (понадобится на этапе подключения VPN)
function toAwgConf(cfg) {
  const c = mainContainer(cfg);
  const awg = c && c.awg;
  if (!awg || !awg.last_config) throw new Error('В ключе нет профиля AmneziaWG');
  const lc = JSON.parse(awg.last_config);
  if (!lc.config) throw new Error('В ключе нет конфигурации');
  return lc.config
    .replace(/\$PRIMARY_DNS/g, cfg.dns1 || '1.1.1.1')
    .replace(/\$SECONDARY_DNS/g, cfg.dns2 || '1.0.0.1');
}

module.exports = { decodeKey, summarize, toAwgConf };
