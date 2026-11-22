from __future__ import annotations

import os
from pathlib import Path

APP_NAME = "FP POWER 2D"
APP_VERSION = "2.0.2"

ROOT_DIR = Path(__file__).resolve().parent.parent
PUBLIC_DIR = ROOT_DIR / "public"


def _env_path(name: str, default: Path) -> Path:
    value = os.environ.get(name, "").strip()
    return Path(value).expanduser() if value else default


DATA_DIR = _env_path("POWER2D_DATA_DIR", ROOT_DIR / "data")
DB_PATH = _env_path("POWER2D_DB", DATA_DIR / "power2d.db")

HOST = os.environ.get("POWER2D_HOST", "127.0.0.1")
PORT = int(os.environ.get("POWER2D_PORT", "8010"))

AUTH_MODE = os.environ.get("POWER2D_AUTH_MODE", "local").strip().lower()
if AUTH_MODE in {"structz", "shared"}:
    AUTH_MODE = "fp3d"
PROXY_USER_HEADER = os.environ.get("POWER2D_PROXY_USER_HEADER", "X-FP3D-User").strip()
PROXY_ROLE_HEADER = os.environ.get("POWER2D_PROXY_ROLE_HEADER", "X-FP3D-Role").strip()
PROXY_SECRET_HEADER = os.environ.get("POWER2D_PROXY_SECRET_HEADER", "X-FP3D-Proxy-Secret").strip()
PROXY_SECRET = os.environ.get("POWER2D_PROXY_SECRET", "").strip()

FP3D_DB_PATH = _env_path("POWER2D_FP3D_DB", ROOT_DIR.parent / "data" / "stackform.db")
FP3D_SESSION_COOKIE = (
    os.environ.get("POWER2D_FP3D_SESSION_COOKIE", "structz_session").strip()
    or "structz_session"
)
FP3D_HOME_URL = (
    os.environ.get("POWER2D_FP3D_HOME_URL", "http://127.0.0.1:8000/").strip()
    or "http://127.0.0.1:8000/"
)

BOOTSTRAP_ADMIN = os.environ.get("POWER2D_ADMIN_USERNAME", "A00000000").strip() or "A00000000"
BOOTSTRAP_PASSWORD = os.environ.get("POWER2D_ADMIN_PASSWORD", "").strip()
