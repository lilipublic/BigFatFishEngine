#requires -Version 5.1
<#
  BigFatFish Engine - RTX 2060 6GB 一键部署（Windows）
  用法: 双击 BigFatFish2060-Setup.exe （或仓库根的 一键部署.cmd / powershell -ExecutionPolicy Bypass -File deploy\oneclick-2060.ps1）

  做: 机器检查 -> 下 PolyStrata poly.18 官方引擎 + stage-lend env + terminal -> 下 UD-IQ4_XS 模型(2 片, sha256)
      -> 写 config\native-8083.json -> 启动 8083 -> 等 /health loaded
  已有本地 Qwen4-35B-A3B GGUF？不用下 32GB：-ModelPath <gguf>，或双击后按提示选扫描到的本地模型。
  识图: strata-vision.exe 视觉头放 CPU 跑（vision.gpu=false，不占 6GB 显存）；会自动下 mmproj-BF16.gguf (~861MB)。-NoVision 关闭。
  产物: <InstallDir>\config\native-8083.json, <InstallDir>\logs\, <InstallDir>\engine\, <InstallDir>\models\
#>
param(
  [string]$InstallDir = (Join-Path $env:USERPROFILE 'BigFatFish2060'),
  [string]$Mirror = 'hf-mirror.com',
  [string]$Engine = '',
  [string]$ModelPath = '',
  [switch]$SkipModel,
  [switch]$SkipEngine,
  [switch]$NoStart,
  [switch]$NoVision
)
$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent $PSScriptRoot
function Say([string]$m) { Write-Host ('[BFE] ' + $m) }

function Get-RemoteFile {
  param([string]$Url, [string]$OutFile, [long]$Size = 0)
  $dir = Split-Path -Parent $OutFile
  if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  if ($Size -gt 0 -and (Test-Path -LiteralPath $OutFile) -and ((Get-Item -LiteralPath $OutFile).Length -eq $Size)) {
    Say ('已下载，跳过: ' + (Split-Path -Leaf $OutFile)); return
  }
  $try = 0
  while ($true) {
    $try++
    Say ('下载 (第 ' + $try + ' 次): ' + $Url)
    # --ssl-no-revoke: Windows schannel 默认要查吊销；部分网络连不上吊销服务器会报
    # curl exit 60 CRYPT_E_NO_REVOCATION_CHECK (0x80092012)。跳过吊销检查（仍校验证书与域名）。
    & curl.exe -L --fail --ssl-no-revoke -C - -o $OutFile $Url
    $code = $LASTEXITCODE
    $got = 0
    if (Test-Path -LiteralPath $OutFile) { $got = (Get-Item -LiteralPath $OutFile).Length }
    if ($Size -gt 0) { if ($got -eq $Size) { Say ('完成: ' + (Split-Path -Leaf $OutFile)); return } }
    elseif ($code -eq 0 -and $got -gt 0) { return }
    if ($try -ge 5) { throw ('下载失败 (curl exit ' + $code + '): ' + $Url + ' —— 若日志是 CRYPT_E_NO_REVOCATION_CHECK，请更新到 v1.6.165+（curl 加 --ssl-no-revoke）或检查网络/代理') }
    Say '连接中断 —— 3 秒后断点续传重试...'
    Start-Sleep -Seconds 3
  }
}

Write-Host '==== 大肥鱼引擎 · RTX 2060 6GB 一键部署 ===='
$cs = Get-CimInstance Win32_ComputerSystem
$ramGB = [math]::Round($cs.TotalPhysicalMemory / 1GB, 1)
Say ('内存: ' + $ramGB + ' GB (推荐 48GB; 32GB 起)')
if ($ramGB -lt 30) { Write-Warning '内存 < 30GB：Qwen4-35B 的专家要放进内存，可能不够。' }
$sm = & nvidia-smi --query-gpu=name,memory.total --format=csv,noheader,nounits 2>$null
if (-not $sm) { throw '找不到 nvidia-smi：需要 NVIDIA 显卡 + 驱动 580+' }
Say ('显卡: ' + (($sm | Select-Object -First 1) -replace '\s+', ' '))
$gm = [int](($sm | Select-Object -First 1) -split ',')[1].Trim()
if ($gm -lt 5500) { throw ('显存 ' + $gm + ' MiB < 6GB，这套配置跑不了。') }
$drive = (Split-Path -Qualifier $InstallDir).TrimEnd(':')
$freeGB = [math]::Round((Get-PSDrive -Name $drive).Free / 1GB, 1)
Say ('磁盘 ' + $drive + ' 空闲: ' + $freeGB + ' GB (下载官方模型需要 ~75GB: 引擎 0.2GB + 模型 32GB + 余量；用本地模型只要 ~2GB)')
$dirs = @($InstallDir, (Join-Path $InstallDir 'downloads'), (Join-Path $InstallDir 'engine'), (Join-Path $InstallDir 'models\UD-IQ4_XS'), (Join-Path $InstallDir 'config'), (Join-Path $InstallDir 'logs'))
foreach ($d in $dirs) { if (-not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null } }

