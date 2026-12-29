@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0" || exit /b 1
node device/link.mjs --install
if errorlevel 1 pause
