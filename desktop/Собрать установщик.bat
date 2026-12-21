@echo off
chcp 65001 >nul
title AELINK — сборка установщика

:: Сборщику нужны права администратора (распаковка инструментов подписи)
net session >nul 2>&1
if errorlevel 1 (
  echo  Запрашиваю права администратора...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

cd /d "%~dp0app"
set "LOG=%~dp0build-log.txt"
:: Постоянный кэш инструментов сборки (NSIS и др.) — качаются только один раз
set "ELECTRON_BUILDER_CACHE=%~dp0.cache\electron-builder"
if not exist "%ELECTRON_BUILDER_CACHE%" (
  mkdir "%ELECTRON_BUILDER_CACHE%" >nul 2>&1
  if exist "%LOCALAPPDATA%\electron-builder\Cache" xcopy /e /i /q /y "%LOCALAPPDATA%\electron-builder\Cache" "%ELECTRON_BUILDER_CACHE%" >nul
)
set "ELECTRON_CACHE=%~dp0.cache\electron"


where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js не установлен. Установите версию LTS с nodejs.org и запустите снова.
  start "" "https://nodejs.org/"
  pause
  exit /b 1
)

if not exist "node_modules\electron-builder" (
  echo.
  echo  Устанавливаю компоненты сборки...
  call npm install --no-audit --no-fund
  if errorlevel 1 goto :fail
)

:: Electron нужен готовый — сборщик берёт его из node_modules, а не качает
if exist "electron-parts\part0" node tools\install-electron-local.js
if not exist "node_modules\electron\dist\electron.exe" (
  echo.
  echo  Electron не установлен. Сначала один раз запустите «Запуск AELINK.bat».
  pause
  exit /b 1
)

for /f "usebackq delims=" %%v in (`node -p "require('./package.json').version"`) do set "VER=%%v"

echo.
echo  Собираю FoxyNet %VER%... (инструменты берутся из кэша AELINK DEV\.cache)
echo.
if exist "dist" rmdir /s /q "dist"
call npx electron-builder --win nsis > "%LOG%" 2>&1
set "RC=%errorlevel%"
type "%LOG%" | findstr /v /c:"• downloading" /c:"• downloaded"

if not "%RC%"=="0" goto :fail
if not exist "dist\FoxyNet-Setup-%VER%.exe" goto :fail

echo.
echo  ============================================================
echo   Готово: app\dist\FoxyNet-Setup-%VER%.exe
echo  ============================================================
echo.
echo   Новая версия: поднимите версию в app\package.json (сейчас %VER%) и соберите заново.
echo   Сама программа не обновляется — раздайте новый установщик пользователям.
echo.
explorer "%~dp0app\dist"
pause
exit /b 0

:fail
echo.
echo  Сборка не удалась. Полный журнал: build-log.txt в папке AELINK DEV.
echo  Если ошибка про загрузку с github.com — попробуйте с включённым VPN.
pause
exit /b 1
