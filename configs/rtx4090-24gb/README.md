# configs/rtx4090-24gb — 4090 24GB 的引擎配置（五条路，一条命令切）

> 2026-12-19 新增。用法与原理见 [docs/ENGINES.md](../../docs/ENGINES.md)；数据见 [docs/BENCH-4090.md](../../docs/BENCH-4090.md)。

| 文件 | 是什么 |
|---|---|
| `seppia070.json` | 引擎 `seppia070`（**现用**，2026-12-22 公平对决后）：v0.7.0 + DFlash2-only，fp8 KV，dense fp8，vision，1M |
| `seppia082.json` | 引擎 `seppia082`：v0.8.2 @1M 修好（int8 KV，embed-host off，T15，1M）|
| `seppia.json` | 引擎 `seppia`（v0.7.0，Hybrid DFlash2+Suffix，fp8 KV，1M + vision）|
| `seppia-run40.json` | 引擎 `seppia_run40`（**现用**，用户 12-20 选定）：run40 20GB 档，非均匀 MoE + Q4 自适应树，ctx 524,288，无 vision |
| `strata.json` | 引擎 `strata`（大肥鱼 PolyStrata 原生，DFlash2，q8_0 KV，1M，4090 调优）|
| `strata-native-8083.json` | 上面 strata 的完整 `args` 模板（= 根目录 `native-8083.json` 的拷贝，改参数改这份）|
| `.active` | `use` 之后记的当前引擎名（不提交）|

```powershell
cd D:\BigFatFishEngine
.\.venv\Scripts\python.exe tools\bfe_engine.py list
.\.venv\Scripts\python.exe tools\bfe_engine.py status
.\.venv\Scripts\python.exe tools\bfe_engine.py use seppia070   # 现用；或 use seppia082 / use seppia_run40 / use seppia / use strata
```

- 五个都听 **8083**（`http://127.0.0.1:8083/v1`，OpenAI 兼容），同一份 `D:\seppia\models\Qwen4-35B-A3B\UD-IQ4_XS` 权重。
- 路径都是这台机器的绝对路径（`D:\seppia…`、`D:\seppia070…`、`D:\BigFatFishEngine…`）；换机器要改这些路径。
- 4090 上实测（chat decode / 4K prefill）：`seppia_run40` 386.0 / 11,216（b63 复测；b62 381.9 / 11,145）；`seppia` 386.5 / 15,873；`strata` 283.8 / 7,853。
- `seppia_run40` vs `seppia`：chat 持平、agent +10.4%、prefill −30%、无 vision（ctx 524,288）。
- 需要 1M + vision → seppia v0.7.0。v0.8.0 在 24GB 上 1M 起不来（见 docs/BENCH-4090.md）。
- 其他历史调优 JSON（`native-8083-dflash2.json`、`native-8083-hcfp8.json` 等）留在仓库根目录，未提交，供复现实验用。

> **4090 唯一最优解**：`seppia070.json` 带 `"best": true` → 面板 engineList 只返回它（v1.6.94 起）；其余引擎配置仅存档，面板不显示。
