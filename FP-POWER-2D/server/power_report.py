from __future__ import annotations

import re
from datetime import datetime
from io import BytesIO
from pathlib import Path
from typing import Any

from openpyxl import Workbook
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


def safe_report_filename(value: str) -> str:
    name = Path(str(value or "power-report.xlsx")).name
    name = re.sub(r"[^0-9A-Za-z._-]+", "-", name).strip(".-") or "power-report.xlsx"
    if not name.lower().endswith(".xlsx"):
        name += ".xlsx"
    return name


def build_power_workbook(
    *,
    title: str,
    chip_name: str,
    filters: list[str],
    columns: list[dict[str, Any]],
    rows: list[list[Any]],
    totals: list[Any] | None = None,
) -> tuple[BytesIO, str]:
    if not columns:
        raise ValueError("Power report requires at least one column")

    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Power"
    sheet.sheet_view.showGridLines = False
    sheet.freeze_panes = "A6"

    column_count = len(columns)
    last_column = get_column_letter(column_count)
    thin = Side(style="thin", color=LINE)
    border = Border(bottom=thin)

    sheet.merge_cells(start_row=1, start_column=1, end_row=1, end_column=column_count)
    title_cell = sheet.cell(row=1, column=1, value=title or "FP POWER 2D Power Report")
    title_cell.font = Font(name="Calibri", size=18, bold=True, color=ACCENT)
    title_cell.fill = PatternFill("solid", fgColor=TITLE_FILL)
    title_cell.alignment = Alignment(vertical="center")
    sheet.row_dimensions[1].height = 34

    subtitle = f"Chip: {chip_name or '-'}    Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}"
    sheet.merge_cells(start_row=2, start_column=1, end_row=2, end_column=column_count)
    subtitle_cell = sheet.cell(row=2, column=1, value=subtitle)
    subtitle_cell.font = Font(name="Calibri", size=10, color=MUTED)

    filter_text = "    ".join(str(item) for item in filters if str(item).strip()) or "Filters: All"
    sheet.merge_cells(start_row=3, start_column=1, end_row=3, end_column=column_count)
    filter_cell = sheet.cell(row=3, column=1, value=filter_text)
    filter_cell.font = Font(name="Calibri", size=9, color=MUTED)
    filter_cell.alignment = Alignment(vertical="center", wrap_text=True)
    sheet.row_dimensions[3].height = 24

    header_row = 5
    for index, column in enumerate(columns, start=1):
        cell = sheet.cell(row=header_row, column=index, value=str(column.get("label") or ""))
        cell.font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor=HEADER_FILL)
        cell.alignment = Alignment(horizontal="right" if column.get("numeric") else "left", vertical="center")
    sheet.row_dimensions[header_row].height = 25

    for row_index, values in enumerate(rows, start=header_row + 1):
        fill = PatternFill("solid", fgColor=ROW_FILL) if (row_index - header_row) % 2 == 0 else None
        for column_index, column in enumerate(columns, start=1):
            value = values[column_index - 1] if column_index - 1 < len(values) else None
            cell = sheet.cell(row=row_index, column=column_index, value=value)
            cell.font = Font(name="Calibri", size=10, color=INK)
            cell.border = border
            cell.alignment = Alignment(
                horizontal="right" if column.get("numeric") else "left",
                vertical="center",
                wrap_text=not bool(column.get("numeric")),
            )
            if fill:
                cell.fill = fill
            if column.get("numeric") and isinstance(value, (int, float)):
                cell.number_format = str(column.get("format") or "0.00")

    if totals is not None:
        total_row = header_row + len(rows) + 1
        for column_index, column in enumerate(columns, start=1):
            value = totals[column_index - 1] if column_index - 1 < len(totals) else None
            cell = sheet.cell(row=total_row, column=column_index, value=value)
            cell.font = Font(name="Calibri", size=10, bold=True, color=INK)
            cell.fill = PatternFill("solid", fgColor=TOTAL_FILL)
            cell.border = Border(top=Side(style="medium", color=ACCENT), bottom=thin)
            cell.alignment = Alignment(horizontal="right" if column.get("numeric") else "left", vertical="center")
            if column.get("numeric") and isinstance(value, (int, float)):
                cell.number_format = str(column.get("format") or "0.00")

    for column_index, column in enumerate(columns, start=1):
        label_width = len(str(column.get("label") or "")) + 4
        content_width = max(
            (len(str(row[column_index - 1])) for row in rows if column_index - 1 < len(row)),
            default=8,
        )
        sheet.column_dimensions[get_column_letter(column_index)].width = min(42, max(11, label_width, content_width + 2))

    data_end = header_row + len(rows) + (1 if totals is not None else 0)
    sheet.auto_filter.ref = f"A{header_row}:{last_column}{max(header_row, data_end)}"
    sheet.page_setup.orientation = "landscape"
    sheet.page_setup.fitToWidth = 1
    sheet.sheet_properties.pageSetUpPr.fitToPage = True

    output = BytesIO()
    workbook.save(output)
    output.seek(0)
    return output, safe_report_filename(f"{chip_name or 'fp-power-2d'}-power-report.xlsx")
