@echo off
setlocal
chcp 65001 >nul
call "%~dp0启动河湾物联网.cmd" --terminal
exit /b %errorlevel%
