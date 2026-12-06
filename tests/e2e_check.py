from __future__ import annotations

import csv
import io
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parent.parent
CHROME = Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe")
ARTIFACTS = ROOT / "artifacts"


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def wait_until_ready(base_url: str, timeout: float = 20.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(f"{base_url}/api/health", timeout=0.75) as response:
                if response.status == 200:
                    return
        except OSError:
            time.sleep(0.15)
    raise RuntimeError("Test server did not become ready")


def item_metric(page, item_id: str) -> dict:
    return page.evaluate(
        """
        (id) => {
          const app = window.__STRUCTZ__.app;
          const display = window.__STRUCTZ__.getStackDisplay(app.snapshot);
          const metric = display.metrics.find((entry) => entry.item.id === id);
          if (!metric) return null;
          return {
            id,
            x: metric.x,
            y: metric.y,
            z: metric.z,
            height: metric.height,
            width: metric.width,
            depth: metric.depth,
          };
        }
        """,
        item_id,
    )


def client_point(page, item_id: str) -> dict:
    return page.evaluate(
        """
        (id) => {
          const app = window.__STRUCTZ__.app;
          const display = window.__STRUCTZ__.getStackDisplay(app.snapshot);
          const metric = display.metrics.find((entry) => entry.item.id === id);
          return window.__STRUCTZ__.stages.stack.worldToClient(
            metric.x,
            metric.y,
            metric.z + metric.height / 2,
          );
        }
        """,
        item_id,
    )


def drag(page, item_id: str, dx: float, dy: float) -> None:
    point = client_point(page, item_id)
    page.mouse.move(point["x"], point["y"])
    page.mouse.down()
    page.mouse.move(point["x"] + dx, point["y"] + dy, steps=12)
    page.mouse.up()
    page.wait_for_timeout(500)


def jitter_click(page, item_id: str, dx: float = 2, dy: float = 1) -> None:
    point = client_point(page, item_id)
    page.mouse.move(point["x"], point["y"])
    page.mouse.down()
    page.mouse.move(point["x"] + dx, point["y"] + dy, steps=2)
    page.mouse.up()
    page.wait_for_timeout(350)


def main() -> None:
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    temp_dir = Path(tempfile.mkdtemp(prefix="struct-z-e2e-"))
    log_path = temp_dir / "server.log"
    log_handle = log_path.open("w", encoding="utf-8")
    port = free_port()
    base_url = f"http://127.0.0.1:{port}"
    env = os.environ.copy()
    env["STACKFORM_DB"] = str(temp_dir / "e2e.db")
    env["STACKFORM_USERS_DIR"] = str(temp_dir / "users")
    creation_flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    server = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "server.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(port),
        ],
        cwd=ROOT,
        env=env,
        stdout=log_handle,
        stderr=subprocess.STDOUT,
        creationflags=creation_flags,
    )

    try:
        wait_until_ready(base_url)

        with sync_playwright() as playwright:
            launch_options = {
                "headless": True,
                "args": ["--use-angle=swiftshader", "--enable-webgl", "--hide-scrollbars"],
            }
            if CHROME.exists():
                launch_options["executable_path"] = str(CHROME)
            browser = playwright.chromium.launch(**launch_options)
            context = browser.new_context(
                viewport={"width": 1920, "height": 1080},
                device_scale_factor=1,
                accept_downloads=True,
            )
            page = context.new_page()
            errors: list[str] = []
            page.on(
                "console",
                lambda message: errors.append(f"console: {message.text}")
                if message.type == "error"
                else None,
            )
            page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))

            page.goto(f"{base_url}/structz", wait_until="networkidle")
            assert page.url == f"{base_url}/?next=%2Fstructz", page.url
            assert page.locator(".tool-card").count() == 4
            assert page.locator(".tool-card.is-ready").count() == 2
            assert page.locator(".tool-card.is-wip").count() == 2
            assert page.locator("#tool-structz").get_attribute("href") == "/structz"
            assert page.locator("#tools-section").is_hidden()
            assert page.locator("#login-form").is_visible()
            page.screenshot(path=str(ARTIFACTS / "e2e-home.png"))

            page.fill("#login-username", "A00000000")
            page.fill("#login-password", "000000")
            page.click('#login-form button[type="submit"]')
            page.wait_for_url(f"{base_url}/structz", timeout=15000)
            page.wait_for_load_state("networkidle")
            assert "3D堆叠" in page.title()
            assert "构栈" not in page.title()

            page.goto(f"{base_url}/", wait_until="networkidle")
            page.locator("#member-panel").wait_for(state="visible")
            assert "A00000000" in page.locator("#header-user").inner_text()
            assert page.locator("#admin-panel-btn").is_visible()
            assert page.locator("#tools-section").is_visible()
            assert page.locator(".tool-card").first.is_visible()
            icon_box = page.locator(".tool-card.is-ready .tool-icon").first.bounding_box()
            assert icon_box and icon_box["width"] >= 70 and icon_box["height"] >= 70, icon_box
            assert page.evaluate(
                "() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()"
            ) == "#f3efe5"
            page.screenshot(path=str(ARTIFACTS / "e2e-home-member.png"))

            page.click("#admin-panel-btn")
            page.wait_for_selector("#admin-modal .user-row", timeout=5000)
            assert "A00000000" in page.locator("#user-list").inner_text()
            page.keyboard.press("Escape")
            assert page.locator("#admin-modal").is_hidden()

            sample = context.request.post(f"{base_url}/api/project/sample", data={})
            assert sample.ok, sample.text()
            page.goto(f"{base_url}/structz?debug=1", wait_until="networkidle")
            page.wait_for_selector(".stack-row", timeout=15000)
            page.wait_for_timeout(900)

            assert page.locator(".object-card").count() == 6
            assert page.locator(".stack-row").count() == 4
            assert page.locator("#view-tabs .view-tab").all_inner_texts() == [
                "透视",
                "俯视",
                "仰视",
                "前视",
                "后视",
                "左视",
                "右视",
            ]
            page.screenshot(path=str(ARTIFACTS / "e2e-perspective.png"))

            page.click("#add-force-point-btn")
            page.wait_for_timeout(700)
            force_state = page.evaluate(
                """
                () => {
                  const app = window.__STRUCTZ__.app;
                  const stage = window.__STRUCTZ__.stages.stack;
                  const point = app.snapshot.stackScene.forcePoints[0];
                  const meshes = [];
                  stage.content.traverse((child) => {
                    if (child.isMesh) meshes.push(child);
                  });
                  return {
                    count: app.snapshot.stackScene.forcePoints.length,
                    active: stage.forceField?.active === true,
                    visuals: stage.forceLayer.children.length,
                    vertexColors: meshes.some(
                      (mesh) => mesh.material.vertexColors
                        && Boolean(mesh.geometry.getAttribute('color')),
                    ),
                    subdivided: meshes.some(
                      (mesh) => mesh.geometry.getAttribute('position')?.count > 500,
                    ),
                    direction: point?.direction,
                    x: point?.x,
                    y: point?.y,
                  };
                }
                """
            )
            assert force_state["count"] == 1, force_state
            assert force_state["active"] is True, force_state
            assert force_state["visuals"] >= 3, force_state
            assert force_state["vertexColors"] is True, force_state
            assert force_state["subdivided"] is True, force_state
            assert force_state["direction"] == "up", force_state
            assert page.locator("#force-point-count").inner_text() == "1"

            page.check('[data-force-style="grayscale"]')
            page.locator('[data-force-style="opacity"]').fill("55")
            page.locator('[data-force-field="strength"]').fill("0")
            page.wait_for_timeout(700)
            force_style = page.evaluate(
                """
                () => {
                  const scene = window.__STRUCTZ__.app.snapshot.stackScene;
                  const meshes = [];
                  window.__STRUCTZ__.stages.stack.content.traverse((child) => {
                    if (child.isMesh && child.material.vertexColors) meshes.push(child);
                  });
                  const grayscaleVertex = meshes.some((mesh) => {
                    const colors = mesh.geometry.getAttribute('color');
                    if (!colors) return false;
                    for (let index = 0; index < colors.count; index += 1) {
                      const r = colors.getX(index);
                      const g = colors.getY(index);
                      const b = colors.getZ(index);
                      if (Math.abs(r - g) < 0.008 && Math.abs(g - b) < 0.008) return true;
                    }
                    return false;
                  });
                  return {
                    forceGrayscale: scene.forceGrayscale,
                    forceOpacity: scene.forceOpacity,
                    transparent: meshes.some((mesh) => mesh.material.transparent),
                    opacity: meshes[0]?.material.opacity,
                    grayscaleVertex,
                  };
                }
                """
            )
            assert force_style["forceGrayscale"] is True, force_style
            assert force_style["forceOpacity"] == 0.55, force_style
            assert force_style["transparent"] is True, force_style
            assert abs(force_style["opacity"] - 0.55) < 1e-6, force_style
            assert force_style["grayscaleVertex"] is True, force_style

            page.click('[data-force-direction="down"]')
            page.locator('[data-force-field="x"]').fill("1.5")
            page.locator('[data-force-field="strength"]').fill("150")
            page.wait_for_timeout(700)
            force_edited = page.evaluate(
                """
                () => {
                  const point = window.__STRUCTZ__.app.snapshot.stackScene.forcePoints[0];
                  return {
                    direction: point.direction,
                    x: point.x,
                    strength: point.strength,
                    active: window.__STRUCTZ__.stages.stack.forceField.active,
                  };
                }
                """
            )
            assert force_edited == {
                "direction": "down",
                "x": 1.5,
                "strength": 1.5,
                "active": True,
            }, force_edited
            page.screenshot(path=str(ARTIFACTS / "e2e-force-field.png"))

            page.click("[data-delete-force]")
            page.wait_for_timeout(500)
            force_removed = page.evaluate(
                """
                () => ({
                  count: window.__STRUCTZ__.app.snapshot.stackScene.forcePoints.length,
                  visuals: window.__STRUCTZ__.stages.stack.forceLayer.children.length,
                  active: window.__STRUCTZ__.stages.stack.forceField.active,
                })
                """
            )
            assert force_removed == {"count": 0, "visuals": 0, "active": False}, force_removed

            page.locator("label.auto-toggle:has(#stack-dimensions-toggle)").click()
            page.wait_for_timeout(450)
            dimension_state = page.evaluate(
                """
                () => ({
                  enabled: window.__STRUCTZ__.app.ui.showDimensions,
                  stackToggle: document.getElementById('stack-dimensions-toggle').checked,
                  baseToggle: document.getElementById('base-dimensions-toggle').checked,
                  compositeToggle: document.getElementById('composite-dimensions-toggle').checked,
                  baseAnnotations: window.__STRUCTZ__.stages.base.dimensionLayer.children.length,
                  compositeAnnotations: window.__STRUCTZ__.stages.composite.dimensionLayer.children.length,
                  stackAnnotations: window.__STRUCTZ__.stages.stack.dimensionLayer.children.length,
                })
                """
            )
            assert dimension_state["enabled"] is True, dimension_state
            assert dimension_state["stackToggle"] and dimension_state["baseToggle"]
            assert dimension_state["compositeToggle"], "dimension toggles were not synchronized"
            assert dimension_state["baseAnnotations"] >= 2, dimension_state
            assert dimension_state["compositeAnnotations"] >= 2, dimension_state
            assert dimension_state["stackAnnotations"] >= 2, dimension_state

            assert page.locator("#stack-help-tips").is_visible()
            page.click("#help-btn")
            page.wait_for_selector(".help-modal", timeout=5000)
            help_state = page.evaluate(
                """
                () => ({
                  sections: document.querySelectorAll('.help-modal .help-section').length,
                  tips: document.getElementById('stack-help-tips').innerText,
                  hasClose: Boolean(document.querySelector('[data-help-close]')),
                })
                """
            )
            assert help_state["sections"] >= 4, help_state
            assert "Shift" in help_state["tips"], help_state
            assert help_state["hasClose"] is True, help_state
            page.wait_for_timeout(300)
            page.screenshot(path=str(ARTIFACTS / "e2e-help.png"))
            page.click("[data-help-close]")
            page.wait_for_selector(".help-modal", state="detached", timeout=5000)

            dimension_item_id = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.stackScene.items[0].id"
            )
            page.locator(f'[data-stack-id="{dimension_item_id}"]').click()
            page.wait_for_timeout(250)
            annotations_before_instance_toggle = page.evaluate(
                "() => window.__STRUCTZ__.stages.stack.dimensionLayer.children.length"
            )
            page.locator('[data-stack-field="showDimensions"]').uncheck()
            page.wait_for_timeout(450)
            instance_dimensions = page.evaluate(
                """
                (id) => ({
                  showDimensions: window.__STRUCTZ__.app.snapshot.stackScene.items.find((item) => item.id === id).showDimensions,
                  annotations: window.__STRUCTZ__.stages.stack.dimensionLayer.children.length,
                  rowPressed: document.querySelector(`[data-toggle-dimensions="${id}"]`).getAttribute('aria-pressed'),
                })
                """,
                dimension_item_id,
            )
            assert instance_dimensions["showDimensions"] is False, instance_dimensions
            assert instance_dimensions["rowPressed"] == "false", instance_dimensions
            assert instance_dimensions["annotations"] <= annotations_before_instance_toggle - 2, instance_dimensions

            sprite_scale_before = page.evaluate(
                """
                () => {
                  const layer = window.__STRUCTZ__.stages.stack.dimensionLayer;
                  for (const group of layer.children) {
                    const sprite = group.children.find((child) => child.isSprite);
                    if (sprite) return sprite.scale.x;
                  }
                  return null;
                }
                """
            )
            page.locator("#dimension-font-select").select_option("1.5")
            page.wait_for_timeout(550)
            dimension_font = page.evaluate(
                """
                () => {
                  const stage = window.__STRUCTZ__.stages.stack;
                  let spriteScale = null;
                  for (const group of stage.dimensionLayer.children) {
                    const sprite = group.children.find((child) => child.isSprite);
                    if (sprite) {
                      spriteScale = sprite.scale.x;
                      break;
                    }
                  }
                  return {
                    appScale: window.__STRUCTZ__.app.ui.dimensionFontScale,
                    stageScale: stage.dimensionFontScale,
                    spriteScale,
                  };
                }
                """
            )
            assert dimension_font["appScale"] == 1.5, dimension_font
            assert dimension_font["stageScale"] == 1.5, dimension_font
            assert sprite_scale_before and dimension_font["spriteScale"] > sprite_scale_before * 1.4, dimension_font
            page.screenshot(path=str(ARTIFACTS / "e2e-dimensions.png"))

            composite_id = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.compositeStructures[0].id"
            )
            renamed_composite = "门架·重命名"
            page.locator("#composite-name-input").fill(renamed_composite)
            page.wait_for_timeout(600)
            assert page.evaluate(
                "(id) => window.__STRUCTZ__.app.snapshot.compositeStructures.find((item) => item.id === id).name",
                composite_id,
            ) == renamed_composite, "composite rename did not update the snapshot"
            assert renamed_composite in page.locator("#stack-source-select").inner_text()

            page.locator("#coord-origin-select").select_option("zero")
            page.click("#add-stack-item-btn")
            page.wait_for_function(
                "() => window.__STRUCTZ__.app.snapshot.stackScene.items.length === 5"
            )
            page.wait_for_timeout(350)
            auto_stack = page.evaluate(
                """
                (name) => {
                  const app = window.__STRUCTZ__.app;
                  const item = app.snapshot.stackScene.items.find((entry) => entry.name === name);
                  const metric = window.__STRUCTZ__.getStackDisplay(app.snapshot).metrics.find(
                    (entry) => entry.item.id === item.id,
                  );
                  return {
                    id: item.id,
                    name: item.name,
                    x: item.x,
                    y: item.y,
                    width: metric.width,
                    depth: metric.depth,
                  };
                }
                """,
                f"{renamed_composite} 0",
            )
            assert auto_stack["name"] == f"{renamed_composite} 0", "stack auto numbering did not start at 0"
            assert abs(auto_stack["x"] - auto_stack["width"] / 2) < 1e-6, "zero-point X default failed"
            assert abs(auto_stack["y"] - auto_stack["depth"] / 2) < 1e-6, "zero-point Y default failed"
            assert float(page.locator('[data-stack-field="x"]').input_value()) == 0
            page.locator(f'[data-stack-id="{auto_stack["id"]}"] [data-delete-stack]').click(force=True)
            page.wait_for_function(
                "() => window.__STRUCTZ__.app.snapshot.stackScene.items.length === 4"
            )
            page.locator("#coord-origin-select").select_option("center")

            page.locator(".object-card").first.click()
            page.locator('[data-base-field="length"]').fill("8.6")
            page.wait_for_timeout(700)
            assert page.locator("#base-dims").inner_text().startswith("8.60"), "base dimensions did not refresh"
            base_size = page.evaluate(
                """
                () => {
                  const stage = window.__STRUCTZ__.stages.base;
                  const group = stage.content.children[0];
                  const mesh = group.children.find((child) => child.isMesh);
                  mesh.geometry.computeBoundingBox();
                  const box = mesh.geometry.boundingBox;
                  return {
                    x: box.max.x - box.min.x,
                    y: box.max.y - box.min.y,
                    z: box.max.z - box.min.z,
                  };
                }
                """
            )
            assert abs(base_size["x"] - 8.6) < 0.1, f"base preview mesh did not update: {base_size}"

            page.locator('[data-base-field="shapeType"]').select_option("cylinder")
            page.wait_for_timeout(500)
            cylinder_shape = page.evaluate(
                """
                () => {
                  const app = window.__STRUCTZ__.app;
                  const base = app.snapshot.baseStructures.find((item) => item.id === app.ui.baseId);
                  const stage = window.__STRUCTZ__.stages.base;
                  const group = stage.content.children[0];
                  const mesh = group.children.find((child) => child.isMesh);
                  mesh.geometry.computeBoundingBox();
                  const box = mesh.geometry.boundingBox;
                  return {
                    shapeType: base.shapeType,
                    geometryType: mesh.geometry.type,
                    meshShapeType: mesh.userData.shapeType,
                    width: box.max.x - box.min.x,
                    depth: box.max.y - box.min.y,
                    height: box.max.z - box.min.z,
                    cardText: document.querySelector('[data-base-id] .object-copy span').textContent,
                  };
                }
                """
            )
            assert cylinder_shape["shapeType"] == "cylinder", cylinder_shape
            assert cylinder_shape["geometryType"] == "CylinderGeometry", cylinder_shape
            assert cylinder_shape["meshShapeType"] == "cylinder", cylinder_shape
            assert abs(cylinder_shape["width"] - 8.6) < 0.05, cylinder_shape
            assert abs(cylinder_shape["depth"] - 5.2) < 0.05, cylinder_shape
            assert abs(cylinder_shape["height"] - 0.32) < 0.05, cylinder_shape
            assert cylinder_shape["cardText"].startswith("圆柱体"), cylinder_shape

            page.locator('[data-base-field="shapeType"]').select_option("sphere")
            page.wait_for_timeout(500)
            sphere_shape = page.evaluate(
                """
                () => {
                  const app = window.__STRUCTZ__.app;
                  const base = app.snapshot.baseStructures.find((item) => item.id === app.ui.baseId);
                  const mesh = window.__STRUCTZ__.stages.base.content.children[0]
                    .children.find((child) => child.isMesh);
                  return {
                    shapeType: base.shapeType,
                    geometryType: mesh.geometry.type,
                    meshShapeType: mesh.userData.shapeType,
                  };
                }
                """
            )
            assert sphere_shape == {
                "shapeType": "sphere",
                "geometryType": "SphereGeometry",
                "meshShapeType": "sphere",
            }, sphere_shape

            page.locator('[data-base-field="shapeType"]').select_option("wirebond")
            page.wait_for_timeout(500)
            wirebond_shape = page.evaluate(
                """
                () => {
                  const app = window.__STRUCTZ__.app;
                  const base = app.snapshot.baseStructures.find((item) => item.id === app.ui.baseId);
                  const mesh = window.__STRUCTZ__.stages.base.content.children[0]
                    .children.find((child) => child.isMesh);
                  return {
                    shapeType: base.shapeType,
                    geometryType: mesh.geometry.type,
                    meshShapeType: mesh.userData.shapeType,
                    cardText: document.querySelector('[data-base-id] .object-copy span').textContent,
                  };
                }
                """
            )
            assert wirebond_shape["shapeType"] == "wirebond", wirebond_shape
            assert wirebond_shape["geometryType"] == "TubeGeometry", wirebond_shape
            assert wirebond_shape["meshShapeType"] == "wirebond", wirebond_shape
            assert wirebond_shape["cardText"].startswith("键合线"), wirebond_shape
            assert page.locator('[data-wire-point][data-wire-axis]').count() == 6
            page.locator('[data-wire-point="start"][data-wire-axis="x"]').fill("-1.35")
            page.locator('[data-wire-point="start"][data-wire-axis="y"]').fill("0.3")
            page.locator('[data-wire-point="start"][data-wire-axis="z"]').fill("0.1")
            page.locator('[data-wire-point="end"][data-wire-axis="x"]').fill("1.4")
            page.locator('[data-wire-point="end"][data-wire-axis="y"]').fill("-0.45")
            page.locator('[data-wire-point="end"][data-wire-axis="z"]').fill("0.35")
            page.wait_for_timeout(500)
            wire_endpoints = page.evaluate(
                """
                () => {
                  const app = window.__STRUCTZ__.app;
                  const base = app.snapshot.baseStructures.find((item) => item.id === app.ui.baseId);
                  const mesh = window.__STRUCTZ__.stages.base.content.children[0]
                    .children.find((child) => child.isMesh);
                  const bounds = mesh.geometry.boundingBox;
                  return {
                    wireStart: base.wireStart,
                    wireEnd: base.wireEnd,
                    geometryType: mesh.geometry.type,
                    hasBounds: Boolean(bounds) || mesh.geometry.boundingBox !== null,
                  };
                }
                """
            )
            assert wire_endpoints["wireStart"] == {"x": -1.35, "y": 0.3, "z": 0.1}, wire_endpoints
            assert wire_endpoints["wireEnd"] == {"x": 1.4, "y": -0.45, "z": 0.35}, wire_endpoints
            assert wire_endpoints["geometryType"] == "TubeGeometry", wire_endpoints
            page.locator('[data-base-field="shapeType"]').select_option("box")
            page.wait_for_timeout(400)

            target_id = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.stackScene.items[2].id"
            )
            target_row = page.locator(f'[data-stack-id="{target_id}"]')

            page.click('[data-view="top"]')
            page.wait_for_timeout(450)
            edge_pick = page.evaluate(
                """
                () => {
                  const stage = window.__STRUCTZ__.stages.stack;
                  const app = window.__STRUCTZ__.app;
                  const metrics = window.__STRUCTZ__.getStackDisplay(app.snapshot).metrics;
                  for (const metric of metrics) {
                    if (!metric.valid || metric.item.visible === false) continue;
                    for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                      const point = stage.worldToClient(
                        metric.x + sx * (metric.width / 2 + 0.45),
                        metric.y + sy * (metric.depth / 2 + 0.45),
                        metric.z + metric.height / 2,
                      );
                      stage.setPointer({ clientX: point.x, clientY: point.y });
                      stage.raycaster.setFromCamera(stage.pointer, stage.activeCamera);
                      const meshHits = stage.raycaster
                        .intersectObjects(stage.content.children, true)
                        .filter((hit) => hit.object.isMesh);
                      if (!meshHits.length) {
                        return {
                          picked: stage.pickItem({ clientX: point.x, clientY: point.y }),
                          candidateItemId: metric.item.id,
                        };
                      }
                    }
                  }
                  return { picked: null, candidateItemId: null, noCandidate: true };
                }
                """
            )
            assert not edge_pick.get("noCandidate"), "could not find an empty area beside a stack item"
            assert edge_pick["picked"] is None, (
                f"empty space beside an item still selected it: {edge_pick}"
            )
            target_row.click()
            target_original = item_metric(page, target_id)
            page.locator('[data-stack-field="x"]').fill("0.1")
            page.locator('[data-stack-field="y"]').fill("0.1")
            page.wait_for_timeout(400)
            positions_before_jitter = page.evaluate(
                """
                () => Object.fromEntries(
                  window.__STRUCTZ__.app.snapshot.stackScene.items.map((item) => [
                    item.id,
                    { x: item.x, y: item.y, z: item.z },
                  ])
                )
                """
            )
            other_stack_id = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.stackScene.items[3].id"
            )
            page.locator(f'[data-stack-id="{other_stack_id}"]').click()
            jitter_click(page, target_id)
            selected_after_jitter = page.evaluate(
                "() => window.__STRUCTZ__.app.ui.stackId"
            )
            positions_after_jitter = page.evaluate(
                """
                () => Object.fromEntries(
                  window.__STRUCTZ__.app.snapshot.stackScene.items.map((item) => [
                    item.id,
                    { x: item.x, y: item.y, z: item.z },
                  ])
                )
                """
            )
            assert selected_after_jitter is not None, "3D jitter click did not select a stack item"
            assert positions_after_jitter == positions_before_jitter, (
                f"selection click drifted the stack item: {positions_before_jitter} -> {positions_after_jitter}"
            )
            target_row.click()
            page.locator('[data-stack-field="x"]').fill(str(target_original["x"]))
            page.locator('[data-stack-field="y"]').fill(str(target_original["y"]))
            page.wait_for_timeout(400)
            before_top = item_metric(page, target_id)
            drag(page, target_id, 72, 28)
            after_top = item_metric(page, target_id)
            assert abs(after_top["x"] - before_top["x"]) > 0.2, f"top drag X failed: {before_top} -> {after_top}"
            assert abs(after_top["y"] - before_top["y"]) > 0.1, f"top drag Y failed: {before_top} -> {after_top}"
            page.screenshot(path=str(ARTIFACTS / "e2e-top.png"))

            page.locator('[data-stack-field="x"]').fill("12")
            page.locator('[data-stack-field="y"]').fill("0")
            page.wait_for_timeout(500)
            numeric = item_metric(page, target_id)
            assert numeric["x"] == 12 and numeric["y"] == 0, f"numeric edit failed: {numeric}"

            page.click('[data-view="front"]')
            page.wait_for_timeout(450)
            target_row.click()
            before_front = item_metric(page, target_id)
            drag(page, target_id, 36, 0)
            after_front = item_metric(page, target_id)
            assert abs(after_front["x"] - before_front["x"]) > 0.1, "front drag did not change X"
            assert abs(after_front["z"] - before_front["z"]) < 1e-6, "automatic Z changed during front drag"

            page.locator('[data-stack-field="y"]').fill("8")
            page.wait_for_timeout(350)
            page.click('[data-view="left"]')
            page.wait_for_timeout(450)
            target_row.click()
            before_left = item_metric(page, target_id)
            drag(page, target_id, 36, -36)
            after_left = item_metric(page, target_id)
            assert abs(after_left["y"] - before_left["y"]) > 0.1, "left drag did not change Y"
            assert abs(after_left["z"] - before_left["z"]) < 1e-6, "automatic Z changed during left drag"

            page.click('[data-view="back"]')
            page.wait_for_timeout(450)
            target_row.click()
            before_back = item_metric(page, target_id)
            drag(page, target_id, -36, 0)
            after_back = item_metric(page, target_id)
            assert abs(after_back["x"] - before_back["x"]) > 0.1, "back drag did not change X"
            assert abs(after_back["z"] - before_back["z"]) < 1e-6, "automatic Z changed during back drag"
            page.screenshot(path=str(ARTIFACTS / "e2e-back.png"))

            page.click('[data-view="right"]')
            page.wait_for_timeout(450)
            target_row.click()
            before_right = item_metric(page, target_id)
            drag(page, target_id, 36, -36)
            after_right = item_metric(page, target_id)
            assert abs(after_right["y"] - before_right["y"]) > 0.1, "right drag did not change Y"
            assert abs(after_right["z"] - before_right["z"]) < 1e-6, "automatic Z changed during right drag"
            page.screenshot(path=str(ARTIFACTS / "e2e-right.png"))

            page.click('[data-view="bottom"]')
            page.wait_for_timeout(450)
            target_row.click()
            before_bottom = item_metric(page, target_id)
            drag(page, target_id, 60, -30)
            after_bottom = item_metric(page, target_id)
            assert abs(after_bottom["x"] - before_bottom["x"]) > 0.15, "bottom drag did not change X"
            assert abs(after_bottom["y"] - before_bottom["y"]) > 0.1, "bottom drag did not change Y"
            assert abs(after_bottom["z"] - before_bottom["z"]) < 1e-6, "automatic Z changed during bottom drag"
            bottom_floor = page.evaluate(
                """
                () => ({
                  grid: window.__STRUCTZ__.stages.stack.grid.visible,
                  shadowPlane: window.__STRUCTZ__.stages.stack.shadowPlane.visible,
                })
                """
            )
            assert bottom_floor == {"grid": False, "shadowPlane": False}, bottom_floor
            page.screenshot(path=str(ARTIFACTS / "e2e-bottom.png"))

            page.locator("label.auto-toggle:has(#auto-stack-toggle)").click()
            page.wait_for_function(
                "() => !document.getElementById('auto-stack-toggle').checked"
            )
            page.wait_for_timeout(350)
            page.click('[data-view="left"]')
            target_row.click()
            before_manual = item_metric(page, target_id)
            drag(page, target_id, 0, -60)
            after_manual = item_metric(page, target_id)
            assert after_manual["z"] > before_manual["z"] + 0.1, "manual Z drag failed"

            page.click('[data-view="back"]')
            target_row.click()
            before_back_manual = item_metric(page, target_id)
            drag(page, target_id, 0, -45)
            after_back_manual = item_metric(page, target_id)
            assert after_back_manual["z"] > before_back_manual["z"] + 0.1, "manual back-view Z drag failed"

            page.click('[data-view="right"]')
            target_row.click()
            before_right_manual = item_metric(page, target_id)
            drag(page, target_id, 0, -45)
            after_right_manual = item_metric(page, target_id)
            assert after_right_manual["z"] > before_right_manual["z"] + 0.1, "manual right-view Z drag failed"

            page.locator('[data-stack-field="z"]').fill("2.5")
            page.wait_for_timeout(450)
            manual_numeric = item_metric(page, target_id)
            assert abs(manual_numeric["z"] - 2.5) < 1e-6, f"manual Z edit failed: {manual_numeric}"

            page.locator("label.auto-toggle:has(#auto-stack-toggle)").click()
            page.wait_for_function(
                "() => document.getElementById('auto-stack-toggle').checked"
            )
            page.wait_for_timeout(450)
            auto_again = item_metric(page, target_id)
            assert abs(auto_again["z"]) < 1e-6, f"automatic Z did not recompute: {auto_again}"

            first_id = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.stackScene.items[0].id"
            )
            page.locator(f'[data-stack-id="{first_id}"] [data-direction="1"]').click()
            page.wait_for_timeout(350)
            order_after_down = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.stackScene.items.map((item) => item.id)"
            )
            assert order_after_down[1] == first_id, "stack order down failed"
            page.locator(f'[data-stack-id="{first_id}"] [data-direction="-1"]').click()
            page.wait_for_timeout(350)
            order_restored = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.stackScene.items.map((item) => item.id)"
            )
            assert order_restored[0] == first_id, "stack order up failed"

            target_row.click()
            renamed_stack = "自定义堆叠实例"
            page.locator('[data-stack-field="name"]').fill(renamed_stack)
            page.locator('[data-stack-field="rotationZ"]').select_option("90")
            page.locator('[data-stack-field="mirrorX"]').check()
            page.locator('[data-stack-field="mirrorY"]').check()
            page.wait_for_timeout(500)
            stack_flags = page.evaluate(
                """
                (id) => {
                  const item = window.__STRUCTZ__.app.snapshot.stackScene.items.find((entry) => entry.id === id);
                  return {
                    name: item.name,
                    visible: item.visible,
                    rotationZ: item.rotationZ,
                    mirrorX: item.mirrorX,
                    mirrorY: item.mirrorY,
                  };
                }
                """,
                target_id,
            )
            assert stack_flags == {
                "name": renamed_stack,
                "visible": True,
                "rotationZ": 90,
                "mirrorX": True,
                "mirrorY": True,
            }, f"stack transform edits failed: {stack_flags}"

            page.locator('[data-stack-field="visible"]').uncheck()
            page.wait_for_timeout(450)
            assert not page.evaluate(
                "(id) => window.__STRUCTZ__.stages.stack.groups.has(id)", target_id
            ), "hidden stack item was still rendered"
            assert page.locator(f'[data-stack-id="{target_id}"]').get_attribute("class").find("is-hidden") >= 0
            page.locator('[data-stack-field="visible"]').check()
            page.wait_for_timeout(450)
            assert page.evaluate(
                "(id) => window.__STRUCTZ__.stages.stack.groups.has(id)", target_id
            ), "shown stack item was not restored"

            selected_stack_ids = [target_id, first_id]
            expected_instance_count = page.evaluate(
                """
                (ids) => {
                  const app = window.__STRUCTZ__.app;
                  const selected = new Set(ids);
                  return window.__STRUCTZ__.getStackDisplay(app.snapshot).renderItems
                    .filter((entry) => selected.has(entry.metric.item.id))
                    .reduce((count, entry) => count + entry.boxes.length, 0);
                }
                """,
                selected_stack_ids,
            )
            for item_id in selected_stack_ids:
                page.locator(f'[data-select-stack="{item_id}"]').check()
            page.wait_for_timeout(250)
            assert page.locator("#stack-selection-count").inner_text() == "已选 2"
            assert page.locator("#make-composite-btn").is_enabled(), "multi-select composite button stayed disabled"
            composite_count_before = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.compositeStructures.length"
            )
            page.click("#make-composite-btn")
            page.wait_for_function(
                "(count) => window.__STRUCTZ__.app.snapshot.compositeStructures.length === count + 1",
                arg=composite_count_before,
            )
            page.wait_for_timeout(500)
            generated_composite = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.compositeStructures.at(-1)"
            )
            assert len(generated_composite["instances"]) == expected_instance_count, (
                "multi-select composite did not flatten all selected boxes"
            )
            assert min(item["z"] for item in generated_composite["instances"]) == 0
            merged_composite_name = "堆叠组合·验收"
            page.locator("#composite-name-input").fill(merged_composite_name)
            page.wait_for_timeout(450)
            assert page.locator("#stack-selection-count").inner_text() == "已选 0"
            assert merged_composite_name in page.locator("#stack-source-select").inner_text()

            imported_base_name = "E2E导入柱"
            base_import_path = temp_dir / "e2e-import-base.csv"
            base_import_path.write_text(
                "\ufeff名称,长,宽,高,颜色,备注\r\n"
                f"{imported_base_name},1.4,1.4,2.2,#abc,CSV导入\r\n",
                encoding="utf-8",
            )
            page.locator("#base-file-input").set_input_files(str(base_import_path))
            page.wait_for_function(
                "() => window.__STRUCTZ__.app.snapshot.baseStructures.length === 7"
            )
            imported_base = page.evaluate(
                "(name) => window.__STRUCTZ__.app.snapshot.baseStructures.find((item) => item.name === name)",
                imported_base_name,
            )
            assert imported_base and imported_base["color"] == "#AABBCC"

            composite_import_path = temp_dir / "e2e-import-composite.json"
            composite_import_path.write_text(
                json.dumps(
                    [
                        {
                            "name": "E2E导入组合",
                            "instances": [
                                {
                                    "name": "CSV柱实例",
                                    "baseStructureName": imported_base_name,
                                    "x": 0,
                                    "y": 0,
                                    "z": 0,
                                    "rotationZ": 90,
                                }
                            ],
                        }
                    ],
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            page.locator("#composite-file-input").set_input_files(str(composite_import_path))
            page.wait_for_function(
                "() => window.__STRUCTZ__.app.snapshot.compositeStructures.length === 5"
            )
            imported_composite = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.compositeStructures.find((item) => item.name === 'E2E导入组合')"
            )
            assert imported_composite["instances"][0]["baseStructureId"] == imported_base["id"]

            page.wait_for_timeout(700)
            export_path = ARTIFACTS / "e2e-export.json"
            with page.expect_download(timeout=15000) as download_info:
                page.click("#export-btn")
            download_info.value.save_as(str(export_path))
            export_payload = json.loads(export_path.read_text(encoding="utf-8"))
            assert len(export_payload["baseStructures"]) == 7
            assert len(export_payload["compositeStructures"]) == 5
            assert len(export_payload["stackScene"]["items"]) == 4
            exported_target = next(
                item for item in export_payload["stackScene"]["items"] if item["id"] == target_id
            )
            assert exported_target["name"] == renamed_stack
            assert exported_target["rotationZ"] == 90
            assert exported_target["mirrorX"] is True and exported_target["mirrorY"] is True
            assert exported_target["showDimensions"] is True

            page.locator("#project-file-input").set_input_files(str(export_path))
            page.wait_for_selector(".toast.is-success", timeout=10000)
            page.wait_for_timeout(700)
            imported_name = page.evaluate("() => window.__STRUCTZ__.app.snapshot.project.name")
            assert imported_name == export_payload["project"]["name"], "UI project import failed"
            dimension_item_name = next(
                item["name"]
                for item in export_payload["stackScene"]["items"]
                if item["id"] == dimension_item_id
            )
            target_id = page.evaluate(
                "(name) => window.__STRUCTZ__.app.snapshot.stackScene.items"
                ".find((item) => item.name === name)?.id",
                renamed_stack,
            )
            dimension_item_id = page.evaluate(
                "(name) => window.__STRUCTZ__.app.snapshot.stackScene.items"
                ".find((item) => item.name === name)?.id",
                dimension_item_name,
            )
            composite_id = page.evaluate(
                "(name) => window.__STRUCTZ__.app.snapshot.compositeStructures"
                ".find((item) => item.name === name)?.id",
                renamed_composite,
            )
            assert target_id and dimension_item_id and composite_id, (
                "project import did not preserve item and composite references"
            )

            page.click('[data-view="top"]')
            page.wait_for_timeout(450)
            top_dimensions = page.evaluate(
                """
                () => window.__STRUCTZ__.stages.stack.dimensionLayer.children.map((group) => {
                  const line = group.children.find((child) => child.isLine);
                  const points = line.geometry.attributes.position.array;
                  const dx = Math.abs(points[3] - points[0]);
                  const dy = Math.abs(points[4] - points[1]);
                  return dx >= dy ? 'x' : 'y';
                })
                """
            )
            assert top_dimensions and set(top_dimensions) == {"x", "y"}, top_dimensions

            shadow_capture_probe = page.evaluate(
                """
                () => {
                  const stage = window.__STRUCTZ__.stages.stack;
                  const renderer = stage.renderer;
                  const shadowBefore = renderer.shadowMap.enabled;
                  const planeBefore = stage.shadowPlane?.visible;
                  const originalRender = renderer.render.bind(renderer);
                  let shadowsDisabledDuringRender = null;
                  let planeHiddenDuringRender = null;
                  renderer.render = (scene, camera) => {
                    shadowsDisabledDuringRender = renderer.shadowMap.enabled === false;
                    planeHiddenDuringRender = stage.shadowPlane?.visible === false;
                    originalRender(scene, camera);
                  };
                  try {
                    stage.captureImage({ width: 900, height: 600, shadows: false });
                  } finally {
                    renderer.render = originalRender;
                  }
                  return {
                    shadowsDisabledDuringRender,
                    planeHiddenDuringRender,
                    shadowRestored: renderer.shadowMap.enabled === shadowBefore,
                    planeRestored: stage.shadowPlane?.visible === planeBefore,
                  };
                }
                """
            )
            assert shadow_capture_probe == {
                "shadowsDisabledDuringRender": True,
                "planeHiddenDuringRender": True,
                "shadowRestored": True,
                "planeRestored": True,
            }, shadow_capture_probe

            page.click('[data-view="front"]')
            page.wait_for_timeout(450)
            front_dimensions = page.evaluate(
                """
                () => window.__STRUCTZ__.stages.stack.dimensionLayer.children.map((group) => {
                  const line = group.children.find((child) => child.isLine);
                  const points = line.geometry.attributes.position.array;
                  return Math.abs(points[3] - points[0]) >= Math.abs(points[4] - points[1]) ? 'x' : 'y';
                })
                """
            )
            assert front_dimensions and set(front_dimensions) == {"x"}, front_dimensions

            page.click('[data-view="left"]')
            page.wait_for_timeout(450)
            left_dimensions = page.evaluate(
                """
                () => window.__STRUCTZ__.stages.stack.dimensionLayer.children.map((group) => {
                  const line = group.children.find((child) => child.isLine);
                  const points = line.geometry.attributes.position.array;
                  return Math.abs(points[3] - points[0]) >= Math.abs(points[4] - points[1]) ? 'x' : 'y';
                })
                """
            )
            assert left_dimensions and set(left_dimensions) == {"y"}, left_dimensions

            page.click('[data-view="back"]')
            page.wait_for_timeout(450)
            back_dimensions = page.evaluate(
                """
                () => window.__STRUCTZ__.stages.stack.dimensionLayer.children.map((group) => {
                  const line = group.children.find((child) => child.isLine);
                  const points = line.geometry.attributes.position.array;
                  return Math.abs(points[3] - points[0]) >= Math.abs(points[4] - points[1]) ? 'x' : 'y';
                })
                """
            )
            assert back_dimensions and set(back_dimensions) == {"x"}, back_dimensions

            page.click('[data-view="right"]')
            page.wait_for_timeout(450)
            right_dimensions = page.evaluate(
                """
                () => window.__STRUCTZ__.stages.stack.dimensionLayer.children.map((group) => {
                  const line = group.children.find((child) => child.isLine);
                  const points = line.geometry.attributes.position.array;
                  return Math.abs(points[3] - points[0]) >= Math.abs(points[4] - points[1]) ? 'x' : 'y';
                })
                """
            )
            assert right_dimensions and set(right_dimensions) == {"y"}, right_dimensions

            page.click('[data-view="bottom"]')
            page.wait_for_timeout(450)
            bottom_dimensions = page.evaluate(
                """
                () => window.__STRUCTZ__.stages.stack.dimensionLayer.children.map((group) => {
                  const line = group.children.find((child) => child.isLine);
                  const points = line.geometry.attributes.position.array;
                  return Math.abs(points[3] - points[0]) >= Math.abs(points[4] - points[1]) ? 'x' : 'y';
                })
                """
            )
            assert bottom_dimensions and set(bottom_dimensions) == {"x", "y"}, bottom_dimensions

            page.click('[data-view="perspective"]')
            page.wait_for_timeout(500)
            restored_floor = page.evaluate(
                """
                () => ({
                  grid: window.__STRUCTZ__.stages.stack.grid.visible,
                  shadowPlane: window.__STRUCTZ__.stages.stack.shadowPlane.visible,
                })
                """
            )
            assert restored_floor == {"grid": True, "shadowPlane": True}, restored_floor
            under_view = page.evaluate(
                """
                () => {
                  const stage = window.__STRUCTZ__.stages.stack;
                  const target = stage.controls.target.clone();
                  stage.perspectiveCamera.position.set(
                    target.x + 7,
                    target.y - 8,
                    target.z - 10,
                  );
                  stage.perspectiveCamera.lookAt(target);
                  stage.controls.update();
                  stage.renderFrame();
                  return {
                    maxPolarAngle: stage.controls.maxPolarAngle,
                    grid: stage.grid.visible,
                    shadowPlane: stage.shadowPlane.visible,
                    cameraBelowTarget: stage.perspectiveCamera.position.z < target.z,
                  };
                }
                """
            )
            assert under_view["maxPolarAngle"] > 3.141592653589793 / 2, under_view
            assert under_view["cameraBelowTarget"] is True, under_view
            assert under_view["grid"] is False, under_view
            assert under_view["shadowPlane"] is False, under_view
            page.screenshot(path=str(ARTIFACTS / "e2e-under-view.png"))
            page.click('[data-view="perspective"]')
            page.wait_for_timeout(500)
            capture_probe = page.evaluate(
                """
                () => {
                  const stage = window.__STRUCTZ__.stages.stack;
                  const originalRender = stage.renderer.render.bind(stage.renderer);
                  let gridHiddenDuringRender = null;
                  stage.renderer.render = (scene, camera) => {
                    gridHiddenDuringRender = stage.grid.visible === false;
                    originalRender(scene, camera);
                  };
                  const capture = stage.captureImage({ width: 1600, height: 900 });
                  stage.renderer.render = originalRender;
                  return {
                    width: capture.width,
                    height: capture.height,
                    gridHiddenDuringRender,
                    gridRestored: stage.grid.visible,
                    dataPrefix: capture.dataUrl.slice(0, 23),
                  };
                }
                """
            )
            assert capture_probe["gridHiddenDuringRender"] is True, capture_probe
            assert capture_probe["gridRestored"] is True, capture_probe
            assert capture_probe["dataPrefix"] == "data:image/jpeg;base64,", capture_probe
            assert capture_probe["width"] < 1600 or capture_probe["height"] < 900, (
                f"captured image was not cropped: {capture_probe}"
            )
            camera_before_export = page.evaluate(
                "() => window.__STRUCTZ__.stages.stack.perspectiveCamera.position.toArray()"
            )
            page.evaluate(
                """
                () => {
                  const stage = window.__STRUCTZ__.stages.stack;
                  window.__pptxCaptureCalls = [];
                  const originalCapture = stage.captureImage.bind(stage);
                  stage.captureImage = (options = {}) => {
                    const call = {
                      view: stage.view,
                      shadows: options.shadows,
                    };
                    const capture = originalCapture(options);
                    call.clippedEdges = capture.clippedEdges;
                    call.shadowRestored = stage.renderer.shadowMap.enabled;
                    call.planeRestored = stage.shadowPlane?.visible;
                    window.__pptxCaptureCalls.push(call);
                    return capture;
                  };
                  window.__restorePptxCaptureProbe = () => {
                    stage.captureImage = originalCapture;
                  };
                }
                """
            )
            pptx_path = ARTIFACTS / "e2e-stack-views.pptx"
            with page.expect_download(timeout=120000) as download_info:
                page.click("#views-pptx-btn")
            download_info.value.save_as(str(pptx_path))
            pptx_capture_calls = page.evaluate(
                """
                () => {
                  window.__restorePptxCaptureProbe();
                  return window.__pptxCaptureCalls;
                }
                """
            )
            assert [call["view"] for call in pptx_capture_calls] == [
                "perspective",
                "top",
                "front",
                "left",
                "perspective",
                "perspective",
            ], pptx_capture_calls
            assert all(call["shadows"] is False for call in pptx_capture_calls if call["view"] == "top")
            assert all(call["shadows"] is True for call in pptx_capture_calls if call["view"] != "top")
            assert all(call["shadowRestored"] is True for call in pptx_capture_calls)
            for call in pptx_capture_calls[4:6]:
                assert call["clippedEdges"] and not any(call["clippedEdges"].values()), call
            assert pptx_path.read_bytes().startswith(b"PK"), "PPTX export is not an Office archive"
            with zipfile.ZipFile(pptx_path) as archive:
                slide_names = sorted(
                    name
                    for name in archive.namelist()
                    if name.startswith("ppt/slides/slide") and name.endswith(".xml")
                )
                assert len(slide_names) == 6, f"expected six view slides, got {len(slide_names)}"
                assert all(
                    "<p:pic>" in archive.read(name).decode("utf-8") for name in slide_names
                ), "one or more view slides are missing their screenshot"
            camera_after_export = page.evaluate(
                "() => window.__STRUCTZ__.stages.stack.perspectiveCamera.position.toArray()"
            )
            assert all(
                abs(after - before) < 1e-6
                for before, after in zip(camera_before_export, camera_after_export)
            ), "view export changed the user's current camera"

            stage_height_before = page.locator("#stack-stage-wrap").bounding_box()["height"]
            resizer_box = page.locator("#stack-row-resizer").bounding_box()
            page.mouse.move(
                resizer_box["x"] + resizer_box["width"] / 2,
                resizer_box["y"] + resizer_box["height"] / 2,
            )
            page.mouse.down()
            page.mouse.move(
                resizer_box["x"] + resizer_box["width"] / 2,
                resizer_box["y"] - 60,
                steps=8,
            )
            page.mouse.up()
            page.wait_for_timeout(350)
            stage_height_after = page.locator("#stack-stage-wrap").bounding_box()["height"]
            assert stage_height_after < stage_height_before - 25, (
                stage_height_before,
                stage_height_after,
            )
            assert page.evaluate("() => Number(localStorage.getItem('structz-stack-stage-height'))") > 0

            gif_path = ARTIFACTS / "e2e-stack-rotation.gif"
            page.select_option("#rotation-gif-speed", "0.5")
            with page.expect_download(timeout=180000) as gif_download:
                page.click("#rotation-gif-btn")
            gif_download.value.save_as(str(gif_path))
            with Image.open(gif_path) as gif:
                assert gif.size == (1200, 1200), gif.size
                assert gif.n_frames == 108, gif.n_frames
                assert gif.info.get("duration") == 60, gif.info
                assert gif.info.get("loop") == 0, gif.info
            assert page.evaluate(
                "() => Number(localStorage.getItem('structz-gif-speed'))"
            ) == 0.5
            gif_camera_after = page.evaluate(
                "() => window.__STRUCTZ__.stages.stack.perspectiveCamera.position.toArray()"
            )
            assert all(
                abs(after - before) < 1e-6
                for before, after in zip(camera_before_export, gif_camera_after)
            ), "GIF export changed the user's current camera"

            persisted_before = item_metric(page, target_id)
            page.locator(".object-card").first.click()
            color_base_id = page.evaluate(
                "() => window.__STRUCTZ__.app.ui.baseId"
            )
            color_input = page.locator('[data-base-field="color"]')
            color_input.fill("orange")
            color_input.press("Tab")
            page.wait_for_timeout(450)
            assert page.evaluate(
                "(id) => window.__STRUCTZ__.app.snapshot.baseStructures.find((item) => item.id === id).color",
                color_base_id,
            ) == "#FFA500"
            color_input.fill("lightblue")
            color_input.press("Tab")
            page.wait_for_timeout(450)
            assert page.evaluate(
                "(id) => window.__STRUCTZ__.app.snapshot.baseStructures.find((item) => item.id === id).color",
                color_base_id,
            ) == "#ADD8E6"

            base_scale_before = page.evaluate(
                """
                (id) => {
                  const base = window.__STRUCTZ__.app.snapshot.baseStructures.find((item) => item.id === id);
                  return { name: base.name, length: base.length, width: base.width, height: base.height };
                }
                """,
                color_base_id,
            )
            page.locator("[data-base-scale]").fill("150")
            page.click("[data-apply-base-scale]")
            page.wait_for_timeout(450)
            base_scale_after = page.evaluate(
                """
                (id) => {
                  const base = window.__STRUCTZ__.app.snapshot.baseStructures.find((item) => item.id === id);
                  return { length: base.length, width: base.width, height: base.height };
                }
                """,
                color_base_id,
            )
            for field in ("length", "width", "height"):
                assert abs(base_scale_after[field] - base_scale_before[field] * 1.5) < 1e-6, (
                    field,
                    base_scale_before,
                    base_scale_after,
                )
            assert page.locator("[data-base-scale]").input_value() == "100"

            base_export_path = temp_dir / "e2e-bases.csv"
            with page.expect_download(timeout=15000) as download_info:
                page.click("#export-base-btn")
            download_info.value.save_as(str(base_export_path))
            base_export_text = base_export_path.read_text(encoding="utf-8-sig")
            assert base_export_text.startswith(
                "name,length,width,height,color,shapeType,wireStartX,wireStartY,wireStartZ,wireEndX,wireEndY,wireEndZ,notes"
            ), base_export_text[:240]
            base_export_rows = list(csv.DictReader(io.StringIO(base_export_text)))
            assert len(base_export_rows) == page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.baseStructures.length"
            )
            exported_base_row = next(
                row for row in base_export_rows if row["name"] == base_scale_before["name"]
            )
            assert abs(float(exported_base_row["length"]) - base_scale_after["length"]) < 1e-6
            assert exported_base_row["color"] == "#ADD8E6"

            base_template_path = temp_dir / "e2e-base-template.csv"
            with page.expect_download(timeout=15000) as download_info:
                page.click("#base-template-btn")
            download_info.value.save_as(str(base_template_path))
            base_template_rows = list(
                csv.DictReader(io.StringIO(base_template_path.read_text(encoding="utf-8-sig")))
            )
            assert len(base_template_rows) == 3, base_template_rows
            assert {row["shapeType"] for row in base_template_rows} == {"box", "cylinder", "wirebond"}
            wire_template_row = next(
                row for row in base_template_rows if row["shapeType"] == "wirebond"
            )
            assert float(wire_template_row["wireStartX"]) == -1.56, wire_template_row
            assert float(wire_template_row["wireEndX"]) == 1.56, wire_template_row

            page.locator("#composite-switcher [data-composite-id]").first.click()
            page.wait_for_timeout(350)
            selected_composite_name = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.compositeStructures.find((item) => item.id === window.__STRUCTZ__.app.ui.compositeId).name"
            )
            composite_export_path = temp_dir / "e2e-composite.json"
            with page.expect_download(timeout=15000) as download_info:
                page.click("#export-composite-btn")
            download_info.value.save_as(str(composite_export_path))
            composite_export = json.loads(composite_export_path.read_text(encoding="utf-8"))
            assert composite_export["format"] == "structz-composite-bundle", composite_export
            assert composite_export["compositeStructures"][0]["name"] == selected_composite_name
            bundle_base_names = {item["name"] for item in composite_export["baseStructures"]}
            bundle_refs = {
                item["baseStructureName"]
                for item in composite_export["compositeStructures"][0]["instances"]
            }
            assert bundle_refs and bundle_refs <= bundle_base_names, (bundle_refs, bundle_base_names)

            composite_template_path = temp_dir / "e2e-composite-template.json"
            with page.expect_download(timeout=15000) as download_info:
                page.click("#composite-template-btn")
            download_info.value.save_as(str(composite_template_path))
            composite_template = json.loads(composite_template_path.read_text(encoding="utf-8"))
            assert composite_template["format"] == "structz-composite-bundle"
            assert composite_template["baseStructures"] and composite_template["compositeStructures"]

            page.locator("#ui-font-scale-select").select_option("1.4")
            page.wait_for_timeout(300)
            assert page.evaluate("localStorage.getItem('structz-ui-font-scale')") == "1.4"
            stack_layout_before = page.evaluate(
                """
                () => {
                  const app = window.__STRUCTZ__.app;
                  const raw = window.__STRUCTZ__.computeStack(app.snapshot);
                  return {
                    itemZ: raw.items[0].z,
                    height: raw.bounds.height,
                    width: raw.bounds.width,
                  };
                }
                """
            )
            page.locator("#stack-z-scale").fill("3")
            page.locator("#stack-z-scale").dispatch_event("change")
            page.wait_for_timeout(400)
            assert page.evaluate("localStorage.getItem('structz-stack-z-scale')") == "0.05"
            assert page.locator("#stack-z-scale").input_value() == "5"
            assert page.evaluate("() => window.__STRUCTZ__.stages.stack.zDisplayScale") == 0.05

            page.locator("#stack-z-scale").fill("1200")
            page.locator("#stack-z-scale").dispatch_event("change")
            page.wait_for_timeout(400)
            assert page.evaluate("localStorage.getItem('structz-stack-z-scale')") == "10"
            assert page.locator("#stack-z-scale").input_value() == "1000"
            assert page.evaluate("() => window.__STRUCTZ__.stages.stack.zDisplayScale") == 10

            page.locator("#stack-z-scale").fill("150")
            page.locator("#stack-z-scale").dispatch_event("change")
            page.wait_for_timeout(400)
            assert page.evaluate("localStorage.getItem('structz-stack-z-scale')") == "1.5"
            stack_layout_now = page.evaluate(
                """
                () => {
                  const app = window.__STRUCTZ__.app;
                  const raw = window.__STRUCTZ__.computeStack(app.snapshot);
                  const stage = window.__STRUCTZ__.stages.stack;
                  return {
                    scale: app.ui.stackZScale,
                    itemZ: raw.items[0].z,
                    rawHeight: raw.bounds.height,
                    stageHeight: stage.bounds.height,
                    rawWidth: raw.bounds.width,
                    stageWidth: stage.bounds.width,
                    input: document.getElementById('stack-z-scale').value,
                  };
                }
                """
            )
            assert stack_layout_now["scale"] == 1.5, stack_layout_now
            assert stack_layout_now["input"] == "150", stack_layout_now
            assert abs(stack_layout_now["itemZ"] - stack_layout_before["itemZ"]) < 1e-6
            assert abs(stack_layout_now["stageHeight"] - stack_layout_before["height"] * 1.5) < 1e-6
            assert abs(stack_layout_now["stageWidth"] - stack_layout_before["width"]) < 1e-6
            page.reload(wait_until="networkidle")
            page.wait_for_selector(".stack-row", timeout=15000)
            page.wait_for_timeout(700)
            persisted_after = item_metric(page, target_id)
            assert abs(persisted_after["x"] - persisted_before["x"]) < 1e-6
            assert abs(persisted_after["y"] - persisted_before["y"]) < 1e-6
            assert abs(persisted_after["z"] - persisted_before["z"]) < 1e-6
            persisted_flags = page.evaluate(
                """
                (id) => {
                  const item = window.__STRUCTZ__.app.snapshot.stackScene.items.find((entry) => entry.id === id);
                  return { name: item.name, visible: item.visible, rotationZ: item.rotationZ, mirrorX: item.mirrorX, mirrorY: item.mirrorY };
                }
                """,
                target_id,
            )
            assert persisted_flags == stack_flags, f"stack presentation flags were not persisted: {persisted_flags}"
            assert page.evaluate(
                "(id) => window.__STRUCTZ__.app.snapshot.compositeStructures.find((item) => item.id === id).name",
                composite_id,
            ) == renamed_composite, "composite rename was not persisted"
            persisted_dimensions = page.evaluate(
                """
                (id) => ({
                  enabled: window.__STRUCTZ__.app.ui.showDimensions,
                  annotations: window.__STRUCTZ__.stages.stack.dimensionLayer.children.length,
                  fontScale: window.__STRUCTZ__.app.ui.dimensionFontScale,
                  stageFontScale: window.__STRUCTZ__.stages.stack.dimensionFontScale,
                  fontSelect: document.getElementById('dimension-font-select').value,
                  itemShowDimensions: window.__STRUCTZ__.app.snapshot.stackScene.items.find((item) => item.id === id).showDimensions,
                })
                """,
                dimension_item_id,
            )
            assert persisted_dimensions["enabled"] is True, "dimension display setting was not persisted"
            assert persisted_dimensions["annotations"] >= 2, persisted_dimensions
            assert persisted_dimensions["fontScale"] == 1.5, persisted_dimensions
            assert persisted_dimensions["stageFontScale"] == 1.5, persisted_dimensions
            assert persisted_dimensions["fontSelect"] == "1.5", persisted_dimensions
            assert persisted_dimensions["itemShowDimensions"] is False, persisted_dimensions
            persisted_interface = page.evaluate(
                """
                (id) => ({
                  uiScale: window.__STRUCTZ__.app.ui.uiFontScale,
                  uiSelect: document.getElementById('ui-font-scale-select').value,
                  bodyFont: getComputedStyle(document.body).fontSize,
                  color: window.__STRUCTZ__.app.snapshot.baseStructures.find((item) => item.id === id).color,
                })
                """,
                color_base_id,
            )
            assert persisted_interface["uiScale"] == 1.4, persisted_interface
            assert persisted_interface["uiSelect"] == "1.4", persisted_interface
            assert persisted_interface["bodyFont"] == "18.2px", persisted_interface
            assert persisted_interface["color"] == "#ADD8E6", persisted_interface
            persisted_stack_scale = page.evaluate(
                """
                () => {
                  const app = window.__STRUCTZ__.app;
                  const raw = window.__STRUCTZ__.computeStack(app.snapshot);
                  const stage = window.__STRUCTZ__.stages.stack;
                  return {
                    scale: app.ui.stackZScale,
                    stageScale: stage.zDisplayScale,
                    stored: localStorage.getItem('structz-stack-z-scale'),
                    input: document.getElementById('stack-z-scale').value,
                    itemZ: raw.items[0].z,
                    rawHeight: raw.bounds.height,
                    stageHeight: stage.bounds.height,
                    rawWidth: raw.bounds.width,
                    stageWidth: stage.bounds.width,
                  };
                }
                """
            )
            assert persisted_stack_scale["scale"] == 1.5, persisted_stack_scale
            assert persisted_stack_scale["stageScale"] == 1.5, persisted_stack_scale
            assert persisted_stack_scale["stored"] == "1.5", persisted_stack_scale
            assert persisted_stack_scale["input"] == "150", persisted_stack_scale
            assert abs(persisted_stack_scale["itemZ"] - stack_layout_before["itemZ"]) < 1e-6
            assert abs(persisted_stack_scale["stageHeight"] - stack_layout_before["height"] * 1.5) < 1e-6
            assert abs(persisted_stack_scale["stageWidth"] - stack_layout_before["width"]) < 1e-6

            original_project_id = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.project.id"
            )
            page.locator(".object-card").first.click()
            shared_base_name = "E2E共享圆柱"
            page.locator('[data-base-field="name"]').fill(shared_base_name)
            page.locator('[data-base-field="shapeType"]').select_option("cylinder")
            page.wait_for_timeout(650)
            shared_source = page.evaluate(
                """
                () => {
                  const app = window.__STRUCTZ__.app;
                  const base = app.snapshot.baseStructures.find((item) => item.id === app.ui.baseId);
                  return { id: base.id, shapeType: base.shapeType, length: base.length, width: base.width, height: base.height };
                }
                """
            )
            page.click("#shared-library-btn")
            page.wait_for_selector(".shared-modal", timeout=10000)
            shared_modal_text = page.locator(".shared-modal").inner_text()
            assert "存入共享库" in shared_modal_text, shared_modal_text
            assert "从共享库取用" in shared_modal_text, shared_modal_text
            assert "上传当前" in shared_modal_text, shared_modal_text
            assert page.locator("#shared-library-btn").is_visible()
            assert page.locator("#base-shared-btn").is_visible()
            assert page.locator("#shared-composite-btn").is_visible()
            assert page.locator("#stack-shared-btn").is_visible()
            assert page.locator("#shared-library-count").inner_text() == str(
                page.evaluate("() => window.__STRUCTZ__.app.sharedComponents.length")
            )
            shared_account_text = page.locator("[data-shared-account]").inner_text()
            assert "A00000000" in shared_account_text, shared_account_text
            assert page.locator("[data-shared-owner-name]").count() == 0
            page.locator("[data-shared-save-base]").click()
            page.wait_for_selector(".shared-item", timeout=10000)
            assert page.locator("[data-shared-save-base]").inner_text() == "更新共享条目"
            assert shared_base_name in page.locator("#shared-list").inner_text()
            shared_owner_state = page.evaluate(
                """
                (name) => {
                  const component = window.__STRUCTZ__.app.sharedComponents.find((item) => item.name === name);
                  return {
                    editable: component?.editable,
                    ownerName: component?.ownerName,
                    ownedRows: document.querySelectorAll('.shared-item.is-owned').length,
                    ownedTags: [...document.querySelectorAll('.shared-item.is-owned .shared-owner-tag')].map((item) => item.textContent),
                  };
                }
                """,
                shared_base_name,
            )
            assert shared_owner_state["editable"] is True, shared_owner_state
            assert shared_owner_state["ownerName"] == "A00000000", shared_owner_state
            assert shared_owner_state["ownedRows"] >= 1, shared_owner_state
            assert any(
                "A00000000" in tag and "\u6211\u7684" in tag
                for tag in shared_owner_state["ownedTags"]
            ), shared_owner_state

            shared_composite_source = page.evaluate(
                """
                () => {
                  const app = window.__STRUCTZ__.app;
                  const composite = app.snapshot.compositeStructures.find(
                    (item) => item.id === app.ui.compositeId,
                  );
                  return composite ? {
                    name: composite.name,
                    instances: composite.instances.length,
                    dependencies: new Set(
                      composite.instances.map((instance) => instance.baseStructureId),
                    ).size,
                  } : null;
                }
                """
            )
            assert shared_composite_source and shared_composite_source["instances"] >= 1, (
                shared_composite_source
            )
            page.locator("[data-shared-save-composite]").click()
            page.wait_for_function(
                "(name) => window.__STRUCTZ__.app.sharedComponents.some("
                "  (item) => item.kind === 'composite' && item.name === name"
                ")",
                arg=shared_composite_source["name"],
                timeout=15000,
            )
            shared_composite_state = page.evaluate(
                """
                (name) => {
                  const component = window.__STRUCTZ__.app.sharedComponents.find(
                    (item) => item.kind === 'composite' && item.name === name,
                  );
                  return {
                    kind: component?.kind,
                    ownerName: component?.ownerName,
                    instances: component?.compositeStructure?.instances?.length,
                    bases: component?.baseStructures?.length,
                    listText: document.getElementById('shared-list')?.innerText || '',
                  };
                }
                """,
                shared_composite_source["name"],
            )
            assert shared_composite_state["kind"] == "composite", shared_composite_state
            assert shared_composite_state["ownerName"] == "A00000000", shared_composite_state
            assert shared_composite_state["instances"] == shared_composite_source["instances"]
            assert "\u7ec4\u5408" in shared_composite_state["listText"], shared_composite_state
            assert page.locator("[data-shared-save-composite]").inner_text() == "更新共享条目"
            assert page.locator("[data-download-shared]").first.inner_text().strip() == "下载"

            page.locator('[data-shared-filter="base"]').click()
            page.wait_for_function(
                "() => [...document.querySelectorAll('.shared-item')]"
                ".every((row) => row.dataset.sharedKind === 'base')"
            )
            page.locator('[data-shared-filter="composite"]').click()
            page.wait_for_function(
                "() => [...document.querySelectorAll('.shared-item')]"
                ".every((row) => row.dataset.sharedKind === 'composite')"
            )
            page.locator('[data-shared-filter="all"]').click()
            page.wait_for_selector('.shared-item[data-shared-kind="base"]')
            page.wait_for_selector('.shared-item[data-shared-kind="composite"]')
            page.wait_for_timeout(300)
            page.screenshot(path=str(ARTIFACTS / "e2e-shared-modal.png"))

            shared_composite_export_path = temp_dir / "e2e-shared-composite.json"
            shared_composite_row = page.locator(
                '.shared-item[data-shared-kind="composite"]'
            ).filter(has_text=shared_composite_source["name"]).first
            with page.expect_download(timeout=15000) as download_info:
                shared_composite_row.locator("[data-download-shared]").click()
            download_info.value.save_as(str(shared_composite_export_path))
            shared_composite_export = json.loads(
                shared_composite_export_path.read_text(encoding="utf-8")
            )
            assert shared_composite_export["format"] == "structz-composite-bundle"
            assert (
                shared_composite_export["compositeStructures"][0]["name"]
                == shared_composite_source["name"]
            )
            assert len(shared_composite_export["baseStructures"]) >= 1
            page.locator("[data-shared-close]").click()

            page.click("#new-project-btn")
            page.wait_for_function(
                "(id) => window.__STRUCTZ__.app.snapshot.project.id !== id",
                arg=original_project_id,
                timeout=15000,
            )
            page.wait_for_timeout(500)
            new_project_id = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.project.id"
            )
            assert new_project_id != original_project_id
            assert page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.baseStructures.length"
            ) == 0, "new project was not empty"
            page.locator("#project-name").fill("E2E 多项目")
            page.wait_for_timeout(650)

            page.locator("#new-base-shape").select_option("cylinder")
            page.click("#add-base-btn")
            page.wait_for_function(
                "() => window.__STRUCTZ__.app.snapshot.baseStructures.length === 1"
            )
            page.locator("#new-base-shape").select_option("sphere")
            page.click("#add-base-btn")
            page.wait_for_function(
                "() => window.__STRUCTZ__.app.snapshot.baseStructures.length === 2"
            )
            created_shape_types = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.baseStructures.map((item) => item.shapeType)"
            )
            assert created_shape_types == ["cylinder", "sphere"], created_shape_types
            assert page.evaluate(
                "() => window.__STRUCTZ__.stages.base.content.children[0].children.find((child) => child.isMesh).geometry.type"
            ) == "SphereGeometry", "sphere creation entry did not render a sphere"

            cylinder_base_id = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.baseStructures.find((item) => item.shapeType === 'cylinder').id"
            )
            page.locator(f'[data-base-id="{cylinder_base_id}"]').click()
            page.click("#add-composite-btn")
            page.wait_for_function(
                "() => window.__STRUCTZ__.app.snapshot.compositeStructures.length === 1"
            )
            page.locator("#base-select").select_option(cylinder_base_id)
            page.click("#add-instance-btn")
            page.wait_for_function(
                "() => window.__STRUCTZ__.app.snapshot.compositeStructures[0].instances.length === 1"
            )
            cylinder_composite_id = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.compositeStructures[0].id"
            )
            page.locator("#stack-source-select").select_option(cylinder_composite_id)
            page.click("#add-stack-item-btn")
            page.wait_for_function(
                "() => window.__STRUCTZ__.app.snapshot.stackScene.items.length === 1"
            )
            page.wait_for_timeout(500)
            cylinder_stack_geometry = page.evaluate(
                """
                () => {
                  const stage = window.__STRUCTZ__.stages.stack;
                  return [...stage.groups.values()]
                    .flatMap((group) => group.children)
                    .filter((child) => child.isMesh)
                    .map((mesh) => mesh.geometry.type);
                }
                """
            )
            assert "CylinderGeometry" in cylinder_stack_geometry, (
                "cylinder composite did not render in the stack",
                cylinder_stack_geometry,
            )
            cylinder_pptx_path = ARTIFACTS / "e2e-cylinder-stack-views.pptx"
            with page.expect_download(timeout=120000) as download_info:
                page.click("#views-pptx-btn")
            download_info.value.save_as(str(cylinder_pptx_path))
            with zipfile.ZipFile(cylinder_pptx_path) as archive:
                cylinder_slide_names = sorted(
                    name
                    for name in archive.namelist()
                    if name.startswith("ppt/slides/slide") and name.endswith(".xml")
                )
                assert len(cylinder_slide_names) == 6, cylinder_slide_names
                assert all(
                    "<p:pic>" in archive.read(name).decode("utf-8")
                    for name in cylinder_slide_names
                ), "cylinder export produced a blank PPTX slide"
            cylinder_stack_id = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.stackScene.items[0].id"
            )
            page.locator(
                f'[data-stack-id="{cylinder_stack_id}"] [data-delete-stack]'
            ).click(force=True)
            page.wait_for_function(
                "() => window.__STRUCTZ__.app.snapshot.stackScene.items.length === 0"
            )

            page.click("#base-shared-btn")
            page.wait_for_selector(".shared-action-modal", timeout=10000)
            base_action_text = page.locator(".shared-action-modal").inner_text()
            assert "上传当前构件" in base_action_text, base_action_text
            assert "使用共享构件" in base_action_text, base_action_text
            page.locator('.shared-action-modal [data-shared-choice="use"]').click()
            page.wait_for_selector(".shared-item", timeout=10000)
            assert page.locator('[data-shared-filter="base"]').get_attribute("aria-selected") == "true"
            assert page.locator(".shared-item").evaluate_all(
                "rows => rows.every((row) => row.dataset.sharedKind === 'base')"
            )
            assert shared_base_name in page.locator("#shared-list").inner_text()
            shared_base_row = page.locator(
                '.shared-item[data-shared-kind="base"]'
            ).filter(has_text=shared_base_name).first
            shared_base_row.locator("[data-add-shared]").click()
            page.wait_for_function(
                "() => window.__STRUCTZ__.app.snapshot.baseStructures.length === 3"
            )
            page.wait_for_timeout(450)
            shared_copy = page.evaluate(
                """
                (name) => {
                  const base = window.__STRUCTZ__.app.snapshot.baseStructures.find((item) => item.name === name);
                  return { id: base.id, shapeType: base.shapeType, length: base.length, width: base.width, height: base.height };
                }
                """,
                shared_base_name,
            )
            assert shared_copy["id"] != shared_source["id"], "shared component was not copied into the project"
            for field in ("shapeType", "length", "width", "height"):
                assert shared_copy[field] == shared_source[field], (field, shared_copy, shared_source)

            page.locator("#new-base-shape").select_option("wirebond")
            page.click("#add-base-btn")
            page.wait_for_function(
                "() => window.__STRUCTZ__.app.snapshot.baseStructures.length === 4"
            )
            shared_wire_name = "E2E共享键合线"
            page.locator('[data-base-field="name"]').fill(shared_wire_name)
            page.locator('[data-wire-point="start"][data-wire-axis="x"]').fill("-1.45")
            page.locator('[data-wire-point="start"][data-wire-axis="y"]').fill("0.35")
            page.locator('[data-wire-point="start"][data-wire-axis="z"]').fill("0.15")
            page.locator('[data-wire-point="end"][data-wire-axis="x"]').fill("1.25")
            page.locator('[data-wire-point="end"][data-wire-axis="y"]').fill("-0.4")
            page.locator('[data-wire-point="end"][data-wire-axis="z"]').fill("0.5")
            page.wait_for_timeout(600)
            shared_wire_source = page.evaluate(
                """
                (name) => {
                  const base = window.__STRUCTZ__.app.snapshot.baseStructures.find(
                    (item) => item.name === name,
                  );
                  return {
                    id: base.id,
                    wireStart: base.wireStart,
                    wireEnd: base.wireEnd,
                  };
                }
                """,
                shared_wire_name,
            )
            page.click("#base-shared-btn")
            page.wait_for_selector(".shared-action-modal", timeout=10000)
            page.locator('.shared-action-modal [data-shared-choice="upload"]').click()
            page.wait_for_selector(".shared-modal", timeout=10000)
            page.wait_for_selector("[data-shared-save-base]:not([disabled])", timeout=10000)
            page.locator("[data-shared-save-base]").click()
            page.wait_for_function(
                "(name) => window.__STRUCTZ__.app.sharedComponents.some("
                "  (item) => item.kind === 'base' && item.name === name && item.wireStart"
                ")",
                arg=shared_wire_name,
                timeout=15000,
            )
            uploaded_wire = page.evaluate(
                """
                (name) => {
                  const component = window.__STRUCTZ__.app.sharedComponents.find(
                    (item) => item.kind === 'base' && item.name === name,
                  );
                  return { wireStart: component?.wireStart, wireEnd: component?.wireEnd };
                }
                """,
                shared_wire_name,
            )
            assert uploaded_wire["wireStart"] == shared_wire_source["wireStart"], uploaded_wire
            assert uploaded_wire["wireEnd"] == shared_wire_source["wireEnd"], uploaded_wire

            base_ids_before_shared_wire_use = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.baseStructures.map((item) => item.id)"
            )
            shared_wire_row = page.locator(
                '.shared-item[data-shared-kind="base"]'
            ).filter(has_text=shared_wire_name).first
            shared_wire_row.locator("[data-add-shared]").click()
            page.wait_for_function(
                "() => window.__STRUCTZ__.app.snapshot.baseStructures.length === 5"
            )
            page.wait_for_timeout(450)
            shared_wire_copy = page.evaluate(
                """
                (beforeIds) => {
                  const base = window.__STRUCTZ__.app.snapshot.baseStructures.find(
                    (item) => !beforeIds.includes(item.id),
                  );
                  return {
                    id: base?.id,
                    shapeType: base?.shapeType,
                    wireStart: base?.wireStart,
                    wireEnd: base?.wireEnd,
                  };
                }
                """,
                base_ids_before_shared_wire_use,
            )
            assert shared_wire_copy["id"] != shared_wire_source["id"], shared_wire_copy
            assert shared_wire_copy["shapeType"] == "wirebond", shared_wire_copy
            assert shared_wire_copy["wireStart"] == shared_wire_source["wireStart"], shared_wire_copy
            assert shared_wire_copy["wireEnd"] == shared_wire_source["wireEnd"], shared_wire_copy

            page.click("#shared-composite-btn")
            page.wait_for_selector(".shared-action-modal", timeout=10000)
            composite_action_text = page.locator(".shared-action-modal").inner_text()
            assert "上传当前组合" in composite_action_text, composite_action_text
            assert "使用共享组件" in composite_action_text, composite_action_text
            page.locator('.shared-action-modal [data-shared-choice="use"]').click()
            page.wait_for_selector(".shared-item", timeout=10000)
            assert page.locator('[data-shared-filter="composite"]').get_attribute("aria-selected") == "true"
            assert page.locator(".shared-item").evaluate_all(
                "rows => rows.every((row) => row.dataset.sharedKind === 'composite')"
            )
            composite_count_before = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.compositeStructures.length"
            )
            shared_composite_row = page.locator(
                '.shared-item[data-shared-kind="composite"]'
            ).filter(has_text=shared_composite_source["name"]).first
            shared_composite_row.locator("[data-add-shared]").click()
            page.wait_for_function(
                "(count) => window.__STRUCTZ__.app.snapshot.compositeStructures.length > count",
                arg=composite_count_before,
            )
            page.wait_for_timeout(450)
            shared_composite_copy = page.evaluate(
                """
                () => {
                  const app = window.__STRUCTZ__.app;
                  const composite = app.snapshot.compositeStructures.find(
                    (item) => item.id === app.ui.compositeId,
                  );
                  const baseIds = new Set(app.snapshot.baseStructures.map((item) => item.id));
                  return {
                    id: composite?.id,
                    name: composite?.name,
                    instances: composite?.instances.length,
                    dependenciesValid: composite?.instances.every(
                      (instance) => baseIds.has(instance.baseStructureId),
                    ),
                    bases: app.snapshot.baseStructures.length,
                  };
                }
                """
            )
            assert shared_composite_copy["id"], shared_composite_copy
            assert shared_composite_copy["name"] == shared_composite_source["name"], (
                shared_composite_copy
            )
            assert shared_composite_copy["instances"] == shared_composite_source["instances"]
            assert shared_composite_copy["dependenciesValid"] is True, shared_composite_copy
            assert shared_composite_copy["bases"] > 3, shared_composite_copy

            stack_composite_id = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.compositeStructures[0]?.id"
            )
            assert stack_composite_id, "no composite available for stack sharing"
            page.locator("#stack-source-select").select_option(stack_composite_id)
            page.click("#add-stack-item-btn")
            page.wait_for_function(
                "() => window.__STRUCTZ__.app.snapshot.stackScene.items.length === 1"
            )
            stack_ids_before_upload = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.stackScene.items.map((item) => item.id)"
            )

            page.click("#stack-shared-btn")
            page.wait_for_selector(".shared-action-modal", timeout=10000)
            stack_action_text = page.locator(".shared-action-modal").inner_text()
            assert "上传当前堆叠" in stack_action_text, stack_action_text
            assert "使用共享堆叠" in stack_action_text, stack_action_text
            page.locator('.shared-action-modal [data-shared-choice="upload"]').click()
            page.wait_for_selector(".shared-modal", timeout=10000)
            assert page.locator('[data-shared-filter="stack"]').get_attribute("aria-selected") == "true"
            assert page.locator('[data-shared-upload-kind="stack"]').evaluate(
                "card => card.classList.contains('is-focused')"
            )
            shared_stack_name = "E2E共享堆叠"
            page.locator("[data-shared-stack-name]").fill(shared_stack_name)
            page.locator("[data-shared-save-stack]").click()
            page.wait_for_function(
                "(name) => window.__STRUCTZ__.app.sharedComponents.some("
                "  (item) => item.kind === 'stack' && item.name === name"
                ")",
                arg=shared_stack_name,
                timeout=15000,
            )
            shared_stack_state = page.evaluate(
                """
                (name) => {
                  const component = window.__STRUCTZ__.app.sharedComponents.find(
                    (item) => item.kind === 'stack' && item.name === name,
                  );
                  return {
                    items: component?.stackScene?.items?.length,
                    composites: component?.compositeStructures?.length,
                    bases: component?.baseStructures?.length,
                    itemSourcesValid: component?.stackScene?.items?.every((item) => (
                      item.sourceType === 'base'
                        ? component.baseStructures.some((base) => base.id === item.sourceId)
                        : component.compositeStructures.some((composite) => composite.id === item.sourceId)
                    )),
                  };
                }
                """,
                shared_stack_name,
            )
            assert shared_stack_state["items"] == 1, shared_stack_state
            assert shared_stack_state["composites"] >= 1, shared_stack_state
            assert shared_stack_state["bases"] >= 1, shared_stack_state
            assert shared_stack_state["itemSourcesValid"] is True, shared_stack_state
            assert page.locator("[data-shared-save-stack]").inner_text() == "更新共享条目"
            assert page.locator(".shared-item").evaluate_all(
                "rows => rows.every((row) => row.dataset.sharedKind === 'stack')"
            )

            shared_stack_export_path = temp_dir / "e2e-shared-stack.json"
            shared_stack_row = page.locator(
                '.shared-item[data-shared-kind="stack"]'
            ).filter(has_text=shared_stack_name).first
            with page.expect_download(timeout=15000) as download_info:
                shared_stack_row.locator("[data-download-shared]").click()
            download_info.value.save_as(str(shared_stack_export_path))
            shared_stack_export = json.loads(
                shared_stack_export_path.read_text(encoding="utf-8")
            )
            assert shared_stack_export["format"] == "structz-stack-bundle"
            assert shared_stack_export["stackScene"]["items"][0]["sourceType"] == "composite"
            assert len(shared_stack_export["compositeStructures"]) >= 1
            page.locator("[data-shared-close]").click()
            page.wait_for_timeout(300)

            page.click("#stack-shared-btn")
            page.wait_for_selector(".shared-action-modal", timeout=10000)
            page.locator('.shared-action-modal [data-shared-choice="use"]').click()
            page.wait_for_selector(".shared-modal", timeout=10000)
            assert page.locator('[data-shared-filter="stack"]').get_attribute("aria-selected") == "true"
            stack_count_before_use = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.stackScene.items.length"
            )
            shared_stack_row = page.locator(
                '.shared-item[data-shared-kind="stack"]'
            ).filter(has_text=shared_stack_name).first
            shared_stack_row.locator("[data-add-shared]").click()
            page.wait_for_function(
                "(count) => window.__STRUCTZ__.app.snapshot.stackScene.items.length > count",
                arg=stack_count_before_use,
                timeout=10000,
            )
            page.wait_for_timeout(450)
            shared_stack_copy = page.evaluate(
                """
                (beforeIds) => {
                  const snapshot = window.__STRUCTZ__.app.snapshot;
                  const baseIds = new Set(snapshot.baseStructures.map((item) => item.id));
                  const compositeIds = new Set(snapshot.compositeStructures.map((item) => item.id));
                  const newItems = snapshot.stackScene.items.filter((item) => !beforeIds.includes(item.id));
                  return {
                    total: snapshot.stackScene.items.length,
                    newIds: newItems.map((item) => item.id),
                    sourcesValid: newItems.every((item) => (
                      item.sourceType === 'base'
                        ? baseIds.has(item.sourceId)
                        : compositeIds.has(item.sourceId)
                    )),
                  };
                }
                """,
                stack_ids_before_upload,
            )
            assert shared_stack_copy["total"] == stack_count_before_use + 1, shared_stack_copy
            assert len(shared_stack_copy["newIds"]) == 1, shared_stack_copy
            assert set(shared_stack_copy["newIds"]).isdisjoint(stack_ids_before_upload), shared_stack_copy
            assert shared_stack_copy["sourcesValid"] is True, shared_stack_copy
            page.screenshot(path=str(ARTIFACTS / "e2e-shared-stack.png"))

            new_project_base_ids = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.baseStructures.map((item) => item.id)"
            )
            page.click("#save-as-project-btn")
            page.wait_for_function(
                "(id) => window.__STRUCTZ__.app.snapshot.project.id !== id",
                arg=new_project_id,
                timeout=15000,
            )
            page.wait_for_timeout(600)
            copied_project_id = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.project.id"
            )
            assert copied_project_id not in {original_project_id, new_project_id}
            copied_project_base_ids = page.evaluate(
                "() => window.__STRUCTZ__.app.snapshot.baseStructures.map((item) => item.id)"
            )
            assert len(copied_project_base_ids) == len(new_project_base_ids)
            assert set(copied_project_base_ids).isdisjoint(new_project_base_ids), (
                "save-as did not remap component IDs"
            )
            project_options = page.locator("#project-select option").all_inner_texts()
            assert "E2E 多项目" in project_options
            assert any("E2E 多项目 副本" in name for name in project_options), project_options

            page.locator("#project-select").select_option(original_project_id)
            page.wait_for_function(
                "(id) => window.__STRUCTZ__.app.snapshot.project.id === id",
                arg=original_project_id,
                timeout=15000,
            )
            page.wait_for_timeout(700)
            restored_project = page.evaluate(
                """
                () => ({
                  bases: window.__STRUCTZ__.app.snapshot.baseStructures.length,
                  composites: window.__STRUCTZ__.app.snapshot.compositeStructures.length,
                  stack: window.__STRUCTZ__.app.snapshot.stackScene.items.length,
                  hasSharedBase: window.__STRUCTZ__.app.snapshot.baseStructures.some(
                    (item) => item.name === 'E2E共享圆柱',
                  ),
                })
                """
            )
            assert restored_project == {
                "bases": 7,
                "composites": 5,
                "stack": 4,
                "hasSharedBase": True,
            }, restored_project

            page.click('[data-view="perspective"]')
            page.wait_for_timeout(500)
            page.screenshot(path=str(ARTIFACTS / "e2e-final.png"))
            page.set_viewport_size({"width": 1280, "height": 800})
            page.wait_for_timeout(500)
            export_visibility = page.evaluate(
                """
                () => {
                  const ids = ['views-pptx-btn', 'rotation-gif-speed', 'rotation-gif-btn'];
                  return Object.fromEntries(ids.map((id) => {
                    const node = document.getElementById(id);
                    const rect = node?.getBoundingClientRect();
                    return [id, {
                      exists: Boolean(node),
                      visible: Boolean(
                        node
                        && rect
                        && rect.width > 0
                        && rect.height > 0
                        && rect.left >= 0
                        && rect.top >= 0
                        && rect.right <= window.innerWidth
                        && rect.bottom <= window.innerHeight
                      ),
                      rect: rect ? {
                        left: rect.left,
                        top: rect.top,
                        right: rect.right,
                        bottom: rect.bottom,
                      } : null,
                    }];
                  }));
                }
                """
            )
            assert all(item["exists"] and item["visible"] for item in export_visibility.values()), export_visibility
            page.screenshot(path=str(ARTIFACTS / "e2e-export-toolbar-1280.png"))
            context.close()
            browser.close()

        if errors:
            raise AssertionError("Browser errors:\n" + "\n".join(errors))
        print(
            "E2E OK: home page with four tool entries, account login and auth redirect, "
            "zero-based stack naming, center/zero coordinates, base CSV and composite "
            "JSON import, multi-select composite creation, composite rename, stack "
            "rename/hide/rotate/mirror, per-instance XY dimension toggles, adjustable "
            "dimension font, drag/Z edits, "
            "persisted Z display scale, "
            "base proportional scaling and CSV export/template, "
            "composite JSON bundle export/template, in-app help, "
            "resizable stack stage, top-view shadow-free six-view PPTX export, "
            "cylinder composite PPTX regression, 1200x1200 108-frame rotation GIF export, "
            "front/back/left/right/bottom "
            "dimension axes and drag planes, named colors, adjustable UI font, "
            "wirebond creation and template entries, shape creation entries, "
            "multi-project switching/save-as, shared base and "
            "composite components with dependency materialization, shared stacks with "
            "three area-specific upload/use entries, append materialization, persistence"
        )
    except Exception:
        log_handle.flush()
        if log_path.exists():
            print("\n--- server log ---")
            print(log_path.read_text(encoding="utf-8", errors="replace")[-6000:])
        raise
    finally:
        server.terminate()
        try:
            server.wait(timeout=8)
        except subprocess.TimeoutExpired:
            server.kill()
            server.wait(timeout=5)
        log_handle.close()
        shutil.rmtree(temp_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
