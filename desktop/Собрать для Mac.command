#!/bin/bash
# AELINK — сборка для Mac (Apple Silicon) на самом Mac. Аналог «Собрать для Mac.bat».
# Electron и mihomo для Mac скачиваются один раз в .cache/mac. Результат — app/dist-mac/FoxyNet-<версия>-arm64-mac.zip.
# Установка: распаковать архив и открыть «Установить FoxyNet.command».
here="$(cd "$(dirname "$0")" && pwd)"
cd "$here/app" || exit 1
done_() { echo; [ -z "${AELINK_NO_PAUSE:-}" ] && read -n 1 -s -r -p "Нажмите любую клавишу, чтобы закрыть окно…"; echo; exit "$1"; }
fail() {
  echo; printf '\033[31m %s\033[0m\n' "$1"
  echo ' Если ошибка про загрузку с github.com — попробуйте с включённым VPN.'
  done_ 1
}

# Node.js, поставленный в домашнюю папку
[ -d "$HOME/.local/node/bin" ] && PATH="$HOME/.local/node/bin:$PATH"
command -v node >/dev/null 2>&1 || { open 'https://nodejs.org/'; fail 'Node.js не установлен. Установите версию LTS с nodejs.org и запустите снова.'; }
[ -f node_modules/electron/package.json ] || fail 'Не найден Electron (app/node_modules). Скопируйте папку app/node_modules с Windows или выполните в app: npm install'

VER="$(node -p "require('./package.json').version")"
echo; echo " Собираю FoxyNet $VER для Mac..."; echo
node tools/mkmac.js --cache "$here/.cache/mac" --out "$here/app/dist-mac/FoxyNet-$VER-arm64-mac.zip" || fail 'Сборка не удалась.'

echo
echo ' ============================================================'
echo "  Готово: app/dist-mac/FoxyNet-$VER-arm64-mac.zip"
echo ' ============================================================'
echo
echo '  Установка на Mac: распакуйте архив и откройте «Установить FoxyNet.command»'
echo '  (если macOS не даёт открыть — правый клик → «Открыть»).'
[ -z "${AELINK_NO_OPEN:-}" ] && open "$here/app/dist-mac"
done_ 0
