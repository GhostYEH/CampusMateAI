@echo off
setlocal
pushd "%~dp0"
node webreact\scripts\study-desk.mjs
if errorlevel 1 pause
popd
