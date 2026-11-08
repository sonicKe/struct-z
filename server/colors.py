from __future__ import annotations

import re


COLOR_NAMES: dict[str, str] = {
    "black": "#000000",
    "white": "#FFFFFF",
    "silver": "#C0C0C0",
    "gray": "#808080",
    "lightgray": "#D3D3D3",
    "darkgray": "#A9A9A9",
    "red": "#FF0000",
    "darkred": "#8B0000",
    "coral": "#FF7F50",
    "salmon": "#FA8072",
    "tomato": "#FF6347",
    "orange": "#FFA500",
    "darkorange": "#FF8C00",
    "gold": "#FFD700",
    "yellow": "#FFFF00",
    "khaki": "#F0E68C",
    "olive": "#808000",
    "lime": "#00FF00",
    "lightgreen": "#90EE90",
    "green": "#008000",
    "darkgreen": "#006400",
    "forestgreen": "#228B22",
    "seagreen": "#2E8B57",
    "teal": "#008080",
    "turquoise": "#40E0D0",
    "cyan": "#00FFFF",
    "skyblue": "#87CEEB",
    "lightblue": "#ADD8E6",
    "steelblue": "#4682B4",
    "royalblue": "#4169E1",
    "blue": "#0000FF",
    "navy": "#000080",
    "midnightblue": "#191970",
    "indigo": "#4B0082",
    "purple": "#800080",
    "violet": "#EE82EE",
    "plum": "#DDA0DD",
    "magenta": "#FF00FF",
    "pink": "#FFC0CB",
    "hotpink": "#FF69B4",
    "deeppink": "#FF1493",
    "brown": "#A52A2A",
    "chocolate": "#D2691E",
    "tan": "#D2B48C",
    "beige": "#F5F5DC",
    "ivory": "#FFFFF0",
    "wheat": "#F5DEB3",
    "lavender": "#E6E6FA",
}

COLOR_ALIASES: dict[str, str] = {
    "aqua": "cyan",
    "fuchsia": "magenta",
    "grey": "gray",
    "lightgrey": "lightgray",
    "darkgrey": "darkgray",
}

SHORT_HEX = re.compile(r"^#[0-9a-fA-F]{3}$")
FULL_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
SEPARATORS = re.compile(r"[\s_-]+")


def normalize_color(value: str) -> str:
    raw = str(value or "").strip()
    if not raw:
        raise ValueError("color cannot be empty")
    if SHORT_HEX.match(raw):
        return f"#{raw[1] * 2}{raw[2] * 2}{raw[3] * 2}".upper()
    if FULL_HEX.match(raw):
        return raw.upper()

    key = SEPARATORS.sub("", raw.lower())
    canonical = COLOR_ALIASES.get(key, key)
    color = COLOR_NAMES.get(canonical)
    if color is None:
        raise ValueError("color must be an HTML color name or #RRGGBB")
    return color
