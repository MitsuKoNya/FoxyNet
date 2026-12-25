'use strict';

// Автообновление самого приложения FoxyNet через GitHub Releases.
// Windows: скачивает FoxyNet-Setup-<версия>.exe и запускает тихую установку (/S).
// macOS: скачивает FoxyNet-<версия>-arm64-mac.zip, распаковывает и заменяет FoxyNet.app.
// Linux: скачивает FoxyNet-<версия>-linux-x64.tar.gz, распаковывает и заменяет папку приложения.

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const { GITHUB_REPO, GITHUB_API_LATEST } = require('./github');

function parseVer(v) {
  return String(v || '').trim().replace(/^v/i, '').split(/[.\-+\s]/).slice(0, 3).map(x => parseInt(x, 10) || 0);
}
function isNewer(a, b) {
  const x = parseVer(a), y = parseVer(b);
  for (let i = 0; i < 3; i++) {
    if (x[i] !== y[i]) return x[i] > y[i];
  }
  return false;
}
const isNetError = (e) => /fetch failed|ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|timeout|aborted|network|socket|TLS|certificate|HTTP (403|429|5\d\d)|ERR_/i
  .test(String(e && (e.message + ' ' + (e.cause?.code || ''))));

class AppUpdate extends EventEmitter {
  constructor({ currentVersion, dataDir }) {
    super();
    this.currentVersion = currentVersion;
    this.dataDir = dataDir;
  }

  _asset(assets) {
    const list = assets || [];
    if (process.platform === 'win32') return list.find(a => /^FoxyNet-Setup-.*\.exe$/i.test(a.name));
    if (process.platform === 'darwin') return list.find(a => /^FoxyNet-.*\.zip$/i.test(a.name) && /mac/i.test(a.name));
    if (process.platform === 'linux') return list.find(a => /^FoxyNet-.*-linux-x64\.tar\.gz$/i.test(a.name));
    return null;
  }

  async check(fetchFn = fetch) {
    const r = await fetchFn(GITHUB_API_LATEST, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'FoxyNet/' + this.currentVersion },
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const tag = j.tag_name || '';
    const version = tag.replace(/^v/i, '');
    if (!version) throw new Error('В релизе не указана версия');
    const asset = this._asset(j.assets);
    const res = {
      status: isNewer(version, this.currentVersion) ? 'available' : 'current',
      version, current: this.currentVersion, repo: GITHUB_REPO,
      asset: asset ? {
        name: asset.name,
        url: asset.browser_download_url,
        size: asset.size || 0,
        sha256: (asset.digest || '').startsWith('sha256:') ? asset.digest.slice(7) : null,
      } : null,
      notes: j.body || '',
    };
    if (!asset) res.asset = null;
    return res;
  }

  async download(asset, fetchFn = fetch, onProgress = () => {}) {
    const dir = path.join(this.dataDir, 'updates');
    fs.mkdirSync(dir, { recursive: true });
    const safe = asset.name.replace(/[^\w.\-]/g, '_');
    const dest = path.join(dir, safe);
    fs.rmSync(dest, { force: true });
    const r = await fetchFn(asset.url, { redirect: 'follow', headers: { 'User-Agent': 'FoxyNet/' + this.currentVersion }, signal: AbortSignal.timeout(900000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const total = Number(r.headers.get('content-length')) || asset.size || 0;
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
      await new Promise((res, rej) => out.end(e => e ? rej(e) : res()));
    } catch (e) { out.destroy(); fs.rmSync(dest, { force: true }); throw e; }
    if (asset.size && got !== asset.size) { fs.rmSync(dest, { force: true }); throw new Error('файл обновления скачался не полностью'); }
    if (asset.sha256 && hash.digest('hex') !== asset.sha256.toLowerCase()) { fs.rmSync(dest, { force: true }); throw new Error('контрольная сумма обновления не совпала'); }
    return dest;
  }

  install(file, app) {
    if (process.platform === 'win32') {
      spawn(file, ['/S'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      setTimeout(() => { app.quit(); }, 900);
      return;
    }
    if (process.platform === 'linux') {
      const appDir = path.dirname(process.execPath);
      try { fs.accessSync(path.dirname(appDir), fs.constants.W_OK); } catch { throw new Error('Нет прав на обновление — установите FoxyNet через Install FoxyNet.sh в домашнюю папку'); }
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'foxynet-update-'));
      const script = path.join(tmp, 'update.sh');
      const q = (v) => "'" + String(v).replace(/'/g, "'\\''") + "'";
      const sh = `#!/bin/bash
sleep 2
WORK=${q(tmp)}/work
mkdir -p "$WORK" || exit 1
tar -xzf ${q(file)} -C "$WORK" || exit 1
NEW="$WORK/FoxyNet"
[ -x "$NEW/FoxyNet" ] || NEW="$(dirname "$(find "$WORK" -maxdepth 3 -type f -name FoxyNet | head -1)")"
[ -x "$NEW/FoxyNet" ] || exit 1
OLD=${q(appDir)}
BACKUP="${OLD}.old.$$"
mv "$OLD" "$BACKUP" || exit 1
if mv "$NEW" "$OLD"; then
  rm -rf "$BACKUP" "$WORK"
  cd / && nohup "$OLD/FoxyNet" >/dev/null 2>&1 &
else
  mv "$BACKUP" "$OLD"
  exit 1
fi
`;
      fs.writeFileSync(script, sh, { mode: 0o755 });
      spawn('/bin/bash', [script], { detached: true, stdio: 'ignore' }).unref();
      setTimeout(() => { app.quit(); }, 500);
      return;
    }
    if (process.platform === 'darwin') {
      const appPath = path.resolve(process.execPath, '..', '..', '..');
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'foxynet-update-'));
      const script = path.join(tmp, 'update.sh');
      const sh = `#!/bin/bash
sleep 2
WORK="$(mktemp -d)"
ditto -x -k ${JSON.stringify(file)} "$WORK" || exit 1
NEW="$(find "$WORK" -maxdepth 2 -name 'FoxyNet.app' -type d | head -1)"
[ -n "$NEW" ] || exit 1
rm -rf ${JSON.stringify(appPath)}
ditto "$NEW" ${JSON.stringify(appPath)} || exit 1
xattr -cr ${JSON.stringify(appPath)}
codesign --force --deep --sign - ${JSON.stringify(appPath)} || true
open ${JSON.stringify(appPath)}
`;
      fs.writeFileSync(script, sh, { mode: 0o755 });
      spawn('/bin/bash', [script], { detached: true, stdio: 'ignore' }).unref();
      setTimeout(() => { app.quit(); }, 500);
      return;
    }
    throw new Error('Автообновление не поддерживается на этой системе');
  }
}

module.exports = { AppUpdate, isNewer, parseVer, isNetError };
