"""Build clean per-character HoloPet UI themes from the neutral theme/00000 template."""
from __future__ import annotations

import json
import math
from pathlib import Path
import shutil
from typing import Callable, Dict, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageChops, ImageColor, ImageDraw

from .downloader import AssetDownloader
from .live2d_extractor import extract_single_texture
from .octo import OctoDatabase

CHARM_STEMS = {
    "img_chr_key_band_",
    "img_chr_key_chain_",
    "img_chr_key_ring_",
    "img_chr_key_wiring_",
    "img_chr_motif_main_",
    "img_chr_motif_sub_",
}
TRANSPARENT_STEMS = CHARM_STEMS | {
    "img_chr_motif_bg_",
    "img_chr_motif_icon_light_main_",
    "img_chr_motif_icon_default_main_",
}
IMAGE_PREFIXES = (
    "img_chr_icon_normal_",
    "img_chr_key_band_",
    "img_chr_key_chain_",
    "img_chr_key_ring_",
    "img_chr_key_wiring_",
    "img_chr_motif_bg_",
    "img_chr_motif_icon_default_main_",
    "img_chr_motif_icon_light_main_",
    "img_chr_motif_main_",
    "img_chr_motif_sub_",
)


def _replace_identity(value, cid: str):
    if isinstance(value, str):
        return value.replace("00000", cid)
    if isinstance(value, dict):
        return {k: _replace_identity(v, cid) for k, v in value.items()}
    if isinstance(value, list):
        return [_replace_identity(v, cid) for v in value]
    return value


def _placeholder_image(asset_name: str, cid: str, character: dict, dest: Path) -> Tuple[int, int]:
    stem = asset_name[:-len(cid)] if cid and asset_name.endswith(cid) else asset_name
    size = (512, 512) if stem != "img_chr_motif_bg_" else (256, 256)
    width, height = size
    image = Image.new("RGBA", size, (0, 0, 0, 0))
    if stem in TRANSPARENT_STEMS:
        image.save(dest)
        return size
    draw = ImageDraw.Draw(image)
    stroke = max(3, round(min(size) * 0.035))

    def color(key: str, alpha: int = 255):
        val = (character.get(key) or "28C3FF").lstrip("#")
        return (int(val[0:2], 16), int(val[2:4], 16), int(val[4:6], 16), alpha)

    main = color("color4")
    pad = stroke
    draw.ellipse((pad, pad, width - pad, height - pad), fill=main)
    draw.ellipse((pad, pad, width - pad, height - pad), outline=main, width=stroke)
    image.save(dest)
    return size


