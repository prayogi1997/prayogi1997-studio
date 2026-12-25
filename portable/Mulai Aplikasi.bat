@echo off
title Prayogi1997 Html to Video Motion
cd /d "%~dp0"

if not exist "app\node.exe" (
  echo File aplikasi tidak lengkap.
  echo Klik kanan file ZIP, pilih "Extract All", lalu buka "Mulai Aplikasi" dari folder hasilnya.
  pause
  exit /b 1
)

"app\node.exe" "app\server.mjs"
if errorlevel 1 pause
