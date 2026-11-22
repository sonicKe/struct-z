from __future__ import annotations

import os
from datetime import datetime
from pathlib import Path

import requests
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright


BASE_URL = os.environ.get("POWER2D_BASE_URL", "http://127.0.0.1:8010")
OUT = Path(__file__).resolve().parent.parent / "artifacts" / "ui"


def api_session() -> requests.Session:
    session = requests.Session()
    response = session.post(
        f"{BASE_URL}/api/auth/login",
        json={"username": "A00000000", "password": "000000"},
    )
    assert response.status_code == 200, response.text
    return session


def create_json(session: requests.Session, path: str, body: dict) -> dict:
    response = session.post(f"{BASE_URL}{path}", json=body)
    assert response.status_code == 200, response.text
    return response.json()


def leaf_body(name: str) -> dict:
    return {
        "name": name,
        "description": "atomic summary test leaf",
        "kind": "leaf",
        "width": 4200,
        "height": 3200,
        "color": "#4F7CFF",
        "domains": [
            {"id": "dom-vdd", "name": "VDD", "description": "core", "voltage": 0.8},
        ],
        "conditions": [
            {
                "id": "cond-read",
                "domainId": "dom-vdd",
                "scenario": "READ",
                "pvt": "PVT_FAST",
                "voltage": 0.8,
                "temperature": 25,
                "current": 1000,
                "power": 0,
                "basis": "current",
                "date": "2026-11-21",
                "comment": "read peak",
                "custom": {"mode": "fast"},
            },
            {
                "id": "cond-write",
                "domainId": "dom-vdd",
                "scenario": "WRITE",
                "pvt": "PVT_FAST",
                "voltage": 0.8,
                "temperature": 25,
                "current": 1500,
                "power": 0,
                "basis": "current",
                "date": "2026-11-21",
                "comment": "write peak",
                "custom": {},
            },
            {
                "id": "cond-slow",
                "domainId": "dom-vdd",
                "scenario": "READ",
                "pvt": "PVT_SLOW",
                "voltage": 0.8,
                "temperature": 85,
                "current": 2000,
                "power": 0,
                "basis": "current",
                "date": "2026-11-21",
                "comment": "slow corner",
                "custom": {},
            },
            {
                "id": "cond-old",
                "domainId": "dom-vdd",
                "scenario": "READ",
                "pvt": "PVT_FAST",
                "voltage": 0.8,
                "temperature": 25,
                "current": 900,
                "power": 0,
                "basis": "current",
                "date": "2026-11-20",
                "comment": "older date",
                "custom": {"mode": "legacy"},
            },
        ],
        "composition": None,
    }


def composite_body(name: str, child_name: str, child: dict) -> dict:
    return {
        "name": name,
        "description": "atomic summary test composite",
        "kind": "composite",
        "width": 4200,
        "height": 3200,
        "color": "#845EF7",
        "domains": [],
        "conditions": [],
        "composition": {
            "sourceChipName": "ATOM Chip",
            "instances": [
                {
                    "id": f"ci-{name}",
                    "name": child_name,
                    "moduleId": child["id"],
                    "x": 0,
                    "y": 0,
                    "width": 4200,
                    "height": 3200,
                    "color": child["color"],
                    "module": child,
                }
            ],
        },
    }


