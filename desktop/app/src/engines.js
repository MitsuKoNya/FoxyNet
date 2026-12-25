'use strict';

// Управление движками: mihomo (VPN) и winws/winws2 (обход DPI; на macOS/Linux — tpws + mihomo). Одновременно работает только один.

const fs = require('fs');
const path = require('path');
const net = require('net');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const { EventEmitter } = require('events');

const mcfg = require('./mihomo-config');
const zapret = require('./zapret');
const tpws = require('./tpws');
const { UdpRelay } = require('./udprelay');
const geodata = require('./geodata');
const admin = require('./admin');

const MAC = process.platform === 'darwin';
const LINUX = process.platform === 'linux';
const UNIX = MAC || LINUX;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

class Engines extends EventEmitter {
  constructor({ enginesDir, dataDir, components, tpwsExe = null, getLang = null }) {
    super();
    this.getLang = typeof getLang === 'function' ? getLang : () => 'ru';
    this.tpwsExe = tpwsExe || path.join(enginesDir, 'tpws', 'tpws');
    this.enginesDir = enginesDir;            // engines/ (в программе)
    this.dataDir = dataDir;                  // папка данных пользователя
    this.components = components;            // обновлённые версии движков
    this.mihomoDir = path.join(dataDir, 'mihomo');
    this.proxyOnly = null;
    this.zapretUser = path.join(dataDir, 'zapret');
    this.proc = null;
    this.aux = null;                         // macOS, обход DPI: tpws рядом с mihomo
    this.relay = null;                       // macOS, обход DPI: UDP для голоса Discord
    this.api = null;
    this.state = { mode: 'off', status: 'off', since: 0, error: null };
    this.stopping = false;
    this.lastLines = [];
  }

  _set(patch) { this.state = { ...this.state, ...patch }; this.emit('state', this.state); }
  _log(level, msg) { this.emit('log', { level, msg }); }

  get zapretDir() { return this.components ? this.components.dir('zapret') : path.join(this.enginesDir, 'zapret'); }

  // mihomo.exe: обновлённый, готовый или распаковка встроенного mihomo.zip при первом запуске
  async mihomoExe() {
    if (MAC) return this.mihomoMac();
    if (LINUX) { await this.ensureUnixBins(['mihomo']); return path.join(this.dataDir, 'bin', 'mihomo'); }
    const dir = this.components ? this.components.dir('mihomo') : path.join(this.enginesDir, 'mihomo');
    const ready = path.join(dir, 'mihomo.exe');
    if (fs.existsSync(ready)) return ready;
    const out = path.join(this.dataDir, 'bin', 'mihomo.exe');
    if (fs.existsSync(out)) return out;
    const zip = path.join(dir, 'mihomo.zip');
    if (!fs.existsSync(zip)) throw new Error('Не найден движок VPN (engines/mihomo)');
    const tmp = path.join(this.dataDir, 'bin', 'unpack');
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    this._log('info', 'Распаковываю движок VPN…');
    let r = spawnSync('tar', ['-xf', zip, '-C', tmp], { windowsHide: true });
    let exe = fs.readdirSync(tmp).find(f => /\.exe$/i.test(f));
    if (!exe) {
      spawnSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${tmp}' -Force`], { windowsHide: true });
      exe = fs.readdirSync(tmp).find(f => /\.exe$/i.test(f));
    }
    if (!exe) throw new Error('Не удалось распаковать движок VPN — проверьте карантин антивируса');
    fs.renameSync(path.join(tmp, exe), out);
    fs.rmSync(tmp, { recursive: true, force: true });
    return out;
  }

