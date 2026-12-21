'use strict';

// Раздача Wi-Fi «FoxyNet» через «Мобильный хот-спот» Windows 10/11 (WinRT NetworkOperatorTetheringManager).
// Клиенты хот-спота выходят в интернет через этот ПК, а значит — через VPN, если он включён.

const { spawn } = require('child_process');

function runPS(script, timeoutMs = 30000) {
  return new Promise((resolve) => {
    const enc = Buffer.from(script, 'utf16le').toString('base64');
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc], { windowsHide: true });
    const chunks = [], errs = [];
    const t = setTimeout(() => { try { p.kill(); } catch {} resolve({ ok: false, error: 'Windows не ответила вовремя' }); }, timeoutMs);
    p.stdout.on('data', d => chunks.push(d));
    p.stderr.on('data', d => errs.push(d));
    p.on('error', (e) => { clearTimeout(t); resolve({ ok: false, error: e.message }); });
    p.on('exit', () => {
      clearTimeout(t);
      const out = Buffer.concat(chunks).toString('utf8'), err = Buffer.concat(errs).toString('utf8');
      const line = out.split(/\r?\n/).reverse().find(l => l.trim().startsWith('{'));
      if (!line) return resolve({ ok: false, error: (err || out || 'нет ответа').trim().split('\n')[0] });
      try { resolve(JSON.parse(line)); } catch { resolve({ ok: false, error: 'неверный ответ Windows' }); }
    });
  });
}

const PRELUDE = String.raw`
# вывод в UTF-8, иначе русские названия адаптеров превращаются в «кракозябры»
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGen = ([System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1' })[0]
$asTaskAct = ([System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and !$_.IsGenericMethod -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
function Await($op, $type) { $t = $asTaskGen.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
function AwaitAct($op) { $t = $asTaskAct.Invoke($null, @($op)); $t.Wait(-1) | Out-Null }
[void][Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType = WindowsRuntime]
[void][Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager, Windows.Networking.NetworkOperators, ContentType = WindowsRuntime]
[void][Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult, Windows.Networking.NetworkOperators, ContentType = WindowsRuntime]
function Get-Wifi { @(Get-NetAdapter -Physical -ErrorAction SilentlyContinue | ? { $_.NdisPhysicalMedium -eq 9 -or $_.PhysicalMediaType -match '802\.11' -or $_.InterfaceDescription -match 'Wi-?Fi|Wireless|WLAN|802\.11' }) }
# Профиль подключения для раздачи: настоящий интернет — физический Ethernet/Wi-Fi.
# Нельзя раздавать с адаптера VPN (wintun): Windows включает точку, но не выдаёт клиентам IP.
function Test-Physical($p) {
  $na = $p.NetworkAdapter
  if ($na -eq $null) { return $false }
  if (@(6, 71) -notcontains [int]$na.IanaInterfaceType) { return $false }
  $g = '{' + $na.NetworkAdapterId.ToString() + '}'
  $a = Get-NetAdapter -ErrorAction SilentlyContinue | ? { $_.InterfaceGuid -eq $g } | Select-Object -First 1
  if ($a -ne $null -and ($a.Name + ' ' + $a.InterfaceDescription) -match 'FoxyNet|foxynet|mihomo|wintun|WireGuard|TAP|Hyper-V|VirtualBox|VMware|Wi-Fi Direct') { return $false }
  return $true
}
function Ensure-ICS {
  # без службы «Общий доступ к подключению к Интернету» точка не раздаёт адреса (DHCP)
  try { $s = Get-Service SharedAccess -ErrorAction Stop; if ($s.StartType -eq 'Disabled') { Set-Service SharedAccess -StartupType Manual }; if ($s.Status -ne 'Running') { Start-Service SharedAccess } } catch {}
}
function Get-Manager {
  $all = [Windows.Networking.Connectivity.NetworkInformation]::GetConnectionProfiles()
  $cands = @([Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()) + @($all)
  foreach ($p in $cands) {
    if ($p -eq $null) { continue }
    if ($p.ProfileName -match 'FoxyNet|foxynet|mihomo|Meta|wintun') { continue }
    if (-not (Test-Physical $p)) { continue }
    $lvl = $p.GetNetworkConnectivityLevel()
    if ($lvl -ne 'InternetAccess' -and $lvl -ne 'ConstrainedInternetAccess') { continue }
    try {
      $cap = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::GetTetheringCapabilityFromConnectionProfile($p)
      if ($cap -ne 'Enabled') { continue }
      $g = '{' + $p.NetworkAdapter.NetworkAdapterId.ToString() + '}'
      $script:PubName = (Get-NetAdapter -ErrorAction SilentlyContinue | ? { $_.InterfaceGuid -eq $g } | Select-Object -First 1).Name
      return [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::CreateFromConnectionProfile($p)
    } catch { continue }
  }
  return $null
}
# Общий доступ (ICS) должен идти с настоящего подключения, а не с туннеля FoxyNet/VPN.
# Если Windows привязала раздачу к другому адаптеру — клиенты бесконечно «получают IP».
# Проверка: общий доступ включён и для интернета (публичный), и для точки доступа (частный).
function Test-ICS {
  try {
    $ns = New-Object -ComObject HNetCfg.HNetShare
    $pub = $false; $priv = $false
    foreach ($c in @($ns.EnumEveryConnection)) {
      $g = $ns.INetSharingConfigurationForINetConnection.Invoke($c)
      if ($g.SharingEnabled -and $g.SharingConnectionType -eq 0) { $pub = $true }
      if ($g.SharingEnabled -and $g.SharingConnectionType -eq 1) { $priv = $true }
    }
    return ($pub -and $priv)
  } catch { return $true }
}
function Out-J($o) { $o | ConvertTo-Json -Compress -Depth 4 }
`;