# ---- 设备扫描 → 按 catalog/engines.json 列出本机实测的引擎/档位，让用户选 ----
$sel = $null
$catPath = Join-Path $RepoRoot 'catalog\engines.json'
if (Test-Path -LiteralPath $catPath) {
  $cat = Get-Content -LiteralPath $catPath -Raw -Encoding UTF8 | ConvertFrom-Json
  $gpuName = (($sm | Select-Object -First 1) -split ',')[0].Trim()
  $machineId = ''
  foreach ($mp in $cat.machines.PSObject.Properties) {
    foreach ($pat in $mp.Value.gpu_match) { if ($gpuName -match $pat) { $machineId = $mp.Name } }
  }
  if ($machineId) {
    Say ('扫描: ' + $gpuName + ' -> 机型 ' + $machineId + ' · ' + $cat.machines.$machineId.name)
    $opts = @($cat.engines | Where-Object { $_.machine -eq $machineId })
    Write-Host ''
    Write-Host '本机实测的引擎/档位 — 选一个下载并启动（decode = 中位 tok/s）:'
    $i = 0
    foreach ($o in $opts) { $i++; Write-Host ('  [' + $i + '] ' + $o.label + ' | ctx ' + $o.ctx + ' | decode ' + $o.decode_median_tok_s + ' | ' + $o.evidence) }
    if ($Engine) {
      $sel = $opts | Where-Object { $_.id -eq $Engine } | Select-Object -First 1
      if (-not $sel) { throw ('catalog 里没有这个 engine id: ' + $Engine) }
    } else {
      # 一键: auto-pick the catalog's default engine when there is exactly one; otherwise prompt.
      $def = @($opts | Where-Object { $_.default })
      if ($def.Count -eq 1) {
        $sel = $def[0]
        Say ('一键默认引擎: ' + $sel.id + ' — ' + $sel.label)
        Say ('  （想装别的档位：加 -Engine <id>，或直接运行本脚本手动选）')
      } else {
        $pick = Read-Host '输入编号选择要下载/启动的引擎（直接回车 = 1）'
        if (-not $pick) { $pick = '1' }
        $pi = 0
        [void][int]::TryParse($pick, [ref]$pi)
        if ($pi -lt 1 -or $pi -gt $opts.Count) { throw ('无效编号: ' + $pick) }
        $sel = $opts[$pi - 1]
      }
    }
    Say ('已选: ' + $sel.id + ' — ' + $sel.label)
  } else {
    Write-Warning ('catalog 没有 "' + $gpuName + '" 的实测档位。继续用默认 128K 配置（不保证）。')
  }
} else { Write-Warning '找不到 catalog/engines.json，用默认 128K 配置。' }

