# 大肥鱼引擎 · 一键打开面板（由 一键打开面板.cmd / 桌面快捷方式调用）
$ErrorActionPreference = 'SilentlyContinue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$port = if ($env:BFE_PORT) { $env:BFE_PORT } else { 8095 }
$base = "http://127.0.0.1:$port"
function Test-Up { try { $r = Invoke-WebRequest "$base/api/status" -TimeoutSec 2 -UseBasicParsing; return ($r.StatusCode -eq 200) } catch { return $false } }
if (-not (Test-Up)) {
  $node = $env:BFE_NODE
  if (-not $node) { $c = Get-Command node -ErrorAction SilentlyContinue; if ($c) { $node = $c.Source } }
  if (-not $node) { $p = Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness\resources\runtime\primary-runtime\dependencies\node\bin\node.exe'; if (Test-Path -LiteralPath $p) { $node = $p } }
  if (-not $node) {
    Write-Host '找不到 node：请安装 Node.js，或设置环境变量 BFE_NODE 指向 node.exe'
    Read-Host '按回车退出'; exit 1
  }
  $js = Join-Path $here 'dashboard-v3-2060.mjs'
  if (-not (Test-Path -LiteralPath $js)) { $js = Join-Path $here 'panel.mjs' }
  $env:PORT = "$port"
  Start-Process -FilePath $node -ArgumentList @('"' + $js + '"') -WorkingDirectory $here -WindowStyle Hidden -RedirectStandardOutput "$here\dashboard.out.log" -RedirectStandardError "$here\dashboard.err.log"
  for ($i = 0; $i -lt 30; $i++) { Start-Sleep -Milliseconds 500; if (Test-Up) { break } }
}
$openUrl = $base
try { $r = Invoke-WebRequest "$base/splash" -TimeoutSec 2 -UseBasicParsing; if ($r.StatusCode -eq 200 -and $r.Content -match 'BIGFATFISH') { $openUrl = "$base/splash" } } catch {}
Start-Process $openUrl
