"""Ingest scraped Ready Profiles into ScarletPic's public/data/profiles.json and public/media/profiles/.

Optimizes media into compact WebP (and Discord-ready GIF for animated kits when within budget),
extracts harmonious Nitro gradient colors when absent from captions, classifies color buckets
and palettes using ScarletPic's exact color rules, and enforces a strict total media MB budget.
"""
from __future__ import annotations

import argparse
from collections import Counter
import colorsys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
from typing import Any

import numpy as np
from PIL import Image, ImageOps, ImageStat

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
DEFAULT_DUMP_ROOT = Path(r"d:\Downloads\Discord_Profiles_Dump")

SOURCES_META = {
    "yudzuruhub": {
        "label": "Yudzuru",
        "url": "https://t.me/yudzuruhub",
        "index_rel": "yudzuruhub/index.json",
    },
    "ketaksetamin": {
        "label": "God Profile",
        "url": "https://t.me/ketaksetamin",
        "index_rel": "ketaksetamin/index.json",
    },
    "dscrdprfl": {
        "label": "Discord Profile",
        "url": "https://t.me/dscrdprfl",
        "index_rel": "index.json",
    },
}

COLOR_BUCKETS = (
    "black", "blue", "brown", "cyan", "gray", "green",
    "orange", "pink", "purple", "red", "white", "yellow",
)

BANNED_SUBSTRINGS = ("tiktok", "imqualtz", "source-credit", "viewer-source")

TAG_TRANSLATIONS = {
    # Solo / matching
    "одиночный": "solo",
    "одиночная": "solo",
    "одиночные": "solo",
    "одиночка": "solo",
    "соло": "solo",
    "single": "solo",
    "lonely": "solo",
    "solo": "solo",
    "парный": "matching",
    "парная": "matching",
    "парные": "matching",
    "пара": "matching",
    "парные_авы": "matching",
    "парные_аватарки": "matching",
    "парный_профиль": "matching",
    "couple": "matching",
    "couples": "matching",
    "pair": "matching",
    "paired": "matching",
    "duo": "matching",
    "matching": "matching",
    "match": "matching",
    "double": "matching",
    # Animated / static
    "анимированный": "animated",
    "анимированная": "animated",
    "анимированные": "animated",
    "анимация": "animated",
    "аним": "animated",
    "гиф": "animated",
    "гифка": "animated",
    "gif": "animated",
    "video": "animated",
    "animated": "animated",
    "anim": "animated",
    "live": "animated",
    "статичный": "static",
    "статичная": "static",
    "статичные": "static",
    "статика": "static",
    "static": "static",
    "still": "static",
    # Themes & genres
    "аниме": "anime",
    "anime": "anime",
    "манга": "manga",
    "manga": "manga",
    "арт": "art",
    "art": "art",
    "эстетика": "aesthetic",
    "эстетичный": "aesthetic",
    "aesthetic": "aesthetic",
    "темный": "dark",
    "тёмный": "dark",
    "темная": "dark",
    "тёмная": "dark",
    "дарк": "dark",
    "мрачный": "dark",
    "dark": "dark",
    "светлый": "light",
    "светлая": "light",
    "light": "light",
    "чб": "monochrome",
    "чернобелый": "monochrome",
    "чёрнобелый": "monochrome",
    "монохром": "monochrome",
    "bw": "monochrome",
    "monochrome": "monochrome",
    "неон": "neon",
    "неоновый": "neon",
    "neon": "neon",
    "милый": "cute",
    "милая": "cute",
    "кавай": "cute",
    "cute": "cute",
    "kawaii": "cute",
    "девушка": "girl",
    "девочка": "girl",
    "girl": "girl",
    "парень": "boy",
    "мальчик": "boy",
    "boy": "boy",
    "игры": "gaming",
    "игра": "gaming",
    "гейминг": "gaming",
    "game": "gaming",
    "gaming": "gaming",
    "валорант": "valorant",
    "valorant": "valorant",
    "геншин": "genshin_impact",
    "genshin": "genshin_impact",
    "genshin_impact": "genshin_impact",
    "хонкай": "honkai",
    "honkai": "honkai",
    "киберпанк": "cyberpunk",
    "cyberpunk": "cyberpunk",
    "готика": "gothic",
    "готический": "gothic",
    "goth": "gothic",
    "gothic": "gothic",
    "гранж": "grunge",
    "grunge": "grunge",
    "минимализм": "minimal",
    "минималистичный": "minimal",
    "minimal": "minimal",
    "minimalism": "minimal",
    "коты": "cat",
    "кот": "cat",
    "кошка": "cat",
    "котик": "cat",
    "котики": "cat",
    "cat": "cat",
    "cats": "cat",
    "природа": "nature",
    "nature": "nature",
    "космос": "space",
    "space": "space",
    "город": "city",
    "city": "city",
    "ночь": "night",
    "ночной": "night",
    "night": "night",
    "зима": "winter",
    "winter": "winter",
    "весна": "spring",
    "spring": "spring",
    "лето": "summer",
    "summer": "summer",
    "осень": "autumn",
    "autumn": "autumn",
    "хэллоуин": "halloween",
    "halloween": "halloween",
    "новыйгод": "christmas",
    "новый_год": "christmas",
    "рождество": "christmas",
    "christmas": "christmas",
    "newyear": "christmas",
    "любовь": "love",
    "love": "love",
    "грустный": "sad",
    "грусть": "sad",
    "sad": "sad",
    "мемы": "meme",
    "мем": "meme",
    "meme": "meme",
    "реализм": "realistic",
    "реал": "realistic",
    "irl": "irl",
    "фильмы": "movies",
    "кино": "movies",
    "музыка": "music",
    "music": "music",
    "машины": "cars",
    "авто": "cars",
    "car": "cars",
    "cars": "cars",
    "цветы": "flowers",
    "flowers": "flowers",
    "сакура": "sakura",
    "sakura": "sakura",
    "огонь": "fire",
    "fire": "fire",
    "кровь": "blood",
    "blood": "blood",
    "ангел": "angel",
    "angel": "angel",
    "демон": "demon",
    "demon": "demon",
    "вампир": "vampire",
    "vampire": "vampire",
    "кибер": "cyber",
    "cyber": "cyber",
    "пиксель": "pixel_art",
    "pixel": "pixel_art",
    "pixel_art": "pixel_art",
    "3d": "3d",
    "2d": "2d",
    "y2k": "y2k",
    "ретро": "retro",
    "retro": "retro",
    "винтаж": "vintage",
    "vintage": "vintage",
    "пастель": "pastel",
    "pastel": "pastel",
    # Colors
    "красный": "red",
    "красная": "red",
    "синий": "blue",
    "синяя": "blue",
    "голубой": "cyan",
    "голубая": "cyan",
    "фиолетовый": "purple",
    "фиолетовая": "purple",
    "розовый": "pink",
    "розовая": "pink",
    "зеленый": "green",
    "зелёный": "green",
    "зеленая": "green",
    "зелёная": "green",
    "желтый": "yellow",
    "жёлтый": "yellow",
    "оранжевый": "orange",
    "белый": "white",
    "белая": "white",
    "черный": "black",
    "чёрный": "black",
    "черная": "black",
    "чёрная": "black",
    "серый": "gray",
    "серая": "gray",
    "коричневый": "brown",
    "золотой": "gold",
    "серебряный": "silver",
    "бежевый": "beige",
    "бордовый": "crimson",
    "бирюзовый": "teal",
}