# ---- 已有本地模型？别再强制下载 32GB ----
# 只读 GGUF 头部 metadata：general.architecture / general.name。
function Get-GgufMeta {
  param([string]$Path)
  $r = @{ ok = $false; arch = ''; name = ''; why = '' }
  try {
    $fs = [System.IO.File]::OpenRead($Path)
    try {
      $n = [int][Math]::Min([long]8388608, $fs.Length)
      $buf = New-Object byte[] $n
      $off = 0
      while ($off -lt $n) { $k = $fs.Read($buf, $off, $n - $off); if ($k -le 0) { break }; $off += $k }
    } finally { $fs.Dispose() }
    if ($n -lt 24 -or $buf[0] -ne 0x47 -or $buf[1] -ne 0x47 -or $buf[2] -ne 0x55 -or $buf[3] -ne 0x46) { $r.why = '不是 GGUF (magic)'; return $r }
    $latin = [System.Text.Encoding]::GetEncoding(28591).GetString($buf)
    foreach ($key in @('general.architecture', 'general.name')) {
      $i = $latin.IndexOf($key)
      if ($i -lt 0) { continue }
      $p = $i + $key.Length
      if ($p + 12 -gt $n) { continue }
      $tp = [BitConverter]::ToUInt32($buf, $p)
      if ($tp -ne 8) { continue }
      $ln = [long][BitConverter]::ToUInt64($buf, $p + 4)
      if ($ln -lt 1 -or $ln -gt 512 -or $p + 12 + $ln -gt $n) { continue }
      $val = [System.Text.Encoding]::UTF8.GetString($buf, $p + 12, [int]$ln)
      if ($key -eq 'general.architecture') { $r.arch = $val } else { $r.name = $val }
      $r.ok = $true
    }
  } catch { $r.why = $_.Exception.Message }
  return $r
}

function Find-LocalGguf {
  $roots = @($InstallDir, (Join-Path $env:USERPROFILE 'Downloads'), (Join-Path $env:USERPROFILE 'Desktop'), (Join-Path $env:USERPROFILE 'Documents'), (Join-Path $env:USERPROFILE 'models'), (Join-Path $env:USERPROFILE '.lmstudio\models'), (Join-Path $env:USERPROFILE '.cache\lm-studio\models'))
  $seen = @{}
  $out = @()
  foreach ($root in $roots) {
    if (-not $root -or -not (Test-Path -LiteralPath $root)) { continue }
    try { $gg = @(Get-ChildItem -LiteralPath $root -Recurse -File -Filter '*.gguf' -Depth 4 -ErrorAction SilentlyContinue) } catch { continue }
    foreach ($f in $gg) {
      if ($f.Length -lt 500MB) { continue }
      if ($f.Name -match '-0000[2-9]-of-') { continue }   # 分片只列第一片
      $full = $f.FullName
      if ($seen.ContainsKey($full)) { continue }
      $seen[$full] = $true
      $out += $f
      if ($out.Count -ge 12) { break }
    }
    if ($out.Count -ge 12) { break }
  }
  return $out
}

$localModel = ''
if ($ModelPath) {
  if (-not (Test-Path -LiteralPath $ModelPath)) { throw ('-ModelPath 找不到: ' + $ModelPath) }
  $localModel = (Resolve-Path -LiteralPath $ModelPath).Path
} elseif (-not $SkipModel) {
  $found = @(Find-LocalGguf)
  if ($found.Count -gt 0) {
    Write-Host ''
    Write-Host '发现本机已有 GGUF 模型（可以用它，不用下 32GB）:'
    for ($i = 0; $i -lt $found.Count; $i++) {
      $mi = Get-GgufMeta $found[$i].FullName
      Write-Host ('  [' + ($i + 1) + '] ' + $found[$i].FullName + ' (' + [math]::Round($found[$i].Length / 1GB, 1) + ' GB, arch=' + $mi.arch + ')')
    }
    $ask = Read-Host '回车 = 用 [1] 本地模型；输入别的编号；粘贴 gguf 完整路径；输入 d = 下载官方 UD-IQ4_XS 32GB'
    if ($ask -eq 'd' -or $ask -eq 'D') { $localModel = '' }
    elseif (-not $ask) { $localModel = $found[0].FullName }
    elseif ($ask -match '^\d+$' -and [int]$ask -ge 1 -and [int]$ask -le $found.Count) { $localModel = $found[[int]$ask - 1].FullName }
    else { $localModel = $ask.Trim('"') }
  } else {
    $ask = Read-Host '本机已有本地 GGUF 模型吗？粘贴完整路径（回车 = 下载官方 UD-IQ4_XS 32GB）'
    if ($ask) { $localModel = $ask.Trim('"') }
  }
}

