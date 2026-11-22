from __future__ import annotations

import os
import tempfile
from io import BytesIO
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook


TEMP_DATA = Path(tempfile.mkdtemp(prefix="power2d-tests-"))
os.environ["POWER2D_DATA_DIR"] = str(TEMP_DATA)
os.environ["POWER2D_ADMIN_PASSWORD"] = "000000"

from server.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as test_client:
        yield test_client


def login(client: TestClient, username: str, password: str) -> None:
    response = client.post("/api/auth/login", json={"username": username, "password": password})
    assert response.status_code == 200, response.text


def logout(client: TestClient) -> None:
    assert client.post("/api/auth/logout").status_code == 200


def module_body(name: str = "CPU Cluster") -> dict:
    return {
        "name": name,
        "description": "test module",
        "kind": "leaf",
        "width": 4200,
        "height": 3200,
        "color": "#4F7CFF",
        "domains": [
            {"id": "dom-vdd", "name": "VDD_CPU", "description": "core", "voltage": 0.8},
            {"id": "dom-io", "name": "VDDIO", "description": "io", "voltage": 1.8},
        ],
        "conditions": [
            {
                "id": "cond-1",
                "domainId": "dom-vdd",
                "scenario": "MAX_READ",
                "pvt": "TT_0.80V_25C",
                "voltage": 0.8,
                "temperature": 25,
                "current": 1000,
                "power": 0,
                "basis": "current",
                "date": "2026-11-21",
                "comment": "all cores",
                "custom": {"clock": "1.8 GHz"},
            },
            {
                "id": "cond-2",
                "domainId": "dom-io",
                "scenario": "IDLE",
                "pvt": "TT_0.80V_25C",
                "voltage": 1.8,
                "temperature": 25,
                "current": 0,
                "power": 80,
                "basis": "power",
                "date": "2026-11-21",
                "comment": "retention",
                "custom": {},
            },
        ],
    }


