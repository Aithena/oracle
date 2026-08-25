@echo off
cd /d "%~dp0"

where npm >nul 2>&1
if errorlevel 1 (
  echo 未找到 npm，请先安装 Node.js，然后重新双击本文件。
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo 首次启动，正在安装依赖...
  call npm install
  if errorlevel 1 (
    echo 依赖安装失败。
    pause
    exit /b 1
  )
)

start "" wscript //nologo "%~dp0scripts\launch-oracle.vbs"
exit /b 0
