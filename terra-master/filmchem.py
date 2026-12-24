#!/usr/bin/env python3
"""
TERRA MASTER — photochemical film engine.

This is not a preset engine: it simulates the two-stage negative->print
photochemical system the industry's reference emulations use (Yedlin's
display-prep analysis, Juan Melara's Cineon->2383 PFE chain, Mononodes'
density-domain grading, Filmbox/Dehancer's profiled stages):

  scene linear
    -> per-layer spectral exposure (sensitivity overlap crosstalk)
    -> log exposure (relative to mid-grey anchor)
    -> NEGATIVE: per-layer H&D characteristic curve in density space
       (gamma ~0.5-0.65, soft toe, long shoulder)
    -> DIR coupler interimage: development in one layer inhibits dye in
       the others (signed, density-dependent) -> film saturation & hue paths
    -> PRINT EXPOSURE: printer lights (lab timing) minus negative density
    -> PRINT: per-layer H&D curve (gamma ~2.4-3.2, deep toe to Dmax ~3.5-4,
       Dmin with blue-biased floor -> warm paper white; Dmax R-biased ->
       cool cyan-leaning black)
    -> transmittance 10^-D, projector white normalization
    -> display sRGB

The film "S-curve", highlight desaturation to paper white, shadow
convergence to print black, and the famous hue twists all EMERGE from the
composition of the stages — nothing here draws a look by hand.

Printer lights are auto-calibrated per stock so mid-grey prints to a target
density: the virtual lab, like a real one, times each print. A separate
per-look `trim` then applies creative print timing (the colorist's hand).
"""

import numpy as np

REC709 = np.array([0.2126, 0.7152, 0.0722])
MID_GREY = 0.18
EPS = 1e-6

# ----------------------------------------------------------------- helpers

def srgb_to_linear(c):
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)

def linear_to_srgb(c):
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * (c ** (1 / 2.4)) - 0.055)

def softplus(x, k):
    """Smooth max(x,0) with softness k (k->0 = hard)."""
    k = max(k, 1e-4)
    # numerically stable
    z = x / k
    out = np.where(z > 30, x, k * np.log1p(np.exp(np.clip(z, -30, 30))))
    return out

def hd_curve(logE, gamma, d_range, toe, shoulder, e0=0.0):
    """H&D characteristic curve in density space.

    Density above Dmin as a function of log exposure: a straight-line
    section of slope `gamma` rounded into a toe (softness `toe`) at D=0
    and a shoulder (softness `shoulder`) at D=d_range.
    """
    y = gamma * (logE - e0)
    y = softplus(y, toe)                              # toe at 0
    y = d_range - softplus(d_range - y, shoulder)     # shoulder at d_range
    return y

def hd_point(logE, gamma, d_range, toe, shoulder, e0=0.0):
    """hd_curve at a single scalar log exposure."""
    return float(hd_curve(np.asarray([logE], dtype=float),
                          gamma, d_range, toe, shoulder, e0)[0])

# ------------------------------------------------------------ film process

def sens_matrix(overlap_rg, overlap_gb, overlap_gr=None, overlap_bg=None):
    """Spectral sensitivity overlap: each layer sees a little of its
    neighbours' light. Rows are layers (R,G,B records), normalized."""
    orG = overlap_rg          # red layer sees green light
    ogR = overlap_gr if overlap_gr is not None else overlap_rg * 0.7
    ogB = overlap_gb          # green layer sees blue light
    obG = overlap_bg if overlap_bg is not None else overlap_gb * 0.8
    M = np.array([
        [1.0 - orG,        orG,        0.0],
        [ogR, 1.0 - ogR - ogB,         ogB],
        [0.0,             obG,  1.0 - obG],
    ])
    return M / M.sum(axis=1, keepdims=True)

def neg_e0(p):
    """Log-exposure anchor: where mid-grey sits on the H&D curve.

    A normally exposed negative puts mid-grey well up the straight-line
    section (density ~0.7-0.8 above base for a gamma-0.5 stock), not on the
    toe. e0 is the logE of the curve's zero-density intercept; more negative
    e0 = mid-grey higher on the curve = more shadow latitude."""
    e0 = p.get("neg_e0", -1.45)
    return np.broadcast_to(np.asarray(e0, dtype=float), (3,))

def mid_density(p):
    """Negative density of mid-grey per layer (no DIR shift at mid by design)."""
    g = np.asarray(p["neg_gamma"]); dr = np.asarray(p["neg_range"])
    e0 = neg_e0(p)
    return np.array([
        hd_point(0.0, g[i], dr[i],
                 p["neg_toe"][i], p["neg_shoulder"][i], e0[i])
        for i in range(3)])

