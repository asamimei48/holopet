@echo off
setlocal
cd /d "%~dp0"
title HoloPet Development Mode
echo Starting HoloPet with the Vite development server...
call npm run tauri dev
if errorlevel 1 (
  echo.
  echo Development launch failed. See the error above.
  pause
  exit /b 1
)
