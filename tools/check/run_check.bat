@echo off
rem stock-score: consistency check (read-only). Opens Git Bash, git pull, runs node tools/check/consistency.js
set "CMDLINE=cd /c/Users/$USERNAME/stock-score 2>/dev/null || cd /e/GitHub/stock-score 2>/dev/null || cd ~/stock-score; git pull; node tools/check/consistency.js; echo; echo '--- done: press Enter to close ---'; read"
if exist "%ProgramFiles%\Git\git-bash.exe" (
  start "" "%ProgramFiles%\Git\git-bash.exe" -c "%CMDLINE%"
  exit /b 0
)
if exist "%LocalAppData%\Programs\Git\git-bash.exe" (
  start "" "%LocalAppData%\Programs\Git\git-bash.exe" -c "%CMDLINE%"
  exit /b 0
)
echo Git Bash not found.
pause
