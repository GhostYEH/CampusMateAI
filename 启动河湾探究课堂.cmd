@echo off
setlocal
cd /d "%~dp0webreact" || exit /b 1
node scripts/inquiry.mjs --open %*
if errorlevel 1 pause
