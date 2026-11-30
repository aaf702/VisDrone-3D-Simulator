$ErrorActionPreference = 'Continue'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$state = Join-Path $root '.visdrone-runtime'
foreach ($name in @('frontend','backend')) {
  $pidFile = Join-Path $state "$name.pid"
  if (-not (Test-Path $pidFile)) { continue }
  $id = 0
  if ([int]::TryParse((Get-Content $pidFile -Raw).Trim(), [ref]$id)) {
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId = $id" -ErrorAction SilentlyContinue
    if ($proc) {
      $cmd = [string]$proc.CommandLine
      $expected = if ($name -eq 'backend') { 'backend.server:app' } else { 'http.server 8080' }
      $expectedPython = Join-Path $root '.venv\Scripts\python.exe'
      if ($cmd.Contains($expected) -and $proc.ExecutablePath -eq $expectedPython) {
        Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
        Write-Host "Stopped $name (PID $id)." -ForegroundColor Green
      } else {
        Write-Host "PID $id is not this VisDrone process; left untouched." -ForegroundColor Yellow
      }
    }
  }
  Remove-Item -LiteralPath $pidFile -Force -ErrorAction SilentlyContinue
}
Write-Host 'VisDrone stop check completed.'