if ($localModel) {
  if (-not (Test-Path -LiteralPath $localModel)) { throw ('找不到本地模型: ' + $localModel) }
  $li = Get-Item -LiteralPath $localModel
  if ($li.PSIsContainer) {
    $cand = @(Get-ChildItem -LiteralPath $li.FullName -File -Filter '*.gguf' | Where-Object { $_.Name -notmatch '-0000[2-9]-of-' } | Sort-Object Length -Descending)
    if ($cand.Count -lt 1) { throw ('目录里没有 .gguf: ' + $localModel) }
    $localModel = $cand[0].FullName
    $li = Get-Item -LiteralPath $localModel
  }
  if ($li.Name -match '-00001-of-(\d{5})\.gguf$') {
    $tot = $Matches[1]
    for ($si = 2; $si -le [int]$tot; $si++) {
      $sib = $li.FullName -replace '-00001-of-\d{5}\.gguf$', ('-' + $si.ToString('00000') + '-of-' + $tot + '.gguf')
      if (-not (Test-Path -LiteralPath $sib)) { throw ('本地模型缺分片: ' + $sib) }
    }
  }
  $mm = Get-GgufMeta $localModel
  if (-not $mm.ok -or $mm.arch -ne 'qwen4exp') {
    Write-Warning ('本地模型 arch = "' + $mm.arch + '"' + $(if ($mm.why) { ' (' + $mm.why + ')' } else { '' }) + '；本部署的配置只为 Qwen4-35B-A3B (arch=qwen4exp) 调过，不能直接套。')
    throw '本地模型不兼容：arch 不是 qwen4exp（Qwen4-35B-A3B）。请换 Qwen4-35B-A3B 的 GGUF，或不带 -ModelPath 重新运行（下载官方 32GB 模型）。'
  }
  Say ('用本地模型: ' + $localModel + ' (' + $mm.name + ', arch=' + $mm.arch + ', ' + [math]::Round($li.Length / 1GB, 1) + ' GB)')
}

$engineDir = Join-Path $InstallDir 'engine\poly18'
if (-not $SkipEngine) {
  # 官方 PolyStrata v0.2.20-poly.18 Windows x64 (CUDA 13) release — built for sm_75;86;89;120, so native on RTX 2060 (sm75).
  # This is the current production engine: poly18-mod differs from upstream poly18 only by "stage-lend decode default ON",
  # which the config's env field below reproduces (STRATA_POLY_STAGE_LEND_DECODE=1). See docs/ONECLICK.md.
  $zipUrl = 'https://github.com/simplexai-labs/PolyStrata/releases/download/v0.2.20-poly.18/strata-poly-windows-x64-932700327a247a50.zip'
  $zipPath = Join-Path $InstallDir 'downloads\poly18-win64.zip'
  Get-RemoteFile -Url $zipUrl -OutFile $zipPath -Size 141403554
  if (-not (Test-Path -LiteralPath $engineDir)) { Expand-Archive -LiteralPath $zipPath -DestinationPath $engineDir -Force }
  $srcZip = Join-Path $InstallDir 'downloads\polystrata-src-poly18.zip'
  $srcUrl = 'https://codeload.github.com/simplexai-labs/PolyStrata/zip/refs/tags/v0.2.20-poly.18'
  if (-not (Test-Path -LiteralPath $srcZip)) { Get-RemoteFile -Url $srcUrl -OutFile $srcZip }
  Expand-Archive -LiteralPath $srcZip -DestinationPath (Join-Path $InstallDir 'engine\src') -Force
}
$exeFile = Get-ChildItem -LiteralPath $engineDir -Recurse -Filter 'strata-poly.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $exeFile) { throw ('找不到 strata-poly.exe（在 ' + $engineDir + '）—— 不要加 -SkipEngine，或检查引擎下载。') }
$terminal = Get-ChildItem -LiteralPath (Join-Path $InstallDir 'engine\src') -Recurse -Directory -Filter 'terminal' -ErrorAction SilentlyContinue | Where-Object { Test-Path (Join-Path $_.FullName 'serve\server.py') } | Select-Object -First 1
if (-not $terminal) { throw '找不到 PolyStrata terminal（serve.server）—— 源码包没解开？' }
Say ('引擎: ' + $exeFile.FullName)
Say ('terminal: ' + $terminal.FullName)

