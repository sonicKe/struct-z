$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

if (-not $env:POWER2D_PORT) {
    $env:POWER2D_PORT = "8010"
}

Write-Host "FP POWER 2D" -ForegroundColor Cyan
Write-Host "http://127.0.0.1:$env:POWER2D_PORT" -ForegroundColor Green
python -m uvicorn server.main:app --host 127.0.0.1 --port $env:POWER2D_PORT
