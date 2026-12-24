# TERRA MASTER — research dossier

Verbatim research briefs gathered 2026-12-24 for the photochemical rebuild.
Engine: `filmchem.py`. Section 3 (Kodak datasheet numbers + agx-emulsion +
DIR coupler modeling) is appended when its research completes — if it is
missing, re-run that research before finalizing stock parameters.

---

## 1. Colorist / print-emulation architecture (Yedlin, Melara, Mononodes, Kelly)

### Steve Yedlin — Display Prep

Yedlin's thesis: the "film look" lives almost entirely in the **display
transform**, not the capture medium. In the Display Prep Demo
(yedlin.net/NerdyFilmTechStuff) he intercut 35mm and Alexa footage through
**one fixed mathematical transform**, built from years of empirical analysis.
The FAQ notes even the **scanned negative needed as much "emulation" as the
Alexa** — a scan has no inherent printed look. Methodology: sample thousands
of colors from Vision3 stocks via test exposures, then fit custom parametric
models mapping camera data → measured film/print response.

He splits attributes into:
- **Intra-pixel** (most perceptually important): tone curve + color
  crosstalk — expressible in a LUT; tone and crosstalk must be modeled
  TOGETHER, not as separable 1D curves.
- **Spatial**: halation, grain, gate weave — cannot live in a LUT.
- **Temporal**: weave/flicker.

Engine implication: (a) accurate per-pixel transform modeled from measured
behavior, (b) spatial layer separate (halation before grain), (c) final
display encoding.

### Juan Melara — 2383 PFE architecture

Architecture: **camera log → CST to Cineon Film Log (negative stage) →
Kodak 2383 print LUT → display (D55/D60/D65)**. The Resolve 2383 LUT
declares **Cineon Log input** — feeding it display RGB is the classic error.
What the 2383 stage does: dense deep-toe blacks; firm highlight shoulder
rolling to slightly warm white; cool/teal-leaning shadows vs warm
highlights; hue/contrast shifts concentrated in skin, blues, foliage.

### Mononodes (Ringelschwandtner) — density domain

Pipeline: camera log → **Cineon working space** → density adjustments →
print stage. "Density" concept: **reduce luminance while subtractively
increasing saturation** (more dye absorbs more light), per hue, with a
"Deep" control protecting highlights (paper-white behavior). PFE LUTs lift
the shadow floor (print black ≠ 0). Rationale for log/density space with
**channel-independent RGB curves**: negative density is linear in log
exposure per dye layer; per-channel log curves replicate printer lights +
characteristic curves. Status M densitometry; Cineon ≈ printing density
(offset 95, ~500 CV per density decade).

### Cullen Kelly

**Subtractive saturation** — build saturation by subtracting complementary
density (adding saturation darkens, like dye), not additive gain. Grade in
log; per-channel S-curves in log create film's hue behavior. In Resolve's
Film Look Creator the two controls that matter: **Contrast + Subtractive
Sat**. Look-dev principle: the look must be exposure-invariant.

### Two-stage model — numbers

- **Negative** (Vision3 5219 datasheet): straight-line **gamma ≈ 0.6**
  (range 0.55–0.65), >14 stops, long shoulder, gentle toe; per-channel
  curves offset by the orange mask (B>G>R base density).
- **Print** (Kodak 2383 datasheet): high-gamma S-curve; **gamma ≈ 2.6**
  (American Cinematographer; measured chord estimates 3.0–4.2);
  **Dmin ≈ 0.04/0.05/0.10 R/G/B** (blue-biased floor → projected white
  leans warm), **Dmax ≈ 4.1** (R-biased in effect → black leans cyan).
- **Composition**: 0.6 × 2.6 ≈ system gamma ~1.5–1.6 through the straight
  sections. Film S-curve = negative shoulder composed with print toe.
- **Crosstalk origin**: overlapping spectral sensitivities + **DIR coupler
  interimage effects** (exposure in one layer suppresses dye in neighbors),
  applied twice (negative then print). Result: sky-blue's R channel sits on
  the toe while B rides mid-curve → hue rotates toward cyan; skin's R rides
  the shoulder → amber; everything converges at Dmax (cyan-leaning black)
  and Dmin (warm paper white), desaturating both ends.

