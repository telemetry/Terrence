#!/usr/bin/env python3
"""Numerical acceptance tests for the TERRA MASTER engine.

Run BEFORE baking LUTs. For every look:
  - neutral ramp: finite, monotonic (non-decreasing luma), mid-grey near
    mid, white high with at-most-slight paper warmth, black deep not 0
  - full 17^3 probe: finite, in range
  - skin patch stays in the skin hue range
  - saturation report on primary swatches (is the look actually present?)
"""

import numpy as np
import filmchem as F
from generate_master import LOOKS

def luma(a):
    return a @ np.array([0.2126, 0.7152, 0.0722])

def hue_deg(rgb):
    r, g, b = rgb
    mx, mn = max(rgb), min(rgb)
    if mx - mn < 1e-9:
        return 0.0
    if mx == r:
        h = ((g - b) / (mx - mn)) % 6
    elif mx == g:
        h = (b - r) / (mx - mn) + 2
    else:
        h = (r - g) / (mx - mn) + 4
    return h * 60

def sat(rgb):
    mx, mn = max(rgb), min(rgb)
    return 0.0 if mx < 1e-9 else (mx - mn) / mx

def main():
    ramp = np.linspace(0, 1, 101)
    ramp_rgb = np.stack([ramp] * 3, axis=1)

    ax = np.linspace(0, 1, 17)
    rr, gg, bb = np.meshgrid(ax, ax, ax, indexing="ij")
    cube = np.stack([rr.ravel(), gg.ravel(), bb.ravel()], axis=1)

    skin = np.array([[0.78, 0.60, 0.50],    # fair skin, encoded sRGB
                     [0.62, 0.44, 0.34],    # medium
                     [0.45, 0.31, 0.24]])   # deep
    swatches = {
        "red":    [0.75, 0.15, 0.12],
        "green":  [0.15, 0.55, 0.20],
        "blue":   [0.15, 0.30, 0.75],
        "yellow": [0.88, 0.78, 0.15],
        "sky":    [0.55, 0.70, 0.88],
    }

    failures = []
    for lk in LOOKS:
        p = lk["params"]
        name = lk["name"]
        out = F.process(ramp_rgb, p)
        oc = F.process(cube, p)

        ok = True
        msgs = []

        if not (np.isfinite(out).all() and np.isfinite(oc).all()):
            ok = False; msgs.append("NON-FINITE OUTPUT")
        if oc.min() < -1e-9 or oc.max() > 1 + 1e-9:
            ok = False; msgs.append(f"range [{oc.min():.3f},{oc.max():.3f}]")

        L = luma(out)
        dL = np.diff(L)
        if dL.min() < -1e-6:
            ok = False
            msgs.append(f"non-monotonic ramp (min dL {dL.min():.5f} @ {np.argmin(dL)})")

        mid = out[46]     # encoded 0.46 ~ linear 0.18
        white = out[100]
        black = out[0]
        mid_l = luma(mid)
        if not (0.38 <= mid_l <= 0.56):
            ok = False; msgs.append(f"mid-grey luma {mid_l:.3f}")
        if luma(white) < 0.88:
            ok = False; msgs.append(f"white luma {luma(white):.3f}")
        if not p.get("mono") and not p.get("positive"):
            # paper white may lean warm, or faintly cool if authored that
            # way, but never strongly blue
            if white[2] > white[0] + 0.04:
                ok = False; msgs.append(f"white leans blue {white}")
        if luma(black) > 0.16:
            ok = False; msgs.append(f"black luma {luma(black):.3f} too lifted")

        skin_out = F.process(skin, p)
        if not p.get("mono"):
            for si, srow in enumerate(skin_out):
                h = hue_deg(srow)
                # hue only means something with some chroma behind it
                if sat(srow) >= 0.18 and not (8 <= h <= 55):
                    ok = False
                    msgs.append(f"skin{si} hue {h:.0f}deg {np.round(srow,3)}")
            if luma(skin_out[0]) > 0.88:
                ok = False
                msgs.append(f"fair skin blown {np.round(skin_out[0],3)}")

        sw_in = np.array(list(swatches.values()))
        sw_out = F.process(sw_in, p)
        sat_in = np.mean([sat(s) for s in sw_in])
        sat_out = np.mean([sat(s) for s in sw_out])

        status = "OK  " if ok else "FAIL"
        print(f"[{status}] {name}")
        print(f"       mid {np.round(mid,3)} (L={mid_l:.3f})  "
              f"white {np.round(white,3)}  black {np.round(black,3)}")
        print(f"       swatch sat in->out {sat_in:.2f}->{sat_out:.2f}   "
              f"skin hue {[f'{hue_deg(s):.0f}' for s in skin_out]}")
        for m in msgs:
            print(f"       !! {m}")
        if not ok:
            failures.append(name)

    print()
    if failures:
        print("FAILURES:", ", ".join(failures))
        raise SystemExit(1)
    print("All looks pass numeric acceptance.")

if __name__ == "__main__":
    main()
