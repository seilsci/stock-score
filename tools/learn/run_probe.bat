@echo off
rem stock-score: Kiwoom data TR probe (git pull -> probe -> shows response shapes). Nothing is saved to the journal, no orders.
set "CMDLINE=cd /c/Users/$USERNAME/stock-score 2>/dev/null || cd /e/GitHub/stock-score 2>/dev/null || cd ~/stock-score; git pull && node tools/learn/2q_kiwoom_probe.js; echo; echo '--- done: take a screenshot of the lines above. Press Enter to close ---'; read"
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
