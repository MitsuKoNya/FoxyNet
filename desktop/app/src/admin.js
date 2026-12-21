'use strict';

// Права администратора Windows (нужны драйверам wintun и WinDivert) и автозапуск через Планировщик.

const { spawnSync, spawn } = require('child_process');

function isAdmin() {
  if (process.platform !== 'win32') return true;
  // «net session» работает только с правами администратора
  return spawnSync('net', ['session'], { windowsHide: true, stdio: 'ignore' }).status === 0;
}

const psQuote = (s) => "'" + String(s).replace(/'/g, "''") + "'";

// Перезапуск с запросом прав (окно UAC). exe и args — текущий процесс.
function relaunchAsAdmin(exe, args) {
  const argList = args.length ? ' -ArgumentList ' + args.map(a => psQuote('"' + a + '"')).join(',') : '';
  const cmd = `Start-Process -FilePath ${psQuote(exe)}${argList} -Verb RunAs`;
  const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', cmd], { windowsHide: true });
  return r.status === 0; // не 0 — пользователь нажал «Нет»
}

// Автозапуск с правами администратора: обычный автозапуск Windows не умеет поднимать права
const TASK = 'FOXYNET';
const LEGACY_TASK = 'AELINK'; // задача старых версий, удаляем при изменении автозапуска
function autostartGet() {
  if (process.platform !== 'win32') return false;
  return spawnSync('schtasks', ['/Query', '/TN', TASK], { windowsHide: true, stdio: 'ignore' }).status === 0;
}
function autostartSet(on, exe, args) {
  if (process.platform !== 'win32') return false;
  if (!on) {
    spawnSync('schtasks', ['/Delete', '/F', '/TN', TASK], { windowsHide: true, stdio: 'ignore' });
    spawnSync('schtasks', ['/Delete', '/F', '/TN', LEGACY_TASK], { windowsHide: true, stdio: 'ignore' });
    return autostartGet();
  }
  spawnSync('schtasks', ['/Delete', '/F', '/TN', LEGACY_TASK], { windowsHide: true, stdio: 'ignore' });
  const tr = [exe, ...args].map(a => `"${a}"`).join(' ');
  spawnSync('schtasks', ['/Create', '/F', '/TN', TASK, '/TR', tr, '/SC', 'ONLOGON', '/RL', 'HIGHEST', '/DELAY', '0000:10'], { windowsHide: true, stdio: 'ignore' });
  return autostartGet();
}

// TCP timestamps нужны стратегиям zapret с tcp_ts (flowseal включает их в service.bat)
function enableTcpTimestamps() {
  if (process.platform !== 'win32') return;
  const q = spawnSync('netsh', ['interface', 'tcp', 'show', 'global'], { windowsHide: true, encoding: 'utf8' });
  if (!/timestamps\s*:\s*enabled/i.test(q.stdout || '')) {
    spawnSync('netsh', ['interface', 'tcp', 'set', 'global', 'timestamps=enabled'], { windowsHide: true, stdio: 'ignore' });
  }
}

function killByName(name) {
  if (process.platform !== 'win32') return;
  spawnSync('taskkill', ['/F', '/IM', name], { windowsHide: true, stdio: 'ignore' });
}

function isRunning(name) {
  if (process.platform !== 'win32') return false;
  const r = spawnSync('tasklist', ['/FI', `IMAGENAME eq ${name}`, '/NH'], { windowsHide: true, encoding: 'utf8' });
  return (r.stdout || '').toLowerCase().includes(name.toLowerCase());
}

// Разрешить входящие в брандмауэре Windows (только частные/доменные сети)
function firewallAllow(name, port, protocols = ['TCP', 'UDP']) {
  if (process.platform !== 'win32') return;
  firewallRemove(name);
  for (const pr of protocols) {
    spawnSync('netsh', ['advfirewall', 'firewall', 'add', 'rule', `name=${name}`, 'dir=in', 'action=allow', `protocol=${pr}`, `localport=${port}`, 'profile=private,domain'], { windowsHide: true, stdio: 'ignore' });
  }
}
function firewallRemove(name) {
  if (process.platform !== 'win32') return;
  spawnSync('netsh', ['advfirewall', 'firewall', 'delete', 'rule', `name=${name}`], { windowsHide: true, stdio: 'ignore' });
}

module.exports = { firewallAllow, firewallRemove, isAdmin, relaunchAsAdmin, autostartGet, autostartSet, killByName, isRunning, enableTcpTimestamps, spawn };