SKIP_TAGS = {
    "discord", "discordprofile", "discord_profile", "profile", "profiles",
    "pfp", "banner", "avatar", "avatars", "nitro", "buy", "boost",
    "download", "full", "preview", "comment", "comments", "channel",
    "yudzuruhub", "ketaksetamin", "dscrdprfl", "sft", "fyp", "foryou",
    "foryoupage", "viral", "random", "recommendations", "рек", "реки",
    "профиль", "профили", "дискорд", "баннер", "аватар", "аватарка",
    "авы", "фулл", "превью", "нитро", "оформление", "тема", "темы",
}

VIDEO_EXTS = {".mp4", ".webm", ".mov", ".mkv", ".m4v"}
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tiff"}
HEX_RE = re.compile(r"^#?([0-9a-fA-F]{6})$")


def has_banned(text: str) -> bool:
    low = text.lower()
    return any(b in low for b in BANNED_SUBSTRINGS)


def color_name(rgb: tuple[float, float, float] | list[float]) -> str:
    """Exact ScarletPic color bucket classifier from work/import_new_photos.py."""
    r, g, b = (value / 255.0 for value in rgb)
    hue, saturation, value = colorsys.rgb_to_hsv(r, g, b)
    hue *= 360.0
    if value < 0.18:
        return "black"
    if saturation < 0.15:
        return "white" if min(r, g, b) > 0.85 else "gray"
    if 15 <= hue < 65 and value < 0.58 and saturation > 0.20:
        return "brown"
    if hue < 15 or hue >= 345:
        return "red"
    for boundary, name in [
        (45, "orange"),
        (70, "yellow"),
        (165, "green"),
        (200, "cyan"),
        (260, "blue"),
        (315, "purple"),
    ]:
        if hue < boundary:
            return name
    return "pink"


def palette_of(image: Image.Image) -> tuple[str, list[str]]:
    """Exact ScarletPic palette classifier from work/import_new_photos.py."""
    pixels = np.asarray(image.resize((96, 96), Image.Resampling.BOX), dtype=np.float32) / 255.0
    maximum, minimum = pixels.max(axis=2), pixels.min(axis=2)
    delta = maximum - minimum
    saturation = delta / np.maximum(maximum, 0.00001)
    valid = (saturation > 0.25) & (maximum > 0.16)
    hue = np.zeros(maximum.shape, dtype=np.float32)
    red = (pixels[:, :, 0] == maximum) & valid
    green = (pixels[:, :, 1] == maximum) & valid & ~red
    blue = valid & ~red & ~green
    safe = np.maximum(delta, 0.00001)
    hue[red] = ((pixels[:, :, 1] - pixels[:, :, 2]) / safe)[red] % 6
    hue[green] = ((pixels[:, :, 2] - pixels[:, :, 0]) / safe + 2)[green]
    hue[blue] = ((pixels[:, :, 0] - pixels[:, :, 1]) / safe + 4)[blue]
    hue *= 60.0
    buckets = [
        ((hue < 15) | (hue >= 345), "red"),
        ((hue >= 15) & (hue < 45), "orange"),
        ((hue >= 45) & (hue < 70), "yellow"),
        ((hue >= 70) & (hue < 165), "green"),
        ((hue >= 165) & (hue < 200), "cyan"),
        ((hue >= 200) & (hue < 260), "blue"),
        ((hue >= 260) & (hue < 315), "purple"),
        ((hue >= 315) & (hue < 345), "pink"),
    ]
    proportions = sorted(
        [(float(np.count_nonzero(mask & valid) / valid.size), name) for mask, name in buckets],
        reverse=True,
    )
    significant = [name for fraction, name in proportions if fraction >= 0.065]
    palette = (
        "monochrome"
        if float(valid.mean()) < 0.055
        else "multicolor"
        if len(significant) >= 3
        else "limited"
    )
    return palette, [name for fraction, name in proportions if fraction >= 0.025][:5]


def rgb_to_hex(rgb: tuple[float, float, float]) -> str:
    r = max(0, min(255, int(round(rgb[0]))))
    g = max(0, min(255, int(round(rgb[1]))))
    b = max(0, min(255, int(round(rgb[2]))))
    return f"#{r:02X}{g:02X}{b:02X}"


