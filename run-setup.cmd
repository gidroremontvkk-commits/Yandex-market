@echo off
setlocal
cd /d "%~dp0"

if not exist ".env" (
  copy ".env.example" ".env" >nul
)

call npm install
if errorlevel 1 (
  echo Podgotovka ne udalas.
  pause
  exit /b 1
)

echo Setup complete.
echo Mozhno zakryt eto okno i zapustit "01 Login Chrome".
pause
