@echo off
setlocal
cd /d "%~dp0"

call node src/check-products.js
if errorlevel 1 (
  echo Check failed. Make sure products.json exists.
  pause
  exit /b 1
)

pause
