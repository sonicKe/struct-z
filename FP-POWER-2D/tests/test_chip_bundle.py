from __future__ import annotations

import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("POWER2D_DATA_DIR", str(Path(tempfile.mkdtemp(prefix="power2d-bundle-"))))
os.environ.setdefault("POWER2D_ADMIN_PASSWORD", "000000")

from server.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as test_client:
        response = test_client.post(
            "/api/auth/login",
            json={"username": "A00000000", "password": "000000"},
        )
        assert response.status_code == 200, response.text
        yield test_client
        test_client.post("/api/auth/logout")


def module_body(name: str, current: float = 100.0, width: float = 3000.0) -> dict:
    return {
        "name": name,
        "description": "bundle test",
        "kind": "leaf",
        "width": width,
        "height": 2000,
        "color": "#4F7CFF",
        "domains": [{"id": "dom-vdd", "name": "VDD", "description": "core", "voltage": 0.8}],
        "conditions": [
            {
                "id": "cond-1",
                "domainId": "dom-vdd",
                "scenario": "READ",
                "pvt": "TT_0.80V_25C",
                "voltage": 0.8,
                "temperature": 25,
                "current": current,
                "power": 0,
                "basis": "current",
                "date": "2026-12-07",
                "comment": "",
                "custom": {},
            }
        ],
    }


def chip_body(name: str, module: dict) -> dict:
    return {
        "name": name,
        "description": "",
        "width": 10000,
        "height": 8000,
        "grid": 100,
        "backgroundColor": "#F8FAFC",
        "instances": [
            {
                "id": "inst-seed",
                "name": f"{module['name']}_0",
                "moduleId": module["id"],
                "x": 0,
                "y": 0,
                "width": module["width"],
                "height": module["height"],
                "color": module["color"],
                "module": module,
            }
        ],
    }


def new_project(client: TestClient, name: str) -> str:
    response = client.post("/api/projects", json={"name": name, "description": ""})
    assert response.status_code == 200, response.text
    return response.json()["id"]


def create_module(client: TestClient, project_id: str, body: dict) -> dict:
    response = client.post(f"/api/modules?projectId={project_id}", json=body)
    assert response.status_code == 200, response.text
    return response.json()


def create_chip(client: TestClient, project_id: str, body: dict) -> dict:
    response = client.post(f"/api/chips?projectId={project_id}", json=body)
    assert response.status_code == 200, response.text
    return response.json()


def count_named(client: TestClient, project_id: str, name: str) -> int:
    listed = client.get(f"/api/modules?projectId={project_id}").json()
    # The list also carries modules other users shared, so count by name.
    return len([entry for entry in listed if entry["name"] == name])


def test_chip_bundle_import_links_instances_to_new_modules(client: TestClient) -> None:
    source_project = new_project(client, "Bundle source")
    module = create_module(client, source_project, module_body("Bundle CPU"))
    chip = create_chip(client, source_project, chip_body("Bundle chip", module))

    target_project = new_project(client, "Bundle target")
    response = client.post(
        f"/api/chips/import?projectId={target_project}",
        json={"chips": [chip], "modules": [module]},
    )
    assert response.status_code == 200, response.text
    imported = response.json()
    assert len(imported) == 1

    instance = imported[0]["instances"][0]
    assert instance["moduleId"] != module["id"]
    assert instance["moduleId"].startswith("mod_")
    assert instance["module"]["name"] == "Bundle CPU"
    assert instance["module"]["id"] == instance["moduleId"]

    target_modules = client.get(f"/api/modules?projectId={target_project}").json()
    assert instance["moduleId"] in {entry["id"] for entry in target_modules}


def test_editing_imported_module_propagates_to_chip(client: TestClient) -> None:
    source_project = new_project(client, "Bundle edit source")
    module = create_module(client, source_project, module_body("Bundle GPU", current=100.0))
    chip = create_chip(client, source_project, chip_body("Bundle edit chip", module))

    target_project = new_project(client, "Bundle edit target")
    imported = client.post(
        f"/api/chips/import?projectId={target_project}",
        json={"chips": [chip], "modules": [module]},
    ).json()[0]
    instance = imported["instances"][0]
    module_id = instance["moduleId"]

    updated_body = module_body("Bundle GPU", current=640.0, width=4200.0)
    updated = client.put(f"/api/modules/{module_id}", json=updated_body)
    assert updated.status_code == 200, updated.text

    reloaded = client.get(f"/api/chips/{imported['id']}").json()
    linked = reloaded["instances"][0]
    assert linked["width"] == 4200.0
    assert linked["module"]["width"] == 4200.0
    assert abs(float(linked["module"]["conditions"][0]["current"]) - 640.0) < 1e-6
    assert abs(float(linked["module"]["conditions"][0]["power"]) - 512.0) < 1e-6


def test_reimport_reuses_modules_without_duplicates(client: TestClient) -> None:
    source_project = new_project(client, "Bundle repeat source")
    module = create_module(client, source_project, module_body("Bundle SRAM"))
    chip = create_chip(client, source_project, chip_body("Bundle repeat chip", module))

    target_project = new_project(client, "Bundle repeat target")
    payload = {"chips": [chip], "modules": [module]}
    first = client.post(f"/api/chips/import?projectId={target_project}", json=payload).json()[0]
    count_after_first = count_named(client, target_project, "Bundle SRAM")

    second = client.post(f"/api/chips/import?projectId={target_project}", json=payload).json()[0]
    count_after_second = count_named(client, target_project, "Bundle SRAM")

    assert count_after_first == 1
    assert count_after_second == 1
    assert second["id"] != first["id"]
    assert second["instances"][0]["moduleId"] == first["instances"][0]["moduleId"]


def test_composite_children_are_remapped(client: TestClient) -> None:
    source_project = new_project(client, "Bundle composite source")
    leaf = create_module(client, source_project, module_body("Bundle leaf"))
    composite_body = {
        "name": "Bundle cluster",
        "description": "",
        "kind": "composite",
        "width": 3000,
        "height": 2000,
        "color": "#4F7CFF",
        "domains": [],
        "conditions": [],
        "composition": {
            "sourceChipName": "seed",
            "instances": [
                {
                    "id": "ci-1",
                    "name": "Bundle leaf_0",
                    "moduleId": leaf["id"],
                    "x": 0,
                    "y": 0,
                    "width": leaf["width"],
                    "height": leaf["height"],
                    "color": leaf["color"],
                    "module": leaf,
                }
            ],
        },
    }
    composite = create_module(client, source_project, composite_body)
    chip = create_chip(client, source_project, chip_body("Bundle composite chip", composite))

    target_project = new_project(client, "Bundle composite target")
    imported = client.post(
        f"/api/chips/import?projectId={target_project}",
        json={"chips": [chip], "modules": [composite, leaf]},
    ).json()[0]

    new_composite_id = imported["instances"][0]["moduleId"]
    assert new_composite_id != composite["id"]
    new_composite = client.get(f"/api/modules/{new_composite_id}").json()
    child = new_composite["composition"]["instances"][0]

    target_modules = {entry["name"]: entry["id"] for entry in client.get(f"/api/modules?projectId={target_project}").json()}
    assert child["moduleId"] == target_modules["Bundle leaf"]
    assert child["moduleId"] != leaf["id"]
    assert child["module"]["id"] == child["moduleId"]
