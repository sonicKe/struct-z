from __future__ import annotations

import base64
import copy
import io
import json
import sqlite3
import subprocess
import zipfile

import pytest
from fastapi.testclient import TestClient
from pptx import Presentation

import server.db as db
import server.main as main
import server.pptx_export as pptx_export


SHARED_HEADERS = {"X-Structz-Owner-Key": "test-owner-a"}


@pytest.fixture
def client(tmp_path, monkeypatch):
    database = tmp_path / "struct-z-test.db"
    monkeypatch.setattr(db, "DB_PATH", database)
    monkeypatch.setattr(main, "DB_PATH", database)
    with TestClient(main.app) as test_client:
        yield test_client


def load_sample(client: TestClient) -> dict:
    response = client.post("/api/project/sample", json={})
    assert response.status_code == 200, response.text
    return response.json()


def test_empty_database_and_sample_project(client: TestClient) -> None:
    empty = client.get("/api/project")
    assert empty.status_code == 200
    assert empty.json()["baseStructures"] == []
    assert empty.json()["compositeStructures"] == []
    assert empty.json()["stackScene"]["items"] == []

    sample = load_sample(client)
    assert len(sample["baseStructures"]) == 6
    assert len(sample["compositeStructures"]) == 3
    assert len(sample["stackScene"]["items"]) == 4
    assert sample["stackScene"]["autoStackZ"] is True


def test_frontend_assets_are_revalidated(client: TestClient) -> None:
    response = client.get("/js/app.js")
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-cache"


def test_projects_are_isolated_and_switchable(client: TestClient) -> None:
    first = load_sample(client)
    first_id = first["project"]["id"]

    created = client.post("/api/projects", json={"name": "第二个项目"})
    assert created.status_code == 200, created.text
    second = created.json()
    second_id = second["project"]["id"]
    assert second_id != first_id
    assert second["baseStructures"] == []

    second["baseStructures"].append(
        {
            "id": "second-base",
            "name": "第二项目构件",
            "length": 1,
            "width": 2,
            "height": 3,
            "color": "#E15632",
            "shapeType": "cylinder",
            "notes": "",
            "sortOrder": 0,
        }
    )
    saved = client.put("/api/project", json=second)
    assert saved.status_code == 200, saved.text

    restored_first = client.post(f"/api/projects/{first_id}/activate", json={})
    assert restored_first.status_code == 200, restored_first.text
    assert len(restored_first.json()["baseStructures"]) == 6
    assert all(
        item["name"] != "第二项目构件" for item in restored_first.json()["baseStructures"]
    )

    restored_second = client.post(f"/api/projects/{second_id}/activate", json={})
    assert restored_second.status_code == 200, restored_second.text
    assert [item["name"] for item in restored_second.json()["baseStructures"]] == [
        "第二项目构件"
    ]

    listing = client.get("/api/projects").json()
    assert listing["activeProjectId"] == second_id
    assert {item["id"] for item in listing["projects"]} == {first_id, second_id}


def test_duplicate_project_remaps_all_references(client: TestClient) -> None:
    original = load_sample(client)
    duplicated_response = client.post(
        "/api/projects/duplicate", json={"name": "示例项目副本"}
    )
    assert duplicated_response.status_code == 200, duplicated_response.text
    duplicated = duplicated_response.json()

    assert duplicated["project"]["id"] != original["project"]["id"]
    assert len(duplicated["baseStructures"]) == len(original["baseStructures"])
    original_base_ids = {item["id"] for item in original["baseStructures"]}
    duplicated_base_ids = {item["id"] for item in duplicated["baseStructures"]}
    assert original_base_ids.isdisjoint(duplicated_base_ids)
    assert all(
        instance["baseStructureId"] in duplicated_base_ids
        for composite in duplicated["compositeStructures"]
        for instance in composite["instances"]
    )
    assert {item["id"] for item in original["stackScene"]["items"]}.isdisjoint(
        {item["id"] for item in duplicated["stackScene"]["items"]}
    )


def test_shared_components_are_global_and_update_by_name(client: TestClient) -> None:
    component = {
        "name": "共享圆柱",
        "length": 1.2,
        "width": 1.2,
        "height": 3,
        "color": "#2e5b4c",
        "shapeType": "cylinder",
        "notes": "跨项目复用",
    }
    component["ownerName"] = "Tester A"
    created = client.post("/api/shared-components", json=component, headers=SHARED_HEADERS)
    assert created.status_code == 200, created.text
    assert created.json()["color"] == "#2E5B4C"

    component["height"] = 4.5
    updated = client.post("/api/shared-components", json=component, headers=SHARED_HEADERS)
    assert updated.status_code == 200, updated.text
    assert updated.json()["id"] == created.json()["id"]

    client.post("/api/projects", json={"name": "共享库测试项目"})
    listing = client.get("/api/shared-components", headers=SHARED_HEADERS)
    assert listing.status_code == 200, listing.text
    components = listing.json()["components"]
    assert len(components) == 1
    assert components[0]["name"] == "共享圆柱"
    assert components[0]["height"] == 4.5
    assert components[0]["shapeType"] == "cylinder"
    assert components[0]["ownerName"] == "Tester A"
    assert components[0]["editable"] is True


