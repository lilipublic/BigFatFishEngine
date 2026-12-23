param(
  [int]$Port = 8003
)
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$key  = Join-Path $root "api-key.txt"
$ErrorActionPreference = "Stop"
try {
  $k = (Get-Content -LiteralPath $key -Raw -ErrorAction Stop).Trim()
  $r = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/v1/models" -Headers @{ Authorization = "Bearer $k" } -TimeoutSec 3
  $m = @($r.data)[0]
  Write-Host ("Seppia is running: model={0} max_model_len={1} port={2}" -f $m.id, $m.max_model_len, $Port) -ForegroundColor Green
  exit 0
} catch {
  Write-Host ("Seppia is not responding on port {0}: {1}" -f $Port, $_.Exception.Message) -ForegroundColor Red
  exit 1
}