def expand_scene(logE, p):
    """Undo display tone-mapping compression, approximately.

    The input is display-referred sRGB (Apple's HEIC pipeline has already
    squeezed several stops of real scene highlights into the top ~2.5 stops
    above mid-grey). A real negative sees the scene, not the display, so
    log exposure above mid-grey is smoothly re-expanded before development;
    without this the print toe (paper white) is never reached.
    """
    k = p.get("highlight_expand", 1.0)
    if k != 1.0:
        logE = logE + (k - 1.0) * softplus(logE, 0.18)
    ks = p.get("shadow_expand", 1.0)
    if ks != 1.0:
        logE = logE - (ks - 1.0) * softplus(-logE, 0.25)
    return logE

def develop_negative(lin, p):
    """Scene linear -> negative density above base (per layer)."""
    # exposure through layer sensitivities (first crosstalk site)
    M = sens_matrix(*p["sens_overlap"])
    E = np.clip(np.clip(lin, EPS, None) @ M.T, EPS, None)
    logE = np.log10(E / MID_GREY)                    # 0 at mid-grey
    logE = logE + p.get("ev_offset", 0.0) * 0.30103  # stops -> log10
    logE = expand_scene(logE, p)

    g = np.asarray(p["neg_gamma"])                   # per layer
    dr = np.asarray(p["neg_range"])
    e0 = neg_e0(p)
    D = np.stack([
        hd_curve(logE[:, i], g[i], dr[i],
                 p["neg_toe"][i], p["neg_shoulder"][i], e0[i])
        for i in range(3)], axis=1)

    # DIR coupler interimage (second crosstalk site): development of layer j
    # inhibits dye formation in layer i, relative to mid-grey development.
    # Applied to the CHROMATIC part of the deviation only: the datasheet
    # curves were measured with couplers active, so a neutral ramp must
    # reproduce them unchanged (agx-emulsion pre-distorts its stored curves
    # for the same reason).
    D_mid = mid_density(p)[None, :]
    k = np.asarray(p["dir_matrix"])                  # 3x3, zero diagonal
    dev = D - D_mid
    dev_c = dev - dev.mean(axis=1, keepdims=True)
    D = D - dev_c @ k.T

    # bleach bypass: retained silver adds neutral density that tracks total
    # development -> desaturated deviations, extended density range.
    sr = p.get("silver_retention", 0.0)
    if sr:
        dev = D - D_mid
        dm = dev.mean(axis=1, keepdims=True)
        dev = dev + sr * (dm - dev)          # silver is colorblind
        dev = dev * (1.0 + 0.35 * sr)        # silver stacks on the dye
        D = D_mid + dev
    return np.clip(D, 0.0, None)

def print_through(D_neg, p):
    """Negative density -> print density (per layer).

    Printer lights are solved so that mid-grey's negative density prints to
    the stock's target mid density; `trim` (in printer points of log10
    exposure) is the creative timing on top.
    """
    g = np.asarray(p["print_gamma"])
    dr = np.asarray(p["print_range"])
    # negative density of mid-grey (no DIR displacement at mid by design)
    D_mid = mid_density(p)
    # choose light L so print density at mid-grey = target_mid:
    # print logE_mid = L - D_mid must solve hd_print(logE) = target
    # straight-line solve then refine is overkill; invert numerically.
    target = np.asarray(p["print_mid_target"])
    L = np.zeros(3)
    for i in range(3):
        lo, hi = -3.0, 3.0
        for _ in range(60):
            mid = 0.5 * (lo + hi)
            d = hd_point(mid - D_mid[i], g[i], dr[i],
                         p["print_toe"][i], p["print_shoulder"][i])
            if d > target[i]:
                hi = mid     # too dense -> less exposure
            else:
                lo = mid
        L[i] = 0.5 * (lo + hi)
    L = L + np.asarray(p.get("trim", [0, 0, 0]))

    # negative is a negative: more scene light -> more neg density -> less
    # print exposure -> less print density -> brighter. Two inversions = positive.
    logE_print = L[None, :] - D_neg
    Dp = np.stack([
        hd_curve(logE_print[:, i], g[i], dr[i],
                 p["print_toe"][i], p["print_shoulder"][i])
        for i in range(3)], axis=1)
    return Dp + np.asarray(p["print_dmin"])[None, :]

def project(D_print, p):
    """Print density -> display linear, normalized to projector white."""
    T = 10.0 ** (-D_print)
    # normalize so an unexposed print (Dmin) maps near display white, but
    # keep the stock's channel imbalance (warm paper, cyan-leaning black)
    T_ref = 10.0 ** (-float(np.min(p["print_dmin"])))
    out = T / T_ref
    return np.clip(out, 0.0, 1.0)

