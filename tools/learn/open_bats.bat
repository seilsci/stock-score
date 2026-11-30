@echo off
rem stock-score: git pull, then open the folder that holds the .bat files (tools\learn)
set "REPO=%USERPROFILE%\stock-score"
if not exist "%REPO%\.git" set "REPO=E:\GitHub\stock-score"
if not exist "%REPO%\.git" (
  echo stock-score folder not found.
  pause
  exit /b 1
)
cd /d "%REPO%"
set "GIT=git"
where git >nul 2>nul || set "GIT=%ProgramFiles%\Git\cmd\git.exe"
"%GIT%" pull
start "" explorer "%REPO%\tools\learn"
echo.
echo Done. The tools\learn folder is open. Press any key to close.
pause >nul