def summary_cell_texts(page, row) -> tuple[str, str]:
    cells = row.locator("td")
    return cells.nth(cells.count() - 2).inner_text(), cells.nth(cells.count() - 1).inner_text()


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    suffix = datetime.now().strftime("%H%M%S")
    leaf_name = f"ATOM Leaf {suffix}"
    updated_name = f"ATOM Leaf {suffix} v2"
    macro_name = f"ATOM Macro {suffix}"
    upper_name = f"ATOM Upper {suffix}"
    chip_name = f"ATOM Chip {suffix}"
    session = api_session()
    custom_key_response = session.post(f"{BASE_URL}/api/config/keys", json={
        "key": "mode",
        "label": "Mode",
        "type": "text",
        "sortOrder": 1,
    })
    assert custom_key_response.status_code in {200, 409}, custom_key_response.text

    leaf = create_json(session, "/api/modules", leaf_body(leaf_name))
    macro = create_json(session, "/api/modules", composite_body(macro_name, "U001_ATOM", leaf))
    upper = create_json(session, "/api/modules", composite_body(upper_name, "U001_MACRO", macro))
    chip = create_json(session, "/api/chips", {
        "name": chip_name,
        "description": "atomic summary test chip",
        "width": 20000,
        "height": 20000,
        "grid": 100,
        "backgroundColor": "#F8FAFC",
        "instances": [
            {
                "id": "inst-atom-1",
                "name": "U001_ATOM",
                "moduleId": leaf["id"],
                "x": 100,
                "y": 100,
                "width": 4200,
                "height": 3200,
                "color": "#4F7CFF",
                "module": leaf,
            },
            {
                "id": "inst-atom-2",
                "name": "U002_ATOM",
                "moduleId": leaf["id"],
                "x": 9000,
                "y": 100,
                "width": 4200,
                "height": 3200,
                "color": "#22C55E",
                "module": leaf,
            },
            {
                "id": "inst-upper",
                "name": "U001_UPPER",
                "moduleId": upper["id"],
                "x": 100,
                "y": 6000,
                "width": 4200,
                "height": 3200,
                "color": "#845EF7",
                "module": upper,
            },
        ],
    })

    with sync_playwright() as playwright:
        try:
            browser = playwright.chromium.launch(channel="chrome", headless=True)
        except Exception:
            browser = playwright.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1600, "height": 1100})
        errors: list[str] = []
        page.on("console", lambda message: errors.append(f"console:{message.type}: {message.text}") if message.type == "error" else None)
        page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))
        page.goto(BASE_URL, wait_until="networkidle")
        page.fill("#loginUsername", "A00000000")
        page.fill("#loginPassword", "000000")
        page.click("#loginButton")
        page.wait_for_timeout(1100)

        page.locator("#activeChipSelect").select_option(chip["id"])
        page.wait_for_timeout(500)
        assert page.locator("#chipEditorTitle").inner_text() == chip_name
        page.locator("#moduleList .module-list-row").filter(has_text=leaf_name).first.click()
        page.wait_for_timeout(400)

        page.fill("input[data-field='name']", updated_name)
        page.fill("input[data-field='width']", "7200")
        page.fill("input[data-field='height']", "4200")
        page.fill("[data-field='color']", "orange")
        page.wait_for_timeout(350)

        before_power = page.evaluate(
            """(ids) => {
              const { leafId, upperId } = ids;
              const chip = state.activeChip;
              const leafInstances = chip.instances.filter((item) => item.moduleId === leafId);
              const upperInstance = chip.instances.find((item) => item.moduleId === upperId);
              const nested = upperInstance?.module?.composition?.instances?.[0];
              return {
                leafInstances: leafInstances.map((item) => ({
                  x: item.x, y: item.y, width: item.width, height: item.height,
                  color: item.color, moduleName: item.module?.name,
                  moduleWidth: item.module?.width, moduleHeight: item.module?.height,
                })),
                upper: upperInstance ? {
                  width: upperInstance.width, height: upperInstance.height,
                  nestedWidth: nested?.width, nestedHeight: nested?.height,
                  nestedColor: nested?.color,
                  nestedLeafName: nested?.module?.composition?.instances?.[0]?.module?.name,
                  nestedLeafColor: nested?.module?.composition?.instances?.[0]?.color,
                } : null,
                libraryLeaf: state.modules.find((item) => item.id === leafId),
                libraryMacro: state.modules.find((item) => item.name.includes('ATOM Macro')),
                libraryUpper: state.modules.find((item) => item.id === upperId),
                selectedPvt: state.powerFilterPvt,
                groups: chipPowerGroups(chip).map((group) => ({ name: group.name, count: group.count })),
              };
            }""",
            {"leafId": leaf["id"], "upperId": upper["id"]},
        )
        print("ATOMIC_SNAPSHOT:", before_power)
        assert len(before_power["leafInstances"]) == 2
        assert all(item["width"] == 7200 and item["height"] == 4200 for item in before_power["leafInstances"])
        assert all(item["moduleName"] == updated_name for item in before_power["leafInstances"])
        assert before_power["leafInstances"][0]["x"] == 100 and before_power["leafInstances"][0]["y"] == 100
        assert before_power["leafInstances"][0]["color"] == "#F97316"
        assert before_power["leafInstances"][1]["color"] == "#22C55E"
        assert before_power["upper"]["width"] == 7200 and before_power["upper"]["height"] == 4200
        assert before_power["upper"]["nestedWidth"] == 7200
        assert before_power["upper"]["nestedLeafName"] == updated_name
        assert before_power["upper"]["nestedColor"] == "#845EF7"
        assert before_power["upper"]["nestedLeafColor"] == "#F97316"
        assert before_power["libraryLeaf"]["name"] == updated_name
        assert before_power["libraryMacro"]["width"] == 7200
        assert before_power["libraryUpper"]["width"] == 7200
        assert {group["count"] for group in before_power["groups"]} == {1, 2}

        chip_subtitle = page.locator("#chipEditorSubtitle").inner_text()
        print("CHIP_DIMENSIONS:", chip_subtitle)
        assert "20 mm × 20 mm" in chip_subtitle
        leaf_instances = page.locator(f".chip-instance[data-module-id='{leaf['id']}']")
        assert leaf_instances.count() == 2
        assert leaf_instances.locator(".instance-label-line", has_text=" × ").count() == 1
        page.fill("#instanceLabelSize", "20")
        page.fill("#instanceLabelColor", "#f97316")
        page.wait_for_timeout(180)
        label_style = page.locator(f".chip-instance[data-module-id='{leaf['id']}'] .instance-label").first.evaluate(
            "node => ({ size: getComputedStyle(node).fontSize, color: getComputedStyle(node).color })"
        )
        print("LABEL_STYLE:", label_style)
        assert label_style["size"] == "20px"
        assert label_style["color"] == "rgb(249, 115, 22)"

        page.locator("[data-condition-action='edit']").first.click()
        page.wait_for_timeout(200)
        page.fill("#condCurrent", "2500")
        page.locator("#dialogFooter .btn-primary").click()
        page.wait_for_timeout(450)

        power_state = page.evaluate(
            """(ids) => {
              const { leafId, upperId } = ids;
              const leafInstance = state.activeChip.instances.find((item) => item.moduleId === leafId);
              const upperInstance = state.activeChip.instances.find((item) => item.moduleId === upperId);
              return {
                leafPower: leafInstance?.module?.conditions?.[0]?.power,
                leafCurrent: leafInstance?.module?.conditions?.[0]?.current,
                leafComment: leafInstance?.module?.conditions?.[0]?.comment,
                leafCustom: leafInstance?.module?.conditions?.[0]?.custom,
                nestedPower: upperInstance?.module?.composition?.instances?.[0]?.module?.composition?.instances?.[0]?.module?.conditions?.[0]?.power,
              };
            }""",
            {"leafId": leaf["id"], "upperId": upper["id"]},
        )
        print("ATOMIC_POWER:", power_state)
        assert power_state["leafCurrent"] == 2500
        assert power_state["leafPower"] == 2000
        assert power_state["leafComment"] == "read peak"
        assert power_state["leafCustom"] == {"mode": "fast"}
        assert power_state["nestedPower"] == 2000

        page.click(".nav-item[data-page='power']")
        page.wait_for_timeout(350)
        assert page.locator("#page-power").is_visible()
        assert page.locator("#powerResultTable .power-table").count() == 1
        assert page.input_value("#powerFilterPvt") == "PVT_FAST"
        summary_rows = page.locator(".power-table tbody tr")
        assert summary_rows.count() == 2
        leaf_row = summary_rows.filter(has_text=updated_name)
        assert leaf_row.count() == 1
        leaf_cells = leaf_row.locator("td")
        assert leaf_cells.nth(1).inner_text() == "2"
        unit_text, aggregate_text = summary_cell_texts(page, leaf_row)
        footer = page.locator(".power-table tfoot tr")
        print("SUMMARY_FAST:", unit_text, aggregate_text, footer.inner_text())
        assert unit_text == "2.00 W"
        assert aggregate_text == "4.00 W"
        assert footer.locator("td").last.inner_text() == "6.00 W"
        assert page.input_value("#powerFilterPvt") == "PVT_FAST"
        assert page.input_value("#powerFilterDate") == "2026-11-21"
        assert page.locator("#powerFilterDate option").count() == 3

        page.locator("#powerFilterPvt").select_option("PVT_SLOW")
        page.wait_for_timeout(150)
        unit_text, aggregate_text = summary_cell_texts(page, summary_rows.filter(has_text=updated_name))
        print("SUMMARY_SLOW:", unit_text, aggregate_text, footer.inner_text())
        assert unit_text == "1.60 W"
        assert aggregate_text == "3.20 W"
        assert footer.locator("td").last.inner_text() == "4.80 W"

        page.locator("#powerFilterPvt").select_option("PVT_FAST")
        page.locator("#powerFilterScenario").select_option("WRITE")
        page.wait_for_timeout(150)
        unit_text, aggregate_text = summary_cell_texts(page, summary_rows.filter(has_text=updated_name))
        print("SUMMARY_WRITE:", unit_text, aggregate_text, footer.inner_text())
        assert unit_text == "1.20 W"
        assert aggregate_text == "2.40 W"
        assert footer.locator("td").last.inner_text() == "3.60 W"

        page.locator("#powerFilterScenario").select_option("READ")
        page.locator("#powerFilterDate").select_option("2026-11-20")
        page.wait_for_timeout(150)
        unit_text, aggregate_text = summary_cell_texts(page, summary_rows.filter(has_text=updated_name))
        print("SUMMARY_OLD_DATE:", unit_text, aggregate_text, footer.inner_text())
        assert unit_text == "720.0 mW"
        assert aggregate_text == "1.44 W"
        assert footer.locator("td").last.inner_text() == "2.16 W"

        page.locator("#powerFilterDate").select_option("2026-11-21")
        page.locator("#powerFilterScenario").select_option("__all__")
        page.wait_for_timeout(150)
        page.locator("#powerShowDomains").uncheck()
        page.wait_for_timeout(150)
        compact_headers = page.locator(".power-table th").all_inner_texts()
        print("SUMMARY_COMPACT:", compact_headers)
        assert len(compact_headers) == 5
        assert all("VDD" not in header for header in compact_headers)
        page.locator("#powerShowDomains").check()
        page.locator("#powerCustomFilters input[data-power-key='mode']").check()
        page.wait_for_timeout(150)
        custom_headers = page.locator(".power-table th").all_inner_texts()
        print("SUMMARY_CUSTOM:", custom_headers)
        assert any(header.casefold() == "mode" for header in custom_headers)
        assert summary_rows.filter(has_text=updated_name).locator("td").last.inner_text() == "fast"

        with page.expect_download() as download_info:
            page.click("#powerExportBtn")
        download = download_info.value
        exported_path = OUT / f"atomic-summary-{suffix}.xlsx"
        download.save_as(exported_path)
        exported = load_workbook(exported_path)
        sheet = exported["Power"]
        print("EXPORT:", download.suggested_filename, sheet["A1"].value, sheet["A5"].value)
        assert download.suggested_filename.endswith(".xlsx")
        assert sheet["A1"].value.endswith("功耗报告")
        assert sheet["A5"].value == "模块"
        assert sheet["A6"].value == updated_name
        page.wait_for_timeout(250)
        page.screenshot(path=str(OUT / "10-atomic-summary.png"), full_page=True)

        page.wait_for_timeout(1800)
        server_chip = session.get(f"{BASE_URL}/api/chips/{chip['id']}").json()
        server_instances = {item["id"]: item for item in server_chip["instances"]}
        assert server_instances["inst-atom-1"]["width"] == 7200
        assert server_instances["inst-atom-1"]["module"]["name"] == updated_name
        assert server_instances["inst-atom-1"]["module"]["conditions"][0]["power"] == 2000
        assert server_instances["inst-atom-2"]["color"] == "#22C55E"
        assert server_instances["inst-upper"]["width"] == 7200
        nested_leaf = (
            server_instances["inst-upper"]["module"]["composition"]["instances"][0]
            ["module"]["composition"]["instances"][0]
        )
        assert nested_leaf["module"]["name"] == updated_name
        assert nested_leaf["module"]["conditions"][0]["power"] == 2000

        modules = session.get(f"{BASE_URL}/api/modules?scope=mine").json()
        stored_macro = next(item for item in modules if item["id"] == macro["id"])
        stored_upper = next(item for item in modules if item["id"] == upper["id"])
        assert stored_macro["width"] == 7200
        assert stored_macro["composition"]["instances"][0]["width"] == 7200
        assert stored_upper["width"] == 7200
        assert stored_upper["composition"]["instances"][0]["module"]["width"] == 7200
        print("ERRORS:", errors)
        assert not errors
        browser.close()


if __name__ == "__main__":
    main()
