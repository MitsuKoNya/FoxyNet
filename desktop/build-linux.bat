@echo off
chcp 65001 > nul
cd /d "%~dp0"
set "PATH=%USERPROFILE%\.local\node\bin;%PATH%"
where node >nul 2>nul || (echo Node.js не установлен & pause & exit /b 1)
for /f "delims=" %%v in ('node -p "require('./app/package.json').version"') do set "VER=%%v"
node app\tools\mklinux.js --out "%~dp0app\dist-linux\FoxyNet-%VER%-linux-x64.tar.gz" || (pause & exit /b 1)
echo Готово: app\dist-linux\FoxyNet-%VER%-linux-x64.tar.gz
pause
