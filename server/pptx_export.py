from __future__ import annotations

import base64
import binascii
import io
import tempfile
from datetime import datetime
from pathlib import Path

from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field, field_validator
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.oxml.xmlchemy import OxmlElement
from pptx.util import Inches, Pt

from .models import ProjectSnapshot


MAX_VIEW_IMAGE_BYTES = 12 * 1024 * 1024
MAX_VIEW_IMAGE_PIXELS = 8000
PT_PER_PIXEL = 0.75
PX_PER_INCH = 96

COLORS = {
    "background": "EEE9DE",
    "ink": "20231E",
    "muted": "716B60",
    "accent": "E15632",
    "green": "2E5B4C",
    "soft": "D7CFC0",
}
FONT = "Microsoft YaHei"
SLIDE_WIDTH = 1280
SLIDE_HEIGHT = 720
MARGIN = 72
CONTENT_WIDTH = SLIDE_WIDTH - MARGIN * 2
BODY_TOP = 178
BODY_HEIGHT = 454
MAX_BODY_LINES = 10
IMAGE_AREA = {"left": 160, "top": 126, "width": 960, "height": 540}


class PptxExportError(RuntimeError):
    pass


class StackViewImage(BaseModel):
    key: str = Field(min_length=1, max_length=80)
    title: str = Field(min_length=1, max_length=80)
    caption: str = Field(default="", max_length=160)
    dataUrl: str = Field(min_length=32)
    width: int | None = Field(default=None, gt=0, le=MAX_VIEW_IMAGE_PIXELS)
    height: int | None = Field(default=None, gt=0, le=MAX_VIEW_IMAGE_PIXELS)

    @field_validator("dataUrl", mode="before")
    @classmethod
    def normalize_image_data_url(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        value = value.strip()
        prefix, separator, encoded = value.partition(",")
        if not separator:
            return value
        mime = prefix.split(";", 1)[0].strip().lower()
        if mime == "data:image/jpg":
            mime = "data:image/jpeg"
        if mime not in {"data:image/jpeg", "data:image/png"}:
            return value
        return f"{mime};base64,{''.join(encoded.split())}"

    @field_validator("dataUrl")
    @classmethod
    def validate_image_data_url(cls, value: str) -> str:
        prefix, separator, encoded = value.partition(",")
        if not separator or not prefix.startswith("data:image/"):
            raise ValueError("视图图片必须是 image data URL")
        if prefix not in {"data:image/jpeg;base64", "data:image/png;base64"}:
            raise ValueError("视图图片仅支持 JPEG 或 PNG")
        try:
            image_bytes = base64.b64decode(encoded, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValueError("视图图片 base64 数据无效") from exc
        if len(image_bytes) > MAX_VIEW_IMAGE_BYTES:
            raise ValueError("单张视图图片不能超过 12 MB")
        if not (
            image_bytes.startswith(b"\xff\xd8\xff")
            or image_bytes.startswith(b"\x89PNG\r\n\x1a\n")
        ):
            raise ValueError("视图图片内容不是有效 JPEG/PNG")
        return value


class StackViewsPayload(BaseModel):
    projectName: str = Field(default="未命名结构研究", max_length=120)
    exportedAt: str = Field(default="", max_length=80)
    images: list[StackViewImage] = Field(min_length=6, max_length=6)

    @field_validator("images", mode="before")
    @classmethod
    def normalize_legacy_images(cls, value: object) -> object:
        if not isinstance(value, list):
            return value
        defaults = [
            ("top", "俯视", "X / Y 投影布局"),
            ("front", "前视", "X / Z 结构关系"),
            ("left", "左视", "Y / Z 结构关系"),
            ("oblique-right", "斜上 45° · 右前", "右前上方斜视"),
            ("oblique-left", "斜上 45° · 左前", "左前上方斜视"),
            ("current", "当前视图", "导出时的工作视角"),
        ]
        normalized = []
        for index, item in enumerate(value):
            if isinstance(item, str):
                item = {"dataUrl": item}
            if not isinstance(item, dict):
                normalized.append(item)
                continue

            record = dict(item)
            default_key, default_title, default_caption = (
                defaults[index]
                if index < len(defaults)
                else (f"view-{index + 1}", f"视图 {index + 1}", "")
            )
            capture = record.get("dataUrl")
            if isinstance(capture, dict):
                record.setdefault("width", capture.get("width"))
                record.setdefault("height", capture.get("height"))
                for key in ("dataUrl", "data_url", "url", "src", "data"):
                    if isinstance(capture.get(key), str):
                        record["dataUrl"] = capture[key]
                        break
            if not isinstance(record.get("dataUrl"), str):
                for key in ("data_url", "url", "src", "data", "image"):
                    if isinstance(record.get(key), str):
                        record["dataUrl"] = record[key]
                        break

            record["key"] = str(record.get("key") or record.get("id") or default_key)[:80]
            record["title"] = str(record.get("title") or record.get("name") or default_title)[:80]
            record["caption"] = str(record.get("caption") or default_caption)[:160]
            for dimension in ("width", "height"):
                raw = record.get(dimension)
                if raw in (None, ""):
                    record.pop(dimension, None)
                    continue
                try:
                    number = int(float(raw))
                except (TypeError, ValueError):
                    record.pop(dimension, None)
                    continue
                if 0 < number <= MAX_VIEW_IMAGE_PIXELS:
                    record[dimension] = number
                else:
                    record.pop(dimension, None)
            normalized.append(record)
        return normalized


def build_names_payload(snapshot: ProjectSnapshot) -> dict:
    base_by_id = {item.id: item for item in snapshot.baseStructures}
    composite_by_id = {item.id: item for item in snapshot.compositeStructures}

    stack_items = []
    for item in snapshot.stackScene.items:
        source = (
            composite_by_id.get(item.sourceId)
            if item.sourceType == "composite"
            else base_by_id.get(item.sourceId)
        )
        stack_items.append(
            {
                "name": item.name,
                "sourceName": source.name if source else "来源缺失",
                "visible": item.visible,
                "rotationZ": item.rotationZ,
                "mirrorX": item.mirrorX,
                "mirrorY": item.mirrorY,
            }
        )

    return {
        "projectName": snapshot.project.name,
        "exportedAt": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "baseStructures": [
            {
                "name": item.name,
                "length": item.length,
                "width": item.width,
                "height": item.height,
            }
            for item in snapshot.baseStructures
        ],
        "compositeStructures": [
            {
                "name": item.name,
                "instanceCount": len(item.instances),
                "instanceNames": [instance.name for instance in item.instances],
            }
            for item in snapshot.compositeStructures
        ],
        "stackItems": stack_items,
    }


def _px(value: float):
    return Inches(value / PX_PER_INCH)


def _color(value: str) -> RGBColor:
    return RGBColor.from_string(value)


def _new_presentation() -> Presentation:
    presentation = Presentation()
    presentation.slide_width = _px(SLIDE_WIDTH)
    presentation.slide_height = _px(SLIDE_HEIGHT)
    return presentation


def _new_slide(presentation: Presentation):
    slide = presentation.slides.add_slide(presentation.slide_layouts[6])
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = _color(COLORS["background"])
    return slide


def _style_run(run, *, font_size: float, bold: bool = False, color: str = "20231E") -> None:
    font = run.font
    font.name = FONT
    font.size = Pt(font_size * PT_PER_PIXEL)
    font.bold = bold
    font.color.rgb = _color(color)
    rpr = run._r.get_or_add_rPr()
    for tag in ("a:ea", "a:cs"):
        element = rpr.find(qn(tag))
        if element is None:
            element = OxmlElement(tag)
            rpr.append(element)
        element.set("typeface", FONT)


def _add_text(
    slide,
    position: dict[str, float],
    text: str,
    *,
    font_size: float,
    color: str = "20231E",
    bold: bool = False,
    alignment=PP_ALIGN.LEFT,
    name: str = "text",
):
    shape = slide.shapes.add_textbox(
        _px(position["left"]),
        _px(position["top"]),
        _px(position.get("width", CONTENT_WIDTH)),
        _px(position.get("height", 24)),
    )
    shape.name = name
    frame = shape.text_frame
    frame.clear()
    frame.margin_left = 0
    frame.margin_right = 0
    frame.margin_top = 0
    frame.margin_bottom = 0
    frame.vertical_anchor = MSO_ANCHOR.TOP
    frame.word_wrap = True
    frame.auto_size = None

    for index, line in enumerate(str(text).split("\n")):
        paragraph = frame.paragraphs[0] if index == 0 else frame.add_paragraph()
        paragraph.alignment = alignment
        paragraph.space_before = 0
        paragraph.space_after = 0
        paragraph.line_spacing = 1.0
        _style_run(
            paragraph.add_run(),
            font_size=font_size,
            bold=bold,
            color=color,
        )
        paragraph.runs[0].text = line
    return shape


def _display_units(value: str) -> float:
    total = 0.0
    for character in str(value):
        code = ord(character)
        if code >= 0x2E80:
            total += 1.0
        elif character == " ":
            total += 0.32
        elif character in "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789":
            total += 0.62
        else:
            total += 0.54
    return total


def _wrap_line(value: str, max_units: float = 56) -> list[str]:
    lines: list[str] = []
    current = ""
    used = 0.0
    for character in str(value):
        width = _display_units(character)
        if current and used + width > max_units:
            lines.append(current)
            current = character
            used = width
        else:
            current += character
            used += width
    if current:
        lines.append(current)
    return lines or [""]


def _add_page_chrome(slide, section: str, page_label: str, exported_at: str) -> None:
    _add_text(
        slide,
        {"left": MARGIN, "top": 40, "width": 640, "height": 24},
        f"STRUCT.Z  /  {section}",
        font_size=16,
        bold=True,
        color=COLORS["accent"],
        name="section-label",
    )
    _add_text(
        slide,
        {"left": 970, "top": 40, "width": 238, "height": 24},
        page_label,
        font_size=16,
        color=COLORS["muted"],
        alignment=PP_ALIGN.RIGHT,
        name="page-label",
    )
    _add_text(
        slide,
        {"left": MARGIN, "top": 680, "width": CONTENT_WIDTH, "height": 20},
        f"结构名称索引  ·  {exported_at or ''}",
        font_size=16,
        color=COLORS["muted"],
        name="footer",
    )


def _add_cover(presentation: Presentation, data: dict) -> None:
    slide = _new_slide(presentation)
    _add_text(
        slide,
        {"left": MARGIN, "top": 66, "width": CONTENT_WIDTH, "height": 30},
        "STRUCT.Z  /  STRUCTURE INDEX",
        font_size=18,
        bold=True,
        color=COLORS["accent"],
        name="cover-eyebrow",
    )
    _add_text(
        slide,
        {"left": MARGIN, "top": 152, "width": 980, "height": 190},
        data.get("projectName") or "未命名结构研究",
        font_size=58,
        bold=True,
        color=COLORS["ink"],
        name="cover-title",
    )
    _add_text(
        slide,
        {"left": MARGIN, "top": 370, "width": 900, "height": 52},
        "结构名称索引",
        font_size=32,
        bold=True,
        color=COLORS["green"],
        name="cover-subtitle",
    )
    _add_text(
        slide,
        {"left": MARGIN, "top": 460, "width": 900, "height": 48},
        (
            f"{len(data.get('baseStructures', []))} 个基础构件     "
            f"{len(data.get('compositeStructures', []))} 个组合结构     "
            f"{len(data.get('stackItems', []))} 个堆叠实例"
        ),
        font_size=22,
        color=COLORS["ink"],
        name="cover-summary",
    )
    _add_text(
        slide,
        {"left": MARGIN, "top": 620, "width": CONTENT_WIDTH, "height": 24},
        data.get("exportedAt") or "",
        font_size=16,
        color=COLORS["muted"],
        name="cover-date",
    )


def _build_entries(kind: str, data: dict) -> list[list[str]]:
    if kind == "base":
        return [
            [
                f"{index + 1:02d}  {item['name']}",
                f"      {item['length']:.2f} × {item['width']:.2f} × {item['height']:.2f}",
            ]
            for index, item in enumerate(data.get("baseStructures", []))
        ]
    if kind == "composite":
        return [
            [
                f"{index + 1:02d}  {item['name']}  ·  {item['instanceCount']} 个实例",
                (
                    f"      实例：{' / '.join(item['instanceNames'])}"
                    if item.get("instanceNames")
                    else "      暂无实例"
                ),
            ]
            for index, item in enumerate(data.get("compositeStructures", []))
        ]

    entries = []
    for index, item in enumerate(data.get("stackItems", [])):
        states = ["显示" if item.get("visible") else "隐藏"]
        if item.get("rotationZ"):
            states.append(f"旋转 {item['rotationZ']:g}°")
        if item.get("mirrorX"):
            states.append("镜像 X")
        if item.get("mirrorY"):
            states.append("镜像 Y")
        entries.append(
            [
                f"{index + 1:02d}  {item['name']}  ·  {item['sourceName']}",
                f"      {'  ·  '.join(states)}",
            ]
        )
    return entries


def _paginate_entries(entries: list[list[str]]) -> list[list[str]]:
    pages: list[list[str]] = []
    current: list[str] = []
    current_lines = 0
    for entry in entries:
        wrapped: list[str] = []
        for index, line in enumerate(entry):
            parts = _wrap_line(line, 52 if index == 0 else 54)
            wrapped.extend(parts if index == 0 else [f"  {part}" for part in parts])
        if current and current_lines + len(wrapped) > MAX_BODY_LINES:
            pages.append(current)
            current = []
            current_lines = 0
        current.extend(wrapped)
        current_lines += len(wrapped)
    if current:
        pages.append(current)
    return pages or [["暂无记录"]]


def _add_section(
    presentation: Presentation,
    *,
    section: str,
    title: str,
    kind: str,
    section_index: int,
    data: dict,
) -> None:
    pages = _paginate_entries(_build_entries(kind, data))
    for page_index, lines in enumerate(pages):
        slide = _new_slide(presentation)
        _add_page_chrome(
            slide,
            section,
            f"{section_index:02d} / {page_index + 1:02d}",
            str(data.get("exportedAt") or ""),
        )
        _add_text(
            slide,
            {"left": MARGIN, "top": 92, "width": CONTENT_WIDTH, "height": 62},
            title,
            font_size=40,
            bold=True,
            color=COLORS["ink"],
            name="section-title",
        )
        _add_text(
            slide,
            {"left": MARGIN, "top": BODY_TOP, "width": CONTENT_WIDTH, "height": BODY_HEIGHT},
            "\n".join(lines),
            font_size=20,
            color=COLORS["ink"],
            name="name-list",
        )


def _decode_data_url(value: str) -> tuple[bytes, str]:
    prefix, separator, encoded = value.partition(",")
    if not separator or prefix not in {"data:image/jpeg;base64", "data:image/png;base64"}:
        raise PptxExportError("视图图片格式无效")
    try:
        image_bytes = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise PptxExportError("视图图片 base64 数据无效") from exc
    if len(image_bytes) > MAX_VIEW_IMAGE_BYTES:
        raise PptxExportError("单张视图图片不能超过 12 MB")
    return image_bytes, prefix.split(";", 1)[0].removeprefix("data:")


def _image_dimensions(image_bytes: bytes) -> tuple[int, int]:
    try:
        with Image.open(io.BytesIO(image_bytes)) as image:
            width, height = image.size
    except (OSError, UnidentifiedImageError, ValueError) as exc:
        raise PptxExportError("视图图片内容不是有效图片") from exc
    if not (0 < width <= MAX_VIEW_IMAGE_PIXELS and 0 < height <= MAX_VIEW_IMAGE_PIXELS):
        raise PptxExportError("视图图片尺寸超出限制")
    return width, height


def _fitted_image_position(source_width: int, source_height: int) -> dict[str, float]:
    aspect = source_width / source_height
    width = IMAGE_AREA["width"]
    height = width / aspect
    if height > IMAGE_AREA["height"]:
        height = IMAGE_AREA["height"]
        width = height * aspect
    return {
        "left": IMAGE_AREA["left"] + (IMAGE_AREA["width"] - width) / 2,
        "top": IMAGE_AREA["top"] + (IMAGE_AREA["height"] - height) / 2,
        "width": width,
        "height": height,
    }


def create_names_pptx(snapshot: ProjectSnapshot) -> tuple[Path, Path]:
    work_dir = Path(tempfile.mkdtemp(prefix="struct-z-pptx-"))
    output_path = work_dir / "structure-names.pptx"
    try:
        data = build_names_payload(snapshot)
        presentation = _new_presentation()
        _add_cover(presentation, data)
        _add_section(
            presentation,
            section="01 / BASE",
            title="基础构件",
            kind="base",
            section_index=1,
            data=data,
        )
        _add_section(
            presentation,
            section="02 / COMPOSITE",
            title="组合结构",
            kind="composite",
            section_index=2,
            data=data,
        )
        _add_section(
            presentation,
            section="03 / STACK",
            title="堆叠实例",
            kind="stack",
            section_index=3,
            data=data,
        )
        presentation.save(output_path)
    except PptxExportError:
        raise
    except Exception as exc:
        raise PptxExportError(f"结构名称 PPTX 生成失败：{exc}") from exc
    finally:
        if not output_path.exists():
            import shutil

            shutil.rmtree(work_dir, ignore_errors=True)
    return output_path, work_dir


def create_stack_views_pptx(payload: StackViewsPayload) -> tuple[Path, Path]:
    work_dir = Path(tempfile.mkdtemp(prefix="struct-z-views-pptx-"))
    output_path = work_dir / "stack-views.pptx"
    try:
        presentation = _new_presentation()
        for index, item in enumerate(payload.images):
            image_bytes, image_format = _decode_data_url(item.dataUrl)
            source_width, source_height = _image_dimensions(image_bytes)
            position = _fitted_image_position(source_width, source_height)

            slide = _new_slide(presentation)
            _add_text(
                slide,
                {"left": 160, "top": 24, "width": 620, "height": 24},
                "STRUCT.Z  /  STACK VIEWS",
                font_size=16,
                bold=True,
                color=COLORS["accent"],
                name="section-label",
            )
            _add_text(
                slide,
                {"left": 964, "top": 24, "width": 156, "height": 24},
                f"{index + 1:02d} / 06",
                font_size=16,
                color=COLORS["muted"],
                alignment=PP_ALIGN.RIGHT,
                name="page-label",
            )
            _add_text(
                slide,
                {"left": 160, "top": 55, "width": 960, "height": 54},
                item.title or f"视图 {index + 1}",
                font_size=35,
                bold=True,
                color=COLORS["ink"],
                name="view-title",
            )
            picture = slide.shapes.add_picture(
                io.BytesIO(image_bytes),
                _px(position["left"]),
                _px(position["top"]),
                _px(position["width"]),
                _px(position["height"]),
            )
            picture.name = f"stack-view-{item.key}-{image_format}"
            footer = "  ·  ".join(
                part
                for part in (
                    payload.projectName or "未命名结构研究",
                    item.caption,
                    payload.exportedAt,
                )
                if part
            )
            _add_text(
                slide,
                {"left": 160, "top": 682, "width": 960, "height": 22},
                footer,
                font_size=16,
                color=COLORS["muted"],
                name="footer",
            )
        presentation.save(output_path)
    except PptxExportError:
        raise
    except Exception as exc:
        raise PptxExportError(f"视图 PPTX 生成失败：{exc}") from exc
    finally:
        if not output_path.exists():
            import shutil

            shutil.rmtree(work_dir, ignore_errors=True)
    return output_path, work_dir
