@echo off
chcp 65001 >nul
cd /d "%~dp0"
node sync_render_to_local.js
pause