def normalize_hex(raw: Any) -> str | None:
    if not isinstance(raw, str):
        return None
    m = HEX_RE.match(raw.strip())
    if not m:
        return None
    return "#" + m.group(1).upper()


def extract_harmonious_colors(image: Image.Image) -> list[str]:
    """Extract 2 harmonious Discord Nitro theme colors (primary + accent) from artwork."""
    small = image.resize((96, 96), Image.Resampling.BOX).convert("RGB")
    quant = small.quantize(colors=10, method=Image.Quantize.MEDIANCUT)
    palette = quant.getpalette() or []
    counts = quant.getcolors() or []
    if not counts or len(palette) < 3:
        mean = ImageStat.Stat(small).mean[:3]
        c1 = rgb_to_hex(mean)
        c2 = rgb_to_hex((mean[0] * 0.65, mean[1] * 0.65, mean[2] * 0.65))
        return [c1, c2]

    total = sum(c for c, _ in counts) or 1
    clusters: list[tuple[float, tuple[int, int, int], float, float]] = []
    for count, idx in sorted(counts, reverse=True):
        base = idx * 3
        if base + 2 >= len(palette):
            continue
        rgb = (palette[base], palette[base + 1], palette[base + 2])
        h, s, v = colorsys.rgb_to_hsv(rgb[0] / 255.0, rgb[1] / 255.0, rgb[2] / 255.0)
        weight = count / total
        clusters.append((weight, rgb, s, v))

    if not clusters:
        return ["#18181C", "#3A3A44"]

    # Primary: dominant atmosphere color (slightly prefers deeper base tones if fairly prevalent)
    def primary_score(item: tuple[float, tuple[int, int, int], float, float]) -> float:
        weight, _, s, v = item
        return weight * (1.0 + 0.35 * s) * (1.15 if 0.08 <= v <= 0.72 else 0.9)

    primary = max(clusters, key=primary_score)[1]

    def dist(a: tuple[int, int, int], b: tuple[int, int, int]) -> float:
        return math.sqrt(
            2.0 * (a[0] - b[0]) ** 2 + 4.0 * (a[1] - b[1]) ** 2 + 3.0 * (a[2] - b[2]) ** 2
        )

    # Accent: distinct harmonious cluster with good contrast & color presence
    best_accent = None
    best_score = -1.0
    for weight, rgb, s, v in clusters:
        d = dist(primary, rgb)
        if d < 55.0:
            continue
        # Prefer visible contrast + saturation without tiny 1% noise specks
        if weight < 0.025:
            continue
        score = math.sqrt(weight) * (0.65 + 0.85 * s) * min(d / 180.0, 1.4)
        if score > best_score:
            best_score = score
            best_accent = rgb

    if best_accent is None:
        # Derive a harmonious lighter/darker partner tone from primary
        ph, ps, pv = colorsys.rgb_to_hsv(primary[0] / 255.0, primary[1] / 255.0, primary[2] / 255.0)
        if pv < 0.45:
            nv = min(0.88, pv + 0.32)
            ns = max(0.0, ps * 0.85)
        else:
            nv = max(0.10, pv - 0.34)
            ns = min(1.0, ps * 1.1)
        ar, ag, ab = colorsys.hsv_to_rgb(ph, ns, nv)
        best_accent = (int(round(ar * 255)), int(round(ag * 255)), int(round(ab * 255)))

    return [rgb_to_hex(primary), rgb_to_hex(best_accent)]


def extract_video_frame(video_path: Path) -> Image.Image | None:
    """Extract a crisp RGB frame from a video file using ffmpeg."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return None
    cmd = [
        ffmpeg, "-v", "error", "-y",
        "-i", str(video_path),
        "-frames:v", "1",
        "-f", "image2pipe",
        "-vcodec", "png",
        "-",
    ]
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=20)
    if proc.returncode != 0 or not proc.stdout:
        return None
    from io import BytesIO
    with Image.open(BytesIO(proc.stdout)) as im:
        return im.convert("RGB")


def is_animated_file(path: Path) -> bool:
    ext = path.suffix.lower()
    if ext in VIDEO_EXTS:
        return True
    if ext in {".gif", ".webp"}:
        try:
            with Image.open(path) as im:
                return getattr(im, "n_frames", 1) > 1
        except Exception:
            return False
    return False


def open_first_rgb(path: Path) -> Image.Image | None:
    if not path or not path.is_file():
        return None
    if path.suffix.lower() in VIDEO_EXTS:
        return extract_video_frame(path)
    try:
        with Image.open(path) as im:
            try:
                im.seek(0)
            except Exception:
                pass
            return ImageOps.exif_transpose(im).convert("RGB")
    except Exception:
        return None


def make_compact_gif(src: Path, dst: Path, max_dim: int, max_bytes: int = 380_000) -> tuple[bool, int, int]:
    """Copy or re-encode an animated GIF/video to a compact Discord-ready GIF."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    src_is_gif = src.suffix.lower() == ".gif"
    src_size = src.stat().st_size if src.is_file() else 0
    if src_is_gif and 0 < src_size <= max_bytes:
        try:
            with Image.open(src) as im:
                w, h = im.size
            if max(w, h) <= max_dim + 120:
                shutil.copyfile(src, dst)
                return True, w, h
        except Exception:
            pass

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return False, 0, 0

    for scale_dim, fps, colors, dur in (
        (max_dim, 12, 96, 4.0),
        (int(max_dim * 0.85), 10, 80, 3.5),
        (int(max_dim * 0.72), 9, 64, 3.0),
    ):
        vf = (
            f"fps={fps},scale='min({scale_dim},iw)':'min({scale_dim},ih)':force_original_aspect_ratio=decrease:flags=lanczos,"
            f"split[s0][s1];[s0]palettegen=max_colors={colors}:stats_mode=diff[p];"
            f"[s1][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle"
        )
        cmd = [
            ffmpeg, "-v", "error", "-y",
            "-t", str(dur),
            "-i", str(src),
            "-vf", vf,
            "-gifflags", "+transdiff",
            "-loop", "0",
            str(dst),
        ]
        proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=45)
        if proc.returncode == 0 and dst.is_file() and dst.stat().st_size > 100:
            if dst.stat().st_size <= max_bytes or colors == 64:
                # Never inflate a source GIF beyond its original file size.
                if src_is_gif and 0 < src_size < dst.stat().st_size and src_size <= max_bytes * 2:
                    shutil.copyfile(src, dst)
                with Image.open(dst) as im:
                    return True, im.width, im.height
    if dst.exists():
        dst.unlink(missing_ok=True)
    return False, 0, 0


