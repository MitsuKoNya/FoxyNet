@echo off
chcp 65001 >nul
title AELINK — сборка для Mac (Apple Silicon)

:: Собирает AELINK для macOS прямо на Windows: Electron и mihomo для Mac скачиваются один раз в .cache\mac.
:: Результат — app\dist-mac\AELINK-<версия>-arm64-mac.zip. На Mac: распаковать и запустить «Установить FoxyNet.command».
cd /d "%~dp0app"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js не установлен. Установите версию LTS с nodejs.org и запустите снова.
  start "" "https://nodejs.org/"
  pause
  exit /b 1
)
if not exist "node_modules\electron\package.json" (
  echo.
  echo  Не найден Electron. Сначала один раз запустите «Запуск AELINK.bat».
  pause
  exit /b 1
)

for /f "usebackq delims=" %%v in (`node -p "require('./package.json').version"`) do set "VER=%%v"
echo.
echo  Собираю FoxyNet %VER% для Mac...
echo.
node tools\mkmac.js --cache "%~dp0.cache\mac" --out "%~dp0app\dist-mac\FoxyNet-%VER%-arm64-mac.zip"
if errorlevel 1 goto :fail

echo.
echo  ============================================================
echo   Готово: app\dist-mac\FoxyNet-%VER%-arm64-mac.zip
echo  ============================================================
echo.
echo   Установка на Mac: распакуйте архив и откройте «Установить FoxyNet.command»
echo   (если macOS не даёт открыть — правый клик → «Открыть»).
echo.
explorer "%~dp0app\dist-mac"
pause
exit /b 0

:fail
echo.
echo  Сборка не удалась. Если ошибка про загрузку с github.com — попробуйте с включённым VPN.
pause
exit /b 1
