@echo off
title Prayogi1997 Html to Video Motion
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js belum terpasang.
  echo Unduh versi LTS di https://nodejs.org, pasang, lalu buka file ini lagi.
  pause
  exit /b 1
)

curl -s -f -o nul http://localhost:5173/api/render
if not errorlevel 1 (
  echo Aplikasi sudah berjalan. Membuka browser...
  start "" http://localhost:5173
  exit /b 0
)

if not exist "node_modules\vite" (
  echo Menyiapkan aplikasi untuk pertama kali. Butuh internet, mohon tunggu...
  call npm install
  if errorlevel 1 (
    echo Persiapan gagal. Periksa koneksi internet, lalu coba lagi.
    pause
    exit /b 1
  )
)

echo Membuka aplikasi. Biarkan jendela ini terbuka selama aplikasi dipakai.
echo Untuk berhenti, tutup jendela ini.
call npm start
pause
