'use strict';

// Автообновление движков с GitHub: mihomo, zapret (flowseal), tg-ws-proxy (flowseal).
// Новая версия ставится в папку данных рядом со старой и включается при следующем запуске движка.
// Если новая версия не запустилась — откат на предыдущую.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { EventEmitter } = require('events');
const zlib = require('zlib');

const MAC = process.platform === 'darwin';
const LINUX = process.platform === 'linux';
const UNIX = MAC || LINUX;
const MAC_TG_APP = 'TG WS Proxy.app';

const DEFS = {
  mihomo: {
    title: 'VPN-движок mihomo',
    repo: 'MetaCubeX/mihomo',
    asset: (tag) => MAC ? `mihomo-darwin-arm64-${tag}.gz` : LINUX ? `mihomo-linux-amd64-compatible-${tag}.gz` : `mihomo-windows-amd64-compatible-${tag}.zip`,
    bundled: (eng) => path.join(eng, 'mihomo'),
    // готовый файл: mihomo.exe (на Mac/Linux — mihomo из .gz)
    async install(file, dir, h) {
      if (UNIX) {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'mihomo'), zlib.gunzipSync(fs.readFileSync(file)), { mode: 0o755 });
        return;
      }
      const tmp = dir + '.unpack';
      h.unzip(file, tmp);
      const exe = h.findFile(tmp, /\.exe$/i);
      if (!exe) throw new Error('в архиве нет mihomo.exe');
      fs.mkdirSync(dir, { recursive: true });
      fs.renameSync(exe, path.join(dir, 'mihomo.exe'));
      fs.rmSync(tmp, { recursive: true, force: true });
    },
    valid: (dir) => UNIX ? fs.existsSync(path.join(dir, 'mihomo')) : fs.existsSync(path.join(dir, 'mihomo.exe')) || fs.existsSync(path.join(dir, 'mihomo.zip')),
  },
  zapret: {
    title: 'Обход DPI (zapret, flowseal)',
    repo: 'Flowseal/zapret-discord-youtube',
    asset: (tag) => `zapret-discord-youtube-${tag}.zip`,
    bundled: (eng) => path.join(eng, 'zapret'),
    async install(file, dir, h) {
      const tmp = dir + '.unpack';
      h.unzip(file, tmp);
      // в архиве одна папка zapret-discord-youtube-X.Y.Z
      const entries = fs.readdirSync(tmp);
      const root = entries.length === 1 && fs.statSync(path.join(tmp, entries[0])).isDirectory() ? path.join(tmp, entries[0]) : tmp;
      fs.renameSync(root, dir);
      fs.rmSync(tmp, { recursive: true, force: true });
    },
    // macOS/Linux: из релиза нужны только списки сайтов (winws там не работает)
    valid: (dir) => UNIX ? fs.existsSync(path.join(dir, 'lists', 'list-general.txt'))
      : (fs.existsSync(path.join(dir, 'bin', 'winws2.exe')) || fs.existsSync(path.join(dir, 'bin', 'winws.exe')))
        && fs.readdirSync(dir).some(f => /^general.*\.bat$/i.test(f)),
  },
  tgws: {
    title: 'Telegram-прокси (tg-ws-proxy)',
    repo: 'Flowseal/tg-ws-proxy',
    asset: () => MAC ? 'TgWsProxy_macos_universal.dmg' : LINUX ? 'TgWsProxy_linux_amd64' : 'TgWsProxy_windows.exe',
    bundled: (eng) => path.join(eng, 'tgws'),
    async install(file, dir) {
      fs.mkdirSync(dir, { recursive: true });
      if (LINUX) { fs.copyFileSync(file, path.join(dir, 'TgWsProxy')); fs.chmodSync(path.join(dir, 'TgWsProxy'), 0o755); return; }
      if (!MAC) { fs.copyFileSync(file, path.join(dir, 'TgWsProxy.exe')); return; }
      // macOS: из образа .dmg берём «TG WS Proxy.app»
      const mnt = dir + '.mnt';
      fs.mkdirSync(mnt, { recursive: true });
      const r = spawnSync('hdiutil', ['attach', '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', mnt, file], { encoding: 'utf8' });
      if (r.status !== 0) throw new Error('не удалось открыть образ: ' + (r.stderr || '').trim());
      try {
        const app = fs.readdirSync(mnt).find(f => /\.app$/.test(f));
        if (!app) throw new Error('в образе нет приложения');
        const c = spawnSync('ditto', [path.join(mnt, app), path.join(dir, MAC_TG_APP)]);
        if (c.status !== 0) throw new Error('не удалось скопировать приложение');
        spawnSync('xattr', ['-cr', path.join(dir, MAC_TG_APP)]);
      } finally {
        spawnSync('hdiutil', ['detach', mnt, '-force']);
        fs.rmSync(mnt, { recursive: true, force: true });
      }
    },
    valid: (dir) => MAC ? fs.existsSync(path.join(dir, MAC_TG_APP, 'Contents', 'MacOS', 'TgWsProxy')) : LINUX ? fs.existsSync(path.join(dir, 'TgWsProxy')) : fs.existsSync(path.join(dir, 'TgWsProxy.exe')),
  },
};

