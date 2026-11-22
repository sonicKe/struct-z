$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

python .\launch_all.py
exit $LASTEXITCODE
