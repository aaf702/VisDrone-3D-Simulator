[CmdletBinding()]
param(
    [string]$ProjectPath = $PSScriptRoot,
    [string]$BackupPath = ''
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $ProjectPath)) { throw "Project folder not found: $ProjectPath" }
if ([string]::IsNullOrWhiteSpace($BackupPath)) {
    $backupRoot = Join-Path $ProjectPath 'backups'
    $candidate = Get-ChildItem -LiteralPath $backupRoot -Directory -Filter 'before_phase19_models_*' -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (-not $candidate) { throw 'No Phase 19 backup was found.' }
    $BackupPath = $candidate.FullName
}
$stateFile = Join-Path $BackupPath '_phase19_state.json'
if (-not (Test-Path -LiteralPath $stateFile)) { throw "Backup state file missing: $stateFile" }
$state = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json

foreach ($relative in @('js\main.js', 'js\vehicles.js', 'js\drone.js')) {
    $source = Join-Path $BackupPath $relative
    if (-not (Test-Path -LiteralPath $source)) { throw "Backup source missing: $relative" }
}

foreach ($relative in @('js\main.js', 'js\vehicles.js', 'js\drone.js')) {
    Copy-Item -LiteralPath (Join-Path $BackupPath $relative) -Destination (Join-Path $ProjectPath $relative) -Force
}
$modelAssetsBackup = Join-Path $BackupPath 'js\modelAssets.js'
if ($state.hadModelAssetsLoader -and (Test-Path -LiteralPath $modelAssetsBackup)) {
    Copy-Item -LiteralPath $modelAssetsBackup -Destination (Join-Path $ProjectPath 'js\modelAssets.js') -Force
} else {
    Remove-Item -LiteralPath (Join-Path $ProjectPath 'js\modelAssets.js') -Force -ErrorAction SilentlyContinue
}

foreach ($entry in @(@{Name='models'; Had=$state.hadModelsDirectory}, @{Name='basis'; Had=$state.hadBasisDirectory})) {
    $current = Join-Path $ProjectPath "assets\$($entry.Name)"
    if (Test-Path -LiteralPath $current) { Remove-Item -LiteralPath $current -Recurse -Force }
    $previous = Join-Path $BackupPath "assets\$($entry.Name)"
    if ($entry.Had -and (Test-Path -LiteralPath $previous)) {
        New-Item -ItemType Directory -Force -Path (Split-Path $current) | Out-Null
        Copy-Item -LiteralPath $previous -Destination $current -Recurse -Force
    }
}
Write-Host 'Phase 19 model integration has been rolled back.' -ForegroundColor Green
Write-Host "Restored from: $BackupPath" -ForegroundColor Cyan
Write-Host 'Backend, Phase 17, UI and model weights were not changed by the Phase 19 patch.' -ForegroundColor Green
