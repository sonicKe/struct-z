from __future__ import annotations

import json
import math
import re
import sqlite3
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

from .config import DB_PATH, PROJECT_ID, SCENE_ID, USERS_DIR
from .models import (
    BaseStructure,
    CompositeInstance,
    CompositeStructure,
    ForcePoint,
    ProjectList,
    ProjectMeta,
    ProjectSnapshot,
    ProjectSummary,
    SharedComponent,
    SharedComponentInput,
    StackItem,
    StackScene,
)

USERNAME_PATTERN = re.compile(r"^[A-Za-z][0-9]{8}$")


def utc_now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def new_record_id(prefix: str) -> str:
    return f"{prefix}-{uuid4().hex[:12]}"


def _read_wire_point(raw: str | None) -> dict[str, float] | None:
    if not raw:
        return None
    try:
        value = json.loads(raw)
    except (TypeError, ValueError):
        return None
    return value if isinstance(value, dict) else None


def _write_wire_point(point: object | None) -> str:
    if point is None:
        return ""
    if hasattr(point, "model_dump"):
        payload = point.model_dump()
    elif isinstance(point, dict):
        payload = point
    else:
        return ""
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":"))


def _read_force_points(raw: str | None) -> list[ForcePoint]:
    if not raw:
        return []
    try:
        value = json.loads(raw)
    except (TypeError, ValueError):
        return []
    if not isinstance(value, list):
        return []
    points: list[ForcePoint] = []
    for item in value:
        if not isinstance(item, dict):
            continue
        try:
            points.append(ForcePoint.model_validate(item))
        except ValueError:
            continue
    return points


def _write_force_points(points: list[ForcePoint]) -> str:
    return json.dumps(
        [point.model_dump(mode="json") for point in points],
        ensure_ascii=False,
        separators=(",", ":"),
    )


def scene_id_for_project(project_id: str) -> str:
    return SCENE_ID if project_id == PROJECT_ID else f"{project_id}-scene"


USER_SCHEMA = """
CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS base_structures (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    length REAL NOT NULL CHECK (length > 0),
    width REAL NOT NULL CHECK (width > 0),
    height REAL NOT NULL CHECK (height > 0),
    color TEXT NOT NULL,
    shape_type TEXT NOT NULL DEFAULT 'box',
    wire_start_json TEXT NOT NULL DEFAULT '',
    wire_end_json TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS composite_structures (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS composite_instances (
    id TEXT PRIMARY KEY,
    composite_id TEXT NOT NULL REFERENCES composite_structures(id) ON DELETE CASCADE,
    base_structure_id TEXT NOT NULL REFERENCES base_structures(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    x REAL NOT NULL DEFAULT 0,
    y REAL NOT NULL DEFAULT 0,
    z REAL NOT NULL DEFAULT 0,
    rotation_z REAL NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS stack_scenes (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    auto_stack_z INTEGER NOT NULL DEFAULT 1,
    base_z REAL NOT NULL DEFAULT 0,
    stack_gap REAL NOT NULL DEFAULT 0,
    force_points_json TEXT NOT NULL DEFAULT '[]',
    force_grayscale INTEGER NOT NULL DEFAULT 0,
    force_opacity REAL NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS stack_items (
    id TEXT PRIMARY KEY,
    scene_id TEXT NOT NULL REFERENCES stack_scenes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    source_type TEXT NOT NULL CHECK (source_type IN ('composite', 'base')),
    source_id TEXT NOT NULL,
    x REAL NOT NULL DEFAULT 0,
    y REAL NOT NULL DEFAULT 0,
    z REAL NOT NULL DEFAULT 0,
    rotation_z REAL NOT NULL DEFAULT 0,
    mirror_x INTEGER NOT NULL DEFAULT 0,
    mirror_y INTEGER NOT NULL DEFAULT 0,
    visible INTEGER NOT NULL DEFAULT 1,
    show_dimensions INTEGER NOT NULL DEFAULT 1,
    free_placement INTEGER NOT NULL DEFAULT 0,
    stack_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_base_project ON base_structures(project_id);
CREATE INDEX IF NOT EXISTS idx_composite_project ON composite_structures(project_id);
CREATE INDEX IF NOT EXISTS idx_instance_composite ON composite_instances(composite_id);
CREATE INDEX IF NOT EXISTS idx_stack_scene ON stack_items(scene_id);

CREATE TABLE IF NOT EXISTS workspace_state (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""

CENTRAL_SCHEMA = """

CREATE TABLE IF NOT EXISTS shared_components (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    owner_key TEXT NOT NULL DEFAULT '',
    owner_name TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'base',
    payload_json TEXT NOT NULL DEFAULT '',
    length REAL NOT NULL CHECK (length > 0),
    width REAL NOT NULL CHECK (width > 0),
    height REAL NOT NULL CHECK (height > 0),
    color TEXT NOT NULL,
    shape_type TEXT NOT NULL DEFAULT 'box',
    notes TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS central_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""


def normalize_username(username: str) -> str:
    normalized = str(username or "").strip()
    if not USERNAME_PATTERN.fullmatch(normalized):
        raise ValueError("账号格式必须为 1 位字母加 8 位数字，例如 A12345678")
    return normalized


def user_db_path(username: str) -> Path:
    return USERS_DIR / f"{normalize_username(username)}.db"


def _connect_database(path: Path) -> sqlite3.Connection:
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=20)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


