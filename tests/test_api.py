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
from PIL import Image, ImageDraw
from pptx import Presentation

import server.db as db
import server.main as main
import server.pptx_export as pptx_export


@pytest.fixture
def client(tmp_path, monkeypatch):
    database = tmp_path / "struct-z-test.db"
    users = tmp_path / "users"
    monkeypatch.setattr(db, "DB_PATH", database)
    monkeypatch.setattr(db, "USERS_DIR", users)
    monkeypatch.setattr(main, "DB_PATH", database)
    monkeypatch.setattr(main, "USERS_DIR", users)
    with TestClient(main.app) as test_client:
        login = test_client.post(
            "/api/auth/login",
            json={"username": "A00000000", "password": "000000"},
        )
        assert login.status_code == 200, login.text
        yield test_client


def load_sample(client: TestClient) -> dict:
    response = client.post("/api/project/sample", json={})
    assert response.status_code == 200, response.text
    return response.json()


def logout(client: TestClient) -> None:
    response = client.post("/api/auth/logout")
    assert response.status_code == 200, response.text


def login(client: TestClient, username: str, password: str):
    return client.post(
        "/api/auth/login",
        json={"username": username, "password": password},
    )


def test_home_page_and_authentication_gate(client: TestClient) -> None:
    logout(client)

    home = client.get("/")
    assert home.status_code == 200
    assert "芯片开发的小工具" in home.text
    assert "3D 堆叠" in home.text
    assert "当前开放 2 / 4" in home.text
    assert 'id="tool-floorplan"' in home.text

    unauthenticated_project = client.get("/api/project")
    assert unauthenticated_project.status_code == 401

    structz = client.get("/structz", follow_redirects=False)
    assert structz.status_code == 303
    assert structz.headers["location"] == "/?next=%2Fstructz"

    status = client.get("/api/auth/me")
    assert status.status_code == 200
    assert status.json()["authenticated"] is False
    assert status.json()["user"] is None

    restored = login(client, "a00000000", "000000")
    assert restored.status_code == 200, restored.text
    assert restored.json()["user"]["username"] == "A00000000"
    assert restored.json()["user"]["role"] == "admin"
    assert restored.json()["user"]["mustChangePassword"] is True
    assert client.get("/structz").status_code == 200


def test_floorplan_entry_is_authenticated(client: TestClient, monkeypatch) -> None:
    monkeypatch.setattr(main, "POWER2D_URL", "http://127.0.0.1:8010/")
    logout(client)

    denied = client.get("/floorplan", follow_redirects=False)
    assert denied.status_code == 303
    assert denied.headers["location"] == "/?next=%2Ffloorplan"

    login(client, "A00000000", "000000")
    allowed = client.get("/floorplan", follow_redirects=False)
    assert allowed.status_code == 303
    assert allowed.headers["location"] == "http://127.0.0.1:8010/"


def test_account_format_and_default_password_rules(client: TestClient) -> None:
    logout(client)
    invalid = login(client, "123456789", "000000")
    assert invalid.status_code == 422

    restored = login(client, "A00000000", "000000")
    assert restored.status_code == 200, restored.text
    created = client.post(
        "/api/admin/users",
        json={"username": "b12345678", "role": "user"},
    )
    assert created.status_code == 200, created.text
    assert created.json() == {"username": "b12345678", "defaultPassword": "345678"}
    assert db.user_db_path("b12345678").name == "b12345678.db"

    logout(client)
    member_login = login(client, "B12345678", "345678")
    assert member_login.status_code == 200, member_login.text
    assert member_login.json()["user"]["username"] == "b12345678"
    assert member_login.json()["user"]["role"] == "user"
    assert member_login.json()["user"]["mustChangePassword"] is True

    member_admin = client.get("/api/admin/users")
    assert member_admin.status_code == 403

    logout(client)
    lower_login = login(client, "b12345678", "345678")
    assert lower_login.status_code == 200, lower_login.text
    assert lower_login.json()["user"]["username"] == "b12345678"

    logout(client)
    assert login(client, "A00000000", "000000").status_code == 200
    lower_reset = client.post("/api/admin/users/b12345678/reset-password")
    assert lower_reset.status_code == 200, lower_reset.text
    assert lower_reset.json() == {"username": "b12345678", "defaultPassword": "345678"}