$modelDir = Join-Path $InstallDir 'models\UD-IQ4_XS'
$shard1 = 'Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00001-of-00002.gguf'
$shard2 = 'Qwen4-35B-A3B-abliterated-UD-IQ4_XS-00002-of-00002.gguf'
$modelFile = Join-Path $modelDir $shard1
$baseUrl = 'https://' + $Mirror + '/SC117/Qwen4-35B-A3B-abliterated-UD-GGUF/resolve/main/UD-IQ4_XS/'
if ($localModel) { $modelFile = $localModel; Say ('用本地模型，跳过 32GB 下载: ' + $localModel) }
elseif ($SkipModel) { throw '-SkipModel 需要搭配 -ModelPath <本地 gguf 路径>（或者双击后按提示选本地模型）。' }
else {
  $files = @(
    @{ n = $shard1; s = [long]20516282464; h = '7cfc30e5159a67346061c2084cf4e65f068b2b0ad17c12f255903767acdf317f' },
    @{ n = $shard2; s = [long]11520258240; h = '419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4' }
  )
  foreach ($f in $files) {
    $out = Join-Path $modelDir $f.n
    Get-RemoteFile -Url ($baseUrl + $f.n) -OutFile $out -Size $f.s
    Say ('校验 sha256: ' + $f.n)
    $hh = (Get-FileHash -LiteralPath $out -Algorithm SHA256).Hash.ToLower()
    if ($hh -ne $f.h) { throw ('SHA256 不符: ' + $out + '  得到 ' + $hh) }
    Say 'sha256 OK'
  }
}

