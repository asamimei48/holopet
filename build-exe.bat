@echo off
setlocal
cd /d "%~dp0"
title Build Clean HoloPet Release EXE
set "OUTPUT_DIR=%~dp0release\HoloPet"
set "RELEASE_EXE=%~dp0src-tauri\target\release\HoloPet.exe"

if not exist "%OUTPUT_DIR%" mkdir "%OUTPUT_DIR%"

echo Building HoloPet release executable...
call npm run tauri build
if errorlevel 1 (
  echo.
  echo Build failed. See the error above.
  pause
  exit /b 1
)

if not exist "%RELEASE_EXE%" (
  echo.
  echo Build reported success, but the release executable was not found:
  echo %RELEASE_EXE%
  pause
  exit /b 1
)

echo Preparing clean portable runtime folders...
for %%D in (characters model custom) do (
  if not exist "%OUTPUT_DIR%\%%D" mkdir "%OUTPUT_DIR%\%%D"
)
if exist "%~dp0characters\README.md" copy /y "%~dp0characters\README.md" "%OUTPUT_DIR%\characters\README.md" >nul

if not exist "%OUTPUT_DIR%\theme\00000" mkdir "%OUTPUT_DIR%\theme\00000"
robocopy "%~dp0theme\00000\assets" "%OUTPUT_DIR%\theme\00000\assets" /E /COPY:DAT /DCOPY:DAT /R:1 /W:1 /NFL /NDL /NJH /NJS /NP >nul
robocopy "%~dp0theme\00000\derived" "%OUTPUT_DIR%\theme\00000\derived" /E /COPY:DAT /DCOPY:DAT /R:1 /W:1 /NFL /NDL /NJH /NJS /NP >nul
robocopy "%~dp0theme\00000\source" "%OUTPUT_DIR%\theme\00000\source" /E /COPY:DAT /DCOPY:DAT /R:1 /W:1 /NFL /NDL /NJH /NJS /NP >nul
copy /y "%~dp0theme\00000\theme.json" "%OUTPUT_DIR%\theme\00000\theme.json" >nul
> "%OUTPUT_DIR%\theme\active.json" echo {"id":"00000"}

copy /y "%RELEASE_EXE%" "%OUTPUT_DIR%\HoloPet.exe" >nul
if errorlevel 1 (
  echo.
  echo Could not copy the executable to %OUTPUT_DIR%.
  pause
  exit /b 1
)

echo.
echo Clean portable release complete:
echo %OUTPUT_DIR%
echo Entry point: %OUTPUT_DIR%\HoloPet.exe
echo Run the standalone importer tool to import characters from hololive Dreams.
pause
