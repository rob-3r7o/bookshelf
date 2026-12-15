#!/usr/bin/env python3
"""Generates tests/fixtures/perf/cover-1.jpg .. cover-4.jpg: invented, book-shaped (683x1024)
cover art used by `scripts/make-synthetic-library.mjs --real-covers` for performance tests (P2-12).

Deterministic: fixed seeds, no clock, no external images. Needs Python 3 and Pillow.
The bytes can differ across Pillow/libjpeg versions; the committed files are the reference.

Usage: python3 scripts/make-perf-covers.py
"""
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

W, H = 683, 1024
OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "perf"


def lerp(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def vertical_gradient(top, bottom):
    img = Image.new("RGB", (W, H))
    px = img.load()
    for y in range(H):
        c = lerp(top, bottom, y / (H - 1))
        for x in range(W):
            px[x, y] = c
    return img


def diagonal_gradient(a, b):
    img = Image.new("RGB", (W, H))
    px = img.load()
    for y in range(H):
        for x in range(W):
            px[x, y] = lerp(a, b, (x / W + y / H) / 2)
    return img


def radial_gradient(inner, outer):
    img = Image.new("RGB", (W, H))
    px = img.load()
    cx, cy, rmax = W / 2, H * 0.4, math.hypot(W / 2, H * 0.6)
    for y in range(H):
        for x in range(W):
            px[x, y] = lerp(inner, outer, min(1, math.hypot(x - cx, y - cy) / rmax))
    return img


def grain(img, rng, amount):
    """Film-grain-like texture so the JPEGs have a realistic size (60-150 KB)."""
    noise = Image.effect_noise((W, H), amount).convert("RGB")
    return Image.blend(img, noise, 0.06)


def cover_1(rng):
    img = vertical_gradient((18, 38, 74), (232, 140, 72))
    d = ImageDraw.Draw(img, "RGBA")
    d.ellipse((W / 2 - 120, 300, W / 2 + 120, 540), fill=(255, 236, 190, 235))
    for i in range(7):  # waves
        y = 600 + i * 55
        d.polygon(
            [(0, H)] + [(x, y + 18 * math.sin(x / 40 + i)) for x in range(0, W + 1, 8)] + [(W, H)],
            fill=(10 + i * 6, 30 + i * 8, 60 + i * 10, 150),
        )
    d.rectangle((60, 90, W - 60, 230), outline=(255, 255, 255, 200), width=4)
    return img


def cover_2(rng):
    img = diagonal_gradient((40, 110, 90), (236, 226, 170))
    d = ImageDraw.Draw(img, "RGBA")
    for _ in range(26):  # overlapping translucent circles
        r = rng.randint(30, 150)
        x, y = rng.randint(0, W), rng.randint(0, H)
        col = (rng.randint(20, 255), rng.randint(60, 255), rng.randint(40, 200), rng.randint(40, 110))
        d.ellipse((x - r, y - r, x + r, y + r), fill=col)
    d.rectangle((0, 780, W, 1024), fill=(20, 50, 44, 190))
    return img


def cover_3(rng):
    img = radial_gradient((250, 205, 120), (110, 28, 70))
    d = ImageDraw.Draw(img, "RGBA")
    for i in range(14):  # concentric rotated squares
        s = 40 + i * 42
        a = i * 0.21
        cx, cy = W / 2, 430
        pts = [
            (cx + s * math.cos(a + k * math.pi / 2), cy + s * math.sin(a + k * math.pi / 2))
            for k in range(4)
        ]
        d.polygon(pts, outline=(255, 245, 225, 170), width=3)
    d.rectangle((70, 860, W - 70, 940), fill=(255, 245, 225, 210))
    return img


def cover_4(rng):
    img = vertical_gradient((235, 235, 240), (120, 130, 160))
    d = ImageDraw.Draw(img, "RGBA")
    x = 0
    while x < W:  # skyline
        bw = rng.randint(40, 110)
        bh = rng.randint(180, 620)
        shade = rng.randint(30, 90)
        d.rectangle((x, H - bh, x + bw, H), fill=(shade, shade + 8, shade + 30, 255))
        for wy in range(H - bh + 20, H - 20, 34):
            for wx in range(x + 10, x + bw - 14, 24):
                if rng.random() < 0.45:
                    d.rectangle((wx, wy, wx + 10, wy + 16), fill=(255, 224, 140, 230))
        x += bw + rng.randint(0, 8)
    d.ellipse((470, 110, 590, 230), fill=(255, 250, 230, 240))
    return img.filter(ImageFilter.GaussianBlur(0.6))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for i, make in enumerate([cover_1, cover_2, cover_3, cover_4], start=1):
        rng = random.Random(1000 + i)
        img = grain(make(rng), rng, 70)
        path = OUT / f"cover-{i}.jpg"
        # No EXIF, no optimisation pass: same pixels give the same bytes.
        img.save(path, "JPEG", quality=85, optimize=False, progressive=False)
        print(f"{path.relative_to(OUT.parent.parent.parent)}: {path.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