def solve_e0_for_target(gamma, d_range, toe, shoulder, target):
    """Find e0 so that hd_curve(0, ...) == target (bisection)."""
    lo, hi = -6.0, 6.0
    for _ in range(80):
        mid = 0.5 * (lo + hi)
        d = hd_point(0.0, gamma, d_range, toe, shoulder, mid)
        # density falls as e0 rises when gamma>0, and rises when gamma<0
        if (d > target) == (gamma > 0):
            lo = mid
        else:
            hi = mid
    return 0.5 * (lo + hi)

def develop_positive(lin, p):
    """Reversal film: density falls with exposure (gamma < 0). The film IS
    the final display medium -- no print stage. Exposure is anchored so
    mid-grey develops to the stock's target mid density (like metering)."""
    M = sens_matrix(*p["sens_overlap"])
    E = np.clip(np.clip(lin, EPS, None) @ M.T, EPS, None)
    logE = np.log10(E / MID_GREY) + p.get("ev_offset", 0.0) * 0.30103
    logE = expand_scene(logE, p)

    g = np.asarray(p["neg_gamma"])                  # negative-valued
    dr = np.asarray(p["neg_range"])
    tgt = np.asarray(p["pos_mid_target"])
    e0 = np.array([solve_e0_for_target(g[i], dr[i], p["neg_toe"][i],
                                       p["neg_shoulder"][i], tgt[i])
                   for i in range(3)])
    D = np.stack([
        hd_curve(logE[:, i], g[i], dr[i],
                 p["neg_toe"][i], p["neg_shoulder"][i], e0[i])
        for i in range(3)], axis=1)

    # interimage on the reversal dyes, chromatic part only (see
    # develop_negative)
    k = np.asarray(p["dir_matrix"])
    dev = D - tgt[None, :]
    dev_c = dev - dev.mean(axis=1, keepdims=True)
    D = D - dev_c @ k.T
    return np.clip(D, 0.0, None)

def process_color(rgb_srgb, p):
    lin = srgb_to_linear(rgb_srgb)
    lin = lin * np.asarray(p.get("wb", [1.0, 1.0, 1.0]))   # shooting filtration
    if p.get("positive"):
        D = develop_positive(lin, p)
        D = D - np.asarray(p.get("trim", [0, 0, 0]))       # projection filtration
        D_prt = np.clip(D, 0.0, None) + np.asarray(p["print_dmin"])[None, :]
    else:
        D_neg = develop_negative(lin, p)
        D_prt = print_through(D_neg, p)
    out = project(D_prt, p)
    return linear_to_srgb(out)

def process_bw(rgb_srgb, p):
    """Single-layer negative -> paper print with toner color."""
    lin = srgb_to_linear(rgb_srgb)
    w = np.asarray(p["mono_mix"], dtype=float); w = w / w.sum()
    E = np.clip(lin @ w, EPS, None)
    logE = np.log10(E / MID_GREY) + p.get("ev_offset", 0.0) * 0.30103
    logE = expand_scene(logE, p)
    e0 = p.get("neg_e0", -1.45)
    Dn = hd_curve(logE, p["neg_gamma"], p["neg_range"],
                  p["neg_toe"], p["neg_shoulder"], e0)
    Dn_mid = hd_point(0.0, p["neg_gamma"], p["neg_range"],
                      p["neg_toe"], p["neg_shoulder"], e0)
    # solve paper light for target mid density
    lo, hi = -3.0, 3.0
    for _ in range(60):
        m = 0.5 * (lo + hi)
        d = hd_point(m - Dn_mid, p["print_gamma"], p["print_range"],
                     p["print_toe"], p["print_shoulder"])
        if d > p["print_mid_target"]:
            hi = m
        else:
            lo = m
    L = 0.5 * (lo + hi) + p.get("trim_bw", 0.0)
    Dp = hd_curve(L - Dn, p["print_gamma"], p["print_range"],
                  p["print_toe"], p["print_shoulder"])
    # paper color: per-channel Dmin (paper white tint) and Dmax skew (toner)
    dmin = np.asarray(p["paper_dmin"])
    dmax_skew = np.asarray(p["toner_skew"])     # scales density per channel
    D3 = Dp[:, None] * dmax_skew[None, :] + dmin[None, :]
    T = 10.0 ** (-D3)
    T_ref = 10.0 ** (-float(np.min(dmin)))
    return linear_to_srgb(np.clip(T / T_ref, 0, 1))

def process(rgb_srgb, look):
    if look.get("mono"):
        return process_bw(rgb_srgb, look)
    return process_color(rgb_srgb, look)
