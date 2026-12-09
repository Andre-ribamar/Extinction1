@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 goto node_error
node scripts/check-node.mjs
if errorlevel 1 goto error
if not exist "node_modules\embedded-postgres\package.json" (
    call npm ci --no-audit --no-fund
    if errorlevel 1 goto error
)
if not exist "dist\api.mjs" (
    call npm run build
    if errorlevel 1 goto error
)
call npm run demo
if errorlevel 1 goto error
exit /b 0

:node_error
echo Instale o Node.js 24 LTS e abra este arquivo novamente.
:error
pause
exit /b 1
