@echo off
chcp 65001 >nul
net session >nul 2>&1 || (powershell -NoProfile -Command "Start-Process -FilePath \"%~f0\" -Verb RunAs" & exit /b)
echo Чиню общий доступ для точки доступа AELINK...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0fix-ics.ps1"
echo.
echo Теперь переподключите телефон к сети AELINK. Отчёт: fix-ics.txt
pause
