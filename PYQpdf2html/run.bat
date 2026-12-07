@echo off
cd /d "%~dp0"

set "PY=.venv\Scripts\python.exe"
if not exist "%PY%" (
    echo [ERROR] Virtual environment not found at "%~dp0.venv"
    pause
    exit /b 1
)

if not exist ".env" (
    if exist ".env.example" (
        copy ".env.example" ".env" >nul
        echo [INFO] Created .env from .env.example. Please paste your GEMINI_API_KEY in .env and save!
        notepad ".env"
    )
)

echo Launching PYQpdf2html Web Dashboard at http://localhost:8765 ...
start "" http://localhost:8765
"%PY%" main.py dashboard
pause
