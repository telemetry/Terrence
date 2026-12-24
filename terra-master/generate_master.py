#!/usr/bin/env python3
"""
TERRA MASTER — ten looks rendered by a photochemical negative->print engine.

Where TERRA v2 drew its looks (sigmoids, hue bands, split tones), TERRA
MASTER *develops* them. Each look is a real pairing: a camera negative
characterized from Kodak/Fuji datasheet numbers (per-channel gamma, Dmax,
toe/shoulder, spectral-overlap crosstalk, DIR coupler interimage) printed
onto a characterized print stock (Kodak 2383/2393 cinema print, Portra
Endura paper, a Fuji-type paper) with auto-calibrated printer lights — the
virtual lab times every print so mid-grey lands on target, then a small
per-look `trim` (printer points) is the colorist's hand.

The S-curve, the warm paper white, the cyan-leaning print black, highlight
desaturation and the hue twists all EMERGE from the stage composition.
See RESEARCH.md for sources (Kodak datasheets, LAD, agx-emulsion, Yedlin,
Melara, Mononodes; measured curve table in §3).

Print gammas carry a per-look `print_scale`: cinema print film is timed for
a dark surround + projector flare; on a display-referred sRGB pipeline the
equivalent appearance needs lower effective gamma (standard dim/dark
surround compensation).

The .xmp container is the byte-exact encoder verified importable in this
project's earlier generations (residual-from-identity uint16 32^3 table,
zlib + Adobe base85, MD5-keyed crs:Table_).
"""

import os
import struct
import zlib
import hashlib
import uuid as _uuid
import numpy as np

import filmchem as F

GRID = 32
HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(HERE, "profiles")
GROUP = "Terra Master"

# ------------------------------------------------------------------ stocks
# Per-channel gamma and Dmax-over-base from RESEARCH.md §3 (mask-subtracted,
# mid-curve gradients from datasheet curves / agx-emulsion digitizations).
# neg_e0 anchors mid-grey on the straight-line section; consumer stocks sit
# closer to their (earlier) shoulder. sens_overlap = spectral crosstalk
# (rg = red layer sees green light, gb = green layer sees blue light).

# DIR coupler inhibition (receiver row <- donor column), zero diagonal:
# off-diagonal terms from the spektrafilm matrix (RESEARCH.md §3); the
# diagonal self-inhibition is already inside the measured gammas.
DIR_BASE = np.array([
    [0.000, 0.154, 0.171],
    [0.355, 0.000, 0.225],
    [0.305, 0.358, 0.000],
])

def dirm(amount):
    return (DIR_BASE * amount).tolist()

STOCKS = {
    "portra400": dict(
        neg_gamma=[0.54, 0.50, 0.58], neg_range=[1.99, 1.80, 2.16],
        neg_toe=[0.18, 0.18, 0.18], neg_shoulder=[0.40, 0.40, 0.40],
        neg_e0=-1.45, sens_overlap=(0.10, 0.10),
    ),
    "ektar100": dict(
        neg_gamma=[0.60, 0.53, 0.60], neg_range=[1.89, 1.78, 2.27],
        neg_toe=[0.16, 0.16, 0.16], neg_shoulder=[0.38, 0.38, 0.38],
        neg_e0=-1.40, sens_overlap=(0.06, 0.07),
    ),
    "gold200": dict(
        neg_gamma=[0.54, 0.50, 0.58], neg_range=[1.63, 1.51, 1.69],
        neg_toe=[0.20, 0.20, 0.20], neg_shoulder=[0.50, 0.50, 0.50],
        neg_e0=-1.28, sens_overlap=(0.13, 0.13),   # consumer: earlier shoulder
    ),
    "v3_500t": dict(
        neg_gamma=[0.47, 0.41, 0.52], neg_range=[1.74, 1.64, 1.92],
        neg_toe=[0.17, 0.17, 0.17], neg_shoulder=[0.42, 0.42, 0.42],
        neg_e0=-1.55, sens_overlap=(0.11, 0.10),
    ),
    "v3_250d": dict(
        neg_gamma=[0.46, 0.45, 0.52], neg_range=[1.69, 1.78, 1.91],
        neg_toe=[0.17, 0.17, 0.17], neg_shoulder=[0.42, 0.42, 0.42],
        neg_e0=-1.55, sens_overlap=(0.10, 0.09),
    ),
    "pro400h": dict(
        neg_gamma=[0.48, 0.47, 0.59], neg_range=[1.58, 1.60, 2.13],
        neg_toe=[0.19, 0.19, 0.19], neg_shoulder=[0.45, 0.45, 0.45],
        neg_e0=-1.40, sens_overlap=(0.11, 0.12),
    ),
    # Velvia 100 as direct positive (reversal): density falls with exposure.
    # Datasheet gammas -1.74/-2.20/-1.88 are for projection in a dark room;
    # scaled for display-referred viewing, ratios preserved.
    "velvia100": dict(
        positive=True,
        neg_gamma=[-1.74 * 0.62, -2.20 * 0.62, -1.88 * 0.62],
        neg_range=[2.73, 3.57, 2.86],
        neg_toe=[0.14, 0.14, 0.14], neg_shoulder=[0.45, 0.45, 0.45],
        sens_overlap=(-0.05, -0.07),   # spectral sharpening: narrow-band layers
    ),
}

