'use strict';

// Конфигурация mihomo (JSON — mihomo читает его как YAML).
// Режимы маршрутов:
//   all      — весь трафик через VPN
//   noru     — российские сайты и IP напрямую, остальное через VPN
//   blocked  — через VPN только заблокированное в РФ
//   only     — через VPN только свои сайты/приложения
//   except   — через VPN всё, кроме своих сайтов/приложений

const PROXY = 'FOXYNET';

const LOCAL_RULES = [
  'IP-CIDR,127.0.0.0/8,DIRECT,no-resolve',
  'IP-CIDR,10.0.0.0/8,DIRECT,no-resolve',
  'IP-CIDR,172.16.0.0/12,DIRECT,no-resolve',
  'IP-CIDR,192.168.0.0/16,DIRECT,no-resolve',
  'IP-CIDR,169.254.0.0/16,DIRECT,no-resolve',
  'IP-CIDR,224.0.0.0/4,DIRECT,no-resolve',
  'IP-CIDR6,fe80::/10,DIRECT,no-resolve',
  'DOMAIN-SUFFIX,local,DIRECT',
  'DOMAIN-SUFFIX,lan,DIRECT',
  'DOMAIN-SUFFIX,localdomain,DIRECT',
  'DOMAIN-SUFFIX,home.arpa,DIRECT',
  'DOMAIN-KEYWORD,wpad,DIRECT',          // поиск прокси Windows в сети роутера
  'DOMAIN-REGEX,^[^.]+$,DIRECT',          // имена без точки — локальная сеть
  'DOMAIN-REGEX,\\.igd_[a-z0-9_]+$,DIRECT', // домены роутеров (например .igd_rostelecom)
];

const RU_DIRECT = [
  'DOMAIN-SUFFIX,ru,DIRECT',
  'DOMAIN-SUFFIX,su,DIRECT',
  'DOMAIN-SUFFIX,xn--p1ai,DIRECT', // .рф
  'GEOSITE,category-ru,DIRECT',
  'GEOSITE,category-gov-ru,DIRECT',
  'GEOSITE,category-bank-ru,DIRECT',
  'GEOSITE,ru-available-only-inside,DIRECT',
  'GEOIP,ru,DIRECT',
];

const BLOCKED_PROXY = [
  'GEOSITE,ru-blocked,' + PROXY,
  'GEOSITE,youtube,' + PROXY,
  'GEOSITE,discord,' + PROXY,
  'GEOSITE,telegram,' + PROXY,
  'GEOIP,ru-blocked,' + PROXY + ',no-resolve',
  'GEOIP,telegram,' + PROXY + ',no-resolve',
];

