# A typeface microsite

A static, forkable microsite template for an independent type designer. One
GitHub repo, one `config.yml`, zero backend. Deploys to GitHub Pages in
minutes.

This folder is the live reference implementation (**Airlie**, by Terry
Gillespie). It also doubles as the template: copy the whole `airlie/`
folder into a new repo, drop in your own `.woff2`, and edit `config.yml`.

## What you get

A multi-page specimen + commerce site:

| Page            | What's there                                                                 |
| --------------- | ---------------------------------------------------------------------------- |
| **Home**        | Hero (name set in the face), tagline, byline, in-use strip, CTAs             |
| **Specimen**    | Live tester, named instances, weight waterfall, paragraph tester, character rows, URL-shareable state |
| **In use**      | Scroll-snap carousel of your images                                          |
| **Glyphs**      | Every codepoint in the font's `cmap`, grouped by Unicode block, click to copy |
| **Licensing**   | Up to N Stripe Buy Button tiers + EULA download slot                         |
| **About**       | Designer bio, contact, press-kit link                                        |

Plus: light/dark + system theme, user-picked accent (persisted),
drag-drop font loading, printable 2-page PDF specimen (Save as PDF on the
specimen page), optional email-signup form (Buttondown / Formspree /
Mailchimp), optional Plausible / GoatCounter analytics, Open Graph card
generator, first-run onboarding banner.

## Getting started

1. **Fork or copy** this folder into a new GitHub repo.
2. **Enable GitHub Pages** in Settings → Pages (Source: `main`, root).
3. **Drop your font** into `fonts/`. Default path is `fonts/Airlie.woff2`
   — adjust `fontUrl` in `config.yml` if yours is named differently. The
   loader tries `.woff2 → .woff → .otf → .ttf` in order, then falls back
   to the Google Font set in `fallbackGoogleFont`.
4. **Open `?edit=1`** on your deployed site. A side drawer lets you fill
   in every field with live preview as you type.
5. **Click "Copy config.yml"** and paste the result over
   `config.yml` on GitHub. Commit.
6. (Optional) Drop in-use images into `in-use/images/` and list them
   under `inUse:` in `config.yml`.
7. (Optional) Set up Stripe Buy Buttons at
   `dashboard.stripe.com/buy-buttons` and paste the IDs into
   `licensing.tiers`.

That's it. No account, no backend, no CMS.

## Config reference

Every field lives in `config.yml`. The drawer edits the same object in
memory and dumps it back to YAML on Copy. Sections, from top:

- **Identity** — `name`, `tagline`, `designer`, `year`, `spiel`
- **Brand** — `accent` (one hex colour; accessible variants auto-derived
  for both themes via OKLCH clamping)
- **Font** — `fontUrl` (relative to this folder), `fallbackGoogleFont:
  { family, cssUrl }`, `axes: []`, `features: []` (leave empty to
  auto-detect via opentype.js)
- **Specimen** — `sampleText` (the tester's starting sentence)
- **In use** — `inUse: [ { src, caption, credit } ]`
- **Licensing** — `licensing: { eulaUrl, publishableKey, tiers: [ { name,
  price, note, buyButtonId } ] }`. Stubbed buttons show "set buyButtonId"
  until you fill in a real Stripe ID.
- **About** — `about: { bio, contact, pressUrl }`
- **Share** — `emailSignup: { endpoint, placeholder, buttonLabel, note }`,
  `analytics: { provider, siteId }`, `og: { imageUrl, description }`,
  `madeWithTypejnr: true|false`
- **Routing** — `singlePage: false` (true for long-scroll layout where
  the home page inlines every section)

Legacy single-tier Stripe `stripe: { buyButtonId, publishableKey, price,
licenseNote }` still works and drives the home-page CTA for one-tier
forks.

## Local dev

The folder is pure static; any static server works.

```bash
# From this folder:
npx serve@14 . -l 4001

# From the parent repo (if this lives under /airlie/):
npm run dev:airlie
```

No build step, no bundler. Edit a file, refresh the browser.

## How it works

- `config-loader.js` fetches `config.yml`, parses it with the vendored
  `js-yaml`, exposes `window.TYPEFACE` and a `window.typefaceReady`
  Promise.
- `viewer.js` awaits that Promise, reads `body[data-page]`, renders the
  shared chrome (topbar, nav, footer, drop overlay, drawer) into
  per-page slots, then calls the page's own `init*()`.
- Each sub-page is a thin HTML file with just its own `<main>`. All
  share the same `viewer.js` and `styles.css`.
- The drawer reads/writes directly into `window.TYPEFACE` and uses
  `js-yaml.dump()` to serialise it back to YAML on "Copy config.yml".

Every library we need (`js-yaml`, `opentype.js`) is vendored under
`vendor/` so the template works offline and on flaky networks.

## Deeper docs

- `PLAN.md` — the full product plan (positioning, phases, tradeoffs)
- `CLAUDE.md` — architecture notes for anyone (human or AI) editing
  the template

## License

MIT. Attribution encouraged — the footer carries a "Made with typejnr"
link by default; set `madeWithTypejnr: false` in `config.yml` to hide it.
