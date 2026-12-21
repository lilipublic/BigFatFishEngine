$ErrorActionPreference = 'Continue'
$py = 'C:\Users\18968\AppData\Local\Programs\Python\Python312\python.exe'
$node = 'D:\HarnessWork\tools\node-v26.15.1-win-x64\node.exe'
$term = 'D:\HarnessWork\poly15\terminal'
$baseCfg = 'D:\HarnessWork\kvmem\native-8083.json'
$m400 = 'D:\HarnessWork\kvmem\bench\m400.mjs'
$sweepDir = 'D:\HarnessWork\kvmem\sweep'
New-Item -ItemType Directory -Force -Path $sweepDir | Out-Null
$results = 'D:\HarnessWork\kvmem\bench\sweep-appergb-results.txt'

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

# Each variant: add/replace these arg pairs, plus optional env
$variants = @(
  @{n='window6'; a=@('--window','6')},
  @{n='swaps0'; a=@('--expert-swaps','0')},
  @{n='stage'; a=@('--stage-ahead','512','--stage-ring','1','--stage-next','0')},
  @{n='q6bf16'; a=@('--dense-requant','q6_k','--snap-dtype','bf16')},
  @{n='blockcache'; a=@('--kv-block-cache','4096','--kv-block-stage-above','0')},
  @{n='tail0'; a=@('--tail-skip','0','--defer-rank','off')}
)
foreach ($vr in $variants) {
  $cfg = Get-Content $baseCfg -Raw -Encoding UTF8 | ConvertFrom-Json
  $a = [System.Collections.Generic.List[string]]::new(); foreach ($x in $cfg.args) { $a.Add([string]$x) }
  $av = $vr.a
  for ($j=0; $j -lt $av.Count; $j+=2) {
    $ix = $a.IndexOf($av[$j]); if ($ix -ge 0) { $a[$ix+1] = $av[$j+1] } else { $a.Add($av[$j]); $a.Add($av[$j+1]) }
  }
  $cfg.args = $a.ToArray()
  $cfg.log = "$sweepDir\ap-$($vr.n).log"
  $tmp = "$sweepDir\ap-$($vr.n).json"
  $cfg | ConvertTo-Json -Depth 8 | Set-Content $tmp -Encoding UTF8
  Stop-All
  $ok = Start-Engine $tmp
  if (-not $ok) { Add-Content $results "$($vr.n) LOAD_FAIL"; continue }
  $out = (& $node $m400 8083 2>&1 | Out-String).Trim()
  Add-Content $results "$($vr.n) => $out"
  Write-Output "$($vr.n) => $out"
}
Stop-All
$ok = Start-Engine $baseCfg
Add-Content $results "restored base loaded=$ok"
Write-Output "restored base loaded=$ok"
