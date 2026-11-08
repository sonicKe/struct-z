$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

$version = (Get-Content -LiteralPath (Join-Path $PSScriptRoot "VERSION") -Raw).Trim()
$releaseBase = "StructZ-V$version"
$distDir = Join-Path $PSScriptRoot "dist"
$releasesDir = Join-Path $PSScriptRoot "releases"
$exePath = Join-Path $distDir "StructZ.exe"
$winZip = Join-Path $releasesDir "$releaseBase-win64.zip"
$sourceZip = Join-Path $releasesDir "$releaseBase-source.zip"
$checksumsPath = Join-Path $releasesDir "SHA256SUMS-V$version.txt"

Write-Host "Building STRUCT.Z $version..." -ForegroundColor Cyan
python -m PyInstaller --noconfirm --clean StructZ.spec
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $exePath)) {
    throw "PyInstaller build failed."
}

New-Item -ItemType Directory -Path $releasesDir -Force | Out-Null
$stage = Join-Path $env:TEMP ("structz-release-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $stage | Out-Null

try {
    $winStage = Join-Path $stage "$releaseBase-win64"
    New-Item -ItemType Directory -Path $winStage | Out-Null
    Copy-Item -LiteralPath $exePath -Destination $winStage
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "VERSION") -Destination $winStage
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "README-Windows.txt") -Destination $winStage
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "RELEASE_NOTES_V$version.md") -Destination $winStage
    Remove-Item -LiteralPath $winZip -ErrorAction SilentlyContinue
    Compress-Archive -Path (Join-Path $winStage "*") -DestinationPath $winZip -CompressionLevel Optimal

    $sourceStage = Join-Path $stage "$releaseBase-source"
    New-Item -ItemType Directory -Path $sourceStage | Out-Null
    $sourceDirectories = @("public", "server", "tests", "vendor")
    $sourceFiles = @(
        ".gitignore",
        "README-Windows.txt",
        "VERSION",
        "package.json",
        "requirements.txt",
        "requirements-build.txt",
        "launcher.py",
        "StructZ.spec",
        "build_release.ps1",
        "start.bat",
        "start.ps1"
    )

    foreach ($directoryName in $sourceDirectories) {
        $sourceDirectory = Join-Path $PSScriptRoot $directoryName
        $files = Get-ChildItem -LiteralPath $sourceDirectory -Recurse -File -Force |
            Where-Object {
                $_.Name -notlike ".*" -and
                $_.FullName -notmatch '[\\/](__pycache__|\.pytest_cache)[\\/]' -and
                $_.Extension -notin @(".pyc", ".pyo")
            }
        foreach ($file in $files) {
            $relative = $file.FullName.Substring($PSScriptRoot.Length).TrimStart([char]"\")
            $target = Join-Path $sourceStage $relative
            New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
            Copy-Item -LiteralPath $file.FullName -Destination $target
        }
    }
    foreach ($fileName in $sourceFiles) {
        $sourceFile = Join-Path $PSScriptRoot $fileName
        if (-not (Test-Path -LiteralPath $sourceFile)) {
            throw "Missing source release file: $fileName"
        }
        Copy-Item -LiteralPath $sourceFile -Destination $sourceStage
    }
    Get-ChildItem -LiteralPath $PSScriptRoot -File -Filter "*.md" |
        ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $sourceStage }

    Remove-Item -LiteralPath $sourceZip -ErrorAction SilentlyContinue
    Compress-Archive -Path (Join-Path $sourceStage "*") -DestinationPath $sourceZip -CompressionLevel Optimal

    $exeHash = (Get-FileHash -LiteralPath $exePath -Algorithm SHA256).Hash.ToLowerInvariant()
    $winHash = (Get-FileHash -LiteralPath $winZip -Algorithm SHA256).Hash.ToLowerInvariant()
    $sourceHash = (Get-FileHash -LiteralPath $sourceZip -Algorithm SHA256).Hash.ToLowerInvariant()
    @(
        "$exeHash  StructZ.exe",
        "$winHash  $releaseBase-win64.zip",
        "$sourceHash  $releaseBase-source.zip"
    ) | Set-Content -LiteralPath $checksumsPath -Encoding ASCII

    Write-Host "EXE:      $exePath" -ForegroundColor Green
    Write-Host "Windows:  $winZip" -ForegroundColor Green
    Write-Host "Source:   $sourceZip" -ForegroundColor Green
    Write-Host "Hashes:   $checksumsPath" -ForegroundColor Green
}
finally {
    if (Test-Path -LiteralPath $stage) {
        $tempRoot = [IO.Path]::GetFullPath($env:TEMP).TrimEnd([char]"\") + [char]"\"
        $stageFull = [IO.Path]::GetFullPath($stage)
        if ($stageFull.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase) -and
            (Split-Path -Leaf $stageFull).StartsWith("structz-release-", [StringComparison]::OrdinalIgnoreCase)) {
            Remove-Item -LiteralPath $stageFull -Recurse -Force
        }
    }
}
