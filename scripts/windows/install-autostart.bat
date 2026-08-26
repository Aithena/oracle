@echo off
setlocal EnableExtensions

set "SCRIPT_DIR=%~dp0"
set "ROOT=%SCRIPT_DIR%..\.."
set "VBS=%SCRIPT_DIR%autostart-hidden.vbs"
set "TASK_NAME=ORACLE-Autostart"
set "STARTUP_DIR=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "SHORTCUT=%STARTUP_DIR%\ORACLE.lnk"

echo Installing ORACLE autostart...
echo Port: 18908
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$s = (New-Object -ComObject WScript.Shell).CreateShortcut('%SHORTCUT%');" ^
  "$s.TargetPath = 'wscript.exe';" ^
  "$s.Arguments = '\"\"%VBS%\"\"';" ^
  "$s.WorkingDirectory = '%ROOT%';" ^
  "$s.Description = 'ORACLE local dashboard (port 18908)';" ^
  "$s.Save()"

if errorlevel 1 (
  echo Failed to create startup shortcut.
  exit /b 1
)

echo [1/2] Startup shortcut created:
echo       %SHORTCUT%
echo.

schtasks /Create ^
  /TN "%TASK_NAME%" ^
  /TR "wscript.exe \"%VBS%\"" ^
  /SC ONLOGON ^
  /RL LIMITED ^
  /F ^
  /DELAY 0000:45 >nul 2>&1

if errorlevel 1 (
  echo [2/2] Scheduled task skipped ^(optional; needs admin^).
  echo       Login startup shortcut is already installed.
) else (
  echo [2/2] Scheduled task created: %TASK_NAME%
)

echo.
echo Done. ORACLE starts after you log in ^(about 45s delay if task exists^).
echo Dashboard: http://127.0.0.1:18908/
echo Logs: %ROOT%\logs\autostart.log
echo.
echo To remove: scripts\windows\uninstall-autostart.bat
exit /b 0
