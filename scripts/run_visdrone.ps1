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
  $header = [Text.Encoding]::ASCII.GetBytes("blob $($bytes.Length)\`0")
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
  if (-not (Test-Path $requirements)) { Fail 'ملف requirements-local.txt غير موجود. تأكد أنك داخل مجلد المشروع الصحيح.' }
  if (-not (Test-Path $python)) {
    $pythonExe = $null
    $pythonPrefix = @()
    $py = Get-Command py.exe -ErrorAction SilentlyContinue
    if ($py) {
      & $py.Source -3.11 --version *> $null
      if ($LASTEXITCODE -eq 0) {
        $pythonExe = $py.Source
        $pythonPrefix = @('-3.11')
      }
    }
    if (-not $pythonExe) {
      $pythonCmd = Get-Command python.exe -ErrorAction SilentlyContinue
      if ($pythonCmd) {
        $candidateVersion = & $pythonCmd.Source -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")' 2>$null
        if ($LASTEXITCODE -eq 0 -and $candidateVersion -eq '3.11') {
          $pythonExe = $pythonCmd.Source
        }
      }
    }
    if (-not $pythonExe) {
      $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
      if (-not $winget) { Fail 'Python 3.11 غير موجود وwinget غير متاح. ثبّت Python 3.11 مرة واحدة ثم أعد التشغيل.' }
      Step 'Installing Python 3.11 for the current Windows user'
      & $winget.Source install --id Python.Python.3.11 --exact --scope user --silent --accept-package-agreements --accept-source-agreements
      if ($LASTEXITCODE -ne 0) { Fail 'تعذر تثبيت Python تلقائيًا عبر winget. ثبّت Python 3.11 ثم أعد التشغيل.' }
      $py = Get-Command py.exe -ErrorAction SilentlyContinue
      if ($py) {
        & $py.Source -3.11 --version *> $null
        if ($LASTEXITCODE -eq 0) {
          $pythonExe = $py.Source
          $pythonPrefix = @('-3.11')
        }
      }
      if (-not $pythonExe) {
        $pythonCmd = Get-Command python.exe -ErrorAction SilentlyContinue
        if (-not $pythonCmd) {
          foreach ($candidate in @(
            (Join-Path $env:LOCALAPPDATA 'Programs\Python\Python311\python.exe'),
            (Join-Path $env:ProgramFiles 'Python311\python.exe')
          )) {
            if (Test-Path $candidate) { $pythonCmd = [PSCustomObject]@{ Source = $candidate }; break }
          }
        }
        if ($pythonCmd) {
          $candidateVersion = & $pythonCmd.Source -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")' 2>$null
          if ($LASTEXITCODE -eq 0 -and $candidateVersion -eq '3.11') { $pythonExe = $pythonCmd.Source }
        }
      }
    }
    if (-not $pythonExe) { Fail 'لم أتمكن من العثور على Python 3.11 بعد التثبيت. أعد تشغيل Windows ثم حاول مرة أخرى.' }
    Step 'Creating Python 3.11 environment'
    & $pythonExe @pythonPrefix -m venv $venv
    if ($LASTEXITCODE -ne 0) { Fail 'فشل إنشاء بيئة Python.' }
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
    Fail 'ملف models\best.pt فارغ أو غير مكتمل. تحقق من ملف الأوزان.'
  }
  if ($downloadedModel -and ((Get-Item $model).Length -ne $expectedBytes -or (GitBlobSha $model) -ne $expectedBlob)) {
    Remove-Item -LiteralPath $model -Force -ErrorAction SilentlyContinue
    Fail 'فشل التحقق من أوزان النموذج المنزّلة من المستودع.'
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
          Fail "حجم ملف المجسم غير صحيح: $($asset.file)"
        }
        if (-not $hashMatches) {
          Remove-Item -LiteralPath $assetPath -Force -ErrorAction SilentlyContinue
          Fail "بصمة ملف المجسم غير صحيحة: $($asset.file)"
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
    if ($LASTEXITCODE -ne 0) { Fail 'فشل تحديث pip.' }
    & $python -m pip install --disable-pip-version-check -r $requirements
    if ($LASTEXITCODE -ne 0) { Fail 'فشل تثبيت متطلبات المشروع. راجع اتصال الإنترنت.' }
    Set-Content -LiteralPath $requirementsStamp -Value $reqHash -Encoding ascii
  }
  $nvidiaSmi = Get-Command nvidia-smi.exe -ErrorAction SilentlyContinue
  if ($nvidiaSmi) {
    $cudaNow = & $python -c 'import torch; print("1" if torch.cuda.is_available() else "0")'
    if (($cudaNow | Out-String).Trim() -ne '1') {
      Step 'Installing official CUDA-enabled PyTorch for NVIDIA'
      & $python -m pip install --disable-pip-version-check --upgrade torch torchvision --index-url https://download.pytorch.org/whl/cu128
      $cudaNow = & $python -c 'import torch; print("1" if torch.cuda.is_available() else "0")' 2>$null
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
  $cuda = & $python -c 'import torch; print("CUDA" if torch.cuda.is_available() else "CPU")'
  if ($LASTEXITCODE -ne 0) { Fail 'تعذر فحص PyTorch.' }
  if (($cuda | Out-String).Trim() -eq 'CUDA') {
    $env:YOLO_DEVICE = '0'
    $gpuName = & $python -c 'import torch; print(torch.cuda.get_device_name(0))'
    Write-Host "NVIDIA GPU: $gpuName" -ForegroundColor Green
  } else {
    Remove-Item Env:YOLO_DEVICE -ErrorAction SilentlyContinue
    Write-Host 'CUDA غير متاحة؛ سيعمل النموذج على CPU.' -ForegroundColor Yellow
  }
  if (-not (PortFree 8000)) { Fail 'المنفذ 8000 مشغول. أغلق نسخة المحاكي القديمة ثم أعد التشغيل.' }
  if (-not (PortFree 8080)) { Fail 'المنفذ 8080 مشغول. أغلق خادم الواجهة القديم ثم أعد التشغيل.' }
  New-Item -ItemType Directory -Force -Path $state | Out-Null
  Step 'Starting YOLO + ByteTrack + IBVS backend'
  $backend = Start-Tracked 'backend' $python @('-m','uvicorn','backend.server:app','--host','127.0.0.1','--port','8000') $root
  $ready = $false
  for ($i=0; $i -lt 240; $i++) {
    Start-Sleep -Seconds 1
    $backend.Refresh()
    if ($backend.HasExited) { Fail "توقف السيرفر. راجع $state\backend.err.log" }
    try {
      $h = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2
      if ($h.model_ready) { $ready = $true; break }
      if ($h.message) { Fail "فشل تحميل النموذج: $($h.message)" }
    } catch {
      if ($_.Exception.Message -like 'فشل تحميل النموذج:*') { throw }
    }
  }
  if (-not $ready) { Fail "لم يصبح النموذج جاهزًا خلال 4 دقائق. راجع سجلات $state" }
  Step 'Starting local 3D interface'
  $front = Start-Tracked 'frontend' $python @('-m','http.server','8080','--bind','127.0.0.1') $root
  Start-Sleep -Seconds 1
  $front.Refresh()
  if ($front.HasExited) { Fail "تعذر تشغيل الواجهة. راجع $state\frontend.err.log" }
  Start-Process $uiUrl
  Write-Host "\`nالمحاكي يعمل: $uiUrl" -ForegroundColor Green
  Write-Host 'لإيقافه شغّل STOP_VISDRONE.bat'
  Write-Host "سجل التشغيل: $state"
} catch {
  Write-Host "`nERROR: $($_.Exception.Message)" -ForegroundColor Red
  $stopScript = Join-Path $PSScriptRoot 'stop_visdrone.ps1'
  if (Test-Path $stopScript) {
    & $stopScript
  }
  exit 1
}