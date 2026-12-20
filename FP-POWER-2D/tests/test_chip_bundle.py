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


def test_chip_instance_orientation_and_scenario_persist(client: TestClient) -> None:
    project_id = new_project(client, "Orientation persist")
    module = create_module(client, project_id, module_body("Orientation CPU"))
    body = chip_body("Orientation chip", module)
    body["instances"][0].update(
        {
            "rotation": 90,
            "mirrorX": True,
            "mirrorY": False,
            "scenario": "IDLE",
            "width": 2000,
            "height": 3000,
        }
    )
    created = create_chip(client, project_id, body)
    instance = created["instances"][0]
    assert instance["rotation"] == 90
    assert instance["mirrorX"] is True
    assert instance["mirrorY"] is False
    assert instance["scenario"] == "IDLE"
    assert instance["width"] == 2000
    assert instance["height"] == 3000

    reloaded = client.get(f"/api/chips/{created['id']}").json()
    assert reloaded["instances"][0]["rotation"] == 90
    assert reloaded["instances"][0]["mirrorX"] is True
    assert reloaded["instances"][0]["scenario"] == "IDLE"


def test_rotated_instance_footprint_swaps_when_module_resizes(client: TestClient) -> None:
    project_id = new_project(client, "Orientation propagation")
    module = create_module(client, project_id, module_body("Orientation leaf"))
    body = chip_body("Orientation resize chip", module)
    body["instances"][0].update(
        {
            "rotation": 90,
            "mirrorY": True,
            "scenario": "WRITE",
            "width": 2000,
            "height": 3000,
        }
    )
    chip = create_chip(client, project_id, body)

    updated_body = module_body("Orientation leaf", width=4000.0)
    updated_body["height"] = 1000.0
    updated = client.put(f"/api/modules/{module['id']}", json=updated_body)
    assert updated.status_code == 200, updated.text

    reloaded = client.get(f"/api/chips/{chip['id']}").json()
    instance = reloaded["instances"][0]
    assert instance["width"] == 1000.0
    assert instance["height"] == 4000.0
    assert instance["rotation"] == 90
    assert instance["mirrorY"] is True
    assert instance["scenario"] == "WRITE"
    assert instance["module"]["width"] == 4000.0
    assert instance["module"]["height"] == 1000.0


def test_rotated_composite_child_propagates_through_rotated_chip_instance(client: TestClient) -> None:
    project_id = new_project(client, "Orientation composite")
    leaf = create_module(client, project_id, module_body("Orientation composite leaf"))
    composite_body = {
        "name": "Orientation composite",
        "description": "",
        "kind": "composite",
        "width": 2000,
        "height": 3000,
        "color": "#4F7CFF",
        "domains": [],
        "conditions": [],
        "composition": {
            "sourceChipName": "seed",
            "instances": [
                {
                    "id": "ci-1",
                    "name": "Orientation composite leaf_0",
                    "moduleId": leaf["id"],
                    "x": 0,
                    "y": 0,
                    "width": 2000,
                    "height": 3000,
                    "color": leaf["color"],
                    "rotation": 90,
                    "mirrorX": True,
                    "mirrorY": False,
                    "scenario": "READ",
                    "module": leaf,
                }
            ],
        },
    }
    composite = create_module(client, project_id, composite_body)
    saved_composite = client.get(f"/api/modules/{composite['id']}").json()
    saved_child = saved_composite["composition"]["instances"][0]
    assert saved_child["rotation"] == 90
    assert saved_child["mirrorX"] is True
    assert saved_child["scenario"] == "READ"

    chip_body_data = chip_body("Orientation composite chip", composite)
    chip_body_data["instances"][0].update(
        {
            "rotation": 90,
            "mirrorX": False,
            "mirrorY": True,
            "scenario": "IDLE",
            "width": 3000,
            "height": 2000,
        }
    )
    chip = create_chip(client, project_id, chip_body_data)

    updated_leaf = module_body("Orientation composite leaf", width=4000.0)
    updated_leaf["height"] = 1000.0
    response = client.put(f"/api/modules/{leaf['id']}", json=updated_leaf)
    assert response.status_code == 200, response.text

    reloaded_composite = client.get(f"/api/modules/{composite['id']}").json()
    child = reloaded_composite["composition"]["instances"][0]
    assert child["width"] == 1000.0
    assert child["height"] == 4000.0
    assert child["rotation"] == 90
    assert child["mirrorX"] is True
    assert child["scenario"] == "READ"
    assert reloaded_composite["width"] == 2000.0
    assert reloaded_composite["height"] == 4000.0

    reloaded_chip = client.get(f"/api/chips/{chip['id']}").json()
    instance = reloaded_chip["instances"][0]
    assert instance["width"] == 4000.0
    assert instance["height"] == 2000.0
    assert instance["rotation"] == 90
    assert instance["mirrorY"] is True
    assert instance["scenario"] == "IDLE"


