param(
  [int]$Tier = 16,
  [int]$Port = 8003,
  [int]$HostRamMB = 0,
  [int]$PinMB = 0,
  [string]$ListenHost = "127.0.0.1",
  [string]$ApiKeyFile = "",
  [int]$ContextSize = 1048576,
  [ValidateSet("on","off","auto")]
  [string]$Vision = "on",
  [string]$KvHostBudget = "10gb",
  [int]$KvVramTokens = 0,
  [switch]$Foreground
)
# start_run40.ps1 - launch seppia run40 (Qwen4-35B-A3B UD-IQ4_XS) with a VRAM tier preset.
# Usage: powershell -ExecutionPolicy Bypass -File start_run40.ps1 -Tier 16
# Tiers: 16 (16GB VRAM) / 12 (12GB) / 8 (8GB) / 6 (6GB)
$ErrorActionPreference = "Stop"

$Root  = Split-Path -Parent $MyInvocation.MyCommand.Definition
$EXE   = Join-Path $Root "seppia_run40.scr"
$MODEL = Join-Path $Root "models\Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf"
$DRAFT = Join-Path $Root "models\Qwen4-35B-A3B-DFlash2"
$PROF  = Join-Path $Root "expert-profile-40x256.bin"

foreach ($p in @($EXE,$MODEL,$DRAFT,$PROF)) {
  if (-not (Test-Path -LiteralPath $p)) { Write-Host "MISSING: $p" -ForegroundColor Red; exit 2 }
}
if ($ApiKeyFile -and -not (Test-Path -LiteralPath $ApiKeyFile)) {
  Write-Host "MISSING API key file: $ApiKeyFile" -ForegroundColor Red
  exit 2
}

switch ($Tier) {
  16 { $budget = "11gb"; $kvTok = "131072" }
  12 { $budget = "10gb"; $kvTok = "131072" }
  8  { $budget = "8gb";  $kvTok = "65536"  }
  6  { $budget = "6gb";  $kvTok = "32768"  }
  default { Write-Host "Tier must be 16 / 12 / 8 / 6" -ForegroundColor Red; exit 2 }
}
if ($KvVramTokens -gt 0) { $kvTok = [string]$KvVramTokens }
if ($ContextSize -le 0 -or $ContextSize -gt 1048576) { Write-Host "ContextSize must be 1..1048576" -ForegroundColor Red; exit 2 }

if ($HostRamMB -le 0) {
  $totalGB = [math]::Round((Get-CimInstance Win32_OperatingSystem).TotalVisibleMemorySize / 1MB)
  if ($totalGB -ge 56) { $HostRamMB = 51200; $PinMB = 40960 }
  elseif ($totalGB -ge 40) { $HostRamMB = 34816; $PinMB = 26624 }
  else { $HostRamMB = 24576; $PinMB = 18432 }
  Write-Host ("RAM {0} GB -> host {1} MB / pin {2} MB" -f $totalGB, $HostRamMB, $PinMB)
}

$env:SEPPIA_HOST_RAM_MB           = "$HostRamMB"
$env:SEPPIA_HOST_PIN_LIMIT_MB     = "$PinMB"
$env:SEPPIA_MOE_BALANCED          = "1"
$env:SEPPIA_ROUTE_PRIOR           = "0.75"
$env:SEPPIA_EXPERT_PROFILE        = $PROF
$env:SEPPIA_PLE_IO                = "ram"
$env:SEPPIA_PLE_PREFAULT          = "0"
$env:TEST_DRAFT_TOKENS            = "7"
$env:SEPPIA_Q4_TREE               = "1"
$env:SEPPIA_Q4_TREE_ADAPT         = "1"
$env:SEPPIA_Q4_TREE_BASE_COST     = "10.8"
$env:SEPPIA_Q4_TREE_NODE_COST     = "0.66"
$env:SEPPIA_Q4_TREE_ADAPT_MAX_CTX = "131072"
# Production run40 is uniform: never inherit the old per-layer weights from a test shell.
Remove-Item Env:SEPPIA_MOE_LAYER_WEIGHTS -ErrorAction SilentlyContinue

$al = @("serve",$MODEL,"--drafter","hybrid","--drafter-path",$DRAFT,"--quant","kv=fp8","--quant","draft=int8","--embed-host","off","--vram-budget",$budget,"--ctx",[string]$ContextSize,"--kv-grow","on","--kv-vram-tokens",$kvTok,"--kv-host-budget",$KvHostBudget,"--port","$Port","--host",$ListenHost,"--model-id","qwen4-35b-a3b","--log-level","INFO","--vision",$Vision,"--draft-tokens","7")
$headers = @{}
if ($ApiKeyFile) {
  $apiKey = (Get-Content -LiteralPath $ApiKeyFile -Raw -ErrorAction Stop).Trim()
  if (-not $apiKey) { Write-Host "API key file is empty: $ApiKeyFile" -ForegroundColor Red; exit 2 }
  $al += @("--api-key-file", $ApiKeyFile)
  $headers["Authorization"] = "Bearer $apiKey"
}

Write-Host ("launching run40 tier={0} budget={1} ctx={2} kvVram={3}tok kvHost={4} vision={5} port={6} host={7}" -f $Tier,$budget,$ContextSize,$kvTok,$KvHostBudget,$Vision,$Port,$ListenHost) -ForegroundColor Cyan

if ($Foreground) {
  & $EXE @al
  exit $LASTEXITCODE
}

$out = Join-Path $Root "run40.out.log"
$err = Join-Path $Root "run40.err.log"
$p = Start-Process -FilePath $EXE -ArgumentList $al -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -WindowStyle Hidden
for ($i = 0; $i -lt 90; $i++) {
  Start-Sleep -Milliseconds 1000
  try {
    $null = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/v1/models" -Headers $headers -TimeoutSec 2
    Write-Host ("READY  http://127.0.0.1:{0}/v1  (pid {1})" -f $Port,$p.Id) -ForegroundColor Green
    exit 0
  } catch { }
  if ($p.HasExited) { break }
}
Write-Host "server did not come up, check run40.err.log" -ForegroundColor Red
if (Test-Path $err) { Get-Content $err -Tail 12 | ForEach-Object { Write-Host $_ } }
exit 1
