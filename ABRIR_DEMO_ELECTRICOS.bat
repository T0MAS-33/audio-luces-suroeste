@echo off
title ELECTROVOLT - DEMO ALMACEN DE ELECTRICOS (PUERTO 3050)
cd /d "%~dp0"
start "" "http://localhost:3050"
npx tsx server/index.ts