def connect() -> sqlite3.Connection:
    return _connect_database(DB_PATH)


def connect_user(username: str) -> sqlite3.Connection:
    return _connect_database(user_db_path(username))


def delete_user_db(username: str) -> None:
    path = user_db_path(username)
    for suffix in ("", "-wal", "-shm"):
        Path(f"{path}{suffix}").unlink(missing_ok=True)


def _read_active_project_id(conn: sqlite3.Connection) -> str:
    state = conn.execute(
        "SELECT value FROM workspace_state WHERE key = 'active_project_id'"
    ).fetchone()
    if state:
        exists = conn.execute("SELECT id FROM projects WHERE id = ?", (state["value"],)).fetchone()
        if exists:
            return str(state["value"])
    project = conn.execute(
        "SELECT id FROM projects ORDER BY updated_at DESC, rowid DESC LIMIT 1"
    ).fetchone()
    project_id = project["id"] if project else PROJECT_ID
    conn.execute(
        """
        INSERT INTO workspace_state(key, value) VALUES ('active_project_id', ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
        """,
        (project_id,),
    )
    return str(project_id)


def _table_exists(conn: sqlite3.Connection, table: str) -> bool:
    return (
        conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
            (table,),
        ).fetchone()
        is not None
    )


def _apply_user_schema_migrations(conn: sqlite3.Connection) -> None:
    if _table_exists(conn, "stack_scenes"):
        scene_columns = {
            row["name"] for row in conn.execute("PRAGMA table_info(stack_scenes)").fetchall()
        }
        if "force_points_json" not in scene_columns:
            conn.execute(
                "ALTER TABLE stack_scenes ADD COLUMN force_points_json TEXT NOT NULL DEFAULT '[]'"
            )
        scene_migrations = {
            "force_grayscale": "ALTER TABLE stack_scenes ADD COLUMN force_grayscale INTEGER NOT NULL DEFAULT 0",
            "force_opacity": "ALTER TABLE stack_scenes ADD COLUMN force_opacity REAL NOT NULL DEFAULT 1",
        }
        for column, statement in scene_migrations.items():
            if column not in scene_columns:
                conn.execute(statement)
    if _table_exists(conn, "stack_items"):
        stack_columns = {
            row["name"] for row in conn.execute("PRAGMA table_info(stack_items)").fetchall()
        }
        migrations = {
            "mirror_x": "ALTER TABLE stack_items ADD COLUMN mirror_x INTEGER NOT NULL DEFAULT 0",
            "mirror_y": "ALTER TABLE stack_items ADD COLUMN mirror_y INTEGER NOT NULL DEFAULT 0",
            "visible": "ALTER TABLE stack_items ADD COLUMN visible INTEGER NOT NULL DEFAULT 1",
            "show_dimensions": "ALTER TABLE stack_items ADD COLUMN show_dimensions INTEGER NOT NULL DEFAULT 1",
            "free_placement": "ALTER TABLE stack_items ADD COLUMN free_placement INTEGER NOT NULL DEFAULT 0",
        }
        for column, statement in migrations.items():
            if column not in stack_columns:
                conn.execute(statement)
    if _table_exists(conn, "base_structures"):
        base_columns = {
            row["name"] for row in conn.execute("PRAGMA table_info(base_structures)").fetchall()
        }
        base_migrations = {
            "shape_type": "ALTER TABLE base_structures ADD COLUMN shape_type TEXT NOT NULL DEFAULT 'box'",
            "wire_start_json": "ALTER TABLE base_structures ADD COLUMN wire_start_json TEXT NOT NULL DEFAULT ''",
            "wire_end_json": "ALTER TABLE base_structures ADD COLUMN wire_end_json TEXT NOT NULL DEFAULT ''",
        }
        for column, statement in base_migrations.items():
            if column not in base_columns:
                conn.execute(statement)


def _apply_shared_schema_migrations(conn: sqlite3.Connection) -> None:
    shared_columns = {
        row["name"] for row in conn.execute("PRAGMA table_info(shared_components)").fetchall()
    }
    shared_migrations = {
        "owner_key": "ALTER TABLE shared_components ADD COLUMN owner_key TEXT NOT NULL DEFAULT ''",
        "owner_name": "ALTER TABLE shared_components ADD COLUMN owner_name TEXT NOT NULL DEFAULT ''",
        "kind": "ALTER TABLE shared_components ADD COLUMN kind TEXT NOT NULL DEFAULT 'base'",
        "payload_json": "ALTER TABLE shared_components ADD COLUMN payload_json TEXT NOT NULL DEFAULT ''",
    }
    for column, statement in shared_migrations.items():
        if column not in shared_columns:
            conn.execute(statement)


def _seed_default_project(conn: sqlite3.Connection) -> None:
    row = conn.execute("SELECT id FROM projects WHERE id = ?", (PROJECT_ID,)).fetchone()
    if row is None:
        conn.execute(
            "INSERT INTO projects(id, name, updated_at) VALUES (?, ?, ?)",
            (PROJECT_ID, "未命名结构研究", utc_now()),
        )
    scene = conn.execute("SELECT id FROM stack_scenes WHERE id = ?", (SCENE_ID,)).fetchone()
    if scene is None:
        conn.execute(
            """
            INSERT INTO stack_scenes(id, project_id, name, auto_stack_z, base_z, stack_gap)
            VALUES (?, ?, ?, 1, 0, 0)
            """,
            (SCENE_ID, PROJECT_ID, "主堆叠场"),
        )
    state = conn.execute(
        "SELECT value FROM workspace_state WHERE key = 'active_project_id'"
    ).fetchone()
    if state is None:
        conn.execute(
            "INSERT INTO workspace_state(key, value) VALUES ('active_project_id', ?)",
            (PROJECT_ID,),
        )


