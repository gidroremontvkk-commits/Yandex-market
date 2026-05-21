@echo off
setlocal
cd /d "%~dp0"

echo Starting full parser for 1000 found referral links.
echo Chrome will open and work automatically. Do not click inside it while parsing.
echo Enter is not required here. If Yandex asks for login, close this window and run "01 Login Chrome" first.
echo.

call npm run scrape:electronics:1000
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

call npm run generate -- --limit 1000
if errorlevel 1 (
  echo Generator failed.
  pause
  exit /b 1
)

echo Done. Saved products.json, products_all.json, products.csv and posts.json.
pause
