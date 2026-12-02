@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\pythonw.exe" (
  echo [HoloPet Importer] 正在初始化 Python 虚拟环境并安装依赖...
  py -m venv .venv
  if errorlevel 1 (
    echo 未检测到 Python，请先安装 Python 3.11+。
    pause
    exit /b 1
  )
  ".venv\Scripts\python.exe" -m pip install --upgrade pip
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt
  if errorlevel 1 (
    echo 依赖安装失败，请检查网络连接。
    pause
    exit /b 1
  )
)
start "" ".venv\Scripts\pythonw.exe" main.py
