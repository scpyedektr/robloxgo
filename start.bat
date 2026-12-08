@echo off
title robloxgo yayin
cd /d "%~dp0"
:tekrar
node yayin.js
timeout /t 10 /nobreak >nul
goto tekrar