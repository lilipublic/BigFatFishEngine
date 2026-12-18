<#
  大肥鱼引擎 · RTX 2060 6GB · 原生 PolyStrata poly.15 高速模式（关 KVMem）
  单卡 6GB 只能放一个引擎：启动本模式会暂停 8083 的 KVMem 产线（写 .paused，停引擎/portal），
  8085 起原生 serve；-Restore 会停掉 8085 并让 watchdog 重新拉起 8083 产线。

  用法：
    .\start-native.ps1            启动原生模式（停 8083）
    .\start-native.ps1 -Restore   退出原生模式并恢复 8083

  前置：
    - PolyStrata v0.2.20-poly.15 已编译（见同目录 README），CUDA/CRT DLL 已放在 exe 旁；
    - Qwen4 tokenizer 已放到 <PolyStrata>\terminal\pack\full\tokenizer\；
    - native-poly15.json 里的模型路径 / expert-profile 已按本机改好。
  实测（RTX 2060 6GB / abliterated IQ4_XS / 1M ctx）：m400 80.15 tok/s、28 题 27/28（thinking on）、needle 通过。
#>
param(
  [string]$Config = (Join-Path $PSScriptRoot 'native-poly15.json'),
  [string]$Python = 'D:\HarnessWork\kvmem\app\kvmem-v0.20.poly1\runtime\python\python.exe',
  [string]$Terminal = 'D:\HarnessWork\_upstream\poly15\PolyStrata-0.2.20-poly.15\terminal',
  [int]$Port = 8085,
  [switch]$Restore
)
$ErrorActionPreference = 'Stop'
$kv = 'D:\HarnessWork\kvmem'

function Get-Procs {
  Get-CimInstance Win32_Process -Filter "Name='python.exe' OR Name='strata-poly.exe'"
}
function Stop-Native {
  foreach ($p in Get-Procs) {
    if ($p.Name -eq 'strata-poly.exe' -and $p.CommandLine -like '*poly15\build\strata-poly.exe*') { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
    if ($p.Name -eq 'python.exe' -and $p.CommandLine -like '*serve.server*' -and $p.CommandLine -like '*native-poly15.json*') { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
  }
}
function Stop-Kvmem {
  foreach ($p in Get-Procs) {
    if ($p.Name -eq 'strata-poly.exe' -and $p.CommandLine -like '*--kvmem-budget*') { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
    if ($p.Name -eq 'python.exe' -and $p.CommandLine -like '*tools\polystrata\server.py*') { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
  }
}
function Start-Kvmem {
  Remove-Item (Join-Path $kv '.paused') -ErrorAction SilentlyContinue
  Set-Content -Path (Join-Path $kv '.start-request') -Value (Get-Date).ToString('o') -Encoding ASCII
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 3
    try { $h = Invoke-RestMethod 'http://127.0.0.1:8083/health' -TimeoutSec 3; if ($h.status -eq 'ok') { return $true } } catch {}
  }
  return $false
}

if ($Restore) {
  Stop-Native
  Start-Sleep -Seconds 3
  Write-Output ("8083 KVMem up = {0}" -f (Start-Kvmem))
  return
}

Set-Content -Path (Join-Path $kv '.paused') -Value 'native-poly15' -Encoding ASCII
Stop-Kvmem
Start-Sleep -Seconds 4

$out = 'D:\HarnessWork\_upstream\poly15\native-8085.out.log'
$err = 'D:\HarnessWork\_upstream\poly15\native-8085.err.log'
Start-Process -FilePath $Python -ArgumentList @('-m','serve.server','--engine','strata','--config',$Config,'--port',"$Port",'--host','127.0.0.1') `
  -WorkingDirectory $Terminal -RedirectStandardOutput $out -RedirectStandardError $err -WindowStyle Hidden | Out-Null
$ok = $false
for ($i = 0; $i -lt 45; $i++) {
  Start-Sleep -Seconds 3
  try { $h = Invoke-RestMethod "http://127.0.0.1:$Port/health" -TimeoutSec 3; if ($h.status -eq 'ok') { $ok = $true; Write-Output ($h | ConvertTo-Json -Compress); break } } catch {}
}
Write-Output ("native {0} up = {1}" -f $Port, $ok)
if (-not $ok) { Get-Content $err -Tail 5 -ErrorAction SilentlyContinue }
