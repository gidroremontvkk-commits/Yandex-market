@echo off
setlocal
cd /d "%~dp0"

call npm run login
if errorlevel 1 (
  echo Vhod ne udalsya.
  pause
  exit /b 1
)

echo Sessiya vhoda sohranena.
pause
