#requires -Version 5.1
<# 大肥鱼引擎 · 创建桌面快捷方式「大肥鱼面板」：双击 = 启动引擎 + 启动 8095 监控面板 + 打开浏览器 #>
param(
  [string]$InstallDir = (Join-Path $env:USERPROFILE 'BigFatFish2060'),
  [string]$Name = '大肥鱼面板',
  [string]$OutDir = ''
)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$open = Join-Path $here 'open-panel-2060.ps1'
if (-not (Test-Path -LiteralPath $open)) { throw ('找不到 ' + $open) }
if (-not $OutDir) { $OutDir = [Environment]::GetFolderPath('Desktop') }
if (-not (Test-Path -LiteralPath $OutDir)) { New-Item -ItemType Directory -Path $OutDir -Force | Out-Null }
$lnk = Join-Path $OutDir ($Name + '.lnk')
$sh = New-Object -ComObject WScript.Shell
$s = $sh.CreateShortcut($lnk)
$s.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$s.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $open + '" -InstallDir "' + $InstallDir + '"'
$s.WorkingDirectory = Split-Path -Parent $here
$s.IconLocation = $(if (Test-Path -LiteralPath (Join-Path (Split-Path -Parent $PSScriptRoot) 'dashboard\bfe.ico')) { Join-Path (Split-Path -Parent $PSScriptRoot) 'dashboard\bfe.ico' } else { "$env:SystemRoot\System32\SHELL32.dll,13" }) + ",0"
$s.Description = '大肥鱼引擎监控面板 · 一键打开'
$s.Save()
Write-Host ('已创建桌面快捷方式: ' + $lnk)
