@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || goto missing
where npm.cmd >nul 2>&1 || goto missing
if not exist node_modules\.bin\next.cmd call npm.cmd ci
if errorlevel 1 goto failed
node scripts/share-demo.mjs %*
if errorlevel 1 goto failed
exit /b 0
:missing
echo Install Node.js 24 LTS and reopen this window.
:failed
echo See docs\windows-server.md
pause
exit /b 1
