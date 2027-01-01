#requires -Version 5.1
<#
  大肥鱼引擎 · 一键打开监控面板（桌面快捷方式「大肥鱼面板」调用）
  1) 8083 没起 → 后台调 start-2060.ps1 启动（不阻塞，启动画面会显示蒸饭进度）
  2) 8095 面板没起 → 用 node 启动 dashboard-v3-2060.mjs
  3) 打开 http://127.0.0.1:8095/splash（有启动动画；没有就回退到 /）
#>
param(
  [string]$InstallDir = (Join-Path $env:USERPROFILE 'BigFatFish2060'),
  [int]$Port = 8083,
  [int]$PanelPort = 8095,
  [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
function Say([string]$m) { Write-Host ('[BFE] ' + $m) }
function Show-Error([string]$m) {
  Say $m
  try {
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show($m, '大肥鱼引擎', 'OK', 'Warning') | Out-Null
  } catch {}
}
function Test-Engine {
  try { $h = Invoke-RestMethod ('http://127.0.0.1:' + $Port + '/health') -TimeoutSec 2; return [bool]$h.loaded } catch { return $false }
}
function Test-Panel {
  try { $r = Invoke-WebRequest ('http://127.0.0.1:' + $PanelPort + '/api/status') -TimeoutSec 2 -UseBasicParsing; return ($r.StatusCode -eq 200) } catch { return $false }
}
function Test-Health {
  try { $null = Invoke-RestMethod ('http://127.0.0.1:' + $Port + '/health') -TimeoutSec 2; return $true } catch { return $false }
}
function Get-PanelUrl([int]$pp) {
  $u = 'http://127.0.0.1:' + $pp + '/'
  try {
    $r = Invoke-WebRequest ($u + 'splash') -TimeoutSec 2 -UseBasicParsing
    if ($r.StatusCode -eq 200 -and $r.Content -match 'BIGFATFISH') { return ($u + 'splash') }
  } catch {}
  return $u
}
function Find-Node {
  if ($env:BFE_NODE -and (Test-Path -LiteralPath $env:BFE_NODE)) { return $env:BFE_NODE }
  $c = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($c) { return $c.Source }
  $cands = @(
    (Join-Path $env:ProgramFiles 'nodejs\node.exe'),
    'C:\Program Files (x86)\nodejs\node.exe',
    (Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness\resources\runtime\primary-runtime\dependencies\node\bin\node.exe')
  )
  foreach ($p in $cands) { if ($p -and (Test-Path -LiteralPath $p)) { return $p } }
  return $null
}
try {
  $repoRoot = Split-Path -Parent $PSScriptRoot
  $cfgPath = Join-Path $InstallDir 'config\native-8083.json'
  if (-not (Test-Path -LiteralPath $cfgPath)) {
    Show-Error ('还没有部署大肥鱼引擎：找不到 ' + $cfgPath + '。请先双击 BigFatFish2060-Setup.exe 完成一键安装。')
    exit 1
  }
  if (-not (Test-Engine)) {
    $start = Join-Path $PSScriptRoot 'start-2060.ps1'
    if (-not (Test-Path -LiteralPath $start)) { Show-Error ('找不到启动脚本: ' + $start); exit 1 }
    if (-not (Test-Health)) {
      Say '引擎 8083 还没就绪，后台启动中（首次加载 1-3 分钟，进度会显示在启动画面）...'
      Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',('"' + $start + '"'),'-InstallDir',('"' + $InstallDir + '"'),'-Port',("$Port"),'-WaitSeconds','420') -WindowStyle Hidden | Out-Null
    } else {
      Say '引擎 8083 已在加载中，启动画面会显示进度...'
    }
  }
  if (Test-Panel) {
    # v1.6.172: an old panel process left running from a previous deployment keeps serving the OLD dashboard code,
    # so re-running Setup (which refreshes repo files on disk) still shows the old bugs until the panel is restarted.
    # Always stop the listener on PanelPort and start the freshly refreshed dashboard.
    try {
      $oldConn = Get-NetTCPConnection -LocalPort $PanelPort -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($oldConn) {
        Say ('发现旧面板在运行（PID ' + $oldConn.OwningProcess + '），先停掉它再加载新面板 ...')
        Stop-Process -Id $oldConn.OwningProcess -Force -ErrorAction SilentlyContinue
        Start-Sleep -Milliseconds 800
      }
    } catch {}
  }
  if (-not (Test-Panel)) {
    $node = Find-Node
    if (-not $node) { Show-Error '找不到 Node.js：监控面板需要 Node.js。请安装 Node.js（或设置环境变量 BFE_NODE 指向 node.exe）后重试。'; exit 1 }
    $dashDir = Join-Path $repoRoot 'dashboard'
    $dashJs = Join-Path $dashDir 'dashboard-v3-2060.mjs'
    if (-not (Test-Path -LiteralPath $dashJs)) { Show-Error ('找不到监控面板: ' + $dashJs + '。请重新运行 BigFatFish2060-Setup.exe 更新部署文件。'); exit 1 }
    $logDir = Join-Path $InstallDir 'logs'
    if (-not (Test-Path -LiteralPath $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }
    $env:PORT = "$PanelPort"
$env:BFE_INSTALL_DIR = $InstallDir
    Say ('启动监控面板 8095 (' + $node + ') ...')
    Start-Process -FilePath $node -ArgumentList @(('"' + $dashJs + '"')) -WorkingDirectory $dashDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'dashboard.out.log') -RedirectStandardError (Join-Path $logDir 'dashboard.err.log') | Out-Null
    for ($i = 0; $i -lt 30; $i++) { Start-Sleep -Milliseconds 500; if (Test-Panel) { break } }
    if (-not (Test-Panel)) { Show-Error ('监控面板启动失败：请查看 ' + (Join-Path $logDir 'dashboard.err.log')); exit 1 }
  }
  $url = Get-PanelUrl $PanelPort
  Say ('打开面板: ' + $url)
  if (-not $NoBrowser) { Start-Process $url }
  exit 0
} catch {
  Show-Error ('打开大肥鱼面板失败: ' + $_.Exception.Message)
  exit 1
}
