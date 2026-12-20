"""RTX 4060 Laptop 8GB + 32GB DDR5 调优模块（ThinkBook 16 G6+ IMH · 21LE）。

「大肥鱼引擎」的 4060 专项优化档：不是改 PolyStrata 源码的插件，而是一份
可被 `tools/bfe_tune.py` 应用 / 校验的**参数档 + 已测 knob 的取舍名单**。

2026-12-20 在 ThinkBook 16 G6+ IMH（LENOVO 21LE，Core Ultra 5 125H，
31.6GB DDR5-5600 双通道，RTX 4060 Laptop 8GB sm_89，Win11 26H2）实机测得：

    m400（3×400 token 中位）  84.98 / 85.49 / 86.31   （刚启动 79.57）
    启动 59.9 s · 3276/10496 专家在 VRAM（5.2 GiB）· hit_rate 0.985
    --vram-physical: NVML 7855 MiB vs DXGI 7088 MiB

理论上限 96.6 tok/s = 2.65GB/token ÷ 256GB/s（见 docs/ROOFLINE.md §6），实测 ~88–89%。
"""
from __future__ import annotations

from copy import deepcopy

PROFILE_ID = "rtx4060-laptop-8gb-32gb"
PROFILE_NAME = "RTX 4060 Laptop 8GB + 32GB DDR5 (ThinkBook 16 G6+ IMH)"

# 相对「本仓库通用配方」要改成 / 加上的参数（值取字符串，和 config JSON 的 args 对齐）。
# v1.6.28 审核回退：默认档回到 128K 产线（v1.6.26 曾把默认切 1M → 专家 3276→2093，decode 16–17 tok/s）。
# 1M 深上下文用 configs/thinkbook-16-g6-plus-4060-8gb/native-8083-1m.json。
ARGS_SET = {
    "--max-context": "131072",
    "--prompt-batch": "2048",
    "--threads": "12",
    "--window": "8",
    "--lookup": "3",
    "--expert-swaps": "256",
    "--vram-reserve-mib": "256",
    "--tail-skip": "4",
    "--defer-rank": "-1",
    "--cache-bias": "0.5",
    "--prefill-cache-bias": "0.5",
    "--snap-dtype": "fp16",
    "--draft-cache-boost": "2.0",
    "--dense-requant": "q4_k",
    "--kv": "q8_0",
}
ARGS_ADD = ["--vram-pool", "--vram-physical", "--prompt-int8", "--draft-head-q4", "--draft-screen"]

# 这次在 4060 上实测过、**没提速 / 不采用**的 knob（谁再想抄 appergb 的配置，先看这张表）。
KNOBS_TRIED = [
    {"knob": "--threads 8 / 10 / 14 / 16 / 18（基线 12）", "m400": "81.30 / 76.47 / 77.82 / 71.0 / 68.13", "verdict": "不如 12；8 vs 12 交叉 A/B 打平（78.97 vs 78.90）→ 保留 12"},
    {"knob": "--draft-cache-boost 2.5 / 3.0（基线 2.0）", "m400": "79.99 / 76.67", "verdict": "更慢"},
    {"knob": "--expert-swaps 512", "m400": "LOAD_FAIL", "verdict": "引擎限制 0–256"},
    {"knob": "--dense-requant q4_0（基线 q4_k）", "m400": "70.56", "verdict": "更慢"},
    {"knob": "--max-context 262144（基线 131072）", "m400": "79.88", "verdict": "无益"},
    {"knob": "appergb qwen4-sm89.exe（同模型同参数）", "m400": "75.5", "verdict": "更慢（它自己的 40 系 patch，wide-MMA 已生效）"},
    {"knob": "appergb: --window 6", "m400": "72.61", "verdict": "更慢"},
    {"knob": "appergb: --expert-swaps 0", "m400": "71.22", "verdict": "更慢"},
    {"knob": "appergb: --stage-ahead 512 --stage-ring 1 --stage-next 0", "m400": "79.64", "verdict": "不如基线"},
    {"knob": "appergb: --dense-requant q6_k --snap-dtype bf16", "m400": "LOAD_FAIL", "verdict": "我们 exe 不支持 q6_k dense-requant"},
    {"knob": "appergb: --kv-block-cache 4096 --kv-block-stage-above 0", "m400": "79.28", "verdict": "更慢"},
    {"knob": "appergb: --tail-skip 0 --defer-rank off", "m400": "72.27", "verdict": "更慢"},
    {"knob": "AC 下重扫 --threads 8 / 10 / 14 / 16 / 18（重启后冷态）", "m400": "83.14 / 76.95 / 82.33 / 74.37 / 65.69", "verdict": "仍不如 12"},
    {"knob": "affinity 0xFFFF（去 2 个 LPE 核）/ 0x3FFFF（全核）切换", "m400": "94–100 噪声内无差别", "verdict": "保留默认全核"},
    {"knob": "poly.16（同模型同配置）", "m400": "warm 92.29/95.87/94.24/90.17；冷 81.02/90.61", "verdict": "≈ poly.15 的 94–99，无增益 → 回退"},
    {"knob": "STRATA_POLY_WARM_SWAP_HALF=512 + STRATA_PLE_THREADS=8（poly15）", "m400": "warm ~91.5（94.66/88.61/91.86/87.71/99.35/92.7/88.43/91.53）", "verdict": "不如默认 → 回退"},
]