def test_user_can_change_password_and_admin_can_reset_it(client: TestClient) -> None:
    created = client.post(
        "/api/admin/users",
        json={"username": "D12345678", "role": "user"},
    )
    assert created.status_code == 200, created.text

    logout(client)
    assert login(client, "D12345678", "345678").status_code == 200
    changed = client.post(
        "/api/auth/change-password",
        json={"currentPassword": "345678", "newPassword": "new-secret-123"},
    )
    assert changed.status_code == 200, changed.text
    assert changed.json()["mustChangePassword"] is False

    logout(client)
    assert login(client, "D12345678", "345678").status_code == 401
    assert login(client, "D12345678", "new-secret-123").status_code == 200
    logout(client)

    assert login(client, "A00000000", "000000").status_code == 200
    reset = client.post("/api/admin/users/D12345678/reset-password")
    assert reset.status_code == 200, reset.text
    assert reset.json() == {"username": "D12345678", "defaultPassword": "345678"}

    logout(client)
    reset_login = login(client, "D12345678", "345678")
    assert reset_login.status_code == 200, reset_login.text
    assert reset_login.json()["user"]["mustChangePassword"] is True


def test_admin_account_management_delete_guards(client: TestClient) -> None:
    created = client.post(
        "/api/admin/users",
        json={"username": "E12345678", "role": "user"},
    )
    assert created.status_code == 200, created.text
    assert db.user_db_path("E12345678").exists()

    deleted = client.delete("/api/admin/users/E12345678")
    assert deleted.status_code == 200, deleted.text
    assert not db.user_db_path("E12345678").exists()
    assert all(
        user["username"] != "E12345678"
        for user in client.get("/api/admin/users").json()["users"]
    )

    self_delete = client.delete("/api/admin/users/A00000000")
    assert self_delete.status_code == 400
    assert "当前" in self_delete.json()["detail"]

    duplicate = client.post(
        "/api/admin/users",
        json={"username": "F12345678", "role": "user"},
    )
    assert duplicate.status_code == 200
    duplicate_again = client.post(
        "/api/admin/users",
        json={"username": "F12345678", "role": "user"},
    )
    assert duplicate_again.status_code == 409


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


def test_each_account_uses_an_independent_database(client: TestClient) -> None:
    alice = "B12345678"
    bob = "C12345678"
    for username in (alice, bob):
        created = client.post("/api/admin/users", json={"username": username})
        assert created.status_code == 200, created.text

    assert login(client, alice, alice[-6:]).status_code == 200
    alice_sample = load_sample(client)
    alice_sample_project_id = alice_sample["project"]["id"]
    assert len(alice_sample["baseStructures"]) == 6
    alice_private = client.post("/api/projects", json={"name": "Alice private"})
    assert alice_private.status_code == 200, alice_private.text
    alice_private_project_id = alice_private.json()["project"]["id"]

    assert login(client, bob, bob[-6:]).status_code == 200
    bob_snapshot = client.get("/api/project")
    assert bob_snapshot.status_code == 200, bob_snapshot.text
    assert bob_snapshot.json()["baseStructures"] == []
    bob_projects = client.get("/api/projects").json()["projects"]
    assert len(bob_projects) == 1
    assert all(project["id"] != alice_private_project_id for project in bob_projects)

    foreign_activation = client.post(
        f"/api/projects/{alice_private_project_id}/activate",
        json={},
    )
    assert foreign_activation.status_code == 404

    bob_snapshot = bob_snapshot.json()
    bob_snapshot["baseStructures"].append(
        {
            "id": "bob-base",
            "name": "Bob component",
            "length": 1,
            "width": 2,
            "height": 3,
            "color": "#E15632",
            "shapeType": "box",
            "notes": "",
            "sortOrder": 0,
        }
    )
    assert client.put("/api/project", json=bob_snapshot).status_code == 200

    assert login(client, alice, alice[-6:]).status_code == 200
    restored_sample = client.post(
        f"/api/projects/{alice_sample_project_id}/activate",
        json={},
    )
    assert restored_sample.status_code == 200, restored_sample.text
    restored = client.get("/api/project").json()
    assert len(restored["baseStructures"]) == 6
    assert all(item["name"] != "Bob component" for item in restored["baseStructures"])
    assert db.user_db_path(alice) != db.user_db_path(bob)
    assert db.user_db_path(alice).exists()
    assert db.user_db_path(bob).exists()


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
    created = client.post("/api/shared-components", json=component)
    assert created.status_code == 200, created.text
    assert created.json()["color"] == "#2E5B4C"

    component["height"] = 4.5
    updated = client.post("/api/shared-components", json=component)
    assert updated.status_code == 200, updated.text
    assert updated.json()["id"] == created.json()["id"]

    client.post("/api/projects", json={"name": "共享库测试项目"})
    listing = client.get("/api/shared-components")
    assert listing.status_code == 200, listing.text
    components = listing.json()["components"]
    assert len(components) == 1
    assert components[0]["name"] == "共享圆柱"
    assert components[0]["height"] == 4.5
    assert components[0]["shapeType"] == "cylinder"
    assert components[0]["ownerName"] == "A00000000"
    assert components[0]["editable"] is True


