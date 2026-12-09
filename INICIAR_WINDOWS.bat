@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instale o Node.js 24 LTS e tente novamente.
  pause
  exit /b 1
)
node scripts\check-node.mjs
if errorlevel 1 goto :erro
if not exist node_modules\pg\package.json (
  call npm ci
  if errorlevel 1 goto :erro
)
if not exist dist\client\index.html (
  call npm run build
  if errorlevel 1 goto :erro
)
echo Abra http://localhost:3000 no Chrome ou Edge.
call npm start
if errorlevel 1 goto :erro
pause
exit /b 0
:erro
echo Nao foi possivel preparar o Extinction1. Confira a mensagem acima.
pause
exit /b 1

