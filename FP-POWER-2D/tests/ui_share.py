from __future__ import annotations

import os
from pathlib import Path

import requests
from playwright.sync_api import sync_playwright


BASE_URL = os.environ.get("POWER2D_BASE_URL", "http://127.0.0.1:8010")
OUT = Path(__file__).resolve().parent.parent / "artifacts" / "ui"


def ensure_user(username: str) -> None:
    session = requests.Session()
    session.post(f"{BASE_URL}/api/auth/login", json={"username": "A00000000", "password": "000000"})
    response = session.post(f"{BASE_URL}/api/admin/users", json={"username": username, "role": "user"})
    assert response.status_code in {200, 409}, response.text


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    ensure_user("A10000055")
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
        page.fill("#loginUsername", "A00000000")
        page.fill("#loginPassword", "000000")
        page.click("#loginButton")
        page.wait_for_timeout(700)

        if page.locator('[data-chip-empty-action="sample"]').count():
            page.locator('[data-chip-empty-action="sample"]').click()
            page.wait_for_timeout(1200)
        page.locator("#moduleList").get_by_text("CPU Cluster", exact=True).first.click()
        page.wait_for_timeout(250)
        module_share = page.locator("[data-editor-action='share']")
        if module_share.inner_text().strip() == "共享":
            module_share.click()
            page.wait_for_timeout(800)
        if page.locator("#chipShareBtn").inner_text().strip() == "共享":
            page.click("#chipShareBtn")
            page.wait_for_timeout(800)
        page.click("#logoutBtn")
        page.wait_for_timeout(500)

        page.fill("#loginUsername", "A10000055")
        page.fill("#loginPassword", "000055")
        page.click("#loginButton")
        page.wait_for_timeout(900)
        assert page.locator("#editorModuleTitle").count() == 0
        page.screenshot(path=str(OUT / "08-shared-workbench.png"), full_page=True)
        print("SHARED_CHIP_READONLY:", page.locator("#chipShareBtn").is_disabled())
        page.locator("#moduleScopeTabs [data-scope='shared']").click()
        page.wait_for_timeout(250)
        page.locator("#moduleList").get_by_text("CPU Cluster", exact=True).first.click()
        page.wait_for_timeout(400)
        page.screenshot(path=str(OUT / "09-shared-module-readonly.png"), full_page=True)
        print("SAVE_BUTTON_COUNT:", page.locator("[data-editor-action='save']").count())
        print("READONLY_NOTE:", page.locator(".readonly-note").first.inner_text())
        assert not page.locator("#chipAddModuleBtn").is_disabled()
        assert page.locator("#moduleList [data-module-add]").first.is_enabled()
        page.once("dialog", lambda dialog: dialog.accept())
        page.locator("#moduleList [data-module-add]").first.click()
        page.wait_for_timeout(1400)
        print("READONLY_CHIP_COPY_EDITABLE:", not page.locator("#chipShareBtn").is_disabled())
        assert not page.locator("#chipShareBtn").is_disabled()
        print("ERRORS:", errors)
        browser.close()


if __name__ == "__main__":
    main()
