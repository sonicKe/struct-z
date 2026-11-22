@echo off
setlocal
cd /d "%~dp0"
if "%POWER2D_PORT%"=="" set POWER2D_PORT=8010
echo FP POWER 2D
echo http://127.0.0.1:%POWER2D_PORT%
python -m uvicorn server.main:app --host 127.0.0.1 --port %POWER2D_PORT%
endlocal