def save_webp(img: Image.Image, dst: Path, max_size: tuple[int, int], quality: int, crop_square: bool = False) -> tuple[int, int]:
    dst.parent.mkdir(parents=True, exist_ok=True)
    if crop_square:
        out = ImageOps.fit(img, max_size, Image.Resampling.LANCZOS)
    else:
        out = img.copy()
        out.thumbnail(max_size, Image.Resampling.LANCZOS)
    out.save(dst, "WEBP", quality=quality, method=4)
    return out.size


def resolve_path(base_dir: Path, val: Any) -> Path | None:
    if not val:
        return None
    if isinstance(val, dict):
        val = val.get("rel_path") or val.get("rel") or val.get("path") or val.get("file") or val.get("local_path")
    if not isinstance(val, str) or not val.strip():
        return None
    p = Path(val)
    if p.is_absolute():
        return p if p.is_file() else None
    cand = base_dir / val
    if cand.is_file():
        return cand
    # Sometimes relative to dump root parent
    cand2 = base_dir.parent / val
    if cand2.is_file():
        return cand2
    return None


def extract_asset_paths(item: dict[str, Any], base_dir: Path) -> dict[str, Path | None]:
    """Flexibly locate preview, pfp, banner, pfp2, banner2 across scraper schemas."""
    out: dict[str, Path | None] = {
        "preview": None,
        "pfp": None,
        "banner": None,
        "pfp2": None,
        "banner2": None,
    }

    # Preview (prefer static preview_thumb_rel if preview_rel is a video file)
    for key in ("preview_rel", "preview", "preview_path"):
        p = resolve_path(base_dir, item.get(key))
        if p:
            out["preview"] = p
            break
    if out["preview"] and out["preview"].suffix.lower() in VIDEO_EXTS:
        thumb_p = resolve_path(base_dir, item.get("preview_thumb_rel"))
        if thumb_p:
            out["preview"] = thumb_p
    if not out["preview"]:
        out["preview"] = resolve_path(base_dir, item.get("preview_thumb_rel"))
    if not out["preview"] and isinstance(item.get("previews"), list) and item["previews"]:
        out["preview"] = resolve_path(base_dir, item["previews"][0])

    # Top-level direct fields
    for slot, keys in (
        ("pfp", ("pfp_rel", "pfp", "pfp1_rel", "pfp1", "avatar_rel", "avatar")),
        ("banner", ("banner_rel", "banner", "banner1_rel", "banner1")),
        ("pfp2", ("pfp2_rel", "pfp2", "pfp_2_rel", "pfp_2", "avatar2_rel", "avatar2")),
        ("banner2", ("banner2_rel", "banner2", "banner_2_rel", "banner_2")),
    ):
        for k in keys:
            p = resolve_path(base_dir, item.get(k))
            if p:
                out[slot] = p
                break

    # asset_paths dict (e.g. yudzuruhub: {"pfp": ..., "pfp_2": ..., "banner": ...})
    asset_paths = item.get("asset_paths")
    if isinstance(asset_paths, dict):
        for slot, keys in (
            ("preview", ("preview",)),
            ("pfp", ("pfp", "pfp1", "pfp_1", "avatar", "avatar1")),
            ("banner", ("banner", "banner1", "banner_1")),
            ("pfp2", ("pfp2", "pfp_2", "avatar2", "avatar_2")),
            ("banner2", ("banner2", "banner_2")),
        ):
            if out[slot]:
                continue
            for k in keys:
                p = resolve_path(base_dir, asset_paths.get(k))
                if p:
                    out[slot] = p
                    break

    # Nested assets dict or list
    assets = item.get("assets")
    if isinstance(assets, dict):
        if not out["preview"]:
            out["preview"] = resolve_path(base_dir, assets.get("preview"))
        for slot, keys in (
            ("pfp", ("pfp", "pfp1", "pfp_1", "avatar", "avatar1")),
            ("banner", ("banner", "banner1", "banner_1")),
            ("pfp2", ("pfp2", "pfp_2", "avatar2", "avatar_2")),
            ("banner2", ("banner2", "banner_2")),
        ):
            if out[slot]:
                continue
            for k in keys:
                val = assets.get(k)
                if isinstance(val, list) and val:
                    p = resolve_path(base_dir, val[0])
                else:
                    p = resolve_path(base_dir, val)
                if p:
                    out[slot] = p
                    break
        for list_key, slot1, slot2 in (
            ("pfp", "pfp", "pfp2"),
            ("pfps", "pfp", "pfp2"),
            ("avatars", "pfp", "pfp2"),
            ("banner", "banner", "banner2"),
            ("banners", "banner", "banner2"),
        ):
            val = assets.get(list_key)
            if isinstance(val, list):
                if len(val) >= 1 and not out[slot1]:
                    out[slot1] = resolve_path(base_dir, val[0])
                if len(val) >= 2 and not out[slot2]:
                    out[slot2] = resolve_path(base_dir, val[1])
    elif isinstance(assets, list):
        pfps: list[Path] = []
        banners: list[Path] = []
        for entry in assets:
            role = ""
            if isinstance(entry, dict):
                role = str(entry.get("role") or entry.get("kind") or entry.get("type") or "").lower()
            p = resolve_path(base_dir, entry)
            if not p:
                continue
            name = p.name.lower()
            if "preview" in role or "preview" in name:
                if not out["preview"]:
                    out["preview"] = p
            elif role in ("pfp_2", "pfp2", "avatar_2", "avatar2"):
                if not out["pfp2"]:
                    out["pfp2"] = p
            elif role in ("banner_2", "banner2"):
                if not out["banner2"]:
                    out["banner2"] = p
            elif "pfp" in role or "avatar" in role or "pfp" in name or "avatar" in name:
                pfps.append(p)
            elif "banner" in role or "banner" in name:
                banners.append(p)
        if pfps:
            if not out["pfp"]:
                out["pfp"] = pfps[0]
            if len(pfps) >= 2 and not out["pfp2"]:
                out["pfp2"] = pfps[1]
        if banners:
            if not out["banner"]:
                out["banner"] = banners[0]
            if len(banners) >= 2 and not out["banner2"]:
                out["banner2"] = banners[1]

    # Fallback preview to pfp or banner if preview wasn't separate
    if not out["preview"]:
        out["preview"] = out["pfp"] or out["banner"]

    return out