  // Linux: mihomo и tpws запускаются через setuid root — права нужны TUN и SO_BINDTODEVICE.
  // Один запрос пароля pkexec на все недостающие бинарники; метка .src — чтобы не повторять.
  _unixBinSpec(name) {
    if (name === 'mihomo') {
      const dir = this.components ? this.components.dir('mihomo') : path.join(this.enginesDir, 'mihomo');
      return { name, src: path.join(dir, 'mihomo'), out: path.join(this.dataDir, 'bin', 'mihomo') };
    }
    if (name === 'tpws') return { name, src: this.tpwsExe, out: path.join(this.dataDir, 'bin', 'tpws') };
    return null;
  }
  _binWant(spec) {
    try { const st = fs.statSync(spec.src); return spec.src + '|' + st.size + '|' + st.mtimeMs; } catch { return null; }
  }
  _rootBinOk(spec) {
    try {
      const st = fs.statSync(spec.out);
      return st.uid === 0 && (st.mode & 0o4000) !== 0 && fs.readFileSync(spec.out + '.src', 'utf8') === this._binWant(spec);
    } catch { return false; }
  }
  async ensureUnixBins(names) {
    if (!LINUX) return;
    const specs = [...new Set(names)].map(n => this._unixBinSpec(n)).filter(Boolean);
    const todo = specs.filter(sp => fs.existsSync(sp.src) && !this._rootBinOk(sp));
    if (!todo.length) {
      for (const sp of specs) {
        if (!fs.existsSync(sp.src)) throw new Error(sp.name === 'tpws' ? 'Не найден tpws (engines/tpws)' : 'Не найден движок VPN (engines/mihomo)');
      }
      return;
    }
    for (const sp of todo) if (!fs.existsSync(sp.src)) throw new Error(sp.name === 'tpws' ? 'Не найден tpws (engines/tpws)' : 'Не найден движок VPN (engines/mihomo)');
    fs.mkdirSync(path.join(this.dataDir, 'bin'), { recursive: true });
    this._log('info', 'Нужны права администратора для VPN — Ubuntu запросит пароль');
    const q = (v) => "'" + String(v).replace(/'/g, "'\\''") + "'";
    if (typeof process.getuid === 'function' && process.getuid() === 0) {
      for (const sp of todo) {
        const r = spawnSync('/usr/bin/install', ['-o', 'root', '-g', 'root', '-m', '4755', '--', sp.src, sp.out], { encoding: 'utf8' });
        if (r.status !== 0) throw new Error('Не удалось выдать права VPN-движку: ' + (r.stderr || '').trim());
      }
    } else {
      const script = todo.map(sp => `/usr/bin/install -o root -g root -m 4755 -- ${q(sp.src)} ${q(sp.out)}`).join(' && ');
      if (!fs.existsSync('/usr/bin/pkexec')) throw new Error('Не удалось выдать права VPN-движку: не найден pkexec (установите policykit-1)');
      const r = spawnSync('/usr/bin/pkexec', ['/bin/sh', '-c', script], { encoding: 'utf8' });
      if (r.error) throw new Error('Не удалось выдать права VPN-движку: ' + r.error.message);
      if (r.status !== 0) {
        if (/not authorized|dismissed|cancel/i.test(r.stderr || '')) throw new Error('Нужны права администратора');
        throw new Error('Не удалось выдать права VPN-движку: ' + (r.stderr || '').trim());
      }
    }
    for (const sp of todo) { try { fs.writeFileSync(sp.out + '.src', this._binWant(sp)); } catch {} }
  }

  // macOS: туннелю нужны права root. Копируем mihomo в папку данных и один раз (и после обновления)
  // отдаём его root с битом setuid — macOS спросит пароль администратора.
  async mihomoMac() {
    const dir = this.components ? this.components.dir('mihomo') : path.join(this.enginesDir, 'mihomo');
    const src = path.join(dir, 'mihomo');
    if (!fs.existsSync(src)) throw new Error('Не найден движок VPN (engines/mihomo)');
    const bin = path.join(this.dataDir, 'bin');
    const out = path.join(bin, 'mihomo');
    const stamp = path.join(bin, 'mihomo.src');
    const want = src + '|' + fs.statSync(src).size + '|' + fs.statSync(src).mtimeMs;
    let ok = false;
    try { const st = fs.statSync(out); ok = st.uid === 0 && (st.mode & 0o4000) !== 0 && fs.readFileSync(stamp, 'utf8') === want; } catch {}
    if (ok) return out;
    fs.mkdirSync(bin, { recursive: true });
    this._log('info', 'Нужны права администратора для VPN — macOS спросит пароль');
    const q = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
    const sh = `rm -f ${q(out)} && cp ${q(src)} ${q(out)} && xattr -c ${q(out)}; chown root:admin ${q(out)} && chmod 4755 ${q(out)}`;
    const prompt = this.getLang() === 'en' ? 'FoxyNet: allow launching the VPN engine' : 'FoxyNet: разрешить запуск VPN-движка';
    const as = `do shell script ${JSON.stringify(sh)} with administrator privileges with prompt ${JSON.stringify(prompt)}`;
    const r = spawnSync('osascript', ['-e', as], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(/-128|cancel/i.test(r.stderr || '') ? 'Нужны права администратора' : 'Не удалось выдать права VPN-движку: ' + (r.stderr || '').trim());
    fs.writeFileSync(stamp, want);
    return out;
  }

  _spawn(exe, args, cwd) {
    this.stopping = false;
    this.lastLines = [];
    const p = spawn(exe, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const onData = (buf) => {
      for (const line of buf.toString('utf8').split(/\r?\n/).filter(Boolean)) {
        this.lastLines = [...this.lastLines.slice(-15), line];
        const m = line.match(/level=(\w+) msg="(.*)"$/);
        if (m) {
          if (m[1] === 'debug') continue;
          this._log(m[1] === 'warning' ? 'warn' : m[1], m[2].replace(/\\"/g, '"'));
        } else this._log('info', line);
      }
    };
    p.stdout.on('data', onData);
    p.stderr.on('data', onData);
    p.on('exit', (code) => {
      if (this.proc !== p) return;
      this.proc = null; this.api = null;
      this._stopAux(); this._stopRelay();
      if (this.stopping) { this._set({ mode: 'off', status: 'off', error: null }); return; }
      const why = this.lastLines.filter(l => /error|fatal|fail|ошиб/i.test(l)).slice(-2).join(' · ') || `код ${code}`;
      this._set({ mode: 'off', status: 'error', error: 'Движок остановился: ' + why });
    });
    this.proc = p;
    return p;
  }

  async stop() {
    this._stopAux(); this._stopRelay();
    const p = this.proc;
    if (!p) { if (this.state.mode !== 'off') this._set({ mode: 'off', status: 'off', error: null }); return; }
    this.stopping = true;
    try { p.kill(); } catch {}
    for (let i = 0; i < 30 && this.proc === p; i++) await sleep(100);
    if (this.proc === p) {
      if (process.platform === 'win32') { try { spawnSync('taskkill', ['/F', '/T', '/PID', String(p.pid)], { windowsHide: true }); } catch {} }
      else { try { p.kill('SIGKILL'); } catch {} }
    }
    this.proc = null; this.api = null;
    this._set({ mode: 'off', status: 'off', error: null });
  }

  // ---------- VPN ----------
  async startVpn({ proxy, routes, strict, onGeoProgress, share = null, hotspot = false }) {
    await this.stop();
    this._set({ mode: 'vpn', status: 'connecting', error: null, since: 0 });
    try {
      if (!admin.isAdmin()) throw new Error('Нужны права администратора');
      const exe = await this.mihomoExe();
      fs.mkdirSync(this.mihomoDir, { recursive: true });
      if (mcfg.needsGeo(routes.mode)) {
        this._log('info', 'Проверяю списки сайтов РФ…');
        const r = await geodata.ensureGeo(this.mihomoDir, { onProgress: onGeoProgress });
        if (r.some(x => x.status === 'updated')) this._log('ok', 'Списки сайтов РФ обновлены');
        if (r.some(x => x.status === 'stale')) this._log('warn', 'Списки РФ не обновились — используются прошлые');
      }
      const port = 20000 + crypto.randomInt(20000);
      const secret = crypto.randomBytes(16).toString('hex');
      this.updPort = 20000 + crypto.randomInt(20000);
      const cfg = mcfg.buildConfig({ proxy, routes, controllerPort: port, secret, strictRoute: strict, updPort: this.updPort, share, hotspot });
      const cfgPath = path.join(this.mihomoDir, 'config.json');
      fs.writeFileSync(cfgPath, mcfg.serialize(cfg));
      const p = this._spawn(exe, ['-d', this.mihomoDir, '-f', cfgPath], this.mihomoDir);
      this.api = { base: `http://127.0.0.1:${port}`, secret };
      // ждём, пока поднимется управление и TUN
      const t0 = Date.now();
      while (Date.now() - t0 < 25000) {
        if (this.proc !== p) throw new Error(this.state.error || 'Движок VPN не запустился');
        const ok = await this._apiGet('/version').then(() => true, () => false);
        if (ok && this.lastLines.some(l => /tun/i.test(l) && /listening|start|adapter/i.test(l))) break;
        if (ok && Date.now() - t0 > 6000) break;
        await sleep(300);
      }
      if (this.proc !== p) throw new Error(this.state.error || 'Движок VPN не запустился');
      this._set({ status: 'on', since: Date.now() });
    } catch (e) {
      if (this.proc) { this.stopping = true; try { this.proc.kill(); } catch {} this.proc = null; }
      this._set({ mode: 'off', status: 'error', error: e.message });
      throw e;
    }
  }

  async _apiGet(p) {
    if (!this.api) throw new Error('VPN не запущен');
    const r = await fetch(this.api.base + p, { headers: { Authorization: 'Bearer ' + this.api.secret }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  async stats() {
    if (!this.api || (this.state.mode !== 'vpn' && this.state.mode !== 'dpi')) return null;
    try { const j = await this._apiGet('/connections'); return { down: j.downloadTotal || 0, up: j.uploadTotal || 0 }; }
    catch { return null; }
  }

  async delay() {
    try {
      const j = await this._apiGet('/proxies/' + mcfg.PROXY + '/delay?timeout=5000&url=' + encodeURIComponent('https://www.gstatic.com/generate_204'));
      return j.delay || -1;
    } catch { return -1; }
  }

  // Порт, через который можно скачать что-то через VPN (null — VPN не включён)
  vpnProxyPort() { return this.state.mode === 'vpn' && this.state.status === 'on' ? this.updPort : null; }

  // Отдельный mihomo без TUN — только локальный прокси через VPN (для обновлений, когда VPN выключен)
  async startProxyOnly(proxy) {
    await this.stopProxyOnly();
    const exe = await this.mihomoExe();
    const dir = path.join(this.dataDir, 'mihomo-upd');
    fs.mkdirSync(dir, { recursive: true });
    const port = 20000 + crypto.randomInt(20000);
    const cfg = {
      'mixed-port': 0, mode: 'rule', 'log-level': 'warning', ipv6: false,
      proxies: [{ ...proxy, name: mcfg.PROXY }],
      listeners: [{ name: 'foxynet-upd', type: 'mixed', port, listen: '127.0.0.1', proxy: mcfg.PROXY }],
      rules: ['MATCH,' + mcfg.PROXY],
    };
    const f = path.join(dir, 'config.json');
    fs.writeFileSync(f, JSON.stringify(cfg));
    const p = spawn(exe, ['-d', dir, '-f', f], { cwd: dir, windowsHide: true, stdio: 'ignore' });
    this.proxyOnly = p;
    for (let i = 0; i < 40; i++) {
      if (p.exitCode !== null) throw new Error('VPN для обновлений не запустился');
      const ok = await new Promise(res => { const s = net.connect({ host: '127.0.0.1', port }); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); });
      if (ok) { await sleep(1500); return port; } // время на рукопожатие VPN
      await sleep(250);
    }
    throw new Error('VPN для обновлений не запустился');
  }

  async stopProxyOnly() {
    const p = this.proxyOnly; this.proxyOnly = null;
    if (p && p.exitCode === null) { try { p.kill(); } catch {} }
  }

  // ---------- Обход DPI ----------
  strategies() {
    if (UNIX) return tpws.STRATEGIES;
    try { return zapret.loadStrategies(this.zapretDir); } catch { return []; }
  }

  listStats() { return zapret.listStats(path.join(this.zapretDir, 'lists'), this.zapretUser); }

  // Файлы обхода DPI: zapret 2.0 — winws2.exe + lua, 1.x — winws.exe
  zapretEngine() { return zapret.engineFiles(this.zapretDir); }

  async startDpi({ strategy, game, ipset, userDomains = [], strict = false, youtubeWs = true, waitMs = 2500 }) {
    if (UNIX) return this.startDpiUnix({ strategy, ipset, userDomains, strict });
    await this.stop();
    this._set({ mode: 'dpi', status: 'connecting', error: null, since: 0 });
    try {
      if (!admin.isAdmin()) throw new Error('Нужны права администратора');
      const list = this.strategies();
      if (!list.length) throw new Error('Не найдены стратегии zapret (engines/zapret)');
      const st = list.find(s => s.id === strategy) || list[0];
      const { binDir, exe, luaDir } = this.zapretEngine();
      const listsDir = path.join(this.zapretDir, 'lists');
      zapret.prepareUserLists(this.zapretUser, { ipset, userDomains }, listsDir);
      const args = zapret.buildArgs(st, { binDir, listsDir, luaDir, userDir: this.zapretUser, game, youtubeWs });
      admin.enableTcpTimestamps();
      // не оставляем работать другой обходчик: и 1.x (winws.exe), и 2.0 (winws2.exe)
      for (const name of ['winws.exe', 'winws2.exe']) {
        if (admin.isRunning(name)) {
          this._log('warn', 'Найден другой запущенный zapret (' + name + ') — останавливаю его');
          admin.killByName(name);
          await sleep(800);
        }
      }
      const p = this._spawn(path.join(binDir, exe), args, binDir);
      await sleep(waitMs);
      if (this.proc !== p) throw new Error(this.state.error || exe + ' завершился сразу после запуска');
      this._set({ status: 'on', since: Date.now(), strategy: st.id });
      this._log('ok', 'Обход DPI запущен: ' + st.name);
      return st;
    } catch (e) {
      if (this.proc) { this.stopping = true; try { this.proc.kill(); } catch {} this.proc = null; }
      this._set({ mode: 'off', status: 'error', error: e.message });
      throw e;
    }
  }

  // macOS/Linux: tpws (SOCKS) + mihomo с туннелем. При смене только стратегии mihomo не перезапускаем.
  async startDpiUnix({ strategy, ipset, userDomains, strict }) {
    if (LINUX) await this.ensureUnixBins(['mihomo', 'tpws']);
    const st = tpws.STRATEGIES.find(s => s.id === strategy) || tpws.STRATEGIES[0];
    const key = JSON.stringify({ ipset, userDomains, strict });
    if (this.state.mode === 'dpi' && this.proc && this.dpiMac && this.dpiMac.key === key) {
      await this._startTpws(st, this.dpiMac.port);
      this._watchNet();
      this._set({ status: 'on', since: Date.now(), strategy: st.id });
      this._log('ok', 'Обход DPI: стратегия ' + st.name);
      return st;
    }
    await this.stop();
    this._set({ mode: 'dpi', status: 'connecting', error: null, since: 0 });
    try {
      const exe = await this.mihomoExe();
      const listsDir = path.join(this.zapretDir, 'lists');
      zapret.prepareUserLists(this.zapretUser, { ipset, userDomains }, listsDir);
      const dir = path.join(this.dataDir, 'mihomo-dpi');
      const files = tpws.writeRuleFiles(dir, { listsDir, userDir: this.zapretUser, ipset });
      const port = 20000 + crypto.randomInt(20000);
      this.dpiMac = { key, port };
      await this._startTpws(st, port);
      let udpPort = null;
      if (MAC) {
        this.relay = new UdpRelay({ bindAddr: this.auxNet });
        udpPort = await this.relay.start();
      }
      const ctl = 20000 + crypto.randomInt(20000);
      const secret = crypto.randomBytes(16).toString('hex');
      const cfgPath = path.join(dir, 'config.json');
      fs.writeFileSync(cfgPath, mcfg.serialize(mcfg.buildDpiConfig({ controllerPort: ctl, secret, tpwsPort: port, udpPort, files, ipset, strictRoute: strict })));
      const p = this._spawn(exe, ['-d', dir, '-f', cfgPath], dir);
      this.api = { base: `http://127.0.0.1:${ctl}`, secret };
      const t0 = Date.now();
      while (Date.now() - t0 < 20000) {
        if (this.proc !== p) throw new Error(this.state.error || 'Движок не запустился');
        if (await this._apiGet('/version').then(() => true, () => false)) break;
        await sleep(300);
      }
      if (this.proc !== p) throw new Error(this.state.error || 'Движок не запустился');
      await sleep(1200); // туннель и маршруты
      this._set({ status: 'on', since: Date.now(), strategy: st.id });
      this._log('ok', 'Обход DPI запущен: ' + st.name);
      this._watchNet();
      return st;
    } catch (e) {
      this._stopAux(); this._stopRelay();
      if (this.proc) { this.stopping = true; try { this.proc.kill(); } catch {} this.proc = null; }
      this._set({ mode: 'off', status: 'error', error: e.message });
      throw e;
    }
  }

  async _startTpws(st, port) {
    this._stopAux();
    let exe = this.tpwsExe;
    if (LINUX) {
      await this.ensureUnixBins(['tpws']);
      exe = path.join(this.dataDir, 'bin', 'tpws');
    }
    if (!fs.existsSync(exe)) throw new Error('Не найден tpws (engines/tpws)');
    const net0 = tpws.primaryAddr();
    if (!net0) throw new Error('Нет подключения к сети');
    const a = spawn(exe, tpws.args(st, { port, bindAddr: net0.addr, bindIface: LINUX ? net0.iface : null }), { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    a.stderr.on('data', (b) => { err = (err + b.toString('utf8')).slice(-400); });
    this.aux = a; this.auxNet = net0.addr; this.auxSt = st;
    a.on('exit', (code) => {
      if (this.aux !== a) return;
      this.aux = null;
      // tpws упал — без него сайты из списков не откроются, выключаем режим целиком
      this._log('error', 'tpws остановился: ' + (err.trim().split('\n').pop() || 'код ' + code));
      this.stop().then(() => this._set({ mode: 'off', status: 'error', error: 'Обход DPI остановился (tpws)' }));
    });
    for (let i = 0; i < 30; i++) {
      if (this.aux !== a) throw new Error('tpws не запустился: ' + (err.trim() || 'неверные параметры'));
      const ok = await new Promise(res => { const s = net.connect({ host: '127.0.0.1', port }); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); });
      if (ok) return;
      await sleep(100);
    }
    throw new Error('tpws не открыл порт');
  }

  _stopRelay() { if (this.relay) { this.relay.stop(); this.relay = null; } }

  _stopAux() {
    clearInterval(this.netTimer); this.netTimer = null;
    const a = this.aux; this.aux = null;
    if (a && a.exitCode === null) { try { a.kill(); } catch {} }
  }

  // Сменилась сеть (другой Wi-Fi, кабель) — tpws должен выходить через новый адрес
  _watchNet() {
    clearInterval(this.netTimer);
    this.netTimer = setInterval(() => {
      if (!this.aux || this.state.mode !== 'dpi') return;
      const n = tpws.primaryAddr();
      if (n && n.addr !== this.auxNet) {
        this._log('info', 'Сеть сменилась — перезапускаю tpws');
        const st = this.auxSt;
        if (this.relay) this.relay.setBindAddr(n.addr);
        this._startTpws(st, this.dpiMac.port).then(() => this._watchNet(), (e) => this._log('error', e.message));
      }
    }, 5000);
  }

  async updateIpset(fetchFn = fetch) {
    const r = await fetchFn(zapret.IPSET_URL, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const text = await r.text();
    const lines = text.split('\n').filter(l => /^[\d.:a-f]+\/\d+$/i.test(l.trim()));
    if (lines.length < 100) throw new Error('Список IP пустой или повреждён');
    fs.mkdirSync(this.zapretUser, { recursive: true });
    fs.writeFileSync(path.join(this.zapretUser, 'ipset-all.downloaded.txt'), lines.join('\n') + '\n');
    return lines.length;
  }
}

// ---------- проверки ----------
const CHECKS = [
  // YouTube: и сам сайт, и CDN видео (googlevideo) — иначе видео не грузится
  { id: 'youtube', urls: ['https://www.youtube.com/generate_204', 'https://redirector.googlevideo.com/generate_204'], ok: (s) => s >= 200 && s < 300 },
  { id: 'discord', urls: ['https://discord.com/api/v9/gateway'], ok: (s) => s >= 200 && s < 300 },
  { id: 'telegram', urls: ['https://telegram.org/'], ok: (s) => s >= 200 && s < 400 },
];

// Свежий запрос без кэша и переиспользования соединения: важно при переборе стратегий DPI
async function checkOne(c, timeoutMs, signal) {
  const t0 = Date.now();
  try {
    for (const base of c.urls) {
      const url = base + (base.includes('?') ? '&' : '?') + '_foxy=' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      const timeout = AbortSignal.timeout(timeoutMs);
      const sig = signal ? AbortSignal.any([timeout, signal]) : timeout;
      const r = await fetch(url, {
        method: 'GET', redirect: 'manual', cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache', 'Connection': 'close' },
        signal: sig,
      });
      try { await r.body?.cancel(); } catch {}
      if (!c.ok(r.status)) return -1;
    }
    return Date.now() - t0;
  } catch { return -1; }
}

async function checkSites(timeoutMs = 7000) {
  return Object.fromEntries(await Promise.all(CHECKS.map(async c => [c.id, await checkOne(c, timeoutMs)])));
}

// Проверка для автоподбора: сначала YouTube (если он не открылся — остальные не ждём),
// затем параллельно Discord и Telegram, с повторами на случай медленного применения стратегии.
async function probeSites({ timeoutMs = 2600, attempts = 2, signal } = {}) {
  const out = { youtube: -1, discord: -1, telegram: -1 };
  for (let i = 0; i < attempts && out.youtube < 0; i++) {
    if (signal?.aborted) return out;
    out.youtube = await checkOne(CHECKS[0], timeoutMs, signal);
    if (out.youtube < 0 && i < attempts - 1) await sleep(250);
  }
  if (out.youtube < 0) return out;
  for (let i = 0; i < attempts; i++) {
    if (signal?.aborted) return out;
    const [discord, telegram] = await Promise.all([
      checkOne(CHECKS[1], timeoutMs, signal),
      checkOne(CHECKS[2], timeoutMs, signal),
    ]);
    if (discord >= 0) out.discord = discord;
    if (telegram >= 0) out.telegram = telegram;
    if (out.discord >= 0 || i === attempts - 1) break;
    await sleep(250);
  }
  return out;
}

// Пинг до сервера (TCP). Для UDP-протоколов — null.
function tcpPing(host, port, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const s = net.connect({ host, port, timeout: timeoutMs });
    const done = (v) => { s.destroy(); resolve(v); };
    s.once('connect', () => done(Date.now() - t0));
    s.once('timeout', () => done(-1));
    s.once('error', () => done(-1));
  });
}

module.exports = { Engines, checkSites, probeSites, tcpPing };
