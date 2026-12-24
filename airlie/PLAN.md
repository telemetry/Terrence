# typejnr — Plan (v1.0)

A free, forkable microsite template that gets a type designer from "I have a font" to "I have a site that specimens, demos, and sells my typeface" in under an hour, with no backend, no account, no subscription. Hosted on GitHub Pages. Airlie is the reference implementation and first customer.

This plan is the 10× scope-up of the current `airlie/` specimen page. It frames the product, lists concrete deliverables by phase, and flags the biggest tradeoffs for approval.

---

## 1. Positioning

**Product**: A static, open-source microsite template for independent type designers.

**Who it's for**: solo foundries, grad-show type designers, hobbyists releasing their first retail face. Not for Monotype — for the person who finished Typeparis, Reading, KABK, or self-taught and wants to sell on their own terms.

**What it replaces**:
- $500 custom Webflow build
- Weeks of Shopify + Liquid wrestling
- Carrd pages with no real specimen controls
- Fontspring fees eating the margin

**What it's not**:
- A platform (no central account, no multi-tenant anything)
- A Fontspring competitor (no license-key delivery, no escrow)
- A CMS (static site; edits commit through GitHub)

**Business model**: free, MIT-licensed. Future revenue — optional — could be hosted onboarding ($20 one-time), showcase placement, premium themes. v1 doesn't need to monetise.

---

## 2. What the customer gets

A single GitHub repo they fork. In it:

### 2.1 Multi-page microsite
- **Home** — hero (face name in the face), tagline, 1–2 in-use images, a one-line "designed by", quick buy CTA, nav
- **Specimen** — full type-testing surface: editable sample, size / tracking / leading / italic toggles, auto-detected variable axes, auto-detected OT feature toggles with on/off preview, "named instances" if the font exposes them, a weight waterfall, a paragraph tester, a character tester
- **In-use** — a scrollable gallery of images showing the font in context (posters, apps, packaging), with captions and credits; grid or full-bleed carousel
- **Glyphs** — every codepoint in the font's cmap, grouped by Unicode block, click-to-copy
- **Licensing** — the EULA excerpt, three tiers (Desktop / Web / Family), each with its own Stripe Buy Button (or a clear stub when unconfigured), downloadable EULA PDF slot
- **About** — designer bio, photo, contact link, press kit link, dates & provenance
- **Press** (optional) — downloadable zip of hi-res images + press text (just a link; no generation)

All pages share a sticky, minimal nav and the same accent/theme system.

### 2.2 Shareable specimen state
Specimen settings (size, weight, OT features, sample text) encode into the URL hash so a customer can tweet a link to a specific preview. Reload with a hash → the UI boots into that state.

### 2.3 Theming
- One `accent` colour in config → auto-derived accessible variants in light & dark via OKLCH clamping (already shipped in v0)
- Light / Dark / System toggle (already shipped)
- Optional typographic choice for the *UI* (sans vs serif vs mono) — a config field, not drawer-exposed
- Optional density (compact/spacious)

### 2.4 Print mode
A `@media print` stylesheet that lays out a proper 2-page specimen PDF. "Save as PDF" from the browser is the delivery mechanism — no server generation. Designers can hand that PDF to clients/press as a proper specimen sheet.

### 2.5 Email signup (opt-in)
Config field for a Buttondown or Formspree endpoint. When set, a "Get notified" form appears in the footer of every page. When unset, no form.

### 2.6 OG card
At build/edit time, the editor renders an Open Graph preview card (name + sample text in the face, accent background) into a `.png` the designer saves into `og/og.png`. Not auto-generated on GitHub Pages — but the editor can do it client-side via `<canvas>` and offer a download. Twitter/LinkedIn previews then work out of the box.

### 2.7 Analytics (optional)
Config field for a Plausible or GoatCounter site ID. Privacy-respecting, no cookies. Off by default.

---

## 3. The setup experience

Three tracks, same output. Designer picks the one they're comfortable with.

### 3.1 Track A — the drawer (default)
Every piece of content editable in-page via `?edit=1`. Already shipped in v0 for Identity/Copy/Brand/Stripe. Needs extending to: In-use images (drag to add, drag to reorder), OT features (add / remove rows), Variable axes (add / remove / set defaults), License tiers, About copy, Email endpoint, Analytics ID, OG card generator.

"Save" generates the complete `config.yml` and copies it to the clipboard. One paste into GitHub's web editor. No account, no login.

### 3.2 Track B — direct GitHub web edit
For designers who are comfortable with GitHub. Open `config.yml` in GitHub's browser editor, type values, commit. Full field reference in docs.