def get_active_project_id(username: str) -> str:
    with closing(connect_user(username)) as conn:
        return _read_active_project_id(conn)


def set_active_project_id(project_id: str, username: str) -> ProjectSnapshot:
    with closing(connect_user(username)) as conn, conn:
        exists = conn.execute("SELECT id FROM projects WHERE id = ?", (project_id,)).fetchone()
        if exists is None:
            raise ValueError(f"项目不存在：{project_id}")
        conn.execute(
            """
            INSERT INTO workspace_state(key, value) VALUES ('active_project_id', ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
            """,
            (project_id,),
        )
    return load_snapshot(username, project_id)


def init_db() -> None:
    with closing(connect()) as conn, conn:
        conn.executescript(CENTRAL_SCHEMA)
        _apply_shared_schema_migrations(conn)
        if _table_exists(conn, "projects"):
            conn.executescript(USER_SCHEMA)
            _apply_user_schema_migrations(conn)


def init_user_db(username: str, *, seed_default: bool = True) -> None:
    with closing(connect_user(username)) as conn, conn:
        conn.executescript(USER_SCHEMA)
        _apply_user_schema_migrations(conn)
        if seed_default:
            _seed_default_project(conn)


def load_snapshot(username: str, project_id: str | None = None) -> ProjectSnapshot:
    with closing(connect_user(username)) as conn:
        return _load_snapshot_from_conn(conn, project_id)


def _load_snapshot_from_conn(
    conn: sqlite3.Connection,
    project_id: str | None = None,
) -> ProjectSnapshot:
    target_project_id = project_id or _read_active_project_id(conn)
    project_row = conn.execute(
        "SELECT id, name, updated_at FROM projects WHERE id = ?", (target_project_id,)
    ).fetchone()
    if project_row is None:
        raise ValueError(f"项目不存在：{target_project_id}")

    base_rows = conn.execute(
        "SELECT * FROM base_structures WHERE project_id = ? ORDER BY sort_order, rowid",
        (target_project_id,),
    ).fetchall()
    composite_rows = conn.execute(
        "SELECT * FROM composite_structures WHERE project_id = ? ORDER BY sort_order, rowid",
        (target_project_id,),
    ).fetchall()
    instance_rows = conn.execute(
        """
        SELECT ci.*
        FROM composite_instances ci
        JOIN composite_structures cs ON cs.id = ci.composite_id
        WHERE cs.project_id = ?
        ORDER BY ci.composite_id, ci.sort_order, ci.rowid
        """,
        (target_project_id,),
    ).fetchall()
    scene_row = conn.execute(
        "SELECT * FROM stack_scenes WHERE project_id = ? ORDER BY rowid LIMIT 1",
        (target_project_id,),
    ).fetchone()
    if scene_row is None:
        scene_row = {
            "id": SCENE_ID,
            "name": "主堆叠场",
            "auto_stack_z": 1,
            "base_z": 0,
            "stack_gap": 0,
            "force_points_json": "[]",
            "force_grayscale": 0,
            "force_opacity": 1,
        }
    item_rows = conn.execute(
        "SELECT * FROM stack_items WHERE scene_id = ? ORDER BY stack_order, rowid",
        (scene_row["id"],),
    ).fetchall()

    instances_by_composite: dict[str, list[CompositeInstance]] = {}
    for row in instance_rows:
        instances_by_composite.setdefault(row["composite_id"], []).append(
            CompositeInstance(
                id=row["id"],
                name=row["name"],
                baseStructureId=row["base_structure_id"],
                x=row["x"],
                y=row["y"],
                z=row["z"],
                rotationZ=row["rotation_z"],
                sortOrder=row["sort_order"],
            )
        )

    return ProjectSnapshot(
        schemaVersion=1,
        project=ProjectMeta(
            id=project_row["id"],
            name=project_row["name"],
            updatedAt=project_row["updated_at"],
        ),
        baseStructures=[
            BaseStructure(
                id=row["id"],
                name=row["name"],
                length=row["length"],
                width=row["width"],
                height=row["height"],
                color=row["color"],
                shapeType=row["shape_type"],
                wireStart=_read_wire_point(row["wire_start_json"]),
                wireEnd=_read_wire_point(row["wire_end_json"]),
                notes=row["notes"],
                sortOrder=row["sort_order"],
            )
            for row in base_rows
        ],
        compositeStructures=[
            CompositeStructure(
                id=row["id"],
                name=row["name"],
                description=row["description"],
                sortOrder=row["sort_order"],
                instances=instances_by_composite.get(row["id"], []),
            )
            for row in composite_rows
        ],
        stackScene=StackScene(
            id=scene_row["id"],
            name=scene_row["name"],
            autoStackZ=bool(scene_row["auto_stack_z"]),
            baseZ=scene_row["base_z"],
            stackGap=scene_row["stack_gap"],
            forcePoints=_read_force_points(scene_row["force_points_json"]),
            forceGrayscale=bool(scene_row["force_grayscale"]),
            forceOpacity=scene_row["force_opacity"],
            items=[
                StackItem(
                    id=row["id"],
                    name=row["name"],
                    sourceType=row["source_type"],
                    sourceId=row["source_id"],
                    x=row["x"],
                    y=row["y"],
                    z=row["z"],
                    rotationZ=row["rotation_z"],
                    mirrorX=bool(row["mirror_x"]),
                    mirrorY=bool(row["mirror_y"]),
                    visible=bool(row["visible"]),
                    showDimensions=bool(row["show_dimensions"]),
                    freePlacement=bool(row["free_placement"]),
                    stackOrder=row["stack_order"],
                )
                for row in item_rows
            ],
        ),
    )


