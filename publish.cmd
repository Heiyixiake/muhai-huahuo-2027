@echo off
setlocal
cd /d "%~dp0"
echo Publishing project to GitHub...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0publish-github.ps1"
echo.
pause
