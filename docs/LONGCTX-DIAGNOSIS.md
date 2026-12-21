# 长上下文掉速归因 · 评估报告（2060 6GB · 2026-12-21）

> 问题：为什么 1M / 512K 上下文时 decode 从 80+ 掉到 15–57 tok/s？是硬件带宽不够，还是我们优化不够？
> 数据全部来自本机实测（`docs/benchmarks.md` §27 / §43 / §52 / §56 / §60 + poly-autotune 18:26 后的 512K 实验）。只做归因，不吹结论。

## 0. 结论（先说）

1. **不是短上下文那道「权重带宽墙」**。短上下文的 roofline 已经把这道墙量出来了：权重 2.66 GB/token，DDR4 双通道 46.9 GB/s（Flex 有效 ~39）→ 理论 ~104 tok/s、现实 ~85–90。1M 时同一块卡同一个权重只跑 **14.9–47.3**，离 85–90 差 2–6 倍 → **这段差距不是权重带宽能解释的**。
2. **「优化不够」占大头，有直接证据**：
   - 同机同 1M prompt：seppia 14.86 / PolyStrata 19.0 / KVMem 47.3 → **差 3.18×**（同一个硬件带宽）。
   - KVMem 仅调参（reserve 1300→256 + BlockTokens 64 + QueryMaxTokens 256）→ 532K prompt **53.6 → 57.2（+6.7%）**，硬件没变。
   - seppia **只把 ctx 从 524288 改成 1048576**（同样 37-token 的短 prompt）→ decode **71.9 → 37.8（−47%）**。注意力根本没变长（只算 37 个 token），**没多读一个 KV token** → 这个 −47% 是「按 ctx 容量算的成本 / 实现开销」，与带宽无关。
3. 但**也不能说全是「优化不够」**：有一部分是长上下文特有的每步算法成本，它随 L 增长——Qwen4 的 **QSA 选块（indexer）要扫全长**、KV 溢出后在 host RAM 里读、MTP draft 的 **full-context attention**（Windowed-MTP 论文：1M 时 draft 阶段 +92~138%）。**这部分是「长上下文的账」，不是硬件墙**；它是不是变成带宽墙，取决于实现的效率——目前三家差 3.2 倍，说明离墙还远。
4. 一句话：**「短上下文权重带宽墙」不是主因；掉速 = 随 L 增长的 attention/indexer/draft 工作量 + 引擎实现差距。优化空间很大（同机同 L 差 3.2×，调参就能 +6.7%）。**

## 1. 实测数据

### 1.1 短上下文（参考）

| 引擎 | ctx | 测量 | decode tok/s | ms/token |
|---|---:|---|---:|---:|
| PolyStrata native（128K 产线）| 131072 | m400 client 中位 | **87.7** | 11.4 |
| seppia v0.6.4 | 524288 | 短 prompt（engine decode）| 71.9 | 13.9 |
| seppia v0.6.4 | 1048576 | 短 prompt（engine decode）| **37.8** | 26.5 |
| KVMem v0.20.poly1 | 1048576 | 短 prompt（server timings）| 58.3 | 17.2 |

### 1.2 长上下文

| 引擎 | prompt tokens | prefill tok/s | decode tok/s | ms/token |
|---|---:|---:|---:|---:|
| PolyStrata native | 133,378 | 836 | **49.9** | 20.0 |
| PolyStrata（reserve 512）| 150,057 | 833.7 | 47.6 | 21.0 |
| PolyStrata（+kv-resident 32768）| 333,397 | 701.8 | 29.6 | 33.8 |
| PolyStrata（同上）| 1,044,507 | 86.4 | **19.0** | 52.6 |
| KVMem base | 532,501 | 322.9 | **53.6** | 18.7 |
| KVMem 调参（reserve256+block64+QueryMaxTokens256）| 532,501 | 333.8 | **57.2** | 17.5 |
| KVMem base | 1,029,081 | 352.9 | **47.3** | 21.1 |
| seppia | 1,029,081 | 263.58 | **14.86** | 67.3 |

> PolyStrata 的 333K / 1M 两行用了 `--vram-reserve-mib 512 --kv-resident 32768`（§27）：专家 447 个在 VRAM（vs 1643）→ 那两行的掉速混进了「专家被挤到 host」的效应，**不能当纯 context 曲线**。KVMem / seppia 是「同 ctx 设置、只变 prompt 长度」，更干净。

## 2. 拆账：从短到长，多出来多少 ms/token

### 2.1 KVMem（ctx 1048576，同配置只变 prompt 长度）——最干净的一条
- 短 32 token → **17.15 ms**；512K → 18.66 ms；1M → **21.14 ms**
- 1M 比短多 **+3.99 ms/token** → 平均 **~3.9 µs / 1K tokens**
- 换算：3.99 ms × 39 GB/s ≈ **156 MB/token** 的访存量级——可能来自 QSA 选块 / indexer 的扫全长的数据（粗算，未 profile）
- → KVMem 在 1M 只掉 19%，**这条曲线看起来像「随 L 的每步访存」而不是硬墙**；何况调参还能 +6.7%。

### 2.2 seppia（ctx 1048576）
- 短 prompt 26.5 ms → 1M **67.3 ms** → **+40.8 ms/token**（同样 1M 的 KVMem 只 +4ms，**差 10 倍**）
- 另外有 **ctx 容量惩罚**：ctx 524288（短 71.9）→ ctx 1048576（短 37.8）：**+12.6 ms/token，占短→1M 增量（40.8ms）的 ~31%**，而这部分注意力只算 37 个 token
- → seppia 的 1M 慢有两截：**（a）ctx 容量带来的固定开销（−47%，纯实现）**+ **（b）随 L 增长的 +40.8 ms（比 KVMem 大 10 倍 → 实现差异）**