def normalize_tags(
    raw_tags: list[Any],
    caption: str,
    is_animated: bool,
    is_matching: bool,
) -> list[str]:
    clean: set[str] = set()

    # Combine explicit tags and any #hashtags found in caption
    candidates: list[str] = []
    for t in raw_tags or []:
        if isinstance(t, str):
            candidates.append(t)
    for m in re.findall(r"#([^\s#,.;:!?/\\()\[\]{}<>\"'`]+)", caption or ""):
        candidates.append(m)

    for raw in candidates:
        token = raw.strip().lstrip("#").lower()
        token = re.sub(r"[\s\-]+", "_", token)
        token = re.sub(r"[^\wа-яё]", "", token, flags=re.IGNORECASE).strip("_")
        if not token or token.isdigit():
            continue
        if HEX_RE.match(token):
            continue
        if has_banned(token):
            continue
        if token in SKIP_TAGS:
            continue
        mapped = TAG_TRANSLATIONS.get(token)
        if mapped:
            clean.add(mapped)
            continue
        # Check prefix/partial Russian matches for common inflections
        if token.startswith("одиноч"):
            clean.add("solo")
            continue
        if token.startswith("парн"):
            clean.add("matching")
            continue
        if token.startswith("аним"):
            clean.add("animated")
            continue
        if token.startswith("статич") or token.startswith("статик"):
            clean.add("static")
            continue
        # Only keep clean ASCII lowercase snake_case tags (no stray Cyrillic)
        if re.fullmatch(r"[a-z][a-z0-9_]{1,32}", token):
            clean.add(token)

    # Canonical consistency for animated/static and matching/solo
    if is_animated:
        clean.add("animated")
        clean.discard("static")
    else:
        clean.add("static")
        clean.discard("animated")

    if is_matching:
        clean.add("matching")
        clean.discard("solo")
    else:
        clean.add("solo")
        clean.discard("matching")

    return sorted(t for t in clean if not has_banned(t))


def parse_caption_colors(item: dict[str, Any]) -> list[str]:
    raw = item.get("colors") or []
    result: list[str] = []
    for c in raw:
        hx = normalize_hex(c)
        if hx:
            result.append(hx)
    if not result:
        # Try extracting explicit #RRGGBB hex codes from caption
        cap = item.get("caption") or ""
        for m in re.findall(r"#([0-9a-fA-F]{6})\b", cap):
            result.append("#" + m.upper())
    if len(result) >= 2:
        return result[:2]
    if len(result) == 1:
        return [result[0], result[0]]
    return []


