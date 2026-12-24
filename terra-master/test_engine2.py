#!/usr/bin/env python3
"""Numeric acceptance for the spectral TERRA MASTER looks — run BEFORE baking.

Checks per look: finiteness/range, monotone neutral luma, mid-grey placement,
paper white reached, blacks deep but not clipped-flat, skin stays in the
warm hue corridor and fair skin is not blown.
"""
import colorsys
import numpy as np
from generate_master2 import LOOKS, process_look

LUMA = np.array([0.2126, 0.7152, 0.0722])

def run():
    failures = []
    for lk in LOOKS:
        name = lk["name"]
        ramp_in = np.linspace(0, 1, 33)
        ramp = process_look(np.stack([ramp_in]*3, 1), lk)
        probes = np.array([
            [0.459, 0.459, 0.459],   # 18% grey (encoded)
            [1.0, 1.0, 1.0],         # white
            [0.0, 0.0, 0.0],         # black
            [0.95, 0.76, 0.65],      # fair skin
            [0.72, 0.52, 0.42],      # mid skin
            [0.45, 0.30, 0.24],      # deep skin
        ])
        out = process_look(probes, lk)
        mid, white, black, skin_f, skin_m, skin_d = out
        err = []

        if not np.isfinite(ramp).all() or not np.isfinite(out).all():
            err.append("non-finite output")
        if ramp.min() < -1e-6 or ramp.max() > 1 + 1e-6:
            err.append("out of range")
        y = ramp @ LUMA
        if np.any(np.diff(y) < -1e-4):
            err.append(f"non-monotone luma (min diff {np.diff(y).min():.5f})")

        ym = float(mid @ LUMA)
        if not (0.38 <= ym <= 0.60):
            err.append(f"mid-grey luma {ym:.3f} outside [0.38,0.60]")
        yw = float(white @ LUMA)
        if yw < 0.88:
            err.append(f"white luma {yw:.3f} < 0.88")
        yb = float(black @ LUMA)
        if yb > 0.16:
            err.append(f"black luma {yb:.3f} > 0.16")

        mono = lk["file"] in ("TerraM_09_Gravure.xmp", "TerraM_10_Vellum.xmp")
        if not mono:
            for label, s in (("fair", skin_f), ("mid", skin_m), ("deep", skin_d)):
                h, l, sat = colorsys.rgb_to_hls(*np.clip(s, 0, 1))
                hue = (h * 360) % 360
                if sat >= 0.18 and not (5 <= hue <= 55):
                    err.append(f"{label} skin hue {hue:.0f}deg outside [5,55]")
            if float(skin_f @ LUMA) > 0.90:
                err.append(f"fair skin luma {float(skin_f @ LUMA):.3f} blown")

        status = "PASS" if not err else "FAIL"
        print(f"{status}  {name}")
        print(f"      mid {ym:.3f}  white {np.round(white,3)}  black {np.round(black,3)}")
        if not mono:
            print(f"      skin mid -> {np.round(skin_m,3)}")
        for e in err:
            print(f"      !! {e}")
        if err:
            failures.append((name, err))
    print()
    if failures:
        print(f"{len(failures)} look(s) failed")
        raise SystemExit(1)
    print("all looks pass")

if __name__ == "__main__":
    run()
