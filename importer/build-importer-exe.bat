@echo off
setlocal
cd /d "%~dp0"
title Build HoloPetImporter.exe

if not exist ".venv\Scripts\python.exe" (
  echo 未检测到 .venv，请先运行一次 start-importer.bat 或手动安装 requirements.txt。
  pause
  exit /b 1
)

echo 正在打包独立可执行文件 HoloPetImporter.exe ...
".venv\Scripts\python.exe" -m PyInstaller ^
  --noconfirm ^
  --clean ^
  --onefile ^
  --windowed ^
  --name HoloPetImporter ^
  --add-data "data\master;data\master" ^
  --exclude-module PySide6.QtWebEngineCore ^
  --exclude-module PySide6.QtWebEngineWidgets ^
  --exclude-module PySide6.QtWebEngineQuick ^
  --exclude-module PySide6.QtPdf ^
  --exclude-module PySide6.QtPdfWidgets ^
  --exclude-module PySide6.QtQuick ^
  --exclude-module PySide6.QtQml ^
  --exclude-module PySide6.Qt3DCore ^
  --exclude-module PySide6.Qt3DRender ^
  --exclude-module PySide6.QtMultimedia ^
  --exclude-module PySide6.QtCharts ^
  --exclude-module PySide6.QtDataVisualization ^
  main.py

if errorlevel 1 (
  echo.
  echo 打包失败，请检查上方日志。
  pause
  exit /b 1
)

echo.
echo 打包成功！产物位置：
echo %~dp0dist\HoloPetImporter.exe
echo 可直接将该 EXE 放到 HoloPet 根目录与 HoloPet.exe 同级运行。
pause
