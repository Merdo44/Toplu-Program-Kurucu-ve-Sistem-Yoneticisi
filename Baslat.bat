@echo off
cd /d "%~dp0"
if exist "release\win-unpacked\System Manager Pro.exe" (
    start "" "release\win-unpacked\System Manager Pro.exe"
) else if exist "release\SystemManagerPro-2.3.3-x64-Portable.exe" (
    start "" "release\SystemManagerPro-2.3.3-x64-Portable.exe"
) else (
    start "" "node_modules\electron\dist\electron.exe" "."
)