def test_shared_wirebond_endpoints_round_trip(client: TestClient) -> None:
    wire = {
        "kind": "base",
        "name": "共享键合线",
        "length": 3.2,
        "width": 0.08,
        "height": 0.9,
        "color": "#D8A23B",
        "shapeType": "wirebond",
        "wireStart": {"x": -1.35, "y": 0.3, "z": 0.1},
        "wireEnd": {"x": 1.4, "y": -0.45, "z": 0.35},
        "notes": "两端坐标共享",
    }
    created = client.post("/api/shared-components", json=wire)
    assert created.status_code == 200, created.text
    component = created.json()
    assert component["wireStart"] == wire["wireStart"]
    assert component["wireEnd"] == wire["wireEnd"]

    listed = client.get("/api/shared-components").json()["components"]
    shared_wire = next(item for item in listed if item["name"] == wire["name"])
    assert shared_wire["wireStart"] == wire["wireStart"]
    assert shared_wire["wireEnd"] == wire["wireEnd"]

    composite_payload = {
        "kind": "composite",
        "name": "共享键合线组合",
        "baseStructures": [
            {
                "id": "shared-wire-base",
                **{key: value for key, value in wire.items() if key != "kind"},
                "sortOrder": 0,
            }
        ],
        "compositeStructure": {
            "id": "shared-wire-composite",
            "name": "共享键合线组合",
            "instances": [
                {
                    "id": "shared-wire-instance",
                    "name": "焊线",
                    "baseStructureId": "shared-wire-base",
                    "x": 0,
                    "y": 0,
                    "z": 0,
                    "rotationZ": 0,
                    "sortOrder": 0,
                }
            ],
        },
    }
    composite = client.post("/api/shared-components", json=composite_payload)
    assert composite.status_code == 200, composite.text
    composite_data = composite.json()
    assert composite_data["baseStructures"][0]["wireStart"] == wire["wireStart"]
    assert composite_data["baseStructures"][0]["wireEnd"] == wire["wireEnd"]
    assert composite_data["length"] > 2.8
    assert composite_data["width"] > 0.8

    incomplete = {**wire, "name": "缺少终点的共享键合线", "wireEnd": None}
    rejected = client.post("/api/shared-components", json=incomplete)
    assert rejected.status_code == 422, rejected.text


def test_shared_composites_round_trip_with_dependencies(client: TestClient) -> None:
    payload = {
        "kind": "composite",
        "name": "Shared composite assembly",
        "notes": "Two boxes with a fixed offset",
        "baseStructures": [
            {
                "id": "shared-base-a",
                "name": "Shared box A",
                "length": 2,
                "width": 1,
                "height": 3,
                "color": "orange",
                "shapeType": "box",
                "notes": "",
                "sortOrder": 0,
            },
            {
                "id": "shared-base-b",
                "name": "Shared box B",
                "length": 2,
                "width": 1,
                "height": 3,
                "color": "lightblue",
                "shapeType": "box",
                "notes": "",
                "sortOrder": 1,
            },
        ],
        "compositeStructure": {
            "id": "shared-composite-a",
            "name": "Shared composite assembly",
            "description": "Two boxes with a fixed offset",
            "sortOrder": 0,
            "instances": [
                {
                    "id": "shared-instance-a",
                    "name": "Left",
                    "baseStructureId": "shared-base-a",
                    "x": 0,
                    "y": 0,
                    "z": 0,
                    "rotationZ": 0,
                    "sortOrder": 0,
                },
                {
                    "id": "shared-instance-b",
                    "name": "Right",
                    "baseStructureId": "shared-base-b",
                    "x": 2,
                    "y": 0,
                    "z": 0,
                    "rotationZ": 0,
                    "sortOrder": 1,
                },
            ],
        },
    }
    created = client.post("/api/shared-components", json=payload)
    assert created.status_code == 200, created.text
    component = created.json()
    assert component["kind"] == "composite"
    assert component["ownerName"] == "A00000000"
    assert len(component["baseStructures"]) == 2
    assert len(component["compositeStructure"]["instances"]) == 2
    assert component["length"] == 4
    assert component["width"] == 1
    assert component["height"] == 3
    assert component["color"] == "#FFA500"

    listing = client.get("/api/shared-components")
    assert listing.status_code == 200, listing.text
    listed = listing.json()["components"]
    assert len(listed) == 1
    assert listed[0]["kind"] == "composite"
    assert listed[0]["compositeStructure"]["instances"][1]["name"] == "Right"

    payload["compositeStructure"]["instances"][1]["x"] = 4
    updated = client.post("/api/shared-components", json=payload)
    assert updated.status_code == 200, updated.text
    assert updated.json()["id"] == component["id"]
    assert updated.json()["length"] == 6

    incomplete = {
        **payload,
        "name": "Incomplete shared composite",
        "baseStructures": payload["baseStructures"][:1],
    }
    rejected = client.post("/api/shared-components", json=incomplete)
    assert rejected.status_code == 422


