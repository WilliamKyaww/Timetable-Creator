@echo off
rem Double-click to start Termwise and open it in your browser.
rem Keep the window open while you use the app; close it to stop the server.
setlocal
title Termwise
cd /d "%~dp0"
if not defined PORT set "PORT=5173"

where node >nul 2>nul
if errorlevel 1 goto :python
node scripts\serve.mjs --open
if errorlevel 1 pause
exit /b

:python
where py >nul 2>nul
if not errorlevel 1 (set "PYTHON=py" & goto :run_python)
where python >nul 2>nul
if not errorlevel 1 (set "PYTHON=python" & goto :run_python)
echo Termwise needs Node.js (https://nodejs.org) or Python (https://python.org) to run.
echo Install one of them, then double-click this file again.
pause
exit /b 1

:run_python
echo Node.js was not found, so Termwise is using Python instead.
echo Termwise running at http://localhost:%PORT%
echo Keep this window open while you use Termwise. Close it or press Ctrl+C to stop.
rem Give the server a moment to start before opening the browser.
if /i not "%BROWSER%"=="none" start "" /b cmd /c "ping -n 3 127.0.0.1 >nul & start http://localhost:%PORT%"
%PYTHON% -m http.server %PORT% --bind 127.0.0.1
pause
