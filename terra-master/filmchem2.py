#!/usr/bin/env python3
"""
TERRA MASTER spectral engine (v2) — full spectral negative->print simulation.

Where filmchem.py modeled the photochemical chain with parametric per-channel
curves, this engine runs the real thing, end to end in spectral space, using
measured data from the spektrafilm / agx-emulsion project (CC BY-SA 4.0,
(c) Andrea Volpato — see data/spektrafilm/SPEKTRAFILM_LICENSE.txt):

  display sRGB -> linear -> (inverse tone-map: intensity re-expansion)
    -> spectral upsampling (hanatos2025 irradiance LUT over xy chromaticity)
    -> exposure through the stock's MEASURED spectral log-sensitivities
       (81 bands, 380-780nm) -> log exposure, anchored at 18% grey
    -> DIR coupler inhibition in log-exposure space (spektrafilm matrix,
       curves pre-inverted so a neutral ramp reproduces the datasheet)
    -> development through the stock's DIGITIZED characteristic curves
    -> negative dye density SPECTRUM (measured dye absorptions + orange
       mask base density)
    -> enlarger: 3400K tungsten-halogen + Schott KG3 heat filter, through
       calibrated Y/M dichroic filters (the shipped lab neutral database,
       per neg/paper pair) + per-look trim shifts (the colorist's hand)
    -> print stock's measured spectral sensitivities -> print development
       through its digitized curves -> print dye spectra + paper/film base
    -> viewing illuminant, CIE 1931 observer -> XYZ (+ viewing glare)
    -> normalize to print white -> sRGB (CAT16), soft gamut compression

Direct-positive (reversal) stocks skip the print: the developed slide is
projected/viewed as-is. B&W looks keep the filmchem.py paper path.
"""

import json
import os

import numpy as np
from scipy.interpolate import RegularGridInterpolator
from scipy.special import erf

import colour

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data", "spektrafilm")

WL = np.arange(380.0, 781.0, 5.0)          # 81 bands, matches the data
CMFS = colour.MSDS_CMFS["CIE 1931 2 Degree Standard Observer"].copy().align(
    colour.SpectralShape(380, 780, 5))[:]
MID_GREY = 0.184
EPS = 1e-10

# ------------------------------------------------------------------- utils

def srgb_to_linear(c):
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)

def linear_to_srgb(c):
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * (c ** (1 / 2.4)) - 0.055)

def softplus(x, k):
    k = max(k, 1e-4)
    z = np.clip(x / k, -30, 30)
    return np.where(x / k > 30, x, k * np.log1p(np.exp(z)))

# -------------------------------------------------------------- illuminants

def _blackbody(temperature):
    wl_m = WL * 1e-9
    h, c, kb = 6.62607e-34, 2.99792e8, 1.380649e-23
    return (2 * h * c ** 2) / (wl_m ** 5 * (np.exp(h * c / (wl_m * kb * temperature)) - 1))

def _load_kg3():
    rows = np.loadtxt(os.path.join(DATA, "filters", "heat_absorbing", "schott", "KG3.csv"),
                      delimiter=",")
    return np.interp(WL, rows[:, 0], rows[:, 1])

_KG3 = None

def standard_illuminant(name):
    """Normalized SPD on WL (mean = 1), matching spektrafilm conventions."""
    global _KG3
    if name == "TH-KG3":
        if _KG3 is None:
            _KG3 = _load_kg3()
        sd = _blackbody(3400.0) * _KG3
    elif name == "K75P":
        sd = colour.SDS_LIGHT_SOURCES["Kinoton 75P"].copy().align(
            colour.SpectralShape(380, 780, 5)).values
    elif name == "T":   # spektrafilm: tungsten studio light
        sd = colour.SDS_LIGHT_SOURCES["Incandescent"].copy().align(
            colour.SpectralShape(380, 780, 5)).values
    elif name.startswith("BB"):
        sd = _blackbody(float(name[2:]))
    else:
        sd = colour.SDS_ILLUMINANTS[name].copy().align(
            colour.SpectralShape(380, 780, 5)).values
    return sd / sd.mean()

def illuminant_xy(name):
    sd = standard_illuminant(name)
    xyz = sd @ CMFS
    return xyz[:2] / xyz.sum()

# ------------------------------------------------------- dichroic enlarger

