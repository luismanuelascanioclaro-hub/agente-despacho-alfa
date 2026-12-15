@echo off
title Puente WhatsApp Directo - Alfa Transportes S.A.
cd /d "%~dp0wa_bridge"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js no esta instalado en este equipo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Instalando dependencias del Puente WhatsApp por unica vez...
  set PUPPETEER_SKIP_DOWNLOAD=true
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo [ERROR] No se pudieron instalar las dependencias. Verifique su conexion a internet.
    pause
    exit /b 1
  )
)

echo Iniciando Puente Local de WhatsApp en http://127.0.0.1:3845 ...
node server.js
pause
