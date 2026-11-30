$ErrorActionPreference = 'Stop'
$desktop = $PSScriptRoot
$root = (Resolve-Path (Join-Path $desktop '..')).Path
Set-Location $root

if (-not $IsWindows -and $env:OS -ne 'Windows_NT') {
  throw 'The Windows EXE must be built on Windows.'
}

$python = Get-Command python.exe -ErrorAction SilentlyContinue
if (-not $python) { $python = Get-Command python -ErrorAction SilentlyContinue }
if (-not $python) { throw 'Python 3.11 or newer is required for the build machine.' }

& $python.Source -m pip install --disable-pip-version-check --upgrade pip
if ($LASTEXITCODE -ne 0) { throw 'Could not update pip.' }
& $python.Source -m pip install --disable-pip-version-check -r (Join-Path $desktop 'requirements-build.txt')
if ($LASTEXITCODE -ne 0) { throw 'Could not install the desktop build dependency.' }

$dist = Join-Path $desktop 'dist'
$work = Join-Path $desktop 'build'
if (Test-Path $dist) { Remove-Item $dist -Recurse -Force }
if (Test-Path $work) { Remove-Item $work -Recurse -Force }

& $python.Source -m PyInstaller --noconfirm --clean --windowed --name VisDrone3D --distpath $dist --workpath $work (Join-Path $desktop 'visdrone_app.py')
if ($LASTEXITCODE -ne 0) { throw 'PyInstaller failed to build VisDrone3D.exe.' }

$exe = Join-Path $dist 'VisDrone3D\VisDrone3D.exe'
if (-not (Test-Path $exe)) { throw "Build completed without the expected executable: $exe" }
Write-Host "Built: $exe" -ForegroundColor Green
Write-Host "Output folder size: $([math]::Round(((Get-ChildItem (Join-Path $dist 'VisDrone3D') -Recurse -File | Measure-Object Length -Sum).Sum / 1MB), 1)) MB"
