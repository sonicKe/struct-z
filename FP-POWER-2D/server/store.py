from __future__ import annotations

import json
import sqlite3
from copy import deepcopy
from contextlib import closing
from datetime import UTC, datetime
from typing import Any

from .config import DB_PATH
from .schemas import (
    ChipContent,
    ConfigKind,
    ConfigOptionContent,
    ModuleContent,
    PropertyKeyContent,
    new_id,
)


SCHEMA = """
CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES user_accounts(id) ON DELETE CASCADE,
    name TEXT NOT NULL COLLATE NOCASE,
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(owner_id, name)
);

CREATE TABLE IF NOT EXISTS modules (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES user_accounts(id) ON DELETE CASCADE,
    project_id TEXT,
    name TEXT NOT NULL,
    is_shared INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    payload TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chips (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES user_accounts(id) ON DELETE CASCADE,
    project_id TEXT,
    name TEXT NOT NULL,
    is_shared INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    payload TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS property_keys (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES user_accounts(id) ON DELETE CASCADE,
    key TEXT NOT NULL COLLATE NOCASE,
    label TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL DEFAULT 'text',
    description TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(owner_id, key)
);

CREATE TABLE IF NOT EXISTS config_options (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES user_accounts(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('domain', 'pvt', 'scenario')),
    name TEXT NOT NULL COLLATE NOCASE,
    description TEXT NOT NULL DEFAULT '',
    voltage REAL NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(owner_id, kind, name)
);

CREATE TABLE IF NOT EXISTS config_seeded (
    owner_id TEXT PRIMARY KEY REFERENCES user_accounts(id) ON DELETE CASCADE,
    seeded_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS global_property_keys (
    id TEXT PRIMARY KEY,
    key TEXT NOT NULL COLLATE NOCASE UNIQUE,
    label TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL DEFAULT 'text',
    description TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS global_config_options (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('domain', 'pvt', 'scenario')),
    name TEXT NOT NULL COLLATE NOCASE,
    description TEXT NOT NULL DEFAULT '',
    voltage REAL NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(kind, name)
);

CREATE INDEX IF NOT EXISTS idx_modules_owner ON modules(owner_id);
CREATE INDEX IF NOT EXISTS idx_modules_shared ON modules(is_shared);
CREATE INDEX IF NOT EXISTS idx_chips_owner ON chips(owner_id);
CREATE INDEX IF NOT EXISTS idx_chips_shared ON chips(is_shared);
CREATE INDEX IF NOT EXISTS idx_property_keys_owner ON property_keys(owner_id);
CREATE INDEX IF NOT EXISTS idx_config_options_owner ON config_options(owner_id, kind);
"""


def connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=20)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


def init_store() -> None:
    with closing(connect()) as conn, conn:
        conn.executescript(SCHEMA)
        columns = {row["name"] for row in conn.execute("PRAGMA table_info(config_options)").fetchall()}
        if "voltage" not in columns:
            conn.execute("ALTER TABLE config_options ADD COLUMN voltage REAL NOT NULL DEFAULT 0")
        conn.execute("UPDATE config_options SET voltage = 0.8 WHERE kind = 'domain' AND voltage <= 0")

        for table in ("modules", "chips"):
            table_columns = {
                row["name"] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()
            }
            if "project_id" not in table_columns:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN project_id TEXT")

        conn.execute("CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_modules_project ON modules(project_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_chips_project ON chips(project_id)")
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_global_config_kind ON global_config_options(kind)"
        )

        _migrate_global_config(conn)
        users = conn.execute("SELECT id FROM user_accounts ORDER BY created_at, username").fetchall()
        for user in users:
            project_id = _ensure_default_project(conn, user["id"])
            conn.execute(
                "UPDATE modules SET project_id = ? WHERE owner_id = ? AND (project_id IS NULL OR project_id = '')",
                (project_id, user["id"]),
            )
            conn.execute(
                "UPDATE chips SET project_id = ? WHERE owner_id = ? AND (project_id IS NULL OR project_id = '')",
                (project_id, user["id"]),
            )


def _ensure_default_project(conn: sqlite3.Connection, user_id: str) -> str:
    row = conn.execute(
        "SELECT id FROM projects WHERE owner_id = ? ORDER BY created_at, name COLLATE NOCASE LIMIT 1",
        (user_id,),
    ).fetchone()
    if row is not None:
        return row["id"]
    now = utc_now()
    project_id = new_id("prj")
    conn.execute(
        """
        INSERT INTO projects(id, owner_id, name, description, created_at, updated_at)
        VALUES (?, ?, '默认项目1', '', ?, ?)
        """,
        (project_id, user_id, now, now),
    )
    return project_id


