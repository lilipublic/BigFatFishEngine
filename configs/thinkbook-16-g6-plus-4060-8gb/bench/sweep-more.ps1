$ErrorActionPreference = 'Continue'
$py = 'C:\Users\18968\AppData\Local\Programs\Python\Python312\python.exe'
$node = 'D:\HarnessWork\tools\node-v26.15.1-win-x64\node.exe'
$term = 'D:\HarnessWork\poly15\terminal'
$baseCfg = 'D:\HarnessWork\kvmem\native-8083.json'
$m400 = 'D:\HarnessWork\kvmem\bench\m400.mjs'
$sweepDir = 'D:\HarnessWork\kvmem\sweep'
New-Item -ItemType Directory -Force -Path $sweepDir | Out-Null
$results = 'D:\HarnessWork\kvmem\bench\sweep-more-results.txt'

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
function Warm {
  # one short request to let adaptive cache warm slightly (same as m400's first prompt)
  $body = '{"messages":[{"role":"user","content":"hi"}],"max_tokens":8,"temperature":0}'
  try { Invoke-RestMethod 'http://127.0.0.1:8083/v1/chat/completions' -Method Post -ContentType 'application/json' -Body $body -TimeoutSec 120 | Out-Null } catch {}
}

$variants = @(
  @{n='boost25'; k='--draft-cache-boost'; v='2.5'},
  @{n='boost30'; k='--draft-cache-boost'; v='3.0'},
  @{n='swaps512'; k='--expert-swaps'; v='512'},
  @{n='denseq40'; k='--dense-requant'; v='q4_0'},
  @{n='ctx256k'; k='--max-context'; v='262144'}
)
foreach ($vr in $variants) {
  $cfg = Get-Content $baseCfg -Raw -Encoding UTF8 | ConvertFrom-Json
  $a = [System.Collections.Generic.List[string]]::new(); foreach ($x in $cfg.args) { $a.Add([string]$x) }
  $ix = $a.IndexOf($vr.k); if ($ix -ge 0) { $a[$ix+1] = $vr.v } else { $a.Add($vr.k); $a.Add($vr.v) }
  $cfg.args = $a.ToArray()
  $cfg.log = "$sweepDir\$($vr.n).log"
  $tmp = "$sweepDir\$($vr.n).json"
  $cfg | ConvertTo-Json -Depth 8 | Set-Content $tmp -Encoding UTF8
  Stop-All
  $ok = Start-Engine $tmp
  if (-not $ok) { Add-Content $results "$($vr.n) LOAD_FAIL"; continue }
  Warm
  $out = (& $node $m400 8083 2>&1 | Out-String).Trim()
  Add-Content $results "$($vr.n) => $out"
  Write-Output "$($vr.n) => $out"
}
Stop-All
$ok = Start-Engine $baseCfg
Add-Content $results "restored base loaded=$ok"
Write-Output "restored base loaded=$ok"
