"""PolyStrata 原生引擎模块（大肥鱼引擎本家，端口 8083）—— 1M 上下文.

启动 = .venv 的 python -m serve.server --engine strata --config <模板> --port 8083
模板 = configs/rtx4090-24gb/strata-native-8083.json（DFlash2 + q8_0 KV + 4090 调优参数，
与旧的 start-native-8083.ps1 用的 native-8083.json 同一份参数）。
"""
from __future__ import annotations

import subprocess
from pathlib import Path

from .base import EngineAdapter, clean_env


class StrataAdapter(EngineAdapter):
    name = "strata"
    label = "PolyStrata 原生 — 1M ctx (DFlash2, q8_0 KV, 4090 调优)"

    def start(self, wait: float | None = None) -> bool:
        if self.alive():
            return True
        timeout = float(wait if wait is not None else self.cfg.get("ready_timeout_s", 1800))
        stdout = Path(self.cfg.get("stdout") or self.repo / "logs" / "native-8083.out.log")
        stderr = Path(self.cfg.get("stderr") or self.repo / "logs" / "native-8083.err.log")
        stdout.parent.mkdir(parents=True, exist_ok=True)
        stderr.parent.mkdir(parents=True, exist_ok=True)
        cmd = [
            self.cfg["python"], "-m", "serve.server", "--engine", "strata",
            "--config", self.cfg["template"], "--port", str(self.port),
            "--host", self.cfg.get("bind_host", "127.0.0.1"),
        ]
        kwargs = dict(
            cwd=self.cfg["terminal"], stdout=open(stdout, "ab"), stderr=open(stderr, "ab"),
            stdin=subprocess.DEVNULL, env=clean_env(),
        )
        if hasattr(subprocess, "CREATE_NO_WINDOW"):
            kwargs["creationflags"] = subprocess.CREATE_NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP
        try:
            proc = subprocess.Popen(cmd, **kwargs)
        finally:
            kwargs["stdout"].close()
            kwargs["stderr"].close()
        self.last_proc = proc
        self.last_log = str(self.cfg.get("log") or stderr)
        ok = self.wait_http(timeout, proc=proc)
        if ok:
            self._boost_priority()
        return ok

    @staticmethod
    def _boost_priority() -> None:
        """旧 start-native-8083.ps1 会把 strata-poly 设 High 优先级，这里保持同样行为。"""
        try:
            subprocess.run(
                ["powershell", "-NoProfile", "-Command",
                 "Get-Process -Name strata-poly -ErrorAction SilentlyContinue | "
                 "ForEach-Object { $_.PriorityClass = 'High' }"],
                capture_output=True, timeout=30,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        except Exception:
            pass


ADAPTER = StrataAdapter
