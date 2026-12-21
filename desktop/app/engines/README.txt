Движки FoxyNet

mihomo/mihomo.zip — mihomo (Clash Meta) v1.19.32, windows-amd64-compatible
  https://github.com/MetaCubeX/mihomo/releases/tag/v1.19.32
  Лицензия GPL-3.0, исходный код — по ссылке выше.
  Распаковывается в mihomo.exe при первом подключении VPN.

zapret/ — zapret-discord-youtube от Flowseal 2.0.0 (стратегии general*.bat, списки, bin/, lua/)
  https://github.com/Flowseal/zapret-discord-youtube
  winws2.exe — проект bol-van/zapret2 (MIT), WinDivert — basil00 (LGPL-3.0)
  Стратегии 2.0 описываются Lua-скриптами из папки lua; FoxyNet читает general*.bat,
  подставляет пути и запускает winws2.exe. Старые версии 1.x с winws.exe тоже поддерживаются.
  Чтобы обновить: замените содержимое этой папки файлами новой версии flowseal —
  FoxyNet сам прочитает стратегии из general*.bat.

tgws/TgWsProxy.exe — TG WS Proxy v1.11.2 от Flowseal (MIT)
  https://github.com/Flowseal/tg-ws-proxy

Все движки обновляются автоматически с GitHub (Настройки → Обновления).
Новые версии ставятся в папку компонентов пользователя, эта папка — запасной вариант.

Списки сайтов РФ (GeoSite.dat, GeoIP.dat) скачиваются при подключении
из https://github.com/runetfreedom/russia-v2ray-rules-dat