def collect_candidates(dump_root: Path, requested_sources: list[str]) -> list[dict[str, Any]]:
    candidates: list[dict[str, Any]] = []
    for source in requested_sources:
        meta = SOURCES_META[source]
        index_path = dump_root / meta["index_rel"]
        if not index_path.is_file():
            print(f"[skip] {source}: {index_path} not found", flush=True)
            continue
        raw = json.loads(index_path.read_text(encoding="utf-8"))
        items = raw.get("items") if isinstance(raw, dict) else raw
        if not isinstance(items, list):
            items = raw.get("profiles", []) if isinstance(raw, dict) else []
        base_dir = index_path.parent

        used_ids: set[str] = set()
        seen_msgs: set[int] = set()
        source_count = 0

        for item in items:
            if not isinstance(item, dict):
                continue
            if item.get("is_exclusive") or item.get("web_hidden"):
                continue
            msg_id = item.get("msg_id")
            if msg_id is not None:
                try:
                    msg_id = int(msg_id)
                except (ValueError, TypeError):
                    msg_id = None
            if msg_id is not None and msg_id in seen_msgs:
                continue
            if msg_id is not None:
                seen_msgs.add(msg_id)

            paths = extract_asset_paths(item, base_dir)
            if not paths["preview"]:
                continue

            raw_num = item.get("number")
            num_str = str(raw_num).strip().lstrip("#") if raw_num is not None and str(raw_num).strip() else ""
            variant = str(item.get("variant") or "").strip()
            if num_str and re.fullmatch(r"[A-Za-z0-9_-]+", num_str):
                cand_id = f"{source}-{num_str}"
                if cand_id in used_ids:
                    cand_id = f"{source}-{num_str}-{msg_id}" if msg_id else f"{source}-{num_str}-{source_count + 1}"
                display_num = num_str
                display_name = f"Profile #{num_str} ({variant})" if variant else f"Profile #{num_str}"
            elif msg_id is not None:
                cand_id = f"{source}-m{msg_id}"
                if cand_id in used_ids:
                    cand_id = f"{source}-m{msg_id}-{source_count + 1}"
                display_num = str(msg_id)
                display_name = f"Profile #{msg_id}"
            else:
                cand_id = f"{source}-{source_count + 1}"
                display_num = str(source_count + 1)
                display_name = f"Profile #{source_count + 1}"

            used_ids.add(cand_id)
            source_count += 1

            has_kit = bool(paths["pfp"] and paths["banner"])
            caption = str(item.get("caption") or "")
            raw_tags = item.get("tags") or []
            low_cap = caption.lower()
            low_tags = {str(t).lower().lstrip("#") for t in raw_tags if isinstance(t, str)}

            raw_preview_rel = str(item.get("preview_rel") or "").lower()
            file_animated = any(
                is_animated_file(paths[k]) for k in ("pfp", "banner", "pfp2", "banner2", "preview") if paths[k]
            ) or any(raw_preview_rel.endswith(ext) for ext in VIDEO_EXTS)
            tag_animated = bool(
                item.get("is_animated")
                or (low_tags & {"animated", "gif", "anim", "video", "анимированный", "анимированная", "анимация", "гиф"})
                or "#animated" in low_cap
                or "#анимирован" in low_cap
            )
            animated = file_animated or tag_animated

            matching = bool(
                item.get("is_paired")
                or item.get("is_matching")
                or paths["pfp2"]
                or paths["banner2"]
                or (low_tags & {"matching", "couple", "pair", "paired", "duo", "парный", "парная", "парные"})
                or "#couple" in low_cap
                or "#matching" in low_cap
                or "#paired" in low_cap
                or "#парн" in low_cap
                or "couple avatar" in low_cap
            )

            date_val = str(item.get("date") or "")
            post_url = item.get("post_url") or item.get("postUrl") or (
                f"https://t.me/{source}/{msg_id}" if msg_id else meta["url"]
            )
            if has_banned(post_url):
                post_url = meta["url"]

            candidates.append({
                "id": cand_id,
                "source": source,
                "sourceLabel": meta["label"],
                "number": display_num,
                "name": display_name,
                "msg_id": msg_id or 0,
                "postUrl": post_url,
                "date": date_val,
                "hasKit": has_kit,
                "animated": animated,
                "matching": matching,
                "paths": paths,
                "caption": caption,
                "raw_tags": raw_tags,
                "caption_colors": parse_caption_colors(item),
                "extracted_colors": [
                    hx for hx in (normalize_hex(c) for c in (item.get("extracted_colors") or [])) if hx
                ],
            })
        print(
            f"[scan] {source}: {source_count} valid profiles "
            f"({sum(1 for c in candidates if c['source'] == source and c['hasKit'])} full kits)",
            flush=True,
        )
    return candidates


def analyze_artwork(
    preview_img: Image.Image,
    pfp_img: Image.Image | None,
    banner_img: Image.Image | None,
) -> tuple[str, str, list[str], float, list[str]]:
    """Compute ScarletPic color bucket, palette, paletteColors, brightness, and extracted Nitro hex pair."""
    if pfp_img and banner_img:
        canvas = Image.new("RGB", (256, 128))
        canvas.paste(pfp_img.resize((128, 128), Image.Resampling.BOX), (0, 0))
        canvas.paste(banner_img.resize((128, 128), Image.Resampling.BOX), (128, 0))
        analysis_img = canvas
    else:
        analysis_img = pfp_img or banner_img or preview_img

    mean = ImageStat.Stat(analysis_img).mean[:3]
    bucket = color_name(mean)
    palette, palette_colors = palette_of(analysis_img)
    brightness = round(sum(mean) / 765.0, 3)
    extracted = extract_harmonious_colors(analysis_img)
    return bucket, palette, palette_colors, brightness, extracted


