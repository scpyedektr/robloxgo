@echo off
setlocal EnableExtensions
title robloxgo yayinla
cd /d "%~dp0"

where git >nul 2>&1
if errorlevel 1 goto git_yok
if not exist ".git" goto depo_degil

if exist "yukle\" (
    echo [1/3] yukle klasorundeki dosyalar depoya kopyalaniyor...
    xcopy "yukle\*" "." /E /Y /I /Q >nul
) else (
    echo [1/3] yukle klasoru yok, depodaki degisiklikler gonderilecek.
)

echo [2/3] Degisiklikler kaydediliyor...
git add -A
git reset -q -- yayin-log.txt >nul 2>&1
git commit -m "guncelleme %date% %time%"

echo [3/3] GitHub'a gonderiliyor...
git pull --no-rebase --no-edit -X ours
git push
if errorlevel 1 goto push_hata

echo.
echo Tamam! 1-5 dakika icinde ana menude gorunur.
pause
exit /b 0

:git_yok
echo Git kurulu degil. https://git-scm.com/download/win adresinden kur, sonra tekrar calistir.
pause
exit /b 1

:depo_degil
echo Bu klasor robloxgo deposu degil. yayinla.bat dosyasini robloxgo klasorunun icine koy.
pause
exit /b 1

:push_hata
echo.
echo Gonderilemedi. Ilk seferde acilan pencerede GitHub hesabinla giris yap
echo (API anahtari gerekmez), sonra bu dosyayi tekrar calistir.
pause
exit /b 1
