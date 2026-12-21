'use strict';
// Собирает Electron из частей electron-parts/part0..N, проверяет подпись (sha256) и распаковывает.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const app = path.join(__dirname, '..');
const partsDir = path.join(app, 'electron-parts');
const elDir = path.join(app, 'node_modules', 'electron');
const { version } = require(path.join(elDir, 'package.json'));
const name = `electron-v${version}-win32-x64.zip`;
const expected = require(path.join(elDir, 'checksums.json'))[name];

const parts = fs.readdirSync(partsDir).filter(f => /^part\d+$/.test(f)).sort((a, b) => +a.slice(4) - +b.slice(4));
if (!parts.length) { console.error('Нет частей Electron'); process.exit(1); }
const zip = Buffer.concat(parts.map(p => fs.readFileSync(path.join(partsDir, p))));
const hash = crypto.createHash('sha256').update(zip).digest('hex');
if (hash !== expected) { console.error(`Контрольная сумма не совпала (нужен ${name}). Файлы повреждены.`); process.exit(1); }
console.log('  Контрольная сумма совпала:', name);

const zipPath = path.join(app, name);
fs.writeFileSync(zipPath, zip);
const dist = path.join(elDir, 'dist');
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
let r = spawnSync('tar', ['-xf', zipPath, '-C', dist], { stdio: 'inherit' });
if (r.status !== 0 || !fs.existsSync(path.join(dist, 'electron.exe'))) {
  console.log('  tar не справился, распаковываю через PowerShell...');
  r = spawnSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zipPath}' -DestinationPath '${dist}' -Force`], { stdio: 'inherit' });
}
fs.rmSync(zipPath, { force: true });
if (r.status !== 0 || !fs.existsSync(path.join(dist, 'electron.exe'))) {
  console.error('Не удалось распаковать. Проверьте карантин антивируса.'); process.exit(1);
}
const dts = path.join(dist, 'electron.d.ts');
if (fs.existsSync(dts)) fs.renameSync(dts, path.join(elDir, 'electron.d.ts'));
fs.writeFileSync(path.join(elDir, 'path.txt'), 'electron.exe');
fs.rmSync(partsDir, { recursive: true, force: true });
console.log('  Electron установлен.');
