@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if "%IOT_PORT%"=="" set "IOT_PORT=18947"
set "IOT_EMBED_ORIGIN=http://127.0.0.1:5174 http://localhost:5174"
where.exe node.exe >nul 2>nul
if errorlevel 1 (
  echo This project needs Node.js 22.19 or newer. The offline demo includes its own runtime.
  goto failure
)
node -e "const [a,b]=process.versions.node.split('.').map(Number);if(a<22||(a===22&&b<19)){console.error('Please use Node.js 22.19 or newer.');process.exit(1)}"
if errorlevel 1 goto failure
node --input-type=module -e "await Promise.all(['aedes','mqtt','three','ws'].map(k=>import(k)))" >nul 2>nul
if errorlevel 1 (
  call npm ci --no-audit --no-fund --ignore-scripts
  if errorlevel 1 goto failure
)
if /I "%~1"=="--terminal" (
  node device/terminal.mjs --preview
) else if /I "%~1"=="--simulate" (
  if /I "%~2"=="--no-open" (node start.mjs --simulate --no-open) else (node start.mjs --simulate --open)
) else if /I "%~1"=="--device" (
  if "%~2"=="" (echo Please provide a private IPv4 address after --device&goto failure)
  if /I "%~3"=="--no-open" (node start.mjs --device "%~2" --no-open) else (node start.mjs --device "%~2" --open)
) else if /I "%~1"=="--no-open" (
  node start.mjs --no-open
) else (
  node start.mjs --open
)
if not errorlevel 1 exit /b 0
:failure
if /I not "%~1"=="--no-open" pause
exit /b 1
