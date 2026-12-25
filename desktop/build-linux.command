#!/bin/bash
# FoxyNet — сборка для Linux (Ubuntu x64). Собирается на Mac или Linux: Node.js + tar.
# Электрон Linux, mihomo и TG WS Proxy скачиваются один раз в .cache/linux.
# Результат — app/dist-linux/FoxyNet-<версия>-linux-x64.tar.gz; внутри «Install FoxyNet.sh».
here="$(cd "$(dirname "$0")" && pwd)"
cd "$here/app" || exit 1
[ -d "$HOME/.local/node/bin" ] && PATH="$HOME/.local/node/bin:$PATH"
command -v node >/dev/null 2>&1 || { echo 'Node.js не установлен'; exit 1; }
VER="$(node -p "require('./package.json').version")"
echo; echo " Собираю FoxyNet $VER для Linux x64..."; echo
node tools/mklinux.js --out "$here/app/dist-linux/FoxyNet-$VER-linux-x64.tar.gz" || exit 1
echo
echo ' ============================================================'
echo "  Готово: app/dist-linux/FoxyNet-$VER-linux-x64.tar.gz"
echo ' ============================================================'
echo
echo '  Установка на Ubuntu: распакуйте архив и запустите «Install FoxyNet.sh».'