def _migrate_global_config(conn: sqlite3.Connection) -> None:
    option_count = conn.execute("SELECT COUNT(*) FROM global_config_options").fetchone()[0]
    keys_count = conn.execute("SELECT COUNT(*) FROM global_property_keys").fetchone()[0]
    if option_count and keys_count:
        return

    admin = conn.execute(
        """
        SELECT id FROM user_accounts
        WHERE role = 'admin'
        ORDER BY CASE WHEN username = 'A00000000' THEN 0 ELSE 1 END, created_at
        LIMIT 1
        """
    ).fetchone()
    if admin is None:
        admin = conn.execute("SELECT id FROM user_accounts ORDER BY created_at LIMIT 1").fetchone()
    if admin is not None and not option_count:
        rows = conn.execute(
            "SELECT * FROM config_options WHERE owner_id = ? ORDER BY kind, sort_order, name",
            (admin["id"],),
        ).fetchall()
        for row in rows:
            conn.execute(
                """
                INSERT OR IGNORE INTO global_config_options
                    (id, kind, name, description, voltage, sort_order, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    row["id"],
                    row["kind"],
                    row["name"],
                    row["description"],
                    row["voltage"],
                    row["sort_order"],
                    row["created_at"],
                    row["updated_at"],
                ),
            )
    if admin is not None and not keys_count:
        rows = conn.execute(
            "SELECT * FROM property_keys WHERE owner_id = ? ORDER BY sort_order, key",
            (admin["id"],),
        ).fetchall()
        for row in rows:
            conn.execute(
                """
                INSERT OR IGNORE INTO global_property_keys
                    (id, key, label, type, description, sort_order, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    row["id"],
                    row["key"],
                    row["label"],
                    row["type"],
                    row["description"],
                    row["sort_order"],
                    row["created_at"],
                    row["updated_at"],
                ),
            )

    now = utc_now()
    for kind, options in DEFAULT_CONFIG_OPTIONS.items():
        for index, (name, description, voltage) in enumerate(options):
            conn.execute(
                """
                INSERT OR IGNORE INTO global_config_options
                    (id, kind, name, description, voltage, sort_order, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (new_id(kind), kind, name, description, voltage, (index + 1) * 10, now, now),
            )


def utc_now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _json(payload: dict[str, Any]) -> str:
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":"))


def _load_json(raw: str) -> dict[str, Any]:
    try:
        value = json.loads(raw)
    except (TypeError, ValueError):
        return {}
    return value if isinstance(value, dict) else {}


def _module_from_row(row: sqlite3.Row, user_id: str) -> dict[str, Any]:
    payload = _load_json(row["payload"])
    payload.update(
        {
            "id": row["id"],
            "name": row["name"],
            "projectId": row["project_id"] if "project_id" in row.keys() else "",
            "owner": row["owner_username"] if "owner_username" in row.keys() else "",
            "shared": bool(row["is_shared"]),
            "editable": row["owner_id"] == user_id,
            "createdAt": row["created_at"],
            "updatedAt": row["updated_at"],
        }
    )
    return payload


def _apply_configured_domain_voltages(
    conn: sqlite3.Connection,
    user_id: str,
    content: ModuleContent,
) -> None:
    if content.kind != "leaf" or not content.domains:
        return
    rows = conn.execute(
        "SELECT name, voltage FROM global_config_options WHERE kind = 'domain'",
    ).fetchall()
    configured = {row["name"].casefold(): float(row["voltage"] or 0) for row in rows}
    for domain in content.domains:
        voltage = configured.get(domain.name.casefold(), 0)
        if voltage > 0:
            domain.voltage = voltage
    domains_by_id = {domain.id: domain for domain in content.domains}
    for condition in content.conditions:
        domain = domains_by_id[condition.domainId]
        condition.voltage = domain.voltage
        if condition.basis == "power":
            condition.current = round(condition.power / domain.voltage, 6)
        else:
            condition.power = round(domain.voltage * condition.current, 6)


def _chip_from_row(row: sqlite3.Row, user_id: str) -> dict[str, Any]:
    payload = _load_json(row["payload"])
    payload.update(
        {
            "id": row["id"],
            "name": row["name"],
            "projectId": row["project_id"] if "project_id" in row.keys() else "",
            "owner": row["owner_username"] if "owner_username" in row.keys() else "",
            "shared": bool(row["is_shared"]),
            "editable": row["owner_id"] == user_id,
            "createdAt": row["created_at"],
            "updatedAt": row["updated_at"],
        }
    )
    return payload


MODULE_SELECT = """
SELECT m.*, ua.username AS owner_username
FROM modules m
JOIN user_accounts ua ON ua.id = m.owner_id
"""

CHIP_SELECT = """
SELECT c.*, ua.username AS owner_username
FROM chips c
JOIN user_accounts ua ON ua.id = c.owner_id
"""


PROJECT_SELECT = """
SELECT p.*, ua.username AS owner_username,
       (SELECT COUNT(*) FROM modules m WHERE m.project_id = p.id) AS module_count,
       (SELECT COUNT(*) FROM chips c WHERE c.project_id = p.id) AS chip_count
FROM projects p
JOIN user_accounts ua ON ua.id = p.owner_id
"""


def _project_from_row(row: sqlite3.Row, user_id: str) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "description": row["description"],
        "owner": row["owner_username"] if "owner_username" in row.keys() else "",
        "editable": row["owner_id"] == user_id,
        "moduleCount": int(row["module_count"] or 0) if "module_count" in row.keys() else 0,
        "chipCount": int(row["chip_count"] or 0) if "chip_count" in row.keys() else 0,
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def list_projects(user_id: str) -> list[dict[str, Any]]:
    with closing(connect()) as conn, conn:
        _ensure_default_project(conn, user_id)
        rows = conn.execute(
            f"{PROJECT_SELECT} WHERE p.owner_id = ? ORDER BY p.updated_at DESC, p.name COLLATE NOCASE",
            (user_id,),
        ).fetchall()
    return [_project_from_row(row, user_id) for row in rows]


def get_project(project_id: str, user_id: str) -> dict[str, Any] | None:
    with closing(connect()) as conn:
        row = conn.execute(
            f"{PROJECT_SELECT} WHERE p.id = ? AND p.owner_id = ?",
            (project_id, user_id),
        ).fetchone()
    return _project_from_row(row, user_id) if row is not None else None


def _unique_project_name(
    conn: sqlite3.Connection,
    user_id: str,
    base: str,
    exclude_id: str = "",
) -> str:
    clean = str(base or "").strip()[:160] or "Untitled project"
    candidate = clean
    index = 2
    while True:
        row = conn.execute(
            "SELECT id FROM projects WHERE owner_id = ? AND name = ? COLLATE NOCASE",
            (user_id, candidate),
        ).fetchone()
        if row is None or row["id"] == exclude_id:
            return candidate
        candidate = f"{clean} ({index})"
        index += 1


def create_project(user_id: str, name: str, description: str = "") -> dict[str, Any]:
    clean_name = str(name or "").strip()
    if not clean_name:
        raise ValueError("项目名称不能为空")
    now = utc_now()
    project_id = new_id("prj")
    with closing(connect()) as conn, conn:
        try:
            conn.execute(
                """
                INSERT INTO projects(id, owner_id, name, description, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (project_id, user_id, clean_name, description, now, now),
            )
        except sqlite3.IntegrityError as exc:
            raise ValueError("项目名称已存在") from exc
        row = conn.execute(f"{PROJECT_SELECT} WHERE p.id = ?", (project_id,)).fetchone()
    return _project_from_row(row, user_id)


def update_project(
    project_id: str,
    user_id: str,
    name: str,
    description: str = "",
) -> dict[str, Any] | None:
    clean_name = str(name or "").strip()
    if not clean_name:
        raise ValueError("项目名称不能为空")
    with closing(connect()) as conn, conn:
        row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
        if row is None:
            return None
        if row["owner_id"] != user_id:
            raise PermissionError("只有项目所有者可以修改项目")
        try:
            conn.execute(
                "UPDATE projects SET name = ?, description = ?, updated_at = ? WHERE id = ?",
                (clean_name, description, utc_now(), project_id),
            )
        except sqlite3.IntegrityError as exc:
            raise ValueError("项目名称已存在") from exc
        updated = conn.execute(f"{PROJECT_SELECT} WHERE p.id = ?", (project_id,)).fetchone()
    return _project_from_row(updated, user_id)


def _remap_project_identifiers(value: Any, module_ids: dict[str, str], chip_ids: dict[str, str]) -> Any:
    if isinstance(value, dict):
        is_reference = "moduleId" in value
        result: dict[str, Any] = {}
        for key, item in value.items():
            if key == "moduleId" and isinstance(item, str) and item in module_ids:
                result[key] = module_ids[item]
            elif key == "id" and isinstance(item, str) and item in module_ids:
                result[key] = module_ids[item]
            elif key == "id" and isinstance(item, str) and is_reference:
                result[key] = new_id("inst")
            elif key == "chipId" and isinstance(item, str) and item in chip_ids:
                result[key] = chip_ids[item]
            else:
                result[key] = _remap_project_identifiers(item, module_ids, chip_ids)
        return result
    if isinstance(value, list):
        return [_remap_project_identifiers(item, module_ids, chip_ids) for item in value]
    return value


def copy_project(
    project_id: str,
    user_id: str,
    name: str = "",
    description: str = "",
) -> dict[str, Any] | None:
    now = utc_now()
    with closing(connect()) as conn, conn:
        source = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
        if source is None:
            return None
        if source["owner_id"] != user_id:
            raise PermissionError("只有项目所有者可以复制项目")

        source_modules = conn.execute(
            "SELECT * FROM modules WHERE project_id = ? ORDER BY created_at, name COLLATE NOCASE",
            (project_id,),
        ).fetchall()
        source_chips = conn.execute(
            "SELECT * FROM chips WHERE project_id = ? ORDER BY created_at, name COLLATE NOCASE",
            (project_id,),
        ).fetchall()
        module_ids = {row["id"]: new_id("mod") for row in source_modules}
        chip_ids = {row["id"]: new_id("chip") for row in source_chips}

        new_project_id = new_id("prj")
        requested_name = str(name or "").strip() or f"{source['name']} (copy)"
        new_name = _unique_project_name(conn, user_id, requested_name)
        new_description = str(description or "").strip() or source["description"]
        conn.execute(
            """
            INSERT INTO projects(id, owner_id, name, description, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (new_project_id, user_id, new_name, new_description, now, now),
        )

        for row in source_modules:
            payload = _load_json(row["payload"])
            payload = _remap_project_identifiers(payload, module_ids, chip_ids)
            payload["id"] = module_ids[row["id"]]
            payload["projectId"] = new_project_id
            payload["createdAt"] = now
            payload["updatedAt"] = now
            conn.execute(
                """
                INSERT INTO modules(id, owner_id, project_id, name, is_shared, created_at, updated_at, payload)
                VALUES (?, ?, ?, ?, 0, ?, ?, ?)
                """,
                (
                    module_ids[row["id"]],
                    user_id,
                    new_project_id,
                    row["name"],
                    now,
                    now,
                    _json(payload),
                ),
            )

        for row in source_chips:
            payload = _load_json(row["payload"])
            original_instance_ids = [
                str(instance.get("id") or "")
                for instance in payload.get("instances", [])
                if isinstance(instance, dict)
            ]
            payload = _remap_project_identifiers(payload, module_ids, chip_ids)
            payload["id"] = chip_ids[row["id"]]
            payload["projectId"] = new_project_id
            payload["createdAt"] = now
            payload["updatedAt"] = now
            instance_id_map: dict[str, str] = {}
            for index, instance in enumerate(payload.get("instances", [])):
                if isinstance(instance, dict):
                    previous_id = original_instance_ids[index] if index < len(original_instance_ids) else ""
                    next_id = new_id("inst")
                    instance["id"] = next_id
                    if previous_id:
                        instance_id_map[previous_id] = next_id
            _remap_profile_assignments_payload(payload, instance_id_map)
            conn.execute(
                """
                INSERT INTO chips(id, owner_id, project_id, name, is_shared, created_at, updated_at, payload)
                VALUES (?, ?, ?, ?, 0, ?, ?, ?)
                """,
                (
                    chip_ids[row["id"]],
                    user_id,
                    new_project_id,
                    row["name"],
                    now,
                    now,
                    _json(payload),
                ),
            )

        copied = conn.execute(f"{PROJECT_SELECT} WHERE p.id = ?", (new_project_id,)).fetchone()
    return _project_from_row(copied, user_id)


def _project_id_for_write(
    conn: sqlite3.Connection,
    user_id: str,
    project_id: str | None,
) -> str:
    candidate = str(project_id or "").strip()
    if not candidate:
        return _ensure_default_project(conn, user_id)
    row = conn.execute(
        "SELECT id FROM projects WHERE id = ? AND owner_id = ?",
        (candidate, user_id),
    ).fetchone()
    if row is None:
        raise PermissionError("项目不存在或无权访问")
    return candidate


def _ensure_unique_module_name(
    conn: sqlite3.Connection,
    project_id: str,
    name: str,
    exclude_id: str = "",
) -> str:
    clean = str(name or "").strip()
    if not clean:
        raise ValueError("模块名称不能为空")
    row = conn.execute(
        "SELECT id FROM modules WHERE project_id = ? AND name = ? COLLATE NOCASE",
        (project_id, clean),
    ).fetchone()
    if row is not None and row["id"] != exclude_id:
        raise ValueError("同一项目内模块名称不能重复")
    return clean


def _unique_module_copy_name(conn: sqlite3.Connection, project_id: str, base: str) -> str:
    clean = str(base or "Untitled module").strip()[:160] or "Untitled module"
    candidate = clean
    index = 2
    while conn.execute(
        "SELECT 1 FROM modules WHERE project_id = ? AND name = ? COLLATE NOCASE",
        (project_id, candidate),
    ).fetchone():
        candidate = f"{clean} ({index})"
        index += 1
    return candidate


def list_modules(
    user_id: str,
    scope: str = "all",
    project_id: str | None = None,
) -> list[dict[str, Any]]:
    where = "WHERE m.owner_id = ?"
    params: list[Any] = [user_id]
    if project_id:
        if scope == "shared":
            where = "WHERE m.is_shared = 1 AND m.owner_id <> ?"
        elif scope == "all":
            where = "WHERE ((m.owner_id = ? AND m.project_id = ?) OR (m.is_shared = 1 AND m.owner_id <> ?))"
            params = [user_id, project_id, user_id]
        else:
            where = "WHERE m.owner_id = ? AND m.project_id = ?"
            params = [user_id, project_id]
    elif scope == "all":
        where = "WHERE (m.owner_id = ? OR m.is_shared = 1)"
    elif scope == "shared":
        where = "WHERE m.is_shared = 1 AND m.owner_id <> ?"
    with closing(connect()) as conn:
        rows = conn.execute(
            f"{MODULE_SELECT} {where} ORDER BY m.updated_at DESC, m.name COLLATE NOCASE",
            params,
        ).fetchall()
    return [_module_from_row(row, user_id) for row in rows]


def get_module(module_id: str, user_id: str, allow_shared: bool = True) -> dict[str, Any] | None:
    with closing(connect()) as conn:
        row = conn.execute(
            f"{MODULE_SELECT} WHERE m.id = ?",
            (module_id,),
        ).fetchone()
    if row is None:
        return None
    if row["owner_id"] != user_id and not (allow_shared and row["is_shared"]):
        return None
    return _module_from_row(row, user_id)


def create_module(
    user_id: str,
    content: ModuleContent,
    project_id: str | None = None,
    *,
    enforce_unique_name: bool = True,
) -> dict[str, Any]:
    module_id = new_id("mod")
    now = utc_now()
    with closing(connect()) as conn, conn:
        resolved_project_id = _project_id_for_write(conn, user_id, project_id)
        if enforce_unique_name:
            content.name = _ensure_unique_module_name(conn, resolved_project_id, content.name)
        _apply_configured_domain_voltages(conn, user_id, content)
        payload = content.model_dump(mode="json")
        payload.update(
            {
                "id": module_id,
                "projectId": resolved_project_id,
                "createdAt": now,
                "updatedAt": now,
            }
        )
        conn.execute(
            """
            INSERT INTO modules(id, owner_id, project_id, name, is_shared, created_at, updated_at, payload)
            VALUES (?, ?, ?, ?, 0, ?, ?, ?)
            """,
            (module_id, user_id, resolved_project_id, content.name, now, now, _json(payload)),
        )
        row = conn.execute(f"{MODULE_SELECT} WHERE m.id = ?", (module_id,)).fetchone()
    return _module_from_row(row, user_id)


def _reference_follows_module_color(reference: dict[str, Any], old_snapshot: Any) -> bool:
    reference_color = str(reference.get("color") or "").upper()
    old_color = str(old_snapshot.get("color") or "").upper() if isinstance(old_snapshot, dict) else ""
    return not reference_color or bool(old_color and reference_color == old_color)


def _reference_rotation(reference: dict[str, Any]) -> int:
    try:
        rotation = int(reference.get("rotation") or 0)
    except (TypeError, ValueError):
        return 0
    return rotation if rotation in (0, 90, 180, 270) else 0


def _oriented_module_dimensions(
    module: Any,
    rotation: int,
) -> tuple[float, float] | None:
    if not isinstance(module, dict):
        return None
    try:
        width = float(module.get("width"))
        height = float(module.get("height"))
    except (TypeError, ValueError):
        return None
    if width <= 0 or height <= 0:
        return None
    if rotation in (90, 270):
        return height, width
    return width, height


def _sync_reference_dimensions(reference: dict[str, Any], module: Any) -> bool:
    dimensions = _oriented_module_dimensions(module, _reference_rotation(reference))
    if dimensions is None:
        return False
    changed = False
    for field, value in zip(("width", "height"), dimensions):
        try:
            current = float(reference.get(field))
        except (TypeError, ValueError):
            current = 0.0
        if current != value:
            reference[field] = value
            changed = True
    return changed


def _sync_module_reference(reference: dict[str, Any], updated_module: dict[str, Any]) -> bool:
    old_snapshot = reference.get("module")
    follows_color = _reference_follows_module_color(reference, old_snapshot)
    new_snapshot = deepcopy(updated_module)
    if isinstance(old_snapshot, dict):
        for key in ("owner", "shared", "editable"):
            if key in old_snapshot and key not in new_snapshot:
                new_snapshot[key] = deepcopy(old_snapshot[key])
    changed = _sync_reference_dimensions(reference, updated_module)
    next_color = str(new_snapshot.get("color") or "").upper()
    if follows_color and str(reference.get("color") or "").upper() != next_color:
        reference["color"] = new_snapshot.get("color")
        changed = True
    if reference.get("module") != new_snapshot:
        reference["module"] = new_snapshot
        changed = True
    return changed


def _container_references(container: dict[str, Any]) -> list[Any]:
    instances = container.get("instances")
    if isinstance(instances, list):
        return instances
    composition = container.get("composition")
    if isinstance(composition, dict) and isinstance(composition.get("instances"), list):
        return composition["instances"]
    return []


def _expand_container_bounds(container: dict[str, Any]) -> bool:
    references = _container_references(container)
    if not references:
        return False
    changed = False
    needed_width = 0.0
    needed_height = 0.0
    for reference in references:
        if not isinstance(reference, dict):
            continue
        try:
            x = float(reference.get("x") or 0)
            y = float(reference.get("y") or 0)
            width = float(reference.get("width") or 0)
            height = float(reference.get("height") or 0)
        except (TypeError, ValueError):
            continue
        if x < 0:
            reference["x"] = 0
            x = 0
            changed = True
        if y < 0:
            reference["y"] = 0
            y = 0
            changed = True
        needed_width = max(needed_width, x + width)
        needed_height = max(needed_height, y + height)
    try:
        current_width = float(container.get("width") or 0)
        current_height = float(container.get("height") or 0)
    except (TypeError, ValueError):
        return changed
    if needed_width > current_width + 1e-6:
        container["width"] = needed_width
        changed = True
    if needed_height > current_height + 1e-6:
        container["height"] = needed_height
        changed = True
    return changed


def _sync_module_tree(
    container: dict[str, Any],
    module_id: str,
    updated_module: dict[str, Any],
    depth: int = 0,
) -> bool:
    if not isinstance(container, dict) or depth > 32:
        return False
    changed = False
    for reference in _container_references(container):
        if not isinstance(reference, dict):
            continue
        if reference.get("moduleId") == module_id:
            changed = _sync_module_reference(reference, updated_module) or changed
            continue
        snapshot = reference.get("module")
        if not isinstance(snapshot, dict):
            continue
        if not _sync_module_tree(snapshot, module_id, updated_module, depth + 1):
            continue
        changed = True
        if _sync_reference_dimensions(reference, snapshot):
            changed = True
    if _expand_container_bounds(container):
        changed = True
    return changed


def _propagate_module_to_references(
    conn: sqlite3.Connection,
    user_id: str,
    project_id: str,
    module_id: str,
    updated_module: dict[str, Any],
    now: str,
) -> None:
    module_rows = conn.execute(
        "SELECT id, payload FROM modules WHERE owner_id = ? AND project_id = ?",
        (user_id, project_id),
    ).fetchall()
    module_payloads = {row["id"]: _load_json(row["payload"]) for row in module_rows}
    updated_modules: dict[str, dict[str, Any]] = {module_id: deepcopy(updated_module)}
    changed_module_ids: set[str] = set()

    for _ in range(len(module_payloads) + 1):
        wave_changed = False
        for current_id, current_payload in module_payloads.items():
            if current_id == module_id or current_id in changed_module_ids:
                continue
            if current_payload.get("kind") != "composite":
                continue
            before = deepcopy(current_payload)
            for changed_id, changed_module in updated_modules.items():
                if changed_id == current_id:
                    continue
                _sync_module_tree(current_payload, changed_id, changed_module)
            if current_payload == before:
                continue
            changed_module_ids.add(current_id)
            updated_modules[current_id] = deepcopy(current_payload)
            wave_changed = True
        if not wave_changed:
            break

    for current_id in changed_module_ids:
        payload = updated_modules[current_id]
        payload["updatedAt"] = now
        conn.execute(
            "UPDATE modules SET updated_at = ?, payload = ? WHERE id = ? AND owner_id = ?",
            (now, _json(payload), current_id, user_id),
        )

    chip_rows = conn.execute(
        "SELECT id, payload FROM chips WHERE owner_id = ? AND project_id = ?",
        (user_id, project_id),
    ).fetchall()
    for row in chip_rows:
        chip = _load_json(row["payload"])
        before = deepcopy(chip)
        for changed_id, changed_module in updated_modules.items():
            _sync_module_tree(chip, changed_id, changed_module)
        if chip == before:
            continue
        chip["updatedAt"] = now
        conn.execute(
            "UPDATE chips SET updated_at = ?, payload = ? WHERE id = ?",
            (now, _json(chip), row["id"]),
        )


def update_module(module_id: str, user_id: str, content: ModuleContent) -> dict[str, Any] | None:
    now = utc_now()
    with closing(connect()) as conn, conn:
        row = conn.execute("SELECT * FROM modules WHERE id = ?", (module_id,)).fetchone()
        if row is None:
            return None
        if row["owner_id"] != user_id:
            raise PermissionError("Only the author can edit this module")
        project_id = row["project_id"] or _ensure_default_project(conn, user_id)
        content.name = _ensure_unique_module_name(conn, project_id, content.name, module_id)
        _apply_configured_domain_voltages(conn, user_id, content)
        payload = content.model_dump(mode="json")
        payload.update(
            {
                "id": module_id,
                "projectId": project_id,
                "createdAt": row["created_at"],
                "updatedAt": now,
            }
        )
        conn.execute(
            "UPDATE modules SET name = ?, updated_at = ?, payload = ? WHERE id = ?",
            (content.name, now, _json(payload), module_id),
        )
        _propagate_module_to_references(conn, user_id, project_id, module_id, payload, now)
        updated = conn.execute(f"{MODULE_SELECT} WHERE m.id = ?", (module_id,)).fetchone()
    return _module_from_row(updated, user_id)


def delete_module(module_id: str, user_id: str) -> bool:
    with closing(connect()) as conn, conn:
        row = conn.execute("SELECT owner_id FROM modules WHERE id = ?", (module_id,)).fetchone()
        if row is None:
            return False
        if row["owner_id"] != user_id:
            raise PermissionError("Only the author can delete this module")
        conn.execute("DELETE FROM modules WHERE id = ?", (module_id,))
    return True


def share_module(module_id: str, user_id: str, shared: bool) -> dict[str, Any] | None:
    now = utc_now()
    with closing(connect()) as conn, conn:
        row = conn.execute("SELECT * FROM modules WHERE id = ?", (module_id,)).fetchone()
        if row is None:
            return None
        if row["owner_id"] != user_id:
            raise PermissionError("Only the author can share this module")
        conn.execute(
            "UPDATE modules SET is_shared = ?, updated_at = ? WHERE id = ?",
            (1 if shared else 0, now, module_id),
        )
        updated = conn.execute(f"{MODULE_SELECT} WHERE m.id = ?", (module_id,)).fetchone()
    return _module_from_row(updated, user_id)


def duplicate_module(
    module_id: str,
    user_id: str,
    project_id: str | None = None,
) -> dict[str, Any] | None:
    with closing(connect()) as conn, conn:
        row = conn.execute("SELECT * FROM modules WHERE id = ?", (module_id,)).fetchone()
        if row is None or (row["owner_id"] != user_id and not row["is_shared"]):
            return None
        payload = _load_json(row["payload"])
        content = ModuleContent.model_validate(payload)
        target_project = project_id or (row["project_id"] if row["owner_id"] == user_id else None)
        target_project = _project_id_for_write(conn, user_id, target_project)
        content.name = _unique_module_copy_name(conn, target_project, f"{content.name} (copy)")
    return create_module(user_id, content, target_project, enforce_unique_name=False)


def import_modules(
    user_id: str,
    items: list[dict[str, Any]],
    project_id: str | None = None,
) -> list[dict[str, Any]]:
    created: list[dict[str, Any]] = []
    for raw in items:
        try:
            content = ModuleContent.model_validate(raw)
        except Exception:
            continue
        content.name = content.name[:160] or "Imported module"
        with closing(connect()) as conn, conn:
            target_project = _project_id_for_write(conn, user_id, project_id)
            content.name = _unique_module_copy_name(conn, target_project, content.name)
        created.append(
            create_module(
                user_id,
                content,
                target_project,
                enforce_unique_name=False,
            )
        )
    return created


def list_chips(
    user_id: str,
    scope: str = "all",
    project_id: str | None = None,
) -> list[dict[str, Any]]:
    where = "WHERE c.owner_id = ?"
    params: list[Any] = [user_id]
    if project_id:
        if scope == "shared":
            where = "WHERE c.is_shared = 1 AND c.owner_id <> ?"
        elif scope == "all":
            where = "WHERE ((c.owner_id = ? AND c.project_id = ?) OR (c.is_shared = 1 AND c.owner_id <> ?))"
            params = [user_id, project_id, user_id]
        else:
            where = "WHERE c.owner_id = ? AND c.project_id = ?"
            params = [user_id, project_id]
    elif scope == "all":
        where = "WHERE (c.owner_id = ? OR c.is_shared = 1)"
    elif scope == "shared":
        where = "WHERE c.is_shared = 1 AND c.owner_id <> ?"
    with closing(connect()) as conn:
        rows = conn.execute(
            f"{CHIP_SELECT} {where} ORDER BY c.updated_at DESC, c.name COLLATE NOCASE",
            params,
        ).fetchall()
    return [_chip_from_row(row, user_id) for row in rows]


def get_chip(chip_id: str, user_id: str, allow_shared: bool = True) -> dict[str, Any] | None:
    with closing(connect()) as conn:
        row = conn.execute(f"{CHIP_SELECT} WHERE c.id = ?", (chip_id,)).fetchone()
    if row is None:
        return None
    if row["owner_id"] != user_id and not (allow_shared and row["is_shared"]):
        return None
    return _chip_from_row(row, user_id)


def create_chip(
    user_id: str,
    content: ChipContent,
    project_id: str | None = None,
) -> dict[str, Any]:
    chip_id = new_id("chip")
    now = utc_now()
    with closing(connect()) as conn, conn:
        resolved_project_id = _project_id_for_write(conn, user_id, project_id)
        payload = content.model_dump(mode="json")
        payload.update(
            {
                "id": chip_id,
                "projectId": resolved_project_id,
                "createdAt": now,
                "updatedAt": now,
            }
        )
        conn.execute(
            """
            INSERT INTO chips(id, owner_id, project_id, name, is_shared, created_at, updated_at, payload)
            VALUES (?, ?, ?, ?, 0, ?, ?, ?)
            """,
            (chip_id, user_id, resolved_project_id, content.name, now, now, _json(payload)),
        )
        row = conn.execute(f"{CHIP_SELECT} WHERE c.id = ?", (chip_id,)).fetchone()
    return _chip_from_row(row, user_id)


def update_chip(chip_id: str, user_id: str, content: ChipContent) -> dict[str, Any] | None:
    now = utc_now()
    with closing(connect()) as conn, conn:
        row = conn.execute("SELECT * FROM chips WHERE id = ?", (chip_id,)).fetchone()
        if row is None:
            return None
        if row["owner_id"] != user_id:
            raise PermissionError("Only the author can edit this chip")
        project_id = row["project_id"] or _ensure_default_project(conn, user_id)
        payload = content.model_dump(mode="json")
        payload.update(
            {
                "id": chip_id,
                "projectId": project_id,
                "createdAt": row["created_at"],
                "updatedAt": now,
            }
        )
        conn.execute(
            "UPDATE chips SET name = ?, updated_at = ?, payload = ? WHERE id = ?",
            (content.name, now, _json(payload), chip_id),
        )
        updated = conn.execute(f"{CHIP_SELECT} WHERE c.id = ?", (chip_id,)).fetchone()
    return _chip_from_row(updated, user_id)


def delete_chip(chip_id: str, user_id: str) -> bool:
    with closing(connect()) as conn, conn:
        row = conn.execute("SELECT owner_id FROM chips WHERE id = ?", (chip_id,)).fetchone()
        if row is None:
            return False
        if row["owner_id"] != user_id:
            raise PermissionError("Only the author can delete this chip")
        conn.execute("DELETE FROM chips WHERE id = ?", (chip_id,))
    return True


def share_chip(chip_id: str, user_id: str, shared: bool) -> dict[str, Any] | None:
    now = utc_now()
    with closing(connect()) as conn, conn:
        row = conn.execute("SELECT * FROM chips WHERE id = ?", (chip_id,)).fetchone()
        if row is None:
            return None
        if row["owner_id"] != user_id:
            raise PermissionError("Only the author can share this chip")
        conn.execute(
            "UPDATE chips SET is_shared = ?, updated_at = ? WHERE id = ?",
            (1 if shared else 0, now, chip_id),
        )
        updated = conn.execute(f"{CHIP_SELECT} WHERE c.id = ?", (chip_id,)).fetchone()
    return _chip_from_row(updated, user_id)


def duplicate_chip(
    chip_id: str,
    user_id: str,
    project_id: str | None = None,
) -> dict[str, Any] | None:
    with closing(connect()) as conn, conn:
        row = conn.execute("SELECT * FROM chips WHERE id = ?", (chip_id,)).fetchone()
        if row is None or (row["owner_id"] != user_id and not row["is_shared"]):
            return None
        payload = _load_json(row["payload"])
        content = ChipContent.model_validate(payload)
        content.name = f"{content.name} (copy)"
        _reassign_chip_instance_ids(content)
        target_project = project_id or (row["project_id"] if row["owner_id"] == user_id else None)
        target_project = _project_id_for_write(conn, user_id, target_project)
    return create_chip(user_id, content, target_project)


def import_chips(
    user_id: str,
    items: list[dict[str, Any]],
    project_id: str | None = None,
) -> list[dict[str, Any]]:
    created: list[dict[str, Any]] = []
    for raw in items:
        try:
            content = ChipContent.model_validate(raw)
        except Exception:
            continue
        content.name = content.name[:160] or "Imported chip"
        _reassign_chip_instance_ids(content)
        with closing(connect()) as conn, conn:
            target_project = _project_id_for_write(conn, user_id, project_id)
        created.append(create_chip(user_id, content, target_project))
    return created


def _remap_profile_assignments_payload(payload: dict[str, Any], id_map: dict[str, str]) -> None:
    if not isinstance(payload, dict) or not id_map:
        return
    profiles = payload.get("scenarioProfiles")
    if not isinstance(profiles, list):
        return
    for profile in profiles:
        if not isinstance(profile, dict):
            continue
        assignments = profile.get("assignments")
        if not isinstance(assignments, dict):
            continue
        profile["assignments"] = {
            id_map[old_id]: scenario
            for old_id, raw_scenario in assignments.items()
            if old_id in id_map and (scenario := str(raw_scenario or "").strip())
        }


def _reassign_chip_instance_ids(content: ChipContent) -> None:
    id_map: dict[str, str] = {}
    for instance in content.instances:
        previous_id = instance.id
        instance.id = new_id("inst")
        if previous_id:
            id_map[previous_id] = instance.id
    for profile in content.scenarioProfiles:
        profile.assignments = {
            id_map[old_id]: scenario
            for old_id, scenario in profile.assignments.items()
            if old_id in id_map and scenario
        }


_BUNDLE_LOCAL_KEYS = ("id", "projectId", "createdAt", "updatedAt", "owner", "shared", "editable")
# Ids are local to one database, so they must not influence content equality:
# a re-imported bundle carries the source ids while the stored copy carries the
# freshly generated ones.
_SIGNATURE_DROP = {*_BUNDLE_LOCAL_KEYS, "id", "moduleId", "domainId"}


def _signature_projection(value: Any) -> Any:
    if isinstance(value, dict):
        return {
            key: _signature_projection(item)
            for key, item in value.items()
            if key not in _SIGNATURE_DROP
        }
    if isinstance(value, list):
        return [_signature_projection(item) for item in value]
    return value


def _module_signature(payload: dict[str, Any]) -> str:
    """Stable fingerprint of a module's editable content, used to avoid duplicates."""
    return json.dumps(_signature_projection(payload), sort_keys=True, ensure_ascii=False, default=str)


def _remap_module_snapshot(snapshot: Any, id_map: dict[str, str]) -> Any:
    """Remap a module snapshot: its own id plus every nested reference."""
    if not isinstance(snapshot, dict):
        return snapshot
    mapped = _remap_module_references(snapshot, id_map)
    current = mapped.get("id")
    if isinstance(current, str) and current in id_map:
        mapped = {**mapped, "id": id_map[current]}
    return mapped


def _remap_module_references(value: Any, id_map: dict[str, str], depth: int = 0) -> Any:
    """Rewrite ``moduleId`` references and embedded module snapshot ids."""
    if depth > 48 or not id_map:
        return value
    if isinstance(value, dict):
        result: dict[str, Any] = {}
        for key, item in value.items():
            if key == "moduleId" and isinstance(item, str) and item in id_map:
                result[key] = id_map[item]
                continue
            if key == "module" and isinstance(item, dict):
                result[key] = _remap_module_snapshot(item, id_map)
                continue
            result[key] = _remap_module_references(item, id_map, depth + 1)
        return result
    if isinstance(value, list):
        return [_remap_module_references(item, id_map, depth + 1) for item in value]
    return value


def _import_bundle_modules(
    user_id: str,
    raw_modules: list[dict[str, Any]],
    project_id: str | None,
    id_map: dict[str, str],
) -> dict[str, dict[str, Any]]:
    """Create (or reuse) the modules a chip bundle references; return them by new id."""
    with closing(connect()) as conn, conn:
        target_project = _project_id_for_write(conn, user_id, project_id)
        rows = conn.execute(
            "SELECT id, payload FROM modules WHERE owner_id = ? AND project_id = ?",
            (user_id, target_project),
        ).fetchall()
    by_signature: dict[str, str] = {}
    for row in rows:
        by_signature.setdefault(_module_signature(_load_json(row["payload"])), row["id"])

    modules_by_id: dict[str, dict[str, Any]] = {}
    pending: list[tuple[str, ModuleContent, str]] = []
    for raw in raw_modules:
        if not isinstance(raw, dict):
            continue
        try:
            content = ModuleContent.model_validate(raw)
        except Exception:
            continue
        old_id = str(raw.get("id") or "").strip()
        # Compare fingerprints after the same domain-voltage normalization the
        # store applies on write, otherwise re-imports see a phantom difference.
        with closing(connect()) as conn:
            _apply_configured_domain_voltages(conn, user_id, content)
        signature = _module_signature(content.model_dump(mode="json"))
        existing_id = by_signature.get(signature)
        if existing_id:
            if old_id:
                id_map[old_id] = existing_id
            reused = get_module(existing_id, user_id)
            if reused is not None:
                modules_by_id[existing_id] = reused
            continue
        pending.append((old_id, content, signature))

    remaining = pending
    while remaining:
        progressed = False
        next_round: list[tuple[str, ModuleContent, str]] = []
        for old_id, content, signature in remaining:
            refs = [
                child.moduleId
                for child in (content.composition.instances if content.composition else [])
                if child.moduleId
            ]
            unresolved = [ref for ref in refs if ref not in id_map]
            if unresolved and len(remaining) > 1:
                next_round.append((old_id, content, signature))
                continue
            if content.composition:
                for child in content.composition.instances:
                    if child.moduleId in id_map:
                        child.moduleId = id_map[child.moduleId]
                    if isinstance(child.module, dict):
                        child.module = _remap_module_snapshot(child.module, id_map)
            with closing(connect()) as conn, conn:
                content.name = _unique_module_copy_name(conn, target_project, content.name)
            created = create_module(user_id, content, target_project, enforce_unique_name=False)
            modules_by_id[created["id"]] = created
            by_signature[signature] = created["id"]
            if old_id:
                id_map[old_id] = created["id"]
            progressed = True
        if not progressed:
            break
        remaining = next_round
    return modules_by_id


def import_chip_bundle(
    user_id: str,
    chips: list[dict[str, Any]],
    modules: list[dict[str, Any]] | None = None,
    project_id: str | None = None,
) -> list[dict[str, Any]]:
    """Import chips together with the modules they reference.

    Missing modules are created in the target project (leaf first) and every chip
    instance is re-pointed at the new module id, so editing the module still
    propagates into the chip. Identical modules are reused, which keeps repeated
    imports of the same bundle free of duplicates.
    """
    id_map: dict[str, str] = {}
    modules_by_id: dict[str, dict[str, Any]] = {}
    if modules:
        modules_by_id = _import_bundle_modules(user_id, modules, project_id, id_map)

    created: list[dict[str, Any]] = []
    for raw in chips:
        if not isinstance(raw, dict):
            continue
        chip = _remap_module_references(deepcopy(raw), id_map)
        for instance in chip.get("instances") or []:
            if not isinstance(instance, dict):
                continue
            module_id = instance.get("moduleId")
            linked = modules_by_id.get(module_id) if isinstance(module_id, str) else None
            if linked is not None:
                instance["module"] = deepcopy(linked)
        try:
            content = ChipContent.model_validate(chip)
        except Exception:
            continue
        content.name = content.name[:160] or "Imported chip"
        _reassign_chip_instance_ids(content)
        with closing(connect()) as conn, conn:
            target_project = _project_id_for_write(conn, user_id, project_id)
        created.append(create_chip(user_id, content, target_project))
    return created


def list_property_keys(user_id: str) -> list[dict[str, Any]]:
    with closing(connect()) as conn:
        rows = conn.execute(
            "SELECT * FROM global_property_keys ORDER BY sort_order, key COLLATE NOCASE",
        ).fetchall()
    return [
        {
            "id": row["id"],
            "key": row["key"],
            "label": row["label"],
            "type": row["type"],
            "description": row["description"],
            "sortOrder": row["sort_order"],
            "createdAt": row["created_at"],
            "updatedAt": row["updated_at"],
        }
        for row in rows
    ]


def create_property_key(user_id: str, content: PropertyKeyContent) -> dict[str, Any]:
    now = utc_now()
    key_id = new_id("key")
    with closing(connect()) as conn, conn:
        try:
            conn.execute(
                """
                INSERT INTO global_property_keys
                    (id, key, label, type, description, sort_order, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    key_id,
                    content.key,
                    content.label,
                    content.type,
                    content.description,
                    content.sortOrder,
                    now,
                    now,
                ),
            )
        except sqlite3.IntegrityError as exc:
            raise ValueError("A custom field with this key already exists") from exc
        row = conn.execute("SELECT * FROM global_property_keys WHERE id = ?", (key_id,)).fetchone()
    return {
        "id": row["id"],
        "key": row["key"],
        "label": row["label"],
        "type": row["type"],
        "description": row["description"],
        "sortOrder": row["sort_order"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def update_property_key(key_id: str, user_id: str, content: PropertyKeyContent) -> dict[str, Any] | None:
    now = utc_now()
    with closing(connect()) as conn, conn:
        row = conn.execute("SELECT * FROM global_property_keys WHERE id = ?", (key_id,)).fetchone()
        if row is None:
            return None
        try:
            conn.execute(
                """
                UPDATE global_property_keys
                SET key = ?, label = ?, type = ?, description = ?, sort_order = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    content.key,
                    content.label,
                    content.type,
                    content.description,
                    content.sortOrder,
                    now,
                    key_id,
                ),
            )
        except sqlite3.IntegrityError as exc:
            raise ValueError("A custom field with this key already exists") from exc
        updated = conn.execute("SELECT * FROM global_property_keys WHERE id = ?", (key_id,)).fetchone()
    return {
        "id": updated["id"],
        "key": updated["key"],
        "label": updated["label"],
        "type": updated["type"],
        "description": updated["description"],
        "sortOrder": updated["sort_order"],
        "createdAt": updated["created_at"],
        "updatedAt": updated["updated_at"],
    }


def delete_property_key(key_id: str, user_id: str) -> bool:
    with closing(connect()) as conn, conn:
        row = conn.execute("SELECT id FROM global_property_keys WHERE id = ?", (key_id,)).fetchone()
        if row is None:
            return False
        conn.execute("DELETE FROM global_property_keys WHERE id = ?", (key_id,))
    return True


CONFIG_KINDS: tuple[ConfigKind, ...] = ("domain", "pvt", "scenario")
CONFIG_KIND_LABELS = {
    "domain": "电源域",
    "pvt": "PVT",
    "scenario": "Scenario",
}
DEFAULT_CONFIG_OPTIONS: dict[str, list[tuple[str, str, float]]] = {
    "domain": [("VDD", "Default power supply", 0.8)],
    "pvt": [("TT_NV_85C", "Typical / nominal voltage / 85°C", 0.0)],
    "scenario": [
        ("READ", "Read workload", 0.0),
        ("WRITE", "Write workload", 0.0),
        ("IDLE", "Idle or clock-gated state", 0.0),
    ],
}


def _normalize_config_kind(kind: str) -> ConfigKind:
    normalized = str(kind or "").strip().lower()
    if normalized not in CONFIG_KINDS:
        raise ValueError("Unknown configuration kind")
    return normalized  # type: ignore[return-value]


def _config_option_from_row(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "kind": row["kind"],
        "name": row["name"],
        "description": row["description"],
        "voltage": float(row["voltage"] or 0),
        "sortOrder": row["sort_order"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def list_config_options(user_id: str, kind: str | None = None) -> list[dict[str, Any]]:
    with closing(connect()) as conn:
        if kind is None:
            rows = conn.execute(
                """
                SELECT * FROM global_config_options
                ORDER BY kind, CASE WHEN sort_order <= 0 THEN 1 ELSE 0 END, sort_order, name COLLATE NOCASE
                """
            ).fetchall()
        else:
            normalized = _normalize_config_kind(kind)
            rows = conn.execute(
                """
                SELECT * FROM global_config_options
                WHERE kind = ?
                ORDER BY CASE WHEN sort_order <= 0 THEN 1 ELSE 0 END, sort_order, name COLLATE NOCASE
                """,
                (normalized,),
            ).fetchall()
    return [_config_option_from_row(row) for row in rows]


def get_base_config(user_id: str) -> dict[str, list[dict[str, Any]]]:
    options = list_config_options(user_id)
    grouped: dict[str, list[dict[str, Any]]] = {kind: [] for kind in CONFIG_KINDS}
    for option in options:
        grouped.setdefault(option["kind"], []).append(option)
    return {
        "domains": grouped.get("domain", []),
        "pvts": grouped.get("pvt", []),
        "scenarios": grouped.get("scenario", []),
    }


def ensure_config_option(
    user_id: str,
    kind: str,
    name: str,
    description: str = "",
    voltage: float = 0.0,
    sort_order: int = 0,
) -> dict[str, Any]:
    normalized = _normalize_config_kind(kind)
    clean_name = str(name or "").strip()
    if not clean_name:
        raise ValueError("配置名称不能为空")
    with closing(connect()) as conn, conn:
        if sort_order <= 0:
            sort_order = int(
                conn.execute(
                    "SELECT COALESCE(MAX(sort_order), 0) + 10 FROM global_config_options WHERE kind = ?",
                    (normalized,),
                ).fetchone()[0]
            )
        row = conn.execute(
            "SELECT * FROM global_config_options WHERE kind = ? AND name = ? COLLATE NOCASE",
            (normalized, clean_name),
        ).fetchone()
        if row is not None:
            return _config_option_from_row(row)
        now = utc_now()
        option_id = new_id(normalized)
        conn.execute(
            """
            INSERT INTO global_config_options
                (id, kind, name, description, voltage, sort_order, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (option_id, normalized, clean_name, description, voltage, sort_order, now, now),
        )
        row = conn.execute("SELECT * FROM global_config_options WHERE id = ?", (option_id,)).fetchone()
    return _config_option_from_row(row)


def create_config_option(user_id: str, kind: str, content: ConfigOptionContent) -> dict[str, Any]:
    normalized = _normalize_config_kind(kind)
    if normalized == "domain" and content.voltage <= 0:
        raise ValueError("电源域电压必须大于 0")
    with closing(connect()) as conn, conn:
        now = utc_now()
        option_id = new_id(normalized)
        try:
            conn.execute(
                """
                INSERT INTO global_config_options
                    (id, kind, name, description, voltage, sort_order, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    option_id,
                    normalized,
                    content.name,
                    content.description,
                    content.voltage,
                    content.sortOrder,
                    now,
                    now,
                ),
            )
        except sqlite3.IntegrityError as exc:
            raise ValueError(f"{CONFIG_KIND_LABELS[normalized]}名称已存在") from exc
        row = conn.execute("SELECT * FROM global_config_options WHERE id = ?", (option_id,)).fetchone()
    return _config_option_from_row(row)


def update_config_option(
    option_id: str,
    user_id: str,
    kind: str,
    content: ConfigOptionContent,
) -> dict[str, Any] | None:
    normalized = _normalize_config_kind(kind)
    if normalized == "domain" and content.voltage <= 0:
        raise ValueError("电源域电压必须大于 0")
    with closing(connect()) as conn, conn:
        row = conn.execute("SELECT * FROM global_config_options WHERE id = ?", (option_id,)).fetchone()
        if row is None:
            return None
        if row["kind"] != normalized:
            raise ValueError("配置类型不匹配")
        try:
            conn.execute(
                """
                UPDATE global_config_options
                SET name = ?, description = ?, voltage = ?, sort_order = ?, updated_at = ?
                WHERE id = ?
                """,
                (content.name, content.description, content.voltage, content.sortOrder, utc_now(), option_id),
            )
        except sqlite3.IntegrityError as exc:
            raise ValueError(f"{CONFIG_KIND_LABELS[normalized]}名称已存在") from exc
        updated = conn.execute("SELECT * FROM global_config_options WHERE id = ?", (option_id,)).fetchone()
    return _config_option_from_row(updated)


def delete_config_option(option_id: str, user_id: str) -> bool:
    with closing(connect()) as conn, conn:
        row = conn.execute("SELECT * FROM global_config_options WHERE id = ?", (option_id,)).fetchone()
        if row is None:
            return False
        count = conn.execute(
            "SELECT COUNT(*) FROM global_config_options WHERE kind = ?",
            (row["kind"],),
        ).fetchone()[0]
        if count <= 1:
            raise ValueError(f"至少保留一个{CONFIG_KIND_LABELS[row['kind']]}")
        conn.execute("DELETE FROM global_config_options WHERE id = ?", (option_id,))
    return True


def count_owned(user_id: str, project_id: str | None = None) -> tuple[int, int]:
    with closing(connect()) as conn:
        if project_id:
            modules = conn.execute(
                "SELECT COUNT(*) FROM modules WHERE owner_id = ? AND project_id = ?",
                (user_id, project_id),
            ).fetchone()[0]
            chips = conn.execute(
                "SELECT COUNT(*) FROM chips WHERE owner_id = ? AND project_id = ?",
                (user_id, project_id),
            ).fetchone()[0]
        else:
            modules = conn.execute("SELECT COUNT(*) FROM modules WHERE owner_id = ?", (user_id,)).fetchone()[0]
            chips = conn.execute("SELECT COUNT(*) FROM chips WHERE owner_id = ?", (user_id,)).fetchone()[0]
    return int(modules), int(chips)


def seed_sample(
    user_id: str,
    project_id: str | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    def condition(domain_id: str, scenario: str, pvt: str, voltage: float, current: float, temp: float = 25.0, comment: str = ""):
        return {
            "id": new_id("cond"),
            "domainId": domain_id,
            "scenario": scenario,
            "pvt": pvt,
            "voltage": voltage,
            "temperature": temp,
            "current": current,
            "power": round(voltage * current, 6),
            "basis": "current",
            "date": "2026-11-21",
            "comment": comment,
            "custom": {"clock": "1.80 GHz" if scenario != "IDLE" else "24 MHz"},
        }

    def domain(name: str, description: str = "", voltage: float = 0.8) -> dict[str, Any]:
        return {"id": new_id("dom"), "name": name, "description": description, "voltage": voltage}

    cpu_vdd = domain("VDD_CPU", "CPU core supply", 0.80)
    cpu_io = domain("VDDIO", "CPU interface supply", 0.80)
    gpu_vdd = domain("VDD_GPU", "GPU core supply", 0.75)
    gpu_io = domain("VDDIO", "GPU interface supply", 0.80)
    sram_vdd = domain("VDD_SRAM", "SRAM array supply", 0.85)
    noc_vdd = domain("VDD_NOC", "Network-on-chip supply", 0.80)

    for name, description, voltage in (
        ("VDD_CPU", "CPU core supply", 0.80),
        ("VDDIO", "Digital interface supply", 0.80),
        ("VDD_GPU", "GPU core supply", 0.75),
        ("VDD_SRAM", "SRAM array supply", 0.85),
        ("VDD_NOC", "Network-on-chip supply", 0.80),
    ):
        ensure_config_option(user_id, "domain", name, description, voltage)
    for name, description in (
        ("TT_0.80V_25C", "Typical / 0.80 V / 25°C"),
        ("TT_0.75V_25C", "Typical / 0.75 V / 25°C"),
        ("FF_0.85V_25C", "Fast / 0.85 V / 25°C"),
    ):
        ensure_config_option(user_id, "pvt", name, description)

    samples = [
        ModuleContent.model_validate(
            {
                "name": "CPU Cluster",
                "description": "8-core application cluster with L2 cache",
                "kind": "leaf",
                "width": 4200,
                "height": 3200,
                "color": "#4F7CFF",
                "domains": [cpu_vdd, cpu_io],
                "conditions": [
                    condition(cpu_vdd["id"], "READ", "TT_0.80V_25C", 0.80, 2300, 25, "All cores active"),
                    condition(cpu_vdd["id"], "WRITE", "TT_0.80V_25C", 0.80, 2750, 85, "Write intensive workload"),
                    condition(cpu_vdd["id"], "IDLE", "TT_0.80V_25C", 0.80, 180, 25, "Clock gated"),
                    condition(cpu_io["id"], "READ", "TT_0.80V_25C", 0.80, 320, 25, "L2 to NoC traffic"),
                    condition(cpu_io["id"], "IDLE", "TT_0.80V_25C", 0.80, 35, 25, "Interface idle"),
                ],
            }
        ),
        ModuleContent.model_validate(
            {
                "name": "GPU Tile",
                "description": "Graphics and AI compute tile",
                "kind": "leaf",
                "width": 5200,
                "height": 3800,
                "color": "#845EF7",
                "domains": [gpu_vdd, gpu_io],
                "conditions": [
                    condition(gpu_vdd["id"], "READ", "TT_0.75V_25C", 0.75, 3900, 25, "Texture + shader load"),
                    condition(gpu_vdd["id"], "WRITE", "TT_0.75V_25C", 0.75, 4400, 85, "AI matrix workload"),
                    condition(gpu_vdd["id"], "IDLE", "TT_0.75V_25C", 0.75, 240, 25, "Power gated"),
                    condition(gpu_io["id"], "READ", "TT_0.75V_25C", 0.80, 460, 25, "Memory traffic"),
                ],
            }
        ),
        ModuleContent.model_validate(
            {
                "name": "SRAM Bank",
                "description": "Shared 8 MB SRAM macro group",
                "kind": "leaf",
                "width": 2600,
                "height": 1800,
                "color": "#0FAF98",
                "domains": [sram_vdd],
                "conditions": [
                    condition(sram_vdd["id"], "READ", "FF_0.85V_25C", 0.85, 720, 25, "Read heavy"),
                    condition(sram_vdd["id"], "WRITE", "FF_0.85V_25C", 0.85, 860, 85, "Write heavy"),
                    condition(sram_vdd["id"], "IDLE", "FF_0.85V_25C", 0.85, 55, 25, "Retention"),
                ],
            }
        ),
        ModuleContent.model_validate(
            {
                "name": "NoC Fabric",
                "description": "Mesh network-on-chip with 4 routers",
                "kind": "leaf",
                "width": 3000,
                "height": 1200,
                "color": "#F59E0B",
                "domains": [noc_vdd],
                "conditions": [
                    condition(noc_vdd["id"], "READ", "TT_0.80V_25C", 0.80, 410, 25, "Peak interconnect traffic"),
                    condition(noc_vdd["id"], "IDLE", "TT_0.80V_25C", 0.80, 28, 25, "Low power state"),
                ],
            }
        ),
    ]

    modules = [create_module(user_id, sample, project_id) for sample in samples]
    if not any(key["key"].casefold() == "clock" for key in list_property_keys(user_id)):
        create_property_key(
            user_id,
            PropertyKeyContent(
                key="clock",
                label="Clock",
                type="text",
                description="Sampled condition clock frequency",
                sortOrder=10,
            ),
        )
    snapshots = {module["name"]: module for module in modules}
    chip_instances = [
        {
            "id": new_id("inst"),
            "name": "U001_CPU",
            "moduleId": snapshots["CPU Cluster"]["id"],
            "x": 700,
            "y": 800,
            "width": 4200,
            "height": 3200,
            "color": "#4F7CFF",
            "module": snapshots["CPU Cluster"],
        },
        {
            "id": new_id("inst"),
            "name": "U002_GPU",
            "moduleId": snapshots["GPU Tile"]["id"],
            "x": 5400,
            "y": 700,
            "width": 5200,
            "height": 3800,
            "color": "#845EF7",
            "module": snapshots["GPU Tile"],
        },
        {
            "id": new_id("inst"),
            "name": "U003_SRAM",
            "moduleId": snapshots["SRAM Bank"]["id"],
            "x": 1800,
            "y": 4600,
            "width": 2600,
            "height": 1800,
            "color": "#0FAF98",
            "module": snapshots["SRAM Bank"],
        },
        {
            "id": new_id("inst"),
            "name": "U004_NoC",
            "moduleId": snapshots["NoC Fabric"]["id"],
            "x": 5100,
            "y": 5500,
            "width": 3000,
            "height": 1200,
            "color": "#F59E0B",
            "module": snapshots["NoC Fabric"],
        },
    ]
    chip = create_chip(
        user_id,
        ChipContent.model_validate(
            {
                "name": "Demo SoC",
                "description": "Sample 2D floorplan generated by FP Power 2D",
                "width": 12000,
                "height": 8000,
                "grid": 100,
                "backgroundColor": "#F8FAFC",
                "instances": chip_instances,
            }
        ),
        project_id,
    )
    return modules, chip
