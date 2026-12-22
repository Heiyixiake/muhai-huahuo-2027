@echo off
setlocal
cd /d "%~dp0"

echo ================================================
echo   Muhai Huahuo 2027 - local preview
echo ================================================
echo Project: %CD%
echo.

node -v >nul 2>nul
if errorlevel 1 goto NONODE

echo Node:
node -v
echo.

if exist "site\index.html" echo site\ already exists, re-syncing and overwriting ...
echo [1/2] Downloading assets from the live site ...
echo.
node scripts\mirror.mjs
if errorlevel 1 goto MIRRORFAIL

if not exist "site\index.html" goto NOINDEX

:SERVE
echo [1/2] Assets ready: site\
echo.
echo [2/2] Starting local server at http://localhost:4173
echo Keep this window open. Closing it stops the server.
echo.
start "" cmd /c "timeout /t 2 >nul & start http://localhost:4173"
node scripts\serve.mjs
echo.
echo Server stopped.
pause
exit /b 0

:NONODE
echo [ERROR] Node.js not found.
echo Install the LTS version from https://nodejs.org
echo then run start.cmd again.
echo.
pause
exit /b 1

:MIRRORFAIL
echo.
echo [ERROR] Download failed. Please report the messages above.
echo.
pause
exit /b 1

:NOINDEX
echo [ERROR] site\index.html is still missing after download.
echo.
pause
exit /b 1
