@echo off
rem stock-score: git pull + dry run only (nothing is saved). To save, run run_addsells_save.bat
for /f "usebackq delims=" %%a in (`powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('KIWOOM_NOTIFY_KEY','User')"`) do set "KIWOOM_NOTIFY_KEY=%%a"
set "CMDLINE=cd /c/Users/$USERNAME/stock-score 2>/dev/null || cd /e/GitHub/stock-score 2>/dev/null || cd ~/stock-score; git pull && node tools/kiwoom/add_sells.js; echo; echo '--- dry run only, nothing saved. Press Enter to close ---'; read"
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