def _compile_binder(theme_dir: Path, source_dir: Path, config: dict) -> None:
    layout = config.get("binder")
    if not layout:
        return
    rows = json.loads((source_dir / "binder-prefab.json").read_text("utf-8"))
    by = {r["id"]: r for r in rows}
    by_go: Dict[int, List[dict]] = {}
    for row in rows:
        go = row["data"].get("m_GameObject", {}).get("m_PathID")
        if go:
            by_go.setdefault(go, []).append(row)
    sprites = json.loads((source_dir / "binder-sprites.json").read_text("utf-8"))
    root = next(r for r in rows if r["type"] == "RectTransform" and r["path"].endswith("/ScaleRoot"))
    ratio = 2
    scale = layout["scale"]
    size = (round(layout["width"] * ratio), round(layout["height"] * ratio))
    frame = Image.new("RGBA", size)
    inner_frame = Image.new("RGBA", size)
    spring = Image.new("RGBA", size)
    background_tile = None
    foreground = Image.new("RGBA", size)
    charms = {name: Image.new("RGBA", size) for name in ("band", "chain", "motif")}
    pivots: Dict[str, List[float]] = {}
    cache: Dict[str, Image.Image] = {}

    def image(name: str) -> Image.Image:
        if name not in cache:
            cache[name] = Image.open(theme_dir / "assets" / f"{name}.png").convert("RGBA")
        return cache[name].copy()

    def sliced(im: Image.Image, name: str, width: int, height: int) -> Image.Image:
        result = Image.new("RGBA", (width, height))
        meta = sprites[name]
        b = meta["border"]
        ppu = meta["pixels_per_unit"]
        sw, sh = im.size
        left, right, top, bottom = [int(b[k]) for k in ("x", "z", "w", "y")]
        factor = scale * ratio * 100 / ppu
        sx = [0, left, sw - right, sw]
        sy = [0, top, sh - bottom, sh]
        dx = [0, round(left * factor), width - round(right * factor), width]
        dy = [0, round(top * factor), height - round(bottom * factor), height]
        for dest_arr, total in ((dx, width), (dy, height)):
            caps = dest_arr[1] + total - dest_arr[2]
            if caps > total:
                dest_arr[1] = round(dest_arr[1] * total / caps)
                dest_arr[2] = dest_arr[1]
        for y in range(3):
            for x in range(3):
                w, h = dx[x + 1] - dx[x], dy[y + 1] - dy[y]
                if w <= 0 or h <= 0:
                    continue
                x0, y0 = sx[x], sy[y]
                x1, y1 = sx[x + 1], sy[y + 1]
                if x1 == x0:
                    x0 = max(0, x0 - 1)
                    x1 = x0 + 1
                if y1 == y0:
                    y0 = max(0, y0 - 1)
                    y1 = y0 + 1
                result.paste(im.crop((x0, y0, x1, y1)).resize((w, h), Image.Resampling.LANCZOS), (dx[x], dy[y]))
        return result

    def trans(x: float, y: float):
        return np.array([[1.0, 0.0, x], [0.0, 1.0, y], [0.0, 0.0, 1.0]])

    def raster(im: Image.Image, matrix, is_foreground: bool = False, charm: Optional[str] = None, canvas=None):
        pts = matrix @ np.array([[0, im.width, 0, im.width], [0, 0, im.height, im.height], [1, 1, 1, 1]])
        x0, y0 = np.floor(pts[:2].min(axis=1)).astype(int)
        x1, y1 = np.ceil(pts[:2].max(axis=1)).astype(int)
        inv = np.linalg.inv(matrix) @ trans(x0, y0)
        out = im.transform(
            (int(x1 - x0), int(y1 - y0)),
            Image.Transform.AFFINE,
            tuple(inv[:2].flatten()),
            Image.Resampling.BICUBIC,
        )
        target = charms[charm] if charm else foreground if is_foreground else canvas if canvas is not None else frame
        target.alpha_composite(out, (int(x0), int(y0)))

    raw_names = layout["textures"]
    inner_base = layout["innerPanel"]["baseSprite"]
    inner_outline = layout["innerPanel"]["outlineSprite"]
    color_targets = set()
    for row in rows:
        if row["component"] == "CharacterColorSetter" and row["path"] == "":
            color_targets.update(p["m_PathID"] for p in row["data"]["_targetGraphics"])

    inner_layers = []

    def walk(row, pw, ph, parent, root_node=False):
        nonlocal background_tile
        d = row["data"]
        go = d["m_GameObject"]["m_PathID"]
        parts = by_go.get(go, [])
        obj = by.get(go, {}).get("data", {})
        if not obj.get("m_IsActive", True):
            return
        path = row["path"]
        name = path.rsplit("/", 1)[-1]
        if name in ("ContentRoot", "BinderCommonOpenAnimation", "BinderCommonCloseAnimation", "BinderCommonSwitchAnimation"):
            return
        if root_node:
            w, h = pw, ph
            matrix = parent
        else:
            a, z = d["m_AnchorMin"], d["m_AnchorMax"]
            p = d["m_Pivot"]
            delta = d["m_SizeDelta"]
            pos = d["m_AnchoredPosition"]
            w = pw * (z["x"] - a["x"]) + delta["x"]
            h = ph * (z["y"] - a["y"]) + delta["y"]
            if name == "BinderSpring":
                h = layout["page"]["height"] / scale - 28
            x = pw * (a["x"] + (z["x"] - a["x"]) * p["x"]) + pos["x"] - w * p["x"]
            y = ph - (ph * (a["y"] + (z["y"] - a["y"]) * p["y"]) + pos["y"] - h * p["y"]) - h
            if "/ContentBackground/" in path and name == "CharacterBackImage":
                inset = layout["innerPanel"]["inset"] / scale
                x = inset
                y = layout["innerPanel"]["insetY"] / scale
                w = pw - 2 * x
                h = ph - 2 * y
            q = d["m_LocalRotation"]
            angle = -2 * math.atan2(q["z"], q["w"])
            s = d["m_LocalScale"]
            rotation = np.array([
                [math.cos(angle) * s["x"], -math.sin(angle) * s["y"], 0],
                [math.sin(angle) * s["x"], math.cos(angle) * s["y"], 0],
                [0, 0, 1.0],
            ])
            pivot = (w * p["x"], h * (1 - p["y"]))
            matrix = parent @ trans(x, y) @ trans(*pivot) @ rotation @ trans(-pivot[0], -pivot[1])
            if name in ("BandTouchAnimationRoot", "ChainTouchAnimationRoot", "MotifTouchAnimationRoot"):
                point = matrix @ np.array([*pivot, 1])
                pivots[name.replace("TouchAnimationRoot", "").lower()] = [
                    float(point[0] / ratio),
                    float(point[1] / ratio),
                ]
        graphic = next((pt for pt in parts if pt["component"] in ("VisionImage", "VisionRawImage")), None)
        if graphic and w > 0 and h > 0:
            gd = graphic["data"]
            color = dict(gd["m_Color"])
            sp = graphic.get("sprite")
            asset = sp["name"] if sp else raw_names.get(name)
            if asset and color["a"] > 0:
                im = image(asset)
                if graphic["id"] in color_targets:
                    rgb = bytes.fromhex(config["palette"]["color1"].lstrip("#"))
                    color.update(zip(("r", "g", "b"), [c / 255 for c in rgb]))
                multipliers = [color[k] for k in ("r", "g", "b", "a")]
                im = Image.merge(
                    "RGBA",
                    tuple(ch.point(lambda v, m=m: round(v * m)) for ch, m in zip(im.split(), multipliers)),
                )
                ww, hh = max(1, round(w * scale * ratio)), max(1, round(h * scale * ratio))
                if name == "CharacterBackImage":
                    sheet = sliced(image(inner_base), inner_base, ww, hh)
                    sheet.putalpha(sheet.getchannel("A").point(lambda a: round(a * layout["innerPanel"]["opacity"])))
                    inner_layers.append((sheet, matrix @ np.diag([w / ww, h / hh, 1])))
                if name in ("CharacterBackImage", "ui_999_pattern_glitter"):
                    tile_size = round((256 if name == "CharacterBackImage" else im.width / 2) * scale * ratio)
                    tile = im.resize((tile_size, tile_size), Image.Resampling.LANCZOS)
                    if name == "CharacterBackImage":
                        background_tile = tile.copy()
                    im = Image.new("RGBA", (ww, hh))
                    for yy in range(0, hh, tile_size):
                        for xx in range(0, ww, tile_size):
                            im.alpha_composite(tile, (xx, yy))
                    mask_name = layout["middlePanel"]["baseSprite"] if name == "ui_999_pattern_glitter" else inner_base
                    mask = sliced(image(mask_name), mask_name, ww, hh).getchannel("A")
                    im.putalpha(ImageChops.multiply(im.getchannel("A"), mask))
                elif sp and gd.get("m_Type") == 1:
                    im = sliced(im, asset, ww, hh)
                else:
                    im = im.resize((ww, hh), Image.Resampling.LANCZOS)
                gradient = next((pt for pt in parts if pt["component"] == "LinearGradient"), None)
                if gradient:
                    stops = sorted(((1 - v["position"]["y"]) / 2, v["color"]["a"]) for v in gradient["data"]["_colorSteps"])
                    alpha = np.interp(np.linspace(0, 1, hh), [pt[0] for pt in stops], [pt[1] for pt in stops])
                    mask = Image.fromarray(np.tile(np.round(alpha * 255).astype("uint8")[:, None], (1, ww)))
                    im.putalpha(ImageChops.multiply(im.getchannel("A"), mask))
                on_top = "/BinderRingAnchorRoot/" in path
                charm = name.lower() if "/CharacterKey/" in path and name in ("Band", "Chain", "Motif") else None
                if name != "CharacterBackImage":
                    spring_layer = "/BinderSpringAnchorRoot/BinderSpring/" in path
                    raster(im, matrix @ np.diag([w / ww, h / hh, 1]), on_top, charm, spring if spring_layer else None)
        for child in d["m_Children"]:
            if child["m_PathID"] in by:
                walk(by[child["m_PathID"]], w, h, matrix)

    page = layout["page"]
    matrix = trans(page["x"] * ratio, page["y"] * ratio) @ np.diag([scale * ratio, scale * ratio, 1])
    walk(root, page["width"] / scale, page["height"] / scale, matrix, True)

    for sheet, sheet_matrix in inner_layers:
        raster(sheet, sheet_matrix, canvas=inner_frame)
        outline = sliced(image(inner_outline), inner_outline, sheet.width, sheet.height)
        outline.putalpha(outline.getchannel("A").point(lambda a: round(a * layout["innerPanel"]["outlineOpacity"])))
        raster(outline, sheet_matrix, canvas=inner_frame)

    spring_box = spring.getchannel("A").getbbox()
    if not spring_box:
        raise RuntimeError("Binder spring artwork is empty")
    spring_crop = spring.crop(spring_box)
    target_top = round(layout["page"]["y"] * ratio)
    target_bottom = round((layout["page"]["y"] + layout["page"]["height"] - layout["innerPanel"]["insetY"]) * ratio)
    spring_crop = spring_crop.resize((spring_crop.width, target_bottom - target_top), Image.Resampling.LANCZOS)
    aligned = Image.new("RGBA", size)
    aligned.alpha_composite(spring_crop, (spring_box[0], target_top))

    out = theme_dir / "derived"
    aligned.save(out / "binder-spine.png")
    frame.save(out / "binder-frame.png")
    inner_frame.save(out / "binder-inner.png")
    if background_tile is None:
        raise RuntimeError("CharacterBackImage tile was not extracted")
    background_tile.save(out / "binder-background-tile.png")
    foreground.save(out / "binder-foreground.png")

    charm_layout = {}
    for name, im in charms.items():
        box = im.getchannel("A").getbbox()
        if not box:
            continue
        im.crop(box).save(out / f"binder-{name}.png")
        charm_layout[name] = {
            "x": box[0] / ratio,
            "y": box[1] / ratio,
            "width": (box[2] - box[0]) / ratio,
            "height": (box[3] - box[1]) / ratio,
            "pivot": pivots[name],
        }
    (out / "binder-charms.json").write_text(json.dumps(charm_layout, indent=2) + "\n", encoding="utf-8")
    for name in ("band", "chain", "motif"):
        if name not in charm_layout:
            (out / f"binder-{name}.png").unlink(missing_ok=True)