MEASURED = {
    "m400_median_after_warmup": [84.98, 85.49, 86.31],
    "m400_median_cold": 79.57,
    "load_s": 59.9,
    "experts_in_vram": 3276,
    "vr_experts_total": 10496,
    "expert_cache_gib": 5.2,
    "hit_rate": 0.985,
    "vram_pool_mib": 5376,
    "nvml_free_mib": 7855,
    "dxgi_free_mib": 7088,
    "roofline_tok_s": 96.6,
    "roofline_mtp_amortized_tok_s": 160.0,
    "m400_median_warm": [95.0, 93.32, 94.8, 94.35, 98.93],
    "single_peak_tok_s": 107.64,
    "m400_median_cold_after_restart": 83.74,
    "gpu_power_w_warm": [74, 77],
    "temp_c_warm": [74, 78],
    "ctx1m_prompt_tokens": 1013805,
    "ctx1m_prefill_s": 1361.1,
    "ctx1m_prefill_tok_s": 744.8,
    "ctx1m_experts_in_vram": 2093,
    "ctx1m_vram_pool_mib": 3430,
    "ctx1m_decode_tok_s": 16.1,
    "ctx_1m": {"max_context": 1048576, "load_s": 43.6, "needle_hit": True, "prompt_tokens_tested": 1013805},
}


# Windows 调度层（2026-12-20 下午实测：「连续运行」才是主因，其余当保底）：
SYSTEM_TWEAKS = [
    "AC 供电（BatteryStatus=2）",
    "powercfg -duplicatescheme 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c -> powercfg /setactive <高性能 GUID d17e0c19-31b2-49b4-95f0-f0cc9aa2bb5e>",
    "strata-poly.exe 与 serve.server 的 python: PriorityClass=High",
    "重启后先连续跑 ~10 分钟（m400 若干次）再记数：冷态 83.7 -> warm 94–99（单次最高 107.64）",
    "affinity 0xFFFF（去 LPE 核）vs 262143（全 18 核）：无显著差别，保留默认全核",
]

def profile() -> dict:
    return {
        "id": PROFILE_ID,
        "name": PROFILE_NAME,
        "match": {"gpu_substr": "RTX 4060 Laptop", "vram_mib": [8000, 8600], "ram_gib": [30, 34]},
        "args_set": dict(ARGS_SET),
        "args_add": list(ARGS_ADD),
        "measured": dict(MEASURED),
        "system_tweaks": list(SYSTEM_TWEAKS),
    }


def matches(gpu_name: str, vram_mib: float | None = None, ram_gib: float | None = None) -> bool:
    """按显卡名 + 显存容量 + 内存容量粗匹配（只给 GPU 名也够用）。"""
    if not gpu_name or "RTX 4060 Laptop" not in gpu_name:
        return False
    if vram_mib is not None and not (7600 <= float(vram_mib) <= 9000):
        return False
    if ram_gib is not None and not (28 <= float(ram_gib) <= 40):
        return False
    return True


def apply_to_config(cfg: dict) -> dict:
    """把 4060 档应用到一份 serve.server config（dict，原地也改，返回改后的）。

    - args_set: 有就改值，没有就 append
    - args_add: 没有就 append
    - 去掉 --expert-profile（2060 机训的 profile 不适用）
    """
    out = deepcopy(cfg)
    args = list(out.get("args") or [])
    for k, v in ARGS_SET.items():
        if k in args:
            args[args.index(k) + 1] = str(v)
        else:
            args += [k, str(v)]
    for k in ARGS_ADD:
        if k not in args:
            args.append(k)
    if "--expert-profile" in args:
        i = args.index("--expert-profile")
        del args[i:i + 2]
    out["args"] = args
    return out
