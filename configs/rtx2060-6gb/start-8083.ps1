# Dispatcher for port 8083: reads .engine-mode ("native" or "kvmem", default kvmem)
# and runs the matching start script. Rollback = write kvmem into .engine-mode.
param(
  [int]$Port = 8083,
  [int]$Ctx = 131072,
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
} elseif ($mode -eq 'seppia') {
  $p2 = @{ Port = $Port; HostMiB = $HostMiB }
  if ($Model) { $p2['Model'] = $Model }
  & 'D:\HarnessWork\kvmem\start-seppia-8083.ps1' @p2
} elseif ($mode -eq 'basinkv-int8') {
  & 'D:\HarnessWork\kvmem\start-basinkv-8083.ps1' -Port $Port -Preset 'int8'
} elseif ($mode -eq 'basinkv-1m') {
  & 'D:\HarnessWork\kvmem\start-basinkv-8083.ps1' -Port $Port -Preset '1m'
} else {
  & 'D:\HarnessWork\kvmem\start-kvmem-8083.ps1' @p
}