def _dichroic_filters(edges=(516, 500, 610, 607), transitions=(12, 8, 8, 8)):
    """spektrafilm 'custom' analytic C/M/Y dichroic transmittances."""
    f = np.zeros((WL.size, 3))
    f[:, 2] = erf((WL - edges[0]) / transitions[0])
    m = WL <= 550
    f[:, 1][m] = -erf((WL[m] - edges[1]) / transitions[1])
    f[:, 1][~m] = erf((WL[~m] - edges[2]) / transitions[2])
    f[:, 0] = -erf((WL - edges[3]) / transitions[3])
    return f / 2 + 0.5

_DICHROICS = _dichroic_filters()

def enlarger_light(cc_cmy):
    """TH-KG3 lamp through C/M/Y dichroics at Kodak CC values (100 = 1.0 D)."""
    light = standard_illuminant("TH-KG3")
    t = 10.0 ** (-np.asarray(cc_cmy, float) / 100.0)
    dimmed = 1.0 - (1.0 - _DICHROICS) * (1.0 - t[None, :])
    return light * dimmed.prod(axis=1)

_NEUTRAL_DB = None

def neutral_filters(print_name, stock_name):
    """Shipped lab calibration: Y/M dichroic values that print this negative
    neutral on this paper (spektrafilm neutral_print_filters.json)."""
    global _NEUTRAL_DB
    if _NEUTRAL_DB is None:
        with open(os.path.join(DATA, "filters", "neutral_print_filters.json")) as f:
            _NEUTRAL_DB = json.load(f)
    c, m, y = _NEUTRAL_DB[print_name]["TH-KG3"][stock_name]
    return np.array([c, m, y])

# ------------------------------------------------------------ profile data

_PROFILES = {}

class Profile:
    def __init__(self, name):
        with open(os.path.join(DATA, "profiles", name + ".json")) as f:
            j = json.load(f)
        self.name = name
        self.type = j["info"]["type"]                      # negative/positive/paper
        self.reference_illuminant = j["info"]["reference_illuminant"]
        self.viewing_illuminant = j["info"]["viewing_illuminant"]
        d = j["data"]
        self.log_sensitivity = np.nan_to_num(np.asarray(d["log_sensitivity"], float),
                                             nan=-10.0)
        self.sensitivity = 10.0 ** self.log_sensitivity
        self.sensitivity[np.asarray(d["log_sensitivity"], float) !=
                         np.asarray(d["log_sensitivity"], float)] = 0.0
        self.channel_density = np.asarray(d["channel_density"], float)   # (81,3)
        self.channel_density = np.nan_to_num(self.channel_density)
        self.base_density = np.nan_to_num(np.asarray(d["base_density"], float))
        self.log_exposure = np.asarray(d["log_exposure"], float)         # (256,)
        self.density_curves = np.asarray(d["density_curves"], float)     # (256,3)

def profile(name):
    if name not in _PROFILES:
        _PROFILES[name] = Profile(name)
    return _PROFILES[name]

# ------------------------------------------------------ spectral upsampling

_SPECTRA_LUT = None
_SPECTRA_INTERP = None

def _spectra_interp():
    global _SPECTRA_LUT, _SPECTRA_INTERP
    if _SPECTRA_INTERP is None:
        _SPECTRA_LUT = np.double(np.load(
            os.path.join(DATA, "luts", "irradiance_xy_tc.npy")))
        v = np.linspace(0, 1, _SPECTRA_LUT.shape[0])
        # linear, not cubic: cubic overshoot near the gamut rim produces
        # non-monotone spectra -> density reversals in the baked cube
        _SPECTRA_INTERP = RegularGridInterpolator(
            (v, v), _SPECTRA_LUT, method="linear", bounds_error=False, fill_value=None)
    return _SPECTRA_INTERP

def _tri2quad(xy):
    tx, ty = xy[..., 0], xy[..., 1]
    y = ty / np.fmax(1.0 - tx, 1e-10)
    x = (1.0 - tx) ** 2
    return np.stack([np.clip(x, 0, 1), np.clip(y, 0, 1)], axis=-1)

