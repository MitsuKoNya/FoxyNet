$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$out = Join-Path $PSScriptRoot 'diag-hotspot.txt'
function S($t) { "`n===== $t =====" }
& {
  S 'Время'; Get-Date
  S 'Службы'; Get-Service SharedAccess, icssvc, WlanSvc, BFE, mpssvc -ErrorAction SilentlyContinue | ft Name, Status, StartType -AutoSize | Out-String -Width 200
  S 'Адаптеры'; Get-NetAdapter -IncludeHidden | ft Name, InterfaceDescription, Status, MacAddress, ifIndex -AutoSize | Out-String -Width 250
  S 'IPv4'; Get-NetIPAddress -AddressFamily IPv4 | ft InterfaceAlias, IPAddress, PrefixLength, PrefixOrigin -AutoSize | Out-String -Width 200
  S 'Маршруты 0.0.0.0 и 192.168.137'; Get-NetRoute -AddressFamily IPv4 | ? { $_.DestinationPrefix -like '0.0.0.0/*' -or $_.DestinationPrefix -like '128.0.0.0/*' -or $_.DestinationPrefix -like '192.168.137*' } | ft DestinationPrefix, InterfaceAlias, NextHop, RouteMetric -AutoSize | Out-String -Width 200
  S 'Процессы'; Get-Process mihomo*, winws*, TgWsProxy*, AELINK* -ErrorAction SilentlyContinue | ft Name, Id, Path -AutoSize | Out-String -Width 250
  S 'Драйвер Wi-Fi'; netsh wlan show drivers
  S 'Интерфейсы Wi-Fi'; netsh wlan show interfaces
  S 'Брандмауэры'; Get-CimInstance -Namespace root/SecurityCenter2 -ClassName FirewallProduct -ErrorAction SilentlyContinue | select displayName | Out-String
  Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct -ErrorAction SilentlyContinue | select displayName | Out-String
  Get-NetFirewallProfile | ft Name, Enabled, DefaultInboundAction -AutoSize | Out-String
  S 'Хот-спот'
  try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    [void][Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType = WindowsRuntime]
    [void][Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager, Windows.Networking.NetworkOperators, ContentType = WindowsRuntime]
    $ip = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()
    "Интернет-профиль Windows: " + $ip.ProfileName + " / тип " + $ip.NetworkAdapter.IanaInterfaceType + " / " + $ip.NetworkAdapter.NetworkAdapterId
    foreach ($p in [Windows.Networking.Connectivity.NetworkInformation]::GetConnectionProfiles()) {
      $cap = 'n/a'; $st = ''
      try { $cap = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::GetTetheringCapabilityFromConnectionProfile($p) } catch {}
      try { $m = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::CreateFromConnectionProfile($p); $st = "$($m.TetheringOperationalState) клиентов=$($m.ClientCount)" } catch {}
      "профиль: $($p.ProfileName) | тип=$($p.NetworkAdapter.IanaInterfaceType) | $($p.NetworkAdapter.NetworkAdapterId) | связь=$($p.GetNetworkConnectivityLevel()) | раздача=$cap | $st"
    }
  } catch { "ошибка: " + $_.Exception.Message }
  S 'Общий доступ (ICS)'
  try { $ns = New-Object -ComObject HNetCfg.HNetShare; foreach ($c in @($ns.EnumEveryConnection)) { $pr = $ns.NetConnectionProps.Invoke($c); $cf = $ns.INetSharingConfigurationForINetConnection.Invoke($c); '{0} | {1} | общий={2} тип={3}' -f $pr.Name, $pr.DeviceName, $cf.SharingEnabled, $cf.SharingConnectionType } } catch { 'ошибка ICS: ' + $_.Exception.Message }
  S 'Журнал: ICS / хот-спот (последние 30)'
  Get-WinEvent -FilterHashtable @{ LogName = 'System'; StartTime = (Get-Date).AddHours(-3) } -ErrorAction SilentlyContinue |
    ? { $_.ProviderName -match 'SharedAccess|icssvc|Tethering|Dhcp|WLAN|Wcmsvc' } | select -First 30 |
    ft TimeCreated, ProviderName, Id, Message -Wrap | Out-String -Width 250
  Get-WinEvent -LogName 'Microsoft-Windows-WLAN-AutoConfig/Operational' -MaxEvents 15 -ErrorAction SilentlyContinue | ft TimeCreated, Id, Message -Wrap | Out-String -Width 250
  S 'Настройки AELINK (без паролей)'
  $f = Get-ChildItem $env:APPDATA -Directory -Filter 'aelink*' -ErrorAction SilentlyContinue | % { Join-Path $_.FullName 'settings.json' } | ? { Test-Path $_ } | select -First 1
  if (-not $f) { $f = 'settings.json' }
  if (Test-Path $f) { (Get-Content $f -Raw) -replace '"(password|wifiPassword)"\s*:\s*"[^"]*"', '"$1":"***"' } else { 'нет файла ' + $f }
} *>&1 | Out-File -FilePath $out -Encoding utf8
"Готово: $out"
