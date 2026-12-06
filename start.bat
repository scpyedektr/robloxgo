@echo off
title robloxgo yayin
cd /d "%~dp0"
:tekrar
node yayin.js
echo Program kapandi, 10 saniye sonra yeniden aciliyor...
timeout /t 10 /nobreak >nul
goto tekrar