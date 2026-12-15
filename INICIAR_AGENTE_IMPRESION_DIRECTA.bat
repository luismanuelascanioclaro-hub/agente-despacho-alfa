@echo off
chcp 65001 >nul
title Agente Automatico de Despacho Alfa S.A. - Impresion Termica Directa 80mm
echo ============================================================================
echo   INICIANDO AGENTE AUTOMATICO DE DESPACHO E IMPRESION DE TIRILLAS (80MM)
echo   Sociedad Transportadora y Comercializadora Alfa S.A. - Ocana
echo ============================================================================
echo.
echo Nota: Asegurese de que su impresora termica de 80mm este configurada como
echo "Impresora Predeterminada" en Windows para que las tirillas salgan solas
echo sin mostrar cuadro de dialogo.
echo.

set "APP_HTML=%~dp0index.html"
set "POS_PROFILE=%~dp0pos_browser_profile"

if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" (
    start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk-printing --user-data-dir="%POS_PROFILE%" --app="file:///%APP_HTML:\=/%"
    exit /b 0
)

if exist "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" (
    start "" "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" --kiosk-printing --user-data-dir="%POS_PROFILE%" --app="file:///%APP_HTML:\=/%"
    exit /b 0
)

if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
    start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --kiosk-printing --user-data-dir="%POS_PROFILE%" --app="file:///%APP_HTML:\=/%"
    exit /b 0
)

if exist "C:\Program Files\Microsoft\Edge\Application\msedge.exe" (
    start "" "C:\Program Files\Microsoft\Edge\Application\msedge.exe" --kiosk-printing --user-data-dir="%POS_PROFILE%" --app="file:///%APP_HTML:\=/%"
    exit /b 0
)

start "" "%APP_HTML%"
