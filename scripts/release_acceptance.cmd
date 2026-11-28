@echo off
setlocal
cd /d "%~dp0.."
echo === Kakshya release candidate: source and frontend only ===
git rev-parse HEAD
if errorlevel 1 exit /b 1
git diff --quiet
if errorlevel 1 goto dirty
git diff --cached --quiet
if errorlevel 1 goto dirty
python scripts\no_db_verify.py
if errorlevel 1 exit /b 1
call npm run check
if errorlevel 1 exit /b 1
git diff --quiet
if errorlevel 1 goto dirty
git diff --cached --quiet
if errorlevel 1 goto dirty
echo.
echo SOURCE AND FRONTEND GATE PASSED. Database, browser, concurrency and release approval remain separate.
exit /b 0
:dirty
echo HOLD: tracked files differ from HEAD. Preserve local edits before recording release evidence.
exit /b 2
