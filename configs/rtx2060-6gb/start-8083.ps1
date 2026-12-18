# Dispatcher for port 8083: reads .engine-mode ("native" or "kvmem", default kvmem)
# and runs the matching start script. Rollback = write kvmem into .engine-mode.
param(
  [int]$Port = 8083,
  [int]$Ctx = 1048576,
  [int]$HostMiB = 16384,
  [string]$Model = ''
)
$modeFile = 'D:\HarnessWork\kvmem\.engine-mode'
$mode = 'kvmem'
if (Test-Path -LiteralPath $modeFile) { $mode = ((Get-Content -LiteralPath $modeFile -Raw) -replace '\s+','').ToLowerInvariant() }
$p = @{ Port = $Port; Ctx = $Ctx; HostMiB = $HostMiB }
if ($Model) { $p['Model'] = $Model }
if ($mode -eq 'native') {
  & 'D:\HarnessWork\kvmem\start-native-8083.ps1' @p
} else {
  & 'D:\HarnessWork\kvmem\start-kvmem-8083.ps1' @p
}

