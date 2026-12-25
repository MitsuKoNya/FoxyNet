# Сторонние компоненты и лицензии

FoxyNet использует и распространяет следующие сторонние компоненты.
Их авторские права и лицензии сохраняются за соответствующими правообладателями.

| Компонент | Автор / репозиторий | Лицензия | Где используется |
|---|---|---|---|
| mihomo (Clash Meta) | MetaCubeX — https://github.com/MetaCubeX/mihomo | GPL-3.0 | VPN/DPI-ядро в Windows, macOS, Linux, Android (через libmihomo) |
| libmihomo | oviron — https://github.com/oviron/libmihomo | GPL-3.0 (включает mihomo) | Android-обёртка VPN-ядра |
| ByeDPIAndroid | dovecoteescapee — https://github.com/dovecoteescapee/ByeDPIAndroid | GPL-3.0 (см. `android/BYEDPI-LICENSE.txt`) | Обход DPI на Android (`libbyedpi.so`, JNI-обёртка) |
| ByeDPI (ciadpi) | hufrea — https://github.com/hufrea/byedpi | MIT | Ядро обхода DPI на Android |
| zapret / zapret-discord-youtube | bol-van — https://github.com/bol-van/zapret, Flowseal — https://github.com/Flowseal/zapret-discord-youtube | см. лицензии в репозиториях (winws2 — MIT, WinDivert — LGPL-3.0) | Обход DPI на Windows |
| tpws (zapret) | bol-van — https://github.com/bol-van/zapret | см. лицензию в репозитории | Обход DPI на macOS и Linux (Ubuntu) |
| TG WS Proxy | Flowseal — https://github.com/Flowseal/tg-ws-proxy | MIT (см. `desktop/app/engines/tgws/LICENSE.txt`) | Telegram-прокси на Windows, macOS и Linux |
| russia-v2ray-rules-dat | runetfreedom — https://github.com/runetfreedom/russia-v2ray-rules-dat | см. лицензию в репозитории | Списки доменов и IP РФ/блокировок |
| Manrope | sharanda — https://github.com/sharanda/manrope | SIL Open Font License 1.1 | Шрифт интерфейса |

Полные тексты лицензий сторонних компонентов находятся в их репозиториях и в файлах
`desktop/app/engines/tgws/LICENSE.txt`, `android/BYEDPI-LICENSE.txt`.
