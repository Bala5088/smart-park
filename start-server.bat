@echo off
cd /d "%~dp0"
echo Starting ParkEasy backend on port 5000...
node server.js
if errorlevel 1 pause
