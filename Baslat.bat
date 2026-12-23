@echo off
cd /d "%~dp0"
if exist "node_modules\electron\dist\electron.exe" (
    start "" "node_modules\electron\dist\electron.exe" "."
) else if exist "release\win-unpacked\System Manager Pro.exe" (
    start "" "release\win-unpacked\System Manager Pro.exe"
) else (
    echo System Manager Pro bulunamadi. Once "npm install && npm run build" calistirin.
    pause
)