def test_shared_component_permissions_follow_the_uploader(client: TestClient) -> None:
    component = {
        "name": "Owner protected component",
        "ownerName": "Alice",
        "length": 1,
        "width": 1,
        "height": 1,
        "color": "orange",
        "shapeType": "box",
        "notes": "",
    }
    alice = {"X-Structz-Owner-Key": "alice-device"}
    bob = {"X-Structz-Owner-Key": "bob-device"}
    created = client.post("/api/shared-components", json=component, headers=alice)
    assert created.status_code == 200, created.text
    assert created.json()["ownerName"] == "Alice"
    assert created.json()["editable"] is True

    bob_listing = client.get("/api/shared-components", headers=bob)
    assert bob_listing.status_code == 200
    assert bob_listing.json()["components"][0]["editable"] is False
    assert bob_listing.json()["components"][0]["ownerName"] == "Alice"

    component["height"] = 2
    rejected_update = client.post("/api/shared-components", json=component, headers=bob)
    assert rejected_update.status_code == 403
    rejected_delete = client.delete(
        "/api/shared-components/" + created.json()["id"],
        headers=bob,
    )
    assert rejected_delete.status_code == 403

    updated = client.post("/api/shared-components", json=component, headers=alice)
    assert updated.status_code == 200
    assert updated.json()["height"] == 2
    deleted = client.delete(
        "/api/shared-components/" + created.json()["id"],
        headers=alice,
    )
    assert deleted.status_code == 200
    assert client.get("/api/shared-components").json()["components"] == []


def test_html_color_names_are_normalized_for_components_and_projects(
    client: TestClient,
) -> None:
    component = {
        "name": "Named color component",
        "length": 1,
        "width": 1,
        "height": 2,
        "color": "LightBlue",
        "shapeType": "box",
        "notes": "",
    }
    created = client.post("/api/shared-components", json=component, headers=SHARED_HEADERS)
    assert created.status_code == 200, created.text
    assert created.json()["color"] == "#ADD8E6"

    component["color"] = "not-a-color"
    rejected = client.post("/api/shared-components", json=component, headers=SHARED_HEADERS)
    assert rejected.status_code == 422

    sample = load_sample(client)
    sample["baseStructures"][0]["color"] = "orange"
    sample["baseStructures"][1]["color"] = "#abc"
    saved = client.put("/api/project", json=sample)
    assert saved.status_code == 200, saved.text
    assert saved.json()["baseStructures"][0]["color"] == "#FFA500"
    assert saved.json()["baseStructures"][1]["color"] == "#AABBCC"


def test_project_round_trip_persists_coordinates(client: TestClient) -> None:
    sample = load_sample(client)
    sample["project"]["name"] = "API round trip"
    sample["stackScene"]["items"][0]["x"] = 12.75
    sample["stackScene"]["items"][0]["y"] = -3.5
    sample["stackScene"]["stackGap"] = 0.4
    sample["baseStructures"][0]["shapeType"] = "cylinder"

    response = client.put("/api/project", json=sample)
    assert response.status_code == 200, response.text
    saved = response.json()
    assert saved["project"]["name"] == "API round trip"
    assert saved["stackScene"]["items"][0]["x"] == 12.75
    assert saved["stackScene"]["items"][0]["y"] == -3.5
    assert saved["stackScene"]["stackGap"] == 0.4
    assert saved["baseStructures"][0]["shapeType"] == "cylinder"

    loaded = client.get("/api/project").json()
    assert loaded["project"]["name"] == "API round trip"
    assert loaded["stackScene"]["items"][0]["x"] == 12.75
    assert loaded["baseStructures"][0]["shapeType"] == "cylinder"


def test_stack_presentation_flags_round_trip(client: TestClient) -> None:
    sample = load_sample(client)
    item = sample["stackScene"]["items"][0]
    item["name"] = "命名实例"
    item["visible"] = False
    item["rotationZ"] = 270
    item["mirrorX"] = True
    item["mirrorY"] = True
    item["showDimensions"] = False

    response = client.put("/api/project", json=sample)
    assert response.status_code == 200, response.text
    saved = response.json()["stackScene"]["items"][0]
    assert saved["name"] == "命名实例"
    assert saved["visible"] is False
    assert saved["rotationZ"] == 270
    assert saved["mirrorX"] is True
    assert saved["mirrorY"] is True
    assert saved["showDimensions"] is False

    loaded = client.get("/api/project").json()["stackScene"]["items"][0]
    assert loaded == saved


