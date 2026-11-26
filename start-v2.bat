@echo off
cd /d "%~dp0"

if not exist ".env" (
    copy ".env.example" ".env" >nul
    echo Created .env from .env.example
)

echo Starting GyanPath V2 API Server...
start "GyanPath V2 - API" cmd /k "npm.cmd --workspace=@gyanpath/api run dev"

timeout /t 2 /nobreak >nul

echo Starting GyanPath V2 Web App (will open browser automatically)...
start "GyanPath V2 - Web" cmd /k "npm.cmd --workspace=@gyanpath/web run dev"