# ------------------------------------------------------------------ prints
# gamma / Dmax from RESEARCH.md §3; dmin blue-biased -> warm projected
# white; Dmax red-biased -> cyan-leaning black (2383 signature).

PRINTS = {
    "k2383": dict(
        print_gamma=[3.91, 2.88, 3.04], print_range=[3.80, 3.29, 3.02],
        print_toe=[0.10, 0.10, 0.10], print_shoulder=[0.35, 0.35, 0.35],
        print_dmin=[0.05, 0.06, 0.11],
    ),
    "k2393": dict(
        print_gamma=[4.35, 3.42, 3.83], print_range=[4.63, 4.48, 4.23],
        print_toe=[0.09, 0.09, 0.09], print_shoulder=[0.38, 0.38, 0.38],
        print_dmin=[0.05, 0.06, 0.10],
    ),
    "endura": dict(
        print_gamma=[2.74, 2.24, 2.26], print_range=[2.46, 2.07, 1.82],
        print_toe=[0.15, 0.15, 0.15], print_shoulder=[0.30, 0.30, 0.30],
        print_dmin=[0.07, 0.09, 0.13],
    ),
    # Fuji-type paper (Crystal Archive character): cooler white that leans
    # faintly green, gentler red contrast than Endura.
    "fuji_ca": dict(
        print_gamma=[2.52, 2.32, 2.16], print_range=[2.35, 2.15, 1.95],
        print_toe=[0.16, 0.16, 0.16], print_shoulder=[0.32, 0.32, 0.32],
        print_dmin=[0.10, 0.08, 0.10],
    ),
}

def balance_system_gamma(neg_g, print_g, keep):
    """Partially equalize per-channel system gamma (neg*print).

    The neg/print gamma tables come from independently normalized
    densitometry; composed raw they drift neutrals magenta toward white.
    A real stock/paper pair is engineered so grey tracks. `keep` is the
    fraction of the channel spread retained (the 2383 warm-highlight /
    cool-shadow split lives in that spread; 0 = fully neutral tracking).
    """
    neg_g = np.asarray(neg_g); print_g = np.asarray(print_g)
    sysg = np.abs(neg_g) * print_g
    m = sysg.mean()
    bal = m * (sysg / m) ** keep
    return (bal / np.abs(neg_g)).tolist()

