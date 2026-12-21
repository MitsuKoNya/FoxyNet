#!/bin/bash
# FoxyNet — запуск без сборки на Mac (для проверки). Аналог «run-dev.bat».
# Electron для Mac запускает приложение прямо из папки app: изменили код — закрыли FoxyNet, запустили снова.
# Electron для Mac той же версии, что в app/node_modules/electron, берётся из .cache/mac (его же использует build-macos.command),
# при необходимости скачивается один раз с GitHub (~120 МБ).
# Настройки, профили и движок VPN — общие с установленным FoxyNet, поэтому установленный FoxyNet сначала закройте.
# Права администратора для VPN macOS спросит сама, при первом подключении.
here="$(cd "$(dirname "$0")" && pwd)"
cd "$here/app" || exit 1
fail() { echo; printf '\033[31m %s\033[0m\n' "$1"; echo; read -n 1 -s -r -p "Нажмите любую клавишу, чтобы закрыть окно…"; echo; exit 1; }

# Node.js, поставленный в домашнюю папку
[ -d "$HOME/.local/node/bin" ] && PATH="$HOME/.local/node/bin:$PATH"
command -v node >/dev/null 2>&1 || { open 'https://nodejs.org/'; fail 'Node.js не установлен. Установите версию LTS с nodejs.org и запустите снова.'; }
[ -f node_modules/electron/package.json ] || fail 'Не найден Electron (app/node_modules). Скопируйте папку app/node_modules с Windows или выполните в app: npm install'

EV="$(node -p "require('./node_modules/electron/package.json').version")"
cache="$here/.cache/mac"
el_app="$cache/electron-$EV/Electron.app"
if [ ! -x "$el_app/Contents/MacOS/Electron" ]; then
  zip="$cache/electron-v$EV-darwin-arm64.zip"
  if [ ! -f "$zip" ] || [ "$(stat -f %z "$zip")" -lt 50000000 ]; then
    mkdir -p "$cache"
    echo " Загружаю Electron $EV для Mac (около 120 МБ, один раз)..."
    curl -fL --progress-bar -o "$zip.part" "https://github.com/electron/electron/releases/download/v$EV/electron-v$EV-darwin-arm64.zip" || fail 'Не удалось скачать Electron. Попробуйте с включённым VPN.'
    mv "$zip.part" "$zip"
  fi
  echo ' Распаковываю Electron...'
  rm -rf "$cache/electron-$EV"; mkdir -p "$cache/electron-$EV"
  ditto -x -k "$zip" "$cache/electron-$EV" || fail 'Не удалось распаковать Electron.'
fi

# обход DPI (tpws) и Telegram-прокси для Mac — в кэш, один раз
node tools/mkmac.js --dev-engines --cache "$cache" || fail 'Не удалось подготовить tpws и TG WS Proxy (нужны инструменты Xcode: xcode-select --install).'

if pgrep -x FoxyNet >/dev/null || pgrep -x FoxyNet >/dev/null; then fail 'Установленный FoxyNet (или старый FoxyNet) запущен — закройте его (значок в строке меню → Выход) и запустите снова.'; fi

echo
echo " Запускаю FoxyNet $(node -p "require('./package.json').version") без сборки (Electron $EV)... Ошибки будут видны здесь."
echo
"$el_app/Contents/MacOS/Electron" . "$@" || { echo; echo ' FoxyNet завершился с ошибкой — пришлите текст выше.'; read -n 1 -s -r -p "Нажмите любую клавишу, чтобы закрыть окно…"; echo; }
