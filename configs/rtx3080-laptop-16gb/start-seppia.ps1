param(
  [ValidateSet(16,12,8,6)]
  [int]$Tier = 16,
  [int]$Port = 8003
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$key  = Join-Path $root "api-key.txt"
if (-not (Test-Path -LiteralPath $key)) {
  Write-Host "MISSING: $key (same key as the PolyStrata api-key.txt)" -ForegroundColor Red
  exit 2
}

$used = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($used) {
  $proc = Get-Process -Id $used.OwningProcess -ErrorAction SilentlyContinue
  Write-Host ("PORT {0} ALREADY LISTENING: pid {1} ({2})" -f $Port, $used.OwningProcess, $proc.ProcessName) -ForegroundColor Red
  exit 1
}

& (Join-Path $root "run40\start_run40.ps1") -Tier $Tier -Port $Port -ListenHost "0.0.0.0" -ApiKeyFile $key
exit $LASTEXITCODE