def make_look(stock, print_stock=None, *, dir_amount=0.55, print_scale=1.0,
              mid_out=0.72, highlight_expand=1.6, shadow_expand=1.12,
              channel_keep=0.35, **over):
    """Assemble a filmchem parameter dict from a stock + print pairing.

    mid_out: display density above the projector-white floor that mid-grey
    prints to (0.72 -> linear 0.19 -> sRGB ~0.47). Per-channel targets are
    compensated for the print's dmin so the calibrated mid is neutral; the
    paper's warmth then lives where it belongs — in the whites (dmin floor)
    and blacks (Dmax skew) — and `trim` adds the authored cast.
    """
    p = dict(STOCKS[stock])
    p["dir_matrix"] = dirm(dir_amount)
    p["highlight_expand"] = highlight_expand
    p["shadow_expand"] = shadow_expand
    if p.get("positive"):
        dmin = np.asarray(over.pop("print_dmin", [0.04, 0.04, 0.05]), float)
        p["print_dmin"] = dmin.tolist()
        p["pos_mid_target"] = (mid_out + dmin.min() - dmin).clip(0.05).tolist()
        # same grey-tracking correction, applied to the reversal gammas
        g = np.abs(np.asarray(p["neg_gamma"]))
        m = g.mean()
        p["neg_gamma"] = (-(m * (g / m) ** channel_keep)).tolist()
    else:
        pr = dict(PRINTS[print_stock])
        pr["print_gamma"] = balance_system_gamma(
            p["neg_gamma"],
            (np.asarray(pr["print_gamma"]) * print_scale), channel_keep)
        p.update(pr)
        dmin = np.asarray(pr["print_dmin"])
        p["print_mid_target"] = (mid_out + dmin.min() - dmin).clip(0.05).tolist()
    p.update(over)
    return p

# ------------------------------------------------------------------- looks
#
# Same families and names as TERRA v2 so the two generations A/B cleanly in
# the Profile Browser; new group + "TerraM" display prefix. trim is printer
# points of log10 exposure per channel: negative R trim = less red density
# = warmer print.

