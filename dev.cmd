@echo off
setlocal
cd /d "%~dp0"

echo ================================================
echo   Muhai Huahuo 2027 - maintainable source
echo ================================================
echo This window is only the local development server.
echo Keep it open while using the website.
echo.

node -v >nul 2>nul
if errorlevel 1 goto NONODE

if not exist "node_modules\" (
  echo [1/3] Installing dependencies ...
  call npm install
  if errorlevel 1 goto FAILED
)

if not exist "site\fw_01.mp3" (
  echo [2/3] Downloading the original sound assets ...
  echo The stable version in site\ will be preserved.
  call node scripts\mirror.mjs
  if errorlevel 1 goto FAILED
)

echo [3/3] Starting the source version at http://localhost:5173
echo Stable version remains available with start.cmd
echo.
start "" cmd /c "timeout /t 2 >nul & start http://localhost:5173"
call npm run dev
goto END

:NONODE
echo [ERROR] Node.js 18 or newer is required.
echo Install it from https://nodejs.org and run dev.cmd again.
pause
exit /b 1

:FAILED
echo.
echo [ERROR] Setup failed. Keep this window open and report the messages above.
pause
exit /b 1

:END
echo.
echo Server stopped.
pause
