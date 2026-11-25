from __future__ import annotations

import base64
import binascii
import io
import math
import tempfile
from pathlib import Path

from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field, field_validator


MAX_GIF_FRAMES = 240
MAX_GIF_FRAME_BYTES = 6 * 1024 * 1024
MAX_GIF_DIMENSION = 1800
PALETTE_TILE = 160
PALETTE_COLUMNS = 6
PALETTE_SAMPLE_FRAMES = 12


class GifExportError(RuntimeError):
    pass


class GifFrame(BaseModel):
    dataUrl: str = Field(min_length=32)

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
            raise ValueError("GIF 帧必须是 image data URL")
        if prefix not in {"data:image/jpeg;base64", "data:image/png;base64"}:
            raise ValueError("GIF 帧仅支持 JPEG 或 PNG")
        try:
            image_bytes = base64.b64decode(encoded, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValueError("GIF 帧 base64 数据无效") from exc
        if len(image_bytes) > MAX_GIF_FRAME_BYTES:
            raise ValueError("单帧图片不能超过 6 MB")
        if not (
            image_bytes.startswith(b"\xff\xd8\xff")
            or image_bytes.startswith(b"\x89PNG\r\n\x1a\n")
        ):
            raise ValueError("GIF 帧内容不是有效 JPEG/PNG")
        return value


class RotateGifPayload(BaseModel):
    projectName: str = Field(default="未命名结构研究", max_length=120)
    exportedAt: str = Field(default="", max_length=80)
    frameDelayMs: int = Field(default=60, ge=20, le=500)
    frames: list[GifFrame] = Field(min_length=8, max_length=MAX_GIF_FRAMES)

    @field_validator("frames", mode="before")
    @classmethod
    def normalize_legacy_frames(cls, value: object) -> object:
        if not isinstance(value, list):
            return value
        return [
            {"dataUrl": item} if isinstance(item, str) else item
            for item in value
        ]


def _decode_data_url(data_url: str) -> bytes:
    _, _, encoded = data_url.partition(",")
    return base64.b64decode(encoded, validate=True)


def _load_frame(frame: GifFrame, index: int) -> Image.Image:
    try:
        with Image.open(io.BytesIO(_decode_data_url(frame.dataUrl))) as source:
            source.load()
            image = source.convert("RGB")
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise GifExportError(f"第 {index + 1} 帧无法解码") from exc
    width, height = image.size
    if width < 32 or height < 32:
        raise GifExportError("GIF 帧尺寸过小")
    if width > MAX_GIF_DIMENSION or height > MAX_GIF_DIMENSION:
        raise GifExportError(f"GIF 帧尺寸不能超过 {MAX_GIF_DIMENSION} × {MAX_GIF_DIMENSION}")
    return image


def _build_global_palette(frames: list[Image.Image]) -> Image.Image:
    width, height = frames[0].size
    tile_size = max(32, min(PALETTE_TILE, width, height))
    columns = max(1, min(PALETTE_COLUMNS, len(frames)))
    rows = math.ceil(len(frames) / columns)
    sheet = Image.new("RGB", (columns * tile_size, rows * tile_size), (238, 233, 222))
    for index, frame in enumerate(frames):
        thumbnail = frame.copy()
        thumbnail.thumbnail((tile_size, tile_size), Image.Resampling.LANCZOS)
        left = (index % columns) * tile_size + (tile_size - thumbnail.width) // 2
        top = (index // columns) * tile_size + (tile_size - thumbnail.height) // 2
        sheet.paste(thumbnail, (left, top))
    return sheet.quantize(
        colors=256,
        method=Image.Quantize.MEDIANCUT,
        dither=Image.Dither.NONE,
    )


def _sample_frame_indices(count: int, limit: int = PALETTE_SAMPLE_FRAMES) -> list[int]:
    if count <= limit:
        return list(range(count))
    step = (count - 1) / (limit - 1)
    return sorted({round(index * step) for index in range(limit)})


def _quantize_single_frame(frame: Image.Image) -> Image.Image:
    return frame.quantize(
        colors=256,
        method=Image.Quantize.MEDIANCUT,
        dither=Image.Dither.NONE,
    )


def _iter_quantized_frames(
    frames: list[GifFrame],
    expected_size: tuple[int, int],
    palette: Image.Image | None,
    sample_images: dict[int, Image.Image],
):
    for index, frame in enumerate(frames):
        image = sample_images.pop(index, None)
        if image is None:
            image = _load_frame(frame, index)
        if image.size != expected_size:
            raise GifExportError("GIF 所有帧必须使用相同尺寸")
        if palette is not None:
            yield image.quantize(
                palette=palette,
                dither=Image.Dither.NONE,
            )
        else:
            yield _quantize_single_frame(image)


def create_rotation_gif(payload: RotateGifPayload) -> tuple[Path, Path]:
    frame_specs = payload.frames
    sample_indices = _sample_frame_indices(len(frame_specs))
    sample_images: dict[int, Image.Image] = {}
    expected_size: tuple[int, int] | None = None
    for index in sample_indices:
        image = _load_frame(frame_specs[index], index)
        if expected_size is None:
            expected_size = image.size
        elif image.size != expected_size:
            raise GifExportError("GIF 所有帧必须使用相同尺寸")
        sample_images[index] = image
    if expected_size is None:
        raise GifExportError("GIF 至少需要一帧")

    try:
        palette = _build_global_palette(list(sample_images.values()))
    except (ValueError, OSError):
        palette = None

    quantized_frames = _iter_quantized_frames(
        frame_specs,
        expected_size,
        palette,
        sample_images,
    )
    try:
        first_frame = next(quantized_frames)
    except StopIteration as exc:
        raise GifExportError("GIF 至少需要一帧") from exc

    work_dir = Path(tempfile.mkdtemp(prefix="struct-z-rotation-gif-"))
    output_path = work_dir / "stack-rotation.gif"
    try:
        first_frame.save(
            output_path,
            format="GIF",
            save_all=True,
            append_images=quantized_frames,
            duration=payload.frameDelayMs,
            loop=0,
            optimize=False,
            disposal=2,
            background=0,
            comment=(
                f"{payload.projectName} | {payload.exportedAt} | "
                f"{len(frame_specs)} frames @ {payload.frameDelayMs} ms"
            ).encode("utf-8"),
        )
    except GifExportError:
        import shutil

        shutil.rmtree(work_dir, ignore_errors=True)
        raise
    except Exception as exc:
        import shutil

        shutil.rmtree(work_dir, ignore_errors=True)
        raise GifExportError(f"GIF 编码失败：{exc}") from exc
    return output_path, work_dir
