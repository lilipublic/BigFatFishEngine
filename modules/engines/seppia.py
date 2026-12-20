"""seppia 引擎模块（v0.7.0，端口 8083）—— 1M 上下文 + vision 的后端.

为什么钉 v0.7.0：v0.8.0 的 planner 在 24 GB 卡上 fail-close，只剩 262K / 无 vision
（seppia GitHub issue #370 #385）；v0.7.0 的 kv-grow + WDDM shared memory 能 1M，
而且还快 ~15%（见 docs/BENCH-4090.md）。二进制与配置都在 configs/rtx4090-24gb/seppia.json。
"""
from __future__ import annotations

import os
import subprocess
import time
from pathlib import Path

from .base import EngineAdapter, clean_env


class SeppiaAdapter(EngineAdapter):
    name = "seppia"
    label = "seppia v0.7.0 — 1M ctx + vision (Hybrid DFlash2+Suffix, fp8 KV)"

    def build_args(self) -> list[str]:
        """exe + args（把 {port} 占位符换成配置里的端口）。"""
        port = str(self.port)
        return [self.cfg["exe"]] + [str(a).replace("{port}", port) for a in self.cfg.get("args", [])]

    def start(self, wait: float | None = None) -> bool:
        if self.alive():
            return True
        timeout = float(wait if wait is not None else self.cfg.get("ready_timeout_s", 300))
        log = Path(self.cfg.get("log") or self.repo / "logs" / f"seppia-{self.port}.log")
        log.parent.mkdir(parents=True, exist_ok=True)
        fh = open(log, "ab")
        fh.write(f"\n==== {time.strftime('%Y-%m-%d %H:%M:%S')} bfe_engine: start seppia ====\n".encode())
        fh.flush()
        env = clean_env()
        env.update({str(k): str(v) for k, v in (self.cfg.get("env") or {}).items()})
        prepend = self.cfg.get("prepend_path") or []
        if prepend:
            env["PATH"] = os.pathsep.join(str(x) for x in prepend) + os.pathsep + env.get("PATH", "")
        kwargs = dict(
            cwd=self.cfg.get("cwd") or None,
            stdout=fh,
            stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL,
            env=env,
        )
        if hasattr(subprocess, "CREATE_NO_WINDOW"):
            kwargs["creationflags"] = subprocess.CREATE_NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP
        try:
            proc = subprocess.Popen(self.build_args(), **kwargs)
        finally:
            fh.close()
        self.last_proc = proc
        self.last_log = str(log)
        return self.wait_http(timeout, proc=proc)


ADAPTER = SeppiaAdapter
