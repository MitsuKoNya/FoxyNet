'use strict';

// TG WS Proxy (Flowseal): локальный MTProto-прокси для Telegram Desktop.
// Telegram → 127.0.0.1:1443 → WebSocket → серверы Telegram. Работает без VPN.
// Запускаем в портативном режиме: настройки лежат в папке TgWsProxy_data рядом с exe.

const fs = require('fs');
const path = require('path');
const net = require('net');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const { EventEmitter } = require('events');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function portFree(port) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(false));
    s.listen(port, '127.0.0.1', () => s.close(() => resolve(true)));
  });
}

function portOpen(port) {
  return new Promise((resolve) => {
    const s = net.connect({ host: '127.0.0.1', port, timeout: 800 });
    const done = (v) => { s.destroy(); resolve(v); };
    s.once('connect', () => done(true)); s.once('error', () => done(false)); s.once('timeout', () => done(false));
  });
}

class TgWs extends EventEmitter {
  constructor({ dataDir }) {
    super();
    this.runDir = path.join(dataDir, 'tgws');
    this.proc = null;
    this.state = { status: 'off', error: null };
    this.stopping = false;
  }

  _set(p) { this.state = { ...this.state, ...p }; this.emit('state', this.state); }

  static newSecret() { return crypto.randomBytes(16).toString('hex'); }

  link({ port, secret }) { return `tg://proxy?server=127.0.0.1&port=${port}&secret=dd${secret}`; }

  // exe из папки компонента копируется в свою папку (рядом нужна записываемая TgWsProxy_data).
  // macOS: копируется «TG WS Proxy.app», папка данных — рядом с его исполняемым файлом внутри .app
  _prepare(srcDir, version, { port, secret }) {
    const MAC = process.platform === 'darwin', LINUX = process.platform === 'linux', APP = 'TG WS Proxy.app';
    const exe = MAC ? path.join(this.runDir, APP, 'Contents', 'MacOS', 'TgWsProxy') : LINUX ? path.join(this.runDir, 'TgWsProxy') : path.join(this.runDir, 'TgWsProxy.exe');
    const verFile = path.join(this.runDir, 'version.txt');
    let cur = null; try { cur = fs.readFileSync(verFile, 'utf8'); } catch {}
    if (cur !== version || !fs.existsSync(exe)) {
      if (MAC) {
        const keep = path.join(this.runDir, 'data.keep'), data = path.join(path.dirname(exe), 'TgWsProxy_data');
        fs.rmSync(keep, { recursive: true, force: true });
        if (fs.existsSync(data)) fs.renameSync(data, keep); // свои настройки пользователя переживают обновление
        fs.rmSync(path.join(this.runDir, APP), { recursive: true, force: true });
        fs.mkdirSync(this.runDir, { recursive: true });
        const r = spawnSync('ditto', [path.join(srcDir, APP), path.join(this.runDir, APP)]);
        if (r.status !== 0) throw new Error('Не удалось скопировать TG WS Proxy');
        spawnSync('xattr', ['-cr', path.join(this.runDir, APP)]);
        if (fs.existsSync(keep)) fs.renameSync(keep, data);
      } else if (LINUX) {
        fs.mkdirSync(this.runDir, { recursive: true });
        fs.copyFileSync(path.join(srcDir, 'TgWsProxy'), exe);
        fs.chmodSync(exe, 0o755);
      } else fs.copyFileSync(path.join(srcDir, 'TgWsProxy.exe'), exe);
      fs.writeFileSync(verFile, version);
    }
    const dataDir = path.join(path.dirname(exe), 'TgWsProxy_data');
    fs.mkdirSync(dataDir, { recursive: true });
    const cfgFile = path.join(dataDir, 'config.json');
    let cfg = {}; try { cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8')); } catch {}
    // свои настройки пользователя (DC, CF-прокси) не трогаем — задаём только адрес, порт и ключ
    Object.assign(cfg, { host: '127.0.0.1', port, secret, check_updates: false, autostart: false, language: cfg.language || 'ru' });
    fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2));
    fs.writeFileSync(path.join(dataDir, '.first_run_done_mtproto'), ''); // без окна-приветствия
    return exe;
  }

  async start({ srcDir, version, port, secret }) {
    await this.stop();
    this._set({ status: 'connecting', error: null });
    try {
      if (!(await portFree(port))) throw new Error(`Порт ${port} занят — закройте другой TG WS Proxy`);
      const exe = this._prepare(srcDir, version, { port, secret });
      this.stopping = false;
      const p = spawn(exe, [], { cwd: this.runDir, windowsHide: true, stdio: 'ignore', detached: process.platform === 'linux' });
      this.proc = p;
      p.on('exit', (code) => {
        if (this.proc !== p) return;
        this.proc = null;
        this._set(this.stopping ? { status: 'off', error: null } : { status: 'error', error: 'TG WS Proxy остановился (код ' + code + ')' });
      });
      for (let i = 0; i < 40; i++) {
        if (this.proc !== p) throw new Error(this.state.error || 'TG WS Proxy не запустился');
        if (await portOpen(port)) { this._set({ status: 'on', error: null }); return; }
        await sleep(250);
      }
      throw new Error('TG WS Proxy не открыл порт ' + port);
    } catch (e) {
      if (this.proc) { this.stopping = true; try { this.proc.kill(); } catch {} this.proc = null; }
      this._set({ status: 'error', error: e.message });
      throw e;
    }
  }

  async stop() {
    const p = this.proc;
    if (!p) { if (this.state.status !== 'off' && this.state.status !== 'error') this._set({ status: 'off' }); return; }
    this.stopping = true;
    // exe собран PyInstaller и запускает дочерний процесс — гасим всё дерево
    if (process.platform === 'win32') spawnSync('taskkill', ['/F', '/T', '/PID', String(p.pid)], { windowsHide: true });
    else if (process.platform === 'linux') { try { process.kill(-p.pid, 'SIGTERM'); } catch { try { p.kill(); } catch {} } }
    else { try { p.kill(); } catch {} }
    for (let i = 0; i < 20 && this.proc === p; i++) await sleep(100);
    if (this.proc === p && process.platform !== 'win32') {
      if (process.platform === 'linux') { try { process.kill(-p.pid, 'SIGKILL'); } catch { try { p.kill('SIGKILL'); } catch {} } }
      else { try { p.kill('SIGKILL'); } catch {} }
    }
    this.proc = null;
    this._set({ status: 'off', error: null });
  }
}

module.exports = { TgWs };
