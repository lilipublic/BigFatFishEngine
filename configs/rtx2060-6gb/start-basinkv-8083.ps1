# Start the BasinKV preset (best config for 256K/512K int8 or 1M wht_int4) on 8083.
# Called by start-8083.ps1 when .engine-mode is basinkv-int8 / basinkv-1m.
param([int]$Port=8083,[string]$Preset='int8',[int]$WaitSeconds=300)
$ErrorActionPreference='Stop'
$python='D:\HarnessWork\kvmem\app\kvmem-v0.20.poly1\runtime\python\python.exe'
if($Preset -eq '1m'){ $cfg='D:\HarnessWork\kvmem\preset-basinkv-1m.json' } else { $cfg='D:\HarnessWork\kvmem\preset-basinkv-int8.json' }
if(-not (Test-Path -LiteralPath $cfg)){ throw "missing preset $cfg" }
Get-Process strata-poly -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -like '*serve.server*' -or $_.CommandLine -like '*tools\polystrata\server.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 3
Start-Process -FilePath $python -ArgumentList @('-m','serve.server','--engine','strata','--config',$cfg,'--port',"$Port",'--host','0.0.0.0') -WorkingDirectory 'D:\HarnessWork\_upstream\poly15\PolyStrata-0.2.20-poly.15\terminal' -WindowStyle Hidden -RedirectStandardOutput 'D:\HarnessWork\kvmem\basinkv-8083.out.log' -RedirectStandardError 'D:\HarnessWork\kvmem\basinkv-8083.err.log'
$deadline=(Get-Date).AddSeconds($WaitSeconds)
while((Get-Date) -lt $deadline){
  Start-Sleep -Seconds 3
  try{ $h=Invoke-RestMethod "http://127.0.0.1:$Port/health" -TimeoutSec 3; if($h.status -eq 'ok' -and $h.loaded -eq $true){ try{ (Get-Process -Name 'strata-poly' -ErrorAction SilentlyContinue) | ForEach-Object { $_.PriorityClass='High' } }catch{}; exit 0 } }catch{}
}
exit 1

