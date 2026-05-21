@echo off
setlocal
cd /d "%~dp0"

echo Starting parser.
echo Chrome will open and work automatically. Do not click inside it while parsing.
echo Enter is not required here. If Yandex asks for login, close this window and run "01 Login Chrome" first.
echo.

call npm run scrape:electronics
if errorlevel 1 (
  echo Parser failed.
  pause
  exit /b 1
)

call node src/check-products.js
if errorlevel 1 (
  echo Product check failed.
  pause
  exit /b 1
)

call npm run generate
if errorlevel 1 (
  echo Generator failed.
  pause
  exit /b 1
)

echo Done. Saved products.json, products_all.json, products.csv and posts.json.
pause
