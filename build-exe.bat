@echo off
rem Builds dist\ChessAnalyzer-<version>.exe (portable, no installer). Needs Node.js 20+ on Windows.
cd /d "%~dp0"
call npm install || exit /b 1
call npm run exe || exit /b 1
echo.
echo Done: see the dist folder.
pause