### 3.3 Track C — local
Clone, `npm run dev`, edit `config.yml` in any editor, see live preview. For designers already in a terminal.

All three write to the same file (`config.yml`), so a designer can move between them.

### 3.4 First-run onboarding
When `config.yml` still has template defaults, the Home page shows a non-intrusive setup banner: **"1 of 5: Add your typeface name →"** linking to `?edit=1`. As the designer fills the drawer, the banner progresses: name → designer → font file → sample → Stripe. Once all five are set, banner retires.

### 3.5 Font file flow
The actual `.woff2` upload stays a GitHub drag-drop into `fonts/`. The drawer can't commit binary files without OAuth (Tier-3 complexity we're deferring). But the drawer *can* detect a locally-dropped font and inline the first ~150KB as a base64 data URL in `config.yml` for immediate preview — then nudge: *"Preview works. Commit your .woff2 into /fonts/ to deploy properly."*

---

## 4. Migration from "/airlie/ in terrygillespie" to "typejnr/airlie"

v1 is still built inside `telemetry/Terrence` at `airlie/` — same deployed URL (`terrygillespie.com/airlie/`), same workflow. The migration happens once v1 features are stable:

1. Create `telemetry/typejnr-template` repo (MIT, "Use this template" enabled)
2. Copy the `airlie/` folder in as repo root, minus `fonts/Airlie.woff2`
3. Rename to `template/` or keep as root
4. Create `telemetry/airlie` repo from the template, drop the real font back in
5. Point `airlie.typejnr.com` (or the designer's chosen domain) at that repo's Pages
6. `terrygillespie.com/airlie/` stays alive as the archive; a 301 points to the new domain when ready

Nothing in Phase 1 gets built in a way that blocks this migration.

---

## 5. typejnr.com — the marketing & docs site

Separate repo (`telemetry/typejnr`). Static, hand-rolled or Astro. Three sections:

- **Landing** — one page, shows the template running live (embedded iframe of the demo), "Use this template" button → GitHub, a 3-step "How it works" strip
- **Docs** — Getting started (5 min), Config reference, Stripe guide, Customising, Troubleshooting, FAQ
- **Showcase** — a gallery of sites built on the template. Submission via PR adding a row to `showcase.yml`. Community-curated.

Later add: Changelog, Blog, Community links (Discussions, Discord if demand).

---

## 6. Phasing

### Phase 1 — Airlie-ready template (this phase, approval needed)
Target: ~2–3 weeks of focused work.

- **Routing**: split the single page into real multi-page (Home / Specimen / In-use / Glyphs / Licensing / About). Share nav + theme.
- **Spelldrop fallback**: keep a long-scroll single-page option via a config toggle so designers who want "specimen only" can turn pages off.
- **Specimen depth**: auto-detect variable axes & OT features from the font via opentype.js (replace hardcoded config arrays). Named instances. Waterfall. Paragraph tester. Character tester.
- **In-use gallery**: section + drawer-side image manager. CSS scroll-snap carousel.
- **Licensing tiers**: 3 Stripe Buy Button slots. Each with its own ID in config. EULA PDF slot.
- **URL-shareable specimen state**: encode size/weight/features/sample into the hash.
- **Drawer completeness**: add every missing field. Restructure drawer into tabbed sections (Identity / Specimen / In-use / Licensing / About / Email / Analytics / OG).
- **Print CSS**: 2-page specimen PDF via "Save as PDF".
- **First-run onboarding banner**: 5-step progress indicator, retires when done.
- **YAML migration**: move `config.js` → `config.yml` with a tiny JS loader. Friendlier for non-dev edits.
- **Font loading hardening**: try `.woff2` first, `.woff`, `.otf`, `.ttf`, in that order. Embed base64 fallback for preview-before-commit.

Deliverable: `airlie/` is a complete, shippable microsite for Airlie; the folder is clean enough to copy into a new repo unchanged.

### Phase 2 — typejnr.com + "Use this template" repo
Target: ~1–2 weeks after Phase 1 approval.

- Create `telemetry/typejnr-template` repo, "Use this template" enabled, MIT
- Create `telemetry/typejnr` marketing site repo
- Write landing page + docs (getting started, config reference, Stripe guide, customising, troubleshooting)
- Stand up `airlie.typejnr.com` (or `airlie.terrygillespie.com`) as the first live customer
- Launch announcement draft

### Phase 3 — polish & community (ongoing)
Target: post-launch, iterative.

- OG card generator (client-side canvas)
- Buttondown / Formspree email signup field
- Plausible analytics stub
- Showcase directory on typejnr.com
- Advanced theming (UI font, density)
- i18n sample texts (Cyrillic, Greek, Arabic optional)
- GitHub OAuth for direct-commit from drawer (Tier-3 of the earlier plan)

### Phase 4 — if the thing has pull
Only if usage/demand warrants.

- Hosted onboarding ($20): we clone + configure + domain-wire
- License-key delivery via Stripe metadata + Buttondown email automation (still no backend)
- PDF server-side rendering (Cloudflare Workers + puppeteer-core)
- Showcase premium placement
- Themes marketplace

---

## 7. What Airlie specifically needs

As the first customer, Airlie is Phase 1's acceptance test. Before Phase 1 ships, Airlie's content needs to exist:

- Final name + tagline + spiel (currently placeholders)
- 3–8 in-use images (you'll need to make these — mockups or real usage)
- Designer bio (your own)
- EULA PDF (or a short EULA excerpt as placeholder)
- Stripe account + Buy Buttons configured for 3 tiers
- Sample texts — hero, long-form, pangram selection
- The actual `.woff2` committed to `fonts/`
- A short "about this face" story (origin, influences, intended use)
- Press-ready images (if going for PR later)

Anything missing → that page gets a tasteful empty-state rather than a broken section.

---

## 8. Open source strategy

- **License**: MIT
- **Governance**: individual-maintained for now (Terry); no formal structure
- **Contributions**: issue-driven; PRs welcome once there's a stable public API (config schema)
- **Versioning**: semver on the template repo; a breaking config change bumps major
- **Attribution**: "Made with typejnr" footer link, config-dismissable but encouraged

---

## 9. Non-goals (explicit)

- **Not a Shopify replacement** — no order management, no customer accounts, no inventory
- **Not a font license manager** — Stripe + email delivers purchase confirmation; the font file is in the Stripe product's download; we don't gate downloads
- **Not a type-tester-as-a-service** — the tester lives on the designer's own site, not centrally
- **Not a hosting service** — GitHub Pages hosts; we don't
- **Not a multi-tenant SaaS** — each designer owns their repo

These stay off the roadmap unless we deliberately revisit.

---

## 10. Biggest tradeoffs for approval

Before I start on Phase 1, three calls that materially shape the build:

### 10.1 Single-page vs multi-page
Options:
- **A** Keep single-page scroll (current), add anchor nav
- **B** Real multi-page routing (sub-folders with `index.html`, or a tiny client-side router)
- **C** Hybrid — default multi-page, optional long-scroll config toggle for designers who prefer one-pager

**Recommend C.** Multi-page is the professional default (what Dinamo, OHno, Sharp Type do) but single-page is what Airlie currently has and some customers will want. Config toggle respects both.

### 10.2 config.yml vs config.js
Options:
- **A** Keep `config.js` (current) — faster to load, no parser needed, but non-dev-friendly
- **B** Switch to `config.yml` — friendlier to edit, needs a YAML parser (`js-yaml` ~50KB)
- **C** JSON — middle ground, strict but familiar

**Recommend B.** 50KB is fine; YAML is dramatically more forgiving for non-devs (no quote-and-comma syntax errors). The drawer's "Copy config" outputs YAML. Migration is one-time.

### 10.3 In-use gallery image upload
Options:
- **A** Designer commits images to `/in-use/` via GitHub drag-drop; they list them in `config.yml` by filename
- **B** Drawer handles drag-drop in-page; images base64-encoded into config.yml (bloats config, works offline)
- **C** Drawer handles drag-drop; on save, drawer uploads images via GitHub API with a PAT (Tier-2 of earlier plan)

**Recommend A for Phase 1, C for Phase 3.** A is simplest and matches how fonts already work. C adds OAuth/PAT complexity we deferred.

---

## 11. Timeline (rough)

Assuming ~1 hour/day of focused work:

- **Phase 1**: 3 weeks (12–20 focused hours)
- **Phase 2**: 1–2 weeks (6–10 hours)
- **Phase 3**: ongoing

Full-day pushes could compress Phase 1 to 1 week.

---

## 12. Approval checklist

Please confirm (or redirect):
- [ ] Positioning as above (free, open-source, Airlie as reference)
- [ ] Phase 1 scope — multi-page, deeper specimen, in-use gallery, 3-tier Stripe, drawer completeness, print CSS, onboarding banner, YAML migration
- [ ] Tradeoffs: C (hybrid routing), B (YAML), A (gallery via commit for now)
- [ ] Build v1 in-place at `/airlie/` and migrate to `typejnr-template` in Phase 2
- [ ] Airlie content to-dos on your side (section 7)

Once approved I'll break Phase 1 into tracked tasks and start with routing + YAML migration (biggest refactors first so later work stacks on a stable base).
