#!/usr/bin/env python3
"""Render real photographs through every TERRA MASTER look.

Usage:
    python3 proofsheet.py photo1.heic photo2.jpg ...

For each input image this writes <name>_proof.jpg next to the script's
output dir (proofs/): the original plus all ten looks in a contact grid,
rendered exactly as Lightroom will at Amount 100 (trilinear through the
baked 32^3 cube, so what you see is what the .xmp does — including the
LUT's own interpolation).
"""

import os
import sys
import numpy as np
from PIL import Image, ImageOps, ImageDraw, ImageFont
import pillow_heif

pillow_heif.register_heif_opener()

import generate_master2 as G

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "proofs")
TILE_W = 760          # per-tile width in the grid
COLS = 4

_FONT = None
def font():
    global _FONT
    if _FONT is None:
        try:
            _FONT = ImageFont.truetype(
                "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 22)
        except OSError:
            _FONT = ImageFont.load_default()
    return _FONT

def load_image(path, max_side=1500):
    im = ImageOps.exif_transpose(Image.open(path))
    im = im.convert("RGB")
    if max(im.size) > max_side:
        im.thumbnail((max_side, max_side), Image.LANCZOS)
    return np.asarray(im, dtype=np.float64) / 255.0

def apply_cube(img, cube, grid=32):
    """Trilinear interpolation through the baked cube — matches what
    Lightroom does with the profile at Amount 100."""
    h, w, _ = img.shape
    rgb = img.reshape(-1, 3)
    pos = np.clip(rgb, 0.0, 1.0) * (grid - 1)
    i0 = np.floor(pos).astype(int)
    i0 = np.minimum(i0, grid - 2)
    f = pos - i0
    c = cube.reshape(grid, grid, grid, 3)        # [b, g, r]
    r0, g0, b0 = i0[:, 0], i0[:, 1], i0[:, 2]
    fr, fg, fb = f[:, 0:1], f[:, 1:2], f[:, 2:3]
    out = np.zeros_like(rgb)
    for dr in (0, 1):
        for dg in (0, 1):
            for db in (0, 1):
                wgt = (fr if dr else 1 - fr) * (fg if dg else 1 - fg) \
                    * (fb if db else 1 - fb)
                out += wgt * c[b0 + db, g0 + dg, r0 + dr]
    return out.reshape(h, w, 3)

def proof(path):
    img = load_image(path)
    h, w, _ = img.shape
    scale = TILE_W / w
    th = int(round(h * scale))
    tiles = [("Original", img)]
    for lk in G.LOOKS:
        cube = G.build_lut(lk)
        tiles.append((lk["name"], apply_cube(img, cube)))

    pad, label_h = 10, 34
    rows = (len(tiles) + COLS - 1) // COLS
    W = COLS * (TILE_W + pad) + pad
    H = rows * (th + label_h + pad) + pad
    sheet = Image.new("RGB", (W, H), (16, 16, 16))
    draw = ImageDraw.Draw(sheet)
    for i, (name, arr) in enumerate(tiles):
        r, cidx = divmod(i, COLS)
        x = pad + cidx * (TILE_W + pad)
        y = pad + r * (th + label_h + pad)
        draw.text((x + 2, y + 4), name, fill=(235, 235, 235), font=font())
        tile = Image.fromarray(
            (np.clip(arr, 0, 1) * 255).round().astype(np.uint8))
        tile = tile.resize((TILE_W, th), Image.LANCZOS)
        sheet.paste(tile, (x, y + label_h))
    os.makedirs(OUT, exist_ok=True)
    stem = os.path.splitext(os.path.basename(path))[0]
    out_path = os.path.join(OUT, f"{stem}_proof.jpg")
    sheet.save(out_path, quality=92)
    print(f"wrote {out_path}")
    return out_path

if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    for pth in sys.argv[1:]:
        proof(pth)
