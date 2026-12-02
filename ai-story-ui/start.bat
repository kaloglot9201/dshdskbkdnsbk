@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js не установлен. Скачай LTS с nodejs.org & pause & exit /b)
if not exist node_modules (
  echo Первый запуск: устанавливаю библиотеку для запуска моделей, нужен интернет...
  call npm install
)
start "" cmd /c "timeout /t 3 >nul & start http://localhost:3000"
node server.js
pause
