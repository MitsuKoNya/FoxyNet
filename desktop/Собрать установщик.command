#!/bin/bash
# AELINK — сборка установщика для Windows (.exe) на Mac. Аналог «Собрать установщик.bat».
# Rosetta не нужна: electron-builder 26 правит FoxyNet.exe (иконка, версия, права администратора) сам, на JavaScript,
# а установщик собирается тем же NSIS 3.0.4.1, что на Windows, только makensis свой — для Apple Silicon (mac-tools/makensis,
# собирается mac-tools/build-makensis.sh). NSIS 3.12 не годится: в Mirta установщик с ним не ставился тихо поверх старой версии.
# Инструменты сборки качаются один раз в .cache/electron-builder. Результат — app/dist/FoxyNet-Setup-<версия>.exe.
here="$(cd "$(dirname "$0")" && pwd)"
cd "$here/app" || exit 1
LOG="$here/build-log.txt"
export ELECTRON_BUILDER_CACHE="$here/.cache/electron-builder"
export ELECTRON_CACHE="$here/.cache/electron"
done_() { echo; [ -z "${AELINK_NO_PAUSE:-}" ] && read -n 1 -s -r -p "Нажмите любую клавишу, чтобы закрыть окно…"; echo; exit "$1"; }
fail() {
  echo; printf '\033[31m %s\033[0m\n' "$1"
  echo ' Полный журнал: build-log.txt в папке AELINK DEV.'
  echo ' Если ошибка про загрузку с github.com — попробуйте с включённым VPN.'
  done_ 1
}

# Node.js, поставленный в домашнюю папку
[ -d "$HOME/.local/node/bin" ] && PATH="$HOME/.local/node/bin:$PATH"
command -v node >/dev/null 2>&1 || { open 'https://nodejs.org/'; fail 'Node.js не установлен. Установите версию LTS с nodejs.org и запустите снова.'; }

if [ ! -d node_modules/electron-builder ]; then
  echo; echo ' Устанавливаю компоненты сборки...'
  npm install --no-audit --no-fund || fail 'Не удалось установить компоненты сборки.'
fi
# Сборщику нужен готовый Electron для Windows — он берётся из node_modules/electron/dist, а не качается
[ -f node_modules/electron/dist/electron.exe ] || fail 'Нет Electron для Windows (app/node_modules/electron/dist/electron.exe). Скопируйте папку app/node_modules с Windows.'

# NSIS 3.0.4.1 (заготовки, плагины, elevate.exe — как на Windows) + makensis для Mac
mk="$here/mac-tools/makensis"
[ -x "$mk" ] || "$here/mac-tools/build-makensis.sh" || fail 'Не удалось собрать makensis для Mac.'
nsis="$here/.cache/nsis-3.0.4.1-mac"
if [ ! -f "$nsis/Stubs/zlib-x86-unicode" ]; then
  base="$ELECTRON_BUILDER_CACHE/nsis/nsis-3.0.4.1"
  if [ ! -f "$base/Stubs/zlib-x86-unicode" ]; then
    t7="$(mktemp -d)"; echo ' Скачиваю NSIS 3.0.4.1 (≈1,5 МБ, один раз)...'
    curl -fsSL -o "$t7/nsis.7z" 'https://github.com/electron-userland/electron-builder-binaries/releases/download/nsis-3.0.4.1/nsis-3.0.4.1.7z' || fail 'Не удалось скачать NSIS.'
    [ "$(shasum -a 256 "$t7/nsis.7z" | cut -d' ' -f1)" = 9877df902530f96357d13a7a31ae2b9df67f48b11ffc9a1700a7c961574ec5fa ] || fail 'Контрольная сумма NSIS не совпала.'
    mkdir -p "$t7/x"; tar -xf "$t7/nsis.7z" -C "$t7/x" || fail 'Не удалось распаковать NSIS.'   # tar в macOS читает 7z
    base="$t7/x"
  fi
  rm -rf "$nsis"; mkdir -p "$nsis"; rsync -a --exclude /mac "$base/" "$nsis/" || fail 'Не удалось подготовить NSIS.'
fi
mkdir -p "$nsis/mac"; cp -f "$mk" "$nsis/mac/makensis"
# без UTF-8-локали makensis 3.04 в режиме Unicode падает (std::bad_alloc)
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8

VER="$(node -p "require('./package.json').version")"
echo; echo " Собираю FoxyNet $VER... (инструменты берутся из кэша AELINK DEV/.cache)"; echo
rm -rf dist
ELECTRON_BUILDER_NSIS_DIR="$nsis" node node_modules/electron-builder/cli.js --win nsis --x64 > "$LOG" 2>&1
RC=$?
grep -v -e '• downloading' -e '• downloaded' "$LOG"
[ "$RC" = 0 ] && [ -f "dist/FoxyNet-Setup-$VER.exe" ] || fail 'Сборка не удалась.'
# формат данных makensis должен совпадать с заготовкой NSIS — иначе установщик на Windows падает при запуске
node "$here/mac-tools/check-nsis.js" "dist/FoxyNet-Setup-$VER.exe" "$nsis" || fail 'Установщик собран с ошибкой формата NSIS — не раздавайте его.'

echo
echo ' ============================================================'
echo "  Готово: app/dist/FoxyNet-Setup-$VER.exe"
echo ' ============================================================'
echo
echo "  Новая версия: поднимите версию в app/package.json (сейчас $VER) и соберите заново."
echo '  Сама программа не обновляется — раздайте новый установщик пользователям.'
[ -z "${AELINK_NO_OPEN:-}" ] && open "$here/app/dist"
done_ 0
