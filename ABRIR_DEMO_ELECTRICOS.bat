@echo off
title AUDIO LUCES SUR-OESTE - POS E INVENTARIO (PUERTO 3050)
cd /d "%~dp0"
start "" "http://localhost:3050"
npx tsx server/index.ts