def _compile_navigation(theme_dir: Path, source_dir: Path, config: dict) -> None:
    nav = config.get("navigation")
    if not nav:
        return
    evidence = json.loads((source_dir / "navigation-footer.json").read_text("utf-8"))
    sprites = evidence["sprites"]
    ratio = 2
    result = Image.new("RGBA", ((632 + 16) * ratio, (144 + 16) * ratio))

    def image(name: str, color=None, alpha: float = 1.0) -> Image.Image:
        im = Image.open(theme_dir / "assets" / f"{name}.png").convert("RGBA")
        if color:
            mask = im.getchannel("A")
            im = Image.new("RGBA", im.size, color)
            im.putalpha(mask)
        if alpha != 1.0:
            im.putalpha(im.getchannel("A").point(lambda a: round(a * alpha)))
        return im

    def sliced(name: str, width: float, height: float, color=None, alpha: float = 1.0) -> Image.Image:
        im = image(name, color, alpha)
        meta = sprites[name]
        b = meta["border"]
        sw, sh = im.size
        w, h = round(width * ratio), round(height * ratio)
        cap = 100 / meta["pixels_per_unit"] * ratio
        sx = [0, b["x"], sw - b["z"], sw]
        sy = [0, b["w"], sh - b["y"], sh]
        dx = [0, round(b["x"] * cap), w - round(b["z"] * cap), w]
        dy = [0, round(b["w"] * cap), h - round(b["y"] * cap), h]
        out = Image.new("RGBA", (w, h))
        for y in range(3):
            for x in range(3):
                tw, th = dx[x + 1] - dx[x], dy[y + 1] - dy[y]
                if tw <= 0 or th <= 0:
                    continue
                x0, y0 = sx[x], sy[y]
                x1, y1 = sx[x + 1], sy[y + 1]
                if x1 <= x0:
                    x0 = max(0, x0 - 0.5)
                    x1 = x0 + 1
                if y1 <= y0:
                    y0 = max(0, y0 - 0.5)
                    y1 = y0 + 1
                out.paste(im.crop((x0, y0, x1, y1)).resize((tw, th), Image.Resampling.LANCZOS), (dx[x], dy[y]))
        return out

    result.alpha_composite(sliced("ui_999_shadow_b8_a35_r72_9s", 648, 160))
    result.alpha_composite(
        sliced("ui_999_base_r72_9s", 632, 144, config["palette"][nav["colorSlot"]], nav["backgroundOpacity"]),
        (16, 16),
    )
    result.alpha_composite(
        sliced("ui_999_outline_w6_r72_9s", 632, 144, nav["outlineColor"], nav["outlineOpacity"]),
        (16, 16),
    )
    for center in (216, 416):
        separator = Image.new("RGBA", (96 * ratio, 16 * ratio))
        for x, width, height, name in (
            (-39, 18, 3, "ui_999_base_r1_9s"),
            (-19, 6, 6, "ui_999_base_r3_9s"),
            (19, 6, 6, "ui_999_base_r3_9s"),
            (39, 18, 3, "ui_999_base_r1_9s"),
        ):
            im = sliced(name, width, height, "#FFFFFF", 0.15)
            separator.alpha_composite(im, (round((48 + x - width / 2) * ratio), round((8 - height / 2) * ratio)))
        separator.alpha_composite(
            image("ui_999_img_kira_02_wh", "#FFFFFF", 0.15).resize((32, 32), Image.Resampling.LANCZOS),
            (80, 0),
        )
        separator = separator.transpose(Image.Transpose.ROTATE_270)
        result.alpha_composite(separator, (round((8 + center - 8) * ratio), round((8 + 72 - 48) * ratio)))
    result.save(theme_dir / "derived" / nav["background"])


