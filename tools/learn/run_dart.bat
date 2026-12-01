@echo off
rem stock-score: DART download (resumes; stops at daily limit, run again tomorrow). Needs DART_KEY in Windows user env.
set "CMDLINE=cd /c/Users/$USERNAME/stock-score 2>/dev/null || cd /e/GitHub/stock-score 2>/dev/null || cd ~/stock-score; git pull; export DART_KEY=$(powershell.exe -NoProfile -Command \"[Environment]::GetEnvironmentVariable('DART_KEY','User')\" | tr -d '\r'); if [ -z \"$DART_KEY\" ]; then echo 'DART_KEY not found'; else node tools/learn/2n_dart.js; fi; echo; echo '--- done: press Enter to close ---'; read"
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
