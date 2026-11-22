from pathlib import Path
import os
import sys


APP_VERSION = "2.0.2"

ROOT_DIR = Path(__file__).resolve().parent.parent
RESOURCE_ROOT = (
    Path(getattr(sys, "_MEIPASS", ROOT_DIR))
    if getattr(sys, "frozen", False)
    else ROOT_DIR
)
PUBLIC_DIR = RESOURCE_ROOT / "public"
VENDOR_DIR = RESOURCE_ROOT / "vendor"


def _environment_path(name: str) -> Path | None:
    value = os.environ.get(name, "").strip()
    return Path(value).expanduser() if value else None


def _default_data_dir() -> Path:
    explicit = _environment_path("STACKFORM_DATA_DIR")
    if explicit:
        return explicit
    if getattr(sys, "frozen", False):
        local_app_data = os.environ.get("LOCALAPPDATA")
        base = Path(local_app_data) if local_app_data else Path.home() / "AppData" / "Local"
        return base / "StructZ" / "data"
    return ROOT_DIR / "data"


DATA_DIR = _default_data_dir()
DEFAULT_DB_PATH = DATA_DIR / "stackform.db"
DB_PATH = _environment_path("STACKFORM_DB") or DEFAULT_DB_PATH
USERS_DIR = _environment_path("STACKFORM_USERS_DIR") or DATA_DIR / "users"

PROJECT_ID = "main"
SCENE_ID = "main-scene"

POWER2D_URL = (
    os.environ.get("FP3D_POWER2D_URL", "http://127.0.0.1:8010/").strip()
    or "http://127.0.0.1:8010/"
)
if not POWER2D_URL.endswith("/"):
    POWER2D_URL += "/"