LOOKS = [
    # ----- warm family -----
    dict(
        file="TerraM_01_Hearth.xmp", name="TerraM 01 — Hearth",
        desc="The warm anchor. Portra 400 printed warm on Endura paper: "
             "creamy golden highlights, soft paper white, skin first. "
             "True negative->print development, timed like a lab print.",
        params=make_look("portra400", "endura", dir_amount=0.55,
                         print_scale=0.95, mid_out=0.71,
                         trim=[-0.025, -0.014, 0.050]),
    ),
    dict(
        file="TerraM_02_Meridian.xmp", name="TerraM 02 — Meridian",
        desc="Golden-hour nostalgia. Gold 200 printed hot on Endura: amber "
             "light, sunny yellows, consumer-stock shoulder that blooms "
             "early. Unapologetic.",
        params=make_look("gold200", "endura", dir_amount=0.45,
                         print_scale=1.0, mid_out=0.73, ev_offset=0.05,
                         trim=[-0.045, -0.022, 0.082]),
    ),
    # ----- documentary family -----
    dict(
        file="TerraM_03_Field.xmp", name="TerraM 03 — Field",
        desc="Documentary cinema in daylight. Vision3 250D through a Kodak "
             "2383 print: honest color, firm blacks, the quiet teal-shadow / "
             "warm-highlight split of a release print.",
        params=make_look("v3_250d", "k2383", dir_amount=0.45,
                         print_scale=0.72, mid_out=0.72,
                         trim=[-0.006, -0.005, 0.014]),
    ),
    dict(
        file="TerraM_04_Glasshouse.xmp", name="TerraM 04 — Glasshouse",
        desc="Cool pastel air. Pro 400H overexposed two-thirds of a stop and "
             "printed down on Fuji-type paper: lifted luminous shadows, mint "
             "greens, gentle magenta skin. High-key.",
        params=make_look("pro400h", "fuji_ca", dir_amount=0.50,
                         print_scale=0.74, mid_out=0.75, ev_offset=0.45,
                         trim=[0.024, -0.010, -0.034]),
    ),
    # ----- cinematic family -----
    dict(
        file="TerraM_05_Harbor.xmp", name="TerraM 05 — Harbor",
        desc="Night cinema. Vision3 500T through 2383: tungsten-warm "
             "highlights timed against the print's cyan-leaning black. For "
             "the city after dark and moody daylight.",
        params=make_look("v3_500t", "k2383", dir_amount=0.60,
                         print_scale=0.78, mid_out=0.73,
                         wb=[0.965, 1.0, 1.055],
                         trim=[-0.040, -0.012, 0.055]),
    ),
    dict(
        file="TerraM_06_Ember.xmp", name="TerraM 06 — Ember",
        desc="Dense and timeless. Ektar 100 through high-contrast 2393 "
             "print film: deep blacks, rich glowing reds, painterly weight.",
        params=make_look("ektar100", "k2393", dir_amount=0.70,
                         print_scale=0.66, mid_out=0.755,
                         trim=[-0.015, -0.006, 0.018]),
    ),
    # ----- vivid family -----
    dict(
        file="TerraM_07_Reef.xmp", name="TerraM 07 — Reef",
        desc="Vivid and clean. Velvia 100 as a direct positive — the "
             "steepest curves in the set, deep blue skies, clear water, "
             "crisp reds. No print stage: the slide is the look.",
        params=make_look("velvia100", dir_amount=0.50, mid_out=0.72,
                         highlight_expand=1.15, shadow_expand=1.03,
                         trim=[0.000, -0.030, 0.000]),
    ),
    dict(
        file="TerraM_08_Slate.xmp", name="TerraM 08 — Slate",
        desc="Silver and severe. Vision3 250D printed on 2383 with the "
             "bleach skipped: retained silver drains the color and stacks "
             "density. For hard light, concrete, winter.",
        params=make_look("v3_250d", "k2383", dir_amount=0.45,
                         print_scale=1.00, mid_out=0.78,
                         print_dmin=[0.050, 0.055, 0.065],
                         highlight_expand=1.35,
                         silver_retention=0.85,
                         trim=[0.014, 0.000, -0.012]),
    ),
    # ----- monochrome family -----
    dict(
        file="TerraM_09_Gravure.xmp", name="TerraM 09 — Gravure",
        desc="Punchy monochrome. Tri-X-type negative (short toe, straight "
             "climb) on grade-3 paper with a warm paper white. Street.",
        params=dict(
            mono=True, mono_mix=[0.36, 0.50, 0.14],
            highlight_expand=1.30, shadow_expand=1.10,
            neg_gamma=0.62, neg_range=2.20, neg_toe=0.12, neg_shoulder=0.40,
            neg_e0=-1.35,
            print_gamma=2.80, print_range=2.10, print_toe=0.12,
            print_shoulder=0.28, print_mid_target=0.72,
            paper_dmin=[0.05, 0.06, 0.09], toner_skew=[0.97, 1.00, 1.045],
        ),
    ),
    dict(
        file="TerraM_10_Vellum.xmp", name="TerraM 10 — Vellum",
        desc="Calm monochrome. Long-toe fine-grain negative on soft grade-2 "
             "paper, selenium-cooled. Portraits and quiet scenes.",
        params=dict(
            mono=True, mono_mix=[0.24, 0.58, 0.18],
            highlight_expand=1.45, shadow_expand=1.05,
            neg_gamma=0.55, neg_range=2.30, neg_toe=0.22, neg_shoulder=0.50,
            neg_e0=-1.50,
            print_gamma=2.25, print_range=1.90, print_toe=0.16,
            print_shoulder=0.32, print_mid_target=0.70,
            paper_dmin=[0.075, 0.068, 0.062], toner_skew=[1.035, 1.00, 0.97],
        ),
    ),
]

# ------------------------------------------------- LUT build + Adobe encode
# Encoder verified importable in Lightroom Classic (project v1/v2) — reused
# byte-exact: residual-from-identity uint16, <4I header, <3I+<2d footer,
# zlib with raw-size prefix, Adobe base85, MD5-keyed table attribute.