def rgb_linear_to_spectra(lin, reference_illuminant):
    """Linear sRGB -> irradiance spectra (hanatos2025 LUT), CAT16-adapted to
    the film's reference illuminant. Returns (N, 81)."""
    illu_xy = illuminant_xy(reference_illuminant)
    xyz = colour.RGB_to_XYZ(lin, "sRGB", apply_cctf_decoding=False,
                            illuminant=illu_xy,
                            chromatic_adaptation_transform="CAT16")
    b = np.fmax(np.nan_to_num(xyz.sum(axis=-1)), 0.0)
    xy = xyz[..., :2] / np.fmax(b[..., None], 1e-10)
    tc = _tri2quad(xy)
    spectra = _spectra_interp()(tc)
    return np.fmax(spectra, 0.0) * b[..., None]

# ------------------------------------------------------------- development

def interp_density(log_raw, log_exposure, curves):
    """Per-channel interpolation of characteristic curves."""
    out = np.empty_like(log_raw)
    for i in range(3):
        c = curves[:, i]
        valid = np.isfinite(c)
        out[:, i] = np.interp(log_raw[:, i], log_exposure[valid], c[valid])
    return out

# spektrafilm DIR coupler matrix (donor row -> receiver column).
# Positive (reversal) film uses a much smaller matrix: inhibition acts on the
# first-development silver, whose densities run ~3x higher (spektrafilm's
# Velvia-specific values).
def dir_matrix(amount=1.0, positive=False):
    if positive:
        samelayer, r_to_gb = (0.108, 0.072, 0.054), (0.108, 0.054)
        g_to_rb, b_to_rg = (0.072, 0.054), (0.054, 0.054)
    else:
        samelayer, r_to_gb = (0.341, 0.324, 0.273), (0.355, 0.305)
        g_to_rb, b_to_rg = (0.154, 0.358), (0.171, 0.225)
    M = np.diag(samelayer).astype(float)
    M[0, 1], M[0, 2] = r_to_gb
    M[1, 0], M[1, 2] = g_to_rb
    M[2, 0], M[2, 1] = b_to_rg
    return M * amount

def curves_before_dir(curves, log_exposure, M, positive=False):
    """Pre-invert the stored curves so a neutral ramp reproduces them
    after coupler inhibition (spektrafilm convention)."""
    if positive:
        silver = np.nanmax(curves, axis=0) - curves
    else:
        silver = curves.copy()
    shift = silver @ M               # (256,3): logE shift per channel
    le0 = log_exposure[:, None] - shift
    out = np.zeros_like(curves)
    for i in range(3):
        if positive:
            out[:, i] = -np.interp(log_exposure, le0[:, i], -curves[:, i])
        else:
            out[:, i] = np.interp(log_exposure, le0[:, i], curves[:, i])
    return out

def develop(log_raw, prof, M_dir, positive=False):
    """log exposure -> dye density (cmy), with DIR coupler inhibition."""
    curves = prof.density_curves - np.nanmin(prof.density_curves, axis=0)
    if M_dir is None or not np.any(M_dir):
        return interp_density(log_raw, prof.log_exposure, curves)
    density = interp_density(log_raw, prof.log_exposure, curves)
    dmax = np.nanmax(curves, axis=0)
    silver = (dmax[None, :] - density) if positive else density
    correction = silver @ M_dir
    curves0 = curves_before_dir(curves, prof.log_exposure, M_dir, positive)
    return interp_density(log_raw - correction, prof.log_exposure, curves0)

# ------------------------------------------------------------ full process

def expand_scene(lin, p):
    """Intensity-only inverse tone-map: re-expand what the phone's display
    rendering compressed, so the negative sees scene-like contrast."""
    k = p.get("highlight_expand", 1.0)
    ks = p.get("shadow_expand", 1.0)
    if k == 1.0 and ks == 1.0:
        return lin
    Y = np.fmax(lin @ np.array([0.2126, 0.7152, 0.0722]), EPS)
    le = np.log10(Y / MID_GREY)
    le2 = le + (k - 1.0) * softplus(le, 0.18) - (ks - 1.0) * softplus(-le, 0.25)
    return lin * (10.0 ** (le2 - le))[:, None]

def _expose_film(lin, stock, p):
    """Linear display RGB (scene proxy) -> film log exposure, mid-grey at 0."""
    spectra = rgb_linear_to_spectra(lin, stock.reference_illuminant)
    raw = spectra @ stock.sensitivity
    mid_spec = rgb_linear_to_spectra(np.full((1, 3), MID_GREY),
                                     stock.reference_illuminant)
    raw_mid = (mid_spec @ stock.sensitivity)[0]
    raw = raw / np.fmax(raw_mid, EPS)[None, :]
    raw = raw * 2.0 ** p.get("ev_offset", 0.0)
    return np.log10(_soft_floor(raw)), raw_mid

