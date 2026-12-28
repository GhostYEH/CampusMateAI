@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if "%IOT_PORT%"=="" set "IOT_PORT=18947"
node check.mjs --simulate
set "status=%ERRORLEVEL%"
if /I not "%~1"=="--no-pause" pause
exit /b %status%
