// Airlie typeface microsite — runtime.
//
// Loaded on every page. Waits for window.typefaceReady (populated by
// config-loader.js), inspects body[data-page], then wires shared chrome
// (topbar, nav, theme, accent, drawer, drag-drop) and the page's own
// content (specimen tester, glyph grid, in-use carousel, licensing tiers…).
//
// Nothing here assumes elements exist unless the current page provides them.
// Keep this file self-contained so airlie/ lifts cleanly into typejnr-template.

(async () => {
  const T = await window.typefaceReady;
  if (!T) return;

  const page = document.body.dataset.page || 'home';
  const base = computeBase(page);

  renderChrome(T, page, base);
  initTheme();
  initAccent(T);
  initDrawer(T);
  initDragDrop(T);
  initFontLoader(T);

  // Hybrid single-page: subpages redirect to home + hash; home inlines sections.
  if (T.singlePage && page !== 'home') {
    location.replace(base + '#' + page);
    return;
  }

  switch (page) {
    case 'home':      await initHome(T, base); break;
    case 'specimen':  initSpecimen(T); break;
    case 'in-use':    initInUse(T); break;
    case 'glyphs':    initGlyphs(T); break;
    case 'licensing': initLicensing(T); break;
    case 'about':     initAbout(T); break;
  }

  document.title = `${T.name} — ${pageTitle(page)}`;

  function pageTitle(p) {
    return ({
      home: 'a typeface', specimen: 'specimen', 'in-use': 'in use',
      glyphs: 'characters', licensing: 'licensing', about: 'about',
    })[p] || 'a typeface';
  }

  // ---------- Path helpers ----------
  function computeBase(page) {
    // Home lives at airlie/; subpages at airlie/<page>/. So base-to-airlie is
    // './' from home and '../' from any subpage.
    return page === 'home' ? './' : '../';
  }

  // ---------- Shared chrome ----------
  function renderChrome(T, page, base) {
    const topbarSlot = document.getElementById('topbar-slot');
    const footerSlot = document.getElementById('footer-slot');
    if (topbarSlot) topbarSlot.innerHTML = topbarHTML(base);
    if (footerSlot) footerSlot.innerHTML = footerHTML();

    // Brand text (becomes the current font's filename if someone drops a font).
    const brand = document.getElementById('brand');
    if (brand) brand.textContent = T.name;

    // Mark active nav link.
    document.querySelectorAll('[data-nav]').forEach(a => {
      if (a.dataset.nav === page) a.setAttribute('aria-current', 'page');
    });

    // In singlePage mode on the home page, rewrite nav links to hash anchors
    // and smooth-scroll instead of navigating away.
    if (T.singlePage && page === 'home') {
      document.querySelectorAll('[data-nav]').forEach(a => {
        const target = a.dataset.nav === 'home' ? 'top' : a.dataset.nav;
        a.setAttribute('href', '#' + target);
        a.addEventListener('click', e => {
          const el = document.getElementById(target);
          if (el) { e.preventDefault(); el.scrollIntoView({ behavior: 'smooth', block: 'start' }); history.replaceState(null, '', '#' + target); }
        });
      });
    }

    // Inject drop overlay + drawer + hidden file input at body end.
    const fragment = document.createElement('div');
    fragment.innerHTML = overlayAndDrawerHTML();
    while (fragment.firstChild) document.body.appendChild(fragment.firstChild);
  }

  function topbarHTML(base) {
    return `
      <div class="topbar-inner">
        <a class="back" href="${base}../">← Terrence</a>
        <span class="brand" id="brand"></span>
        <nav class="site-nav" aria-label="Primary">
          <a data-nav="home"      href="${base}">Home</a>
          <a data-nav="specimen"  href="${base}specimen/">Specimen</a>
          <a data-nav="in-use"    href="${base}in-use/">In use</a>
          <a data-nav="glyphs"    href="${base}glyphs/">Glyphs</a>
          <a data-nav="licensing" href="${base}licensing/">Licensing</a>
          <a data-nav="about"     href="${base}about/">About</a>
        </nav>
        <div class="topbar-actions">
          <div class="theme-toggle" role="group" aria-label="Theme">
            <button type="button" data-theme-set="light" aria-pressed="false">Light</button>
            <button type="button" data-theme-set="dark"  aria-pressed="false">Dark</button>
          </div>
          <button class="drop-hint" type="button" id="drop-trigger">Drop your own font</button>
          <button class="drop-hint edit-trigger" type="button" id="edit-trigger">Edit</button>
        </div>
      </div>
    `;
  }

  function footerHTML() {
    return `
      <div class="foot-inner">
        <p class="foot-note">Drop a <code>.otf</code>, <code>.ttf</code>, <code>.woff</code> or <code>.woff2</code> anywhere on the page to preview your own.</p>
        <div class="accent-picker">
          <label>
            <span>Try an accent</span>
            <input type="color" id="accent-picker" value="#b13b1f">
          </label>
          <code id="accent-readout">#b13b1f</code>
          <button type="button" id="accent-reset" class="accent-reset">Reset</button>
        </div>
      </div>
    `;
  }

  function overlayAndDrawerHTML() {
    return `
      <div class="drop-overlay" id="drop-overlay" hidden>
        <div class="drop-overlay__inner">
          <p>Drop font here</p>
          <p class="drop-overlay__sub">.otf · .ttf · .woff · .woff2</p>
        </div>
      </div>
      <input type="file" id="file-input" accept=".otf,.ttf,.woff,.woff2,font/*" hidden>
      <div class="edit-backdrop" id="edit-backdrop" hidden></div>
      <aside class="edit-drawer" id="edit-drawer" hidden aria-label="Configure your typeface">
        <header class="edit-drawer__head">
          <div><h2>Configure</h2><p>Live preview — changes update the page as you type.</p></div>
          <button type="button" id="edit-close" aria-label="Close editor">Close</button>
        </header>
        <div class="edit-drawer__body">
          <fieldset>
            <legend>Identity</legend>
            <label><span>Name</span><input data-field="name" type="text"></label>
            <label><span>Tagline</span><input data-field="tagline" type="text"></label>
            <label><span>Designer</span><input data-field="designer" type="text"></label>
            <label><span>Year</span><input data-field="year" type="number" min="1900" max="2100"></label>
          </fieldset>
          <fieldset>
            <legend>Copy</legend>
            <label><span>About paragraph</span><textarea data-field="spiel" rows="5"></textarea></label>
            <label><span>Specimen sample</span><textarea data-field="sampleText" rows="4"></textarea></label>
          </fieldset>
          <fieldset>
            <legend>Brand</legend>
            <label class="row"><span>Accent colour</span><input data-field="accent" type="color"></label>
          </fieldset>
          <fieldset>
            <legend>Routing</legend>
            <label class="row"><span>Single-page scroll</span><input data-field="singlePage" type="checkbox"></label>
            <p class="fieldset-help">On: one long scroll. Off: real multi-page.</p>
          </fieldset>
          <fieldset>
            <legend>Stripe (legacy single tier)</legend>
            <p class="fieldset-help">For 3-tier licensing, edit <code>licensing.tiers</code> in <code>config.yml</code>.</p>
            <label><span>Buy button ID</span><input data-field="stripe.buyButtonId" type="text" placeholder="buy_btn_…"></label>
            <label><span>Publishable key</span><input data-field="stripe.publishableKey" type="text" placeholder="pk_live_…"></label>
            <label><span>Price label</span><input data-field="stripe.price" type="text" placeholder="$24"></label>
            <label><span>License note</span><textarea data-field="stripe.licenseNote" rows="2"></textarea></label>
          </fieldset>
        </div>
        <footer class="edit-drawer__foot">
          <button type="button" class="edit-save" id="edit-copy">Copy config.yml</button>
          <p class="edit-help">Paste the result over <code>airlie/config.yml</code> on GitHub and commit.</p>
        </footer>
      </aside>
    `;
  }

  // ---------- Theme (persisted) ----------
  function initTheme() {
    const KEY = 'airlie:theme';
    const root = document.documentElement;
    const mql = window.matchMedia('(prefers-color-scheme: dark)');

    function effective(saved) {
      if (saved === 'light' || saved === 'dark') return saved;
      return mql.matches ? 'dark' : 'light';
    }
    function apply(saved) {
      if (saved === 'light' || saved === 'dark') root.setAttribute('data-theme', saved);
      else root.removeAttribute('data-theme');
      const eff = effective(saved);
      document.querySelectorAll('[data-theme-set]').forEach(b => {
        b.setAttribute('aria-pressed', String(b.dataset.themeSet === eff));
      });
    }

    apply(localStorage.getItem(KEY) || 'system');
    mql.addEventListener('change', () => { if (!localStorage.getItem(KEY)) apply('system'); });
    document.querySelectorAll('[data-theme-set]').forEach(btn => {
      btn.addEventListener('click', () => {
        localStorage.setItem(KEY, btn.dataset.themeSet);
        apply(btn.dataset.themeSet);
      });
    });
  }

  // ---------- Accent (persisted) ----------
  function initAccent(T) {
    const KEY = 'airlie:accent';
    const root = document.documentElement;
    const input   = document.getElementById('accent-picker');
    const readout = document.getElementById('accent-readout');
    const reset   = document.getElementById('accent-reset');
    const initial = localStorage.getItem(KEY) || T.accent;
    const original = T.accent;

    function setAccent(hex, persist) {
      root.style.setProperty('--accent-base', hex);
      if (input)   input.value = hex;
      if (readout) readout.textContent = hex.toLowerCase();
      const drawerAccent = document.querySelector('[data-field="accent"]');
      if (drawerAccent) drawerAccent.value = hex;
      if (persist) localStorage.setItem(KEY, hex);
    }
    setAccent(initial, false);

    input?.addEventListener('input', e => setAccent(e.target.value, true));
    reset?.addEventListener('click', () => {
      localStorage.removeItem(KEY);
      setAccent(original, false);
    });

    // Exposed so the drawer can push accent changes back through here.
    window.__airlieSetAccent = setAccent;
  }

  // ---------- Font loader ----------
  //
  // Strategy: try T.fontUrl; if it 404s, try other extensions (.woff, .otf,
  // .ttf). If none load, fall back to the Google Font aliased to "TYPEFACE".
  // When a user drops a font, we replace the registration and re-parse glyphs.

  const styleEl = document.createElement('style');
  document.head.appendChild(styleEl);
  function registerType(label) {
    styleEl.textContent = `:root { --type: "${label}", "Newsreader", Georgia, serif; }`;
  }

  async function tryFontUrl(url) {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      const ff = new FontFace('TYPEFACE', buf);
      await ff.load();
      return { ff, buf };
    } catch { return null; }
  }

  function initFontLoader(T) {
    (async () => {
      const candidates = [];
      if (T.fontUrl) {
        candidates.push(airlieUrl(T.fontUrl));
        // Fall-through: try sibling extensions off the same basename.
        const m = T.fontUrl.match(/^(.*)\.(woff2|woff|otf|ttf)$/i);
        if (m) {
          const base = m[1];
          for (const ext of ['woff2', 'woff', 'otf', 'ttf']) {
            const candidate = airlieUrl(`${base}.${ext}`);
            if (!candidates.includes(candidate)) candidates.push(candidate);
          }
        }
      }

      for (const url of candidates) {
        const r = await tryFontUrl(url);
        if (r) {
          document.fonts.add(r.ff);
          registerType('TYPEFACE');
          window.__airlieFontBuf = r.buf;
          document.dispatchEvent(new CustomEvent('typeface:font', { detail: { buf: r.buf } }));
          return;
        }
      }
      // All local candidates failed — fall back to Google.
      const g = T.fallbackGoogleFont;
      if (g && g.cssUrl && g.family) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = g.cssUrl;
        document.head.appendChild(link);
        registerType(g.family);
      }
    })();
  }

  // ---------- Drag & drop font ----------
  function initDragDrop(T) {
    const overlay = document.getElementById('drop-overlay');
    const fileInput = document.getElementById('file-input');
    const trigger = document.getElementById('drop-trigger');

    trigger?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', e => {
      if (e.target.files[0]) loadDroppedFont(e.target.files[0]);
    });

    let depth = 0;
    const hasFile = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    document.addEventListener('dragenter', e => {
      if (!hasFile(e)) return;
      e.preventDefault();
      depth++;
      if (overlay) overlay.hidden = false;
    });
    document.addEventListener('dragover', e => { if (hasFile(e)) e.preventDefault(); });
    document.addEventListener('dragleave', e => {
      if (!hasFile(e)) return;
      depth--;
      if (depth <= 0) { depth = 0; if (overlay) overlay.hidden = true; }
    });
    document.addEventListener('drop', e => {
      if (!hasFile(e)) return;
      e.preventDefault();
      depth = 0;
      if (overlay) overlay.hidden = true;
      const f = e.dataTransfer.files[0];
      if (f) loadDroppedFont(f);
    });

    async function loadDroppedFont(file) {
      const buf = await file.arrayBuffer();
      try {
        [...document.fonts].forEach(f => { if (f.family === 'TYPEFACE') document.fonts.delete(f); });
        const ff = new FontFace('TYPEFACE', buf);
        await ff.load();
        document.fonts.add(ff);
        registerType('TYPEFACE');
        const brand = document.getElementById('brand');
        if (brand) brand.textContent = file.name;
        window.__airlieFontBuf = buf;
        document.dispatchEvent(new CustomEvent('typeface:font', { detail: { buf } }));
      } catch (err) {
        alert('Could not load that font: ' + err.message);
      }
    }
  }

  // ---------- Edit drawer ----------
  function initDrawer(T) {
    const drawer   = document.getElementById('edit-drawer');
    const backdrop = document.getElementById('edit-backdrop');
    const trigger  = document.getElementById('edit-trigger');
    const closeBtn = document.getElementById('edit-close');
    if (!drawer) return;

    function open()  { backdrop.hidden = false; requestAnimationFrame(() => { drawer.hidden = false; }); document.body.classList.add('edit-open'); }
    function close() { drawer.hidden = true; backdrop.hidden = true; document.body.classList.remove('edit-open'); }
    trigger?.addEventListener('click', open);
    closeBtn?.addEventListener('click', close);
    backdrop?.addEventListener('click', close);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !drawer.hidden) close(); });

    if (new URLSearchParams(location.search).get('edit') === '1') open();

    // Dotted-path get/set.
    const getPath = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
    function setPath(obj, path, value) {
      const parts = path.split('.');
      let cur = obj;
      for (let i = 0; i < parts.length - 1; i++) {
        if (cur[parts[i]] == null || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
        cur = cur[parts[i]];
      }
      cur[parts[parts.length - 1]] = value;
    }

    // Field → function(value) to live-update the page.
    const HOOKS = {
      'name': v => {
        document.getElementById('brand') && (document.getElementById('brand').textContent = v);
        document.getElementById('display-name') && (document.getElementById('display-name').textContent = v);
        document.getElementById('buy-heading') && (document.getElementById('buy-heading').textContent = `Get ${v}`);
        document.title = `${v} — ${pageTitle(page)}`;
      },
      'tagline':  v => setText('tagline', v),
      'designer': v => setText('designer', v),
      'year':     v => setText('year', v),
      'spiel':    v => setText('spiel-body', v),
      'sampleText': v => setText('sample', v),
      'accent': v => window.__airlieSetAccent?.(v, true),
      'singlePage': v => { /* needs reload to take effect; drawer prompts */ },
      'stripe.price':       v => setText('price', v),
      'stripe.licenseNote': v => setText('license-note', v),
      'stripe.buyButtonId':    () => window.__airlieMountStripe?.(),
      'stripe.publishableKey': () => window.__airlieMountStripe?.(),
    };
    function setText(id, v) { const el = document.getElementById(id); if (el) el.textContent = v; }

    // Pre-fill from T.
    drawer.querySelectorAll('[data-field]').forEach(el => {
      const path = el.dataset.field;
      const v = getPath(T, path);
      if (el.type === 'checkbox') el.checked = Boolean(v);
      else if (v != null) el.value = v;
    });

    // Wire changes.
    drawer.querySelectorAll('[data-field]').forEach(el => {
      const path = el.dataset.field;
      const evt = (el.type === 'checkbox' || el.type === 'color') ? 'change' : 'input';
      el.addEventListener(evt, () => {
        let v;
        if (el.type === 'checkbox') v = el.checked;
        else if (el.type === 'number') v = Number(el.value);
        else v = el.value;
        setPath(T, path, v);
        HOOKS[path]?.(v);
      });
    });

    // Copy config.yml.
    document.getElementById('edit-copy')?.addEventListener('click', async function () {
      try {
        const yaml = generateConfigYaml(T);
        await navigator.clipboard.writeText(yaml);
        const original = this.textContent;
        this.textContent = 'Copied — paste into config.yml';
        this.classList.add('is-copied');
        setTimeout(() => { this.textContent = original; this.classList.remove('is-copied'); }, 1800);
      } catch (e) {
        alert('Could not copy automatically. Open the console for the config text.');
        console.log(generateConfigYaml(T));
      }
    });
  }

  function generateConfigYaml(T) {
    const header = `# Airlie — typeface microsite config.
# Generated by the in-page editor (?edit=1). Paste this whole file over
# airlie/config.yml on GitHub and commit.
`;
    const body = window.jsyaml?.dump(T, { lineWidth: 100, noRefs: true }) || JSON.stringify(T, null, 2);
    return header + body;
  }

  // ---------- Home ----------
  async function initHome(T, base) {
    // Populate the hero / byline / spiel preview.
    setTextIf('display-name', T.name);
    setTextIf('tagline', T.tagline);
    setTextIf('designer', T.designer);
    setTextIf('year', T.year);
    setTextIf('spiel-body', T.spiel);

    // Legacy single-tier buy CTA on the home page.
    initLegacyBuyCTA(T);

    // Hero in-use strip (first 2 images).
    const strip = document.getElementById('hero-in-use');
    if (strip && T.inUse?.length) {
      strip.innerHTML = T.inUse.slice(0, 2).map(item => `
        <figure class="hero-in-use__item">
          <img src="${esc(airlieUrl(item.src))}" alt="${esc(item.caption || '')}" loading="lazy">
          ${item.caption ? `<figcaption>${esc(item.caption)}</figcaption>` : ''}
        </figure>
      `).join('');
      strip.hidden = false;
    }

    if (T.singlePage) await injectSections(T, base);
  }

  async function injectSections(T, base) {
    const host = document.getElementById('single-page-host');
    if (!host) return;
    const pages = ['specimen', 'in-use', 'glyphs', 'licensing', 'about'];
    for (const p of pages) {
      try {
        const res = await fetch(base + p + '/');
        if (!res.ok) continue;
        const html = await res.text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const main = doc.querySelector('main');
        if (!main) continue;
        const section = document.createElement('section');
        section.id = p;
        section.className = 'single-section';
        section.innerHTML = main.innerHTML;
        host.appendChild(section);
      } catch { /* skip failures silently */ }
    }
    // Re-run page-specific init for each section that was just added.
    if (document.getElementById('sample'))    initSpecimen(T);
    if (document.getElementById('in-use-rail')) initInUse(T);
    if (document.getElementById('glyph-grid')) initGlyphs(T);
    if (document.getElementById('licensing-tiers')) initLicensing(T);
    if (document.getElementById('about-bio')) initAbout(T);
  }

  // Legacy single-tier Stripe CTA on the home page. Only shown when the
  // legacy stripe.buyButtonId is set AND there are no licensing tiers
  // configured — otherwise the two home CTAs point to the licensing page.
  function initLegacyBuyCTA(T) {
    const cfg = T.stripe || {};
    const section = document.getElementById('home-buy');
    const priceEl = document.getElementById('price');
    const noteEl  = document.getElementById('license-note');
    const mount   = document.getElementById('buy-mount');
    if (!section || !mount) return;

    const hasTieredLicensing = T.licensing?.tiers?.some(t => t?.buyButtonId);
    const hasLegacy = Boolean(cfg.buyButtonId && cfg.publishableKey);
    if (hasTieredLicensing || !hasLegacy) { section.hidden = true; return; }

    if (cfg.price)       priceEl.textContent = cfg.price;
    if (cfg.licenseNote) noteEl.textContent  = cfg.licenseNote;
    const buyHeading = document.getElementById('buy-heading');
    if (buyHeading) buyHeading.textContent = `Get ${T.name}`;

    function mount2() {
      mount.innerHTML = '';
      if (!document.querySelector('script[data-stripe-buy]')) {
        const s = document.createElement('script');
        s.async = true; s.src = 'https://js.stripe.com/v3/buy-button.js';
        s.dataset.stripeBuy = '1';
        document.head.appendChild(s);
      }
      const btn = document.createElement('stripe-buy-button');
      btn.setAttribute('buy-button-id', cfg.buyButtonId);
      btn.setAttribute('publishable-key', cfg.publishableKey);
      mount.appendChild(btn);
      section.hidden = false;
    }
    mount2();
    window.__airlieMountStripe = mount2;
  }

  // ---------- Specimen ----------
  function initSpecimen(T) {
    const sample = document.getElementById('sample');
    if (!sample) return;
    sample.textContent = T.sampleText;

    const sizeIn = document.getElementById('size');
    const trackIn = document.getElementById('track');
    const lhIn   = document.getElementById('lh');
    const italic = document.getElementById('italic');
    const sizeOut = document.getElementById('size-out');
    const trackOut = document.getElementById('track-out');
    const lhOut = document.getElementById('lh-out');

    const axisValues = {};
    const featureValues = {};

    function apply() {
      if (sizeIn) sample.style.fontSize = sizeIn.value + 'px';
      if (trackIn) sample.style.letterSpacing = (trackIn.value / 1000) + 'em';
      if (lhIn) sample.style.lineHeight = (lhIn.value / 100).toFixed(2);
      sample.style.fontStyle = italic?.checked ? 'italic' : 'normal';
      sample.style.fontVariationSettings = Object.entries(axisValues).map(([t, v]) => `"${t}" ${v}`).join(', ') || 'normal';
      sample.style.fontFeatureSettings   = Object.entries(featureValues).map(([t, v]) => `"${t}" ${v ? 1 : 0}`).join(', ') || 'normal';
      if (sizeOut)  sizeOut.textContent  = sizeIn.value;
      if (trackOut) trackOut.textContent = trackIn.value;
      if (lhOut)    lhOut.textContent    = (lhIn.value / 100).toFixed(2);
    }
    [sizeIn, trackIn, lhIn, italic].forEach(el => el?.addEventListener('input', apply));

    const axisHost = document.getElementById('axis-controls');
    (T.axes || []).forEach(axis => {
      axisValues[axis.tag] = axis.default;
      if (!axisHost) return;
      const label = document.createElement('label');
      label.innerHTML = `
        <span class="axis-name"><span>${esc(axis.name)} (${esc(axis.tag)})</span><output>${axis.default}</output></span>
        <input type="range" min="${axis.min}" max="${axis.max}" step="${axis.step ?? 1}" value="${axis.default}">
      `;
      const input  = label.querySelector('input');
      const output = label.querySelector('output');
      input.addEventListener('input', () => {
        axisValues[axis.tag] = Number(input.value);
        output.textContent = input.value;
        apply();
      });
      axisHost.appendChild(label);
    });

    const featHost = document.getElementById('feature-controls');
    (T.features || []).forEach(feat => {
      featureValues[feat.tag] = feat.default;
      if (!featHost) return;
      const label = document.createElement('label');
      label.innerHTML = `
        <input type="checkbox" ${feat.default ? 'checked' : ''}>
        <span>${esc(feat.name)} <code>${esc(feat.tag)}</code></span>
      `;
      const input = label.querySelector('input');
      input.addEventListener('change', () => { featureValues[feat.tag] = input.checked; apply(); });
      featHost.appendChild(label);
    });

    apply();
  }

  // ---------- Glyphs ----------
  function initGlyphs(T) {
    const grid = document.getElementById('glyph-grid');
    if (!grid) return;
    const meta = document.getElementById('glyphs-meta');

    const DEFAULT_RANGES = [
      { name: 'Uppercase',   ranges: [[0x41, 0x5A]] },
      { name: 'Lowercase',   ranges: [[0x61, 0x7A]] },
      { name: 'Numerals',    ranges: [[0x30, 0x39]] },
      { name: 'Punctuation', ranges: [[0x21, 0x2F], [0x3A, 0x40], [0x5B, 0x60], [0x7B, 0x7E]] },
      { name: 'Latin-1',     ranges: [[0xA1, 0xFF]] },
    ];

    function renderDefault() {
      grid.innerHTML = '';
      let count = 0;
      DEFAULT_RANGES.forEach(group => {
        const heading = document.createElement('div');
        heading.className = 'glyph-section-label';
        heading.textContent = group.name;
        grid.appendChild(heading);
        group.ranges.forEach(([lo, hi]) => { for (let cp = lo; cp <= hi; cp++) { appendGlyph(cp); count++; } });
      });
      if (meta) meta.textContent = `${count} codepoints · click any glyph to copy`;
    }
    function appendGlyph(cp) {
      const ch = String.fromCodePoint(cp);
      const cell = document.createElement('div');
      cell.className = 'glyph';
      cell.dataset.cp = cp;
      cell.innerHTML = `
        <span class="glyph__char">${ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '&' ? '&amp;' : ch}</span>
        <span class="glyph__code">U+${cp.toString(16).toUpperCase().padStart(4, '0')}</span>
      `;
      cell.addEventListener('click', () => {
        navigator.clipboard?.writeText(ch);
        cell.classList.add('is-copied');
        setTimeout(() => cell.classList.remove('is-copied'), 800);
      });
      grid.appendChild(cell);
    }

    function tryParse(buf) {
      if (typeof opentype === 'undefined') return;
      try {
        const font = opentype.parse(buf);
        const cps = [];
        for (let i = 0; i < font.numGlyphs; i++) {
          const g = font.glyphs.get(i);
          if (typeof g.unicode === 'number') cps.push(g.unicode);
        }
        cps.sort((a, b) => a - b);
        grid.innerHTML = '';
        let last = null;
        cps.forEach(cp => {
          const block = blockNameFor(cp);
          if (block !== last) {
            const h = document.createElement('div');
            h.className = 'glyph-section-label';
            h.textContent = block;
            grid.appendChild(h);
            last = block;
          }
          appendGlyph(cp);
        });
        if (meta) meta.textContent = `${cps.length} codepoints · ${font.names.fontFamily?.en ?? 'font'} · click to copy`;
      } catch (e) { console.warn('opentype parse failed:', e); }
    }

    renderDefault();
    if (window.__airlieFontBuf) tryParse(window.__airlieFontBuf);
    document.addEventListener('typeface:font', e => tryParse(e.detail.buf));
  }

  // ---------- In-use carousel ----------
  function initInUse(T) {
    const rail = document.getElementById('in-use-rail');
    const empty = document.getElementById('in-use-empty');
    if (!rail) return;

    if (!T.inUse || !T.inUse.length) {
      if (empty) empty.hidden = false;
      rail.hidden = true;
      return;
    }
    rail.innerHTML = T.inUse.map(item => `
      <figure class="in-use__slide">
        <img src="${esc(airlieUrl(item.src))}" alt="${esc(item.caption || '')}" loading="lazy">
        <figcaption>
          ${item.caption ? `<span class="in-use__caption">${esc(item.caption)}</span>` : ''}
          ${item.credit ? `<span class="in-use__credit">${esc(item.credit)}</span>` : ''}
        </figcaption>
      </figure>
    `).join('');
  }

  // ---------- Licensing ----------
  function initLicensing(T) {
    const host = document.getElementById('licensing-tiers');
    if (!host) return;
    const L = T.licensing || {};
    const tiers = L.tiers || [];
    const pk = L.publishableKey;

    if (!tiers.length) {
      host.innerHTML = `<p class="licensing-empty">No licensing tiers set. Edit <code>licensing.tiers</code> in <code>config.yml</code>.</p>`;
      return;
    }

    const anyConfigured = tiers.some(t => t.buyButtonId) && pk;
    if (anyConfigured && !document.querySelector('script[data-stripe-buy]')) {
      const s = document.createElement('script');
      s.async = true; s.src = 'https://js.stripe.com/v3/buy-button.js';
      s.dataset.stripeBuy = '1';
      document.head.appendChild(s);
    }

    host.innerHTML = '';
    tiers.forEach(tier => {
      const card = document.createElement('article');
      card.className = 'tier';
      card.innerHTML = `
        <header class="tier__head">
          <h3>${esc(tier.name || 'Tier')}</h3>
          <p class="tier__price">${esc(tier.price || '')}</p>
        </header>
        <p class="tier__note">${esc(tier.note || '')}</p>
        <div class="tier__cta"></div>
      `;
      const cta = card.querySelector('.tier__cta');
      if (tier.buyButtonId && pk) {
        const btn = document.createElement('stripe-buy-button');
        btn.setAttribute('buy-button-id', tier.buyButtonId);
        btn.setAttribute('publishable-key', pk);
        cta.appendChild(btn);
      } else {
        cta.innerHTML = `
          <button class="buy-stub" type="button" disabled>Buy ${esc(tier.name || '')}</button>
          <span class="buy-stub-tag">stub — set buyButtonId</span>
        `;
      }
      host.appendChild(card);
    });

    // EULA download, if present.
    const eulaSlot = document.getElementById('licensing-eula');
    if (eulaSlot) {
      if (L.eulaUrl) eulaSlot.innerHTML = `<a class="eula-link" href="${esc(airlieUrl(L.eulaUrl))}" download>Download EULA</a>`;
      else eulaSlot.innerHTML = `<span class="eula-empty">EULA download link appears when <code>licensing.eulaUrl</code> is set.</span>`;
    }
  }

  // ---------- About ----------
  function initAbout(T) {
    setTextIf('about-spiel', T.spiel);
    setTextIf('about-bio', T.about?.bio);
    setTextIf('about-designer', T.designer);
    setTextIf('about-year', T.year);
    const contact = document.getElementById('about-contact');
    if (contact && T.about?.contact) {
      contact.innerHTML = `<a href="mailto:${esc(T.about.contact)}">${esc(T.about.contact)}</a>`;
    }
    const press = document.getElementById('about-press');
    if (press && T.about?.pressUrl) {
      press.innerHTML = `<a href="${esc(airlieUrl(T.about.pressUrl))}" download>Press kit</a>`;
    }
  }

  // ---------- Helpers ----------
  function setTextIf(id, v) { const el = document.getElementById(id); if (el && v != null) el.textContent = v; }
  function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]); }
  // Resolve a path in config.yml (fontUrl, inUse[].src, eulaUrl, pressUrl) against
  // the airlie root, so sub-pages don't resolve it against their own directory.
  // Absolute URLs pass through untouched.
  function airlieUrl(p) {
    if (!p) return p;
    if (/^(?:[a-z]+:)?\/\//i.test(p) || p.startsWith('/')) return p;
    const base = window.__airlieBase || './';
    return base + p.replace(/^\.\//, '');
  }
})();
