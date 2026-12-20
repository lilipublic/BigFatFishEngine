@echo off
setlocal EnableExtensions
rem RTX 3080 Laptop 16GB optimized Seppia v0.6.4 (non-uniform MoE cache).
rem Set SEPPIA_HOME to the engine root (contains bin\seppia.exe, models, config).
rem This script reads weights/profile from the directory it is in.
if not defined SEPPIA_HOME (
  echo Set SEPPIA_HOME to the Seppia engine root, e.g. set SEPPIA_HOME=D:\ai\seppia
  exit /b 1
)
if not exist "%SEPPIA_HOME%\bin\seppia.exe" (
  echo seppia.exe not found under %SEPPIA_HOME%\bin
  exit /b 1
)
set "BFE_SEPPIA_CONFIG=%~dp0"
if not exist "%BFE_SEPPIA_CONFIG%moe-layer-weights.txt" (
  echo Missing moe-layer-weights.txt beside this script
  exit /b 1
)
if not exist "%BFE_SEPPIA_CONFIG%expert-profile-40x256.bin" (
  echo Missing expert-profile-40x256.bin beside this script
  exit /b 1
)
set "SEPPIA_MOE_LAYER_WEIGHTS="
for /f "usebackq tokens=*" %%W in ("%BFE_SEPPIA_CONFIG%moe-layer-weights.txt") do set "SEPPIA_MOE_LAYER_WEIGHTS=%%W"
if not defined SEPPIA_MOE_LAYER_WEIGHTS (
  echo Could not read moe-layer-weights.txt
  exit /b 1
)
set "SEPPIA_EXPERT_PROFILE=%BFE_SEPPIA_CONFIG%expert-profile-40x256.bin"
set "SEPPIA_MOE_BALANCED=1"
set "SEPPIA_ROUTE_PRIOR=0.75"
set "SEPPIA_PLE_IO=mmap"
set "SEPPIA_PLE_PREFAULT=0"
set "SEPPIA_HOST_RAM_MB=20480"
set "SEPPIA_HOST_PIN_LIMIT_MB=18432"
set "SEPPIA_MOE_CACHE_PERLAYER_STATS=0"
if not defined SEPPIA_PORT set "SEPPIA_PORT=8003"
if not defined SEPPIA_HOST set "SEPPIA_HOST=127.0.0.1"

"%SEPPIA_HOME%\bin\seppia.exe" serve "%SEPPIA_HOME%\models\Qwen4-35B-A3B-UD-IQ4_XS\Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf" ^
  --host %SEPPIA_HOST% --port %SEPPIA_PORT% ^
  --ctx 131072 --vram-budget auto --quant kv=seal2 ^
  --drafter mtp --embed-host on --draft-tokens 3 --vision off ^
  --model-id qwen4-35b-a3b --log-level INFO %*
endlocal
