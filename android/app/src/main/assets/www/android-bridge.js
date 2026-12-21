'use strict';
/* FoxyNet Android — мост между веб-интерфейсом и нативным VPN-сервисом (libmihomo + ByeDPI). */
(() => {
  document.body.classList.add('android');
  const APP_VERSION = '2.1.1';
  const GITHUB_REPO = 'MitsuKoNya/FoxyNet';
  const GITHUB_URL = 'https://github.com/' + GITHUB_REPO;
  const DPI_PORT = 1081;
  const Native = window.FoxyNative;
  const Core = window.FoxyCore;
  const LS_SET = 'foxynet.settings.v1';
  const LS_PROF = 'foxynet.profiles.v1';
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const listeners = {};
  function emitEvent(name, data) { (listeners[name] || []).forEach(f => { try { f(data); } catch {} }); }
  const clone = (o) => JSON.parse(JSON.stringify(o));

  const DPI_STRATEGIES = [
    { id: 'zapret-auto', name: 'Zapret Auto (multi-profile)', args: ['-f', '1+s', '-d', '1+s', '-t', '6', '--auto=torst', '-T', '2', '-f', '1+s', '-d', '1+s', '-t', '6', '-n', 'www.google.com', '--auto=torst', '-T', '2', '-f', '-1', '-d', '1', '-t', '8', '--auto=torst', '-T', '2', '-r', '1+s', '-d', '1+s', '--auto=torst', '-T', '2', '-o', '1+s', '-s', '25+s', '-r', '1+s', '--auto=torst', '-T', '2', '-d', '1+s'] },
    { id: 'fake-disorder-6', name: 'Fake + Disorder TTL 6', args: ['-f', '1+s', '-d', '1+s', '-t', '6'] },
    { id: 'fake-disorder', name: 'Fake + Disorder TTL 5', args: ['-f', '1+s', '-d', '1+s', '-t', '5'] },
    { id: 'fake-back-disorder-6', name: 'Fake End + Disorder 1 TTL 6', args: ['-f', '-1', '-d', '1', '-t', '6'] },
    { id: 'tlsrec-disorder', name: 'TLS Record + Disorder', args: ['-r', '1+s', '-d', '1+s'] },
    { id: 'fake-oob', name: 'Fake + OOB', args: ['-f', '1+s', '-o', '1+s', '-t', '6'] },
    { id: 'fake-google', name: 'Fake Google SNI + Disorder', args: ['-f', '1+s', '-d', '1+s', '-t', '6', '-n', 'www.google.com'] },
    { id: 'disorder', name: 'Disorder 1', args: ['-d', '1+s'] },
    { id: 'split', name: 'Split 1', args: ['-s', '1+s'] },
    { id: 'split-disorder', name: 'Split + Disorder', args: ['-s', '1+s', '-d', '1+s'] },
    { id: 'oob-split', name: 'OOB 1 + Split 1', args: ['-o', '1+s', '-s', '1+s'] },
    { id: 'fake-disorder-7', name: 'Fake + Disorder TTL 7', args: ['-f', '1+s', '-d', '1+s', '-t', '7'] },
    { id: 'fake-disorder-8', name: 'Fake + Disorder TTL 8', args: ['-f', '1+s', '-d', '1+s', '-t', '8'] },
    { id: 'fake-back-disorder', name: 'Fake End + Disorder 1 TTL 8', args: ['-f', '-1', '-d', '1', '-t', '8'] },
    { id: 'fake-back-google', name: 'Fake End + Disorder Google SNI', args: ['-f', '-1', '-d', '1', '-t', '6', '-n', 'www.google.com'] },
    { id: 'disorder2', name: 'Disorder 2', args: ['-d', '2'] },
    { id: 'disorder2-fake', name: 'Disorder 2 + Fake End', args: ['-d', '2', '-f', '-1', '-t', '8'] },
    { id: 'split2-disorder', name: 'Split 2 + Disorder 2', args: ['-s', '2', '-d', '2'] },
    { id: 'disorder-oob', name: 'Disorder + OOB', args: ['-d', '1+s', '-o', '1+s'] },
    { id: 'disorder-offset', name: 'Disorder 1 + Split 29', args: ['-d', '1+s', '-O', '1', '-s', '29+s', '-t', '5'] },
    { id: 'q-r', name: 'DisOOB 1 + TLS Record 25', args: ['-q', '1+s', '-r', '25+s', '-a', '1'] },
    { id: 'fake-multi', name: 'Fake + Split + Disorder + TLS', args: ['-f', '1+s', '-s', '1+s', '-d', '1+s', '-r', '1+s', '-t', '6'] },
    { id: 'oob-multi', name: 'OOB + Disorder + TLS Record', args: ['-o', '1+s', '-d', '1+s', '-r', '1+s'] },
    { id: 'fake-split-multi', name: 'Fake End + Disorder 1 + Split 1', args: ['-f', '-1', '-d', '1', '-s', '1+s', '-t', '8'] },
    { id: 'auto1', name: 'Auto: Fake+Disorder → FakeEnd', args: ['-f', '1+s', '-d', '1+s', '-t', '6', '--auto=torst', '-T', '3', '-f', '-1', '-d', '1', '-t', '8'] },
    { id: 'auto2', name: 'Auto: Fake+Disorder → TLS Record', args: ['-f', '1+s', '-d', '1+s', '-t', '6', '--auto=torst', '-T', '3', '-r', '1+s', '-d', '1+s'] },
    { id: 'auto3', name: 'Auto: None → Fake+Disorder on error', args: ['--auto=torst', '-T', '3', '-f', '1+s', '-d', '1+s', '-t', '6'] },
    { id: 'auto4', name: 'Auto: Fake+Disorder → FakeEnd SSL', args: ['-f', '1+s', '-d', '1+s', '-t', '6', '--auto=ssl_err', '-f', '-1', '-d', '1', '-t', '8'] },
    { id: 'auto5', name: 'Auto: Fake → OOB → Split', args: ['-f', '1+s', '-d', '1+s', '-t', '6', '--auto=torst', '-T', '3', '-o', '1+s', '-d', '1+s', '--auto=torst', '-T', '3', '-s', '1+s'] },
    { id: 'auto6', name: 'Auto: Fake+Disorder+TLS → Split', args: ['-f', '1+s', '-d', '1+s', '-r', '1+s', '-t', '6', '--auto=torst', '-T', '3', '-s', '1+s', '-d', '3+s'] },
    { id: 'md5', name: 'Fake End + Disorder + MD5', args: ['-f', '-1', '-d', '1', '-t', '8', '-S'] },
    { id: 'fake-multi2', name: 'Fake + Disorder + Split + TLS + OOB', args: ['-f', '1+s', '-d', '1+s', '-s', '1+s', '-r', '1+s', '-o', '1+s', '-t', '6'] },
    { id: 'tlsrec', name: 'TLS Record Split', args: ['-r', '1+s'] },
    { id: 'oob', name: 'OOB 1', args: ['-o', '1+s'] },
    { id: 'disoob', name: 'Disorder + OOB (old)', args: ['-q', '1+s'] },
  ];

  const DEFAULTS = {
    settingsVer: 2, lastMode: 'off', activeProfile: null,
    routes: { mode: 'noru', sites: [], apps: [] },
    dpi: { strategy: 'zapret-auto', game: 'off', ipset: 'none', youtubeWs: true },
    split: { mode: 'off', apps: [] },
    app: { lang: 'ru', restoreMode: false, strict: false, autoUpdate: false, updatesViaVpn: 'ask', autoPing: 0 },
    tg: { enabled: false, port: 1443, secret: '' },
    share: { lan: false, port: 7891, password: '', wifi: false, wifiPassword: '' },
    welcomed: true,
  };
  function loadJson(key, def) { try { const v = JSON.parse(localStorage.getItem(key)); return v ? v : clone(def); } catch { return clone(def); } }
  function merge(def, val) {
    if (Array.isArray(def)) return Array.isArray(val) ? val : clone(def);
    if (def && typeof def === 'object') {
      const o = {};
      for (const k of Object.keys(def)) o[k] = merge(def[k], val ? val[k] : undefined);
      return o;
    }
    return val === undefined ? def : val;
  }
  let settings = merge(DEFAULTS, loadJson(LS_SET, DEFAULTS));
  let profData = loadJson(LS_PROF, { groups: [{ id: 'mine', name: 'Мои профили', type: 'manual', items: [] }] });
  if (!Array.isArray(profData.groups) || !profData.groups.length) profData = { groups: [{ id: 'mine', name: 'Мои профили', type: 'manual', items: [] }] };
  if (!profData.groups.some(g => g.id === 'mine')) profData.groups.unshift({ id: 'mine', name: 'Мои профили', type: 'manual', items: [] });
  const saveSettings = () => { try { localStorage.setItem(LS_SET, JSON.stringify(settings)); } catch {} };
  const saveProfiles = () => { try { localStorage.setItem(LS_PROF, JSON.stringify(profData)); } catch {} };

  function makeItem(link, old) {
    const r = Core.profiles.parse(link);
    let cc = null;
    try { cc = Core.profiles.countryOf ? Core.profiles.countryOf(r.name) : null; } catch {}
    return { id: old && old.id ? old.id : rid(), name: r.name, label: r.label, link, cc: cc || null, proto: r.proxy.type, server: r.proxy.server, ip: null };
  }
  const strip = (it) => ({ id: it.id, name: it.name, label: it.label, cc: it.cc || null, proto: it.proto || null, server: it.server || null, ip: it.ip || null });
  const profilesView = () => ({
    active: settings.activeProfile,
    groups: profData.groups.map(g => ({ id: g.id, name: g.name, type: g.type, updated: g.updated || null, items: g.items.map(strip) })),
  });
  const findItem = (id) => { for (const g of profData.groups) { const it = g.items.find(i => i.id === id); if (it) return it; } return null; };
  function ensureActive() {
    const all = profData.groups.flatMap(g => g.items);
    if (!all.some(i => i.id === settings.activeProfile)) {
      settings.activeProfile = all.length ? all[0].id : null;
      saveSettings();
    }
  }

  let appsCache = null;
  function installedApps() {
    if (!appsCache) {
      try { appsCache = JSON.parse(Native.listApps ? Native.listApps() : '[]'); } catch { appsCache = []; }
      if (!Array.isArray(appsCache)) appsCache = [];
    }
    return appsCache;
  }

  // ---------- события нативного VPN ----------
  let engine = { mode: 'off', status: 'off', since: 0, error: null };
  let lastNativeSig = 'off|';
  let starting = false;
  let startMode = 'vpn';
  let startToken = 0;
  let autopickAbort = false;
  function syncEngine(emit) {
    let ns = { state: 'off', error: '', mode: 'vpn' };
    try { ns = JSON.parse(Native.vpnState()); } catch {}
    let next;
    const m = ns.mode === 'dpi' ? 'dpi' : 'vpn';
    if (ns.state === 'on') next = { mode: m, status: 'on', since: ns.since || engine.since || Date.now(), error: null };
    else if (ns.state === 'error') next = { mode: 'off', status: 'error', since: 0, error: ns.error || 'Ошибка VPN' };
    else if (ns.state === 'connecting' || starting) next = { mode: starting ? startMode : m, status: 'connecting', since: 0, error: null };
    else next = { mode: 'off', status: 'off', since: 0, error: null };
    engine = next;
    const sig = ns.state + '|' + (ns.error || '') + '|' + m;
    if (emit && sig !== lastNativeSig) { lastNativeSig = sig; emitEvent('engine-state', clone(engine)); }
    return clone(engine);
  }
  setInterval(() => { if (!starting) syncEngine(true); }, 700);

  // ---------- HTTP через нативный слой ----------
  const httpPending = new Map();
  window.__foxyHttpOk = (id, text) => { const p = httpPending.get(id); if (p) { httpPending.delete(id); p.res(text); } };
  window.__foxyHttpErr = (id, err) => { const p = httpPending.get(id); if (p) { httpPending.delete(id); p.rej(new Error(err)); } };
  function httpGetText(url) {
    return new Promise((res, rej) => {
      const id = rid();
      const timer = setTimeout(() => { if (httpPending.has(id)) { httpPending.delete(id); rej(new Error('Таймаут загрузки')); } }, 25000);
      httpPending.set(id, { res: (v) => { clearTimeout(timer); res(v); }, rej: (e) => { clearTimeout(timer); rej(e); } });
      Native.httpGet(id, url);
    });
  }

  const checksPending = new Map();
  window.__foxyChecks = (id, obj) => { const r = checksPending.get(id); if (r) { checksPending.delete(id); r(obj); } };
  function checks() {
    return new Promise((res) => {
      const id = rid();
      const timer = setTimeout(() => { if (checksPending.has(id)) { checksPending.delete(id); res({ youtube: -1, discord: -1, telegram: -1 }); } }, 17000);
      checksPending.set(id, (obj) => { clearTimeout(timer); res(obj); });
      Native.checkSites(id);
    });
  }

  const updateFilePending = new Map();
  window.__foxyUpdateFile = (id, val) => { const r = updateFilePending.get(id); if (r) { updateFilePending.delete(id); r(val); } };
  function downloadUpdateAsync(url, name) {
    return new Promise((res, rej) => {
      const id = rid();
      const timer = setTimeout(() => { if (updateFilePending.has(id)) { updateFilePending.delete(id); rej(new Error('Таймаут загрузки обновления')); } }, 180000);
      updateFilePending.set(id, (val) => {
        clearTimeout(timer);
        if (typeof val === 'string' && val.indexOf('ERR:') === 0) rej(new Error(val.slice(4)));
        else res(val);
      });
      Native.downloadUpdateFileAsync(id, url, name);
    });
  }

  const proxyPending = new Map();
  window.__foxyProxyCheck = (id, obj) => { const r = proxyPending.get(id); if (r) { proxyPending.delete(id); r(obj); } };
  function proxyChecks(port) {
    return new Promise((res) => {
      const id = rid();
      const timer = setTimeout(() => { if (proxyPending.has(id)) { proxyPending.delete(id); res({ youtube: -1, discord: -1, telegram: -1, google: -1 }); } }, 13500);
      proxyPending.set(id, (obj) => { clearTimeout(timer); res(obj); });
      Native.proxyCheck(id, port);
    });
  }

  // ---------- настройки и профили ----------
  async function addSubGroup(name, url) {
    const text = await httpGetText(url);
    const res = Core.profiles.parseSubscription(text);
    if (!res.items.length) throw new Error('В подписке нет поддерживаемых серверов');
    const items = res.items.map(it => makeItem(it.link));
    profData.groups.push({ id: rid(), name: name || (() => { try { return new URL(url).host; } catch { return 'Подписка'; } })(), type: 'sub', url, updated: Date.now(), items });
    saveProfiles();
    if (!settings.activeProfile && items.length) { settings.activeProfile = items[0].id; saveSettings(); }
    return { added: items.length, skipped: res.bad || 0 };
  }

  // ---------- конфиг mihomo для Android ----------
  function applyAndroidRules(cfg) {
    const geoDir = (Native.filesDir ? Native.filesDir() : '') + '/geo';
    const providers = {};
    const seen = new Set();
    const rules = [];
    for (const r of (cfg.rules || [])) {
      let out = r;
      if (/^GEOSITE,(category-ru|category-gov-ru|category-bank-ru|ru-available-only-inside),/i.test(r)) out = 'RULE-SET,ru-direct-domains,DIRECT';
      else if (/^GEOIP,ru,DIRECT$/i.test(r)) out = 'RULE-SET,ru-direct-ip,DIRECT,no-resolve';
      else if (/^GEOSITE,(ru-blocked|youtube|discord|telegram),/i.test(r)) out = 'RULE-SET,blocked-domains,FOXYNET';
      else if (/^GEOIP,(ru-blocked|telegram),/i.test(r)) out = 'RULE-SET,blocked-ip,FOXYNET,no-resolve';
      else if (/^(GEOSITE|GEOIP),/i.test(r)) continue;
      if (out.startsWith('RULE-SET,ru-direct-domains')) providers['ru-direct-domains'] = { type: 'file', behavior: 'domain', format: 'text', path: geoDir + '/ru-direct-domains.txt' };
      else if (out.startsWith('RULE-SET,ru-direct-ip')) providers['ru-direct-ip'] = { type: 'file', behavior: 'ipcidr', format: 'text', path: geoDir + '/ru-direct-ip.txt' };
      else if (out.startsWith('RULE-SET,blocked-domains')) providers['blocked-domains'] = { type: 'file', behavior: 'domain', format: 'text', path: geoDir + '/blocked-domains.txt' };
      else if (out.startsWith('RULE-SET,blocked-ip')) providers['blocked-ip'] = { type: 'file', behavior: 'ipcidr', format: 'text', path: geoDir + '/blocked-ip.txt' };
      if (!seen.has(out)) { seen.add(out); rules.push(out); }
    }
    cfg.rules = rules;
    if (Object.keys(providers).length) cfg['rule-providers'] = providers; else delete cfg['rule-providers'];
  }

  function androidDns() {
    return {
      enable: true, ipv6: false,
      'enhanced-mode': 'fake-ip', 'fake-ip-range': '198.18.0.1/16',
      'fake-ip-filter': ['+.lan', '+.local', '+.localdomain', '+.home.arpa', 'wpad', 'wpad.*', '+.igd_rostelecom', '+.msftconnecttest.com', '+.msftncsi.com', 'time.windows.com', '+.stun.*.*', 'localhost.ptlogin2.qq.com'],
      'default-nameserver': ['77.88.8.8', '8.8.8.8'],
      nameserver: ['77.88.8.8', '8.8.8.8', '1.1.1.1'],
      'proxy-server-nameserver': ['77.88.8.8', '8.8.8.8'],
      'direct-nameserver': ['77.88.8.8', '8.8.8.8'],
      'respect-rules': false,
    };
  }

  function buildVpnConfig(proxy) {
    const routes = { mode: settings.routes.mode, sites: settings.routes.sites, apps: [] };
    const cfg = Core.mcfg.buildConfig({ proxy, routes, controllerPort: 0, secret: 'foxy', strictRoute: false, updPort: null, share: null, hotspot: false });
    if (cfg.tun) { cfg.tun.enable = false; cfg.tun.stack = 'gvisor'; }
    delete cfg['geodata-mode'];
    delete cfg['geodata-loader'];
    cfg['geo-auto-update'] = false;
    cfg.dns = androidDns();
    applyAndroidRules(cfg);
    return cfg;
  }

  function buildDpiConfig() {
    return {
      'mixed-port': 0, 'allow-lan': false, mode: 'rule', 'log-level': 'info', ipv6: false,
      'external-controller': '127.0.0.1:0', secret: 'foxy',
      'geodata-mode': false, 'geo-auto-update': false,
      profile: { 'store-selected': false, 'store-fake-ip': false },
      tun: { enable: false, stack: 'gvisor', 'auto-route': true, 'auto-detect-interface': true, 'dns-hijack': ['any:53', 'tcp://any:53'] },
      dns: androidDns(),
      proxies: [{ name: 'DPI', type: 'socks5', server: '127.0.0.1', port: DPI_PORT, udp: false }],
      rules: [
        'IP-CIDR,127.0.0.0/8,DIRECT,no-resolve', 'IP-CIDR,10.0.0.0/8,DIRECT,no-resolve',
        'IP-CIDR,172.16.0.0/12,DIRECT,no-resolve', 'IP-CIDR,192.168.0.0/16,DIRECT,no-resolve',
        'IP-CIDR,169.254.0.0/16,DIRECT,no-resolve',
        'DOMAIN-SUFFIX,local,DIRECT', 'DOMAIN-SUFFIX,lan,DIRECT',
        'NETWORK,UDP,DIRECT',
        'MATCH,DPI',
      ],
    };
  }

  function currentStrategy() {
    return DPI_STRATEGIES.find(s => s.id === settings.dpi.strategy) || DPI_STRATEGIES[0];
  }

  async function startTunnel(kind, yaml, extra) {
    const token = ++startToken;
    starting = true; startMode = kind; lastNativeSig = 'connecting|' + kind;
    engine = { mode: kind, status: 'connecting', since: 0, error: null };
    emitEvent('engine-state', clone(engine));
    try {
      if (kind === 'dpi') {
        const args = ['ciadpi', '-i', '127.0.0.1', '-p', String(DPI_PORT), ...currentStrategy().args];
        Native.startDpi(yaml, JSON.stringify(args));
      } else {
        const split = { mode: settings.split.mode || 'off', apps: Array.isArray(settings.split.apps) ? settings.split.apps : [] };
        Native.startVpn(yaml, JSON.stringify(split));
      }
      let last = engine;
      for (let i = 0; i < 120; i++) {
        await sleep(250);
        if (token !== startToken) return { ok: false, cancelled: true };
        last = syncEngine(true);
        if (last.status === 'on') { starting = false; settings.lastMode = kind; saveSettings(); return { ok: true, state: last }; }
        if (last.status === 'error') { starting = false; settings.lastMode = 'off'; saveSettings(); return { ok: false, error: last.error || (kind === 'dpi' ? 'Обход DPI не запустился' : 'VPN не запустился') }; }
      }
      if (token !== startToken) return { ok: false, cancelled: true };
      starting = false;
      Native.stopVpn();
      return { ok: false, error: kind === 'dpi' ? 'Обход DPI не запустился вовремя' : 'VPN не запустился вовремя' };
    } catch (e) {
      if (token === startToken) starting = false;
      return { ok: false, error: e && e.message ? e.message : String(e) };
    }
  }

  const API = {
    get lang() { return settings.app.lang === 'en' ? 'en' : 'ru'; },
    platform: 'android',
    state: async () => {
      ensureActive(); syncEngine(false);
      if (!DPI_STRATEGIES.some(s => s.id === settings.dpi.strategy)) { settings.dpi.strategy = DPI_STRATEGIES[0].id; saveSettings(); }
      return {
        engine: clone(engine), settings: clone(settings), profiles: profilesView(),
        strategies: DPI_STRATEGIES.map(s => ({ id: s.id, name: s.name })),
        apps: installedApps(),
        lists: { general: 1905, google: 0, ipset: 0 }, geo: null,
        isAdmin: true, autostart: false,
        components: { mihomo: { version: 'v1.19.35' }, zapret: { version: 'ByeDPI 1.2.0' }, tgws: { version: '—' } },
        version: APP_VERSION,
        tg: { status: 'off', error: null, port: 1443, enabled: false },
        platform: 'android',
      };
    },
    setMode: async (mode) => {
      try {
        if (mode === 'off') {
          startToken++;
          starting = false;
          Native.stopVpn();
          for (let i = 0; i < 60; i++) { await sleep(120); const s = syncEngine(true); if (s.status !== 'connecting' && s.mode === 'off') break; }
          engine = { mode: 'off', status: 'off', since: 0, error: null };
          settings.lastMode = 'off'; saveSettings();
          emitEvent('engine-state', clone(engine));
          return { ok: true, state: clone(engine) };
        }
        if (mode === 'dpi') {
          startToken++;
          const s = currentStrategy();
          const yaml = JSON.stringify(buildDpiConfig(), null, 2);
          return await startTunnel('dpi', yaml, s);
        }
        if (mode === 'vpn') {
          startToken++;
          ensureActive();
          const item = findItem(settings.activeProfile);
          if (!item) return { ok: false, error: 'Сначала добавьте свой VPN-ключ' };
          let parsed;
          try { parsed = Core.profiles.parse(item.link); } catch (e) { return { ok: false, error: e.message }; }
          let cfg;
          try { cfg = buildVpnConfig(parsed.proxy); } catch (e) { return { ok: false, error: e.message }; }
          const yaml = Core.mcfg.serialize(cfg);
          return await startTunnel('vpn', yaml);
        }
        return { ok: false, error: 'Неизвестный режим' };
      } catch (e) {
        starting = false;
        return { ok: false, error: e && e.message ? e.message : String(e) };
      }
    },
    stats: async () => {
      if (engine.status !== 'on') return null;
      try { const j = JSON.parse(Native.traffic()); return { down: j.down || 0, up: j.up || 0 }; } catch { return null; }
    },
    checks,
    checkLink: async (text) => {
      const s = String(text || '').trim();
      if (!s) return { ok: false, error: 'Пустая ссылка' };
      try {
        const sub = Core.profiles.subscriptionUrl(s);
        if (sub) return { ok: true, label: 'Подписка', name: (() => { try { return new URL(sub).host; } catch { return 'Подписка'; } })() };
        const r = Core.profiles.parse(s);
        return { ok: true, label: r.label, name: r.name };
      } catch (e) { return { ok: false, error: e.message }; }
    },
    addLink: async (text) => {
      try {
        const t = String(text || '');
        const lines = t.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        const mine = profData.groups.find(g => g.id === 'mine');
        let added = 0, subscription = false;
        if (/^\s*[{[]/.test(t) || /(^|\n)proxies\s*:/.test(t)) {
          const res = Core.profiles.parseSubscription(t);
          const items = res.items.map(i => makeItem(i.link));
          if (!items.length) throw new Error('В подписке нет поддерживаемых серверов');
          mine.items.push(...items); added = items.length;
        } else if (/\[interface\]/i.test(t)) {
          const it = makeItem(t); mine.items.push(it); added = 1;
        } else {
          for (const line of lines) {
            const subUrl = Core.profiles.subscriptionUrl(line);
            if (subUrl) { const r = await addSubGroup(null, subUrl); added += r.added; subscription = true; continue; }
            const it = makeItem(line); mine.items.push(it); added++;
          }
        }
        if (!added) throw new Error('Пустая ссылка');
        saveProfiles();
        if (!settings.activeProfile || !findItem(settings.activeProfile)) { settings.activeProfile = mine.items[0] ? mine.items[0].id : null; saveSettings(); }
        return { ok: true, profiles: profilesView(), added, subscription };
      } catch (e) { return { ok: false, error: e && e.message ? e.message : String(e) }; }
    },
    addSub: async ({ name, url }) => {
      try {
        const r = await addSubGroup(name, url);
        return { ok: true, profiles: profilesView(), added: r.added, skipped: r.skipped };
      } catch (e) { return { ok: false, error: e && e.message ? e.message : String(e) }; }
    },
    updateSub: async (id) => {
      try {
        const g = profData.groups.find(x => x.id === id && x.type === 'sub');
        if (!g) throw new Error('Подписка не найдена');
        const res = Core.profiles.parseSubscription(await httpGetText(g.url));
        if (!res.items.length) throw new Error('В подписке нет поддерживаемых серверов');
        const old = new Map(g.items.map(i => [i.link, i.id]));
        g.items = res.items.map(it => makeItem(it.link, old.has(it.link) ? { id: old.get(it.link) } : null));
        g.updated = Date.now(); saveProfiles();
        return { ok: true, profiles: profilesView() };
      } catch (e) { return { ok: false, error: e && e.message ? e.message : String(e) }; }
    },
    deleteProfile: async (id) => {
      for (const g of profData.groups) g.items = g.items.filter(i => i.id !== id);
      profData.groups = profData.groups.filter(g => g.id !== id);
      saveProfiles(); ensureActive();
      return { ok: true, profiles: profilesView() };
    },
    selectProfile: async (id) => {
      if (!findItem(id)) return { ok: false, error: 'Профиль не найден' };
      settings.activeProfile = id; saveSettings();
      return { ok: true, profiles: profilesView() };
    },
    ping: async () => ({}),
    setSettings: async (patch) => {
      try {
        if (patch.routes) {
          const r = patch.routes, cur = settings.routes;
          if (['all', 'noru', 'blocked', 'only', 'except'].includes(r.mode)) cur.mode = r.mode;
          if (Array.isArray(r.sites)) cur.sites = r.sites.map(String).slice(0, 2000);
          if (Array.isArray(r.apps)) cur.apps = r.apps.filter(a => a && typeof a.path === 'string').map(a => ({ path: a.path, on: !!a.on })).slice(0, 500);
        }
        if (patch.dpi) {
          const d = patch.dpi;
          if (typeof d.strategy === 'string') settings.dpi.strategy = d.strategy;
          if (['off', 'all', 'tcp', 'udp'].includes(d.game)) settings.dpi.game = d.game;
          if (['list', 'any', 'none'].includes(d.ipset)) settings.dpi.ipset = d.ipset;
          if (typeof d.youtubeWs === 'boolean') settings.dpi.youtubeWs = d.youtubeWs;
        }
        if (patch.split) {
          const sp = patch.split, cur = settings.split;
          if (['off', 'only', 'except'].includes(sp.mode)) cur.mode = sp.mode;
          if (Array.isArray(sp.apps)) {
            const seen = new Set();
            cur.apps = sp.apps.filter(a => {
              if (typeof a !== 'string' || !a || a.length > 220 || seen.has(a)) return false;
              seen.add(a); return true;
            }).slice(0, 300);
          }
        }
        if (patch.welcomed === true) settings.welcomed = true;
        if (patch.app) {
          const a = patch.app;
          if (typeof a.restoreMode === 'boolean') settings.app.restoreMode = a.restoreMode;
          if (typeof a.strict === 'boolean') settings.app.strict = a.strict;
          if (typeof a.autoUpdate === 'boolean') settings.app.autoUpdate = a.autoUpdate;
          if (['ask', 'always', 'never'].includes(a.updatesViaVpn)) settings.app.updatesViaVpn = a.updatesViaVpn;
          if ([0, 1, 5, 15].includes(a.autoPing)) settings.app.autoPing = a.autoPing;
          if (['auto', 'ru', 'en'].includes(a.lang)) settings.app.lang = a.lang;
        }
        saveSettings();
        return { ok: true, settings: clone(settings) };
      } catch (e) { return { ok: false, error: e && e.message ? e.message : String(e) }; }
    },
    autopick: async () => {
      autopickAbort = false;
      const list = DPI_STRATEGIES;
      const orig = settings.dpi.strategy;
      const yaml = JSON.stringify(buildDpiConfig(), null, 2);
      let found = null, fallback = null, tried = 0;
      for (let i = 0; i < list.length; i++) {
        if (autopickAbort) break;
        emitEvent('autopick-progress', { i, n: list.length, name: list[i].name });
        settings.dpi.strategy = list[i].id;
        const r = await startTunnel('dpi', yaml);
        tried++;
        if (r.ok) {
          await sleep(300);
          let chk = { youtube: -1, discord: -1, telegram: -1, google: -1 };
          try { chk = await proxyChecks(DPI_PORT); } catch {}
          if (chk && chk.youtube >= 0) {
            if (chk.discord >= 0) { found = { id: list[i].id, name: list[i].name }; break; }
            if (!fallback) fallback = { id: list[i].id, name: list[i].name };
          }
        }
        if (i < list.length - 1) {
          try { await API.setMode('off'); } catch {}
          await sleep(250);
        }
      }
      const cancelled = autopickAbort;
      try { await API.setMode('off'); } catch {}
      autopickAbort = false;
      const best = found || fallback;
      if (best && !cancelled) {
        settings.dpi.strategy = best.id; saveSettings();
        return { ok: true, found: { id: best.id, name: best.name }, tried, cancelled: false };
      }
      settings.dpi.strategy = orig; saveSettings();
      return { ok: true, found: null, tried, cancelled };
    },
    autopickStop: async () => { autopickAbort = true; },
    updateIpset: async () => ({ ok: false, error: 'Список IP не используется на Android' }),
    updateGeo: async () => ({ ok: false, error: 'Списки сайтов встроены в приложение Android' }),
    pickExe: async () => null,
    relaunchAdmin: async () => true,
    autostart: async () => false,
    info: async () => ({ version: APP_VERSION }),
    checkAppUpdate: async () => {
      try { const u = await getLatestUpdate(); return { ok: true, update: u }; }
      catch (e) { return { ok: false, update: null, error: e && e.message ? e.message : String(e) }; }
    },
    installAppUpdate: async () => {
      try {
        const u = await getLatestUpdate();
        if (!u) return { ok: true, installed: false };
        const path = await downloadUpdateAsync(u.url, u.name);
        Native.installApk(path);
        return { ok: true, started: true, version: u.version };
      } catch (e) { return { ok: false, error: e && e.message ? e.message : String(e) }; }
    },
    runUpdates: async () => {
      const results = {};
      try {
        const r = await checkAppUpdate(true);
        results.app = { name: 'app', ...r };
      } catch (e) { results.app = { name: 'app', status: 'failed', error: e.message }; }
      return { ok: true, results, components: { mihomo: { version: 'v1.19.35' }, zapret: { version: 'ByeDPI 1.2.0' }, tgws: { version: '—' } } };
    },
    answerUpdateVpn: async () => {},
    tgSet: async () => ({ ok: false, error: 'Telegram-прокси доступен только на Windows' }),
    tgOpen: async () => {},
    tgCopy: async () => {},
    openChannel: () => { try { Native.openUrl(GITHUB_URL); } catch {} },
    readClipboard: async () => { try { return Native.getClipboard ? Native.getClipboard() : ''; } catch { return ''; } },
    writeClipboard: async (text) => { try { if (Native.setClipboard) Native.setClipboard(String(text || '')); return true; } catch { return false; } },
    openGithub: async () => { try { Native.openUrl(GITHUB_URL); } catch {} },
    trayMode: async () => {},
    trayOpen: async () => {},
    quit: async () => {},
    shareGet: async () => ({ lan: false, port: 7891, password: '', wifi: false, wifiPassword: '', active: false, vpnOn: engine.status === 'on', ips: [], name: 'Android' }),
    shareSet: async () => ({ ok: false, error: 'Раздача доступна только на Windows и macOS' }),
    lanDevices: async () => [],
    lanRefresh: async () => {},
    lanConnect: async () => ({ ok: false, error: 'Раздача доступна только на Windows и macOS' }),
    hotspotStatus: async () => ({ ok: true, available: false, reason: 'Только Windows' }),
    hotspotSet: async () => ({ ok: false, error: 'Точка доступа доступна только на Windows' }),
    win: { min() {}, max() {}, close() {}, reload() { location.reload(); } },
    on: (event, cb) => { (listeners[event] = listeners[event] || []).push(cb); },
  };

  function cmpVer(a, b) {
    const x = String(a || '').replace(/^v/i, '').split(/[.\-+\s]/).slice(0, 3).map(v => parseInt(v, 10) || 0);
    const y = String(b || '').replace(/^v/i, '').split(/[.\-+\s]/).slice(0, 3).map(v => parseInt(v, 10) || 0);
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
    return 0;
  }
  async function getLatestUpdate() {
    const j = JSON.parse(await httpGetText('https://api.github.com/repos/' + GITHUB_REPO + '/releases/latest'));
    const ver = String(j.tag_name || '').replace(/^v/i, '');
    if (!ver) throw new Error('В релизе не указана версия');
    if (cmpVer(ver, APP_VERSION) <= 0) return null;
    const flavor = Native.appFlavor ? Native.appFlavor() : 'phone';
    const asset = (j.assets || []).find(a => new RegExp('-' + flavor + '\\.apk$', 'i').test(a.name));
    if (!asset) throw new Error('В релизе нет APK для ' + flavor);
    return { version: ver, name: asset.name, url: asset.browser_download_url, size: asset.size || 0 };
  }
  async function checkAppUpdate(showMessages) {
    const u = await getLatestUpdate();
    if (!u) return { status: 'current', version: APP_VERSION };
    if (showMessages) { try { Native.toast('Скачиваю обновление FoxyNet ' + u.version + '…'); } catch {} }
    const file = await downloadUpdateAsync(u.url, u.name);
    if (showMessages) { try { Native.toast('Запускаю установку FoxyNet ' + u.version + '…'); } catch {} }
    Native.installApk(file);
    return { status: 'updated', version: u.version };
  }
  window.foxynet = API;

  // Подпись страницы DPI под Android
  try {
    const sub = document.querySelector('#p-dpi .sub');
    if (sub) sub.textContent = settings.app.lang === 'en'
      ? 'ByeDPI strategies · local DPI bypass without VPN, traffic goes directly'
      : 'Стратегии ByeDPI · локальный обход DPI без VPN, трафик идёт напрямую';
  } catch {}

  if (settings.app.autoUpdate) {
    setTimeout(() => { checkAppUpdate(true).catch(() => {}); }, 5000);
    setInterval(() => { checkAppUpdate(true).catch(() => {}); }, 6 * 3600 * 1000);
  }

  // Пульт ТВ: пространственная навигация стрелками и Enter
  (function tvNav() {
    const sel = 'button,select,input,textarea,a,[tabindex]';
    let lastDown = 0;
    document.addEventListener('keydown', (e) => {
      const k = e.key;
      if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack') {
        if (typeof closeSettings === 'function' && typeof settingsOpen !== 'undefined' && settingsOpen) { e.preventDefault(); closeSettings(); }
        return;
      }
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) return;
      const cur = document.activeElement;
      if (cur && /^(SELECT|INPUT|TEXTAREA)$/.test(cur.tagName)) return;
      const els = [...document.querySelectorAll(sel)].filter(el => {
        if (el.disabled) return false;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 2 && r.height > 2 && cs.display !== 'none' && cs.visibility !== 'hidden' && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
      });
      if (!els.length) return;
      if (!cur || !els.includes(cur)) { e.preventDefault(); els[0].focus(); return; }
      const cr = cur.getBoundingClientRect();
      const cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
      let best = null, bestScore = Infinity;
      for (const el of els) {
        if (el === cur) continue;
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        const dx = x - cx, dy = y - cy;
        let m = 0;
        if (k === 'ArrowRight') m = dx > 4 ? dx + Math.abs(dy) * 1.8 : Infinity;
        else if (k === 'ArrowLeft') m = dx < -4 ? -dx + Math.abs(dy) * 1.8 : Infinity;
        else if (k === 'ArrowDown') m = dy > 4 ? dy + Math.abs(dx) * 1.8 : Infinity;
        else m = dy < -4 ? -dy + Math.abs(dx) * 1.8 : Infinity;
        if (m < bestScore) { bestScore = m; best = el; }
      }
      if (best) { e.preventDefault(); best.focus(); if (best.scrollIntoView) best.scrollIntoView({ block: 'nearest' }); }
    }, true);
  })();

})();
