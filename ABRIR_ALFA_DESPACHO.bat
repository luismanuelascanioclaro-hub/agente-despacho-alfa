@echo off
chcp 65001 >nul
title ALFA TRANSPORTES - Selector de Inicio
color 0B

:MENU
cls
echo ========================================================
echo        SISTEMA INTEGRAL DE DESPACHO ALFA TRANSPORTES
echo ========================================================
echo.
echo   Donde desea abrir el sistema?
echo.
echo   [1] LOCAL  (http://localhost:3000)
echo   [2] RENDER (https://agente-despacho-alfa.onrender.com)
echo   [3] SALIR
echo.
set /p opcion="Seleccione una opcion (1, 2 o 3): "

if "%opcion%"=="1" goto LOCAL
if "%opcion%"=="2" goto RENDER
if "%opcion%"=="3" exit /b 0

echo.
echo Opcion no valida. Intente de nuevo.
timeout /t 2 >nul
goto MENU

:LOCAL
echo.
echo Verificando servidor local en puerto 3000...
netstat -ano | findstr ":3000 " | findstr "LISTENING" >nul
if %errorlevel% neq 0 (
    echo Iniciando servidor local...
    start "Alfa Despacho Local" /min cmd /c "cd /d "%~dp0" && node server.js"
    timeout /t 2 >nul
) else (
    echo El servidor local ya esta en ejecucion.
)
echo Abriendo http://localhost:3000 ...
start "" "http://localhost:3000"
exit /b 0

:RENDER
echo.
echo Abriendo https://agente-despacho-alfa.onrender.com ...
start "" "https://agente-despacho-alfa.onrender.com"
exit /b 0
