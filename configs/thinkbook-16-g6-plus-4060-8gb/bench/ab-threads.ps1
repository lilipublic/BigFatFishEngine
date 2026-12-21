$ErrorActionPreference = 'Continue'
$py = 'C:\Users\18968\AppData\Local\Programs\Python\Python312\python.exe'
$node = 'D:\HarnessWork\tools\node-v26.15.1-win-x64\node.exe'
$term = 'D:\HarnessWork\poly15\terminal'
$baseCfg = 'D:\HarnessWork\kvmem\native-8083.json'
$m400 = 'D:\HarnessWork\kvmem\bench\m400.mjs'
$sweepDir = 'D:\HarnessWork\kvmem\sweep'
$results = 'D:\HarnessWork\kvmem\bench\ab-threads-results.txt'

function Stop-All {
  Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -like '*serve.server*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Get-Process strata-poly,strata-vision -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 3
}
function Start-Engine([string]$cfgPath) {
  Start-Process -FilePath $py -ArgumentList @('-m','serve.server','--engine','strata','--config',$cfgPath,'--port','8083','--host','127.0.0.1') -WorkingDirectory $term -RedirectStandardOutput "$sweepDir\serve.out.log" -RedirectStandardError "$sweepDir\serve.err.log" -WindowStyle Hidden | Out-Null
  for ($i=0; $i -lt 70; $i++) {
    Start-Sleep -Seconds 3
    try { $h = Invoke-RestMethod 'http://127.0.0.1:8083/health' -TimeoutSec 3; if ($h.loaded -eq $true) { return $true } } catch {}
  }
  return $false
}

$i = 0
foreach ($th in @('8','12','8','12')) {
  $i++
  $cfg = Get-Content $baseCfg -Raw -Encoding UTF8 | ConvertFrom-Json
  $a = [System.Collections.Generic.List[string]]::new(); foreach ($x in $cfg.args) { $a.Add([string]$x) }
  $ix = $a.IndexOf('--threads'); if ($ix -ge 0) { $a[$ix+1] = $th } else { $a.Add('--threads'); $a.Add($th) }
  $cfg.args = $a.ToArray()
  $cfg.log = "$sweepDir\ab-threads-$i-$th.log"
  $tmp = "$sweepDir\ab-threads-$i-$th.json"
  $cfg | ConvertTo-Json -Depth 8 | Set-Content $tmp -Encoding UTF8
  Stop-All
  $ok = Start-Engine $tmp
  if (-not $ok) { Add-Content $results "ab$i threads=$th LOAD_FAIL"; continue }
  $out = & $node $m400 8083 2>&1 | Out-String
  Add-Content $results "ab$i threads=$th => $($out.Trim())"
  Write-Output "ab$i threads=$th => $($out.Trim())"
}
Stop-All
$ok = Start-Engine $baseCfg
Add-Content $results "restored base loaded=$ok"
Write-Output "restored base loaded=$ok"
