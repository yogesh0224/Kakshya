@echo off
setlocal
cd /d "%~dp0.."
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verify_local_windows.ps1 %*
exit /b %ERRORLEVEL%
