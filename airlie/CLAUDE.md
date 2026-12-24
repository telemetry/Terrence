# Airlie — typeface microsite

Self-contained static template for a typeface specimen + commerce microsite. Currently lives inside `terrygillespie.com` as `/airlie/`; will lift unchanged into its own `typejnr-template` repo when that launches (see `PLAN.md`).

## Local dev

From the repo root (one level up):

```bash
npm run dev:airlie   # serves this folder at http://localhost:4001
npm run dev          # serves the parent site at http://localhost:4000/airlie/
```

Pure static. No build step, no bundler, no framework. Edit a file, refresh.

## Files

```
airlie/
├── index.html          Home — hero · in-use strip · CTAs · about preview
├── specimen/           Specimen tester (size / tracking / leading / axes / OT)
├── in-use/             Scroll-snap carousel of in-use images
├── glyphs/             Every glyph in the font's cmap
├── licensing/          3 Stripe Buy Button tiers
├── about/              Designer bio, contact, press
│
├── config.yml          The ONLY file a fork needs to edit
├── config-loader.js    Fetches config.yml, parses it, sets window.TYPEFACE
├── viewer.js           The app: chrome, specimen, glyphs, drawer, Stripe mount
├── styles.css          All styling
├── fonts/              Drop your .woff2 here
├── in-use/images/      Drop your in-use images here (listed in config.yml)
├── PLAN.md             10× product plan (phases, tradeoffs, Airlie-as-ref-impl)
└── CLAUDE.md           This file
```

## Architecture

### Config loader

`config-loader.js` fetches `config.yml` via `js-yaml` (loaded from CDN with `data-js-yaml`), parses it, sets `window.TYPEFACE`, and resolves `window.typefaceReady`. Every page's `viewer.js` awaits that Promise before doing anything.

### Pages

Each page is a real HTML file (`<page>/index.html`) with a `data-page="<name>"` attribute on `<body>`. Shared chrome — topbar, nav, footer, drop overlay, edit drawer — is injected at runtime by `viewer.js` into `#topbar-slot` and `#footer-slot`. Only the page's unique content lives in the HTML.

Nav links are hand-coded per page with correct relative paths; `viewer.js` marks the current link with `aria-current="page"` using the body's `data-page`.

### Routing modes

`config.yml → singlePage:`

- `false` (default) — real multi-page. Each subpage is independently addressable and deployable.
- `true` — subpages redirect to `/#<name>` at load. The home page fetches each subpage's `<main>` and injects it inline into `#single-page-host`. Nav links on home become hash anchors and smooth-scroll.

### How viewer.js dispatches

1. `await window.typefaceReady`
2. Render shared chrome (topbar / footer / drawer / overlay) from templates in `renderChrome`.
3. Initialise shared behaviour: theme toggle, accent picker, drag-drop font loader, edit drawer, font loading.
4. Call the per-page `init<Page>()` function. Each is defensive — it short-circuits if the page's expected elements aren't present.

### Font loading

`viewer.js → initFontLoader()` tries `config.fontUrl`, then automatically the same basename with `.woff`, `.otf`, `.ttf`. If none load, it falls back to `fallbackGoogleFont` aliased as `"TYPEFACE"` so the rest of the page is agnostic. A dropped font replaces the registration and triggers glyph re-parse via the `typeface:font` event.

### The `?edit=1` drawer

- Every field with `data-field="dotted.path"` reflects to and from `window.TYPEFACE`.
- Each keystroke mutates `TYPEFACE` in place and runs a hook that re-renders that field's slice of the page.
- "Copy config.yml" dumps the current `TYPEFACE` back to YAML (via `js-yaml.dump`) and writes it to the clipboard with a header comment. Designer pastes it over `airlie/config.yml` on GitHub and commits.
- The drawer form will tab out into sections in a later commit (see PLAN section 3.1).

## Persistence

Two `localStorage` keys, per-origin:

- `airlie:theme` — `'light'` | `'dark'` (absent = follow system)
- `airlie:accent` — hex string; cleared with Reset

Neither is required; the page works with both cleared.

## Customer flow

1. **Use this template** on GitHub (one-click fork)
2. **Enable Pages** (Source: `main` / root)
3. **Drop `.woff2`** into `airlie/fonts/Airlie.woff2` via GitHub's drag-drop
4. **Open `?edit=1`** → fill name / spiel / sample / accent / Stripe → "Copy config.yml" → paste over `airlie/config.yml` and commit
5. **Optional** — drop in-use images into `airlie/in-use/images/` and list them under `inUse:` in `config.yml`

## Conventions

- No backend. GitHub is the storage layer. State lives in `window.TYPEFACE` + `localStorage`.
- Self-contained folder — no dependency on Jekyll or anything outside `airlie/`. When the typejnr repo is created, this folder copies in unchanged.
- Single-file edits over multi-file refactors. Keep `config.yml` as the only file customers touch.
- No emoji in the UI. Text labels.
- Each page's init function must tolerate missing elements — the page's HTML, not viewer.js, declares what's present.

## Phase 1 — what shipped

All eight Phase 1 tracks (see `PLAN.md` §6) are landed on
`claude/typejnr-phase1-*`:

- YAML config + loader + multi-page routing + hybrid single-page toggle
- Specimen depth: waterfall, paragraph tester, character rows, URL-shareable state, opentype auto-detect of axes + OT features + named instances
- In-use carousel + drawer-side row editor for the image list
- 3-tier Stripe licensing page with stubs / EULA slot
- Drawer tabs across Identity / Specimen / In use / Licensing / About / Brand / Routing + generic row editor for array fields
- Print CSS → 2-page specimen PDF via browser Save-as-PDF
- Multi-extension font-loading fallback (.woff2 → .woff → .otf → .ttf → Google)
- 5-step first-run onboarding banner (name / designer / font / sample / Stripe) with dismissible `airlie:onboarding-dismissed`

## Phase 2 (next)

- Spin out `telemetry/typejnr-template` repo, "Use this template" enabled, MIT
- `typejnr` marketing + docs site
- First live customer: `airlie.typejnr.com` (or subdomain under terrygillespie.com)
- Launch announcement

## Phase 3 (if demand)

- Buttondown / Formspree email signup field
- Plausible / GoatCounter analytics stub
- Client-side OG card generator (canvas → PNG download)
- GitHub OAuth for direct-commit from the drawer
- Base64 inline preview-before-commit for dropped fonts
- i18n sample texts (Cyrillic, Greek, Arabic optional)
