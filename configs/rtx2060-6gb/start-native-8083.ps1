# Start the native PolyStrata v0.2.20-poly.15 server (no KVMem) on the production port.
# Called by start-8083.ps1 (mode file .engine-mode = native) and by the watchdog.
param(
  [int]$Port = 8083,
  [int]$Ctx = 1048576,
  [int]$HostMiB = 16384,
  [string]$Model = '',
  [int]$WaitSeconds = 300,
  [string]$Template = 'D:\HarnessWork\_upstream\poly15\strata-native-8083.json',
  [string]$OutConfig = 'D:\HarnessWork\kvmem\native-8083.json'
)
$ErrorActionPreference = 'Stop'
$python = 'D:\HarnessWork\kvmem\app\kvmem-v0.20.poly1\runtime\python\python.exe'
$terminal = 'D:\HarnessWork\_upstream\poly15\PolyStrata-0.2.20-poly.15\terminal'
if (-not (Test-Path -LiteralPath $Template)) { throw "native template missing: $Template" }
if ($Model -and (Test-Path -LiteralPath $Model -PathType Leaf)) {
  Set-Content -Path 'D:\HarnessWork\kvmem\.last-model' -Value $Model -Encoding ASCII
} else {
  $Model = ''
}
$code = @"
import json
d = json.load(open(r'$Template', encoding='utf-8-sig'))
a = d['args']
m = r'$Model' or a[a.index('--model') + 1]
a[a.index('--model') + 1] = m
a[a.index('--max-context') + 1] = '$Ctx'
d['port'] = $Port
d.setdefault('vision', {})['model'] = m
json.dump(d, open(r'$OutConfig', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
"@
& $python -c $code
Get-Process strata-poly -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -like '*serve.server*' -or $_.CommandLine -like '*tools\polystrata\server.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 3
Start-Process -FilePath $python -ArgumentList @('-m','serve.server','--engine','strata','--config',$OutConfig,'--port',"$Port",'--host','127.0.0.1') -WorkingDirectory $terminal -RedirectStandardOutput 'D:\HarnessWork\kvmem\native-8083.out.log' -RedirectStandardError 'D:\HarnessWork\kvmem\native-8083.err.log' -WindowStyle Hidden | Out-Null
$deadline = (Get-Date).AddSeconds($WaitSeconds)
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 3
  try { $h = Invoke-RestMethod "http://127.0.0.1:$Port/health" -TimeoutSec 3; if ($h.status -eq 'ok') { try { (Get-Process -Name 'strata-poly' -ErrorAction SilentlyContinue) | ForEach-Object { $_.PriorityClass = 'High' } } catch {}; exit 0 } } catch {}
}
exit 1
