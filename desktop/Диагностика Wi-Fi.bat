@echo off
chcp 65001 >nul
net session >nul 2>&1 || (powershell -NoProfile -Command "Start-Process -FilePath \"%~f0\" -Verb RunAs" & exit /b)
echo Собираю сведения о точке доступа...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0diag.ps1"
echo.
echo Файл diag-hotspot.txt сохранён в папке AELINK DEV. Можно закрыть окно.
pause
