@echo off
setlocal
set "adb=%~dp0.platform-tools.local\platform-tools\adb.exe"
if not exist "%adb%" set "adb=adb.exe"

"%adb%" -d get-state >nul 2>&1
if errorlevel 1 (
    echo Connect Quest with a USB data cable, enable Developer Mode,
    echo and approve the USB debugging prompt inside the headset.
    "%adb%" devices
    pause
    exit /b 1
)

"%adb%" -d shell getprop ro.product.model | findstr /i "Quest" >nul
if errorlevel 1 (
    echo The connected USB device did not identify itself as a Quest.
    pause
    exit /b 1
)

"%adb%" -d reverse tcp:5173 tcp:5173
if errorlevel 1 (
    echo Failed to forward port 5173.
    pause
    exit /b 1
)

echo Open http://localhost:5173 in Meta Quest Browser and select Enter XR.
pause
