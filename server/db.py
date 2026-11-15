from __future__ import annotations

import sqlite3
from contextlib import closing
from datetime import UTC, datetime
from uuid import uuid4

from .config import DB_PATH, PROJECT_ID, SCENE_ID
from .models import (
    BaseStructure,
    CompositeInstance,
    CompositeStructure,
    ProjectList,
    ProjectMeta,
    ProjectSnapshot,
    ProjectSummary,
    SharedComponent,
    SharedComponentInput,
    StackItem,
    StackScene,
)


def utc_now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def new_record_id(prefix: str) -> str:
    return f"{prefix}-{uuid4().hex[:12]}"


def scene_id_for_project(project_id: str) -> str:
    return SCENE_ID if project_id == PROJECT_ID else f"{project_id}-scene"


SCHEMA = """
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
    stack_gap REAL NOT NULL DEFAULT 0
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

CREATE TABLE IF NOT EXISTS shared_components (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    owner_key TEXT NOT NULL DEFAULT '',
    owner_name TEXT NOT NULL DEFAULT '',
    length REAL NOT NULL CHECK (length > 0),
    width REAL NOT NULL CHECK (width > 0),
    height REAL NOT NULL CHECK (height > 0),
    color TEXT NOT NULL,
    shape_type TEXT NOT NULL DEFAULT 'box',
    notes TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
);
"""


def connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=20)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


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


def get_active_project_id() -> str:
    with closing(connect()) as conn:
        return _read_active_project_id(conn)


def set_active_project_id(project_id: str) -> ProjectSnapshot:
    with closing(connect()) as conn, conn:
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
    return load_snapshot(project_id)


def init_db() -> None:
    with closing(connect()) as conn, conn:
        conn.executescript(SCHEMA)
        stack_columns = {
            row["name"] for row in conn.execute("PRAGMA table_info(stack_items)").fetchall()
        }
        migrations = {
            "mirror_x": "ALTER TABLE stack_items ADD COLUMN mirror_x INTEGER NOT NULL DEFAULT 0",
            "mirror_y": "ALTER TABLE stack_items ADD COLUMN mirror_y INTEGER NOT NULL DEFAULT 0",
            "visible": "ALTER TABLE stack_items ADD COLUMN visible INTEGER NOT NULL DEFAULT 1",
            "show_dimensions": "ALTER TABLE stack_items ADD COLUMN show_dimensions INTEGER NOT NULL DEFAULT 1",
        }
        for column, statement in migrations.items():
            if column not in stack_columns:
                conn.execute(statement)
        base_columns = {
            row["name"] for row in conn.execute("PRAGMA table_info(base_structures)").fetchall()
        }
        if "shape_type" not in base_columns:
            conn.execute(
                "ALTER TABLE base_structures ADD COLUMN shape_type TEXT NOT NULL DEFAULT 'box'"
            )
        shared_columns = {
            row["name"] for row in conn.execute("PRAGMA table_info(shared_components)").fetchall()
        }
        shared_migrations = {
            "owner_key": "ALTER TABLE shared_components ADD COLUMN owner_key TEXT NOT NULL DEFAULT ''",
            "owner_name": "ALTER TABLE shared_components ADD COLUMN owner_name TEXT NOT NULL DEFAULT ''",
        }
        for column, statement in shared_migrations.items():
            if column not in shared_columns:
                conn.execute(statement)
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


def load_snapshot(project_id: str | None = None) -> ProjectSnapshot:
    with closing(connect()) as conn:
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
                    stackOrder=row["stack_order"],
                )
                for row in item_rows
            ],
        ),
    )


