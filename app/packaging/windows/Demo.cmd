@echo off
setlocal
set "RENCAL_MOCK_ROOT=%~dp0sample"
if not exist "%RENCAL_MOCK_ROOT%\xdg\caldir\config.toml" (
  echo Extract the entire demo ZIP before starting renCal.
  pause
  exit /b 1
)
set "PATH=%~dp0bin\providers;%PATH%"
start "" /d "%RENCAL_MOCK_ROOT%" "%~dp0bin\renCal.exe"
