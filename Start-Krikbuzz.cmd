@echo off
cd /d "%~dp0"
call npm run demo
if errorlevel 1 (
 echo Check Docker Desktop and README.md.
 pause
 exit /b 1
)
start "" "http://localhost:5000"

