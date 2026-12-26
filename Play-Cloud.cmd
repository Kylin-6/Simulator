@echo off
setlocal
cd /d "%~dp0"
title ARTINX-Soul Cloud Room
if not exist "runtime\python.exe" (
    echo Extract the complete Windows cloud game ZIP before starting Play-Cloud.cmd.
    pause
    exit /b 1
)
echo Keep this window open while playing. Press Ctrl+C to disconnect.
if "%~1"=="" (
    "runtime\python.exe" -I -B -X utf8 scripts\play_cloud.py
) else if "%~1"=="--no-open" (
    "runtime\python.exe" -I -B -X utf8 scripts\play_cloud.py --no-open
) else if "%~2"=="--no-open" (
    "runtime\python.exe" -I -B -X utf8 scripts\play_cloud.py "%~f1" --no-open
) else (
    "runtime\python.exe" -I -B -X utf8 scripts\play_cloud.py "%~f1"
)
if errorlevel 1 (
    pause
    exit /b 1
)
