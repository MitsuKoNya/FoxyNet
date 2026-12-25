# FoxyNet

Минималистичный чёрно-белый VPN-клиент для **Windows, macOS, Linux (Ubuntu), Android и Android TV**.

Свои ключи и подписки (AmneziaWG, WireGuard, VLESS, VMess, Trojan, Shadowsocks, Hysteria 2, TUIC), маршрутизация сайтов, обход DPI (zapret на ПК, ByeDPI на Android), раздельный VPN по приложениям на Android и автообновление через GitHub Releases.

## Скачать

Готовые сборки — в разделе **[Releases](https://github.com/MitsuKoNya/FoxyNet/releases/latest)**:

| Платформа | Файл |
|---|---|
| Windows | `FoxyNet-Setup-<версия>.exe` |
| macOS (Apple Silicon) | `FoxyNet-<версия>-arm64-mac.zip` |
| Linux (Ubuntu x64) | `FoxyNet-<версия>-linux-x64.tar.gz` |
| Android (телефон) | `FoxyNet-<версия>-phone.apk` |
| Android TV | `FoxyNet-<версия>-tv.apk` |

- **Windows** — запустить установщик (нужны права администратора для VPN и обхода DPI).
- **macOS** — распаковать архив и открыть «Install FoxyNet.command» (если macOS блокирует — правый клик → «Открыть»).
- **Linux (Ubuntu)** — распаковать архив и запустить `bash "Install FoxyNet.sh"` (установится в `~/.local/opt/FoxyNet` и меню приложений; для VPN/DPI Ubuntu один раз спросит пароль администратора).
- **Android / Android TV** — установить APK, разрешить установку из неизвестных источников.

## Возможности

- **Режимы OFF / VPN / DPI.** VPN поднимает TUN через mihomo (в Windows, macOS и Linux — системный TUN, на Android — `VpnService` + libmihomo).
- **Профили и подписки.** Ссылки `vpn://` (Amnezia), `.conf`, VLESS, VMess, Trojan, Shadowsocks, Hysteria 2, TUIC, WireGuard, ссылки на подписки и файлы Clash/sing-box/Xray.
- **Маршруты.** Весь трафик · кроме российских · только заблокированные · только выбранные · все, кроме выбранных. Свои сайты (домены, IP, подсети) и приложения.
- **Обход DPI.** На Windows — zapret (winws/winws2) и автоподбор стратегий. На macOS и Linux — tpws через туннель mihomo. На Android — ByeDPI (локальный SOCKS5 + TUN mihomo), стратегии Disorder / Split / Fake / OOB.
- **Раздельный VPN на Android.** Режимы «только выбранные приложения через VPN» и «все, кроме выбранных» (`VpnService.addAllowedApplication` / `addDisallowedApplication`).
- **Автообновление.** Приложение и движки проверяют GitHub Releases (по умолчанию выключено, включается в «Настройках»). Windows, macOS и Linux скачивают и устанавливают обновление, Android — APK через системный установщик.
- **Локальные списки на Android.** Домены и IP российских/заблокированных ресурсов встроены в APK, поэтому VPN на Android запускается без дозагрузки GeoIP/GeoSite.

## Структура репозитория

```
FoxyNet/
├─ desktop/   исходники и скрипты сборки для Windows, macOS и Linux (Electron)
├─ android/   исходники Android-приложения (Java, WebView UI, libmihomo, libbyedpi)
├─ promo/     промо-материалы (RU/EN, 16:9 и квадрат) и шаблон для рендера
└─ docs/      статический лендинг для GitHub Pages (RU/EN)
```

## Сборка

### Windows

```bat
cd desktop
build-windows.bat
```

Результат — `desktop\app\dist\FoxyNet-Setup-<версия>.exe`.

### macOS

```bash
cd desktop
./build-macos.command
```

Результат — `desktop/app/dist-mac/FoxyNet-<версия>-arm64-mac.zip`.

### Linux (Ubuntu x64)

```bash
cd desktop
./build-linux.command
```

Результат — `desktop/app/dist-linux/FoxyNet-<версия>-linux-x64.tar.gz`.
Внутри архив `FoxyNet/` и установщик `Install FoxyNet.sh`.

### Android

```bash
cd android
export JAVA_HOME=/path/to/jdk-17
export ANDROID_HOME=/path/to/Android/sdk
./gradlew assemblePhoneRelease assembleTvRelease
```

APK появятся в `android/app/build/outputs/apk/phone/release/` и `android/app/build/outputs/apk/tv/release/`.
Скрипт `android/build-apk.command` собирает оба APK и копирует их в `android/dist/`.

## Релизы и автообновление

Версия хранится в `desktop/app/package.json` и `android/app/build.gradle` (`versionName`).
Чтобы автообновление увидело новую версию, создайте GitHub Release с тегом `v<версия>` и прикрепите файлы с именами:

- `FoxyNet-Setup-<версия>.exe`
- `FoxyNet-<версия>-arm64-mac.zip`
- `FoxyNet-<версия>-linux-x64.tar.gz`
- `FoxyNet-<версия>-phone.apk`
- `FoxyNet-<версия>-tv.apk`

## Лицензия и авторство

Исходный код FoxyNet распространяется под **GNU General Public License v3.0** (файл [`LICENSE`](LICENSE)).
При использовании, изменении или распространении кода сохраняйте уведомление об авторстве
(© 2026 MitsuKoNya, https://github.com/MitsuKoNya/FoxyNet) и ссылку на оригинальный репозиторий;
производные работы должны распространяться под той же лицензией GPL-3.0.

Используемые сторонние компоненты (mihomo, ByeDPI, zapret, TG WS Proxy, Manrope и др.)
распространяются под своими лицензиями — см. [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md), [`NOTICE`](NOTICE).

## Лицензии и благодарности

- [mihomo](https://github.com/MetaCubeX/mihomo) и [libmihomo](https://github.com/oviron/libmihomo) — VPN-ядро.
- [ByeDPI](https://github.com/hufrea/byedpi) / [ByeDPIAndroid](https://github.com/dovecoteescapee/ByeDPIAndroid) — обход DPI на Android (лицензия в `android/BYEDPI-LICENSE.txt`).
- [runetfreedom/russia-v2ray-rules-dat](https://github.com/runetfreedom/russia-v2ray-rules-dat) — списки доменов и IP РФ/блокировок.
- Шрифт [Manrope](https://github.com/sharanda/manrope) (SIL OFL).
