@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if "%IOT_PORT%"=="" set "IOT_PORT=18947"
set "IOT_EMBED_ORIGIN=http://127.0.0.1:5174 http://localhost:5174"
where.exe node.exe >nul 2>nul
if errorlevel 1 (
  echo This project needs Node.js 22.19+ and Python 3.10+. The offline demo bundles both.
  goto failure
)
node --input-type=module -e "await Promise.all(['aedes','mqtt','three','ws'].map(k=>import(k)))" >nul 2>nul
if errorlevel 1 (
  call npm ci --no-audit --no-fund --ignore-scripts
  if errorlevel 1 goto failure
)
if /I "%~1"=="--no-open" (
  node start.mjs --simulate --no-open
) else (
  node start.mjs --simulate --open
)
if not errorlevel 1 exit /b 0
:failure
if /I not "%~1"=="--no-open" pause
exit /b 1
