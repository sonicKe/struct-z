from __future__ import annotations

import os

import requests
from playwright.sync_api import sync_playwright


BASE_URL = os.environ.get("POWER2D_BASE_URL", "http://127.0.0.1:8010")


def ensure_user(username: str) -> None:
    session = requests.Session()
    session.post(f"{BASE_URL}/api/auth/login", json={"username": "A00000000", "password": "000000"})
    response = session.post(f"{BASE_URL}/api/admin/users", json={"username": username, "role": "user"})
    assert response.status_code in {200, 409}, response.text


def main() -> None:
    ensure_user("A10000077")
    with sync_playwright() as playwright:
        try:
            browser = playwright.chromium.launch(channel="chrome", headless=True)
        except Exception:
            browser = playwright.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1600, "height": 1000})
        errors: list[str] = []
        page.on("console", lambda message: errors.append(f"console:{message.type}: {message.text}") if message.type == "error" else None)
        page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))
        page.goto(BASE_URL, wait_until="networkidle")
        page.fill("#loginUsername", "A10000077")
        page.fill("#loginPassword", "000077")
        page.click("#loginButton")
        page.wait_for_timeout(900)

        assert page.locator("#moduleList .module-list-row").count() == 0
        assert page.locator(".chip-instance").count() == 0
        page.click("#newModuleBtn")
        page.fill("[data-field='name']", "Basic Auto Module")
        page.fill("[data-field='width']", "1234")
        page.wait_for_timeout(1200)
        assert page.locator("[data-editor-action='save']").count() == 0
        print("MODULE_AUTO_STATUS:", page.locator("#moduleSaveStatus").inner_text())

        empty_add = page.locator("#chipCanvasEmpty .empty-orbit-button")
        assert empty_add.count() == 1
        assert empty_add.evaluate("node => node.tagName") == "BUTTON"
        empty_add.click()
        page.wait_for_timeout(300)
        assert page.locator("#appDialog").evaluate("node => node.open")
        print("EMPTY_PLUS_PICKER_ROWS:", page.locator("[data-picker-add-module]").count())
        assert page.locator("[data-picker-add-module]").count() >= 1
        page.locator("#dialogFooter .btn").first.click()
        page.wait_for_timeout(200)

        page.locator("#moduleList [data-module-add]").first.click()
        page.wait_for_timeout(1100)
        print("AUTO_CHIP_TITLE:", page.locator("#chipEditorTitle").inner_text())
        print("AUTO_CHIP_INSTANCES:", page.locator(".chip-instance").count())
        assert page.locator("#chipEditorTitle").inner_text() == "Untitled Chip"
        assert page.locator(".chip-instance").count() == 1

        page.wait_for_timeout(700)
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(800)
        assert page.locator(".chip-instance").count() == 1
        page.locator("#moduleList .module-list-row").filter(has_text="Basic Auto Module").first.click()
        page.wait_for_timeout(350)
        print("PERSISTED_WIDTH:", page.input_value("[data-field='width']"))
        assert page.input_value("[data-field='width']") == "1234"

        page.click("#chipAddModuleBtn")
        page.wait_for_timeout(300)
        print("CHIP_ADD_MODULE_PICKER_ROWS:", page.locator("[data-picker-add-module]").count())
        assert page.locator("[data-picker-add-module]").count() >= 1
        page.locator("[data-picker-add-module]").first.click()
        page.wait_for_timeout(1000)
        print("CHIP_ADD_MODULE_INSTANCES:", page.locator(".chip-instance").count())
        assert page.locator(".chip-instance").count() == 2
        print("CHIP_OVERLAP_MARKERS:", page.locator(".chip-instance.overlap-existing").count())
        assert page.locator(".chip-instance.overlap-existing").count() == 0

        page.click(".nav-item[data-page='settings']")
        page.wait_for_timeout(450)
        print("ACCOUNT_HIDDEN:", page.locator("#accountCard").evaluate("node => node.closest('section').hidden"))
        print("INTEGRATION_HIDDEN:", page.locator(".integration-card").evaluate("node => node.hidden"))
        print("PROPERTY_KEYS_VISIBLE:", page.locator("#newPropertyKeyBtn").is_visible())
        assert page.locator("#accountCard").evaluate("node => node.closest('section').hidden")
        assert page.locator(".integration-card").evaluate("node => node.hidden")
        assert page.locator("#newPropertyKeyBtn").is_visible()
        print("ERRORS:", errors)
        assert not errors
        browser.close()


if __name__ == "__main__":
    main()