Suggested order: linearize → exposure anchor → negative stage (per-channel
H&D γ≈0.6 + interimage) → print stage (per-channel high-γ with toe to
Dmax≈4.0, Dmin≈0.05–0.10 blue-biased) → display render; spatial effects
outside the LUT.

---

## 2. How the top commercial products are built (Filmbox, Dehancer, Mastin, RNI, VSCO)

### Filmbox (Video Village)
- Negative characterization: chip chart across a **20-stop range in
  half-stop increments**, shot on cinema cameras **alongside S35 Vision3
  stocks** (50D/250D/500T) so camera and film see identical stimuli.
- Print: anchored to an **actual contact print of the 250D negative onto
  Kodak 2383**, characterized with a custom scanner rig.
- Internally ACEScct/AP1; subjective tuning openly applied on top of data;
  models emulsion light scatter; credit on *Everything Everywhere All At Once*.

### Dehancer
- Shoot color targets on real stock at **−2/0/+2 EV** at the film's rated
  color temperature; **hand-print negatives in RA-4 on an enlarger**, measure
  every print with a spectrophotometer (26 proofs / 5 hours for Portra 800).
- Separate physically-motivated stages: film profile, Print (2383 / Fuji
  3513 / Endura paper — kept separate from the stock profile), Film
  Compression, Developer (push/pull), Halation (per format; "No Remjet"
  variants halate more), Bloom, Grain (emulsion-modeled, per gauge).

### Mastin Labs
- Match **the scan, not the stock**: film + digital side-by-side, scanned on
  the same **Fuji Frontier SP3000 / Noritsu** scanners pro labs use;
  calibrated against thousands of real Frontier scans. The scanner's color
  science IS a large part of "the film look" — hence Frontier and Noritsu
  variants of the same stock.

### RNI All Films
- Presets derived from real film, tuned for skin and color separation,
  designed as a scanner-like baseline; praised for restraint.

### VSCO Film (discontinued)
- Each look = XMP preset + **per-camera DCP/DNG profile** so the look
  rendered consistently across sensors. Camera normalization first.

### Synthesis — what the top tier all do
1. Profile a **measured chain**, not an image (exposure sweeps, instruments).
2. Model the **rendering device** (print stock or scanner), not just the
   emulsion — the stock alone is not the look.
3. **Normalize camera input first** (per-camera profiles / ACES CSTs).
4. **Separate stages** (negative → print → spatial effects).
5. **Taste at the end** — subjective tuning sits on top of the data.

---

## 3. Kodak datasheet numbers, agx-emulsion/spektrafilm, DIR modeling

### agx-emulsion (renamed spektrafilm, v0.3.2) — pipeline in code order
Repo: https://github.com/andreavolpato/agx-emulsion (GPLv3 code, CC BY-SA
data). Stages: (1) linear RGB → spectrum via hanatos2025 chromaticity LUT;
(2) spectrum × per-layer spectral log-sensitivity (81 λ, 360–800 nm) →
log_raw = log10(raw); (3) halation/scatter before development (per-channel
Gaussian core σ≈2 µm + red-dominant exponential tail); (4) DIR couplers:
3×3 inhibition on normalized densities shifts log_raw down, with stored
H&D curves pre-inverted to "pre-coupler" curves so a neutral ramp still
reproduces the datasheet curve; (5) development: density = interp(log_raw →
256-pt digitized characteristic curves per channel); (6) grain:
Poisson–binomial particle model; (7) negative dye spectra WITH negative
lobes from masking couplers (this is the orange mask); (8) print exposure:
enlarger illuminant × dichroic Y/M filters × 10^(−D_spectral) through the
print stock's spectral sensitivities, print developed with own H&D curves
(no couplers); (9) print density → viewing illuminant → CIE CMFs → XYZ →
sRGB (+ glare 0.03%, gamut compression). 28 profiles incl. Portra
160/400/800, Ektar, Gold 200, UltraMax, Vision3, Ektachrome, Kodachrome 64,
Fuji C200/X-Tra/Pro 400H/Provia/Velvia 100; prints: Kodak 2383/2393,
Endura papers, Fuji Crystal Archive. No B&W stocks.