def test_stack_rotation_rejects_arbitrary_angles(client: TestClient) -> None:
    sample = load_sample(client)
    sample["stackScene"]["items"][0]["rotationZ"] = 45

    response = client.put("/api/project", json=sample)
    assert response.status_code == 422, response.text


def test_invalid_references_are_rejected_without_server_error(client: TestClient) -> None:
    sample = load_sample(client)

    missing_base = copy.deepcopy(sample)
    missing_base["compositeStructures"][0]["instances"][0]["baseStructureId"] = "missing-base"
    response = client.post("/api/project/import", json=missing_base)
    assert response.status_code == 422, response.text

    missing_stack_source = copy.deepcopy(sample)
    missing_stack_source["stackScene"]["items"][0]["sourceId"] = "missing-composite"
    response = client.post("/api/project/import", json=missing_stack_source)
    assert response.status_code == 422, response.text


def test_instance_ids_must_be_unique_across_composites(client: TestClient) -> None:
    sample = load_sample(client)
    duplicate = copy.deepcopy(sample)
    duplicate["compositeStructures"][1]["instances"][0]["id"] = (
        duplicate["compositeStructures"][0]["instances"][0]["id"]
    )

    response = client.post("/api/project/import", json=duplicate)
    assert response.status_code == 422, response.text


def test_project_export_and_sqlite_backup(client: TestClient) -> None:
    sample = load_sample(client)

    exported = client.get("/api/project/export")
    assert exported.status_code == 200
    assert "attachment" in exported.headers["content-disposition"]
    payload = json.loads(exported.content)
    assert len(payload["baseStructures"]) == len(sample["baseStructures"])
    assert payload["project"]["name"] == sample["project"]["name"]

    backup = client.get("/api/database")
    assert backup.status_code == 200
    assert backup.content.startswith(b"SQLite format 3\x00")


def test_legacy_stack_columns_are_migrated_without_losing_data(tmp_path, monkeypatch) -> None:
    database = tmp_path / "legacy.db"
    monkeypatch.setattr(db, "DB_PATH", database)
    with sqlite3.connect(database) as conn:
        conn.executescript(
            """
            CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, updated_at TEXT NOT NULL);
            CREATE TABLE base_structures (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                name TEXT NOT NULL,
                length REAL NOT NULL,
                width REAL NOT NULL,
                height REAL NOT NULL,
                color TEXT NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                sort_order INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE stack_scenes (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                name TEXT NOT NULL,
                auto_stack_z INTEGER NOT NULL DEFAULT 1,
                base_z REAL NOT NULL DEFAULT 0,
                stack_gap REAL NOT NULL DEFAULT 0
            );
            CREATE TABLE stack_items (
                id TEXT PRIMARY KEY,
                scene_id TEXT NOT NULL,
                name TEXT NOT NULL,
                source_type TEXT NOT NULL,
                source_id TEXT NOT NULL,
                x REAL NOT NULL DEFAULT 0,
                y REAL NOT NULL DEFAULT 0,
                z REAL NOT NULL DEFAULT 0,
                rotation_z REAL NOT NULL DEFAULT 0,
                stack_order INTEGER NOT NULL DEFAULT 0
            );
            INSERT INTO projects VALUES ('main', '旧项目', '2026-01-01T00:00:00+00:00');
            INSERT INTO base_structures VALUES ('base-1', 'main', '旧构件', 2, 3, 4, '#E15632', '', 0);
            INSERT INTO stack_scenes VALUES ('main-scene', 'main', '主堆叠场', 1, 0, 0);
            INSERT INTO stack_items VALUES ('stack-1', 'main-scene', '保留实例', 'base', 'base-1', 5, 6, 7, 90, 0);
            """
        )

    db.init_db()
    with sqlite3.connect(database) as conn:
        columns = {row[1] for row in conn.execute("PRAGMA table_info(stack_items)").fetchall()}
        base_columns = {
            row[1] for row in conn.execute("PRAGMA table_info(base_structures)").fetchall()
        }
        row = conn.execute(
            "SELECT name, x, y, z, rotation_z, mirror_x, mirror_y, visible, "
            "show_dimensions FROM stack_items WHERE id = 'stack-1'"
        ).fetchone()
        base_shape = conn.execute(
            "SELECT shape_type FROM base_structures WHERE id = 'base-1'"
        ).fetchone()
    assert {"mirror_x", "mirror_y", "visible", "show_dimensions"} <= columns
    assert "shape_type" in base_columns
    assert row == ("保留实例", 5, 6, 7, 90, 0, 0, 1, 1)
    assert base_shape == ("box",)

    snapshot = db.load_snapshot()
    item = snapshot.stackScene.items[0]
    assert item.name == "保留实例"
    assert item.visible is True
    assert item.mirrorX is False
    assert item.mirrorY is False
    assert item.showDimensions is True
    assert snapshot.baseStructures[0].shapeType == "box"


