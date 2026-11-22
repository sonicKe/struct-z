@echo off
cd /d "%~dp0"
python launch_all.py
if errorlevel 1 pause
