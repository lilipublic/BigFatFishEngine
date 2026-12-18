#!/usr/bin/env python3
"""fit_estimate.py — 下载/启动前的显存与内存粗估（读 GGUF 头部，不加载权重）。

用法:
  python fit_estimate.py MODEL-00001-of-00002.gguf [--vram-gb 6] [--ram-gb 48]
                         [--ctx 1048576] [--keep-gb 8] [--reserve-gb 0.3]

说明:
  - 只读 GGUF 元数据与张量表（毫秒级），不读权重数据。
  - 显存估算: 稠密权重 + KV 缓存 + 预留 <= VRAM；专家权重放不下的部分需要主机内存。
  - KV 每 token 估算：qwen4exp 用实测 544 B/row（q8_0，2026-12-18 本机日志）；
    其它架构按 attention K/V 张量的行宽粗算（q8_0 近似 1.0625 B/value）。
  - 这是**粗估**（专家缓存命中、窗口、视觉等都会影响），正式结论以实跑为准。
"""
import argparse
import os
import struct
import sys

GGML = {
    0: (1, 4), 1: (1, 2), 2: (32, 18), 3: (32, 20), 6: (32, 22), 7: (32, 24),
    8: (32, 34), 9: (32, 36), 10: (256, 84), 11: (256, 110), 12: (256, 144),
    13: (256, 176), 14: (256, 210), 15: (256, 292), 16: (256, 66), 17: (256, 74),
    18: (256, 98), 19: (256, 50), 20: (32, 18), 21: (256, 110), 22: (256, 82),
    23: (256, 136), 24: (1, 1), 25: (1, 2), 26: (1, 4), 27: (1, 8), 28: (1, 8),
    29: (256, 56), 30: (1, 2),
}


def _read(f, n):
    b = f.read(n)
    if len(b) != n:
        raise EOFError("truncated GGUF")
    return b


def _u32(f):
    return struct.unpack("<I", _read(f, 4))[0]


def _u64(f):
    return struct.unpack("<Q", _read(f, 8))[0]


def _str(f):
    n = _u64(f)
    return _read(f, n).decode("utf-8", "replace")


def _val(f, t):
    if t == 0: return struct.unpack("<B", _read(f, 1))[0]
    if t == 1: return struct.unpack("<b", _read(f, 1))[0]
    if t == 2: return struct.unpack("<H", _read(f, 2))[0]
    if t == 3: return struct.unpack("<h", _read(f, 2))[0]
    if t == 4: return _u32(f)
    if t == 5: return struct.unpack("<i", _read(f, 4))[0]
    if t == 6: return struct.unpack("<f", _read(f, 4))[0]
    if t == 7: return _read(f, 1)[0] != 0
    if t == 8: return _str(f)
    if t == 9:
        et = _u32(f)
        n = _u64(f)
        # arrays we care about are small (layer ids etc.); consume and count
        for _ in range(n):
            _val(f, et)
        return f"<array {n} x type {et}>"
    if t == 10: return _u64(f)
    if t == 11: return struct.unpack("<q", _read(f, 8))[0]
    if t == 12: return struct.unpack("<d", _read(f, 8))[0]
    raise ValueError(f"unknown GGUF value type {t}")


def read_gguf(path):
    meta = {}
    tensors = []
    with open(path, "rb") as f:
        magic = _read(f, 4)
        if magic != b"GGUF":
            raise ValueError("not a GGUF file")
        ver = _u32(f)
        n_tensors = _u64(f)
        n_kv = _u64(f)
        for _ in range(n_kv):
            k = _str(f)
            t = _u32(f)
            meta[k] = _val(f, t)
        for _ in range(n_tensors):
            name = _str(f)
            nd = _u32(f)
            dims = [_u64(f) for _ in range(nd)]
            typ = _u32(f)
            off = _u64(f)
            tensors.append((name, dims, typ, off))
    return ver, meta, tensors