async function status() {
  if (process.platform !== 'win32') return { ok: true, available: false, reason: 'Только Windows' };
  return runPS(PRELUDE + String.raw`
try {
  $wifi = Get-Wifi
  if ($wifi.Count -eq 0) { Out-J @{ ok = $true; available = $false; reason = 'На этом компьютере нет модуля Wi-Fi' }; exit }
  $m = Get-Manager
  if ($m -eq $null) { Out-J @{ ok = $true; available = $false; reason = 'Windows не разрешает раздачу с текущего подключения к интернету' }; exit }
  $cfg = $m.GetCurrentAccessPointConfiguration()
  Out-J @{ ok = $true; available = $true; on = ($m.TetheringOperationalState -eq 'On'); clients = $m.ClientCount; max = $m.MaxClientCount; ssid = $cfg.Ssid; adapter = $wifi[0].Name }
} catch { Out-J @{ ok = $false; error = $_.Exception.Message } }`);
}

async function start({ ssid = 'FoxyNet', password }) {
  if (!/^[\x20-\x7e]{8,63}$/.test(password || '')) return { ok: false, error: 'Пароль Wi-Fi: от 8 до 63 латинских символов' };
  const pw = password.replace(/'/g, "''");
  const id = ssid.replace(/'/g, "''");
  return runPS(PRELUDE + String.raw`
try {
  if ((Get-Wifi).Count -eq 0) { Out-J @{ ok = $false; error = 'На этом компьютере нет модуля Wi-Fi' }; exit }
  $m = Get-Manager
  if ($m -eq $null) { Out-J @{ ok = $false; error = 'Windows не разрешает раздачу с текущего подключения к интернету' }; exit }
  Ensure-ICS
  $cfg = $m.GetCurrentAccessPointConfiguration()
  $cfg.Ssid = '${id}'
  $cfg.Passphrase = '${pw}'
  AwaitAct ($m.ConfigureAccessPointAsync($cfg))
  if ($m.TetheringOperationalState -eq 'On') { $null = Await ($m.StopTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult]); Start-Sleep -Seconds 1 }
  $r = Await ($m.StartTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult])
  if ($r.Status -ne 'Success') { Out-J @{ ok = $false; error = ('Windows: ' + $r.Status + ' ' + $r.AdditionalErrorMessage) }; exit }
  Start-Sleep -Seconds 4
  $fix = 'общий доступ в порядке'
  if (-not (Test-ICS)) {
    # Windows включила точку, но не настроила общий доступ (клиенты бесконечно «получают IP»):
    # перезапускаем службу ICS и точку доступа
    $null = Await ($m.StopTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult])
    Start-Sleep -Seconds 2
    try { Restart-Service SharedAccess -Force -ErrorAction Stop } catch { try { Start-Service SharedAccess } catch {} }
    Start-Sleep -Seconds 3
    $r = Await ($m.StartTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult])
    if ($r.Status -ne 'Success') { Out-J @{ ok = $false; error = ('Windows: ' + $r.Status + ' ' + $r.AdditionalErrorMessage) }; exit }
    Start-Sleep -Seconds 4
    $fix = if (Test-ICS) { 'служба общего доступа перезапущена — теперь в порядке' } else { 'общий доступ Windows (ICS) так и не включился — проверьте его в параметрах Windows' }
  }
  Out-J @{ ok = $true; on = $true; via = $script:PubName; ics = $fix }
} catch { Out-J @{ ok = $false; error = $_.Exception.Message } }`, 60000);
}

async function stop() {
  if (process.platform !== 'win32') return { ok: true };
  return runPS(PRELUDE + String.raw`
try {
  $m = Get-Manager
  if ($m -ne $null -and $m.TetheringOperationalState -eq 'On') {
    $r = Await ($m.StopTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult])
  }
  Out-J @{ ok = $true; on = $false }
} catch { Out-J @{ ok = $false; error = $_.Exception.Message } }`);
}

module.exports = { status, start, stop, runPS };