def build_lut(look, grid=GRID):
    axis = np.linspace(0.0, 1.0, grid)
    b, g, r = np.meshgrid(axis, axis, axis, indexing="ij")
    rgb = np.stack([r.ravel(), g.ravel(), b.ravel()], axis=1)  # r fastest
    return F.process(rgb, look["params"])

K_ENCODE = ("0123456789abcdefghijklmnopqrstuvwxyz"
            "ABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?`'|()[]{}@%$#")

def encode_base85(data: bytes) -> str:
    padded = data + b"\x00\x00\x00"
    out = []
    remaining = len(data)
    for i in range(0, len(data), 4):
        x = struct.unpack("<I", padded[i:i + 4])[0]
        for j in range(5):
            out.append(K_ENCODE[x % 85])
            x //= 85
            if j > 0:
                remaining -= 1
                if remaining == 0:
                    break
    return "".join(out)

def build_table_block(samples, size):
    nop = [(i * 0xFFFF + (size // 2)) // (size - 1) for i in range(size)]
    block = bytearray()
    block.extend(struct.pack("<4I", 1, 1, 3, size))
    sample_bytes = bytearray(size ** 3 * 6)
    for bi in range(size):
        for gi in range(size):
            for ri in range(size):
                cube_idx = ri + gi * size + bi * size * size
                rv, gv, bv = samples[cube_idx]
                out_idx = (ri * size * size + gi * size + bi) * 6
                tr = (int(round(rv * 65535)) - nop[ri]) & 0xFFFF
                tg = (int(round(gv * 65535)) - nop[gi]) & 0xFFFF
                tb = (int(round(bv * 65535)) - nop[bi]) & 0xFFFF
                struct.pack_into("<HHH", sample_bytes, out_idx, tr, tg, tb)
    block.extend(sample_bytes)
    block.extend(struct.pack("<3I", 0, 1, 0))
    block.extend(struct.pack("<2d", 0.0, 2.0))
    return bytes(block)

XMP_TEMPLATE = '''<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Adobe XMP Core 7.0">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"
   crs:PresetType="Look"
   crs:Cluster=""
   crs:UUID="{uuid}"
   crs:SupportsAmount="True"
   crs:SupportsColor="True"
   crs:SupportsMonochrome="True"
   crs:SupportsHighDynamicRange="True"
   crs:SupportsNormalDynamicRange="True"
   crs:SupportsSceneReferred="True"
   crs:SupportsOutputReferred="True"
   crs:RequiresRGBTables="False"
   crs:CameraModelRestriction=""
   crs:Copyright=""
   crs:ContactInfo=""
   crs:Version="14.3"
   crs:ProcessVersion="11.0"
   crs:ConvertToGrayscale="False"
   crs:RGBTable="{md5}"
   crs:Table_{md5}="{table}"
   crs:HasSettings="True">
   <crs:Name>
    <rdf:Alt>
     <rdf:li xml:lang="x-default">{name}</rdf:li>
    </rdf:Alt>
   </crs:Name>
   <crs:ShortName>
    <rdf:Alt>
     <rdf:li xml:lang="x-default"/>
    </rdf:Alt>
   </crs:ShortName>
   <crs:SortName>
    <rdf:Alt>
     <rdf:li xml:lang="x-default"/>
    </rdf:Alt>
   </crs:SortName>
   <crs:Group>
    <rdf:Alt>
     <rdf:li xml:lang="x-default">{group}</rdf:li>
    </rdf:Alt>
   </crs:Group>
   <crs:Description>
    <rdf:Alt>
     <rdf:li xml:lang="x-default">{desc}</rdf:li>
    </rdf:Alt>
   </crs:Description>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
'''

def xml_escape(s):
    return (s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
             .replace('"', "&quot;"))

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
    print(f"TERRA MASTER — developing {len(LOOKS)} looks at {GRID}^3\n")
    for lk in LOOKS:
        path = write_profile(lk)
        print(f"  ✓ {os.path.basename(path)}")
    print(f"\nDone -> {OUT_DIR}")

if __name__ == "__main__":
    main()