def _compile_costumes(theme_dir: Path, config: dict) -> None:
    page = config.get("costumePage")
    if not page:
        return
    for key, color in (("count", page["countColor"]), ("wearing", page["wearingColor"])):
        source = Image.open(theme_dir / "assets" / page["assets"][key]).convert("RGBA")
        rgba = ImageColor.getcolor(color, "RGBA")
        target = Image.new("RGBA", source.size, rgba)
        target.putalpha(source.getchannel("A").point(lambda a: round(a * rgba[3] / 255)))
        target.save(theme_dir / "derived" / f"costume-{key}.png")

    source = Image.open(theme_dir / "assets" / page["assets"]["base"]).convert("RGBA")
    top, right, bottom, left = page["slices"]["base"]["slice"]
    factor = 2 / page["scale"]
    width, height = round(page["cellWidth"] * factor), round(page["cellHeight"] * factor)
    widths = page["slices"]["base"]["width"]
    dt, dr, db, dl = [round(v * factor) for v in widths]
    sx = [0, left, source.width - right, source.width]
    sy = [0, top, source.height - bottom, source.height]
    dx = [0, dl, width - dr, width]
    dy = [0, dt, height - db, height]
    mask = Image.new("RGBA", (width, height))
    for y in range(3):
        for x in range(3):
            sz = (dx[x + 1] - dx[x], dy[y + 1] - dy[y])
            if min(sz) <= 0:
                continue
            mask.paste(
                source.crop((round(sx[x]), round(sy[y]), round(sx[x + 1]), round(sy[y + 1]))).resize(
                    sz, Image.Resampling.LANCZOS
                ),
                (dx[x], dy[y]),
            )
    mask.save(theme_dir / "derived" / "costume-thumbnail-mask.png")


