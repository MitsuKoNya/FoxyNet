'use strict';

// Обход DPI на macOS: tpws (zapret) в режиме SOCKS + mihomo с туннелем.
// mihomo забирает весь трафик, сайты из списков zapret отдаёт в tpws, остальное — напрямую.
// tpws режет TLS/HTTP на части и выходит в сеть напрямую, мимо туннеля: исходящие соединения
// привязаны к адресу основного сетевого интерфейса (--connect-bind-addr), а такие macOS отправляет
// через этот интерфейс, а не через маршруты туннеля.
// winws (Windows) здесь не работает, поэтому свои стратегии — проверены на сплитах tpws.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const HTTP = ['--hostcase', '--methodeol'];
const STRATEGIES = [
  { id: 'tpws-disorder', name: 'Стандартная', args: ['--split-pos=1,midsld', '--disorder', ...HTTP] },
  { id: 'tpws-oob', name: 'ALT', args: ['--split-pos=midsld', '--oob', ...HTTP] },
  { id: 'tpws-tlsrec-disorder', name: 'ALT 2', args: ['--tlsrec=sniext', '--split-pos=1,midsld', '--disorder', ...HTTP] },
  { id: 'tpws-oob2', name: 'ALT 3', args: ['--split-pos=2', '--oob', ...HTTP] },
  { id: 'tpws-tlsrec', name: 'ALT 4', args: ['--tlsrec=sniext', '--split-pos=1', ...HTTP] },
  { id: 'tpws-sni-disorder', name: 'ALT 5', args: ['--split-pos=sniext+1', '--disorder', ...HTTP] },
  { id: 'tpws-host-disorder', name: 'ALT 6', args: ['--split-pos=1,host,midsld', '--disorder', '--domcase', ...HTTP] },
];

// Linux: физический интерфейс маршрута по умолчанию и его IPv4 (через /proc/net/route).
// Туннель mihomo (FoxyNet/utun*) пропускаем: tpws должен выходить напрямую, мимо TUN.
function linuxPrimaryAddr() {
  const all = os.networkInterfaces();
  const pick = (iface) => {
    const v4 = (all[iface] || []).find(a => a.family === 'IPv4' && !a.internal);
    return v4 ? { iface, addr: v4.address } : null;
  };
  const tunRe = /^(lo|tun|tap|utun|FoxyNet|Meta|mihomo)/i;
  let candidates = [];
  try {
    const lines = fs.readFileSync('/proc/net/route', 'utf8').trim().split('\n').slice(1);
    for (const line of lines) {
      const f = line.trim().split(/\s+/);
      if (f.length < 8) continue;
      const [iface, dest, , flags, , , metric, mask] = f;
      if (dest !== '00000000' || mask !== '00000000') continue;
      if (!(parseInt(flags, 16) & 1)) continue;
      candidates.push({ iface, metric: parseInt(metric, 10) || 0 });
    }
  } catch {}
  candidates.sort((a, b) => a.metric - b.metric);
  for (const c of candidates) {
    if (tunRe.test(c.iface)) continue;
    const r = pick(c.iface);
    if (r) return r;
  }
  for (const [iface, list] of Object.entries(all)) {
    if (tunRe.test(iface)) continue;
    const v4 = (list || []).find(a => a.family === 'IPv4' && !a.internal);
    if (v4) return { iface, addr: v4.address };
  }
  return null;
}

// Основной сетевой интерфейс и его IPv4 (через него идёт маршрут по умолчанию)
function primaryAddr() {
  if (process.platform === 'linux') return linuxPrimaryAddr();
  const r = spawnSync('route', ['-n', 'get', 'default'], { encoding: 'utf8' });
  const iface = ((r.stdout || '').match(/interface:\s*(\S+)/) || [])[1];
  const all = os.networkInterfaces();
  const v4 = (n) => (all[n] || []).find(a => a.family === 'IPv4' && !a.internal);
  if (iface && !/^utun/.test(iface) && v4(iface)) return { iface, addr: v4(iface).address };
  // маршрут по умолчанию уже в туннеле — берём первый «настоящий» интерфейс
  for (const n of Object.keys(all)) if (/^(en|bridge)\d/.test(n) && v4(n)) return { iface: n, addr: v4(n).address };
  return null;
}

function args(strategy, { port, bindAddr, bindIface = null }) {
  return ['--socks', '--bind-addr=127.0.0.1', `--port=${port}`, `--connect-bind-addr=${bindAddr}`, ...(bindIface ? [`--connect-bind-iface=${bindIface}`] : []), ...strategy.args];
}

// Списки zapret → файлы правил mihomo (домены — «+.домен», подсети — как есть)
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
const CIDR = /^[\d.]+\/\d+$|^[0-9a-f:]+\/\d+$/i;
function readList(file) {
  try { return fs.readFileSync(file, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')); } catch { return []; }
}
function writeRuleFiles(dir, { listsDir, userDir, ipset }) {
  fs.mkdirSync(dir, { recursive: true });
  const domains = new Set();
  for (const f of [path.join(listsDir, 'list-general.txt'), path.join(listsDir, 'list-google.txt'), path.join(userDir, 'list-general-user.txt')]) {
    for (const d of readList(f)) if (DOMAIN.test(d) && d !== 'domain.example.abc') domains.add('+.' + d.toLowerCase());
  }
  const exclude = new Set();
  for (const f of [path.join(listsDir, 'list-exclude.txt'), path.join(userDir, 'list-exclude-user.txt')]) {
    for (const d of readList(f)) if (DOMAIN.test(d) && d !== 'domain.example.abc') exclude.add('+.' + d.toLowerCase());
  }
  const ips = ipset === 'list' ? readList(path.join(userDir, 'ipset-mode.txt')).filter(l => CIDR.test(l) && l !== '203.0.113.113/32') : [];
  const out = { domains: path.join(dir, 'dpi-domains.txt'), exclude: path.join(dir, 'dpi-exclude.txt'), ips: path.join(dir, 'dpi-ip.txt') };
  // пустой файл mihomo не принимает — пишем заглушку
  fs.writeFileSync(out.domains, [...domains].join('\n') || '+.domain.example.abc');
  fs.writeFileSync(out.exclude, [...exclude].join('\n') || '+.domain.example.abc');
  fs.writeFileSync(out.ips, ips.join('\n') || '203.0.113.113/32');
  return { ...out, counts: { domains: domains.size, ips: ips.length } };
}

module.exports = { STRATEGIES, primaryAddr, args, writeRuleFiles };
