@echo off
rem stock-score: Kiwoom KR short-selling download (git pull -> 3-stock check -> full download)
set "CMDLINE=cd /c/Users/$USERNAME/stock-score 2>/dev/null || cd /e/GitHub/stock-score 2>/dev/null || cd ~/stock-score; git pull && echo '=== step 1: 3-stock check (look at the date range) ===' && KS_MAX=3 node tools/learn/2p_kiwoom_short.js; echo; echo 'If the first date is around 2011, press Enter to download everything (Ctrl+C to stop).'; read; node tools/learn/2p_kiwoom_short.js; echo; echo '--- done: press Enter to close ---'; read"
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
