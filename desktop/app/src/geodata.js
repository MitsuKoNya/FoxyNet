'use strict';

// Списки сайтов и IP для режимов «Кроме российских» и «Только заблокированные».
// Источник: runetfreedom/russia-v2ray-rules-dat (обновляется каждые 6 часов).

const fs = require('fs');
const path = require('path');

const FILES = [
  { name: 'GeoSite.dat', urls: [
    'https://github.com/runetfreedom/russia-v2ray-rules-dat/releases/latest/download/geosite.dat',
    'https://raw.githubusercontent.com/runetfreedom/russia-v2ray-rules-dat/release/geosite.dat',
  ] },
  { name: 'GeoIP.dat', urls: [
    'https://github.com/runetfreedom/russia-v2ray-rules-dat/releases/latest/download/geoip.dat',
    'https://raw.githubusercontent.com/runetfreedom/russia-v2ray-rules-dat/release/geoip.dat',
  ] },
];

async function download(url, dest, onProgress, fetchImpl = globalThis.fetch) {
  const r = await fetchImpl(url, { redirect: 'follow', headers: { 'User-Agent': 'FoxyNet' }, signal: AbortSignal.timeout(180000) });
  if (r.status !== 200) throw new Error('HTTP ' + r.status);
  const total = Number(r.headers.get('content-length')) || 0;
  const tmp = dest + '.part';
  const out = fs.createWriteStream(tmp);
  let got = 0;
  try {
    for await (const chunk of r.body) {
      got += chunk.length;
      if (!out.write(chunk)) await new Promise(res => out.once('drain', res));
      onProgress(got, total);
    }
    await new Promise((res, rej) => out.end(e => (e ? rej(e) : res())));
  } catch (e) { out.destroy(); try { fs.unlinkSync(tmp); } catch {} throw e; }
  if (got < 1024 || (total && got !== total)) { try { fs.unlinkSync(tmp); } catch {} throw new Error('файл скачался не полностью'); }
  fs.renameSync(tmp, dest);
}

// Скачать, если нет или старше maxAgeHours. Старые файлы остаются, если сеть недоступна.
async function ensureGeo(dir, { onProgress = () => {}, maxAgeHours = 24, force = false, fetchImpl } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const result = [];
  for (const f of FILES) {
    const dest = path.join(dir, f.name);
    let fresh = false;
    try { fresh = !force && (Date.now() - fs.statSync(dest).mtimeMs) < maxAgeHours * 3600e3; } catch {}
    if (fresh) { result.push({ name: f.name, status: 'fresh' }); continue; }
    let err = null;
    for (const url of f.urls) {
      try { await download(url, dest, (g, t) => onProgress(f.name, g, t), fetchImpl); err = null; break; }
      catch (e) { err = e; }
    }
    if (err) {
      if (fs.existsSync(dest)) { result.push({ name: f.name, status: 'stale' }); continue; }
      throw new Error(`Не удалось скачать списки ${f.name}: ${err.message}`);
    }
    result.push({ name: f.name, status: 'updated' });
  }
  return result;
}

function geoInfo(dir) {
  try {
    const st = fs.statSync(path.join(dir, 'GeoSite.dat'));
    return { updated: st.mtimeMs, size: st.size + fs.statSync(path.join(dir, 'GeoIP.dat')).size };
  } catch { return null; }
}

module.exports = { ensureGeo, geoInfo, FILES };