def tensor_bytes(dims, typ):
    if typ not in GGML:
        return None
    blk, sz = GGML[typ]
    numel = 1
    for d in dims:
        numel *= d
    if numel % blk:
        # partial block (unlikely)
        return (numel // blk + 1) * sz
    return (numel // blk) * sz


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("model")
    ap.add_argument("--vram-gb", type=float, default=6.0)
    ap.add_argument("--ram-gb", type=float, default=48.0)
    ap.add_argument("--ctx", type=int, default=1048576)
    ap.add_argument("--keep-gb", type=float, default=8.0, help="RAM kept free (STRATA_RAM_KEEP_GIB)")
    ap.add_argument("--reserve-gb", type=float, default=0.3, help="VRAM reserve for graphs/reserve")
    a = ap.parse_args()

    ver, meta, tensors = read_gguf(a.model)
    arch = str(meta.get("general.architecture", "?"))
    layers = meta.get(f"{arch}.block_count")
    embd = meta.get(f"{arch}.embedding_length")
    experts = meta.get(f"{arch}.expert_count", meta.get("qwen4.exp.n_expert", None))
    used = meta.get(f"{arch}.expert_used_count", None)
    total_experts = experts * (layers or 1) if experts else None
    ctx = meta.get(f"{arch}.context_length", None)

    dense = 0
    exps = 0
    unknown = 0
    kv_row = 0.0
    for name, dims, typ, off in tensors:
        b = tensor_bytes(dims, typ)
        if b is None:
            unknown += 1
            continue
        low = name.lower()
        if "exps" in low or "expert" in low:
            exps += b
        else:
            dense += b
            if arch != "qwen4exp" and ("attn_k" in low or "attn_v" in low):
                kv_row += 2 * (dims[0] if dims else 0) * (34 / 32)

    # KV per row (bytes / token)
    if arch == "qwen4exp":
        kv_bpr = 544.0  # measured: "Qwen4 q8_0 KV cache: 544 bytes a row"
    else:
        kv_bpr = kv_row
    kv_bytes = kv_bpr * a.ctx

    total = os.path.getsize(a.model)
    try:
        if meta.get("split.count"):
            d = os.path.dirname(os.path.abspath(a.model))
            base = os.path.basename(a.model)
            t2 = 0
            for i in range(1, int(meta["split.count"]) + 1):
                q = os.path.join(d, base.replace("00001-of-", f"{i:05d}-of-"))
                t2 += os.path.getsize(q) if os.path.exists(q) else 0
            if t2:
                total = t2
    except Exception:
        pass

    vram = a.vram_gb * 1024 ** 3
    ram = a.ram_gb * 1024 ** 3 - a.keep_gb * 1024 ** 3
    dense_gb = dense / 1024 ** 3
    exps_gb = exps / 1024 ** 3
    kv_gb = kv_bytes / 1024 ** 3
    expert_cache = max(0.0, vram - dense - kv_bytes - a.reserve_gb * 1024 ** 3)
    rest_experts = max(0.0, exps - expert_cache)
    print(f"file: {a.model}")
    print(f"  arch={arch} layers={layers} embd={embd} experts={experts}/layer ({total_experts} total) experts_used={used} ctx_limit={ctx}")
    print(f"  file_total={total / 1024 ** 3:.2f} GiB | tensors: dense={dense_gb:.2f} GiB, experts={exps_gb:.2f} GiB"
          + (f", unknown_type={unknown}" if unknown else ""))
    print(f"  KV estimate: {kv_bpr:.1f} B/row x {a.ctx} = {kv_gb:.2f} GiB (q8_0)")
    ec_slots = ""
    if experts and exps > 0:
        ec_slots = f" (~{int(expert_cache / (exps / total_experts))} / {total_experts} experts)"
    print(f"  VRAM {a.vram_gb:.1f} GiB: dense {dense_gb:.2f} + KV {kv_gb:.2f} + reserve {a.reserve_gb:.2f} -> expert cache ~ {expert_cache / 1024 ** 3:.2f} GiB{ec_slots}")
    print(f"  RAM needed for the rest of experts: {rest_experts / 1024 ** 3:.2f} GiB"
          f" (budget {ram / 1024 ** 3:.1f} GiB after keeping {a.keep_gb:.0f} GiB free)")
    if rest_experts <= ram and expert_cache >= 0:
        print("  verdict: OK — fits with experts streamed from RAM (slower).")
    elif expert_cache < 0:
        print("  verdict: dense+KV alone exceed VRAM — will fail or need a smaller quant/ctx.")
    else:
        print("  verdict: TOO BIG — need more RAM or a smaller quant.")
    print("  note: 粗估；专家缓存命中/窗口大小/视觉会改变结果。")


if __name__ == "__main__":
    main()
