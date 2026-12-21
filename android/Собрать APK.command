#!/bin/bash
# Сборка FoxyNet для Android: APK для телефона и для ТВ (Android TV / приставки).
here="$(cd "$(dirname "$0")" && pwd)"
cd "$here" || exit 1
if [ -d "$HOME/.local/jdk-17" ]; then export JAVA_HOME="$HOME/.local/jdk-17"; fi
if [ -z "$ANDROID_HOME" ] && [ -d "$HOME/Library/Android/sdk" ]; then export ANDROID_HOME="$HOME/Library/Android/sdk"; fi
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
VER="$(grep -m1 "versionName" app/build.gradle | sed -E "s/.*'([^']+)'.*/\1/")"
echo "Собираю FoxyNet $VER для Android (phone + TV)…"
./gradlew assemblePhoneRelease assembleTvRelease --console=plain -q || { echo "Ошибка сборки"; exit 1; }
mkdir -p dist
cp app/build/outputs/apk/phone/release/app-phone-release.apk "dist/FoxyNet-$VER-phone.apk"
cp app/build/outputs/apk/tv/release/app-tv-release.apk "dist/FoxyNet-$VER-tv.apk"
ls -lh dist/*.apk
