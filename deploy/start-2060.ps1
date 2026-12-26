#requires -Version 5.1
<#
  BigFatFish — 启动已部署的 RTX 2060 引擎 (8083, PolyStrata poly.18 + stage-lend env + UD-IQ4_XS)
  用法: 双击 一键启动.cmd  /  powershell -ExecutionPolicy Bypass -File deploy\start-2060.ps1
#>
param(
  [string]$InstallDir = (Join-Path $env:USERPROFILE 'BigFatFish2060'),
  [int]$Port = 8083,
  [int]$WaitSeconds = 300
)
$ErrorActionPreference = 'Stop'
function Say([string]$m) { Write-Host ('[BFE] ' + $m) }
$cfgPath = Join-Path $InstallDir 'config\native-8083.json'
if (-not (Test-Path -LiteralPath $cfgPath)) { throw ('找不到 ' + $cfgPath + ' —— 先跑 一键部署.cmd') }
$cfg = Get-Content -LiteralPath $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
$terminal = $cfg.cwd
if (-not (Test-Path -LiteralPath (Join-Path $terminal 'serve\server.py'))) { throw ('terminal 不完整: ' + $terminal) }

$pyCmd = Get-Command python.exe -ErrorAction SilentlyContinue
if (-not $pyCmd) { throw '找不到 python.exe（需要 Python 3.10+，加入 PATH）。可先用官方 PolyStrata START-HERE 安装 Python。' }
$python = $pyCmd.Source
Say ('Python: ' + $python)
$ver = & $python -c "import sys;print('%d.%d'%sys.version_info[:2])" 2>$null
if ($LASTEXITCODE -ne 0 -or [double]$ver -lt 3.10) { throw ('需要 Python 3.10+，当前: ' + $ver) }

try { $h = Invoke-RestMethod ('http://127.0.0.1:' + $Port + '/health') -TimeoutSec 3; if ($h.loaded) { Say ('服务已在运行 (loaded). API: http://127.0.0.1:' + $Port + '/v1'); exit 0 } } catch {}

& $python -c 'import numpy, jinja2, regex, yaml, tqdm, requests, PIL, psutil' 2>$null
if ($LASTEXITCODE -ne 0) {
  Say '安装 Python 依赖 (requirements.txt)...'
  & $python -m pip install --disable-pip-version-check -r (Join-Path $terminal 'requirements.txt')
  if ($LASTEXITCODE -ne 0) { throw 'pip install 失败' }
}

# CUDA runtime DLLs (cublas64_13.dll / cudart64_13.dll): pip NVIDIA wheels, the same versions official PolyStrata setup uses
$probeFile = Join-Path $env:TEMP 'bfe_cuda_probe.py'
@"
import site, glob, os
ps = []
for s in site.getsitepackages():
    for p in glob.glob(os.path.join(s, 'nvidia', '**', 'cublas64_13.dll'), recursive=True):
        ps.append(os.path.dirname(p))
print(';'.join(sorted(set(ps))))
"@ | Set-Content -Path $probeFile -Encoding ASCII
$cuda = ((& $python $probeFile) -join '').Trim()
if (-not (Test-Path (Join-Path (Split-Path -Parent $cfg.exe) 'cublas64_13.dll')) -and -not $cuda) {
  Say '安装 NVIDIA CUDA 运行库 wheels (nvidia-cublas 13.0.2.14 / nvidia-cuda-runtime 13.0.96)...'
  & $python -m pip install --break-system-packages --disable-pip-version-check 'nvidia-cublas==13.0.2.14' 'nvidia-cuda-runtime==13.0.96'
  if ($LASTEXITCODE -ne 0) { throw 'CUDA wheel 安装失败' }
  $cuda = ((& $python $probeFile) -join '').Trim()
}
if ($cuda) { $env:Path = $cuda + ';' + $env:Path; Say ('CUDA DLLs: ' + $cuda) }

$out = Join-Path $InstallDir 'logs\server.out.log'
$err = Join-Path $InstallDir 'logs\server.err.log'
Say ('启动 8083 (' + $cfg.exe + ') ... 第一次加载要 1-3 分钟')
$argsList = @('-m', 'serve.server', '--engine', 'strata', '--config', ('"' + $cfgPath + '"'), '--port', "$Port", '--host', '127.0.0.1')
$p = Start-Process -FilePath $python -ArgumentList $argsList -WorkingDirectory $terminal -RedirectStandardOutput $out -RedirectStandardError $err -WindowStyle Hidden -PassThru
$deadline = (Get-Date).AddSeconds($WaitSeconds)
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 3
  if ($p.HasExited) { break }
  try {
    $h = Invoke-RestMethod ('http://127.0.0.1:' + $Port + '/health') -TimeoutSec 3
    if ($h.loaded -eq $true) {
      Say ('就绪! API: http://127.0.0.1:' + $Port + '/v1   (max_context=' + $h.max_context + ')')
      Say ('聊天: 在 http://127.0.0.1:' + $Port + '/ 打开，或把 OpenAI 兼容客户端指向上面这个地址。')
      exit 0
    }
  } catch {}
}
Write-Host ('未在 ' + $WaitSeconds + ' 秒内就绪。看日志: ' + $out + ' , ' + $err)
exit 1
