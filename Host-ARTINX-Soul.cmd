@echo off
setlocal
cd /d "%~dp0"
title ARTINX-Soul (A-SOUL)
set "PLAYER=artinx-player.exe"
if exist "%PLAYER%" goto launch
if not exist "package.json" goto failed
set "PLAYER=player\target\release\artinx-player.exe"
if not exist "%PLAYER%" goto setup
if exist "frontend\dist\build.txt" goto launch
:setup
call bun run setup
if errorlevel 1 goto failed
:launch
echo Keep this window open while playing. Press Ctrl+C to stop.
"%PLAYER%" --dedicated --open %*
if not errorlevel 1 exit /b 0
:failed
pause
exit /b 1
