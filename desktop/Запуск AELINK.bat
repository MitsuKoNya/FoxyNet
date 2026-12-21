@echo off
chcp 65001 >nul
title AELINK

:: VPN и обход DPI работают только с правами администратора
net session >nul 2>&1
if errorlevel 1 (
  echo  Запрашиваю права администратора...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

cd /d "%~dp0app"
set "LOG=%~dp0install-log.txt"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js не установлен.
  echo  Сейчас откроется сайт nodejs.org - скачайте версию LTS, установите
  echo  и запустите этот файл ещё раз.
  echo.
  start "" "https://nodejs.org/"
  pause
  exit /b 1
)

if not exist "node_modules\electron" (
  echo.
  echo  Первый запуск: устанавливаю компоненты, это займёт пару минут...
  echo.
  call npm install --no-audit --no-fund
  if errorlevel 1 goto :fail_install
)

if exist "electron-parts\part0" (
  echo.
  echo  Устанавливаю Electron из готовых файлов...
  node tools\install-electron-local.js
)

set "NEED=0"
if not exist "node_modules\electron\path.txt" set "NEED=1"
if not exist "node_modules\electron\dist\electron.exe" set "NEED=1"
if "%NEED%"=="1" call :get_electron
if not exist "node_modules\electron\dist\electron.exe" goto :fail_electron
if not exist "node_modules\electron\path.txt" goto :fail_electron

echo.
echo  Запускаю AELINK... Это окно можно свернуть, ошибки будут видны здесь.
echo.
call npm start
if errorlevel 1 (
  echo.
  echo  AELINK завершился с ошибкой - пришлите текст выше.
  pause
)
exit /b 0

:get_electron
echo.
echo  Загружаю Electron (около 100 МБ)...
echo [%date% %time%] Загрузка Electron с GitHub > "%LOG%"
call :clean_electron
node node_modules\electron\install.js >> "%LOG%" 2>&1
if exist "node_modules\electron\dist\electron.exe" if exist "node_modules\electron\path.txt" exit /b 0
echo  С GitHub не вышло, чищу кэш и пробую зеркало...
echo. >> "%LOG%"
echo [%date% %time%] Загрузка Electron с зеркала npmmirror >> "%LOG%"
call :clean_electron
if exist "%LOCALAPPDATA%\electron\Cache" rmdir /s /q "%LOCALAPPDATA%\electron\Cache"
set "ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/"
node node_modules\electron\install.js >> "%LOG%" 2>&1
if not exist "node_modules\electron\dist\electron.exe" type "%LOG%"
exit /b 0

:clean_electron
if exist "node_modules\electron\dist" rmdir /s /q "node_modules\electron\dist"
if exist "node_modules\electron\path.txt" del /q "node_modules\electron\path.txt"
exit /b 0

:fail_install
echo.
echo  Не удалось установить компоненты. Проверьте интернет и попробуйте снова.
pause
exit /b 1

:fail_electron
echo.
echo  Electron так и не установился. Подробности в файле install-log.txt
echo  в папке AELINK DEV - напишите Claude, он его прочитает.
pause
exit /b 1
