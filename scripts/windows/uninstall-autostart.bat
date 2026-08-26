@echo off
setlocal

set "SCRIPT_DIR=%~dp0"
set "TASK_NAME=ORACLE-Autostart"
set "SHORTCUT=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\ORACLE.lnk"

if exist "%SHORTCUT%" (
  del /f /q "%SHORTCUT%"
  echo Removed startup shortcut.
) else (
  echo Startup shortcut not found.
)

schtasks /Delete /TN "%TASK_NAME%" /F >nul 2>&1
if errorlevel 1 (
  echo Scheduled task not found ^(or already removed^).
) else (
  echo Removed scheduled task "%TASK_NAME%".
)

exit /b 0
