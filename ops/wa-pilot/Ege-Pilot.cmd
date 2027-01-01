@echo off
cd /d "%~dp0" || exit /b 1
title NakGo Ege Pilot
setlocal
set "NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if not exist "%NODE%" set "NODE=node"
"%NODE%" -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" || (
  echo Node.js 24 veya daha yeni bir surum gerekli.
  pause
  exit /b 1
)
"%NODE%" listen.mjs
pause
