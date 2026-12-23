param(
  [int]$Port = 8003,
  [switch]$Quiet
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$exe  = Join-Path $root "run40\seppia_run40.scr"

$procs = @()
$listeners = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
foreach ($c in $listeners) {
  $p = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue
  if (-not $p) { continue }
  $path = $null
  try { $path = $p.Path } catch { }
  if ($path -and ($path -ieq $exe)) {
    $procs += $p
  } else {
    Write-Host ("Port {0} belongs to another process: pid {1} {2} {3}; refusing to stop it." -f $Port, $p.Id, $p.ProcessName, $path) -ForegroundColor Red
    exit 1
  }
}

# Also catch a seppia_run40.scr that has started but is not listening yet.
foreach ($p in @(Get-Process -ErrorAction SilentlyContinue)) {
  $path = $null
  try { $path = $p.Path } catch { }
  if ($path -and ($path -ieq $exe)) { $procs += $p }
}
$procs = @($procs | Sort-Object Id -Unique)

if ($procs.Count -eq 0) {
  if (-not $Quiet) { Write-Host "Seppia is not running (port $Port is free)." }
  exit 0
}

foreach ($p in $procs) {
  try { Stop-Process -Id $p.Id -Force -ErrorAction Stop } catch { }
}
for ($i = 0; $i -lt 20; $i++) {
  Start-Sleep -Milliseconds 500
  $left = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
  if ($left.Count -eq 0) { break }
}
$left = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
if ($left.Count -gt 0) {
  Write-Host "ERROR: port $Port is still listening after stop." -ForegroundColor Red
  exit 1
}
if (-not $Quiet) { Write-Host ("Seppia stopped (port {0} is free)." -f $Port) }
exit 0
