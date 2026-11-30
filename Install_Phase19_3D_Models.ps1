[CmdletBinding()]
param(
    [string]$ProjectPath = $PSScriptRoot
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Write-Step([string]$Message) {
    Write-Host "`n== $Message ==" -ForegroundColor Cyan
}

function Download-VerifiedGlb([string]$Url, [string]$Destination, [string]$Label) {
    if (Test-Path -LiteralPath $Destination) {
        $existing = [System.IO.File]::ReadAllBytes($Destination)
        if ($existing.Length -gt 4096 -and [System.Text.Encoding]::ASCII.GetString($existing, 0, 4) -eq 'glTF') {
            Write-Host "  Reusing $Label" -ForegroundColor DarkGray
            return
        }
    }
    Write-Host "  Downloading $Label ..."
    Invoke-WebRequest -Uri $Url -OutFile $Destination -UseBasicParsing -TimeoutSec 120
    $bytes = [System.IO.File]::ReadAllBytes($Destination)
    if ($bytes.Length -le 4096 -or [System.Text.Encoding]::ASCII.GetString($bytes, 0, 4) -ne 'glTF') {
        throw "Downloaded file is not a valid GLB: $Label"
    }
    Write-Host "  OK: $Label ($([math]::Round($bytes.Length / 1KB, 1)) KB)" -ForegroundColor Green
}

if (-not (Test-Path -LiteralPath $ProjectPath)) {
    throw "Project folder not found: $ProjectPath"
}
if (-not (Test-Path -LiteralPath (Join-Path $ProjectPath 'js\main.js'))) {
    throw 'The selected folder does not look like VisDrone-3D-Phase3 (js\main.js is missing).'
}
if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'js\modelAssets.js'))) {
    throw 'Patch source files were not found. Extract the complete Phase 19 ZIP before running this script.'
}

$requiredFiles = @('js\main.js', 'js\vehicles.js', 'js\drone.js')
foreach ($relative in $requiredFiles) {
    if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot $relative))) {
        throw "Patch is incomplete: $relative is missing."
    }
}

Write-Step 'Checking Phase 17 safety files'
foreach ($relative in @('backend\control\target_memory.py', 'backend\control\ibvs.py', 'backend\control\test_target_memory.py')) {
    if (-not (Test-Path -LiteralPath (Join-Path $ProjectPath $relative))) {
        throw "Phase 17 file is missing: $relative. No files were changed."
    }
}

$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
Write-Step 'Downloading and verifying local 3D assets'
$staging = Join-Path $ProjectPath ".phase19_model_staging_$stamp"
$modelStage = Join-Path $staging 'models'
$basisStage = Join-Path $staging 'basis'
New-Item -ItemType Directory -Force -Path $modelStage, $basisStage | Out-Null

$assets = @(
    @{ File = 'family_sedan_lod2.glb'; Url = 'https://tevy.dev/models/family-sedan/v1/lod2.glb'; Label = 'Family sedan (CC0)' },
    @{ File = 'family_estate_car_lod2.glb'; Url = 'https://tevy.dev/models/estate-car/v1/lod2.glb'; Label = 'Family estate car (CC0)' },
    @{ File = 'rally_car_lod2.glb'; Url = 'https://tevy.dev/models/rally-car/v1/lod2.glb'; Label = 'Compact hatchback (CC0)' },
    @{ File = 'delivery_van_lod2.glb'; Url = 'https://tevy.dev/models/delivery-van/v1/lod2.glb'; Label = 'Delivery van (CC0)' },
    @{ File = 'city_bus_lod2.glb'; Url = 'https://tevy.dev/models/city-bus/v1/lod2.glb'; Label = 'City bus (CC0)' },
    @{ File = 'tow_truck_lod2.glb'; Url = 'https://tevy.dev/models/tow-truck/v1/lod2.glb'; Label = 'Tow truck (CC0)' },
    @{ File = 'casual_walker_lod2.glb'; Url = 'https://tevy.dev/models/casual-walker/v1/lod2.glb'; Label = 'Casual pedestrian (CC0)' },
    @{ File = 'hiker_lod2.glb'; Url = 'https://tevy.dev/models/hiker/v1/lod2.glb'; Label = 'Second pedestrian (CC0)' },
    @{ File = 'quadcopter.glb'; Url = 'https://files.innerscene.com/library/quadcopter-with-flight-electronics-a25968c1/7bbe389047145edeb575/quadcopter-original.glb'; Label = 'Quadcopter (CC0)' }
)
foreach ($asset in $assets) {
    $stagedFile = Join-Path $modelStage $asset.File
    $installedFile = Join-Path (Join-Path $ProjectPath 'assets\models') $asset.File
    $reused = $false
    if (Test-Path -LiteralPath $installedFile) {
        $existingBytes = [System.IO.File]::ReadAllBytes($installedFile)
        if ($existingBytes.Length -gt 4096 -and [System.Text.Encoding]::ASCII.GetString($existingBytes, 0, 4) -eq 'glTF') {
            Copy-Item -LiteralPath $installedFile -Destination $stagedFile -Force
            Write-Host "  Reusing installed $($asset.Label)" -ForegroundColor DarkGray
            $reused = $true
        }
    }
    if (-not $reused) {
        Download-VerifiedGlb -Url $asset.Url -Destination $stagedFile -Label $asset.Label
    }
}

