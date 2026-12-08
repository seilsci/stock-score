@echo off
rem stock-score: git pull + tools/learn/exp.sh (experiment runner)
for /f "usebackq delims=" %%a in (`powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('DART_KEY','User')"`) do set "DART_KEY=%%a"
for /f "usebackq delims=" %%a in (`powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('KIWOOM_APPKEY','User')"`) do set "KIWOOM_APPKEY=%%a"
for /f "usebackq delims=" %%a in (`powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('KRX_COOKIE','User')"`) do set "KRX_COOKIE=%%a"
set "CMDLINE=cd /c/Users/$USERNAME/stock-score 2>/dev/null || cd /e/GitHub/stock-score 2>/dev/null || cd ~/stock-score; git pull && bash tools/learn/exp.sh; echo; echo '--- done: press Enter to close ---'; read"
if exist "%ProgramFiles%\Git\git-bash.exe" (
  start "" "%ProgramFiles%\Git\git-bash.exe" -c "%CMDLINE%"
  exit /b 0
)
if exist "%LocalAppData%\Programs\Git\git-bash.exe" (
  start "" "%LocalAppData%\Programs\Git\git-bash.exe" -c "%CMDLINE%"
  exit /b 0
)
if exist "C:\msys64\msys2_shell.cmd" (
  "C:\msys64\msys2_shell.cmd" -ucrt64 -c "%CMDLINE%"
  exit /b 0
)
echo Git Bash not found. In the bash window run:  cygpath -w /
echo and tell Claude the result.
pause
