$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$stateDir = Join-Path $root '.local-app'
$venvPython = Join-Path $root '.venv\Scripts\python.exe'
$modelPath = Join-Path $root 'models\best.pt'
$modelSize = 19207258
$modelGitBlobSha1 = 'de625ddd2d8a53889ee35ccd4c69486475bbf30b'
$modelSource = 'https://raw.githubusercontent.com/aaf702/VisDrone-Object-Detection-Tracking/a9a9cfe3684ec94a37a538c0c99bb2e043658788/best.pt'
$frontendUrl = 'http://127.0.0.1:8080/'
$backendHealthUrl = 'http://127.0.0.1:8000/health'

function Write-Step([string]$message) { Write-Host "`n$message" -ForegroundColor Cyan }
function Test-PortFree([int]$port) {
  $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
  try { $listener.Start(); return $true } catch { return $false } finally { $listener.Stop() }
}
function Get-GitBlobSha1([string]$path) {
  $data = [System.IO.File]::ReadAllBytes($path)
  $header = [System.Text.Encoding]::ASCII.GetBytes("blob $($data.Length)`0")
  $blob = [byte[]]::new($header.Length + $data.Length)
  [System.Buffer]::BlockCopy($header, 0, $blob, 0, $header.Length)
  [System.Buffer]::BlockCopy($data, 0, $blob, $header.Length, $data.Length)
  $sha = [System.Security.Cryptography.SHA1]::Create()
  try { return ([System.BitConverter]::ToString($sha.ComputeHash($blob))).Replace('-', '').ToLowerInvariant() } finally { $sha.Dispose() }
}
function Prepare-Phase19Models {
  $modelsDir = Join-Path $root 'assets\models'
  $manifestPath = Join-Path $modelsDir 'PHASE19_ASSET_MANIFEST.json'
  $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
  foreach ($asset in $manifest.sources) {
    $path = Join-Path $modelsDir $asset.file
    $valid = $false
    if (Test-Path $path) {
      $item = Get-Item -LiteralPath $path
      if ($item.Length -eq $asset.bytes -and (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -eq $asset.sha256) { $valid = $true }
    }
    if ($valid) { continue }
    Write-Host "تحميل المجسم الأصلي والتحقق منه: $($asset.file)"
    Invoke-WebRequest -Uri $asset.source -OutFile $path
    $item = Get-Item -LiteralPath $path
    $bytes = [System.IO.File]::ReadAllBytes($path)
    if ($item.Length -ne $asset.bytes -or (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $asset.sha256 -or [System.Text.Encoding]::ASCII.GetString($bytes, 0, 4) -ne 'glTF') {
      Remove-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue
      throw "تعذر التحقق من ملف المجسم الأصلي: $($asset.file)"
    }
  }
}

try {
  Write-Step 'محاكي الدرون · تشغيل محلي'
  if (-not (Test-Path $venvPython)) {
    $pythonLauncher = Get-Command py.exe -ErrorAction SilentlyContinue
    if (-not $pythonLauncher) {
      $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
      if (-not $winget) { throw 'لم أجد Python أو winget. ثبّت Python 3.11 من python.org ثم شغّل الملف مرة أخرى.' }
      Write-Step 'تثبيت Python 3.11 لمستخدم Windows الحالي…'
      & $winget.Source install --id Python.Python.3.11 --exact --scope user --silent --accept-package-agreements --accept-source-agreements
      if ($LASTEXITCODE -ne 0) { throw 'تعذر تثبيت Python تلقائيًا. ثبّت Python 3.11 ثم أعد التشغيل.' }
      $pythonLauncher = Get-Command py.exe -ErrorAction SilentlyContinue
      if (-not $pythonLauncher) {
        foreach ($candidate in @((Join-Path $env:LOCALAPPDATA 'Programs\Python\Launcher\py.exe'), (Join-Path $env:WINDIR 'py.exe'))) {
          if (Test-Path $candidate) { $pythonLauncher = [PSCustomObject]@{ Source = $candidate }; break }
        }
      }
    }
    if (-not $pythonLauncher) { throw 'اكتمل تثبيت Python لكن الأمر py غير ظاهر. أعد تشغيل الملف.' }
    & $pythonLauncher.Source -3.11 --version *> $null
    if ($LASTEXITCODE -ne 0) {
      Write-Step 'تنزيل بيئة Python 3.11 المطلوبة…'
      & $pythonLauncher.Source install 3.11
      if ($LASTEXITCODE -ne 0) { throw 'تعذر تنزيل بيئة Python 3.11. تحقق من اتصال الإنترنت ثم أعد التشغيل.' }
    }
    & $pythonLauncher.Source -3.11 --version *> $null
    if ($LASTEXITCODE -ne 0) { throw 'لم يتم العثور على Python 3.11 بعد التثبيت.' }
    Write-Step 'إنشاء بيئة التطبيق…'
    & $pythonLauncher.Source -3.11 -m venv (Join-Path $root '.venv')
    if ($LASTEXITCODE -ne 0) { throw 'تعذر إنشاء بيئة Python 3.11.' }
  }

  if (Test-Path $modelPath) {
    if ((Get-Item $modelPath).Length -ne $modelSize -or (Get-GitBlobSha1 $modelPath) -ne $modelGitBlobSha1) {
      throw 'وجدت أوزان best.pt مختلفة، فحافظت عليها ولم أستبدلها. انقل الملف يدويًا إذا أردت تنزيل النسخة المثبتة لهذا التطبيق.'
    }
  } else {
    Write-Step 'تنزيل أوزان النموذج الأصلية من المستودع المرتبط…'
    New-Item -ItemType Directory -Force -Path (Split-Path $modelPath) | Out-Null
    Invoke-WebRequest -Uri $modelSource -OutFile $modelPath
    if ((Get-Item $modelPath).Length -ne $modelSize -or (Get-GitBlobSha1 $modelPath) -ne $modelGitBlobSha1) {
      Remove-Item -LiteralPath $modelPath -Force -ErrorAction SilentlyContinue
      throw 'لم تتطابق أوزان النموذج المنزّلة مع النسخة الأصلية المثبتة.'
    }
  }
  Prepare-Phase19Models

  $requirementsFile = Join-Path $root 'requirements-local.txt'
  $requirementsStamp = Join-Path $root '.venv\local-app-requirements.txt'
  $requirementsHash = (Get-FileHash $requirementsFile -Algorithm SHA256).Hash
  $installedHash = if (Test-Path $requirementsStamp) { (Get-Content $requirementsStamp -Raw).Trim() } else { '' }
  if ($installedHash -ne $requirementsHash) {
    Write-Step 'تجهيز مكتبات الذكاء الاصطناعي (يحدث مرة واحدة وقد يستغرق بعض الوقت)…'
    & $venvPython -m pip install --disable-pip-version-check --upgrade pip
    if ($LASTEXITCODE -ne 0) { throw 'تعذر تجهيز pip.' }
    & $venvPython -m pip install --disable-pip-version-check -r $requirementsFile
    if ($LASTEXITCODE -ne 0) { throw 'فشل تثبيت المكتبات. تحقق من اتصال الإنترنت والمساحة الحرة ثم أعد التشغيل.' }
    Set-Content -Path $requirementsStamp -Value $requirementsHash -Encoding ascii
  }

  if (-not (Test-PortFree 8000)) { throw 'المنفذ 8000 مستخدم. أغلق نسخة أخرى من المحاكي ثم أعد التشغيل.' }
  if (-not (Test-PortFree 8080)) { throw 'المنفذ 8080 مستخدم. أغلق نسخة أخرى من المحاكي ثم أعد التشغيل.' }
  New-Item -ItemType Directory -Force -Path $stateDir | Out-Null
  $backendLog = Join-Path $stateDir 'backend.log'
  $frontendLog = Join-Path $stateDir 'frontend.log'
  $env:YOLO_MODEL_PATH = 'models\best.pt'
  $env:YOLO_IMGSZ = '512'
  $env:YOLO_WARMUP = '1'

  Write-Step 'تشغيل خادم الكشف المحلي…'
  $backend = Start-Process -FilePath $venvPython -ArgumentList @('-m','uvicorn','backend.server:app','--host','127.0.0.1','--port','8000') -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput $backendLog -RedirectStandardError (Join-Path $stateDir 'backend-error.log')
  Set-Content -Path (Join-Path $stateDir 'backend.pid') -Value $backend.Id -Encoding ascii
  $ready = $false
  for ($attempt = 0; $attempt -lt 240; $attempt++) {
    Start-Sleep -Seconds 1
    if ($backend.HasExited) { throw "توقف خادم الكشف. راجع السجل: $backendLog" }
    try {
      $health = Invoke-RestMethod -Uri $backendHealthUrl -TimeoutSec 2
      if ($health.model_ready) { $ready = $true; break }
      if ($health.message) { throw "تعذر تحميل النموذج: $($health.message)" }
    } catch { if ($_.Exception.Message -like 'تعذر تحميل النموذج:*') { throw }; }
  }
  if (-not $ready) { throw "تأخر تحميل النموذج. راجع السجل: $backendLog" }

  Write-Step 'تشغيل واجهة المحاكي…'
  $frontend = Start-Process -FilePath $venvPython -ArgumentList @('-m','http.server','8080','--bind','127.0.0.1') -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput $frontendLog -RedirectStandardError (Join-Path $stateDir 'frontend-error.log')
  Set-Content -Path (Join-Path $stateDir 'frontend.pid') -Value $frontend.Id -Encoding ascii
  Start-Sleep -Seconds 1
  Start-Process $frontendUrl
  Write-Host "`nالمحاكي يعمل محليًا: $frontendUrl" -ForegroundColor Green
  Write-Host 'أبقِ هذه الملفات كما هي. لإيقافه شغّل STOP_LOCAL_APP.bat.'
} catch {
  Write-Host "`n$($_.Exception.Message)" -ForegroundColor Red
  exit 1
}

