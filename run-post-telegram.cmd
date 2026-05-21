@echo off
setlocal
cd /d "%~dp0"

call npm run post:telegram
if errorlevel 1 (
  echo Telegram posting failed. Check TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env.
  pause
  exit /b 1
)

echo Done. Telegram posts published.
pause