def test_chip_scenario_profiles_persist_and_remap(client: TestClient) -> None:
    project_id = new_project(client, "Scenario profiles")
    module = create_module(client, project_id, module_body("Profile CPU"))
    chip_data = chip_body("Profile chip", module)
    second_instance = dict(chip_data["instances"][0])
    second_instance.update({"id": "inst-seed-2", "name": "Profile CPU_1", "x": 4000})
    chip_data["instances"].append(second_instance)
    chip_data["scenarioProfiles"] = [
        {
            "id": "scn-video",
            "name": "视频播放",
            "description": "two instances",
            "assignments": {"inst-seed": "READ", "inst-seed-2": "IDLE"},
            "createdAt": "2026-12-20T00:00:00+00:00",
            "updatedAt": "2026-12-20T00:00:00+00:00",
        },
        {
            "id": "scn-idle",
            "name": "待机",
            "description": "",
            "assignments": {"inst-seed-2": "READ"},
            "createdAt": "2026-12-20T00:00:00+00:00",
            "updatedAt": "2026-12-20T00:00:00+00:00",
        },
    ]
    chip_data["activeScenarioProfileId"] = "scn-video"
    chip = create_chip(client, project_id, chip_data)
    assert chip["activeScenarioProfileId"] == "scn-video"
    assert [profile["name"] for profile in chip["scenarioProfiles"]] == ["视频播放", "待机"]
    assert chip["scenarioProfiles"][0]["assignments"] == {"inst-seed": "READ", "inst-seed-2": "IDLE"}

    chip["activeScenarioProfileId"] = "scn-idle"
    chip["scenarioProfiles"][1]["assignments"] = {"inst-seed": "READ", "inst-seed-2": "IDLE"}
    updated = client.put(f"/api/chips/{chip['id']}", json=chip)
    assert updated.status_code == 200, updated.text
    reloaded = client.get(f"/api/chips/{chip['id']}").json()
    assert reloaded["activeScenarioProfileId"] == "scn-idle"
    assert reloaded["scenarioProfiles"][1]["assignments"] == {"inst-seed": "READ", "inst-seed-2": "IDLE"}

    def assignments_by_instance_name(payload: dict, profile_index: int) -> dict[str, str]:
        names = {instance["id"]: instance["name"] for instance in payload["instances"]}
        return {
            names[instance_id]: scenario
            for instance_id, scenario in payload["scenarioProfiles"][profile_index]["assignments"].items()
        }

    duplicated = client.post(f"/api/chips/{reloaded['id']}/duplicate?projectId={project_id}").json()
    duplicated_ids = {instance["id"] for instance in duplicated["instances"]}
    assert set(duplicated["scenarioProfiles"][0]["assignments"]).issubset(duplicated_ids)
    assert assignments_by_instance_name(duplicated, 0) == {"Profile CPU_0": "READ", "Profile CPU_1": "IDLE"}
    assert assignments_by_instance_name(duplicated, 1) == {"Profile CPU_0": "READ", "Profile CPU_1": "IDLE"}

    target_project = new_project(client, "Scenario profiles import")
    imported = client.post(
        f"/api/chips/import?projectId={target_project}",
        json={"chips": [reloaded], "modules": [module]},
    ).json()[0]
    imported_ids = {instance["id"] for instance in imported["instances"]}
    assert set(imported["scenarioProfiles"][0]["assignments"]).issubset(imported_ids)
    assert assignments_by_instance_name(imported, 0) == {"Profile CPU_0": "READ", "Profile CPU_1": "IDLE"}

    copied_project = client.post(
        f"/api/projects/{project_id}/copy",
        json={"name": "Scenario profiles copied", "description": ""},
    ).json()
    copied_chips = client.get(f"/api/chips?projectId={copied_project['id']}").json()
    copied_chip = next(entry for entry in copied_chips if entry["name"] == "Profile chip")
    copied_ids = {instance["id"] for instance in copied_chip["instances"]}
    assert set(copied_chip["scenarioProfiles"][0]["assignments"]).issubset(copied_ids)
    assert assignments_by_instance_name(copied_chip, 0) == {"Profile CPU_0": "READ", "Profile CPU_1": "IDLE"}
    assert copied_chip["activeScenarioProfileId"] == "scn-idle"
