#!/usr/bin/env python3
"""
TERRA MASTER (spectral edition) — the ten looks, re-developed through a
full spectral simulation on measured film data.

Where generate_master.py drives a per-channel RGB model built from datasheet
numbers, this generator drives filmchem2.py: an 81-band spectral chain on
Andrea Volpato's spektrafilm measured profiles (CC BY-SA 4.0, see
data/spektrafilm/SPEKTRAFILM_LICENSE.txt):

  sRGB -> linear -> spectral upsample (hanatos2025 LUT, CAT16 to the film's
  reference illuminant) -> measured spectral sensitivities -> digitized
  H&D density curves + DIR coupler interimage -> negative dye spectra +
  orange mask -> 3400K enlarger light through KG3 heat glass and analytic
  dichroic C/M/Y filters, timed by a virtual lab (LAD-style mid-grey
  neutral solve) -> print stock sensitivities -> print H&D curves ->
  print dye transmittance under the viewing illuminant -> CIE 1931 ->
  sRGB with CAT16.

Per-look authorship happens where a colorist's hands were: printer-filter
trims (CC points), print exposure, negative exposure, and process choices
(bleach bypass, reversal). The two monochrome looks keep the v3 parametric
silver-halide engine (filmchem.py): B&W has no spektrafilm spectral data,
and the drawn H&D model is the right tool there.

Encoder: byte-exact reuse of the verified Adobe XMP/LUT encoder from
generate_master.py.
"""

import os
import numpy as np

import filmchem as F           # v3 parametric engine (mono looks)
import filmchem2 as F2         # spectral engine (color looks)
from generate_master import (GRID, OUT_DIR, GROUP, LOOKS as V3_LOOKS,
                             build_table_block, encode_base85, K_ENCODE,
                             XMP_TEMPLATE, xml_escape)
import struct, zlib, hashlib, uuid as _uuid

# ------------------------------------------------------------------- looks
# trim_cc = (C, M, Y) printer-filter points added after the neutral solve:
# the colorist's hand on the enlarger head. +M passes more green, +Y passes
# more blue; warm prints pull M and Y *down*. print_mid_target: where the
# neutral mid-grey patch lands on the print (linear, of paper white).

MONO_FILES = {"TerraM_09_Gravure.xmp", "TerraM_10_Vellum.xmp"}
V3_BY_FILE = {lk["file"]: lk for lk in V3_LOOKS}