_BALANCE_CACHE = {}

def solve_print_balance(stock, prnt, p, target=0.184):
    """The virtual lab times the print: iterate the M/Y dichroic filters and
    the exposure until the mid-grey negative VIEWS as a neutral patch at
    `target` of paper white. (Like Kodak's LAD practice, but closing the
    loop through the full spectral chain.) The shipped spektrafilm neutral
    database seeds the search."""
    key = (stock.name, prnt.name, round(p.get("ev_offset", 0.0), 4),
           round(p.get("dir_amount", 1.0), 4), round(target, 4))
    if key in _BALANCE_CACHE:
        return _BALANCE_CACHE[key]

    mid_lin = np.full((1, 3), MID_GREY)
    log_raw_mid, _ = _expose_film(mid_lin, stock, p)
    dens_mid = develop(log_raw_mid, stock, p["_M_dir"])
    D_mid = dens_mid @ stock.channel_density.T + stock.base_density[None, :]
    T_mid = 10.0 ** (-D_mid)

    try:
        cc = neutral_filters(prnt.name, stock.name).copy()
    except KeyError:
        cc = np.array([0.0, 55.0, 55.0])
    ev = 0.0
    for _ in range(25):
        light = enlarger_light(cc)
        raw = (T_mid * light[None, :]) @ prnt.sensitivity * 2.0 ** ev
        dp = interp_density(np.log10(np.fmax(raw, EPS)),
                            prnt.log_exposure, prnt.density_curves)
        out = np.fmax(_view(dp, prnt), 1e-5)[0]
        r, g, b = out
        y = 0.2126 * r + 0.7152 * g + 0.0722 * b
        # more M filtration -> more green light removed -> less magenta dye
        # -> greener print; same logic for Y and blue
        cc[1] = np.clip(cc[1] - 22.0 * np.log10(g / r), 0.0, 170.0)
        cc[2] = np.clip(cc[2] - 22.0 * np.log10(b / r), 0.0, 170.0)
        # negative-working paper: MORE exposure prints DARKER
        ev += np.log10(y / target) / 2.4 / 0.30103
        if abs(np.log10(g / r)) < 2e-4 and abs(np.log10(b / r)) < 2e-4 \
                and abs(np.log10(y / target)) < 2e-3:
            break
    _BALANCE_CACHE[key] = (cc, ev)
    return cc, ev

def _soft_floor(raw, f=1e-4):
    """Smooth exposure floor: identity for raw >> f, approaches f near zero.
    Replaces a hard epsilon clamp (whose kink reads as banding at the
    gamut rim once a steep print curve amplifies it)."""
    r = np.fmax(raw, 0.0)
    return r + f * np.exp(-r / f)

def _neg_to_print_lograw(density_cmy, stock, prnt, p, cc, ev):
    light = enlarger_light(cc)
    D_spec = density_cmy @ stock.channel_density.T + stock.base_density[None, :]
    raw = (10.0 ** (-D_spec) * light[None, :]) @ prnt.sensitivity
    raw = raw * 2.0 ** (ev + p.get("print_exposure_ev", 0.0))
    return np.log10(_soft_floor(raw))

