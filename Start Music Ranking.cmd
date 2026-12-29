@echo off
cd /d "%~dp0"
echo Starting Music Ranking...
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install Node.js, then try again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing dependencies...
  call npm.cmd install
  if errorlevel 1 (
    echo.
    echo Could not install dependencies.
    pause
    exit /b 1
  )
)
echo Opening http://127.0.0.1:5173
start "" "http://127.0.0.1:5173"
call npm.cmd run dev -- --host 127.0.0.1 --port 5173
if errorlevel 1 (
  echo.
  echo The app could not start. If port 5173 is already in use, close the other app and try again.
  pause
  exit /b 1
)