def test_shared_stacks_round_trip_with_all_dependencies(client: TestClient) -> None:
    base = {
        "id": "stack-base-a",
        "name": "Stack box A",
        "length": 2,
        "width": 1,
        "height": 3,
        "color": "orange",
        "shapeType": "box",
        "notes": "",
        "sortOrder": 0,
    }
    composite = {
        "id": "stack-composite-a",
        "name": "Stack assembly A",
        "description": "Shared stack dependency",
        "sortOrder": 0,
        "instances": [
            {
                "id": "stack-instance-a",
                "name": "Box instance",
                "baseStructureId": "stack-base-a",
                "x": 0,
                "y": 0,
                "z": 0,
                "rotationZ": 0,
                "sortOrder": 0,
            }
        ],
    }
    payload = {
        "kind": "stack",
        "name": "Shared stack A",
        "notes": "Two stack items with one dependency",
        "baseStructures": [base],
        "compositeStructures": [composite],
        "stackScene": {
            "id": "shared-scene-a",
            "name": "Shared stack scene",
            "autoStackZ": True,
            "baseZ": 0,
            "stackGap": 0,
            "items": [
                {
                    "id": "stack-item-a",
                    "name": "Base item",
                    "sourceType": "base",
                    "sourceId": "stack-base-a",
                    "x": 0,
                    "y": 0,
                    "z": 0,
                    "rotationZ": 0,
                    "mirrorX": False,
                    "mirrorY": False,
                    "visible": True,
                    "showDimensions": True,
                    "stackOrder": 0,
                },
                {
                    "id": "stack-item-b",
                    "name": "Composite item",
                    "sourceType": "composite",
                    "sourceId": "stack-composite-a",
                    "x": 3,
                    "y": 0,
                    "z": 0,
                    "rotationZ": 90,
                    "mirrorX": True,
                    "mirrorY": False,
                    "visible": False,
                    "showDimensions": False,
                    "stackOrder": 1,
                },
            ],
        },
    }

    created = client.post("/api/shared-components", json=payload)
    assert created.status_code == 200, created.text
    component = created.json()
    assert component["kind"] == "stack"
    assert component["ownerName"] == "A00000000"
    assert len(component["baseStructures"]) == 1
    assert len(component["compositeStructures"]) == 1
    assert len(component["stackScene"]["items"]) == 2
    assert component["stackScene"]["items"][1]["mirrorX"] is True
    assert component["stackScene"]["items"][1]["visible"] is False
    assert component["length"] == 4.5
    assert component["width"] == 2
    assert component["height"] == 3
    assert component["color"] == "#FFA500"

    listing = client.get("/api/shared-components")
    assert listing.status_code == 200, listing.text
    listed = listing.json()["components"]
    assert len(listed) == 1
    assert listed[0]["kind"] == "stack"
    assert listed[0]["compositeStructures"][0]["instances"][0]["name"] == "Box instance"

    payload["stackScene"]["items"][1]["x"] = 5
    updated = client.post("/api/shared-components", json=payload)
    assert updated.status_code == 200, updated.text
    assert updated.json()["id"] == component["id"]
    assert updated.json()["length"] == 6.5

    missing_dependency = copy.deepcopy(payload)
    missing_dependency["name"] = "Incomplete shared stack"
    missing_dependency["baseStructures"] = []
    rejected = client.post("/api/shared-components", json=missing_dependency)
    assert rejected.status_code == 422


