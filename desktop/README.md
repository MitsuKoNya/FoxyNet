# FoxyNet — сборка для Windows и macOS

Исходники Electron-версии. Запуск из исходников: `npm install && npm start` в папке `app`
(для VPN и обхода DPI на Windows нужны права администратора).

- `app/main.js` — окно, трей, IPC, режимы VPN/DPI, автообновление приложения.
- `app/src/` — профили, маршруты, mihomo-config, движки mihomo/zapret/tpws, geodata, обновления.
- `app/ui/` — интерфейс (Manrope локально, чёрно-белая тема, частичная сборка Particle Assembly).
- `app/engines/` — движки mihomo и zapret; `app/test/` — тесты (`npm test`).

Сборка:
- Windows: `Собрать установщик.bat` → `app/dist/FoxyNet-Setup-<версия>.exe`
- macOS: `Собрать для Mac.command` → `app/dist-mac/FoxyNet-<версия>-arm64-mac.zip`

Идентификатор `ru.aether.aelink` и NSIS GUID сохранены для совместимости со старыми установками AELINK.
Автообновление приложения идёт из GitHub Releases `MitsuKoNya/FoxyNet` (Настройки → Автообновление, по умолчанию выключено).
