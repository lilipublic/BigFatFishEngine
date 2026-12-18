# update-native-exe.ps1 - pre-update smoke test + automatic rollback for the native engine exe.
# Usage: powershell -ExecutionPolicy Bypass -File update-native-exe.ps1 -NewExe C:\path\candidate.exe
# Flow: pause watchdog -> stop 8083 -> start candidate on test port 8086 -> /health loaded + 1 chat ->
#       pass: backup old exe, deploy candidate, start 8083, /health loaded ->
#       fail: stop test, restart 8083 with the old exe (unchanged), report.
param(
  [Parameter(Mandatory = $true)][string]$NewExe,
  [int]$TestPort = 8086,
  [int]$WaitSeconds = 240
)
$ErrorActionPreference = 'Continue'
$kv = 'D:\HarnessWork\kvmem'
$prodExe = 'D:\HarnessWork\_upstream\poly15\build\strata-poly.exe'
$template = 'D:\HarnessWork\_upstream\poly15\strata-native-8083.json'
$terminal = 'D:\HarnessWork\_upstream\poly15\PolyStrata-0.2.20-poly.15\terminal'
$python = 'D:\HarnessWork\kvmem\app\kvmem-v0.20.poly1\runtime\python\python.exe'
$logFile = 'D:\HarnessWork\kvmem\update-native.log'
function Log([string]$m) { $line = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' ' + $m; Add-Content -Path $logFile -Value $line -Encoding UTF8; Write-Output $line }
function Get-Procs { Get-CimInstance Win32_Process -Filter "Name='python.exe' OR Name='strata-poly.exe'" }
function Stop-Engines {
  Get-Process strata-poly -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
  foreach ($p in Get-Procs) { if ($p.Name -eq 'python.exe' -and ($p.CommandLine -like '*serve.server*' -or $p.CommandLine -like '*tools\polystrata\server.py*')) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue } }
}
function Wait-Loaded([int]$port, [int]$secs) {
  $deadline = (Get-Date).AddSeconds($secs)
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 3
    try { $h = Invoke-RestMethod "http://127.0.0.1:$port/health" -TimeoutSec 3; if ($h.loaded -eq $true) { return $true } } catch {}
  }
  return $false
}
function Start-Prod {
  Start-Process -FilePath 'C:\WINDOWS\System32\WindowsPowerShell\v1.0\powershell.exe' -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',(Join-Path $kv 'start-8083.ps1'),'-Port','8083','-Ctx','1048576','-HostMiB','16384') -WindowStyle Hidden | Out-Null
  return (Wait-Loaded 8083 $WaitSeconds)
}
if (-not (Test-Path -LiteralPath $NewExe)) { Log "candidate missing: $NewExe"; exit 2 }
$candHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $NewExe).Hash
$oldHash = if (Test-Path -LiteralPath $prodExe) { (Get-FileHash -Algorithm SHA256 -LiteralPath $prodExe).Hash } else { '' }
Log "candidate $NewExe sha256=$($candHash.Substring(0,16)) old=$($oldHash.Substring(0,16))"
Set-Content -Path (Join-Path $kv '.paused') -Value 'update-native' -Encoding ASCII
Stop-Engines
Start-Sleep -Seconds 4
# test config: same template, candidate exe (copied next to the DLLs), test port
$candDir = 'D:\HarnessWork\_upstream\poly15\cand'
New-Item -ItemType Directory -Force -Path $candDir | Out-Null
$candCopy = Join-Path $candDir 'strata-poly.exe'
Copy-Item -LiteralPath $NewExe -Destination $candCopy -Force
Get-ChildItem (Join-Path (Split-Path -Parent $prodExe) '*.dll') -ErrorAction SilentlyContinue | ForEach-Object { Copy-Item $_.FullName $candDir -Force }
$code = "import json; d=json.load(open(r'$template',encoding='utf-8-sig')); d['exe']=r'$candCopy'; d['port']=$TestPort; d['log']=r'$kv\native-update-test.log'; json.dump(d,open(r'$kv\native-update-test.json','w',encoding='utf-8'),ensure_ascii=False,indent=1)"
& $python -c $code | Out-Null
Start-Process -FilePath $python -ArgumentList @('-m','serve.server','--engine','strata','--config',(Join-Path $kv 'native-update-test.json'),'--port',"$TestPort",'--host','127.0.0.1') -WorkingDirectory $terminal -RedirectStandardOutput (Join-Path $kv 'native-update-test.out.log') -RedirectStandardError (Join-Path $kv 'native-update-test.err.log') -WindowStyle Hidden | Out-Null
$tested = Wait-Loaded $TestPort 180
$smoke = $false
if ($tested) {
  try {
    $body = '{"model":"x","messages":[{"role":"user","content":"Say hi in 3 words."}],"max_tokens":16,"stream":false,"chat_template_kwargs":{"enable_thinking":false}}'
    $r = Invoke-RestMethod "http://127.0.0.1:$TestPort/v1/chat/completions" -Method Post -Headers @{ 'content-type' = 'application/json' } -Body $body -TimeoutSec 120
    $txt = $r.choices[0].message.content
    $smoke = ($txt -and $txt.Length -gt 0)
    Log "test chat content: $txt"
  } catch { Log "test chat failed: $($_.Exception.Message)" }
}
if ($tested -and $smoke) {
  Log 'candidate passed smoke test; deploying'
  Stop-Engines
  Start-Sleep -Seconds 3
  if ($oldHash) { Copy-Item -LiteralPath $prodExe -Destination (Join-Path $kv ('strata-poly.bak-update-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.exe')) -Force }
  Copy-Item -LiteralPath $NewExe -Destination $prodExe -Force
  $up = Start-Prod
  if ($up) {
    Remove-Item (Join-Path $kv '.paused') -ErrorAction SilentlyContinue
    Log 'deployed; 8083 loaded'
    exit 0
  }
  Log 'prod did not load with the candidate; rolling back'
  if ($oldHash) {
    Copy-Item -LiteralPath (Get-ChildItem (Join-Path $kv 'strata-poly.bak-update-*.exe') | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName -Destination $prodExe -Force
  }
  $up = Start-Prod
  Remove-Item (Join-Path $kv '.paused') -ErrorAction SilentlyContinue
  Log ("rolled back; 8083 loaded=" + $up)
  exit 1
}
Log ("candidate failed (loaded=" + $tested + ", smoke=" + $smoke + "); keeping old exe, restarting 8083")
Stop-Engines
Start-Sleep -Seconds 3
$up = Start-Prod
Remove-Item (Join-Path $kv '.paused') -ErrorAction SilentlyContinue
Log ("8083 loaded=" + $up)
exit 1