def test_stack_views_payload_accepts_legacy_capture_formats() -> None:
    image = (
        "data:image/png;base64,"
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlWQmcAAAAASUVORK5CYII="
    )
    string_payload = pptx_export.StackViewsPayload(images=[image] * 6)
    assert string_payload.images[0].dataUrl == image
    assert string_payload.images[0].title == "俯视"

    nested_payload = pptx_export.StackViewsPayload(
        images=[
            {"dataUrl": {"dataUrl": image, "width": "1600", "height": 900}}
            for _ in range(6)
        ]
    )
    assert nested_payload.images[0].dataUrl == image
    assert nested_payload.images[0].width == 1600
    assert nested_payload.images[0].height == 900
    assert nested_payload.images[5].title == "当前视图"


def test_structure_names_pptx_export(client: TestClient) -> None:
    sample = load_sample(client)
    sample["compositeStructures"][0]["name"] = "重命名组合"
    sample["stackScene"]["items"][0]["name"] = "命名堆叠实例"
    sample["stackScene"]["items"][0]["visible"] = False
    assert client.put("/api/project", json=sample).status_code == 200

    response = client.get("/api/project/export/names.pptx")
    assert response.status_code == 200, response.text
    assert response.content.startswith(b"PK")
    assert "presentationml" in response.headers["content-type"]
    assert "attachment" in response.headers["content-disposition"]

    presentation = Presentation(io.BytesIO(response.content))
    assert len(presentation.slides) >= 4
    all_text = "\n".join(
        shape.text
        for slide in presentation.slides
        for shape in slide.shapes
        if getattr(shape, "has_text_frame", False)
    )
    assert "重命名组合" in all_text
    assert "命名堆叠实例" in all_text


def test_stack_views_pptx_exports_six_rendered_images(client: TestClient) -> None:
    image_data = base64.b64encode(
        base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlWQmcAAAAASUVORK5CYII="
        )
    ).decode("ascii")
    views = [
        ("top", "俯视"),
        ("front", "前视"),
        ("left", "左视"),
        ("oblique-right", "斜上 45° · 右前"),
        ("oblique-left", "斜上 45° · 左前"),
        ("current", "当前视图"),
    ]
    payload = {
        "projectName": "六视图测试",
        "exportedAt": "2026-11-01 12:00",
        "images": [
            {
                "key": key,
                "title": title,
                "caption": "测试视角",
                "dataUrl": f"data:image/png;base64,{image_data}",
                "width": 1600,
                "height": 900,
            }
            for key, title in views
        ],
    }

    response = client.post("/api/project/export/views.pptx", json=payload)
    assert response.status_code == 200, response.text
    assert response.content.startswith(b"PK")
    assert "presentationml" in response.headers["content-type"]

    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        slide_names = sorted(
            name
            for name in archive.namelist()
            if name.startswith("ppt/slides/slide") and name.endswith(".xml")
        )
        assert len(slide_names) == 6
        assert all("<p:pic>" in archive.read(name).decode("utf-8") for name in slide_names)

    payload["images"] = payload["images"][:5]
    rejected = client.post("/api/project/export/views.pptx", json=payload)
    assert rejected.status_code == 422, rejected.text


def test_pptx_export_uses_no_external_process(client: TestClient, monkeypatch) -> None:
    def reject_process(*_args, **_kwargs):
        raise AssertionError("PPTX export must not launch an external process")

    monkeypatch.setattr(subprocess, "run", reject_process)
    monkeypatch.setattr(subprocess, "Popen", reject_process)

    load_sample(client)
    names = client.get("/api/project/export/names.pptx")
    assert names.status_code == 200, names.text

    image = (
        "data:image/png;base64,"
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlWQmcAAAAASUVORK5CYII="
    )
    views = client.post(
        "/api/project/export/views.pptx",
        json={"projectName": "无外部进程", "images": [image] * 6},
    )
    assert views.status_code == 200, views.text


def test_reset_clears_the_project(client: TestClient) -> None:
    load_sample(client)
    response = client.post("/api/project/reset", json={})
    assert response.status_code == 200, response.text
    assert response.json()["baseStructures"] == []
    assert response.json()["stackScene"]["items"] == []
