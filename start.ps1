$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

Write-Host "Silicon Desk  http://127.0.0.1:8000/" -ForegroundColor Cyan
python -m uvicorn server.main:app --host 127.0.0.1 --port 8000
