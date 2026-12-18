# dafeiyu-engine example launcher — RTX 2060 6GB (adapt paths to your machine)
# Requires: KVMem v0.20.poly1 app layout (scripts\windows\start-backend.ps1) + CUDA 13.5 build.
[CmdletBinding()]
param(
  [int]$Port = 8083,
  [int]$Ctx = 1048576,
  [int]$Budget = 32768,
  [int]$Reserve = 2048,
  [int]$HostMiB = 16384,
  [int]$Sessions = 2,
  [string]$KvType = 'q8_0',
  [int]$Prefill = 512,
  [int]$MtpDrafts = 1,
  [int]$BlockTokens = 32,
  [string]$Model = 'C:\models\Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00001-of-00002.gguf',
  [string]$Mmproj = 'C:\models\mmproj-F16.gguf',
  [switch]$Vision = $true,
  [int]$VisionTokens = 1024,
  [string]$HydrateDir = 'D:\HarnessWork\kvmem\hydrate-8083',
  [int]$HydrateMiB = 8192,
  [double]$HydrateTtlHours = 24,
  [string]$Gpu = '',
  [string[]]$WorkerArgs = @('--expert-swaps','64','--vram-pool','--vram-reserve-mib','1300','--defer-rank','2','--tail-skip','4'),
  [string]$AppRoot = 'D:\HarnessWork\kvmem\app\kvmem-v0.20.poly1',
  [string]$LogDir = 'D:\HarnessWork\kvmem',
  [int]$WaitSeconds = 300,
  [switch]$NoWait
)
$ErrorActionPreference = 'Stop'
$launcher = Join-Path $AppRoot 'scripts\windows\start-backend.ps1'
$log = Join-Path $LogDir "server-$Port.log"
$ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
foreach ($d in @("$LogDir\localappdata", "$LogDir\appdata", "$LogDir\temp")) {
  if (-not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
}
$env:LOCALAPPDATA = "$LogDir\localappdata"; $env:APPDATA = "$LogDir\appdata"
$env:TEMP = "$LogDir\temp"; $env:TMP = "$LogDir\temp"
if ($HydrateDir -and -not (Test-Path -LiteralPath $HydrateDir)) { New-Item -ItemType Directory -Path $HydrateDir -Force | Out-Null }

$argList = @(
  '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $launcher,
  '-Backend', 'polystrata', '-Model', $Model, '-Port', $Port,
  '-Context', $Ctx, '-Budget', $Budget, '-Reserve', $Reserve, '-KvType', $KvType,
  '-Prefill', $Prefill, '-RetainedSessions', $Sessions, '-HostMiB', $HostMiB
)
if ($Gpu) { $argList += @('-Gpu', $Gpu) }
if ($MtpDrafts -gt 0) { $argList += @('-MtpDrafts', "$MtpDrafts") }
if ($Vision -and (Test-Path -LiteralPath $Mmproj)) {
  $argList += @('-Vision', '-VisionResidency', 'cpu', '-Mmproj', $Mmproj, '-VisionTokens', "$VisionTokens")
}
if ($HydrateDir) {
  $argList += @('-HydrateDir', $HydrateDir, '-HydrateMiB', "$HydrateMiB", '-HydrateTtlHours', "$HydrateTtlHours", '-HydrateMmproj', $Mmproj)
}
if ($BlockTokens -gt 0) { $argList += @('-BlockTokens', "$BlockTokens") }
if ($WorkerArgs.Count -gt 0) { $argList += @('-WorkerArgs'); $argList += $WorkerArgs }

if (Test-Path -LiteralPath $log) { Remove-Item -LiteralPath $log -Force -ErrorAction SilentlyContinue }
Remove-Item -LiteralPath "$log.err" -Force -ErrorAction SilentlyContinue
Start-Process -FilePath $ps -ArgumentList $argList -WindowStyle Hidden -RedirectStandardOutput $log -RedirectStandardError "$log.err"
if ($NoWait) { Write-Host "started on port $Port (log $log)"; exit 0 }

$deadline = (Get-Date).AddSeconds($WaitSeconds)
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 3
  try {
    $r = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/v1/models" -UseBasicParsing -TimeoutSec 5
    if ($r.Content -match '"loaded"') { Write-Host "ready: http://127.0.0.1:$Port/v1 (context $Ctx tokens)"; exit 0 }
  } catch { }
}
Write-Host "timeout after $WaitSeconds s waiting for engine on port $Port - see $log"
exit 1