### Measured curve numbers (mask-subtracted, mid-curve gradient 20–60%)

| Stock | γ (R/G/B) | Dmax over base (R/G/B) |
|---|---|---|
| Portra 400 | 0.54 / 0.50 / 0.58 | 1.99 / 1.80 / 2.16 |
| Portra 160 | 0.53 / 0.49 / 0.54 | 1.67 / 1.74 / 2.02 |
| Ektar 100 | 0.60 / 0.53 / 0.60 | 1.89 / 1.78 / 2.27 |
| Gold 200 | 0.54 / 0.50 / 0.58 | 1.63 / 1.51 / 1.69 |
| UltraMax 400 | 0.52 / 0.48 / 0.54 | 1.80 / 1.70 / 2.06 |
| Vision3 500T | 0.47 / 0.41 / 0.52 | 1.74 / 1.64 / 1.92 |
| Vision3 250D | 0.46 / 0.45 / 0.52 | 1.69 / 1.78 / 1.91 |
| Kodak 2383 print | 3.91 / 2.88 / 3.04 | 3.80 / 3.29 / 3.02 |
| Kodak 2393 print | 4.35 / 3.42 / 3.83 | 4.63 / 4.48 / 4.23 |
| Portra Endura paper | 2.74 / 2.24 / 2.26 | 2.46 / 2.07 / 1.82 |
| Velvia 100 (positive) | −1.74 / −2.20 / −1.88 | 2.73 / 3.57 / 2.86 |
| Provia 100F (positive) | −1.34 / −1.34 / −1.07 | 2.56 / 2.54 / 2.08 |
| Pro 400H | 0.48 / 0.47 / 0.59 | 1.58 / 1.60 / 2.13 |

Cross-checks: ASC cites negative γ≈0.6 vs print γ≈2.6, 13-stop scale for
2383. Kodak LAD aims for 2383: density 1.09/1.06/1.03 R/G/B at mid-grey.
2383 projected Dmin ≈ 0.05–0.11. Orange mask at Dmin ≈ R 0.2 / G 0.6 /
B 0.9 (blue highest). Consumer stocks (Gold/UltraMax) shoulder earlier.
Slide film γ ≈ −1.3…−2.2 (Velvia steepest), Dmax ≈ 3.5–3.7 absolute.

### DIR coupler model (implementable)

```
D_norm = density_cmy / Dmax            # per layer
correction = D_norm @ M                # M: 3x3, donor row -> receiver col
log_raw' = log_raw - correction
density = interp(log_raw' -> pre-coupler curves)
```

Default M: diagonal (self-inhibition) = (0.341, 0.324, 0.273);
off-diagonal: R→G 0.355, R→B 0.305, G→R 0.154, G→B 0.358, B→R 0.171,
B→G 0.225. To keep grey neutral, pre-distort the stored curves by
LE₀ = LE − (curves @ M) and re-interpolate. Net effect: a red-rich pixel
inhibits G/B development → less magenta+yellow dye → cleaner saturated red.
Patent-stated interimage magnitudes: ±10% (yellow layer), ±25% (magenta),
±15% (cyan).