def solve_print_gamma(stock, prnt, p, keep=0.12):
    """Two-point timing. The mid-grey solve anchors one point; this balances
    a diffuse WHITE patch by scaling each channel's print log-exposure swing
    around the mid anchor (the per-channel contrast a scanner/timer applies,
    and what emulsion designers bake in by matching print gammas to their
    negatives — our digitized curve pairs don't match perfectly, and the
    negative dyes leak spectrally, so the correction belongs in log exposure).
    `keep` retains that fraction of the pairing's own highlight split
    (2383's warm highlights are part of the look)."""
    key = ("pgamma", stock.name, prnt.name, round(p.get("ev_offset", 0.0), 4),
           round(p.get("dir_amount", 1.0), 4),
           round(p.get("highlight_expand", 1.0), 4),
           round(p.get("shadow_expand", 1.0), 4),
           round(p.get("print_mid_target", 0.184), 4), round(keep, 4))
    if key in _BALANCE_CACHE:
        return _BALANCE_CACHE[key]

    cc, ev = solve_print_balance(stock, prnt, p,
                                 target=p.get("print_mid_target", 0.184))
    white_lin = expand_scene(np.full((1, 3), 1.0), p)
    mid_lr, _ = _expose_film(np.full((1, 3), MID_GREY), stock, p)
    wht_lr, _ = _expose_film(white_lin, stock, p)
    d_mid = develop(mid_lr, stock, p["_M_dir"])
    d_wht = develop(wht_lr, stock, p["_M_dir"])
    lr_mid = _neg_to_print_lograw(d_mid, stock, prnt, p, cc, ev)
    lr_wht = _neg_to_print_lograw(d_wht, stock, prnt, p, cc, ev)

    gain = np.ones(3)
    for _ in range(25):
        lr = lr_mid + (lr_wht - lr_mid) * gain[None, :]
        dp = interp_density(lr, prnt.log_exposure, prnt.density_curves)
        out = np.fmax(_view(dp, prnt), 1e-5)[0]
        ratio = np.log10(out / out.max())
        if np.abs(ratio).max() < 1e-3:
            break
        # channel too dark at white -> stretch its print exposure swing
        # (more negative lr at white -> less print dye -> brighter)
        gain = gain - 1.2 * ratio
    gain = gain ** (1.0 - keep)
    _BALANCE_CACHE[key] = (gain, lr_mid)
    return gain, lr_mid

def _print_through(density_cmy, stock, prnt, p):
    """Negative dye densities -> print dye densities through the enlarger."""
    cc, ev = solve_print_balance(stock, prnt, p,
                                 target=p.get("print_mid_target", 0.184))
    trim = np.asarray(p.get("trim_cc", [0.0, 0.0, 0.0]), float)  # C,M,Y shifts
    cc = np.clip(cc + trim, 0.0, 170.0)

    log_raw_print = _neg_to_print_lograw(density_cmy, stock, prnt, p, cc, ev)

    keep = p.get("gamma_keep", 0.12)
    gain, lr_mid = solve_print_gamma(stock, prnt, p, keep=min(keep, 0.9999))
    if keep < 1.0:
        log_raw_print = lr_mid + (log_raw_print - lr_mid) * gain[None, :]

    # shadow dodge: the printer holds back deep-shadow exposure so it stays
    # on the paper's working range instead of pinning at Dmax (what a lab
    # does by dodging, and what print stocks' long shoulders do in reality
    # more gently than our digitized curves). Reinhard knee on the dark
    # side of the mid anchor; asymptote = knee + 1/dodge.
    dodge = p.get("shadow_dodge", 0.0)
    if dodge:
        d = log_raw_print - lr_mid          # >0 = darker than mid on print
        knee = 0.18
        x = np.fmax(d - knee, 0.0)
        log_raw_print = lr_mid + np.where(
            d > knee, knee + x / (1.0 + dodge * x), d)

    return develop(log_raw_print, prnt, None)   # print stocks: no DIR couplers

def _view(density_cmy, medium, glare_percent=0.0):
    """Developed medium -> display linear sRGB under its viewing illuminant."""
    D_spec = density_cmy @ medium.channel_density.T + medium.base_density[None, :]
    illu = standard_illuminant(medium.viewing_illuminant)
    light = 10.0 ** (-D_spec) * illu[None, :]
    norm = (illu * CMFS[:, 1]).sum()
    xyz = light @ CMFS / norm
    illu_xyz = illu @ CMFS / norm
    if glare_percent > 0:
        xyz = xyz + (glare_percent / 100.0) * illu_xyz[None, :]
    # normalize to the medium's unexposed white (Dmin patch)
    D_white = np.zeros((1, 3)) @ medium.channel_density.T + medium.base_density[None, :]
    white_xyz = (10.0 ** (-D_white) * illu[None, :]) @ CMFS / norm
    white_xyz = white_xyz + (glare_percent / 100.0) * illu_xyz[None, :]
    xyz = xyz / white_xyz[0, 1]
    rgb = colour.XYZ_to_RGB(xyz, "sRGB", apply_cctf_encoding=False,
                            illuminant=illu_xyz[:2] / illu_xyz.sum(),
                            chromatic_adaptation_transform="CAT16")
    return rgb

