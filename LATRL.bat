@echo off
cd /d "%~dp0"
if not exist "node_modules\vite-plugin-pwa\package.json" (
  title Installing LATRL packages...
  echo Installing required packages...
  call npm install
)
start "" wscript.exe //B //Nologo "%~dp0scripts\launch-latrl.vbs"
exit /b 0
