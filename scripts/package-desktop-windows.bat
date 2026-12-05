@echo off
REM =============================================================================
REM Windows Desktop Package Builder for Mungil Engine (v7.1.0)
REM Generates portable Windows x64 launcher, PowerShell runner, and app payload
REM =============================================================================

setlocal enabledelayedexpansion

set DIST_DIR=build\dist\windows-x64
if not exist "%DIST_DIR%\bin" mkdir "%DIST_DIR%\bin"
if not exist "%DIST_DIR%\app" mkdir "%DIST_DIR%\app"

echo [Windows Packager] Building Mungil Engine Windows x64 Portable Distribution...

if not exist "dist" (
    call npm run build
)

xcopy /E /I /Y dist "%DIST_DIR%\app\dist" >nul
xcopy /E /I /Y public "%DIST_DIR%\app\public" >nul
xcopy /E /I /Y portable-core "%DIST_DIR%\app\portable-core" >nul
copy /Y package.json "%DIST_DIR%\app\package.json" >nul
copy /Y server.ts "%DIST_DIR%\app\server.ts" >nul

(
echo @echo off
echo title Mungil Engine v7.1.0 - Windows x64
echo set SCRIPT_DIR=%%~dp0
echo set APP_DIR=%%SCRIPT_DIR%..\app
echo where node ^>nul 2^>nul
echo if %%errorlevel% neq 0 ^(
echo     echo [ERROR] Node.js 20+ LTS is required to run Mungil Engine Desktop.
echo     echo Download from https://nodejs.org
echo     pause
echo     exit /b 1
echo ^)
echo cd /d "%%APP_DIR%%"
echo set NODE_ENV=production
echo set PORT=3000
echo start "" http://localhost:3000
echo npx --no-install tsx server.ts %%*
echo exit /b 0
) > "%DIST_DIR%\bin\Launch-MungilEngine.bat"

(
echo Write-Host "Launching Mungil Engine v7.1.0 Studio..." -ForegroundColor Cyan
echo $ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
echo $AppDir = Join-Path ^(Split-Path -Parent $ScriptDir^) "app"
echo if ^(Get-Command node -ErrorAction SilentlyContinue^) ^{
echo     Set-Location $AppDir
echo     $env:NODE_ENV = "production"
echo     if ^(-not $env:PORT^) ^{ $env:PORT = "3000" ^}
echo     Start-Process "http://localhost:$($env:PORT)"
echo     npx --no-install tsx server.ts
echo ^} else ^{
echo     Write-Error "Node.js 20+ LTS is required. Please install from https://nodejs.org"
echo ^}
) > "%DIST_DIR%\bin\Launch-MungilEngine.ps1"

echo [Windows Packager] Windows x64 package generated in %DIST_DIR%
