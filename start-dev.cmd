@echo off
rem Запуск dev-сервера Vite из папки проекта (относительные пути).
cd /d "%~dp0"
echo === PRM Service: dev-сервер на http://localhost:5174 ===
node node_modules\vite\bin\vite.js --host > dev.log 2>&1