def save_snapshot(
    snapshot: ProjectSnapshot,
    username: str,
    project_id: str | None = None,
) -> ProjectSnapshot:
    target_project_id = project_id or get_active_project_id(username)
    target_scene_id = scene_id_for_project(target_project_id)
    snapshot.schemaVersion = 1
    snapshot.project.id = target_project_id
    snapshot.stackScene.id = target_scene_id
    snapshot.project.updatedAt = utc_now()

    with closing(connect_user(username)) as conn, conn:
        conn.execute(
            "DELETE FROM stack_items WHERE scene_id IN "
            "(SELECT id FROM stack_scenes WHERE project_id = ?)",
            (target_project_id,),
        )
        conn.execute("DELETE FROM stack_scenes WHERE project_id = ?", (target_project_id,))
        conn.execute(
            "DELETE FROM composite_instances WHERE composite_id IN "
            "(SELECT id FROM composite_structures WHERE project_id = ?)",
            (target_project_id,),
        )
        conn.execute(
            "DELETE FROM composite_structures WHERE project_id = ?", (target_project_id,)
        )
        conn.execute("DELETE FROM base_structures WHERE project_id = ?", (target_project_id,))

        conn.execute(
            """
            INSERT INTO projects(id, name, updated_at) VALUES (?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                updated_at = excluded.updated_at
            """,
            (target_project_id, snapshot.project.name, snapshot.project.updatedAt),
        )

        for base in sorted(snapshot.baseStructures, key=lambda item: item.sortOrder):
            conn.execute(
                """
                INSERT INTO base_structures
                    (id, project_id, name, length, width, height, color, shape_type,
                     wire_start_json, wire_end_json, notes, sort_order)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    base.id,
                    target_project_id,
                    base.name,
                    base.length,
                    base.width,
                    base.height,
                    base.color,
                    base.shapeType,
                    _write_wire_point(base.wireStart),
                    _write_wire_point(base.wireEnd),
                    base.notes,
                    base.sortOrder,
                ),
            )

        for composite in sorted(snapshot.compositeStructures, key=lambda item: item.sortOrder):
            conn.execute(
                """
                INSERT INTO composite_structures
                    (id, project_id, name, description, sort_order)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    composite.id,
                    target_project_id,
                    composite.name,
                    composite.description,
                    composite.sortOrder,
                ),
            )
            for instance in sorted(composite.instances, key=lambda item: item.sortOrder):
                conn.execute(
                    """
                    INSERT INTO composite_instances
                        (id, composite_id, base_structure_id, name, x, y, z, rotation_z, sort_order)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        instance.id,
                        composite.id,
                        instance.baseStructureId,
                        instance.name,
                        instance.x,
                        instance.y,
                        instance.z,
                        instance.rotationZ,
                        instance.sortOrder,
                    ),
                )

        conn.execute(
            """
            INSERT INTO stack_scenes
                (id, project_id, name, auto_stack_z, base_z, stack_gap,
                 force_points_json, force_grayscale, force_opacity)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                target_scene_id,
                target_project_id,
                snapshot.stackScene.name,
                int(snapshot.stackScene.autoStackZ),
                snapshot.stackScene.baseZ,
                snapshot.stackScene.stackGap,
                _write_force_points(snapshot.stackScene.forcePoints),
                int(snapshot.stackScene.forceGrayscale),
                snapshot.stackScene.forceOpacity,
            ),
        )
        for item in sorted(snapshot.stackScene.items, key=lambda item: item.stackOrder):
            conn.execute(
                """
                INSERT INTO stack_items
                    (id, scene_id, name, source_type, source_id, x, y, z, rotation_z,
                     mirror_x, mirror_y, visible, show_dimensions, free_placement, stack_order)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    item.id,
                    target_scene_id,
                    item.name,
                    item.sourceType,
                    item.sourceId,
                    item.x,
                    item.y,
                    item.z,
                    item.rotationZ,
                    int(item.mirrorX),
                    int(item.mirrorY),
                    int(item.visible),
                    int(item.showDimensions),
                    int(item.freePlacement),
                    item.stackOrder,
                ),
            )

    return load_snapshot(username, target_project_id)


def remap_snapshot_ids(snapshot: ProjectSnapshot) -> ProjectSnapshot:
    clone = snapshot.model_copy(deep=True)
    base_ids = {base.id: new_record_id("base") for base in clone.baseStructures}
    composite_ids = {
        composite.id: new_record_id("composite") for composite in clone.compositeStructures
    }
    instance_ids = {
        instance.id: new_record_id("instance")
        for composite in clone.compositeStructures
        for instance in composite.instances
    }
    stack_ids = {item.id: new_record_id("stack") for item in clone.stackScene.items}
    force_ids = {
        point.id: new_record_id("force") for point in clone.stackScene.forcePoints
    }

    for base in clone.baseStructures:
        base.id = base_ids[base.id]
    for composite in clone.compositeStructures:
        composite.id = composite_ids[composite.id]
        for instance in composite.instances:
            instance.id = instance_ids[instance.id]
            instance.baseStructureId = base_ids[instance.baseStructureId]
    for item in clone.stackScene.items:
        item.id = stack_ids[item.id]
        source_ids = composite_ids if item.sourceType == "composite" else base_ids
        item.sourceId = source_ids[item.sourceId]
    for point in clone.stackScene.forcePoints:
        point.id = force_ids[point.id]
    return clone


def list_projects(username: str) -> ProjectList:
    with closing(connect_user(username)) as conn:
        active_project_id = _read_active_project_id(conn)
        rows = conn.execute(
            """
            SELECT p.id, p.name, p.updated_at,
                (SELECT COUNT(*) FROM base_structures b WHERE b.project_id = p.id) AS base_count,
                (SELECT COUNT(*) FROM composite_structures c WHERE c.project_id = p.id)
                    AS composite_count,
                (
                    SELECT COUNT(*) FROM stack_items si
                    JOIN stack_scenes ss ON ss.id = si.scene_id
                    WHERE ss.project_id = p.id
                ) AS stack_count
            FROM projects p
            ORDER BY p.updated_at DESC, p.rowid DESC
            """
        ).fetchall()
    return ProjectList(
        activeProjectId=active_project_id,
        projects=[
            ProjectSummary(
                id=row["id"],
                name=row["name"],
                updatedAt=row["updated_at"],
                baseCount=row["base_count"],
                compositeCount=row["composite_count"],
                stackCount=row["stack_count"],
            )
            for row in rows
        ],
    )


def create_project(
    name: str,
    username: str,
    source: ProjectSnapshot | None = None,
) -> ProjectSnapshot:
    project_id = new_record_id("project")
    snapshot = source.model_copy(deep=True) if source else ProjectSnapshot(
        project=ProjectMeta(name=name),
        stackScene=StackScene(),
    )
    snapshot = remap_snapshot_ids(snapshot)
    snapshot.project.name = name
    save_snapshot(snapshot, username, project_id)
    return set_active_project_id(project_id, username)


def duplicate_active_project(name: str, username: str) -> ProjectSnapshot:
    return create_project(name, username, load_snapshot(username))


_LEGACY_PROJECT_TABLES = (
    "projects",
    "base_structures",
    "composite_structures",
    "composite_instances",
    "stack_scenes",
    "stack_items",
    "workspace_state",
)


def _user_workspace_is_empty(conn: sqlite3.Connection) -> bool:
    if not _table_exists(conn, "projects"):
        return True
    projects = conn.execute("SELECT id FROM projects").fetchall()
    if not projects:
        return True
    if len(projects) != 1 or projects[0]["id"] != PROJECT_ID:
        return False
    for table in ("base_structures", "composite_structures", "stack_items"):
        count = conn.execute(f"SELECT COUNT(*) AS count FROM {table}").fetchone()["count"]
        if count:
            return False
    return True


def _migrate_legacy_workspace(admin_username: str) -> bool:
    with closing(connect_user(admin_username)) as target, target:
        target.executescript(USER_SCHEMA)
        _apply_user_schema_migrations(target)
        if not _user_workspace_is_empty(target):
            return True

        target.commit()
        target.execute("ATTACH DATABASE ? AS legacy", (str(DB_PATH),))
        available = {
            row["name"]
            for row in target.execute(
                "SELECT name FROM legacy.sqlite_master WHERE type = 'table'"
            ).fetchall()
        }
        if not set(_LEGACY_PROJECT_TABLES).issubset(available):
            return False
        legacy_count = target.execute(
            "SELECT COUNT(*) AS count FROM legacy.projects"
        ).fetchone()["count"]
        if not legacy_count:
            return False

        for table in (
            "stack_items",
            "stack_scenes",
            "composite_instances",
            "composite_structures",
            "base_structures",
            "projects",
            "workspace_state",
        ):
            target.execute(f"DELETE FROM {table}")

        target.execute(
            "INSERT INTO projects(id, name, updated_at) "
            "SELECT id, name, updated_at FROM legacy.projects"
        )
        target.execute(
            "INSERT INTO base_structures"
            "(id, project_id, name, length, width, height, color, shape_type, notes, sort_order) "
            "SELECT id, project_id, name, length, width, height, color, shape_type, notes, sort_order "
            "FROM legacy.base_structures"
        )
        target.execute(
            "INSERT INTO composite_structures"
            "(id, project_id, name, description, sort_order) "
            "SELECT id, project_id, name, description, sort_order "
            "FROM legacy.composite_structures"
        )
        target.execute(
            "INSERT INTO composite_instances"
            "(id, composite_id, base_structure_id, name, x, y, z, rotation_z, sort_order) "
            "SELECT id, composite_id, base_structure_id, name, x, y, z, rotation_z, sort_order "
            "FROM legacy.composite_instances"
        )
        target.execute(
            "INSERT INTO stack_scenes"
            "(id, project_id, name, auto_stack_z, base_z, stack_gap) "
            "SELECT id, project_id, name, auto_stack_z, base_z, stack_gap "
            "FROM legacy.stack_scenes"
        )
        target.execute(
            "INSERT INTO stack_items"
            "(id, scene_id, name, source_type, source_id, x, y, z, rotation_z, "
            "mirror_x, mirror_y, visible, show_dimensions, stack_order) "
            "SELECT id, scene_id, name, source_type, source_id, x, y, z, rotation_z, "
            "mirror_x, mirror_y, visible, show_dimensions, stack_order "
            "FROM legacy.stack_items"
        )
        target.execute(
            "INSERT INTO workspace_state(key, value) "
            "SELECT key, value FROM legacy.workspace_state"
        )
    return True


def initialize_user_databases() -> None:
    with closing(connect()) as central:
        if not _table_exists(central, "user_accounts"):
            return
        accounts = [
            row["username"]
            for row in central.execute(
                "SELECT username FROM user_accounts ORDER BY created_at, rowid"
            ).fetchall()
        ]
        admin = central.execute(
            "SELECT username FROM user_accounts "
            "WHERE role = 'admin' ORDER BY created_at, rowid LIMIT 1"
        ).fetchone()
        migrated = central.execute(
            "SELECT value FROM central_meta WHERE key = 'legacy_projects_migrated'"
        ).fetchone()
        has_legacy_projects = (
            _table_exists(central, "projects")
            and central.execute("SELECT COUNT(*) AS count FROM projects").fetchone()["count"] > 0
        )

    if admin and not migrated and has_legacy_projects:
        if _migrate_legacy_workspace(admin["username"]):
            with closing(connect()) as central, central:
                central.execute(
                    "INSERT INTO central_meta(key, value) "
                    "VALUES ('legacy_projects_migrated', '1') "
                    "ON CONFLICT(key) DO UPDATE SET value = excluded.value"
                )

    for username in accounts:
        init_user_db(username)


def _base_local_bounds(
    base: BaseStructure,
) -> tuple[float, float, float, float, float, float]:
    if base.shapeType != "wirebond":
        return (
            -float(base.length) / 2,
            -float(base.width) / 2,
            0.0,
            float(base.length) / 2,
            float(base.width) / 2,
            float(base.height),
        )

    length = max(0.001, float(base.length))
    diameter = max(0.001, float(base.width))
    radius = diameter / 2
    explicit_endpoints = base.wireStart is not None and base.wireEnd is not None
    rise = max(
        0.0,
        float(base.height) - (0.0 if explicit_endpoints else diameter),
    )
    if explicit_endpoints:
        start = (base.wireStart.x, base.wireStart.y, base.wireStart.z)
        end = (base.wireEnd.x, base.wireEnd.y, base.wireEnd.z)
    else:
        start = (-max(0.0, length / 2 - radius), 0.0, 0.0)
        end = (max(0.0, length / 2 - radius), 0.0, 0.0)

    control_z = []
    for t, lift in ((0.0, 0.0), (0.25, 0.76), (0.5, 1.0), (0.75, 0.76), (1.0, 0.0)):
        control_z.append(start[2] + (end[2] - start[2]) * t + radius + rise * lift)
    return (
        min(start[0], end[0]) - radius,
        min(start[1], end[1]) - radius,
        min(start[2], end[2]),
        max(start[0], end[0]) + radius,
        max(start[1], end[1]) + radius,
        max(control_z) + radius,
    )


def _transform_local_bounds(
    bounds: tuple[float, float, float, float, float, float],
    x: float,
    y: float,
    z: float,
    rotation_z: float,
) -> tuple[float, float, float, float, float, float]:
    min_x, min_y, min_z, max_x, max_y, max_z = bounds
    angle = math.radians(float(rotation_z) or 0)
    cos = math.cos(angle)
    sin = math.sin(angle)
    world_x: list[float] = []
    world_y: list[float] = []
    for local_x in (min_x, max_x):
        for local_y in (min_y, max_y):
            world_x.append(x + local_x * cos - local_y * sin)
            world_y.append(y + local_x * sin + local_y * cos)
    return (
        min(world_x),
        min(world_y),
        z + min_z,
        max(world_x),
        max(world_y),
        z + max_z,
    )


def _shared_composite_bounds(
    composite: CompositeStructure,
    bases: list[BaseStructure],
) -> tuple[float, float, float, float, float, float, str]:
    base_by_id = {base.id: base for base in bases}
    min_x = math.inf
    max_x = -math.inf
    min_y = math.inf
    max_y = -math.inf
    min_z = math.inf
    max_z = -math.inf

    for instance in composite.instances:
        base = base_by_id[instance.baseStructureId]
        bounds = _transform_local_bounds(
            _base_local_bounds(base),
            float(instance.x),
            float(instance.y),
            float(instance.z),
            float(instance.rotationZ),
        )
        min_x = min(min_x, bounds[0])
        min_y = min(min_y, bounds[1])
        min_z = min(min_z, bounds[2])
        max_x = max(max_x, bounds[3])
        max_y = max(max_y, bounds[4])
        max_z = max(max_z, bounds[5])

    first_base = base_by_id[composite.instances[0].baseStructureId]
    return min_x, min_y, min_z, max_x, max_y, max_z, first_base.color


def _shared_composite_summary(
    composite: CompositeStructure,
    bases: list[BaseStructure],
) -> tuple[float, float, float, str]:
    min_x, min_y, min_z, max_x, max_y, max_z, color = _shared_composite_bounds(
        composite,
        bases,
    )
    return max_x - min_x, max_y - min_y, max_z - min_z, color


def _shared_stack_summary(
    scene: StackScene,
    bases: list[BaseStructure],
    composites: list[CompositeStructure],
) -> tuple[float, float, float, str]:
    base_by_id = {base.id: base for base in bases}
    composite_by_id = {composite.id: composite for composite in composites}
    min_x = math.inf
    max_x = -math.inf
    min_y = math.inf
    max_y = -math.inf
    min_z = math.inf
    max_z = -math.inf
    color = "#8C8C82"

    for index, item in enumerate(scene.items):
        if item.sourceType == "base":
            base = base_by_id[item.sourceId]
            (
                source_min_x,
                source_min_y,
                source_min_z,
                source_max_x,
                source_max_y,
                source_max_z,
            ) = _base_local_bounds(base)
            item_color = base.color
        else:
            composite = composite_by_id[item.sourceId]
            (
                source_min_x,
                source_min_y,
                source_min_z,
                source_max_x,
                source_max_y,
                source_max_z,
                item_color,
            ) = _shared_composite_bounds(composite, bases)

        angle = math.radians(float(item.rotationZ) or 0)
        cos = abs(math.cos(angle))
        sin = abs(math.sin(angle))
        source_width = source_max_x - source_min_x
        source_depth = source_max_y - source_min_y
        extent_x = cos * source_width + sin * source_depth
        extent_y = sin * source_width + cos * source_depth
        min_x = min(min_x, item.x - extent_x / 2)
        max_x = max(max_x, item.x + extent_x / 2)
        min_y = min(min_y, item.y - extent_y / 2)
        max_y = max(max_y, item.y + extent_y / 2)
        min_z = min(min_z, item.z)
        max_z = max(max_z, item.z + source_max_z - source_min_z)
        if index == 0:
            color = item_color

    return max_x - min_x, max_y - min_y, max_z - min_z, color


def _shared_component_from_row(row: sqlite3.Row, username: str) -> SharedComponent:
    row_owner = row["owner_key"] or ""
    kind = row["kind"] or "base"
    common = {
        "id": row["id"],
        "name": row["name"],
        "ownerName": row["owner_name"] or "",
        "editable": not row_owner or row_owner == username,
        "length": row["length"],
        "width": row["width"],
        "height": row["height"],
        "color": row["color"],
        "notes": row["notes"],
        "updatedAt": row["updated_at"],
    }
    if kind == "composite":
        payload = json.loads(row["payload_json"] or "{}")
        bases = [
            BaseStructure.model_validate(item)
            for item in payload.get("baseStructures", [])
        ]
        composite_data = payload.get("compositeStructure")
        composite = (
            CompositeStructure.model_validate(composite_data)
            if composite_data is not None
            else None
        )
        return SharedComponent(
            kind="composite",
            shapeType="box",
            baseStructures=bases,
            compositeStructure=composite,
            **common,
        )
    if kind == "stack":
        payload = json.loads(row["payload_json"] or "{}")
        bases = [
            BaseStructure.model_validate(item)
            for item in payload.get("baseStructures", [])
        ]
        composites = [
            CompositeStructure.model_validate(item)
            for item in payload.get("compositeStructures", [])
        ]
        stack_data = payload.get("stackScene")
        scene = StackScene.model_validate(stack_data) if stack_data is not None else None
        return SharedComponent(
            kind="stack",
            shapeType="box",
            baseStructures=bases,
            compositeStructure=None,
            compositeStructures=composites,
            stackScene=scene,
            **common,
        )
    payload = json.loads(row["payload_json"] or "{}")
    return SharedComponent(
        kind="base",
        shapeType=row["shape_type"],
        wireStart=payload.get("wireStart"),
        wireEnd=payload.get("wireEnd"),
        baseStructures=[],
        compositeStructure=None,
        compositeStructures=[],
        stackScene=None,
        **common,
    )


def list_shared_components(username: str = "") -> list[SharedComponent]:
    with closing(connect()) as conn:
        rows = conn.execute(
            "SELECT * FROM shared_components ORDER BY updated_at DESC, rowid DESC"
        ).fetchall()
    return [_shared_component_from_row(row, username) for row in rows]


def upsert_shared_component(
    data: SharedComponentInput,
    username: str = "",
) -> SharedComponent:
    username = (username or "").strip()
    if not username:
        raise ValueError("\u7f3a\u5c11\u4e0a\u4f20\u8005\u6807\u8bc6\uff0c\u65e0\u6cd5\u5199\u5165\u5171\u4eab\u5e93")
    normalized_composite: CompositeStructure | None = None
    normalized_composites: list[CompositeStructure] = []
    shared_bases: list[BaseStructure] = []
    shared_scene: StackScene | None = None
    payload_json = ""
    if data.kind == "base":
        if data.length is None or data.width is None or data.height is None or data.color is None:
            raise ValueError("\u57fa\u7840\u6784\u4ef6\u5171\u4eab\u7f3a\u5c11\u5c3a\u5bf8\u6216\u989c\u8272")
        length = data.length
        width = data.width
        height = data.height
        color = data.color
        shape_type = data.shapeType
        notes = data.notes
        if data.wireStart is not None and data.wireEnd is not None:
            payload_json = json.dumps(
                {
                    "wireStart": data.wireStart.model_dump(mode="json"),
                    "wireEnd": data.wireEnd.model_dump(mode="json"),
                },
                ensure_ascii=False,
                separators=(",", ":"),
            )
    elif data.kind == "composite":
        if data.compositeStructure is None:
            raise ValueError("\u7ec4\u5408\u7ed3\u6784\u5171\u4eab\u7f3a\u5c11\u6570\u636e")
        shared_bases = [
            base.model_copy(update={"sortOrder": 0}) for base in data.baseStructures
        ]
        normalized_composite = data.compositeStructure.model_copy(
            update={
                "name": data.name,
                "description": data.notes.strip() or data.compositeStructure.description,
                "sortOrder": 0,
            }
        )
        length, width, height, color = _shared_composite_summary(
            normalized_composite,
            shared_bases,
        )
        shape_type = "box"
        notes = normalized_composite.description
        payload_json = json.dumps(
            {
                "baseStructures": [
                    base.model_dump(mode="json") for base in shared_bases
                ],
                "compositeStructure": normalized_composite.model_dump(mode="json"),
            },
            ensure_ascii=False,
            separators=(",", ":"),
        )
    else:
        if data.stackScene is None:
            raise ValueError("\u5806\u53e0\u5171\u4eab\u7f3a\u5c11\u6570\u636e")
        shared_bases = [
            base.model_copy(update={"sortOrder": 0}) for base in data.baseStructures
        ]
        normalized_composites = [
            composite.model_copy(update={"sortOrder": 0})
            for composite in data.compositeStructures
        ]
        shared_scene = data.stackScene.model_copy(
            update={
                "name": data.stackScene.name or data.name,
                "items": [
                    item.model_copy(update={"stackOrder": index})
                    for index, item in enumerate(data.stackScene.items)
                ],
            }
        )
        length, width, height, color = _shared_stack_summary(
            shared_scene,
            shared_bases,
            normalized_composites,
        )
        shape_type = "box"
        notes = data.notes
        payload_json = json.dumps(
            {
                "baseStructures": [
                    base.model_dump(mode="json") for base in shared_bases
                ],
                "compositeStructures": [
                    composite.model_dump(mode="json")
                    for composite in normalized_composites
                ],
                "stackScene": shared_scene.model_dump(mode="json"),
            },
            ensure_ascii=False,
            separators=(",", ":"),
        )

    now = utc_now()
    with closing(connect()) as conn, conn:
        existing = conn.execute(
            "SELECT id, owner_key, owner_name, kind FROM shared_components WHERE name = ? COLLATE NOCASE",
            (data.name,),
        ).fetchone()
        if existing and existing["owner_key"] and existing["owner_key"] != username:
            raise PermissionError("\u53ea\u6709\u4e0a\u4f20\u8005\u53ef\u4ee5\u4fee\u6539\u8fd9\u4e2a\u5171\u4eab\u6784\u4ef6")
        if existing and (existing["kind"] or "base") != data.kind:
            raise ValueError("\u540c\u540d\u5171\u4eab\u6761\u76ee\u5df2\u5b58\u5728\uff0c\u4e14\u7c7b\u578b\u4e0d\u540c")
        component_id = existing["id"] if existing else new_record_id("shared")
        conn.execute(
            """
            INSERT INTO shared_components
                (id, name, owner_key, owner_name, kind, payload_json, length, width,
                 height, color, shape_type, notes, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                owner_key = excluded.owner_key,
                owner_name = excluded.owner_name,
                kind = excluded.kind,
                payload_json = excluded.payload_json,
                length = excluded.length,
                width = excluded.width,
                height = excluded.height,
                color = excluded.color,
                shape_type = excluded.shape_type,
                notes = excluded.notes,
                updated_at = excluded.updated_at
            """,
            (
                component_id,
                data.name,
                username,
                username,
                data.kind,
                payload_json,
                length,
                width,
                height,
                color,
                shape_type,
                notes,
                now,
            ),
        )
        row = conn.execute(
            "SELECT * FROM shared_components WHERE id = ?",
            (component_id,),
        ).fetchone()
    if row is None:
        raise LookupError("\u5171\u4eab\u6784\u4ef6\u5199\u5165\u540e\u65e0\u6cd5\u8bfb\u53d6")
    return _shared_component_from_row(row, username)


def delete_shared_component(component_id: str, username: str = "") -> None:
    username = (username or "").strip()
    if not username:
        raise ValueError("\u7f3a\u5c11\u4e0a\u4f20\u8005\u6807\u8bc6\uff0c\u65e0\u6cd5\u4fee\u6539\u5171\u4eab\u5e93")
    with closing(connect()) as conn, conn:
        existing = conn.execute(
            "SELECT owner_key FROM shared_components WHERE id = ?",
            (component_id,),
        ).fetchone()
        if existing is None:
            raise LookupError("\u5171\u4eab\u6784\u4ef6\u4e0d\u5b58\u5728")
        if existing["owner_key"] and existing["owner_key"] != username:
            raise PermissionError("\u53ea\u6709\u4e0a\u4f20\u8005\u53ef\u4ee5\u5220\u9664\u8fd9\u4e2a\u5171\u4eab\u6784\u4ef6")
        conn.execute("DELETE FROM shared_components WHERE id = ?", (component_id,))
