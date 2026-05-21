@echo off
setlocal
cd /d "%~dp0"

call npm run generate
if errorlevel 1 (
  echo Generator failed. Make sure products.json exists.
  pause
  exit /b 1
)

echo Done. Saved posts.json.
pause
