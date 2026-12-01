@echo off
rem stock-score: DART download (resumes; stops at daily limit, run again tomorrow). Needs DART_KEY in Windows user env.
for /f "usebackq delims=" %%a in (`powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('DART_KEY','User')"`) do set "DART_KEY=%%a"
if "%DART_KEY%"=="" (
  echo DART_KEY not found in Windows user environment variables.
  pause
  exit /b 1
)
set "CMDLINE=cd /c/Users/$USERNAME/stock-score 2>/dev/null || cd /e/GitHub/stock-score 2>/dev/null || cd ~/stock-score; git pull; node tools/learn/2n_dart.js; echo; echo '--- done: press Enter to close ---'; read"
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
