@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if "%CAMPUSMATE_WORLD_PORT%"=="" set "CAMPUSMATE_WORLD_PORT=18948"
set "PORT=%CAMPUSMATE_WORLD_PORT%"
set "HOST=127.0.0.1"
node server.js
exit /b %errorlevel%
