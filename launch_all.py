from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path


ROOT = Path(__file__).resolve().parent
POWER_ROOT = ROOT / "FP-POWER-2D"
HOST = "127.0.0.1"


def _int_env(name: str, default: int) -> int:
    raw = os.environ.get(name, str(default)).strip()
    try:
        value = int(raw)
    except ValueError:
        return default
    return value if value > 0 else default


def _health(url: str) -> dict | None:
    try:
        with urllib.request.urlopen(f"{url}/api/health", timeout=1.2) as response:
            if response.status != 200:
                return None
            return json.loads(response.read().decode("utf-8"))
    except (OSError, ValueError, urllib.error.URLError):
        return None


def _wait_ready(label: str, url: str, process: subprocess.Popen | None, timeout: float = 45.0) -> dict:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if process is not None and process.poll() is not None:
            raise RuntimeError(f"{label} 已退出，退出码 {process.returncode}")
        payload = _health(url)
        if payload and payload.get("status") == "ok":
            return payload
        time.sleep(0.25)
    raise RuntimeError(f"{label} 启动超时：{url}")


def _start(label: str, cwd: Path, port: int, env: dict[str, str], log_path: Path) -> subprocess.Popen | None:
    url = f"http://{HOST}:{port}"
    existing = _health(url)
    if existing:
        return None
    log_path.parent.mkdir(parents=True, exist_ok=True)
    handle = open(log_path, "a", encoding="utf-8", buffering=1)
    creationflags = subprocess.CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0
    try:
        process = subprocess.Popen(
            [
                sys.executable,
                "-u",
                "-m",
                "uvicorn",
                "server.main:app",
                "--host",
                HOST,
                "--port",
                str(port),
            ],
            cwd=cwd,
            env=env,
            stdout=handle,
            stderr=subprocess.STDOUT,
            creationflags=creationflags,
        )
    except BaseException:
        handle.close()
        raise
    process._silicon_desk_log = handle  # type: ignore[attr-defined]
    return process


def _stop(label: str, process: subprocess.Popen | None) -> None:
    if process is None:
        return
    try:
        if process.poll() is None:
            process.terminate()
            process.wait(timeout=8)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=5)
    except OSError:
        pass
    finally:
        handle = getattr(process, "_silicon_desk_log", None)
        if handle is not None:
            handle.close()


def main() -> int:
    if not POWER_ROOT.is_dir():
        print(f"找不到 FP-POWER-2D 目录：{POWER_ROOT}", file=sys.stderr)
        return 1

    fp3d_port = _int_env("FP3D_PORT", _int_env("STRUCTZ_PORT", 8000))
    power_port = _int_env("POWER2D_PORT", 8010)
    fp3d_url = f"http://{HOST}:{fp3d_port}"
    power_url = f"http://{HOST}:{power_port}"

    data_dir = Path(os.environ.get("STACKFORM_DATA_DIR", str(ROOT / "data"))).expanduser()
    fp3d_db = Path(os.environ.get("STACKFORM_DB", str(data_dir / "stackform.db"))).expanduser()
    log_dir = ROOT / "data" / "launcher"

    fp3d_env = os.environ.copy()
    fp3d_env.setdefault("PYTHONUTF8", "1")
    fp3d_env["FP3D_POWER2D_URL"] = power_url + "/"

    power_env = os.environ.copy()
    power_env.setdefault("PYTHONUTF8", "1")
    power_env["POWER2D_HOST"] = HOST
    power_env["POWER2D_PORT"] = str(power_port)
    power_env["POWER2D_AUTH_MODE"] = "fp3d"
    power_env["POWER2D_FP3D_DB"] = str(fp3d_db)
    power_env["POWER2D_FP3D_SESSION_COOKIE"] = "structz_session"
    power_env["POWER2D_FP3D_HOME_URL"] = fp3d_url + "/"

    fp3d_process: subprocess.Popen | None = None
    power_process: subprocess.Popen | None = None
    try:
        fp3d_process = _start(
            "FP-3D",
            ROOT,
            fp3d_port,
            fp3d_env,
            log_dir / "fp3d.log",
        )
        fp3d_health = _wait_ready("FP-3D", fp3d_url, fp3d_process)
        if fp3d_health.get("app") != "Silicon Desk":
            raise RuntimeError(f"端口 {fp3d_port} 上的服务不是 FP-3D。")

        power_process = _start(
            "FP-POWER-2D",
            POWER_ROOT,
            power_port,
            power_env,
            log_dir / "power2d.log",
        )
        power_health = _wait_ready("FP-POWER-2D", power_url, power_process)
        if power_health.get("app") != "FP POWER 2D":
            raise RuntimeError(f"端口 {power_port} 上的服务不是 FP-POWER-2D。")
        if power_health.get("authMode") != "fp3d":
            raise RuntimeError(
                f"端口 {power_port} 上已有 FP-POWER-2D，但不是 FP-3D 共享认证模式。"
                "请先停止该进程后重新运行。"
            )

        print("Silicon Desk 已就绪")
        print(f"  主页      {fp3d_url}/")
        print(f"  Floorplan {power_url}/")
        print(f"  数据库    {fp3d_health.get('database', fp3d_db)}")
        print(f"  日志      {log_dir}")

        if os.environ.get("SILICON_DESK_NO_BROWSER", "").strip().lower() not in {"1", "true", "yes", "on"}:
            webbrowser.open(f"{fp3d_url}/")

        owned = [process for process in (fp3d_process, power_process) if process is not None]
        if not owned:
            return 0
        while True:
            for label, process in (("FP-3D", fp3d_process), ("FP-POWER-2D", power_process)):
                if process is not None and process.poll() is not None:
                    raise RuntimeError(f"{label} 意外退出，退出码 {process.returncode}")
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("\n正在停止服务…")
        return 0
    except Exception as exc:
        print(f"启动失败：{exc}", file=sys.stderr)
        return 1
    finally:
        _stop("FP-POWER-2D", power_process)
        _stop("FP-3D", fp3d_process)


if __name__ == "__main__":
    raise SystemExit(main())
