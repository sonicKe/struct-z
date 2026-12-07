from __future__ import annotations

import re
from collections.abc import Sequence
from datetime import datetime
from io import BytesIO
from pathlib import Path
from typing import Any

from openpyxl import Workbook
from openpyxl.formatting.rule import ColorScaleRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter


INK = "172033"
MUTED = "64748B"
ACCENT = "2458D8"
HEADER_FILL = "1E3A5F"
TITLE_FILL = "EAF0FF"
ROW_FILL = "F8FAFC"
TOTAL_FILL = "DBEAFE"
LINE = "D9E3F0"

MAX_GRID = 400


def safe_map_filename(value: str, fallback: str = "power-map.xlsx") -> str:
    name = Path(str(value or fallback)).name
    name = re.sub(r"[^0-9A-Za-z._\-\u4e00-\u9fff]+", "-", name).strip(".-") or fallback
    if not name.lower().endswith(".xlsx"):
        name += ".xlsx"
    return name


def _scale(instances: Sequence[dict[str, Any]], chip_width: float, chip_height: float,
           grid_cols: int, grid_rows: int) -> tuple[list[list[float]], float, float]:
    """把每个实例的功耗按面积比例分摊到网格单元，返回 (功耗矩阵, 单元宽, 单元高)。"""
    cols = max(1, min(MAX_GRID, int(grid_cols)))
    rows = max(1, min(MAX_GRID, int(grid_rows)))
    cell_w = max(1e-9, chip_width / cols)
    cell_h = max(1e-9, chip_height / rows)
    power = [[0.0] * cols for _ in range(rows)]

    for instance in instances:
        value = float(instance.get("power") or 0.0)
        width = float(instance.get("width") or 0.0)
        height = float(instance.get("height") or 0.0)
        if value <= 0 or width <= 0 or height <= 0:
            continue
        x0 = float(instance.get("x") or 0.0)
        y0 = float(instance.get("y") or 0.0)
        x1 = x0 + width
        y1 = y0 + height
        # 只统计落在 Chip 内的部分；坐标可能为负
        clip_x0 = max(0.0, x0)
        clip_y0 = max(0.0, y0)
        clip_x1 = min(float(chip_width), x1)
        clip_y1 = min(float(chip_height), y1)
        if clip_x1 <= clip_x0 or clip_y1 <= clip_y0:
            continue
        area = width * height
        col_start = int(clip_x0 // cell_w)
        col_end = min(cols - 1, int((clip_x1 - 1e-9) // cell_w))
        row_start = int(clip_y0 // cell_h)
        row_end = min(rows - 1, int((clip_y1 - 1e-9) // cell_h))
        for row in range(row_start, row_end + 1):
            band_y0 = row * cell_h
            overlap_y = max(0.0, min(clip_y1, band_y0 + cell_h) - max(clip_y0, band_y0))
            if overlap_y <= 0:
                continue
            for col in range(col_start, col_end + 1):
                band_x0 = col * cell_w
                overlap_x = max(0.0, min(clip_x1, band_x0 + cell_w) - max(clip_x0, band_x0))
                if overlap_x <= 0:
                    continue
                power[row][col] += value * (overlap_x * overlap_y) / area
    return power, cell_w, cell_h


def build_power_map_workbook(
    *,
    chip_name: str,
    chip_width: float,
    chip_height: float,
    filters: Sequence[str] = (),
    metric: str = "density",
    grid_cols: int = 100,
    grid_rows: int = 100,
    instances: Sequence[dict[str, Any]] = (),
) -> tuple[BytesIO, str]:
    """生成 Power Map 工作簿：网格密度矩阵 + 逐实例几何/功耗明细。"""
    chip_width = max(1e-9, float(chip_width or 1.0))
    chip_height = max(1e-9, float(chip_height or 1.0))
    grid_cols = max(1, min(MAX_GRID, int(grid_cols or 100)))
    grid_rows = max(1, min(MAX_GRID, int(grid_rows or 100)))

    power, cell_w, cell_h = _scale(instances, chip_width, chip_height, grid_cols, grid_rows)
    cell_area_mm2 = (cell_w * cell_h) / 1_000_000.0
    density = [
        [(value / cell_area_mm2) if cell_area_mm2 > 0 else 0.0 for value in row]
        for row in power
    ]

    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Power Map"
    sheet.sheet_view.showGridLines = False

    thin = Side(style="thin", color=LINE)
    last_column = get_column_letter(grid_cols + 1)
    data_first_row = 6
    data_last_row = data_first_row + grid_rows - 1

    sheet.merge_cells(start_row=1, start_column=1, end_row=1, end_column=min(grid_cols + 1, 12))
    title_cell = sheet.cell(row=1, column=1, value=f"{chip_name or 'Chip'} · Power Map")
    title_cell.font = Font(name="Calibri", size=18, bold=True, color=ACCENT)
    title_cell.fill = PatternFill("solid", fgColor=TITLE_FILL)
    title_cell.alignment = Alignment(vertical="center")
    sheet.row_dimensions[1].height = 32

    metric_label = "功耗密度 (mW/mm²)" if metric == "density" else "单实例功耗 (mW)"
    info = (
        f"Chip {chip_width:.0f} × {chip_height:.0f} µm    Grid {grid_cols} × {grid_rows}    "
        f"Cell {cell_w:.2f} × {cell_h:.2f} µm    Metric {metric_label}    "
        f"Generated {datetime.now().strftime('%Y-%m-%d %H:%M')}"
    )
    sheet.merge_cells(start_row=2, start_column=1, end_row=2, end_column=min(grid_cols + 1, 12))
    info_cell = sheet.cell(row=2, column=1, value=info)
    info_cell.font = Font(name="Calibri", size=9, color=MUTED)

    filter_text = "    ".join(str(item) for item in filters if str(item).strip()) or "Filters: All"
    sheet.merge_cells(start_row=3, start_column=1, end_row=3, end_column=min(grid_cols + 1, 12))
    filter_cell = sheet.cell(row=3, column=1, value=filter_text)
    filter_cell.font = Font(name="Calibri", size=9, color=MUTED)

    header_row = 5
    corner = sheet.cell(row=header_row, column=1, value="Y \\ X (µm)")
    corner.font = Font(name="Calibri", size=9, bold=True, color="FFFFFF")
    corner.fill = PatternFill("solid", fgColor=HEADER_FILL)
    corner.alignment = Alignment(horizontal="center", vertical="center")
    for col in range(grid_cols):
        band = f"{col * cell_w:.0f}–{(col + 1) * cell_w:.0f}"
        cell = sheet.cell(row=header_row, column=col + 2, value=band)
        cell.font = Font(name="Calibri", size=8, bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor=HEADER_FILL)
        cell.alignment = Alignment(horizontal="center", vertical="center")
    sheet.row_dimensions[header_row].height = 30

    for row in range(grid_rows):
        label = sheet.cell(row=data_first_row + row, column=1, value=f"{row * cell_h:.0f}–{(row + 1) * cell_h:.0f}")
        label.font = Font(name="Calibri", size=8, bold=True, color=MUTED)
        label.fill = PatternFill("solid", fgColor=ROW_FILL if row % 2 == 0 else "FFFFFF")
        label.alignment = Alignment(horizontal="center")
        for col in range(grid_cols):
            cell = sheet.cell(row=data_first_row + row, column=col + 2, value=round(density[row][col], 6))
            cell.font = Font(name="Calibri", size=8, color=INK)
            cell.number_format = "0.000"
            cell.alignment = Alignment(horizontal="center")

    data_range = f"B{data_first_row}:{last_column}{data_last_row}"
    sheet.conditional_formatting.add(
        data_range,
        ColorScaleRule(
            start_type="min", start_color="EFF6FF",
            mid_type="percentile", mid_value=50, mid_color="FDE68A",
            end_type="max", end_color="DC2626",
        ),
    )
    sheet.freeze_panes = f"B{data_first_row}"
    sheet.column_dimensions["A"].width = 12
    for col in range(grid_cols):
        sheet.column_dimensions[get_column_letter(col + 2)].width = 6.5

    # ---- Modules sheet ----
    modules = workbook.create_sheet("Modules")
    modules.sheet_view.showGridLines = False
    modules.freeze_panes = "A3"
    headers = [
        "实例", "模块", "类型", "X 坐标 (µm)", "Y 坐标 (µm)", "X 尺寸 (µm)", "Y 尺寸 (µm)",
        "面积 (mm²)", "单实例峰值 (mW)", "功耗密度 (mW/mm²)", "电源域", "有效日期",
    ]
    modules.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(headers))
    head = modules.cell(row=1, column=1, value=f"{chip_name or 'Chip'} · Modules")
    head.font = Font(name="Calibri", size=15, bold=True, color=ACCENT)
    head.fill = PatternFill("solid", fgColor=TITLE_FILL)
    modules.row_dimensions[1].height = 28

    for index, label in enumerate(headers, start=1):
        cell = modules.cell(row=2, column=index, value=label)
        cell.font = Font(name="Calibri", size=9, bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor=HEADER_FILL)
        cell.alignment = Alignment(horizontal="right" if index >= 4 else "left", vertical="center", wrap_text=True)
    modules.row_dimensions[2].height = 30

    ordered = sorted(instances, key=lambda item: float(item.get("power") or 0.0), reverse=True)
    total_power = 0.0
    total_area = 0.0
    for offset, item in enumerate(ordered):
        row = 3 + offset
        width = float(item.get("width") or 0.0)
        height = float(item.get("height") or 0.0)
        area = (width * height) / 1_000_000.0
        value = float(item.get("power") or 0.0)
        total_power += value
        total_area += area
        values = [
            str(item.get("name") or ""),
            str(item.get("moduleName") or ""),
            "组合模块" if item.get("kind") == "composite" else "基础模块",
            float(item.get("x") or 0.0),
            float(item.get("y") or 0.0),
            width,
            height,
            area,
            value,
            (value / area) if area > 0 else 0.0,
            str(item.get("domains") or ""),
            str(item.get("dates") or ""),
        ]
        for index, field in enumerate(values, start=1):
            cell = modules.cell(row=row, column=index, value=field)
            cell.font = Font(name="Calibri", size=9, color=INK)
            cell.border = Border(bottom=thin)
            cell.alignment = Alignment(horizontal="right" if index >= 4 else "left", vertical="center")
            if index in (4, 5, 6, 7):
                cell.number_format = "0"
            elif index in (8, 9, 10):
                cell.number_format = "0.000"
            if offset % 2 == 1:
                cell.fill = PatternFill("solid", fgColor=ROW_FILL)

    total_row = 3 + len(ordered)
    totals = [
        "合计", f"{len(ordered)} 个实例", "", "", "", "", "",
        round(total_area, 3), round(total_power, 3),
        round((total_power / total_area) if total_area > 0 else 0.0, 3),
        "", "",
    ]
    for index, field in enumerate(totals, start=1):
        cell = modules.cell(row=total_row, column=index, value=field)
        cell.font = Font(name="Calibri", size=9, bold=True, color=INK)
        cell.fill = PatternFill("solid", fgColor=TOTAL_FILL)
        cell.border = Border(top=Side(style="medium", color=ACCENT), bottom=thin)
        cell.alignment = Alignment(horizontal="right" if index >= 4 else "left", vertical="center")
        if index in (8, 9, 10):
            cell.number_format = "0.000"

    widths = [18, 22, 10, 12, 12, 12, 12, 11, 14, 16, 18, 14]
    for index, width in enumerate(widths, start=1):
        modules.column_dimensions[get_column_letter(index)].width = width
    modules.auto_filter.ref = f"A2:{get_column_letter(len(headers))}{max(2, total_row - 1)}"

    output = BytesIO()
    workbook.save(output)
    output.seek(0)
    return output, safe_map_filename(f"{chip_name or 'fp-power-2d'}-power-map.xlsx")
