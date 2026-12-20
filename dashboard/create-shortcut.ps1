# 大肥鱼引擎 · 创建桌面快捷方式「大肥鱼面板」
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$name = if ($args.Count -ge 1 -and $args[0]) { $args[0] } else { '大肥鱼面板' }
$desk = [Environment]::GetFolderPath('Desktop')
$lnk = Join-Path $desk ($name + '.lnk')
$sh = New-Object -ComObject WScript.Shell
$s = $sh.CreateShortcut($lnk)
$s.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$s.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$here\open-dashboard.ps1`""
$s.WorkingDirectory = $here
$s.IconLocation = "$env:SystemRoot\System32\SHELL32.dll,13"
$s.Description = '大肥鱼引擎面板 · 一键打开'
$s.Save()
Write-Host ("已创建桌面快捷方式: " + $lnk)
