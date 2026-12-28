@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if "%IOT_PORT%"=="" set "IOT_PORT=18947"
node start.mjs --stop
set "status=%ERRORLEVEL%"
if not "%status%"=="0" pause
exit /b %status%
