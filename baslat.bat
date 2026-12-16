@echo off
cd /d "%~dp0"

echo Eski pencereler kapatiliyor...
taskkill /FI "WINDOWTITLE eq Hata Yakalayici - Demo*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq Hata Yakalayici - Player*" /T /F >nul 2>&1

echo Hata Yakalayici baslatiliyor...
start "Hata Yakalayici - Demo (5191)" cmd /k npm run dev:demo
start "Hata Yakalayici - Player (5190)" cmd /k npm run dev:player

timeout /t 3 /nobreak >nul
start "" "http://localhost:5191"
start "" "http://localhost:5190"
