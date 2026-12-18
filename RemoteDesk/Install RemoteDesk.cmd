@echo off
rem Double-click to build and install RemoteDesk Host for the current user.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install-windows.ps1" %*
echo.
pause