LOOKS = [
    # ----- warm family -----
    dict(
        file="TerraM_01_Hearth.xmp", name="TerraM 01 — Hearth",
        desc="The warm anchor. Portra 400 printed warm on Endura paper, "
             "simulated spectrally from measured emulsion data: creamy "
             "golden highlights, soft paper white, skin first.",
        params=dict(stock="kodak_portra_400", print="kodak_portra_endura",
                    dir_amount=0.85, highlight_expand=1.38, shadow_expand=1.0,
                    print_mid_target=0.195, trim_cc=[0.0, -1.5, -6.5],
                    cast_limit=0.6, shadow_dodge=1.2, scene_flare=0.003, glare=0.12),
    ),
    dict(
        file="TerraM_02_Meridian.xmp", name="TerraM 02 — Meridian",
        desc="Golden-hour nostalgia. Gold 200 printed hot on Endura: amber "
             "light, sunny yellows, a consumer shoulder that blooms early.",
        params=dict(stock="kodak_gold_200", print="kodak_portra_endura",
                    dir_amount=0.7, ev_offset=0.05,
                    highlight_expand=1.38, shadow_expand=1.0,
                    print_mid_target=0.21, trim_cc=[0.0, -3.0, -10.0],
                    cast_limit=0.62, shadow_dodge=1.2, scene_flare=0.003, glare=0.12),
    ),
    # ----- documentary family -----
    dict(
        file="TerraM_03_Field.xmp", name="TerraM 03 — Field",
        desc="Documentary cinema in daylight. Vision3 250D contact-printed "
             "to Kodak 2383, the reference release-print chain: honest "
             "color, firm blacks, teal shadow / warm highlight split.",
        params=dict(stock="kodak_vision3_250d", print="kodak_2383",
                    dir_amount=0.9, highlight_expand=1.55, shadow_expand=1.0,
                    print_mid_target=0.195, trim_cc=[0.0, -0.3, -1.0],
                    gamma_keep=0.05, cast_limit=0.7, shadow_dodge=1.4, scene_flare=0.004, glare=0.5),
    ),
    dict(
        file="TerraM_04_Glasshouse.xmp", name="TerraM 04 — Glasshouse",
        desc="Cool pastel air. Pro 400H overexposed two-thirds of a stop "
             "and printed down on Fuji Crystal Archive: lifted luminous "
             "shadows, mint greens, gentle skin. High-key.",
        params=dict(stock="fujifilm_pro_400h", print="fujifilm_crystal_archive_typeii",
                    dir_amount=0.8, ev_offset=0.5,
                    highlight_expand=1.28, shadow_expand=1.0,
                    print_mid_target=0.22, trim_cc=[0.0, 1.0, 3.5],
                    cast_limit=0.6, shadow_dodge=1.0, scene_flare=0.003, glare=0.12),
    ),
    # ----- cinematic family -----
    dict(
        file="TerraM_05_Harbor.xmp", name="TerraM 05 — Harbor",
        desc="Night cinema. Vision3 500T through 2383: tungsten-warm "
             "highlights against the print's cyan-leaning black. The city "
             "after dark, moody daylight.",
        params=dict(stock="kodak_vision3_500t", print="kodak_2383",
                    dir_amount=0.95, wb=[0.985, 1.0, 1.03],
                    highlight_expand=1.5, shadow_expand=1.0,
                    print_mid_target=0.19, trim_cc=[0.0, -0.4, -1.2],
                    gamma_keep=0.03, cast_limit=0.7, shadow_dodge=1.5, scene_flare=0.0045, glare=0.5),
    ),
    dict(
        file="TerraM_06_Ember.xmp", name="TerraM 06 — Ember",
        desc="Dense and timeless. Ektar 100 through high-contrast 2393 "
             "print film: deep blacks, rich glowing reds, painterly weight.",
        params=dict(stock="kodak_ektar_100", print="kodak_2393",
                    dir_amount=1.0, highlight_expand=1.38, shadow_expand=1.0,
                    print_mid_target=0.175, trim_cc=[0.0, -1.0, -3.0],
                    cast_limit=0.7, shadow_dodge=1.8, scene_flare=0.0055, glare=0.5),
    ),
    # ----- vivid family -----
    dict(
        file="TerraM_07_Reef.xmp", name="TerraM 07 — Reef",
        desc="Vivid and clean. Velvia 100 as a direct positive, projected: "
             "the steepest curves in the set, deep skies, crisp reds. "
             "No print stage — the slide is the look.",
        params=dict(stock="fujifilm_velvia_100",
                    ev_offset=-0.3,
                    highlight_expand=1.1, shadow_expand=1.0,
                    trim_pos=[0.0, 0.0, 0.0], cast_limit=0.9, scene_flare=0.0022, glare=0.45),
    ),
    dict(
        file="TerraM_08_Slate.xmp", name="TerraM 08 — Slate",
        desc="Silver and severe. Vision3 250D printed on 2383 with the "
             "bleach skipped: retained silver drains color and stacks "
             "density. Hard light, concrete, winter.",
        params=dict(stock="kodak_vision3_250d", print="kodak_2383",
                    dir_amount=0.85, silver_retention=0.85,
                    highlight_expand=1.22, shadow_expand=1.0,
                    print_mid_target=0.215, trim_cc=[0.0, 0.5, 2.0],
                    cast_limit=0.8, shadow_dodge=1.6, scene_flare=0.005, glare=0.5),
    ),
    # ----- monochrome family (v3 parametric engine) -----
    V3_BY_FILE["TerraM_09_Gravure.xmp"],
    V3_BY_FILE["TerraM_10_Vellum.xmp"],
    # ----- simulation family -----
    dict(
        file="TerraM_11_ClassicNeg.xmp", name="TerraM 11 — Classic Neg",
        desc="After Fujifilm's Classic Neg: Superia-grammar consumer "
             "negative on Crystal Archive with heavy retained silver. "
             "Muted cyan skies, dark sunken greens, brick reds, pale rosy "
             "skin, cyan-green shadows. Shines slightly overexposed.",
        params=dict(stock="kodak_gold_200", print="fujifilm_crystal_archive_typeii",
                    dir_amount=1.1, silver_retention=0.5, ev_offset=0.22,
                    highlight_expand=1.16, shadow_expand=1.0,
                    print_mid_target=0.205, trim_cc=[0.0, 0.8, 2.0],
                    cast_limit=0.55, shadow_dodge=1.1, scene_flare=0.003, glare=0.2),
    ),
    dict(
        file="TerraM_12_Velvia.xmp", name="TerraM 12 — Velvia",
        desc="The full-throttle Velvia 100 slide, cooler and denser than "
             "Reef: half a stop under, deep saturated skies, emerald "
             "greens, crimson reds, golden skin. Fuji's vivid chrome.",
        params=dict(stock="fujifilm_velvia_100",
                    ev_offset=-0.5, dir_amount=1.05, wb=[0.982, 1.0, 1.025],
                    highlight_expand=1.18, shadow_expand=1.0,
                    trim_pos=[0.0, 0.0, 0.0], cast_limit=0.85,
                    scene_flare=0.0018, glare=0.3),
    ),
]