def process_profile(
    cand: dict[str, Any],
    out_root: Path,
    quality_preset: dict[str, int],
    reuse_existing: bool = False,
) -> tuple[dict[str, Any] | None, int]:
    """Encode media files and build the contract-compliant profile dict. Returns (profile_dict, total_bytes)."""
    source = cand["source"]
    pid = cand["id"]
    paths = cand["paths"]
    dest_dir = out_root / source
    dest_dir.mkdir(parents=True, exist_ok=True)

    preview_img = open_first_rgb(paths["preview"])
    if preview_img is None:
        return None, 0

    pfp_img = open_first_rgb(paths["pfp"]) if paths["pfp"] else None
    banner_img = open_first_rgb(paths["banner"]) if paths["banner"] else None
    pfp2_img = open_first_rgb(paths["pfp2"]) if paths["pfp2"] else None
    banner2_img = open_first_rgb(paths["banner2"]) if paths["banner2"] else None

    total_bytes = 0

    # 1. Thumb (320x320 WebP) — preserve existing file untouched when reusing
    thumb_path = dest_dir / f"{pid}-thumb.webp"
    if not (reuse_existing and thumb_path.is_file() and thumb_path.stat().st_size > 100):
        save_webp(preview_img, thumb_path, (320, 320), quality_preset["thumb"], crop_square=True)
    total_bytes += thumb_path.stat().st_size

    # 2. Preview (max 640px WebP) — preserve existing file untouched when reusing
    preview_path = dest_dir / f"{pid}-preview.webp"
    if not (reuse_existing and preview_path.is_file() and preview_path.stat().st_size > 100):
        save_webp(preview_img, preview_path, (640, 640), quality_preset["preview"], crop_square=False)
    total_bytes += preview_path.stat().st_size

    def encode_asset(
        slot: str,
        src_path: Path | None,
        rgb_img: Image.Image | None,
        max_dim: int,
        gif_dim: int,
        gif_max_bytes: int,
    ) -> tuple[str | None, int | None, int | None, int]:
        if not src_path or rgb_img is None:
            return None, None, None, 0
        gif_dst = dest_dir / f"{pid}-{slot}.gif"
        webp_dst = dest_dir / f"{pid}-{slot}.webp"
        if is_animated_file(src_path):
            if reuse_existing and gif_dst.is_file() and gif_dst.stat().st_size > 100:
                try:
                    with Image.open(gif_dst) as im:
                        gw, gh = im.size
                    webp_dst.unlink(missing_ok=True)
                    return f"media/profiles/{source}/{gif_dst.name}", gw, gh, gif_dst.stat().st_size
                except Exception:
                    pass
            ok, gw, gh = make_compact_gif(src_path, gif_dst, max_dim=gif_dim, max_bytes=gif_max_bytes)
            if ok:
                webp_dst.unlink(missing_ok=True)
                return f"media/profiles/{source}/{gif_dst.name}", gw, gh, gif_dst.stat().st_size
        if reuse_existing and webp_dst.is_file() and webp_dst.stat().st_size > 100:
            try:
                with Image.open(webp_dst) as im:
                    w, h = im.size
                gif_dst.unlink(missing_ok=True)
                return f"media/profiles/{source}/{webp_dst.name}", w, h, webp_dst.stat().st_size
            except Exception:
                pass
        w, h = save_webp(rgb_img, webp_dst, (max_dim, max_dim), quality_preset[slot.rstrip("2")], crop_square=False)
        gif_dst.unlink(missing_ok=True)
        return f"media/profiles/{source}/{webp_dst.name}", w, h, webp_dst.stat().st_size

    pfp_rel, pfp_w, pfp_h, b_pfp = encode_asset("pfp", paths["pfp"], pfp_img, 512, 240, 280_000)
    banner_rel, ban_w, ban_h, b_ban = encode_asset("banner", paths["banner"], banner_img, 960, 420, 380_000)
    pfp2_rel, _, _, b_pfp2 = encode_asset("pfp2", paths["pfp2"], pfp2_img, 512, 240, 280_000)
    banner2_rel, _, _, b_ban2 = encode_asset("banner2", paths["banner2"], banner2_img, 960, 420, 380_000)
    total_bytes += b_pfp + b_ban + b_pfp2 + b_ban2

    has_kit = bool(pfp_rel and banner_rel)

    bucket, palette, palette_colors, brightness, extracted_colors = analyze_artwork(
        preview_img, pfp_img, banner_img
    )

    if cand["caption_colors"]:
        colors = cand["caption_colors"]
        colors_source = "caption"
    elif len(cand["extracted_colors"]) >= 2:
        colors = cand["extracted_colors"][:2]
        colors_source = "extracted"
    else:
        colors = extracted_colors
        colors_source = "extracted"

    is_animated = bool(
        cand["animated"]
        or (pfp_rel and pfp_rel.endswith(".gif"))
        or (banner_rel and banner_rel.endswith(".gif"))
        or (pfp2_rel and pfp2_rel.endswith(".gif"))
        or (banner2_rel and banner2_rel.endswith(".gif"))
    )
    is_matching = bool(cand["matching"] or pfp2_rel or banner2_rel)
    tags = normalize_tags(cand["raw_tags"], cand["caption"], is_animated, is_matching)

    record = {
        "id": pid,
        "source": source,
        "sourceLabel": cand["sourceLabel"],
        "number": cand["number"],
        "name": cand["name"],
        "postUrl": cand["postUrl"],
        "date": cand["date"],
        "hasKit": has_kit,
        "animated": is_animated,
        "matching": is_matching,
        "preview": f"media/profiles/{source}/{preview_path.name}",
        "thumb": f"media/profiles/{source}/{thumb_path.name}",
        "pfp": pfp_rel,
        "banner": banner_rel,
        "pfp2": pfp2_rel,
        "banner2": banner2_rel,
        "pfpWidth": pfp_w,
        "pfpHeight": pfp_h,
        "bannerWidth": ban_w,
        "bannerHeight": ban_h,
        "colors": colors,
        "colorsSource": colors_source,
        "color": bucket,
        "palette": palette,
        "paletteColors": palette_colors,
        "tags": tags,
        "brightness": brightness,
    }
    return record, total_bytes


def delete_profile_files(record: dict[str, Any]) -> int:
    freed = 0
    for key in ("thumb", "preview", "pfp", "banner", "pfp2", "banner2"):
        rel = record.get(key)
        if not rel:
            continue
        p = PUBLIC / rel
        if p.is_file():
            freed += p.stat().st_size
            p.unlink(missing_ok=True)
    return freed