def soft_gamut_compress(rgb):
    """Pull out-of-gamut chroma smoothly toward luma.

    `need` = how much of the available chroma headroom the pixel uses
    (1.0 = exactly on the gamut boundary). The response is C^1-smooth
    everywhere — identity below 75% of the boundary, then a rational
    rolloff that approaches an asymptote just inside the boundary — so
    adjacent hues/levels never land on different sides of a hard clip
    (that discontinuity is what reads as banding in skies)."""
    Y = (rgb @ np.array([0.2126, 0.7152, 0.0722]))[:, None]
    d = rgb - Y
    with np.errstate(divide="ignore", invalid="ignore"):
        t_hi = np.where(d > 1e-9, (1.0 - Y) / d, np.inf)
        t_lo = np.where(d < -1e-9, (0.0 - Y) / d, np.inf)
    t_max = np.fmax(np.minimum(t_hi, t_lo).min(axis=1, keepdims=True), 1e-6)
    need = 1.0 / t_max                       # >1 means out of gamut
    t0, lim = 0.75, 0.995                    # knee start, asymptote
    x = np.fmax(need - t0, 0.0)
    span = lim - t0
    mapped = t0 + span * x / (x + span)      # Reinhard-style, C^1 at knee
    scale = np.where(need > t0, mapped / np.fmax(need, 1e-6), 1.0)
    out = Y + d * scale
    return np.clip(out, 0.0, 1.0)

def process_color(rgb_srgb, p, _nested=False):
    stock = profile(p["stock"])
    lin = srgb_to_linear(rgb_srgb)
    lin = lin * np.asarray(p.get("wb", [1.0, 1.0, 1.0]))
    lin = expand_scene(lin, p)
    # taking-lens veiling flare: a real camera lens adds a small uniform
    # veil, which is what keeps deep shadows up on the negative's toe
    # instead of collapsing onto its floor (shadow separation on the print)
    flare = p.get("scene_flare", 0.0)
    if flare:
        lin = lin + flare

    positive = stock.type == "positive"
    p["_M_dir"] = dir_matrix(p.get("dir_amount", 1.0), positive=positive)
    log_raw, _ = _expose_film(lin, stock, p)
    density = develop(log_raw, stock, p["_M_dir"], positive=positive)

    sr = p.get("silver_retention", 0.0)
    if sr:
        mid_lr, _ = _expose_film(np.full((1, 3), MID_GREY), stock, p)
        d_mid = develop(mid_lr, stock, p["_M_dir"], positive=positive)
        dev = density - d_mid
        dev = dev + sr * (dev.mean(axis=1, keepdims=True) - dev)
        dev = dev * (1.0 + 0.35 * sr)
        density = np.fmax(d_mid + dev, 0.0)

    if positive:
        density = np.fmax(density - np.asarray(p.get("trim_pos", [0, 0, 0]))[None, :], 0.0)
        out = _view(density, stock, glare_percent=p.get("glare", 0.0))
    else:
        prnt = profile(p["print"])
        dens_print = _print_through(density, stock, prnt, p)
        out = _view(dens_print, prnt, glare_percent=p.get("glare", 0.0))

    out = soft_gamut_compress(np.nan_to_num(out))
    enc = linear_to_srgb(out)

    # Neutral-cast limiter (the "greyscale neutrality" axis every serious
    # print emulation ships): a raw negative->print chain amplifies small
    # input casts by its full system gamma, which turns a phone's subtle
    # white-balance drift lurid. Compress the response to INPUT chroma
    # near the neutral axis while leaving the look's own neutral rendering
    # (warm paper white, split blacks) and real colors untouched.
    cl = p.get("cast_limit", 1.0)
    if cl < 1.0 and not _nested:
        g = np.linspace(0.0, 1.0, 65)
        ramp = process_color(np.stack([g] * 3, axis=1), p, _nested=True)
        Yl = np.clip(srgb_to_linear(rgb_srgb) @ np.array([0.2126, 0.7152, 0.0722]),
                     0.0, 1.0)
        g_in = linear_to_srgb(Yl)
        neutral = np.stack([np.interp(g_in, g, ramp[:, i]) for i in range(3)],
                           axis=1)
        c_in = rgb_srgb.max(axis=1) - rgb_srgb.min(axis=1)
        w = cl + (1.0 - cl) * np.clip(c_in / 0.25, 0.0, 1.0) ** 0.8
        enc = neutral + (enc - neutral) * w[:, None]
    return enc