### 2.3 PolyStrata（数字被配置污染，只作参考）
- 133K 20.0 ms → 150K 21.0 → 333K 33.8 → 1M 52.6
- 其中 333K/1M 还吃了 `kv-resident 32768`（专家 1643→447）的副作用 → 不是纯 context 曲线
- 133K 那一档（20.0ms，+8.6ms）是默认配方，可作「小 L 就已经 +8.6ms」的参考

## 3. 候选原因（按证据强弱）

### A）QSA indexer 每步扫全长（强候选，算法成本）
Qwen4 = 30 层 Gated DeltaNet（固定 size state，不随 L 长）+ **10 层 QSA 稀疏注意力**。QSA 每个 query 要**按 4-token 块给全上下文打分、选 top-512 块（=2048 token）**，这一步是 **O(L)**。1M 时每步要过 1M 的 indexer 数据（哪怕实际只读 2048 token 的 KV）。
vLLM 的公开做法：compressed multi-head indexing、FP8 indexer KV、`index_share_for_mtp_iteration`。
→ 这解释了「随 L 线性增长」的那段（KVMem +3.99ms；seppia +40.8ms）。**相同的算法，不同实现差 10 倍 → 优化空间。**

### B）KV 溢出到 host pinned RAM 的读取（带宽子项）
1M 时 KV：`kv-vram-tokens 8192` → 8192 VRAM + 1040384 host（seppia 日志）。每步要从 host 取 QSA 选中的块。
→ 这是「带宽」，但它是长上下文才有的**额外**流量；且三家引擎的 host 流式实现不同。目前没做硬件计数器测量，无法定量。

### C）MTP draft 的 full-context attention（有论文，待验）
NeurIPS 2026 Windowed-MTP：混合注意力模型的 draft 头还是 full attention，1M 时每个 decode step 的 draft 阶段 **+92%~138%**（γ=6）；给 draft 的注意力加 window+sink → **−28~44%** / decode step。我们的 seppia 用 DFlash2 + suffix，PolyStrata 用 MTP，可能都吃了这税。
→ 验证：同一 1M prompt 开/关 MTP（KVMem 的 MtpDrafts 1→0）对比。

### D）实现层「按 ctx 容量」的固定开销（**优化不够的铁证**）
seppia：ctx 524288 → 1048576，短 prompt 71.9 → 37.8（−47%），**注意力长度没变**（37 token）。
候选：VMM 映射大小（`kv-grow VMM 16384/1048576` vs `/524288`）、按 ctx 预算的 prefetch/staging（`kv-prefetch host-tail staging 27235 blocks/layer` 两边一样，暂不是它）、地址翻译/TLB、按 ctx 分配的 buffer 等。
→ 这条一定是实现/配置，不是硬件带宽。

### E）专家被 KV 挤掉（配置效应，不是 L 效应）
PolyStrata 长上下文配方 `kv-resident 32768` 把专家从 1643 挤到 447 → 更多专家读 host → 也是带宽（但属「容量排挤」，不是「长上下文 attention」）。**算账时要把这条从 context 账里挪走。**

## 4. 回应「我怀疑绝对不是带宽的问题」

- **对的部分**：权重带宽 roofline 是 ~85–90 practical；1M 的 14.9–47.3 远低于它 → 不能把 1M 的慢甩给「短上下文那堵墙」。同机同 1M 三家差 3.18×、KVMem 调参 +6.7%、seppia 只改 ctx 就 −47% → **优化不够是实打实的，而且空间很大**。
- **要保留的**：长上下文的额外每步访存（indexer 扫全长、KV 从 host 读、draft full-context）**如果数据量足够大，它也会变成另一条带宽墙**。目前 KVMem 的 +3.99ms 与粗算的访存量级一致；但没有 profile，不能说「完全不是带宽」。
- **准确说法**：**不是「短上下文的权重带宽墙」；掉速由「随 L 增长的 attention/indexer/draft 工作量」+「引擎实现差距」组成。后者占比很大（3.2× 的同机差异）。**

## 5. 建议的验证（按便宜→贵）

1. **KVMem L-sweep**（最便宜、同配置）：ctx 1048576 不动，prompt 32→4K→16K→64K→128K→256K→512K→1M，测 decode → 拟合 `t(L)=a+bL`。若 bL 主导→ indexer/attention；a 大→ 固定开销。
2. **同 L 三家对比**（KVMem 47.3 / PolyStrata 19.0 / seppia 14.86 已在 1M 测过）：看差距随 L 是否放大。
3. **MTP 开关**：KVMem 1M 时 MtpDrafts 1→0，量 draft 税（对应 Windowed-MTP 论文）。
4. **采样**：nvidia-smi util / 内存带宽 / CPU%（长上下文时是否跑满 host 带宽）。
5. 若确认 indexer 主导：向 PolyStrata 上游 / 自己 patch 要「indexer 低精度、index 共享（MTP 迭代共享同一份 index）、windowed draft」。

## 6. 数据出处

- `docs/benchmarks.md` §27（133K/150K/333K/1M 深上下文）、§43（seppia 71.9/71.3）、§52（seppia 真 1M 14.86）、§56（KVMem 真 1M 47.3）、§60（128K 调优）
- poly-autotune 2026-12-21 18:26 后：KVMem 532,501 prompt 53.6 / 57.2（block64+QueryMaxTokens256+reserve256）
- `docs/ROOFLINE.md`（权重带宽账：104 理论 / 85–90 现实）
- Windowed-MTP（NeurIPS 2026）：draft full-context attention 税
