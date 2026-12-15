@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ==============================================================
echo   ASISTENTE DE SUBIDA A GITHUB Y RENDER - ALFA TRANSPORTES
echo ==============================================================
echo.
echo 1. Crea un repositorio vacio en https://github.com/new
echo    (Ejemplo de nombre: agente-despacho-alfa)
echo 2. Pega abajo el enlace HTTPS de tu repositorio
echo    (Ejemplo: https://github.com/TU_USUARIO/agente-despacho-alfa.git)
echo.
set /p REPO_URL="Pega aqui la URL del repositorio de GitHub: "
if "%REPO_URL%"=="" (
  echo Cancelado: no ingresaste ninguna URL.
  pause
  exit /b 1
)
git remote remove origin >nul 2>&1
git remote add origin "%REPO_URL%"
git branch -M main
echo.
echo Subiendo proyecto limpio a GitHub...
git push -u origin main
echo.
echo ==============================================================
echo   LISTO! Ahora abre https://dashboard.render.com/blueprints
echo   Haz clic en "New Blueprint Instance" y elige tu repositorio!
echo ==============================================================
pause