def compile_theme_derived(theme_dir: Path, shared_source_dir: Path) -> None:
    """Compile all derived PNGs and binder-charms.json for a theme folder."""
    config = json.loads((theme_dir / "theme.json").read_text("utf-8"))
    assets = theme_dir / "assets"
    out = theme_dir / "derived"
    out.mkdir(parents=True, exist_ok=True)
    colors = {role: config["palette"][slot] for role, slot in config["colorSlots"].items()}

    def sprite(name: str, color=None, alpha: float = 1.0) -> Image.Image:
        im = Image.open(assets / f"{name}.png").convert("RGBA")
        if color:
            mask = im.getchannel("A")
            im = Image.new("RGBA", im.size, color)
            im.putalpha(mask)
        if alpha != 1.0:
            im.putalpha(im.getchannel("A").point(lambda a: round(a * alpha)))
        return im

    def layer(base: str, outline: Optional[str], color, border, alpha: float = 1.0, border_alpha: float = 1.0):
        im = sprite(base, color, alpha)
        if outline:
            im.alpha_composite(sprite(outline, border, border_alpha))
        return im

    def patch(im: Image.Image) -> Image.Image:
        w, h = im.size
        result = Image.new("RGBA", (w + 2, h + 2))
        sx = [0, w // 2, w // 2, w]
        sy = [0, h // 2, h // 2, h]
        dx = [0, w // 2, w // 2 + 2, w + 2]
        dy = [0, h // 2, h // 2 + 2, h + 2]
        for y in range(3):
            for x in range(3):
                box = (sx[x], sy[y], sx[x + 1] if x != 1 else sx[x] + 1, sy[y + 1] if y != 1 else sy[y] + 1)
                result.paste(im.crop(box).resize((dx[x + 1] - dx[x], dy[y + 1] - dy[y])), (dx[x], dy[y]))
        return result

    skins = {
        "button-white": layer("ui_999_base_r44_9s", "ui_999_outline_w6_r44_9s", "#fff", colors["accent"]),
        "button-filled": layer("ui_999_base_r44_9s", "ui_999_outline_w6_r44_9s", colors["accent"], "#fff"),
        "select-outer": layer("ui_999_base_r48_9s", "ui_999_outline_w4_r48_9s", "#fff", "#fff", 0.85, 0.85),
        "select-inner": sprite("ui_999_base_r36_9s", colors["selector"]),
        "circle-white": layer("ui_999_base_r44_9s", "ui_999_outline_w6_r44_9s", "#fff", colors["circle"]),
        "circle-filled": layer("ui_999_base_r44_9s", "ui_999_outline_w6_r44_9s", colors["circle"], "#fff"),
        "slider-live": layer("ui_999_base_r28_9s", "ui_999_outline_w5_r28_9s", "#fff", colors["accent"], 1, 0.55),
        "slider-title": layer("ui_999_base_r24_9s", "ui_999_outline_w3_r24_9s", "#fff", colors["accent"]),
    }
    for name, im in skins.items():
        patch(im).save(out / f"{name}.png")

    wave = Image.open(assets / "ui_999_pattern_wave_1_wh.png").convert("RGBA")
    wave_alpha = wave.getchannel("A").transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    wave_w, wave_h = wave.size
    fill_alpha = Image.new("L", (wave_w, wave_h), 255)
    contour_h = round(wave_h * 18 / 31.2)
    contour = wave_alpha.resize((wave_w, contour_h), Image.Resampling.LANCZOS)
    fill_alpha.paste(contour, (0, 0))
    wave_fill = Image.new("RGBA", (wave_w, wave_h), "white")
    wave_fill.putalpha(fill_alpha)
    wave_fill.save(out / "voice-wave-fill-mask.png")

    accent = tuple(bytes.fromhex(colors["accent"].lstrip("#")))
    for source_name, dest_name in (("ui_999_radio_check_on", "radio-on"), ("ui_999_radio_btn_on_frame", "radio-on-frame")):
        im = sprite(source_name)
        pixels = []
        for r, g, b, a in im.getdata():
            if b - r > 8 and g - r > 8:
                white = max(0.0, min(1.0, (r - 40) / 215.0))
                pixels.append(tuple(round(c + (255 - c) * white) for c in accent) + (a,))
            else:
                pixels.append((r, g, b, a))
        im.putdata(pixels)
        (patch(im) if dest_name.endswith("frame") else im).save(out / f"{dest_name}.png")

    circle = skins[config["selection"]["circle"]].resize((528, 528), Image.Resampling.LANCZOS)
    for role, size_key in (("menu", "menuIconSize"), ("close", "closeIconSize"), ("move", "moveIconSize")):
        icon_color = colors["circle"] if config["selection"]["circle"] == "circle-white" else "#fff"
        icon = sprite(config["icons"][role], icon_color)
        bbox = icon.getchannel("A").getbbox()
        if bbox:
            icon = icon.crop(bbox)
        target_sz = round(config[size_key] / config["circleSize"] * 528)
        icon.thumbnail((target_sz, target_sz), Image.Resampling.LANCZOS)
        ratio = target_sz / max(icon.size)
        icon = icon.resize(
            (max(2, round(icon.width * ratio / 2) * 2), max(2, round(icon.height * ratio / 2) * 2)),
            Image.Resampling.LANCZOS,
        )
        result = circle.copy()
        result.alpha_composite(icon, ((528 - icon.width) // 2, (528 - icon.height) // 2))
        result.save(out / f"circle-{role}.png")

    _compile_binder(theme_dir, shared_source_dir, config)
    _compile_navigation(theme_dir, shared_source_dir, config)
    _compile_costumes(theme_dir, config)


def build_character_theme(
    holopet_root: Path,
    stage_theme_dir: Path,
    cid: str,
    character: dict,
    name: str,
    short_name: str,
    grouping: str,
    costume_names: Dict[str, str],
    octo_db: OctoDatabase,
    downloader: AssetDownloader,
    log: Optional[Callable[[str], None]] = None,
    on_sub_progress: Optional[Callable[[int, int, str], None]] = None,
) -> List[str]:
    """Assemble and compile a clean runtime theme/<cid> directory (no raw bundle bloat)."""
    base_theme_dir = holopet_root / "theme" / "00000"
    if not (base_theme_dir / "theme.json").is_file():
        raise FileNotFoundError(f"缺少中性基础主题模板：{base_theme_dir}")

    assets_dir = stage_theme_dir / "assets"
    derived_dir = stage_theme_dir / "derived"
    assets_dir.mkdir(parents=True, exist_ok=True)
    derived_dir.mkdir(parents=True, exist_ok=True)

    # Copy shared UI sprites & fonts from neutral template theme/00000
    for file in (base_theme_dir / "assets").iterdir():
        if file.is_file() and (file.name.startswith("ui_") or file.suffix.lower() in (".ttf", ".otf")):
            shutil.copy2(file, assets_dir / file.name)

    warnings_list: List[str] = []
    placeholders: List[str] = []
    total_imgs = len(IMAGE_PREFIXES)
    for img_idx, prefix in enumerate(IMAGE_PREFIXES, start=1):
        asset_name = f"{prefix}{cid}"
        if on_sub_progress:
            on_sub_progress(img_idx - 1, total_imgs, f"[{cid}] 下载主题贴图 ({img_idx}/{total_imgs})：{asset_name}")
        dest = assets_dir / f"{asset_name}.png"
        entry = octo_db.asset_bundles.get(asset_name)
        if entry is None:
            _placeholder_image(asset_name, cid, character, dest)
            placeholders.append(asset_name)
            continue
        try:
            raw = downloader.read_bytes(entry, kind="asset")
            img, _, _ = extract_single_texture(raw, asset_name)
            img.save(dest)
        except Exception as exc:
            warnings_list.append(f"{asset_name}: 原图不可用（{exc}），使用占位图")
            _placeholder_image(asset_name, cid, character, dest)
            placeholders.append(asset_name)
    if on_sub_progress:
        on_sub_progress(total_imgs, total_imgs, f"[{cid}] 正在编译主题衍生资源...")

    shutil.copy2(assets_dir / f"img_chr_motif_icon_default_main_{cid}.png", assets_dir / "character-motif.png")

    base_cfg = json.loads((base_theme_dir / "theme.json").read_text("utf-8"))
    cfg = _replace_identity(base_cfg, cid)
    cfg["id"] = cid
    cfg["characterId"] = cid
    cfg["name"] = name
    cfg["dialogueName"] = short_name or name
    cfg["windowIcon"] = f"img_chr_icon_normal_{cid}.png"
    cfg["motif"] = "character-motif.png"
    cfg["buttonMotif"] = f"img_chr_motif_icon_light_main_{cid}.png"
    cfg["assetBase"] = f"/theme/{cid}/assets/"
    cfg["derivedBase"] = f"/theme/{cid}/derived/"

    palette = {f"color{i}": "#" + (character.get(f"color{i}") or "28C3FF").lstrip("#") for i in range(1, 6)}
    cfg["palette"] = palette
    cfg["colors"] = {
        "accent": palette["color4"],
        "selector": palette["color2"],
        "text": "#292727",
        "white": "#FFFFFF",
    }
    cfg["header"]["name"] = name
    cfg["header"]["grouping"] = grouping or "卒業生"
    cfg["header"]["color"] = palette["color4"]
    cfg["costumePage"]["costumeNames"] = costume_names
    cfg["notes"] = [
        "Character identity, five colors, motif, avatar and charms imported from hololive Dreams.",
        "Shared game UI prefab geometry, fonts and animation inherited from neutral template theme/00000.",
    ]
    cfg["confirmedChoices"] = {
        "circle": "C1 geometry; opaque white with character color4 outline and icons",
        "slider": "D1 geometry with character accent",
        "buttonMotif": f"Character light main motif: img_chr_motif_icon_light_main_{cid}.png",
    }

    if f"img_chr_motif_icon_default_main_{cid}" in placeholders:
        cfg["motif"] = "ui_999_ico_talent.png"
        shutil.copy2(assets_dir / "ui_999_ico_talent.png", assets_dir / "character-motif.png")
        cfg["confirmedChoices"]["motif"] = "Shared holomem icon (character has no logo artwork)"

    (stage_theme_dir / "theme.json").write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    if log:
        log(f"[{cid}] 正在编译活页夹与按钮主题资源...")
    compile_theme_derived(stage_theme_dir, base_theme_dir / "source")
    return warnings_list