# ------------------------------------------------------------------ process

def process_look(rgb, look):
    """Dispatch a batch of encoded sRGB rows through the right engine."""
    if look["file"] in MONO_FILES:
        return F.process(rgb, look["params"])
    return F2.process_color(rgb, dict(look["params"]))

def sanitize_cube(samples, grid=GRID):
    """Monotone post-conditioning (standard LUT sanitization): enforce that
    each output channel is non-decreasing along its own input axis, which
    the photochemical transform guarantees everywhere except tiny spectral-
    data artifacts in the extreme violet corner. Isotonic (PAV) regression
    finds the closest monotone sequence, so corrections stay small and
    centered; the look is untouched elsewhere.
    Returns (samples, max_correction)."""
    def pav(y):
        # pool-adjacent-violators: closest non-decreasing sequence (L2)
        vals = list(y); wts = [1.0] * len(vals)
        i = 0
        while i < len(vals) - 1:
            if vals[i] > vals[i + 1] + 1e-12:
                m = (vals[i] * wts[i] + vals[i + 1] * wts[i + 1]) / (wts[i] + wts[i + 1])
                vals[i:i + 2] = [m]; wts[i:i + 2] = [wts[i] + wts[i + 1]]
                if i > 0:
                    i -= 1
            else:
                i += 1
        return np.repeat(vals, np.int64(wts))

    cube = samples.reshape(grid, grid, grid, 3).copy()   # [b, g, r, ch]
    before = cube.copy()
    for ch, ax in ((0, 2), (1, 1), (2, 0)):              # R/r, G/g, B/b
        c = np.moveaxis(cube[..., ch], ax, -1).copy()
        flat = c.reshape(-1, grid)
        bad = np.where((np.diff(flat, axis=1) < -1e-9).any(axis=1))[0]
        for j in bad:
            flat[j] = pav(flat[j])
        cube[..., ch] = np.moveaxis(flat.reshape(c.shape), -1, ax)
    return cube.reshape(-1, 3), float(np.abs(cube - before).max())

def build_lut(look, grid=GRID):
    axis = np.linspace(0.0, 1.0, grid)
    b, g, r = np.meshgrid(axis, axis, axis, indexing="ij")
    rgb = np.stack([r.ravel(), g.ravel(), b.ravel()], axis=1)  # r fastest
    samples, corr = sanitize_cube(process_look(rgb, look), grid)
    assert corr < 0.05, f"{look['name']}: sanitize correction {corr:.3f} too large"
    return samples

def write_profile(look):
    samples = build_lut(look)
    block = build_table_block(samples, GRID)
    md5 = hashlib.md5(block).hexdigest().upper()
    compressed = struct.pack("<I", len(block)) + zlib.compress(block, 9)
    table = encode_base85(compressed)
    uid = _uuid.UUID(bytes=hashlib.md5((md5 + look["name"]).encode()).digest()).hex.upper()
    xmp = XMP_TEMPLATE.format(uuid=uid, md5=md5, table=table,
                              name=xml_escape(look["name"]),
                              desc=xml_escape(look["desc"]),
                              group=xml_escape(GROUP))
    path = os.path.join(OUT_DIR, look["file"])
    with open(path, "w", encoding="utf-8") as f:
        f.write(xmp)
    return path

def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    print(f"TERRA MASTER spectral — developing {len(LOOKS)} looks at {GRID}^3\n")
    for lk in LOOKS:
        path = write_profile(lk)
        print(f"  ✓ {os.path.basename(path)}")
    print(f"\nDone -> {OUT_DIR}")

if __name__ == "__main__":
    main()
