$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $root
$state = Join-Path $root '.visdrone-runtime'
$venv = Join-Path $root '.venv'
$python = Join-Path $venv 'Scripts\python.exe'
$model = Join-Path $root 'models\best.pt'
$requirements = Join-Path $root 'requirements-local.txt'
$requirementsStamp = Join-Path $venv 'requirements.sha256'
$healthUrl = 'http://127.0.0.1:8000/health'
$uiUrl = 'http://127.0.0.1:8080/'
function Step([string]$s) { Write-Host "\`n=== $s ===" -ForegroundColor Cyan }
function Fail([string]$s) { throw $s }
function PortFree([int]$port) {
  $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
  try { $listener.Start(); return $true } catch { return $false } finally { $listener.Stop() }
}
function GitBlobSha([string]$path) {
  $bytes = [IO.File]::ReadAllBytes($path)
  $headerText = "blob $($bytes.Length)"
  $header = [byte[]]::new($headerText.Length + 1)
  $headerBytes = [Text.Encoding]::ASCII.GetBytes($headerText)
  [Buffer]::BlockCopy($headerBytes,0,$header,0,$headerBytes.Length)
  $header[$header.Length - 1] = 0
  $all = [byte[]]::new($header.Length + $bytes.Length)
  [Buffer]::BlockCopy($header,0,$all,0,$header.Length)
  [Buffer]::BlockCopy($bytes,0,$all,$header.Length,$bytes.Length)
  $sha = [Security.Cryptography.SHA1]::Create()
  try { ([BitConverter]::ToString($sha.ComputeHash($all))).Replace('-','').ToLowerInvariant() } finally { $sha.Dispose() }
}
function Start-Tracked([string]$name,[string]$exe,[string[]]$arguments,[string]$cwd) {
  $out = Join-Path $state "$name.out.log"
  $err = Join-Path $state "$name.err.log"
  $p = Start-Process -FilePath $exe -ArgumentList $arguments -WorkingDirectory $cwd -WindowStyle Hidden -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
  Set-Content -LiteralPath (Join-Path $state "$name.pid") -Value $p.Id -Encoding ascii
  return $p
}
try {
  Step 'VisDrone 3D - Local launcher'
  if (-not (Test-Path $requirements)) { Fail 'requirements-local.txt is missing. Check the installed project folder.' }
  if (-not (Test-Path $python)) {
    $venvCreated = $false
    $launcher = Get-Command py.exe -ErrorAction SilentlyContinue
    if ($launcher) {
      Step 'Creating Python 3.11 environment with the Python launcher'
      & $launcher.Source -3.11 -m venv $venv
      if ($LASTEXITCODE -eq 0 -and (Test-Path $python)) { $venvCreated = $true }
    }
    if (-not $venvCreated) {
      $candidate = Join-Path $env:LOCALAPPDATA 'Programs\Python\Python311\python.exe'
      if (Test-Path $candidate) {
        Step 'Creating Python 3.11 environment'
        & $candidate -m venv $venv
        if ($LASTEXITCODE -eq 0 -and (Test-Path $python)) { $venvCreated = $true }
      }
    }
    if (-not $venvCreated) {
      $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
      if (-not $winget) { Fail 'Python 3.11 is missing and winget is unavailable. Install Python 3.11 and retry.' }
      Step 'Installing Python 3.11 for the current Windows user'
      & $winget.Source install --id Python.Python.3.11 --exact --scope user --silent --accept-package-agreements --accept-source-agreements
      if ($LASTEXITCODE -ne 0) { Fail 'Automatic Python installation via winget failed. Install Python 3.11 and retry.' }
      $launcher = Get-Command py.exe -ErrorAction SilentlyContinue
      if ($launcher) {
        Step 'Creating Python 3.11 environment'
        & $launcher.Source -3.11 -m venv $venv
        if ($LASTEXITCODE -eq 0 -and (Test-Path $python)) { $venvCreated = $true }
      }
    }
    if (-not $venvCreated) {
      $candidate = Join-Path $env:LOCALAPPDATA 'Programs\Python\Python311\python.exe'
      if (-not (Test-Path $candidate)) {
        $candidate = Join-Path $env:ProgramFiles 'Python311\python.exe'
      }
      if (Test-Path $candidate) {
        Step 'Creating Python 3.11 environment'
        & $candidate -m venv $venv
        if ($LASTEXITCODE -eq 0 -and (Test-Path $python)) { $venvCreated = $true }
      }
    }
    if (-not $venvCreated) { Fail 'Could not create a Python 3.11 virtual environment. Install Python 3.11 and retry.' }
  }
  Step 'Checking model weights'
  New-Item -ItemType Directory -Force -Path (Split-Path $model) | Out-Null
  $expectedBytes = 19207258
  $expectedBlob = 'de625ddd2d8a53889ee35ccd4c69486475bbf30b'
  $downloadedModel = $false
  if (-not (Test-Path $model)) {
    $source = 'https://raw.githubusercontent.com/aaf702/VisDrone-Object-Detection-Tracking/a9a9cfe3684ec94a37a538c0c99bb2e043658788/best.pt'
    Invoke-WebRequest -Uri $source -OutFile $model
    $downloadedModel = $true
  }
  if ((Get-Item $model).Length -lt 1048576) {
    Fail 'models\best.pt is missing or incomplete.'
  }
  if ($downloadedModel -and ((Get-Item $model).Length -ne $expectedBytes -or (GitBlobSha $model) -ne $expectedBlob)) {
    Remove-Item -LiteralPath $model -Force -ErrorAction SilentlyContinue
    Fail 'Downloaded model weights failed verification.'
  }
  Step 'Checking 3D model assets'
  $assetDir = Join-Path $root 'assets\models'
  $manifestFile = Join-Path $assetDir 'PHASE19_ASSET_MANIFEST.json'
  if (Test-Path $manifestFile) {
    $manifest = Get-Content -LiteralPath $manifestFile -Raw -Encoding UTF8 | ConvertFrom-Json
    foreach ($asset in $manifest.sources) {
      $assetPath = Join-Path $assetDir $asset.file
      $valid = $false
      $expectedAssetBytes = [long]$asset.bytes
      $expectedAssetHash = [string]$asset.sha256
      if (Test-Path $assetPath) {
        $existingAsset = Get-Item -LiteralPath $assetPath
        $existingHash = (Get-FileHash -LiteralPath $assetPath -Algorithm SHA256).Hash
        $sizeMatches = ($existingAsset.Length -eq $expectedAssetBytes)
        $hashMatches = ($existingHash -eq $expectedAssetHash)
        if ($sizeMatches -and $hashMatches) {
          $valid = $true
        }
      }
      if (-not $valid) {
        Write-Host "Downloading 3D asset: $($asset.file)"
        Invoke-WebRequest -Uri $asset.source -OutFile $assetPath
        $downloadedAsset = Get-Item -LiteralPath $assetPath
        $downloadedHash = (Get-FileHash -LiteralPath $assetPath -Algorithm SHA256).Hash
        $sizeMatches = ($downloadedAsset.Length -eq $expectedAssetBytes)
        $hashMatches = ($downloadedHash -eq $expectedAssetHash)
        if (-not $sizeMatches) {
          Remove-Item -LiteralPath $assetPath -Force -ErrorAction SilentlyContinue
          Fail "3D asset size mismatch: $($asset.file)"
        }
        if (-not $hashMatches) {
          Remove-Item -LiteralPath $assetPath -Force -ErrorAction SilentlyContinue
          Fail "3D asset checksum mismatch: $($asset.file)"
        }
      }
    }
  } else {
    Write-Host 'Asset manifest not found; simulator will use built-in procedural models.' -ForegroundColor Yellow
  }
  Step 'Installing Python packages'
  $reqHash = (Get-FileHash $requirements -Algorithm SHA256).Hash
  $oldHash = if (Test-Path $requirementsStamp) { (Get-Content $requirementsStamp -Raw).Trim() } else { '' }
  if ($reqHash -ne $oldHash) {
    & $python -m pip install --disable-pip-version-check --upgrade pip
    if ($LASTEXITCODE -ne 0) { Fail 'Failed to upgrade pip.' }
    & $python -m pip install --disable-pip-version-check -r $requirements
    if ($LASTEXITCODE -ne 0) { Fail 'Failed to install project requirements. Check the internet connection.' }
    Set-Content -LiteralPath $requirementsStamp -Value $reqHash -Encoding ascii
  }
  $nvidiaSmi = Get-Command nvidia-smi.exe -ErrorAction SilentlyContinue
  if ($nvidiaSmi) {
    $cudaNow = & $python -c "import torch; print(int(torch.cuda.is_available()))"
    if (($cudaNow | Out-String).Trim() -ne '1') {
      Step 'Installing official CUDA-enabled PyTorch for NVIDIA'
      & $python -m pip install --disable-pip-version-check --upgrade torch torchvision --index-url https://download.pytorch.org/whl/cu128
      $cudaNow = & $python -c "import torch; print(int(torch.cuda.is_available()))" 2>$null
      if ($LASTEXITCODE -ne 0 -or ($cudaNow | Out-String).Trim() -ne '1') {
        Write-Host 'CUDA 12.8 is unavailable on this driver; trying official CUDA 12.6 wheels...' -ForegroundColor Yellow
        & $python -m pip install --disable-pip-version-check --upgrade torch torchvision --index-url https://download.pytorch.org/whl/cu126
      }
    }
  }
  Step 'Detecting NVIDIA CUDA'
  $env:YOLO_MODEL_PATH = 'models\best.pt'
  $env:YOLO_IMGSZ = '512'
  $env:YOLO_WARMUP = '1'
  $env:YOLO_TRACKER_CONFIG = 'configs\bytetrack_custom.yaml'
  $cuda = & $python -c "import torch; print(torch.cuda.is_available())"
  if ($LASTEXITCODE -ne 0) { Fail 'Could not check PyTorch.' }
  if (($cuda | Out-String).Trim() -eq 'True') {
    $env:YOLO_DEVICE = '0'
    $gpuName = & $python -c "import torch; print(torch.cuda.get_device_name(0))"
    Write-Host "NVIDIA GPU: $gpuName" -ForegroundColor Green
  } else {
    Remove-Item Env:YOLO_DEVICE -ErrorAction SilentlyContinue
    Write-Host 'CUDA is unavailable; using CPU.' -ForegroundColor Yellow
  }
  if (-not (PortFree 8000)) { Fail 'Port 8000 is busy. Close the old simulator instance and retry.' }
  if (-not (PortFree 8080)) { Fail 'Port 8080 is busy. Close the old frontend server and retry.' }
  New-Item -ItemType Directory -Force -Path $state | Out-Null
  Step 'Starting YOLO + ByteTrack + IBVS backend'
  $backend = Start-Tracked 'backend' $python @('-m','uvicorn','backend.server:app','--host','127.0.0.1','--port','8000') $root
  $ready = $false
  for ($i=0; $i -lt 240; $i++) {
    Start-Sleep -Seconds 1
    $backend.Refresh()
    if ($backend.HasExited) { Fail "Backend server stopped. See $state\backend.err.log" }
    try {
      $h = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2
      if ($h.model_ready) { $ready = $true; break }
      if ($h.message) { Fail "Model loading failed: $($h.message)" }
    } catch {
      if ($_.Exception.Message -like 'Model loading failed:*') { throw }
    }
  }
  if (-not $ready) { Fail "Model did not become ready within 4 minutes. See logs in $state" }
  Step 'Starting local 3D interface'
  $front = Start-Tracked 'frontend' $python @('-m','http.server','8080','--bind','127.0.0.1') $root
  Start-Sleep -Seconds 1
  $front.Refresh()
  if ($front.HasExited) { Fail "Frontend failed to start. See $state\frontend.err.log" }
  Start-Process $uiUrl
  Write-Host ("Simulator running: {0}" -f $uiUrl) -ForegroundColor Green
  Write-Host 'To stop the simulator, run STOP_VISDRONE.bat'
  Write-Host "Log directory: $state"
} catch {
  Write-Host ('ERROR: {0}' -f $_.Exception.Message) -ForegroundColor Red
  $stopScript = Join-Path $PSScriptRoot 'stop_visdrone.ps1'
  if (Test-Path $stopScript) {
    & $stopScript
  }
  exit 1
}