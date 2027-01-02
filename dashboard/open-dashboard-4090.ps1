# BigFatFish Engine - RTX 4090 dashboard launcher (dashboard-v3-4090.mjs, port 8095)
$ErrorActionPreference = 'SilentlyContinue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$port = if ($env:BFE_PORT) { $env:BFE_PORT } else { 8095 }
$base = "http://127.0.0.1:$port"
if (-not $env:BFE_API) { $env:BFE_API = 'http://127.0.0.1:8080' }
if (-not $env:BFE_WLOG) { $env:BFE_WLOG = 'D:\seppia\logs\serve.err' }
function Test-Up { try { $r = Invoke-WebRequest "$base/api/status" -TimeoutSec 2 -UseBasicParsing; return ($r.StatusCode -eq 200) } catch { return $false } }
if (-not (Test-Up)) {
  $node = $env:BFE_NODE
  if (-not $node) { $c = Get-Command node -ErrorAction SilentlyContinue; if ($c) { $node = $c.Source } }
  if (-not $node) { Write-Host 'node not found: set BFE_NODE to node.exe'; Read-Host 'Enter to exit'; exit 1 }
  $cmd = 'cmd.exe /c cd /d "' + $here + '" && set "BFE_WLOG=' + $env:BFE_WLOG + '" && "' + $node + '" dashboard-v3-4090.mjs >> "' + $here + '\dashboard-v3.out.log" 2>&1'
  Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd } | Out-Null
  for ($i = 0; $i -lt 30; $i++) { Start-Sleep -Milliseconds 500; if (Test-Up) { break } }
}
& cmd.exe /c start "" $base
