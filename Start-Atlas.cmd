@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 24 LTS from https://nodejs.org/ and try again. & pause & exit /b 1)
if not exist node_modules\express (
  call npm ci
  if errorlevel 1 (pause & exit /b 1)
)
node local.mjs
pause