// Чистый JS-разбор zip (Linux: там GNU tar не умеет zip, а unzip может отсутствовать)
function unzipNode(file, dest) {
  const buf = fs.readFileSync(file);
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('не удалось распаковать архив');
  const count = buf.readUInt16LE(e + 10); let off = buf.readUInt32LE(e + 16);
  if (count === 0xFFFF || off === 0xFFFFFFFF) throw new Error('не удалось распаковать архив');
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error('не удалось распаковать архив');
    const method = buf.readUInt16LE(off + 10), csize = buf.readUInt32LE(off + 20), nl = buf.readUInt16LE(off + 28), el = buf.readUInt16LE(off + 30), cl = buf.readUInt16LE(off + 32);
    const lo = buf.readUInt32LE(off + 42), name = buf.toString('utf8', off + 46, off + 46 + nl);
    const lnl = buf.readUInt16LE(lo + 26), lel = buf.readUInt16LE(lo + 28), ds = lo + 30 + lnl + lel;
    const raw = buf.subarray(ds, ds + csize);
    if (name && !name.includes('\0') && !name.split('/').includes('..') && !name.startsWith('/')) {
      const target = path.join(dest, name);
      if (name.endsWith('/')) fs.mkdirSync(target, { recursive: true });
      else {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, method === 8 ? zlib.inflateRawSync(raw) : raw);
      }
    }
    off += 46 + nl + el + cl;
  }
}

// Распаковка zip: tar (есть в Windows 10+), запасной вариант — PowerShell; Linux — чистый JS
function unzipWin(file, dest) {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  if (process.platform === 'linux') {
    unzipNode(file, dest);
    if (!fs.readdirSync(dest).length) throw new Error('не удалось распаковать архив');
    return;
  }
  let r = spawnSync('tar', ['-xf', file, '-C', dest], { windowsHide: true });
  if (r.status !== 0 || !fs.readdirSync(dest).length) {
    r = spawnSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${file.replace(/'/g, "''")}' -DestinationPath '${dest.replace(/'/g, "''")}' -Force`], { windowsHide: true });
  }
  if (!fs.readdirSync(dest).length) throw new Error('не удалось распаковать архив');
}

function findFile(dir, re) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const f = findFile(p, re); if (f) return f; }
    else if (re.test(e.name)) return p;
  }
  return null;
}

// Сетевая ошибка (можно попробовать через VPN) или другая
const isNetError = (e) => /fetch failed|ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|timeout|aborted|network|socket|TLS|certificate|HTTP 403|HTTP 429|HTTP 5\d\d|ERR_/i.test(String(e && (e.message + ' ' + (e.cause?.code || '')))) ;

class Components extends EventEmitter {
  constructor({ dataDir, enginesDir, unzip = unzipWin, bundled = {} }) {
    super();
    this.bundledDirs = bundled;              // свои папки встроенных компонентов (macOS без сборки)
    this.root = path.join(dataDir, 'components');
    this.enginesDir = enginesDir;
    this.stateFile = path.join(this.root, 'state.json');
    this.h = { unzip, findFile };
    this.state = this._load();
    try { this.bundledVersions = JSON.parse(fs.readFileSync(path.join(enginesDir, 'versions.json'), 'utf8')); }
    catch { this.bundledVersions = {}; }
  }

  _load() { try { return JSON.parse(fs.readFileSync(this.stateFile, 'utf8')); } catch { return {}; } }
  _save() { fs.mkdirSync(this.root, { recursive: true }); fs.writeFileSync(this.stateFile, JSON.stringify(this.state, null, 2)); }

  // Текущая папка компонента: обновлённая (если есть и рабочая) или встроенная
  dir(name) {
    const s = this.state[name];
    if (s && s.dir && DEFS[name].valid(s.dir)) return s.dir;
    return this.bundledDirs[name] || DEFS[name].bundled(this.enginesDir);
  }
  version(name) {
    const s = this.state[name];
    if (s && s.dir && DEFS[name].valid(s.dir)) return s.version;
    return this.bundledVersions[name] || '—';
  }
  isFresh(name) { return !!this.state[name]?.fresh; }

  // Новая версия успешно запустилась
  markGood(name) {
    const s = this.state[name];
    if (s && s.fresh) { s.fresh = false; this._save(); this._cleanup(name); }
  }

  // Новая версия не работает — вернуться на прошлую и больше эту версию не ставить
  rollback(name) {
    const s = this.state[name];
    if (!s) return false;
    const bad = s.version;
    const prev = s.prev && DEFS[name].valid(s.prev.dir) ? s.prev : null;
    this.state[name] = prev ? { ...prev, fresh: false, bad: [...(s.bad || []), bad] } : { bad: [...(s.bad || []), bad] };
    this._save();
    this.emit('log', { level: 'warn', msg: `${DEFS[name].title}: версия ${bad} не запустилась — вернул ${prev ? prev.version : 'встроенную'}` });
    return true;
  }

