@echo off
title Tallgrove Sound Studio
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 24 or newer is needed: https://nodejs.org & pause & exit /b 1)
if not exist node_modules call npm install --omit=dev
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:4310"
node server.js
pause