def save_snapshot(
    snapshot: ProjectSnapshot, project_id: str | None = None
) -> ProjectSnapshot:
    target_project_id = project_id or get_active_project_id()
    target_scene_id = scene_id_for_project(target_project_id)
    snapshot.schemaVersion = 1
    snapshot.project.id = target_project_id
    snapshot.stackScene.id = target_scene_id
    snapshot.project.updatedAt = utc_now()

    with closing(connect()) as conn, conn:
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
                    (id, project_id, name, length, width, height, color, shape_type, notes, sort_order)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
            INSERT INTO stack_scenes(id, project_id, name, auto_stack_z, base_z, stack_gap)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                target_scene_id,
                target_project_id,
                snapshot.stackScene.name,
                int(snapshot.stackScene.autoStackZ),
                snapshot.stackScene.baseZ,
                snapshot.stackScene.stackGap,
            ),
        )
        for item in sorted(snapshot.stackScene.items, key=lambda item: item.stackOrder):
            conn.execute(
                """
                INSERT INTO stack_items
                    (id, scene_id, name, source_type, source_id, x, y, z, rotation_z,
                     mirror_x, mirror_y, visible, show_dimensions, stack_order)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                    item.stackOrder,
                ),
            )

    return load_snapshot(target_project_id)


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
    return clone


def list_projects() -> ProjectList:
    with closing(connect()) as conn:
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
    name: str, source: ProjectSnapshot | None = None
) -> ProjectSnapshot:
    project_id = new_record_id("project")
    snapshot = source.model_copy(deep=True) if source else ProjectSnapshot(
        project=ProjectMeta(name=name),
        stackScene=StackScene(),
    )
    snapshot = remap_snapshot_ids(snapshot)
    snapshot.project.name = name
    save_snapshot(snapshot, project_id)
    return set_active_project_id(project_id)


def duplicate_active_project(name: str) -> ProjectSnapshot:
    return create_project(name, load_snapshot())


def _shared_component_from_row(row: sqlite3.Row, owner_key: str) -> SharedComponent:
    row_owner = row["owner_key"] or ""
    return SharedComponent(
        id=row["id"],
        name=row["name"],
        ownerName=row["owner_name"] or "",
        editable=not row_owner or row_owner == owner_key,
        length=row["length"],
        width=row["width"],
        height=row["height"],
        color=row["color"],
        shapeType=row["shape_type"],
        notes=row["notes"],
        updatedAt=row["updated_at"],
    )


def list_shared_components(owner_key: str = "") -> list[SharedComponent]:
    with closing(connect()) as conn:
        rows = conn.execute(
            "SELECT * FROM shared_components ORDER BY updated_at DESC, rowid DESC"
        ).fetchall()
    return [_shared_component_from_row(row, owner_key) for row in rows]


def upsert_shared_component(
    data: SharedComponentInput,
    owner_key: str = "",
    owner_name: str = "",
) -> SharedComponent:
    owner_key = (owner_key or "").strip()
    if not owner_key:
        raise ValueError("\u7f3a\u5c11\u4e0a\u4f20\u8005\u6807\u8bc6\uff0c\u65e0\u6cd5\u5199\u5165\u5171\u4eab\u5e93")
    now = utc_now()
    with closing(connect()) as conn, conn:
        existing = conn.execute(
            "SELECT id, owner_key, owner_name FROM shared_components WHERE name = ? COLLATE NOCASE",
            (data.name,),
        ).fetchone()
        if existing and existing["owner_key"] and existing["owner_key"] != owner_key:
            raise PermissionError("\u53ea\u6709\u4e0a\u4f20\u8005\u53ef\u4ee5\u4fee\u6539\u8fd9\u4e2a\u5171\u4eab\u6784\u4ef6")
        component_id = existing["id"] if existing else new_record_id("shared")
        display_name = owner_name.strip() or data.ownerName.strip() or (
            existing["owner_name"] if existing else ""
        ) or "\u533f\u540d\u7528\u6237"
        conn.execute(
            """
            INSERT INTO shared_components
                (id, name, owner_key, owner_name, length, width, height, color, shape_type, notes, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                owner_key = excluded.owner_key,
                owner_name = excluded.owner_name,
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
                owner_key,
                display_name,
                data.length,
                data.width,
                data.height,
                data.color,
                data.shapeType,
                data.notes,
                now,
            ),
        )
    return SharedComponent(
        id=component_id,
        name=data.name,
        ownerName=display_name,
        editable=True,
        length=data.length,
        width=data.width,
        height=data.height,
        color=data.color,
        shapeType=data.shapeType,
        notes=data.notes,
        updatedAt=now,
    )


def delete_shared_component(component_id: str, owner_key: str = "") -> None:
    owner_key = (owner_key or "").strip()
    if not owner_key:
        raise ValueError("\u7f3a\u5c11\u4e0a\u4f20\u8005\u6807\u8bc6\uff0c\u65e0\u6cd5\u4fee\u6539\u5171\u4eab\u5e93")
    with closing(connect()) as conn, conn:
        existing = conn.execute(
            "SELECT owner_key FROM shared_components WHERE id = ?",
            (component_id,),
        ).fetchone()
        if existing is None:
            raise LookupError("\u5171\u4eab\u6784\u4ef6\u4e0d\u5b58\u5728")
        if existing["owner_key"] and existing["owner_key"] != owner_key:
            raise PermissionError("\u53ea\u6709\u4e0a\u4f20\u8005\u53ef\u4ee5\u5220\u9664\u8fd9\u4e2a\u5171\u4eab\u6784\u4ef6")
        conn.execute("DELETE FROM shared_components WHERE id = ?", (component_id,))
