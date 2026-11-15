@echo off
cd /d "%~dp0"
echo Silicon Desk  http://127.0.0.1:8000/
python -m uvicorn server.main:app --host 127.0.0.1 --port 8000
