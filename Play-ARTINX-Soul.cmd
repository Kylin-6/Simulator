@echo off
setlocal
cd /d "%~dp0"
title ARTINX-Soul (A-SOUL)
set "PLAYER=artinx-player.exe"
if not exist "scripts\prepare_play.cjs" if exist "%PLAYER%" goto launch
if not exist "package.json" goto failed
set "PLAYER=player\target\release\artinx-player.exe"
call bun scripts\prepare_play.cjs
if errorlevel 1 goto failed
:launch
echo Keep this window open while playing. Press Ctrl+C to stop.
"%PLAYER%" --open %*
if not errorlevel 1 exit /b 0
:failed
pause
exit /b 1