const IPV4 = /^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/;
const IPV6 = /^[0-9a-f:]+:[0-9a-f:]*(\/\d{1,3})?$/i;
const DOMAIN = /^[a-z0-9¡-￿]([a-z0-9¡-￿-]*[a-z0-9¡-￿])?(\.[a-z0-9¡-￿]([a-z0-9¡-￿-]*[a-z0-9¡-￿])?)*$/i;
const EXE = /^[^\\/:*?"<>|,]+\.exe$/i;

// Запись из списка сайтов → правило mihomo (null — запись некорректна)
function siteRule(entry, target) {
  let e = String(entry || '').trim().toLowerCase().replace(/^https?:\/\//, '');
  if (!IPV4.test(e) && !IPV6.test(e)) e = e.replace(/\/.*$/, ''); // путь сайта, но не маска подсети
  if (!e || /[\s,]/.test(e)) return null;
  if (IPV4.test(e)) return `IP-CIDR,${e.includes('/') ? e : e + '/32'},${target},no-resolve`;
  if (IPV6.test(e)) return `IP-CIDR6,${e.includes('/') ? e : e + '/128'},${target},no-resolve`;
  e = e.replace(/^\*\./, '').replace(/^\./, '');
  try { e = new URL('http://' + e).hostname; } catch { return null; } // кириллица → punycode
  if (!DOMAIN.test(e)) return null;
  return `DOMAIN-SUFFIX,${e},${target}`;
}

function appRule(exePathOrName, target) {
  const raw = String(exePathOrName || '');
  // macOS: программа — это папка .app, правило по пути к ней
  const app = raw.match(/^(\/[^,]+?\.app)\/?$/);
  if (app && process.platform === 'darwin') return `PROCESS-PATH-REGEX,^${app[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/,${target}`;
  // Linux: путь к программе целиком или её имя
  if (process.platform === 'linux') {
    if (raw.startsWith('/')) return `PROCESS-PATH-REGEX,^${raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$,${target}`;
    const name = raw.split(/[\\/]/).pop();
    return name ? `PROCESS-NAME,${name},${target}` : null;
  }
  const name = raw.split(/[\\/]/).pop();
  if (!EXE.test(name)) return null;
  return `PROCESS-NAME,${name},${target}`;
}

function userRules(sites, apps, target) {
  return [
    ...sites.map(s => siteRule(s, target)),
    ...apps.map(a => appRule(a, target)),
  ].filter(Boolean);
}

// Нужны ли списки geosite/geoip для режима
const needsGeo = (mode) => mode === 'noru' || mode === 'blocked';

function buildRules({ mode, sites = [], apps = [] }) {
  const r = [...LOCAL_RULES];
  switch (mode) {
    case 'all':
      r.push('MATCH,' + PROXY); break;
    case 'noru':
      r.push(...userRules(sites, apps, 'DIRECT'), ...RU_DIRECT, 'MATCH,' + PROXY); break;
    case 'blocked':
      r.push(...userRules(sites, apps, PROXY), ...BLOCKED_PROXY, 'MATCH,DIRECT'); break;
    case 'only':
      r.push(...userRules(sites, apps, PROXY), 'MATCH,DIRECT'); break;
    case 'except':
      r.push(...userRules(sites, apps, 'DIRECT'), 'MATCH,' + PROXY); break;
    default:
      throw new Error('Неизвестный режим маршрутов: ' + mode);
  }
  return r;
}

function buildConfig({ proxy, routes, controllerPort, secret, strictRoute = false, updPort = null, share = null, hotspot = false }) {
  const usesApps = (routes.apps || []).length > 0 && routes.mode !== 'all';
  const geo = needsGeo(routes.mode);
  const dns = {
    enable: true,
    ipv6: false,
    'enhanced-mode': 'fake-ip',
    'fake-ip-range': '198.18.0.1/16',
    'fake-ip-filter': ['+.lan', '+.local', '+.localdomain', '+.home.arpa', 'wpad', 'wpad.*', '+.igd_rostelecom', '+.msftconnecttest.com', '+.msftncsi.com', 'time.windows.com', '+.stun.*.*', 'localhost.ptlogin2.qq.com'],
    'default-nameserver': ['77.88.8.8', '8.8.8.8'],
    nameserver: ['77.88.8.8', '8.8.8.8', '1.1.1.1'],
    'proxy-server-nameserver': ['77.88.8.8', '8.8.8.8'],
    'direct-nameserver': ['77.88.8.8', '8.8.8.8'],
    'respect-rules': false,
  };
  return {
    'mixed-port': 0,
    'allow-lan': false,
    mode: 'rule',
    'log-level': 'info',
    ipv6: false,
    'unified-delay': true,
    'tcp-concurrent': true,
    'external-controller': `127.0.0.1:${controllerPort}`,
    secret,
    'find-process-mode': usesApps ? 'always' : 'off',
    'geodata-mode': true,
    'geodata-loader': 'memconservative',
    'geo-auto-update': false,
    profile: { 'store-selected': false, 'store-fake-ip': false },
    tun: {
      enable: true,
      stack: 'mixed',
      // на macOS имя туннеля выбирает система (utunN)
      ...(process.platform === 'darwin' ? {} : { device: 'FoxyNet' }),
      'auto-route': true,
      'auto-detect-interface': true,
      // строгая маршрутизация блокирует DHCP точки доступа — при раздаче Wi-Fi выключаем
      'strict-route': !!strictRoute && !hotspot,
      // сеть мобильного хот-спота Windows (ICS) — мимо туннеля
      'route-exclude-address': ['192.168.137.0/24'],
      'dns-hijack': ['any:53', 'tcp://any:53'],
    },
    dns,
    proxies: [{ ...proxy, name: PROXY }],
    // локальный вход «всегда через VPN» — для загрузки обновлений
    listeners: [
      ...(updPort ? [{ name: 'foxynet-upd', type: 'mixed', port: updPort, listen: '127.0.0.1', proxy: PROXY }] : []),
      // «Поделиться VPN в локальной сети»: вход по паролю, всё — через VPN
      ...(share ? [{ name: 'foxynet-share', type: 'mixed', port: share.port, listen: '0.0.0.0', proxy: PROXY, udp: true, users: [{ username: share.user || 'foxynet', password: share.password }] }] : []),
    ],
    rules: buildRules(routes),
    _meta: { geo }, // убирается перед записью
  };
}

// macOS, обход DPI: туннель → сайты из списков zapret в tpws (SOCKS), остальное напрямую.
// QUIC к этим сайтам режем — браузер сам перейдёт на TCP, который tpws умеет обрабатывать.
// Голос Discord (UDP, порты как в стратегиях flowseal) — в свой UDP-ретранслятор с «обманками» (udprelay.js).
const DPI = 'DPI', DPI_UDP = 'DPI-UDP';
const DISCORD_VOICE = 'AND,((NETWORK,UDP),(DST-PORT,19294-19344/50000-50100)),' + DPI_UDP;
function buildDpiConfig({ controllerPort, secret, tpwsPort, udpPort = null, files, ipset = 'none', strictRoute = false }) {
  const prov = (name, behavior, p) => ({ type: 'file', behavior, format: 'text', path: p });
  const toDpi = ipset === 'any'
    ? ['AND,((NETWORK,TCP),(DST-PORT,80/443)),' + DPI]
    : ['RULE-SET,dpi-domains,' + DPI, ...(ipset === 'list' ? ['RULE-SET,dpi-ip,' + DPI + ',no-resolve'] : [])];
  return {
    'mixed-port': 0,
    'allow-lan': false,
    mode: 'rule',
    'log-level': 'info',
    ipv6: false,
    'external-controller': `127.0.0.1:${controllerPort}`,
    secret,
    'find-process-mode': 'off',
    profile: { 'store-selected': false, 'store-fake-ip': false },
    tun: {
      enable: true,
      stack: 'mixed',
      ...(process.platform === 'linux' ? { device: 'FoxyNet' } : {}),
      'auto-route': true,
      'auto-detect-interface': true,
      'strict-route': !!strictRoute,
      'dns-hijack': ['any:53', 'tcp://any:53'],
    },
    // настоящие адреса (без fake-ip): tpws сам находит адрес сайта
    dns: {
      enable: true,
      ipv6: false,
      'enhanced-mode': 'redir-host',
      'default-nameserver': ['77.88.8.8', '8.8.8.8'],
      nameserver: ['77.88.8.8', '8.8.8.8', '1.1.1.1'],
    },
    // имя сайта узнаём из самого соединения (TLS SNI, Host, QUIC)
    sniffer: {
      enable: true,
      'force-dns-mapping': true,
      'parse-pure-ip': true,
      sniff: { TLS: { ports: [443, 8443] }, HTTP: { ports: [80], 'override-destination': false }, QUIC: { ports: [443] } },
    },
    proxies: [
      { name: DPI, type: 'socks5', server: '127.0.0.1', port: tpwsPort, udp: false },
      ...(udpPort ? [{ name: DPI_UDP, type: 'socks5', server: '127.0.0.1', port: udpPort, udp: true }] : []),
    ],
    'rule-providers': {
      'dpi-domains': prov('dpi-domains', 'domain', files.domains),
      'dpi-exclude': prov('dpi-exclude', 'domain', files.exclude),
      'dpi-ip': prov('dpi-ip', 'ipcidr', files.ips),
    },
    rules: [
      ...LOCAL_RULES,
      'RULE-SET,dpi-exclude,DIRECT',
      'AND,((NETWORK,UDP),(DST-PORT,443),(RULE-SET,dpi-domains)),REJECT',
      ...(udpPort ? [DISCORD_VOICE] : []),
      'NETWORK,UDP,DIRECT',
      ...toDpi,
      'MATCH,DIRECT',
    ],
  };
}

function serialize(cfg) {
  const { _meta, ...rest } = cfg;
  return JSON.stringify(rest, null, 2);
}

module.exports = { buildConfig, buildDpiConfig, buildRules, serialize, siteRule, appRule, needsGeo, PROXY, DPI, DPI_UDP };
