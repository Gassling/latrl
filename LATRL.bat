@echo off
cd /d "%~dp0"
if not exist "node_modules" (
  title Installing LATRL...
  echo Installing packages for the first time...
  call npm install
)
start "" wscript.exe //B //Nologo "%~dp0scripts\launch-latrl.vbs"
exit /b 0