# Tevy LOD2 models use KTX2 textures and Meshopt-compressed geometry.
$basisFiles = @(
    @{ File = 'basis_transcoder.js'; Url = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/basis/basis_transcoder.js' },
    @{ File = 'basis_transcoder.wasm'; Url = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/basis/basis_transcoder.wasm' }
)
foreach ($item in $basisFiles) {
    $path = Join-Path $basisStage $item.File
    Invoke-WebRequest -Uri $item.Url -OutFile $path -UseBasicParsing -TimeoutSec 120
    if (-not (Test-Path -LiteralPath $path) -or (Get-Item -LiteralPath $path).Length -lt 1024) {
        throw "Basis transcoder download failed: $($item.File)"
    }
}

Write-Step 'Backing up and installing the model loader'
$backup = Join-Path $ProjectPath "backups\before_phase19_models_$stamp"
New-Item -ItemType Directory -Force -Path $backup | Out-Null
$state = [ordered]@{
    hadModelsDirectory = Test-Path -LiteralPath (Join-Path $ProjectPath 'assets\models')
    hadBasisDirectory = Test-Path -LiteralPath (Join-Path $ProjectPath 'assets\basis')
    hadModelAssetsLoader = Test-Path -LiteralPath (Join-Path $ProjectPath 'js\modelAssets.js')
}
$state | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $backup '_phase19_state.json') -Encoding UTF8
$filesToInstall = @('js\main.js', 'js\vehicles.js', 'js\drone.js', 'js\modelAssets.js')
foreach ($relative in @('assets\models', 'assets\basis')) {
    $source = Join-Path $ProjectPath $relative
    if (Test-Path -LiteralPath $source) {
        $destination = Join-Path $backup $relative
        New-Item -ItemType Directory -Force -Path (Split-Path $destination) | Out-Null
        Copy-Item -LiteralPath $source -Destination $destination -Recurse -Force
    }
}

foreach ($relative in $filesToInstall) {
    $source = Join-Path $ProjectPath $relative
    if (Test-Path -LiteralPath $source) {
        $destination = Join-Path $backup $relative
        New-Item -ItemType Directory -Force -Path (Split-Path $destination) | Out-Null
        Copy-Item -LiteralPath $source -Destination $destination -Force
    }
}

foreach ($relative in $filesToInstall) {
    $source = Join-Path $PSScriptRoot $relative
    $destination = Join-Path $ProjectPath $relative
    New-Item -ItemType Directory -Force -Path (Split-Path $destination) | Out-Null
    Copy-Item -LiteralPath $source -Destination $destination -Force
}

$modelsDestination = Join-Path $ProjectPath 'assets\models'
$basisDestination = Join-Path $ProjectPath 'assets\basis'
New-Item -ItemType Directory -Force -Path $modelsDestination, $basisDestination | Out-Null
Copy-Item -Path (Join-Path $modelStage '*') -Destination $modelsDestination -Force
Copy-Item -Path (Join-Path $basisStage '*') -Destination $basisDestination -Force

$manifest = [ordered]@{
    phase = '19 - Imported 3D Models'
    installed_at = (Get-Date).ToString('o')
    sources = $assets | ForEach-Object {
        $filePath = Join-Path $modelsDestination $_.File
        [ordered]@{
            file = $_.File
            source = $_.Url
            license = 'CC0 1.0'
            bytes = (Get-Item -LiteralPath $filePath).Length
            sha256 = (Get-FileHash -LiteralPath $filePath -Algorithm SHA256).Hash
        }
    }
    basis_transcoder = 'Three.js r160 Basis Universal transcoder, local copy'
}
$manifest | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $ProjectPath 'assets\models\PHASE19_ASSET_MANIFEST.json') -Encoding UTF8

Remove-Item -LiteralPath $staging -Recurse -Force

Write-Step 'Installation complete'
Write-Host "Backup: $backup" -ForegroundColor Green
Write-Host 'Installed only: js\main.js, js\vehicles.js, js\drone.js, js\modelAssets.js, and assets\models / assets\basis.' -ForegroundColor Green
Write-Host 'Backend, Phase 17 tracking/IBVS files, UI layout, CSS, camera settings, and model weights were not changed.' -ForegroundColor Green
Write-Host 'Restart the frontend and hard-refresh the browser with Ctrl+F5.' -ForegroundColor Yellow
