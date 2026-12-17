@echo off
chcp 65001 >nul
cd /d "%~dp0"
where npm >nul 2>nul
if errorlevel 1 (
  echo Нужен Node.js: скачайте его с https://nodejs.org и запустите этот файл снова.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Первый запуск: устанавливаю зависимости, это займёт минуту...
  call npm install
)
call npm start
