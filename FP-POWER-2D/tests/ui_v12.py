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
    response.raise_for_status()
    return session


def create_json(session: requests.Session, path: str, body: dict, **params) -> dict:
    response = session.post(f"{BASE_URL}{path}", json=body, params=params)
    assert response.ok, response.text
    return response.json()


def module_body(name: str, readings: list[tuple[str, float]]) -> dict:
    return {
        "name": name,
        "description": "v1.2 comparison test module",
        "kind": "leaf",
        "width": 3600,
        "height": 2600,
        "color": "#2563EB",
        "domains": [{"id": "dom-vdd", "name": "VDD", "description": "", "voltage": 0.8}],
        "conditions": [
            {
                "id": f"cond-{index}",
                "domainId": "dom-vdd",
                "scenario": "READ",
                "pvt": "TT_NV_85C",
                "voltage": 0.8,
                "temperature": 85,
                "current": current,
                "power": 0,
                "basis": "current",
                "date": reading_date,
                "comment": f"v1.2 comparison reading {index}",
                "custom": {},
            }
            for index, (reading_date, current) in enumerate(readings)
        ],
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    suffix = datetime.now().strftime("%H%M%S")
    module_name = f"V12 Compare {suffix}"
    project_a = create_json(api_session(), "/api/projects", {"name": f"V12 A {suffix}", "description": ""})
    project_b = create_json(api_session(), "/api/projects", {"name": f"V12 B {suffix}", "description": ""})
    module_a = create_json(
        api_session(),
        "/api/modules",
        module_body(module_name, [("2026-11-19", 800), ("2026-11-20", 1000), ("2026-11-21", 1500)]),
        projectId=project_a["id"],
    )
    create_json(
        api_session(),
        "/api/modules",
        module_body(module_name, [("2026-11-21", 2000)]),
        projectId=project_b["id"],
    )
    chip = create_json(
        api_session(),
        "/api/chips",
        {
            "name": f"V12 Chip {suffix}",
            "description": "v1.2 floorplan",
            "width": 12000,
            "height": 8000,
            "grid": 100,
            "backgroundColor": "#F8FAFC",
            "instances": [
                {
                    "id": f"inst-a-{suffix}",
                    "name": f"{module_name}_0",
                    "moduleId": module_a["id"],
                    "x": 300,
                    "y": 300,
                    "width": module_a["width"],
                    "height": module_a["height"],
                    "color": module_a["color"],
                    "module": module_a,
                }
            ],
        },
        projectId=project_a["id"],
    )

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
        page.wait_for_timeout(1000)

        assert page.locator("#projectSelect").count() == 1
        assert page.locator("#newProjectBtn").is_visible()
        assert page.locator("#copyProjectBtn").is_visible()
        page.locator("#projectSelect").select_option(project_a["id"])
        page.wait_for_timeout(700)
        page.locator("#activeChipSelect").select_option(chip["id"])
        page.wait_for_timeout(500)

        page.click(".nav-item[data-page='power']")
        page.wait_for_selector("#powerFloorplanPanel .power-floorplan-instance")
        assert page.locator("#powerSingleView").is_visible()
        assert page.locator("#powerFloorplanMetric option").count() == 2
        assert page.locator("#powerFloorplanHeat").is_checked()
        page.locator("#powerFloorplanMetric").select_option("density")
        page.wait_for_timeout(250)
        assert "功耗密度" in page.locator("#powerFloorplanPanel").inner_text()
        page.screenshot(path=str(OUT / "12-v12-single-power-floorplan.png"), full_page=True)

        page.click("#powerModeTabs [data-power-mode='compare']")
        page.wait_for_timeout(350)
        assert page.locator("#powerCompareView").is_visible()
        project_chip = page.locator(f"[data-compare-project='{project_b['id']}']")
        if "active" not in (project_chip.get_attribute("class") or ""):
            project_chip.click()
        for reading_date in ("2026-11-19", "2026-11-20", "2026-11-21"):
            date_chip = page.locator(f"[data-compare-date='{reading_date}']")
            assert date_chip.count() == 1, reading_date
            if "active" not in (date_chip.get_attribute("class") or ""):
                date_chip.click()
        page.locator("#powerFilterPvt").select_option("TT_NV_85C")
        page.locator("#powerFilterScenario").select_option("READ")
        page.locator("#powerFilterDomain").select_option("VDD")
        page.wait_for_timeout(500)

        compare_row = page.locator(".compare-power-table tbody tr").filter(has_text=module_name)
        assert compare_row.count() == 1
        assert compare_row.locator(".date-fallback").count() >= 1
        assert page.locator("#powerCompareStats").inner_text().strip()
        for chart_type in ("bar", "stacked", "line"):
            page.click(f"#powerChartTypeTabs [data-chart-type='{chart_type}']")
            page.wait_for_timeout(220)
            assert page.locator("#powerCompareChart svg").count() == 1, chart_type
        page.screenshot(path=str(OUT / "13-v12-compare-power.png"), full_page=True)

        with page.expect_download() as download_info:
            page.click("#powerExportBtn")
        download = download_info.value
        export_path = OUT / f"v12-compare-{suffix}.xlsx"
        download.save_as(export_path)
        workbook = load_workbook(export_path)
        sheet = workbook["Power"]
        values = [cell.value for row in sheet.iter_rows() for cell in row]
        assert "跨项目功耗对比" in values
        assert module_name in values

        page.click(".nav-item[data-page='workbench']")
        page.wait_for_timeout(250)
        page.click("#newProjectBtn")
        page.fill("#projectName", f"V12 UI {suffix}")
        page.click("#dialogFooter .btn-primary")
        page.wait_for_timeout(900)
        created_project_id = page.evaluate("() => state.activeProjectId")
        assert page.input_value("#projectSelect") == created_project_id
        page.click("#copyProjectBtn")
        page.fill("#copyProjectName", f"V12 UI Copy {suffix}")
        page.click("#dialogFooter .btn-primary")
        page.wait_for_timeout(900)
        copied_project_id = page.evaluate("() => state.activeProjectId")
        assert copied_project_id != created_project_id
        assert page.input_value("#projectSelect") == copied_project_id

        print("V12_PROJECTS:", page.locator("#projectSelect option").count())
        print("V12_COMPARE_ROWS:", compare_row.count())
        print("V12_EXPORT:", export_path.name)
        print("ERRORS:", errors)
        assert not errors
        browser.close()


if __name__ == "__main__":
    main()
