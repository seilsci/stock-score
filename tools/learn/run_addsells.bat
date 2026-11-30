@echo off
rem stock-score: add 3 sells (2026-11-30) to my journal. git pull -> dry run -> Enter -> save
set "CMDLINE=cd /c/Users/$USERNAME/stock-score 2>/dev/null || cd /e/GitHub/stock-score 2>/dev/null || cd ~/stock-score; git pull && node tools/kiwoom/add_sells.js; echo; echo 'Check the lines above. Press Enter to SAVE (Ctrl+C or close the window to cancel).'; read; node tools/kiwoom/add_sells.js --apply; echo; echo '--- done: press Enter to close ---'; read"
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
