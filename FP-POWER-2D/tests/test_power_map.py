from __future__ import annotations

from io import BytesIO

from openpyxl import load_workbook

from server.power_map import build_power_map_workbook, safe_map_filename
from server.schemas import PowerMapRequest


def _instance(**overrides):
    data = {
        "name": "CPU0",
        "moduleName": "CPU",
        "kind": "leaf",
        "x": 0.0,
        "y": 0.0,
        "width": 5000.0,
        "height": 5000.0,
        "power": 100.0,
        "density": 4.0,
        "color": "#4F7CFF",
        "domains": "VDD",
        "dates": "2026-12-06",
    }
    data.update(overrides)
    return data


def test_power_map_grid_conserves_total_power():
    content, name = build_power_map_workbook(
        chip_name="T",
        chip_width=10000,
        chip_height=10000,
        filters=["PVT: TT"],
        metric="density",
        grid_cols=10,
        grid_rows=10,
        instances=[_instance()],
    )
    assert name.endswith(".xlsx")
    workbook = load_workbook(BytesIO(content.getvalue()))
    assert workbook.sheetnames == ["Power Map", "Modules"]
    sheet = workbook["Power Map"]
    total = 0.0
    for row in range(6, 16):
        for column in range(2, 12):
            total += float(sheet.cell(row=row, column=column).value or 0.0)
    # 10×10 网格、Chip 10000×10000 µm，单格 1 mm²，密度积分应等于总功耗
    assert abs(total - 100.0) < 0.5


def test_power_map_modules_sheet_lists_geometry():
    content, _ = build_power_map_workbook(
        chip_name="T",
        chip_width=8000,
        chip_height=6000,
        instances=[_instance(x=1000, y=2000, width=3000, height=2000, power=50)],
    )
    workbook = load_workbook(BytesIO(content.getvalue()))
    rows = list(workbook["Modules"].iter_rows(min_row=3, max_row=3, values_only=True))
    assert rows[0][0] == "CPU0"
    assert rows[0][3] == 1000 and rows[0][4] == 2000
    assert rows[0][5] == 3000 and rows[0][6] == 2000
    assert abs(rows[0][7] - 6.0) < 1e-6
    assert rows[0][8] == 50


def test_power_map_clips_instances_outside_chip():
    content, _ = build_power_map_workbook(
        chip_name="T",
        chip_width=1000,
        chip_height=1000,
        grid_cols=10,
        grid_rows=10,
        instances=[_instance(x=-5000, y=-5000, width=6000, height=6000, power=10)],
    )
    workbook = load_workbook(BytesIO(content.getvalue()))
    sheet = workbook["Power Map"]
    total_density = sum(
        float(sheet.cell(row=row, column=column).value or 0.0)
        for row in range(6, 16)
        for column in range(2, 12)
    )
    # 单格 100×100 µm = 0.01 mm²；6000×6000 的实例只有 1000×1000 落在 Chip 内
    total_power = total_density * 0.01
    assert abs(total_power - 10.0 / 36.0) < 0.01


def test_power_map_request_validates_grid():
    payload = PowerMapRequest(chipName="T", chipWidth=1000, chipHeight=1000, gridCols=50, gridRows=50)
    assert payload.metric == "density"
    assert payload.instances == []


def test_safe_map_filename_keeps_chinese():
    name = safe_map_filename("BAILUV300 功耗图.xlsx")
    assert name.endswith(".xlsx")
    assert "功耗图" in name
