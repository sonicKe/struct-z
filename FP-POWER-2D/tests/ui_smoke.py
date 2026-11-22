from __future__ import annotations

import os
from pathlib import Path

from playwright.sync_api import sync_playwright


BASE_URL = os.environ.get("POWER2D_BASE_URL", "http://127.0.0.1:8010")
OUT = Path(__file__).resolve().parent.parent / "artifacts" / "ui"


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        try:
            browser = playwright.chromium.launch(channel="chrome", headless=True)
        except Exception:
            browser = playwright.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1600, "height": 1000}, device_scale_factor=1)
        errors: list[str] = []
        page.on("console", lambda message: errors.append(f"console:{message.type}: {message.text}") if message.type == "error" else None)
        page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))
        page.goto(BASE_URL, wait_until="networkidle")
        page.screenshot(path=str(OUT / "01-login.png"), full_page=True)
        page.fill("#loginUsername", "A00000000")
        page.fill("#loginPassword", "000000")
        page.click("#loginButton")
        page.wait_for_timeout(1000)
        page.screenshot(path=str(OUT / "02-workspace-empty.png"), full_page=True)

        sample_button = page.locator('[data-chip-empty-action="sample"]')
        if sample_button.count():
            sample_button.click()
            page.wait_for_timeout(1400)
        page.screenshot(path=str(OUT / "03-workspace-sample.png"), full_page=True)
        print("MODULES:", page.locator("#moduleList .module-list-row").count())
        print("INSTANCES:", page.locator(".chip-instance").count())

        left_before = page.locator(".module-zone").bounding_box()["width"]
        splitter = page.locator("#workspaceSplitter").bounding_box()
        page.mouse.move(splitter["x"] + splitter["width"] / 2, splitter["y"] + 320)
        page.mouse.down()
        page.mouse.move(splitter["x"] + splitter["width"] / 2 + 150, splitter["y"] + 320, steps=8)
        page.mouse.up()
        page.wait_for_timeout(250)
        left_after = page.locator(".module-zone").bounding_box()["width"]
        print("SPLITTER_WIDTH:", round(left_before), "->", round(left_after))
        assert left_after > left_before + 80

        page.locator("#moduleList .module-list-row").filter(has_text="CPU Cluster").first.click()
        page.wait_for_timeout(450)
        page.screenshot(path=str(OUT / "04-module-editor.png"), full_page=True)
        print("DOMAIN_CHOICES:", page.locator(".domain-choice").count(), "SELECTED:", page.locator(".domain-choice.selected").count())

        module_color_control = page.locator("#moduleEditor .color-control").first
        page.fill("[data-field='color']", "lightblue")
        page.wait_for_timeout(160)
        module_hint = module_color_control.locator("[data-color-hint-slot]").inner_text()
        print("COLOR_NAME_HINT:", module_hint.replace("\n", " | "))
        print("COLOR_NAME_HEX:", page.input_value("[data-field='colorPicker']").upper())
        assert page.input_value("[data-field='colorPicker']").upper() == "#93C5FD"
        assert "lightblue" in module_hint
        module_id = page.evaluate("() => state.editingModule.id")
        synced_colors = page.evaluate(
            "(id) => state.activeChip.instances.filter((item) => item.moduleId === id).map((item) => item.color)",
            module_id,
        )
        synced_backgrounds = page.evaluate(
            "(id) => state.activeChip.instances.filter((item) => item.moduleId === id).map((item) => getComputedStyle(document.querySelector('[data-instance-id=\"' + item.id + '\"]')).backgroundColor)",
            module_id,
        )
        print("CHIP_COLOR_SYNC_LIGHTBLUE:", synced_colors, synced_backgrounds)
        assert synced_colors and all(color == "#93C5FD" for color in synced_colors)
        assert synced_backgrounds and all(color == "rgb(147, 197, 253)" for color in synced_backgrounds)
        module_color_control.locator("[data-color-family='orange']").click()
        page.wait_for_timeout(120)
        print("COLOR_SHADE_COUNT:", module_color_control.locator("[data-shade-group='orange'] [data-color-choice]").count())
        assert module_color_control.locator("[data-shade-group='orange']").is_visible()
        module_color_control.locator("[data-shade-group='orange'] [data-color-choice]").nth(4).click()
        page.wait_for_timeout(160)
        print("COLOR_SHADE_HEX:", page.input_value("[data-field='colorPicker']").upper())
        assert page.input_value("[data-field='colorPicker']").upper() == "#F97316"
        synced_colors = page.evaluate(
            "(id) => state.activeChip.instances.filter((item) => item.moduleId === id).map((item) => item.color)",
            module_id,
        )
        synced_backgrounds = page.evaluate(
            "(id) => state.activeChip.instances.filter((item) => item.moduleId === id).map((item) => getComputedStyle(document.querySelector('[data-instance-id=\"' + item.id + '\"]')).backgroundColor)",
            module_id,
        )
        print("CHIP_COLOR_SYNC_ORANGE:", synced_colors, synced_backgrounds)
        assert synced_colors and all(color == "#F97316" for color in synced_colors)
        assert synced_backgrounds and all(color == "rgb(249, 115, 22)" for color in synced_backgrounds)
        page.screenshot(path=str(OUT / "04b-color-picker.png"), full_page=True)

        page.locator("[data-condition-action='edit']").first.click()
        page.wait_for_timeout(300)
        print("SCENARIO_SELECT:", page.locator("#condScenario").input_value())
        print("PVT_SELECT:", page.locator("#condPvt").input_value())
        print("VOLTAGE_INPUT_COUNT:", page.locator("#condVoltage").count())
        print("FIXED_VOLTAGE:", page.locator("#condVoltageValue").inner_text())
        page.fill("#condCurrent", "3000")
        page.wait_for_timeout(200)
        print("AUTO_POWER:", page.input_value("#condPower"))
        page.screenshot(path=str(OUT / "05-condition-dialog.png"), full_page=True)
        page.locator("#dialogFooter .btn").first.click()

        before_rows = page.locator(".conditions-table tbody tr").count()
        page.locator("[data-condition-action='import']").first.click()
        page.wait_for_timeout(250)
        page.fill(
            "#conditionImportText",
            "x\ty\tdomain\tscenario\tpvt\tcurrent\tpower\ttemperature\tdate\tcomment\n"
            "5000\t4000\tVDD_CPU\tREAD\tTT_NV_85C\t120\t0\t85\t2026-11-21\timported row",
        )
        page.locator("#dialogFooter .btn-primary").click()
        page.wait_for_timeout(600)
        after_rows = page.locator(".conditions-table tbody tr").count()
        print("IMPORT_ROWS:", before_rows, "->", after_rows)
        print("IMPORTED_SIZE:", page.input_value("[data-field='width']"), page.input_value("[data-field='height']"))
        page.wait_for_timeout(1300)
        print("MODULE_SAVE_BUTTONS:", page.locator("[data-editor-action='save']").count())
        print("MODULE_AUTO_SAVE:", page.locator("#moduleSaveStatus").inner_text())

        before_instances = page.locator(".chip-instance").count()
        page.click("[data-editor-action='add-to-chip']")
        page.wait_for_timeout(650)
        print("ADD_TO_CHIP:", before_instances, "->", page.locator(".chip-instance").count())

        page.click(".nav-item[data-page='power']")
        page.wait_for_timeout(500)
        assert page.locator("#page-power").is_visible()
        assert page.locator(".power-table").count() == 1
        summary_rows = page.locator(".power-table tbody tr").count()
        summary_headers = page.locator(".power-table th").all_inner_texts()
        print("SUMMARY_ROWS:", summary_rows, "HEADERS:", summary_headers)
        assert summary_rows >= 2
        assert page.locator("#powerFilterPvt option").count() >= 1
        assert any("VDD" in header for header in summary_headers)
        assert page.locator("#powerFilterDate").input_value()
        page.locator("#powerShowDomains").uncheck()
        page.wait_for_timeout(120)
        compact_headers = page.locator(".power-table th").all_inner_texts()
        print("SUMMARY_COMPACT_HEADERS:", compact_headers)
        assert not any("VDD" in header for header in compact_headers)
        page.locator("#powerShowDomains").check()
        page.click(".nav-item[data-page='workbench']")
        page.wait_for_timeout(500)
        assert page.locator("#page-workbench").is_visible()

        page.locator(".chip-instance").first.click()
        page.wait_for_timeout(250)
        instance_color_control = page.locator("#instColor").locator("xpath=ancestor::div[contains(@class,'color-control')]")
        page.fill("#instColor", "green")
        page.wait_for_timeout(160)
        print("INSTANCE_COLOR_NAME_HEX:", page.input_value("#instColorPicker").upper())
        assert page.input_value("#instColorPicker").upper() == "#16A34A"
        instance_color_control.locator("[data-color-family='blue']").click()
        page.wait_for_timeout(120)
        instance_color_control.locator("[data-shade-group='blue'] [data-color-choice]").nth(2).click()
        page.wait_for_timeout(160)
        print("INSTANCE_COLOR_SHADE_HEX:", page.input_value("#instColorPicker").upper())
        assert page.input_value("#instColorPicker").upper() == "#93C5FD"
        before_x = page.input_value("#instX")
        first_id = page.locator(".chip-instance").first.get_attribute("data-instance-id")
        second_id = page.locator(".chip-instance").nth(1).get_attribute("data-instance-id")
        first_box = page.locator(".chip-instance").first.bounding_box()
        second_box = page.locator(".chip-instance").nth(1).bounding_box()
        assert first_box is not None and second_box is not None
        page.mouse.move(first_box["x"] + first_box["width"] / 2, first_box["y"] + first_box["height"] / 2)
        page.mouse.down()
        page.mouse.move(second_box["x"] + second_box["width"] / 2, second_box["y"] + second_box["height"] / 2, steps=8)
        page.wait_for_timeout(180)
        print("COLLISION_PREVIEW:", page.locator(".chip-instance.drag-blocked").count(), page.locator(".chip-instance.collision-target").count())
        assert page.locator(".chip-instance.drag-blocked").count() >= 1
        assert page.locator(".chip-instance.collision-target").count() >= 1
        page.screenshot(path=str(OUT / "05b-collision-edge.png"), full_page=True)
        page.mouse.up()
        page.wait_for_timeout(500)
        geometry = page.evaluate("() => state.activeChip.instances.map(({ id, name, x, y, width, height }) => ({ id, name, x, y, width, height }))")
        first_instance = next(instance for instance in geometry if instance["id"] == first_id)
        second_instance = next(instance for instance in geometry if instance["id"] == second_id)
        print("COLLISION_SNAPPED_X:", before_x, "->", page.input_value("#instX"))
        assert abs(int(page.input_value("#instX")) - round(first_instance["x"])) <= 1
        assert abs(first_instance["x"] + first_instance["width"] - second_instance["x"]) <= 1
        assert page.locator(".chip-instance.overlap-existing").count() == 0

        page.locator(".chip-instance").nth(1).click()
        page.wait_for_timeout(220)
        chip_width = page.evaluate("() => state.activeChip.width")
        free_x = chip_width - second_instance["width"]
        page.fill("#instX", str(round(free_x)))
        page.locator("#instY").click()
        page.wait_for_timeout(300)
        page.fill("#instX", str(round(first_instance["x"])))
        page.locator("#instY").click()
        page.wait_for_timeout(260)
        print("COORD_COLLISION_X:", free_x, "->", page.input_value("#instX"))
        assert int(page.input_value("#instX")) == round(first_instance["x"] + first_instance["width"])
        assert page.locator(".chip-instance.overlap-existing").count() == 0

        page.locator(".layer-row input[type='checkbox']").nth(0).check()
        page.locator(".layer-row input[type='checkbox']").nth(1).check()
        page.wait_for_timeout(250)
        page.click("#saveSelectionBtn")
        page.wait_for_timeout(300)
        page.fill("#macroName", "CPU GPU Macro")
        page.locator("#dialogFooter .btn-primary").click()
        page.wait_for_timeout(800)
        print("MODULE_COUNT_AFTER_COMPOSE:", page.locator("#moduleList .module-list-row").count())
        page.screenshot(path=str(OUT / "06-chip-composed.png"), full_page=True)

        page.click(".nav-item[data-page='settings']")
        page.wait_for_timeout(900)
        page.screenshot(path=str(OUT / "07-settings.png"), full_page=True)
        print("CONFIG_COUNTS:", page.locator("#configDomainList .config-option-row").count(), page.locator("#configPvtList .config-option-row").count(), page.locator("#configScenarioList .config-option-row").count())
        print("CONFIG_DOMAIN_TEXT:", page.locator("#configDomainList .config-option-row").first.inner_text())
        page.locator("#configDomainList [data-config-edit]").first.click()
        page.wait_for_timeout(200)
        print("CONFIG_DOMAIN_VOLTAGE:", page.input_value("#configVoltage"))
        page.locator("#dialogFooter .btn").first.click()
        print("ADMIN_ROWS:", page.locator(".user-row").count())
        print("ACCOUNT_HIDDEN:", page.locator("#accountCard").evaluate("node => node.closest('section').hidden"))
        print("INTEGRATION_HIDDEN:", page.locator(".integration-card").evaluate("node => node.hidden"))
        print("PROPERTY_KEYS_VISIBLE:", page.locator("#newPropertyKeyBtn").is_visible())

        page.click(".nav-item[data-page='workbench']")
        page.wait_for_timeout(350)
        page.click("#newModuleBtn")
        page.fill("input[data-field='name']", "UI Test Module")
        page.fill("input[data-field='width']", "1800")
        page.fill("input[data-field='height']", "1200")
        page.locator("[data-condition-action='add']").click()
        page.fill("#condCurrent", "500")
        print("NEW_CONDITION_POWER:", page.input_value("#condPower"))
        page.locator("#dialogFooter .btn-primary").click()
        page.wait_for_timeout(250)
        page.wait_for_timeout(1300)
        print("NEW_MODULE_AUTO_SAVE:", page.locator("#moduleSaveStatus").inner_text())
        print("UI_MODULE_CREATED:", "UI Test Module" in page.locator("#moduleList").inner_text())
        page.screenshot(path=str(OUT / "08-module-created.png"), full_page=True)
        print("ERRORS:", errors)
        print("TITLE:", page.title())
        print("URL:", page.url)
        browser.close()


if __name__ == "__main__":
    main()