def test_shared_component_permissions_follow_the_login_account(client: TestClient) -> None:
    alice = "B12345678"
    bob = "C12345678"
    for username in (alice, bob):
        account = client.post("/api/admin/users", json={"username": username})
        assert account.status_code == 200, account.text
        assert account.json()["defaultPassword"] == username[-6:]

    component = {
        "name": "Owner protected component",
        "length": 1,
        "width": 1,
        "height": 1,
        "color": "orange",
        "shapeType": "box",
        "notes": "",
    }
    assert login(client, alice, alice[-6:]).status_code == 200
    created = client.post("/api/shared-components", json=component)
    assert created.status_code == 200, created.text
    assert created.json()["ownerName"] == alice
    assert created.json()["editable"] is True

    assert login(client, bob, bob[-6:]).status_code == 200
    bob_listing = client.get("/api/shared-components")
    assert bob_listing.status_code == 200
    assert bob_listing.json()["components"][0]["editable"] is False
    assert bob_listing.json()["components"][0]["ownerName"] == alice

    component["height"] = 2
    rejected_update = client.post("/api/shared-components", json=component)
    assert rejected_update.status_code == 403
    rejected_delete = client.delete(
        "/api/shared-components/" + created.json()["id"],
    )
    assert rejected_delete.status_code == 403

    assert login(client, alice, alice[-6:]).status_code == 200
    updated = client.post("/api/shared-components", json=component)
    assert updated.status_code == 200
    assert updated.json()["height"] == 2
    deleted = client.delete(
        "/api/shared-components/" + created.json()["id"],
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
    created = client.post("/api/shared-components", json=component)
    assert created.status_code == 200, created.text
    assert created.json()["color"] == "#ADD8E6"

    component["color"] = "not-a-color"
    rejected = client.post("/api/shared-components", json=component)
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
    item["freePlacement"] = True

    response = client.put("/api/project", json=sample)
    assert response.status_code == 200, response.text
    saved = response.json()["stackScene"]["items"][0]
    assert saved["name"] == "命名实例"
    assert saved["visible"] is False
    assert saved["rotationZ"] == 270
    assert saved["mirrorX"] is True
    assert saved["mirrorY"] is True
    assert saved["showDimensions"] is False
    assert saved["freePlacement"] is True

    loaded = client.get("/api/project").json()["stackScene"]["items"][0]
    assert loaded == saved


def test_force_points_round_trip_and_validate_ids(client: TestClient) -> None:
    sample = load_sample(client)
    sample["stackScene"]["forceGrayscale"] = True
    sample["stackScene"]["forceOpacity"] = 0.45
    sample["stackScene"]["forcePoints"] = [
        {
            "id": "force-1",
            "name": "中心上拱",
            "x": 1.25,
            "y": -0.75,
            "direction": "up",
            "strength": 1.4,
            "radius": 3.2,
            "visible": True,
        },
        {
            "id": "force-2",
            "name": "边缘下压",
            "x": -2,
            "y": 1,
            "direction": "down",
            "strength": 0.6,
            "radius": 1.8,
            "visible": False,
        },
    ]

    response = client.put("/api/project", json=sample)
    assert response.status_code == 200, response.text
    saved_scene = response.json()["stackScene"]
    assert saved_scene["forcePoints"] == sample["stackScene"]["forcePoints"]
    assert saved_scene["forceGrayscale"] is True
    assert saved_scene["forceOpacity"] == 0.45
    loaded_scene = client.get("/api/project").json()["stackScene"]
    assert loaded_scene["forcePoints"] == saved_scene["forcePoints"]
    assert loaded_scene["forceGrayscale"] is True
    assert loaded_scene["forceOpacity"] == 0.45

    duplicate = copy.deepcopy(sample)
    duplicate["stackScene"]["forcePoints"][1]["id"] = "force-1"
    rejected = client.put("/api/project", json=duplicate)
    assert rejected.status_code == 422, rejected.text


def test_wirebond_and_free_placement_round_trip(client: TestClient) -> None:
    sample = load_sample(client)
    sample["baseStructures"].append(
        {
            "id": "wire-1",
            "name": "键合线 01",
            "length": 3.2,
            "width": 0.08,
            "height": 0.9,
            "color": "#D8A23B",
            "shapeType": "wirebond",
            "wireStart": {"x": -1.25, "y": -0.4, "z": 0.1},
            "wireEnd": {"x": 1.1, "y": 0.55, "z": 0.35},
            "notes": "两端坐标 / 线径 / 弧高",
            "sortOrder": len(sample["baseStructures"]),
        }
    )
    sample["compositeStructures"][0]["instances"].append(
        {
            "id": "wire-instance-1",
            "name": "焊线",
            "baseStructureId": "wire-1",
            "x": 0,
            "y": 0,
            "z": 0,
            "rotationZ": 0,
            "sortOrder": 99,
        }
    )
    sample["stackScene"]["items"][0]["freePlacement"] = True
    sample["stackScene"]["items"][0]["z"] = 4.25

    response = client.put("/api/project", json=sample)
    assert response.status_code == 200, response.text
    saved = response.json()
    assert saved["baseStructures"][-1]["shapeType"] == "wirebond"
    assert saved["stackScene"]["items"][0]["freePlacement"] is True

    loaded = client.get("/api/project").json()
    assert loaded["baseStructures"][-1]["shapeType"] == "wirebond"
    assert loaded["baseStructures"][-1]["length"] == 3.2
    assert loaded["baseStructures"][-1]["width"] == 0.08
    assert loaded["baseStructures"][-1]["height"] == 0.9
    assert loaded["baseStructures"][-1]["wireStart"] == {
        "x": -1.25,
        "y": -0.4,
        "z": 0.1,
    }
    assert loaded["baseStructures"][-1]["wireEnd"] == {
        "x": 1.1,
        "y": 0.55,
        "z": 0.35,
    }
    assert loaded["stackScene"]["items"][0]["freePlacement"] is True
    assert loaded["stackScene"]["items"][0]["z"] == 4.25


def test_stack_rotation_rejects_arbitrary_angles(client: TestClient) -> None:
    sample = load_sample(client)
    sample["stackScene"]["items"][0]["rotationZ"] = 45

    response = client.put("/api/project", json=sample)
    assert response.status_code == 422, response.text


def test_wirebond_requires_both_endpoints(client: TestClient) -> None:
    sample = load_sample(client)
    sample["baseStructures"][0]["shapeType"] = "wirebond"
    sample["baseStructures"][0]["wireStart"] = {"x": -1, "y": 0, "z": 0}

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
    users = tmp_path / "users"
    users.mkdir()
    monkeypatch.setattr(db, "USERS_DIR", users)
    user_database = db.user_db_path("A00000000")
    with sqlite3.connect(user_database) as conn:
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

    db.init_user_db("A00000000")
    with sqlite3.connect(user_database) as conn:
        columns = {row[1] for row in conn.execute("PRAGMA table_info(stack_items)").fetchall()}
        scene_columns = {
            row[1] for row in conn.execute("PRAGMA table_info(stack_scenes)").fetchall()
        }
        base_columns = {
            row[1] for row in conn.execute("PRAGMA table_info(base_structures)").fetchall()
        }
        row = conn.execute(
            "SELECT name, x, y, z, rotation_z, mirror_x, mirror_y, visible, "
            "show_dimensions, free_placement FROM stack_items WHERE id = 'stack-1'"
        ).fetchone()
        base_shape = conn.execute(
            "SELECT shape_type FROM base_structures WHERE id = 'base-1'"
        ).fetchone()
    assert {"mirror_x", "mirror_y", "visible", "show_dimensions", "free_placement"} <= columns
    assert "force_points_json" in scene_columns
    assert "force_grayscale" in scene_columns
    assert "force_opacity" in scene_columns
    assert "shape_type" in base_columns
    assert row == ("保留实例", 5, 6, 7, 90, 0, 0, 1, 1, 0)
    assert base_shape == ("box",)

    snapshot = db.load_snapshot("A00000000")
    item = snapshot.stackScene.items[0]
    assert item.name == "保留实例"
    assert item.visible is True
    assert item.mirrorX is False
    assert item.mirrorY is False
    assert item.showDimensions is True
    assert item.freePlacement is False
    assert snapshot.baseStructures[0].shapeType == "box"
    assert snapshot.stackScene.forcePoints == []


def test_legacy_workspace_is_migrated_once_to_the_first_admin(
    tmp_path,
    monkeypatch,
) -> None:
    database = tmp_path / "central.db"
    users = tmp_path / "users"
    monkeypatch.setattr(db, "DB_PATH", database)
    monkeypatch.setattr(db, "USERS_DIR", users)
    monkeypatch.setattr(main, "DB_PATH", database)
    monkeypatch.setattr(main, "USERS_DIR", users)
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
            CREATE TABLE workspace_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
            INSERT INTO projects VALUES ('main', '升级前项目', '2026-01-01T00:00:00+00:00');
            INSERT INTO base_structures VALUES ('base-1', 'main', '迁移构件', 2, 3, 4, '#E15632', '', 0);
            INSERT INTO stack_scenes VALUES ('main-scene', 'main', '主堆叠场', 1, 0, 0);
            INSERT INTO stack_items VALUES ('stack-1', 'main-scene', '迁移实例', 'base', 'base-1', 5, 6, 7, 0, 0);
            INSERT INTO workspace_state VALUES ('active_project_id', 'main');
            """
        )

    with TestClient(main.app) as first_client:
        login = first_client.post(
            "/api/auth/login",
            json={"username": "A00000000", "password": "000000"},
        )
        assert login.status_code == 200, login.text
        snapshot = first_client.get("/api/project")
        assert snapshot.status_code == 200, snapshot.text
        assert snapshot.json()["project"]["name"] == "升级前项目"
        assert snapshot.json()["baseStructures"][0]["name"] == "迁移构件"
        assert snapshot.json()["stackScene"]["items"][0]["name"] == "迁移实例"

    with TestClient(main.app) as second_client:
        login = second_client.post(
            "/api/auth/login",
            json={"username": "A00000000", "password": "000000"},
        )
        assert login.status_code == 200, login.text
        projects = second_client.get("/api/projects").json()["projects"]
        assert len(projects) == 1
        assert projects[0]["name"] == "升级前项目"

    with sqlite3.connect(db.user_db_path("A00000000")) as conn:
        assert conn.execute("SELECT COUNT(*) FROM projects").fetchone()[0] == 1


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


def test_rotation_gif_export_is_high_resolution_and_animated(client: TestClient) -> None:
    frames = []
    for index in range(12):
        image = Image.new("RGB", (320, 320), (238, 233, 222))
        for x in range(40, 280):
            color = ((x + index * 7) % 255, 80 + index * 5, 210 - index * 8)
            image.putpixel((x, 160), color)
        buffer = io.BytesIO()
        image.save(buffer, format="PNG")
        encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
        frames.append(f"data:image/png;base64,{encoded}")

    response = client.post(
        "/api/project/export/rotate.gif",
        json={
            "projectName": "旋转 GIF 测试",
            "exportedAt": "2026-11-25 10:00",
            "frameDelayMs": 60,
            "frames": frames,
        },
    )
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "image/gif"
    assert "attachment" in response.headers["content-disposition"]
    assert response.content.startswith((b"GIF87a", b"GIF89a"))

    with Image.open(io.BytesIO(response.content)) as gif:
        assert gif.size == (320, 320)
        assert gif.n_frames == 12
        assert gif.info.get("loop") == 0
        assert gif.info.get("duration") == 60

    rejected = client.post(
        "/api/project/export/rotate.gif",
        json={"frames": frames[:7]},
    )
    assert rejected.status_code == 422, rejected.text


def test_rotation_gif_supports_slow_mode_frame_counts(client: TestClient) -> None:
    frames = []
    for index in range(216):
        image = Image.new("RGB", (48, 48), (238, 233, 222))
        draw = ImageDraw.Draw(image)
        left = 4 + (index * 3) % 32
        draw.rectangle((left, 18, left + 8, 30), fill=(225, 86, 50))
        buffer = io.BytesIO()
        image.save(buffer, format="PNG")
        encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
        frames.append(f"data:image/png;base64,{encoded}")

    response = client.post(
        "/api/project/export/rotate.gif",
        json={
            "projectName": "慢速 GIF 测试",
            "exportedAt": "2026-11-25 10:00",
            "frameDelayMs": 60,
            "frames": frames,
        },
    )
    assert response.status_code == 200, response.text
    with Image.open(io.BytesIO(response.content)) as gif:
        assert gif.n_frames == 216, gif.n_frames
        assert gif.info.get("duration") == 60, gif.info
        assert gif.info.get("loop") == 0, gif.info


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
