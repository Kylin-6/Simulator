@echo off
setlocal
cd /d "%~dp0"
title ARTINX-Soul (A-SOUL)
if exist "ARTINX-Soul.exe" goto packaged
if not exist "scripts\prepare_play.cjs" goto legacy
call bun scripts\prepare_play.cjs
if errorlevel 1 goto failed
if /i "%~1"=="--no-open" (
  "player\target\release\artinx-player.exe" %*
  goto result
)
python -B scripts\package_full.py --engine player\target\release\artinx-player.exe --play
goto result
:packaged
if /i "%~1"=="--no-open" (
  cd /d "%~dp0resources\game"
  "artinx-player.exe" %*
  goto result
)
set "ELECTRON_RUN_AS_NODE="
start "" "%~dp0ARTINX-Soul.exe"
goto result
:legacy
if not exist "artinx-player.exe" goto failed
"artinx-player.exe" --open --exit-with-browser %*
:result
if not errorlevel 1 exit /b 0
:failed
pause
exit /b 1
