# Watchdog for the model on port 8083 (KVMem / PolyStrata, Qwen4 Q4_K_M, 256K context)
# created 2026-12-06, replaces the llama.cpp-only watchdog (kept as
# watchdog-8083.llamacpp.ps1.bak in D:\HarnessWork\llama).
# Logic: every 60 s probe http://127.0.0.1:8083/health . Two failures in a row stop
# whatever engine is bound to 8083 and start KVMem again, then wait for readiness.
# ASCII only on purpose (PowerShell 5.1 mis-parses BOM-less UTF-8 scripts).
$ErrorActionPreference = 'Continue'

$log   = 'D:\HarnessWork\kvmem\watchdog-8083.log'
$start = 'D:\HarnessWork\kvmem\start-8083.ps1'
$healthUrl = 'http://127.0.0.1:8083/health'

# --- single-instance guard (2026-12-08 v2): exclusive lock file, released when the process dies ---
$lockPath = 'D:\HarnessWork\kvmem\.watchdog.lock'
try {
  $global:wdLock = [System.IO.File]::Open($lockPath, 'OpenOrCreate', 'ReadWrite', 'None')
} catch {
  Add-Content -Path 'D:\HarnessWork\kvmem\watchdog-8083.log' -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' another watchdog holds the lock, exiting') -Encoding UTF8
  exit 0
}
function Write-Log([string]$msg) {
  $line = ('{0} {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg)
  $clean = $line -replace ([string][char]0), ''
  Add-Content -Path $log -Value $clean -Encoding UTF8
}

function Test-Health {
  try {
  $p = Get-Process -Name 'strata-poly','seppia' -ErrorAction SilentlyContinue
  if (-not $p) { $p = Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -like '*serve.server*' } }
  if (-not $p) { return $false }
    $r = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 5
    return ($r.status -eq 'ok')
  } catch {
    return $false
  }
}

function Stop-Engine {
  Get-Process -Name 'strata-poly' -ErrorAction SilentlyContinue | ForEach-Object {
    Write-Log ("killing strata-poly pid {0}" -f $_.Id)
    Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
  }
  Get-Process -Name 'seppia' -ErrorAction SilentlyContinue | ForEach-Object {
    Write-Log ("killing seppia pid {0}" -f $_.Id)
    Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
  }
  Get-Process -Name 'llama-server' -ErrorAction SilentlyContinue | ForEach-Object {
    Write-Log ("killing llama-server pid {0}" -f $_.Id)
    Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
  }
  Get-Process -Name 'python' -ErrorAction SilentlyContinue | ForEach-Object {
    $path = $null
    try { $path = $_.Path } catch { }
    if ($path -and $path -like 'D:\HarnessWork\kvmem*') {
      Write-Log ("killing kvmem python pid {0}" -f $_.Id)
      Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
    }
  }
}

function Wait-Ready([int]$seconds) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    if (Test-Health) { return $true }
    # 面板点了“启动引擎”就别再等了，让主循环立刻去执行
    if (Test-Path 'D:\HarnessWork\kvmem\.start-request') { return $false }
    Start-Sleep -Seconds 5
  }
  return $false
}

Write-Log 'watchdog started (engine follows .engine-mode: native/kvmem/seppia)'

# At logon the engine is still loading its 32.8 GB of weights: give it a quiet
# grace window instead of counting those minutes as failures.
if (-not (Test-Health)) {
  Write-Log 'engine not up yet - waiting up to 300 s before watching it'
  if (Wait-Ready 300) { Write-Log 'engine is up' } else { Write-Log 'engine still down after 300 s - entering watch loop' }
}

function Start-Engine {
  Stop-Engine
  Start-Sleep -Seconds 2
  $__mode = 'native'
  try { $__mode = ((Get-Content 'D:\HarnessWork\kvmem\.engine-mode' -Raw) -replace '\s+','').ToLowerInvariant() } catch {}
  Write-Log ('starting engine on 8083 (mode=' + $__mode + ')')
  $lastModelFile = 'D:\HarnessWork\kvmem\.last-model'
  $lastModel = if (Test-Path $lastModelFile) { (Get-Content $lastModelFile -Raw).Trim() } else { '' }
  if ($lastModel -and (Test-Path -LiteralPath $lastModel -PathType Leaf)) {
    Write-Log ('restarting with last model: ' + (Split-Path $lastModel -Leaf))
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $start -Port 8083 -Ctx 131072 -HostMiB 16384 -Model $lastModel *>> $log
  } else {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $start -Port 8083 -Ctx 131072 -HostMiB 16384 *>> $log
  }
  if (Wait-Ready 300) {
    Write-Log ('engine is serving again (mode=' + $__mode + ')')
  } else {
    Write-Log ('engine did not become ready within 300 s (mode=' + $__mode + ')')
  }
}

$fails = 0
$requestFile = 'D:\HarnessWork\kvmem\.start-request'

while ($true) {
  # 以 5 秒为粒度等待，随时响应面板“启动引擎”按钮（不必等满 60 秒）
  for ($i = 0; $i -lt 8; $i++) {
    Start-Sleep -Seconds 2
    if (Test-Path $requestFile) { break }
  }
  if (Test-Path $requestFile) {
    Remove-Item $requestFile -Force -ErrorAction SilentlyContinue
    if (Test-Health) {
      Write-Log 'start request ignored - engine is already serving'
      $fails = 0
      continue
    }
    Write-Log 'start requested from panel'
    Start-Engine
    $fails = 0
    continue
  }

  $lockFile = 'D:\HarnessWork\kvmem\.switching'
  if (Test-Path $lockFile) {
    $age = ((Get-Date) - (Get-Item $lockFile).LastWriteTime).TotalMinutes
    if ($age -lt 6) { Write-Log 'switch in progress - skipping this round'; continue }
    Remove-Item $lockFile -Force -ErrorAction SilentlyContinue
  }
  $pauseFile = 'D:\HarnessWork\kvmem\.paused'
  if (Test-Path $pauseFile) {
    if (-not $script:pauseNoted) { Write-Log 'paused by hand (.paused) - watchdog idle until started again'; $script:pauseNoted = $true }
    $fails = 0
    continue
  } elseif ($script:pauseNoted) {
    Write-Log 'pause cleared - watchdog active again'
    $script:pauseNoted = $false
  }
  if (Test-Health) {
    if ($fails -gt 0) { Write-Log ("health ok again after {0} failure(s)" -f $fails) }
    $fails = 0
    continue
  }

  $fails++
  Write-Log ("health failed ({0}/2)" -f $fails)
  try {
    $sp = Get-Process -Name 'strata-poly','seppia' -ErrorAction SilentlyContinue | Sort-Object StartTime | Select-Object -Last 1
    if ($sp -and $sp.StartTime -and ((Get-Date) - $sp.StartTime).TotalSeconds -lt 150) {
      Write-Log 'engine process is still loading (younger than 150 s) - not counting this failure'
      $fails = 0
      continue
    }
  } catch {}
  if ($fails -lt 2) { continue }

  Start-Engine
  $fails = 0
}
