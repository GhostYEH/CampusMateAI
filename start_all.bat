@echo off
chcp 65001 >nul 2>&1
setlocal
cd /d "%~dp0" || exit /b 1
where.exe node.exe >nul 2>nul
if errorlevel 1 (
  echo 请先安装 Node.js 22.19 或更高版本。
  pause
  exit /b 1
)
node "scripts\start-local.mjs" start
if errorlevel 1 (
  pause
  exit /b 1
)
exit /b 0
