@echo off
cd /d "%~dp0"

echo Eski pencereler kapatiliyor...
taskkill /FI "WINDOWTITLE eq FaultTrace - Demo*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq FaultTrace - Player*" /T /F >nul 2>&1

echo FaultTrace baslatiliyor...
start "FaultTrace - Demo (5191)" cmd /k npm run dev:demo
start "FaultTrace - Player (5190)" cmd /k npm run dev:player

timeout /t 3 /nobreak >nul
start "" "http://localhost:5191"
start "" "http://localhost:5190"
