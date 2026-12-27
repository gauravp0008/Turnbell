@echo off
cd /d "%~dp0"
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)"
if errorlevel 1 (
  echo Install Node.js 24 or newer from https://nodejs.org/ and try again.
  pause
  exit /b 1
)
echo 1. Try the demo with sample tickets
echo 2. Start a real queue on this computer
echo 3. Start a real queue on trusted Wi-Fi for visitors
choice /c 123 /n /m "Choose 1, 2 or 3: "
if errorlevel 3 (
  node src/server.js --lan --open
) else if errorlevel 2 (
  node src/server.js --open
) else (
  node src/server.js --demo --open
)
pause