  _cleanup(name) {
    const keep = new Set([this.state[name]?.dir, this.state[name]?.prev?.dir].filter(Boolean));
    const base = path.join(this.root, name);
    try { for (const d of fs.readdirSync(base)) { const p = path.join(base, d); if (!keep.has(p)) fs.rmSync(p, { recursive: true, force: true }); } } catch {}
  }

  // Последний релиз на GitHub
  async latest(name, fetchFn) {
    const d = DEFS[name];
    const r = await fetchFn(`https://api.github.com/repos/${d.repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'FoxyNet' },
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const tag = j.tag_name;
    const want = d.asset(tag);
    const a = (j.assets || []).find(x => x.name === want);
    if (!tag || !a) throw new Error(`в релизе ${tag || '?'} нет файла ${want}`);
    return { tag, url: a.browser_download_url, size: a.size || 0, sha256: (a.digest || '').startsWith('sha256:') ? a.digest.slice(7) : null };
  }

  async _download(url, dest, fetchFn, onProgress, expected) {
    const r = await fetchFn(url, { redirect: 'follow', headers: { 'User-Agent': 'FoxyNet' }, signal: AbortSignal.timeout(600000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const total = Number(r.headers.get('content-length')) || expected.size || 0;
    const hash = crypto.createHash('sha256');
    const out = fs.createWriteStream(dest);
    let got = 0;
    try {
      for await (const chunk of r.body) {
        const b = Buffer.from(chunk);
        got += b.length; hash.update(b);
        if (!out.write(b)) await new Promise(res => out.once('drain', res));
        onProgress(got, total);
      }
      await new Promise((res, rej) => out.end(e => (e ? rej(e) : res())));
    } catch (e) { out.destroy(); throw e; }
    if (expected.size && got !== expected.size) throw new Error('файл скачался не полностью');
    if (expected.sha256 && hash.digest('hex') !== expected.sha256.toLowerCase()) throw new Error('контрольная сумма не совпала');
  }

  // Проверить и поставить новую версию. → { name, status: 'updated'|'current'|'failed', version, error, net }
  async update(name, fetchFn, onProgress = () => {}) {
    const d = DEFS[name];
    let info;
    try { info = await this.latest(name, fetchFn); }
    catch (e) { return { name, status: 'failed', error: e.message, net: isNetError(e) }; }
    const cur = this.version(name);
    if (info.tag === cur || (this.state[name]?.bad || []).includes(info.tag)) return { name, status: 'current', version: cur };
    const base = path.join(this.root, name);
    const dir = path.join(base, info.tag.replace(/[^\w.-]/g, '_'));
    const file = path.join(base, 'download.tmp');
    try {
      fs.mkdirSync(base, { recursive: true });
      fs.rmSync(dir, { recursive: true, force: true });
      this.emit('log', { level: 'info', msg: `${d.title}: скачиваю ${info.tag}…` });
      await this._download(info.url, file, fetchFn, (g, t) => onProgress(name, g, t), info);
      await d.install(file, dir, this.h);
      if (!d.valid(dir)) throw new Error('новая версия неполная');
      const prevDir = this.state[name]?.dir;
      this.state[name] = {
        version: info.tag, dir, fresh: true, updated: Date.now(), bad: this.state[name]?.bad || [],
        prev: prevDir && DEFS[name].valid(prevDir) ? { version: this.state[name].version, dir: prevDir } : null,
      };
      this._save();
      this.emit('log', { level: 'ok', msg: `${d.title}: установлена версия ${info.tag}` });
      return { name, status: 'updated', version: info.tag, from: cur };
    } catch (e) {
      fs.rmSync(dir, { recursive: true, force: true });
      return { name, status: 'failed', error: e.message, net: isNetError(e) };
    } finally {
      try { fs.unlinkSync(file); } catch {}
      fs.rmSync(dir + '.unpack', { recursive: true, force: true });
    }
  }

  info() {
    return Object.fromEntries(Object.keys(DEFS).map(n => [n, {
      title: DEFS[n].title, version: this.version(n), fresh: this.isFresh(n), updated: this.state[n]?.updated || null,
    }]));
  }
}

// Компоненты, которые обновляются. На Mac/Linux от zapret берутся только списки сайтов, сам tpws встроен в программу
// (готовый tpws из релизов zapret на новых macOS падает, поэтому он собирается вместе с FoxyNet).
const PLATFORM_COMPONENTS = ['mihomo', 'zapret', 'tgws'];

module.exports = { Components, DEFS, PLATFORM_COMPONENTS, MAC_TG_APP, isNetError, unzipWin, findFile };
