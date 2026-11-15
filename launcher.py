from __future__ import annotations

import logging
import multiprocessing
import os
import socket
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path


HOST = "127.0.0.1"
DEFAULT_PORT = 8000
APP_TITLE = "STRUCT.Z V2.0.1"


def _flag(name: str) -> bool:
    return os.environ.get(name, "").strip().lower() in {"1", "true", "yes", "on"}


def _port_is_available(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.bind((HOST, port))
        except OSError:
            return False
    return True


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind((HOST, 0))
        return int(sock.getsockname()[1])


def _choose_port() -> int:
    raw = os.environ.get("STRUCTZ_PORT", str(DEFAULT_PORT)).strip()
    try:
        requested = int(raw)
    except ValueError:
        requested = DEFAULT_PORT
    if requested <= 0:
        return _free_port()
    for port in range(requested, min(requested + 20, 65536)):
        if _port_is_available(port):
            return port
    return _free_port()


def _configure_logging(log_path: Path) -> None:
    log_path.parent.mkdir(parents=True, exist_ok=True)
    handlers: list[logging.Handler] = [logging.FileHandler(log_path, encoding="utf-8")]
    if sys.stderr is not None:
        handlers.append(logging.StreamHandler(sys.stderr))
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
        handlers=handlers,
        force=True,
    )


def _wait_until_ready(url: str, thread: threading.Thread, errors: list[BaseException], timeout: float = 45) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if errors:
            raise RuntimeError(str(errors[0]))
        if not thread.is_alive():
            raise RuntimeError("本地服务已停止")
        try:
            with urllib.request.urlopen(f"{url}/api/health", timeout=0.8) as response:
                if response.status == 200:
                    return
        except OSError:
            time.sleep(0.15)
    raise RuntimeError("本地服务启动超时")


def _report_startup_error(message: str, log_path: Path, headless: bool) -> None:
    logging.getLogger("structz.launcher").error("启动失败: %s", message)
    if headless:
        return
    try:
        import tkinter as tk
        from tkinter import messagebox

        root = tk.Tk()
        root.withdraw()
        messagebox.showerror(APP_TITLE, f"{message}\n\n日志：{log_path}")
        root.destroy()
    except Exception:
        pass


def _show_main_window(url: str, database_path: Path, log_path: Path, server, thread: threading.Thread) -> None:
    import tkinter as tk
    from tkinter import messagebox

    root = tk.Tk()
    root.title(APP_TITLE)
    root.resizable(False, False)
    root.configure(bg="#eee9de")
    root.geometry("560x320")

    closing = False

    def open_browser() -> None:
        if not webbrowser.open(url):
            messagebox.showwarning(APP_TITLE, f"无法自动打开浏览器，请访问：\n{url}")

    def shutdown() -> None:
        nonlocal closing
        if closing:
            return
        closing = True
        server.should_exit = True
        root.update_idletasks()
        root.destroy()

    root.protocol("WM_DELETE_WINDOW", shutdown)
    tk.Label(
        root,
        text=APP_TITLE,
        bg="#eee9de",
        fg="#e15632",
        font=("Microsoft YaHei", 20, "bold"),
    ).pack(pady=(26, 4))
    tk.Label(
        root,
        text="正在运行 · 本地桌面服务",
        bg="#eee9de",
        fg="#716b60",
        font=("Microsoft YaHei", 10),
    ).pack()
    tk.Label(
        root,
        text=url,
        bg="#eee9de",
        fg="#20231e",
        font=("Consolas", 12),
    ).pack(pady=(18, 8))
    tk.Label(
        root,
        text=f"数据目录：{database_path.parent}\n日志：{log_path}",
        bg="#eee9de",
        fg="#716b60",
        justify="left",
        wraplength=500,
        font=("Microsoft YaHei", 9),
    ).pack(pady=(0, 16))
    button_row = tk.Frame(root, bg="#eee9de")
    button_row.pack()
    tk.Button(
        button_row,
        text="打开浏览器",
        command=open_browser,
        font=("Microsoft YaHei", 10),
        bg="#e15632",
        fg="white",
        activebackground="#c84829",
        activeforeground="white",
        relief="flat",
        padx=22,
        pady=8,
    ).pack(side="left", padx=8)
    tk.Button(
        button_row,
        text="退出",
        command=shutdown,
        font=("Microsoft YaHei", 10),
        bg="#d7cfc0",
        fg="#20231e",
        activebackground="#c6bcaa",
        relief="flat",
        padx=24,
        pady=8,
    ).pack(side="left", padx=8)
    tk.Label(
        root,
        text="关闭此窗口会停止 STRUCT.Z 服务。",
        bg="#eee9de",
        fg="#716b60",
        font=("Microsoft YaHei", 9),
    ).pack(pady=(18, 0))

    try:
        root.mainloop()
    finally:
        server.should_exit = True
        thread.join(timeout=8)
        logging.getLogger("structz.launcher").info("服务已停止")


def main() -> int:
    multiprocessing.freeze_support()
    os.environ.setdefault("PYTHONUTF8", "1")

    from server import config

    log_path = config.DATA_DIR / "launcher.log"
    try:
        _configure_logging(log_path)
    except OSError:
        log_path = Path.cwd() / "launcher.log"
        _configure_logging(log_path)

    headless = _flag("STRUCTZ_HEADLESS")
    open_browser = not _flag("STRUCTZ_NO_BROWSER")
    port = _choose_port()
    url = f"http://{HOST}:{port}"

    try:
        import uvicorn
        from server.main import app

        server = uvicorn.Server(
            uvicorn.Config(
                app,
                host=HOST,
                port=port,
                log_config=None,
                access_log=False,
            )
        )
        errors: list[BaseException] = []

        def run_server() -> None:
            try:
                server.run()
            except BaseException as exc:
                errors.append(exc)
                logging.getLogger("structz.launcher").exception("服务异常退出")

        thread = threading.Thread(target=run_server, name="structz-server", daemon=True)
        thread.start()
        _wait_until_ready(url, thread, errors)
        logging.getLogger("structz.launcher").info("服务就绪: %s (数据库 %s)", url, config.DB_PATH)

        if open_browser:
            threading.Timer(0.35, lambda: webbrowser.open(url)).start()

        if headless:
            try:
                while thread.is_alive():
                    time.sleep(0.5)
            except KeyboardInterrupt:
                pass
            server.should_exit = True
            thread.join(timeout=8)
            return 0

        try:
            _show_main_window(url, config.DB_PATH, log_path, server, thread)
        except Exception:
            logging.getLogger("structz.launcher").exception("图形启动器不可用，改用后台模式")
            try:
                while thread.is_alive():
                    time.sleep(0.5)
            except KeyboardInterrupt:
                pass
            server.should_exit = True
            thread.join(timeout=8)
        return 0
    except Exception as exc:
        _report_startup_error(str(exc), log_path, headless)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