def write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp.replace(path)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dump-root", type=Path, default=DEFAULT_DUMP_ROOT)
    parser.add_argument(
        "--sources",
        default="yudzuruhub,ketaksetamin,dscrdprfl",
        help="Comma-separated channel keys to ingest",
    )
    parser.add_argument("--max-mb", type=float, default=500.0, help="Target max MB for public/media/profiles/")
    parser.add_argument("--workers", type=int, default=min(8, os.cpu_count() or 4))
    parser.add_argument("--no-clean", action="store_true", help="Do not wipe public/media/profiles/ before ingest")
    parser.add_argument("--reuse-existing", action="store_true", help="Preserve already-encoded WebP/GIF files to avoid Git blob churn")
    args = parser.parse_args()

    requested = [s.strip() for s in args.sources.split(",") if s.strip() in SOURCES_META]
    if not requested:
        raise SystemExit("No valid sources specified.")

    out_media = PUBLIC / "media/profiles"
    if not args.no_clean and not args.reuse_existing and out_media.exists():
        shutil.rmtree(out_media)
    out_media.mkdir(parents=True, exist_ok=True)

    candidates = collect_candidates(args.dump_root, requested)
    if not candidates:
        raise SystemExit("No valid profile candidates found.")

    # Priority order:
    # 1. ALL Full Kits first (sorted newest date / msg_id descending)
    # 2. Preview-only profiles interleaved cleanly across channels (newest first per channel)
    full_kits = [c for c in candidates if c["hasKit"]]
    full_kits.sort(key=lambda c: (c["date"], c["msg_id"]), reverse=True)

    previews_by_source: dict[str, list[dict[str, Any]]] = {}
    for c in candidates:
        if not c["hasKit"]:
            previews_by_source.setdefault(c["source"], []).append(c)
    for lst in previews_by_source.values():
        lst.sort(key=lambda c: (c["date"], c["msg_id"]), reverse=True)

    ordered_previews: list[dict[str, Any]] = []
    source_keys = [s for s in requested if previews_by_source.get(s)]
    idx = 0
    while True:
        added_any = False
        for sk in source_keys:
            lst = previews_by_source[sk]
            if idx < len(lst):
                ordered_previews.append(lst[idx])
                added_any = True
        if not added_any:
            break
        idx += 1

    ordered = full_kits + ordered_previews

    # Estimate size to pick compact WebP quality preset if volume is very large
    est_mb = (len(full_kits) * 0.105) + (len(ordered_previews) * 0.042)
    if est_mb > args.max_mb * 0.92:
        quality_preset = {"thumb": 68, "preview": 74, "pfp": 80, "banner": 80}
    else:
        quality_preset = {"thumb": 72, "preview": 78, "pfp": 82, "banner": 82}

    print(
        f"[ingest] Processing {len(ordered)} candidates ({len(full_kits)} full kits, "
        f"{len(ordered_previews)} preview-only), budget={args.max_mb:.1f} MB, preset={quality_preset}",
        flush=True,
    )

    max_bytes = int(args.max_mb * 1024 * 1024)
    kept: list[dict[str, Any]] = []
    used_bytes = 0
    dropped_budget = 0

    # Process in chunks so we stop cleanly as soon as we approach the disk/repo budget
    chunk_size = max(16, args.workers * 4)
    done_count = 0
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        for start in range(0, len(ordered), chunk_size):
            batch = ordered[start : start + chunk_size]
            results = list(
                pool.map(
                    lambda c: process_profile(c, out_media, quality_preset, reuse_existing=args.reuse_existing),
                    batch,
                )
            )
            budget_hit = False
            for rec, nbytes in results:
                if rec is None:
                    continue
                if used_bytes + nbytes > max_bytes:
                    delete_profile_files(rec)
                    dropped_budget += 1
                    budget_hit = True
                    continue
                kept.append(rec)
                used_bytes += nbytes
            done_count += len(batch)
            if done_count % 128 < chunk_size or done_count >= len(ordered):
                print(
                    f"[ingest] {done_count}/{len(ordered)} processed | kept={len(kept)} | "
                    f"used={used_bytes / (1024 * 1024):.1f} MB | dropped={dropped_budget}",
                    flush=True,
                )
            if budget_hit and not any(c["hasKit"] for c in ordered[start + chunk_size :]):
                dropped_budget += len(ordered) - (start + len(batch))
                break

    # Prune any orphaned files left in public/media/profiles when reusing existing directory
    referenced_paths = {
        (PUBLIC / rec[k]).resolve()
        for rec in kept
        for k in ("thumb", "preview", "pfp", "banner", "pfp2", "banner2")
        if rec.get(k)
    }
    pruned = 0
    for f in out_media.rglob("*"):
        if f.is_file() and f.resolve() not in referenced_paths:
            f.unlink(missing_ok=True)
            pruned += 1
    if pruned:
        print(f"[ingest] Pruned {pruned} orphaned files in public/media/profiles/", flush=True)

    # Final ordering: Full Kits first, then newest date/id
    kept.sort(key=lambda r: (0 if r["hasKit"] else 1, r["date"] or "", r["id"]), reverse=False)
    # Sort descending by date within hasKit / preview-only buckets
    kept_kits = sorted([r for r in kept if r["hasKit"]], key=lambda r: (r["date"] or "", r["id"]), reverse=True)
    kept_prev = sorted([r for r in kept if not r["hasKit"]], key=lambda r: (r["date"] or "", r["id"]), reverse=True)
    kept = kept_kits + kept_prev

    source_counts = Counter(r["source"] for r in kept)
    sources_obj = {
        key: {
            "label": SOURCES_META[key]["label"],
            "url": SOURCES_META[key]["url"],
            "count": int(source_counts.get(key, 0)),
        }
        for key in ("yudzuruhub", "ketaksetamin", "dscrdprfl")
    }

    color_counts = Counter(r["color"] for r in kept)
    colors_obj = {bucket: int(color_counts.get(bucket, 0)) for bucket in COLOR_BUCKETS if color_counts.get(bucket, 0) > 0}

    payload = {
        "version": 1,
        "brand": "ScarletPic",
        "count": len(kept),
        "sources": sources_obj,
        "colors": colors_obj,
        "profiles": kept,
    }

    # Safety check: never emit banned strings
    serialized = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    if has_banned(serialized):
        raise RuntimeError("Banned substring detected in profiles.json payload!")

    out_json = PUBLIC / "data/profiles.json"
    write_json(out_json, payload)

    actual_bytes = sum(p.stat().st_size for p in out_media.rglob("*") if p.is_file())
    summary = {
        "total_profiles": len(kept),
        "full_kits": len(kept_kits),
        "preview_only": len(kept_prev),
        "dropped_for_budget": dropped_budget,
        "per_source": {
            k: {
                "total": source_counts.get(k, 0),
                "full_kits": sum(1 for r in kept if r["source"] == k and r["hasKit"]),
                "preview_only": sum(1 for r in kept if r["source"] == k and not r["hasKit"]),
            }
            for k in ("yudzuruhub", "ketaksetamin", "dscrdprfl")
        },
        "colors": colors_obj,
        "media_mb": round(actual_bytes / (1024 * 1024), 2),
        "json_kb": round(out_json.stat().st_size / 1024, 1),
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }
    print(json.dumps(summary, indent=2), flush=True)


if __name__ == "__main__":
    main()
