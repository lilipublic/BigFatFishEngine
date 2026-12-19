# configs/rtx4090-24gb — 4090 24GB 的引擎配置（两条路，一条命令切）

> 2026-12-19 新增。用法与原理见 [docs/ENGINES.md](../../docs/ENGINES.md)；数据见 [docs/BENCH-4090.md](../../docs/BENCH-4090.md)。

| 文件 | 是什么 |
|---|---|
| `seppia.json` | 引擎 `seppia`（v0.7.0，Hybrid DFlash2+Suffix，fp8 KV，1M + vision）|
| `strata.json` | 引擎 `strata`（大肥鱼 PolyStrata 原生，DFlash2，q8_0 KV，1M，4090 调优）|
| `strata-native-8083.json` | 上面 strata 的完整 `args` 模板（= 根目录 `native-8083.json` 的拷贝，改参数改这份）|
| `.active` | `use` 之后记的当前引擎名（不提交）|

```powershell
cd D:\BigFatFishEngine
.\.venv\Scripts\python.exe tools\bfe_engine.py list
.\.venv\Scripts\python.exe tools\bfe_engine.py status
.\.venv\Scripts\python.exe tools\bfe_engine.py use seppia    # 或 use strata
```

- 两个都听 **8083**（`http://127.0.0.1:8083/v1`，OpenAI 兼容），同一份 `D:\seppia\models\Qwen4-35B-A3B\UD-IQ4_XS` 权重。
- 路径都是这台机器的绝对路径（`D:\seppia…`、`D:\seppia070…`、`D:\BigFatFishEngine…`）；换机器要改这些路径。
- 4090 上实测（chat decode / 4K prefill）：`seppia` 379.3 / 17,420；`strata` 283.8 / 7,853。
- 需要 1M + vision → seppia v0.7.0。v0.8.0 在 24GB 上 1M 起不来（见 docs/BENCH-4090.md）。
- 其他历史调优 JSON（`native-8083-dflash2.json`、`native-8083-hcfp8.json` 等）留在仓库根目录，未提交，供复现实验用。