# ---- 识图: 视觉头放 CPU（vision.gpu=false，不占 6GB 显存）----
$visionExe = $null
$mmprojFile = ''
if (-not $NoVision) {
  $visionExe = Get-ChildItem -LiteralPath $engineDir -Recurse -Filter 'strata-vision.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($visionExe) {
    foreach ($mp in @((Join-Path $InstallDir 'models\mmproj-BF16.gguf'), (Join-Path $InstallDir 'models\UD-IQ4_XS\mmproj-BF16.gguf'), (Join-Path $InstallDir 'models\mmproj-F16.gguf'))) {
      if (Test-Path -LiteralPath $mp) { $mmprojFile = $mp; break }
    }
    if (-not $mmprojFile) {
      $mmDest = Join-Path $InstallDir 'models\mmproj-BF16.gguf'
      $mmUrl = 'https://' + $Mirror + '/SC117/Qwen4-35B-A3B-abliterated-UD-GGUF/resolve/main/mmproj-BF16.gguf'
      Say '下载识图的视觉投影器 mmproj-BF16.gguf (~861 MB，放 CPU 跑，不占显存)...'
      Get-RemoteFile -Url $mmUrl -OutFile $mmDest -Size 902822144
      $mmSha = (Get-FileHash -LiteralPath $mmDest -Algorithm SHA256).Hash.ToLower()
      if ($mmSha -ne 'db3ccef727493272bd338ca87a3e186caaf5fe442118de1c561f7e07ac15a70e') { throw ('mmproj SHA256 不符: ' + $mmDest) }
      $mmprojFile = $mmDest
    }
    Say ('识图材料: ' + $visionExe.Name + ' + ' + (Split-Path -Leaf $mmprojFile) + ' (CPU 视觉头)')
  } else {
    Write-Warning '引擎包里没找到 strata-vision.exe：本次部署不带识图（纯文本照常）。'
  }
} else { Say '已指定 -NoVision：本次部署不带识图（纯文本照常）。' }
$tplRel = 'configs\rtx2060-6gb\native-8083.json'
$profRel = 'configs\rtx2060-6gb\expert-profile-trained.bin'
if ($sel) { $tplRel = $sel.config; if ($sel.expert_profile) { $profRel = $sel.expert_profile } }
$profileSrc = Join-Path $RepoRoot $profRel
$profileDest = Join-Path $InstallDir ('config\' + (Split-Path -Leaf $profileSrc))
if (Test-Path -LiteralPath $profileSrc) { Copy-Item -LiteralPath $profileSrc -Destination $profileDest -Force }
$tpl = Join-Path $RepoRoot $tplRel
$cfg = Get-Content -LiteralPath $tpl -Raw -Encoding UTF8 | ConvertFrom-Json
$a = @($cfg.args)
function Set-Arg([object[]]$arr, [string]$name, [string]$val) {
  $i = [Array]::IndexOf($arr, $name)
  if ($i -lt 0 -or $i + 1 -ge $arr.Length) { throw ('模板里没有参数: ' + $name) }
  $arr[$i + 1] = $val
}
Set-Arg $a '--model' $modelFile
Set-Arg $a '--expert-profile' $profileDest
if ($sel -and $sel.arg_override) { foreach ($pp in $sel.arg_override.PSObject.Properties) { Set-Arg $a $pp.Name ([string]$pp.Value) } }
else { Set-Arg $a '--max-context' '131072' }
$cfg.args = $a
$cfg.exe = $exeFile.FullName
$cfg.cwd = $terminal.FullName
$cfg.log = (Join-Path $InstallDir 'logs\native-8083.log')
$cfg.port = 8083
$cfg.gpu = 0
# stage-lend decode default ON = the poly18-mod production behavior. The official poly18 release ships it OFF;
# serve.server merges the config's "env" field into the engine environment (child_env), so setting it here turns
# stage-lend on — equivalent to our poly18-mod fork, which differs from upstream poly18 only in this default.
# Measured (RTX 2060 sm75, Qwen4-35B-A3B IQ4_XS): 512K needle 63.6->66.4 (bk137), 256K 64.1->69.7 (bk136); gate28 ok.
if ($cfg.PSObject.Properties.Name -contains 'env') {
  $cfg.env | Add-Member -NotePropertyName STRATA_POLY_STAGE_LEND_DECODE -NotePropertyValue '1' -Force
} else {
  $cfg | Add-Member -NotePropertyName env -NotePropertyValue ([pscustomobject]@{ STRATA_POLY_STAGE_LEND_DECODE = '1' })
}
# 识图：视觉头（strata-vision.exe + mmproj）放 CPU 跑（vision.gpu=false）→ 不占 6GB 显存。
# 只有找不到 strata-vision.exe、没下到 mmproj 或用户指定 -NoVision 时才去掉 vision（纯文本照常）。
if ($visionExe -and $mmprojFile -and ($cfg.PSObject.Properties.Name -contains 'vision')) {
  $cfg.vision.exe = $visionExe.FullName
  $cfg.vision.mmproj = $mmprojFile
  $cfg.vision.model = $modelFile
  $cfg.vision.gpu = $false
  if (-not ($cfg.vision.PSObject.Properties.Name -contains 'max_tokens')) { $cfg.vision | Add-Member -NotePropertyName max_tokens -NotePropertyValue 1024 -Force }
  if (-not ($cfg.vision.PSObject.Properties.Name -contains 'threads')) { $cfg.vision | Add-Member -NotePropertyName threads -NotePropertyValue 6 -Force }
  Say '识图: 开（CPU 视觉头，vision.gpu=false）'
} else {
  if ($cfg.PSObject.Properties.Name -contains 'vision') { $cfg.PSObject.Properties.Remove('vision') }
  Say '识图: 关（纯文本照常）'
}
$cfgOut = Join-Path $InstallDir 'config\native-8083.json'
[System.IO.File]::WriteAllText($cfgOut, ($cfg | ConvertTo-Json -Depth 10), (New-Object System.Text.UTF8Encoding($false)))
Say ('配置写好: ' + $cfgOut)

$startCmd = Join-Path $InstallDir '一键启动.cmd'
$lines = @('@echo off', 'chcp 65001 >nul', ('powershell -NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $PSScriptRoot 'open-panel-2060.ps1') + '" -InstallDir "' + $InstallDir + '" %*'), 'pause')
[System.IO.File]::WriteAllText($startCmd, ($lines -join "`r`n") + "`r`n", (New-Object System.Text.UTF8Encoding($true)))
Say ('启动入口: ' + $startCmd)
try {
  & (Join-Path $PSScriptRoot 'create-shortcut-2060.ps1') -InstallDir $InstallDir | Out-Host
  Say '已创建桌面快捷方式「大肥鱼面板」：以后双击它 = 启动引擎 + 打开 8095 监控面板。'
} catch {
  Say ('创建桌面快捷方式失败（可忽略，仍可用 一键启动.cmd）: ' + $_.Exception.Message)
}

if ($NoStart) { Say '已部署（-NoStart，没有启动）。'; exit 0 }
& (Join-Path $PSScriptRoot 'open-panel-2060.ps1') -InstallDir $InstallDir