### B&W
Tri-X 400: Kodak dev aims CI = 0.56; short toe ("launches right up onto
the straight-line section"). HP5+: longer toe, more shadow contrast;
Ilford G-bar ≈ 0.62. Acros: near-straight curve, fine shadow separation.

Sources: agx-emulsion repo · Kodak 2383/3383 datasheet · Kodak LAD H-61b ·
ASC refs · Portra E-4050/E-4051 · Vision3 5219 TI · DIR patents US4830954,
US6620580 · Tri-X F-4017.

---

## 4. Field survey — how the industry actually does it (session 3)

Three research passes: the Filmbox/Yedlin/Jed-Smith school (source code
of OpenDRT/rgbdrt/Chromagnon read directly), the colorist-DCTL school
(Thatcher Freeman's utility-dctls read directly; Melara, Kelly, Mononodes
from vendor documentation), and a full reverse-engineering of
spektrafilm/agx-emulsion v0.3.2 (cloned; data vendored under
`data/spektrafilm/` with its CC BY-SA 4.0 license).

### What the best products agree on
- **The look lives in the print, not the negative.** Yedlin: scanned
  camera negative needs as much "emulation" as digital to look like a
  print. Filmbox is literally a characterized contact print of 250D onto
  2383, scanned with a custom rig; other stocks are *offsets* from that
  one spine. Melara's PFE LUTs are lab-print measurements, not datasheet
  transcriptions.
- **Signature film behavior is emergent, not drawn.** Per-channel H&D
  curves applied around a well-chosen rendering space produce the hue
  bends (highlights toward secondaries, shadows toward primaries),
  shadow-chroma expansion and highlight desaturation automatically
  (Jed Smith's tonecurve notes; our engine gets them from the actual
  spectral chain).
- **Skin is protected structurally, never keyed.** Nobody ships a skin
  qualifier: Filmbox's Richness is a low-purity vibrance; OpenDRT holds
  reds longer on the path-to-white via per-hue purity limits; Yedlin calls
  "skin tone" a bundle of consequences of the tone/crossover design.
- **Printer lights are log-exposure offsets**: 1 point = 0.025 log10
  exposure, ~7.2-8 points per stop (Kelly, Freeman, lab practice). Our
  `trim_cc` speaks the same unit through real dichroic filter spectra.
- **Subtractive saturation**: saturation must cost luminance
  (density). Freeman's published formula: `out = density_norm *
  (in/value_norm)^gamma`, value from a large norm, density from a small
  one (harmonic). In a real negative->print chain this happens by itself.
- **Display-referred input is handled by round-tripping**, not true
  inverse tone-mapping: Resolve users CST display->Cineon and hang the
  PFE after it; Rec709-input PFE variants are a shipping product
  category (Melara FilmUnlimited "Rec709" curves). Our `expand_scene`
  (mild fixed inverse-S) is the stills equivalent.

- **Dehancer confirms the same shape from a third direction** (vendor
  docs + their public C++ source): each stock is shot at -2/0/+2 EV,
  developed, *optically printed* (RA-4 darkroom), and measured from the
  prints — a film profile in code is literally three 3D LUTs
  (under/normal/over) with push/pull blending between them. Prints are
  deliberately left low-contrast and uncorrected; a separate "Expand"
  restores output black/white points per destination. Their default
  input expectation is display-referred Rec.709, like ours.

### What the spectral engine (filmchem2.py) takes from spektrafilm
Measured 81-band data (380-780nm): log sensitivities, dye density
spectra, orange-mask base density, digitized H&D curves for ten stocks;
hanatos2025 spectral upsampling LUT; enlarger = 3400K blackbody through
Schott KG3 and analytic dichroic C/M/Y wedges; DIR coupler matrices
(negative and the much smaller positive/reversal set); CIE-1931
projection under each medium's viewing illuminant with CAT16.

Two solves close the loop where the lab's feedback was:
1. **Mid-grey neutral solve** (LAD practice): iterate M/Y filtration and
   print exposure until an 18% grey negative *views* neutral at target.
2. **White balance solve** (the timer's second point): per-channel gain
   on print log-exposure around the mid anchor so diffuse white prints
   white; `gamma_keep` retains a fraction of the pairing's authored
   highlight split (2383's warm whites survive, the data mismatch does
   not). This is the spectral-engine equivalent of matching print gammas
   to the negative, which emulsion designers did on purpose and digitized
   datasheet curves do not quite reproduce.

Cinema-print looks add 0.5% viewing glare (ARRI's worked projector-flare
number) — it is what keeps a projected print's Dmax from reading as a
crushed digital black on a display.

Sources: github.com/jedypod/open-display-transform + rgbdrt ·
github.com/thatcherfreeman/utility-dctls · videovillage.com/filmbox
(technical FAQ, user guide) · yedlin.net (On Color Science, Display Prep
FAQ) · juanmelara.com.au PFE pages · mixinglight.com / frame.io (Kelly) ·
mononodes.com · github.com/andreavolpato/spektrafilm (agx-emulsion),
data CC BY-SA 4.0 · Kodak Cineon system docs · ARRI DI companion.