def test_power2d_workflow(client: TestClient) -> None:
    login(client, "A00000000", "000000")

    for username in ("A10000001", "A10000002"):
        response = client.post("/api/admin/users", json={"username": username, "role": "user"})
        assert response.status_code == 200, response.text

    users = client.get("/api/admin/users")
    assert users.status_code == 200
    assert len(users.json()["users"]) == 3

    base_config = client.get("/api/config/base")
    assert base_config.status_code == 200
    assert [item["name"] for item in base_config.json()["domains"]] == ["VDD"]
    assert base_config.json()["domains"][0]["voltage"] == pytest.approx(0.8)
    assert [item["name"] for item in base_config.json()["pvts"]] == ["TT_NV_85C"]
    assert [item["name"] for item in base_config.json()["scenarios"]] == ["READ", "WRITE", "IDLE"]

    extra_scenario = client.post(
        "/api/config/base/scenario",
        json={"name": "MAX_READ", "description": "Maximum read stress", "sortOrder": 40},
    )
    assert extra_scenario.status_code == 200, extra_scenario.text
    extra_scenario_id = extra_scenario.json()["id"]
    assert client.post(
        "/api/config/base/scenario",
        json={"name": "max_read", "description": "duplicate"},
    ).status_code == 409
    extra_domain = client.post(
        "/api/config/base/domain",
        json={"name": "VDDIO", "description": "IO supply", "voltage": 1.8, "sortOrder": 20},
    )
    assert extra_domain.status_code == 200, extra_domain.text
    assert extra_domain.json()["voltage"] == pytest.approx(1.8)
    assert client.post(
        "/api/config/base/domain",
        json={"name": "VDD_BAD", "description": "missing voltage"},
    ).status_code == 409
    updated_scenario = client.put(
        f"/api/config/base/scenario/{extra_scenario_id}",
        json={"name": "MAX_READ", "description": "Updated stress", "sortOrder": 45},
    )
    assert updated_scenario.status_code == 200, updated_scenario.text
    assert updated_scenario.json()["description"] == "Updated stress"

    key_response = client.post(
        "/api/config/keys",
        json={"key": "clock", "label": "Clock", "type": "text", "description": "frequency", "sortOrder": 1},
    )
    assert key_response.status_code == 200, key_response.text
    assert client.post("/api/config/keys", json={"key": "clock", "label": "dup"}).status_code == 409
    assert client.post("/api/config/keys", json={"key": "power", "label": "reserved"}).status_code == 422

    projects = client.get("/api/projects")
    assert projects.status_code == 200, projects.text
    assert [item["name"] for item in projects.json()] == ["默认项目1"]
    admin_project_id = projects.json()[0]["id"]
    assert admin_project_id.startswith("prj_")

    logout(client)
    login(client, "A10000001", "000001")

    user_projects = client.get("/api/projects").json()
    assert [item["name"] for item in user_projects] == ["默认项目1"]
    default_project_id = user_projects[0]["id"]
    assert default_project_id != admin_project_id

    shared_config = client.get("/api/config/base").json()
    assert [item["name"] for item in shared_config["domains"]] == ["VDD", "VDDIO"]
    assert [item["name"] for item in shared_config["scenarios"]] == ["READ", "WRITE", "IDLE", "MAX_READ"]
    assert client.post(
        "/api/config/base/scenario",
        json={"name": "USER_EDIT", "description": "forbidden"},
    ).status_code == 403

    created = client.post(
        "/api/modules",
        params={"projectId": default_project_id},
        json=module_body(),
    )
    assert created.status_code == 200, created.text
    module = created.json()
    assert module["projectId"] == default_project_id
    assert module["editable"] is True
    assert module["domains"][0]["voltage"] == pytest.approx(0.8)
    assert module["domains"][1]["voltage"] == pytest.approx(1.8)
    assert module["conditions"][0]["power"] == pytest.approx(800.0)
    assert module["conditions"][1]["current"] == pytest.approx(44.444444)

    duplicate_name = client.post(
        "/api/modules",
        params={"projectId": default_project_id},
        json=module_body(),
    )
    assert duplicate_name.status_code == 409

    tampered_body = module_body("CPU Cluster")
    tampered_body["conditions"][0]["voltage"] = 1.5
    tampered = client.put(f"/api/modules/{module['id']}", json=tampered_body)
    assert tampered.status_code == 200, tampered.text
    assert tampered.json()["conditions"][0]["voltage"] == pytest.approx(0.8)
    assert tampered.json()["conditions"][0]["power"] == pytest.approx(800.0)

    update_body = module_body("CPU Cluster")
    update_body["conditions"][0]["basis"] = "power"
    update_body["conditions"][0]["power"] = 1600
    updated = client.put(f"/api/modules/{module['id']}", json=update_body)
    assert updated.status_code == 200, updated.text
    assert updated.json()["conditions"][0]["current"] == pytest.approx(2000.0)
    module = updated.json()

    composite_body = {
        "name": "Compute Macro",
        "description": "composed test module",
        "kind": "composite",
        "width": 4200,
        "height": 3200,
        "color": "#845EF7",
        "domains": [],
        "conditions": [],
        "composition": {
            "sourceChipName": "Test Chip",
            "instances": [
                {
                    "id": "ci-1",
                    "name": "U001_CPU",
                    "moduleId": module["id"],
                    "x": 0,
                    "y": 0,
                    "width": 4200,
                    "height": 3200,
                    "color": "#4F7CFF",
                    "module": module,
                }
            ],
        },
    }
    composite = client.post("/api/modules", json=composite_body)
    assert composite.status_code == 200, composite.text
    assert composite.json()["kind"] == "composite"

    composite_snapshot = composite.json()
    upper_composite_body = {
        "name": "Compute Subsystem",
        "description": "second level composite",
        "kind": "composite",
        "width": 4200,
        "height": 3200,
        "color": "#0D9488",
        "domains": [],
        "conditions": [],
        "composition": {
            "sourceChipName": "Test Chip",
            "instances": [
                {
                    "id": "ci-2",
                    "name": "U001_MACRO",
                    "moduleId": composite_snapshot["id"],
                    "x": 0,
                    "y": 0,
                    "width": 4200,
                    "height": 3200,
                    "color": "#845EF7",
                    "module": composite_snapshot,
                }
            ],
        },
    }
    upper_composite = client.post("/api/modules", json=upper_composite_body)
    assert upper_composite.status_code == 200, upper_composite.text
    assert upper_composite.json()["kind"] == "composite"

    chip_body = {
        "name": "Test Chip",
        "description": "chip test",
        "width": 10000,
        "height": 8000,
        "grid": 100,
        "backgroundColor": "#F8FAFC",
        "instances": [
            {
                "id": "inst-1",
                "name": "U001_CPU",
                "moduleId": module["id"],
                "x": 100,
                "y": 200,
                "width": 4200,
                "height": 3200,
                "color": "#4F7CFF",
                "module": module,
            },
            {
                "id": "inst-2",
                "name": "U002_CPU",
                "moduleId": module["id"],
                "x": 4500,
                "y": 200,
                "width": 4200,
                "height": 3200,
                "color": "#22C55E",
                "module": module,
            },
            {
                "id": "inst-3",
                "name": "U001_SUBSYSTEM",
                "moduleId": upper_composite.json()["id"],
                "x": 100,
                "y": 3600,
                "width": 4200,
                "height": 3200,
                "color": "#845EF7",
                "module": upper_composite.json(),
            },
        ],
    }
    chip_response = client.post("/api/chips", json=chip_body)
    assert chip_response.status_code == 200, chip_response.text
    chip = chip_response.json()
    assert len(chip["instances"]) == 3
    assert chip["instances"][0]["module"]["name"] == "CPU Cluster"

    color_body = module_body("CPU Cluster")
    color_body["color"] = "#F97316"
    color_updated = client.put(f"/api/modules/{module['id']}", json=color_body)
    assert color_updated.status_code == 200, color_updated.text
    module = color_updated.json()
    synced_chip = client.get(f"/api/chips/{chip['id']}")
    assert synced_chip.status_code == 200, synced_chip.text
    synced_instances = {item["id"]: item for item in synced_chip.json()["instances"]}
    assert synced_instances["inst-1"]["color"] == "#F97316"
    assert synced_instances["inst-1"]["module"]["color"] == "#F97316"
    assert synced_instances["inst-2"]["color"] == "#22C55E"
    assert synced_instances["inst-2"]["module"]["color"] == "#F97316"
    assert synced_instances["inst-1"]["module"]["editable"] is True

    full_body = module_body("CPU Cluster v2")
    full_body["description"] = "atomically propagated module"
    full_body["width"] = 5000
    full_body["height"] = 3600
    full_body["conditions"][0]["current"] = 1200
    full_body["conditions"][0]["comment"] = "updated atomicity"
    full_body["conditions"][0]["custom"] = {"clock": "2.0 GHz"}
    full_body["conditions"][1]["power"] = 90
    full_updated = client.put(f"/api/modules/{module['id']}", json=full_body)
    assert full_updated.status_code == 200, full_updated.text
    module = full_updated.json()

    propagated_chip = client.get(f"/api/chips/{chip['id']}")
    assert propagated_chip.status_code == 200, propagated_chip.text
    propagated = {item["id"]: item for item in propagated_chip.json()["instances"]}
    leaf_instance = propagated["inst-1"]
    assert leaf_instance["name"] == "U001_CPU"
    assert leaf_instance["x"] == pytest.approx(100)
    assert leaf_instance["y"] == pytest.approx(200)
    assert leaf_instance["width"] == pytest.approx(5000)
    assert leaf_instance["height"] == pytest.approx(3600)
    assert leaf_instance["module"]["name"] == "CPU Cluster v2"
    assert leaf_instance["module"]["description"] == "atomically propagated module"
    assert leaf_instance["module"]["conditions"][0]["current"] == pytest.approx(1200)
    assert leaf_instance["module"]["conditions"][0]["comment"] == "updated atomicity"
    assert leaf_instance["module"]["conditions"][0]["custom"] == {"clock": "2.0 GHz"}
    assert propagated["inst-2"]["color"] == "#22C55E"
    assert propagated["inst-2"]["width"] == pytest.approx(5000)

    nested_instance = propagated["inst-3"]
    assert nested_instance["name"] == "U001_SUBSYSTEM"
    assert nested_instance["x"] == pytest.approx(100)
    assert nested_instance["y"] == pytest.approx(3600)
    assert nested_instance["width"] == pytest.approx(5000)
    assert nested_instance["height"] == pytest.approx(3600)
    assert nested_instance["module"]["name"] == "Compute Subsystem"
    assert nested_instance["module"]["width"] == pytest.approx(5000)
    assert nested_instance["module"]["height"] == pytest.approx(3600)
    nested_child = nested_instance["module"]["composition"]["instances"][0]
    assert nested_child["width"] == pytest.approx(5000)
    assert nested_child["height"] == pytest.approx(3600)
    assert nested_child["module"]["name"] == "Compute Macro"
    nested_leaf = nested_child["module"]["composition"]["instances"][0]
    assert nested_leaf["module"]["name"] == "CPU Cluster v2"
    assert nested_leaf["module"]["conditions"][0]["custom"] == {"clock": "2.0 GHz"}

    refreshed_modules = client.get("/api/modules?scope=mine").json()
    refreshed_composite = next(item for item in refreshed_modules if item["id"] == composite_snapshot["id"])
    assert refreshed_composite["width"] == pytest.approx(5000)
    assert refreshed_composite["composition"]["instances"][0]["width"] == pytest.approx(5000)
    assert refreshed_composite["composition"]["instances"][0]["module"]["name"] == "CPU Cluster v2"
    refreshed_upper = next(item for item in refreshed_modules if item["id"] == upper_composite.json()["id"])
    assert refreshed_upper["width"] == pytest.approx(5000)
    assert refreshed_upper["composition"]["instances"][0]["module"]["width"] == pytest.approx(5000)

    other_project = client.post(
        "/api/projects",
        json={"name": "Project B", "description": "project isolation"},
    )
    assert other_project.status_code == 200, other_project.text
    other_project_id = other_project.json()["id"]
    same_name_other_project = client.post(
        "/api/modules",
        params={"projectId": other_project_id},
        json=module_body("CPU Cluster v2"),
    )
    assert same_name_other_project.status_code == 200, same_name_other_project.text
    assert same_name_other_project.json()["projectId"] == other_project_id

    other_project_chip = client.post(
        "/api/chips",
        params={"projectId": other_project_id},
        json={
            "name": "Project B Chip",
            "description": "cross-project reference isolation",
            "width": 10000,
            "height": 8000,
            "grid": 100,
            "backgroundColor": "#F8FAFC",
            "instances": [
                {
                    "id": "inst-project-b",
                    "name": "PROJECT_B_CPU",
                    "moduleId": module["id"],
                    "x": 0,
                    "y": 0,
                    "width": module["width"],
                    "height": module["height"],
                    "color": module["color"],
                    "module": module,
                }
            ],
        },
    )
    assert other_project_chip.status_code == 200, other_project_chip.text

    copied_project = client.post(
        f"/api/projects/{default_project_id}/copy",
        json={"name": "Copied Project", "description": "deep copy"},
    )
    assert copied_project.status_code == 200, copied_project.text
    copied_project_id = copied_project.json()["id"]
    assert copied_project_id != default_project_id
    copied_modules = client.get(
        "/api/modules?scope=mine",
        params={"projectId": copied_project_id},
    ).json()
    assert len(copied_modules) == 3
    assert all(item["projectId"] == copied_project_id for item in copied_modules)
    copied_ids = {item["id"] for item in copied_modules}
    assert not copied_ids.intersection({module["id"], composite_snapshot["id"], upper_composite.json()["id"]})
    copied_cpu = next(item for item in copied_modules if item["name"] == "CPU Cluster v2")
    copied_composite = next(item for item in copied_modules if item["name"] == "Compute Macro")
    copied_upper = next(item for item in copied_modules if item["name"] == "Compute Subsystem")
    assert copied_composite["composition"]["instances"][0]["moduleId"] == copied_cpu["id"]
    assert copied_composite["composition"]["instances"][0]["id"] != "ci-1"
    assert copied_upper["composition"]["instances"][0]["moduleId"] == copied_composite["id"]
    assert copied_upper["composition"]["instances"][0]["id"] != "ci-2"
    assert copied_upper["composition"]["instances"][0]["module"]["composition"]["instances"][0]["id"] != "ci-1"
    copied_chip = client.get(
        "/api/chips?scope=mine",
        params={"projectId": copied_project_id},
    ).json()[0]
    assert all(item["moduleId"] in copied_ids for item in copied_chip["instances"])
    assert all(item["module"]["id"] in copied_ids for item in copied_chip["instances"])
    assert not {item["id"] for item in copied_chip["instances"]}.intersection({"inst-1", "inst-2", "inst-3"})
    copy_update = dict(full_body)
    copy_update["conditions"][0]["comment"] = "copy changed independently"
    assert client.put(f"/api/modules/{copied_cpu['id']}", json=copy_update).status_code == 200
    original_after_copy_update = client.get(f"/api/modules/{module['id']}").json()
    copied_after_update = client.get(f"/api/modules/{copied_cpu['id']}").json()
    assert original_after_copy_update["conditions"][0]["comment"] == "updated atomicity"
    assert copied_after_update["conditions"][0]["comment"] == "copy changed independently"

    isolation_update = dict(full_body)
    isolation_update["description"] = "only project A may change"
    assert client.put(f"/api/modules/{module['id']}", json=isolation_update).status_code == 200
    isolated_chip = client.get(f"/api/chips/{other_project_chip.json()['id']}")
    assert isolated_chip.status_code == 200, isolated_chip.text
    isolated_instance = isolated_chip.json()["instances"][0]
    assert isolated_instance["module"]["description"] == "atomically propagated module"
    assert isolated_instance["module"]["conditions"][0]["comment"] == "updated atomicity"

    assert client.post(f"/api/modules/{module['id']}/share", json={"shared": True}).status_code == 200
    assert client.post(f"/api/chips/{chip['id']}/share", json={"shared": True}).status_code == 200

    exported_module = dict(module_body("Imported CPU"))
    imported = client.post("/api/modules/import", json={"modules": [exported_module]})
    assert imported.status_code == 200, imported.text
    assert imported.json()[0]["name"] == "Imported CPU"

    logout(client)
    login(client, "A10000002", "000002")

    isolated_config = client.get("/api/config/base").json()
    assert [item["name"] for item in isolated_config["domains"]] == ["VDD", "VDDIO"]
    assert [item["name"] for item in isolated_config["scenarios"]] == ["READ", "WRITE", "IDLE", "MAX_READ"]
    assert client.put(
        f"/api/config/base/scenario/{extra_scenario_id}",
        json={"name": "Hacked", "description": "", "sortOrder": 0},
    ).status_code == 403
    assert client.delete(f"/api/config/base/scenario/{extra_scenario_id}").status_code == 403

    modules = client.get("/api/modules?scope=all").json()
    visible_cpu = next(item for item in modules if item["id"] == module["id"])
    assert visible_cpu["editable"] is False
    assert visible_cpu["shared"] is True
    assert all(item["id"] != composite.json()["id"] for item in modules)

    forbidden = client.put(f"/api/modules/{module['id']}", json=module_body("Hacked"))
    assert forbidden.status_code == 403
    assert client.delete(f"/api/modules/{module['id']}").status_code == 403

    chips = client.get("/api/chips?scope=all").json()
    shared_chip = next(item for item in chips if item["id"] == chip["id"])
    assert shared_chip["editable"] is False
    assert client.put(f"/api/chips/{chip['id']}", json={**chip_body, "name": "Hacked"}).status_code == 403

    own_module = client.post("/api/modules", json=module_body("Private module"))
    assert own_module.status_code == 200
    own_client_modules = client.get("/api/modules?scope=mine").json()
    assert all(item["editable"] for item in own_client_modules)
    assert all(item["id"] != module["id"] for item in own_client_modules)

    logout(client)
    login(client, "A00000000", "000000")
    admin_modules = client.get("/api/modules?scope=all").json()
    assert any(item["id"] == module["id"] and not item["editable"] for item in admin_modules)
    assert all(item["id"] != own_module.json()["id"] for item in admin_modules)


def test_power_report_export(client: TestClient) -> None:
    login(client, "A00000000", "000000")
    response = client.post(
        "/api/power-report",
        json={
            "title": "Demo Power Report",
            "chipName": "Demo Chip",
            "filters": ["PVT: TT", "Scenario: READ"],
            "columns": [
                {"label": "Module", "numeric": False},
                {"label": "Count", "numeric": True, "format": "0"},
                {"label": "Power (mW)", "numeric": True, "format": "0.00"},
            ],
            "rows": [["CPU", 2, 1600.0], ["GPU", 1, 2400.0]],
            "totals": ["Total", 3, 4000.0],
            "filename": "demo-power-report.xlsx",
        },
    )
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    workbook = load_workbook(BytesIO(response.content))
    sheet = workbook["Power"]
    assert sheet["A1"].value == "Demo Power Report"
    assert sheet["A5"].value == "Module"
    assert sheet["B6"].value == 2
    assert sheet["C7"].value == 2400
    assert sheet["A8"].value == "Total"
    assert sheet["C5"].fill.fgColor.rgb.endswith("1E3A5F")
