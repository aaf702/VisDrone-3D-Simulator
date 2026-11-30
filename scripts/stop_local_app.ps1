$stateDir = Join-Path (Resolve-Path (Join-Path $PSScriptRoot '..')).Path '.local-app'
foreach ($name in @('frontend','backend')) {
  $pidFile = Join-Path $stateDir "$name.pid"
  if (-not (Test-Path $pidFile)) { continue }
  $targetProcessId = 0
  if ([int]::TryParse((Get-Content $pidFile -Raw).Trim(), [ref]$targetProcessId)) {
    $process = Get-Process -Id $targetProcessId -ErrorAction SilentlyContinue
    if ($process) { Stop-Process -Id $targetProcessId -Force; Write-Host "تم إيقاف $name." }
  }
  Remove-Item -LiteralPath $pidFile -Force -ErrorAction SilentlyContinue
}

