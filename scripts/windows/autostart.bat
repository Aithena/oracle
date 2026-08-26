@echo off
setlocal EnableExtensions

set "ROOT=%~dp0..\.."
cd /d "%ROOT%"

set "PORT=18908"
set "STRICT_PORT=1"
set "LOG_DIR=%ROOT%logs"
set "LOG_FILE=%LOG_DIR%\autostart.log"

if not exist "%LOG_DIR%" mkdir "%LOG_DIR%"

call :log "Starting ORACLE (port %PORT%)"

call :ensure_node
if errorlevel 1 (
  call :log "ERROR: npm not found. Install Node.js or add it to PATH."
  exit /b 1
)

curl -fsS "http://127.0.0.1:%PORT%/api/health" >nul 2>&1
if %errorlevel%==0 (
  call :log "Already healthy on port %PORT%, skip"
  exit /b 0
)

if not exist "%ROOT%web\dist\index.html" (
  call :log "Building web dashboard (first run)..."
  call npm run web:build >> "%LOG_FILE%" 2>&1
  if errorlevel 1 (
    call :log "ERROR: web:build failed"
    exit /b 1
  )
)

call :log "Launching worker..."
call npm run start:local >> "%LOG_FILE%" 2>&1
set "EXIT_CODE=%errorlevel%"
call :log "Worker exited with code %EXIT_CODE%"
exit /b %EXIT_CODE%

:ensure_node
where npm >nul 2>&1
if %errorlevel%==0 exit /b 0
if exist "%ProgramFiles%\nodejs\npm.cmd" (
  set "PATH=%ProgramFiles%\nodejs;%PATH%"
  exit /b 0
)
if exist "%LocalAppData%\Programs\nodejs\npm.cmd" (
  set "PATH=%LocalAppData%\Programs\nodejs;%PATH%"
  exit /b 0
)
exit /b 1

:log
echo [%date% %time%] %~1>> "%LOG_FILE%"
exit /b 0
