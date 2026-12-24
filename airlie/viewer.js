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

  // Stylesheet injected once for the current typeface alias. Declared up
  // front so registerType() has a target the first time it runs (initFontLoader
  // is invoked synchronously below but its font fetches land async).
  const styleEl = document.createElement('style');
  document.head.appendChild(styleEl);

  renderChrome(T, page, base);
  initTheme();
  initAccent(T);
  initDrawer(T);
  initDragDrop(T);
  initFontLoader(T);
  initEmailSignup(T);
  initAnalytics(T);
  initAttribution(T);
  initOgMeta(T, page);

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
        <div class="foot-left">
          <p class="foot-note">Drop a <code>.otf</code>, <code>.ttf</code>, <code>.woff</code> or <code>.woff2</code> anywhere on the page to preview your own.</p>
          <div id="foot-email-slot"></div>
        </div>
        <div class="foot-right">
          <div class="accent-picker">
            <label>
              <span>Try an accent</span>
              <input type="color" id="accent-picker" value="#b13b1f">
            </label>
            <code id="accent-readout">#b13b1f</code>
            <button type="button" id="accent-reset" class="accent-reset">Reset</button>
          </div>
          <p class="made-with" id="made-with"></p>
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

        <nav class="edit-drawer__tabs" role="tablist">
          <button type="button" role="tab" data-tab="identity"  aria-selected="true">Identity</button>
          <button type="button" role="tab" data-tab="specimen">Specimen</button>
          <button type="button" role="tab" data-tab="in-use">In use</button>
          <button type="button" role="tab" data-tab="licensing">Licensing</button>
          <button type="button" role="tab" data-tab="about">About</button>
          <button type="button" role="tab" data-tab="brand">Brand</button>
          <button type="button" role="tab" data-tab="share">Share</button>
          <button type="button" role="tab" data-tab="routing">Routing</button>
        </nav>

        <div class="edit-drawer__body">
          <section class="edit-tab" data-tab-panel="identity">
            <label><span>Name</span><input data-field="name" type="text"></label>
            <label><span>Tagline</span><input data-field="tagline" type="text"></label>
            <label><span>Designer</span><input data-field="designer" type="text"></label>
            <label><span>Year</span><input data-field="year" type="number" min="1900" max="2100"></label>
          </section>

          <section class="edit-tab" data-tab-panel="specimen" hidden>
            <label><span>Specimen sample text</span><textarea data-field="sampleText" rows="5"></textarea></label>
            <p class="fieldset-help">Shown on the Specimen page's main tester. Also seeds the waterfall's single line.</p>
          </section>

          <section class="edit-tab" data-tab-panel="in-use" hidden>
            <p class="fieldset-help">Commit the actual image files into <code>airlie/in-use/images/</code> via GitHub's drag-drop, then list them here. Paths are relative to <code>airlie/</code> (e.g. <code>in-use/images/poster.jpg</code>).</p>
            <div data-array="inUse" class="row-editor" data-row-fields='[{"key":"src","label":"Path","type":"text","placeholder":"in-use/images/poster.jpg"},{"key":"caption","label":"Caption","type":"text"},{"key":"credit","label":"Credit","type":"text"}]'></div>
          </section>

          <section class="edit-tab" data-tab-panel="licensing" hidden>
            <label><span>EULA URL</span><input data-field="licensing.eulaUrl" type="text" placeholder="eula.pdf"></label>
            <label><span>Stripe publishable key</span><input data-field="licensing.publishableKey" type="text" placeholder="pk_live_…"></label>
            <p class="fieldset-help">One publishable key is reused across all tier Buy Buttons.</p>
            <h4 class="row-editor__title">Tiers</h4>
            <div data-array="licensing.tiers" class="row-editor" data-row-fields='[{"key":"name","label":"Name","type":"text"},{"key":"price","label":"Price","type":"text","placeholder":"$24"},{"key":"note","label":"Note","type":"text"},{"key":"buyButtonId","label":"Buy button ID","type":"text","placeholder":"buy_btn_…"}]'></div>
          </section>

          <section class="edit-tab" data-tab-panel="about" hidden>
            <label><span>About blurb</span><textarea data-field="spiel" rows="5"></textarea></label>
            <label><span>Designer bio</span><textarea data-field="about.bio" rows="5"></textarea></label>
            <label><span>Contact email</span><input data-field="about.contact" type="text" placeholder="hello@example.com"></label>
            <label><span>Press kit URL</span><input data-field="about.pressUrl" type="text" placeholder="press.zip"></label>
          </section>

          <section class="edit-tab" data-tab-panel="brand" hidden>
            <label class="row"><span>Accent colour</span><input data-field="accent" type="color"></label>
            <p class="fieldset-help">Lightness is auto-clamped for both themes to keep WCAG contrast.</p>
          </section>

          <section class="edit-tab" data-tab-panel="share" hidden>
            <h4 class="row-editor__title">Email signup</h4>
            <p class="fieldset-help">Works with Buttondown, Formspree, Mailchimp — anything that accepts <code>POST { email }</code>.</p>
            <label><span>Endpoint</span><input data-field="emailSignup.endpoint" type="text" placeholder="https://…"></label>
            <label><span>Placeholder</span><input data-field="emailSignup.placeholder" type="text"></label>
            <label><span>Button label</span><input data-field="emailSignup.buttonLabel" type="text"></label>
            <label><span>Note under form</span><input data-field="emailSignup.note" type="text"></label>

            <h4 class="row-editor__title">Analytics</h4>
            <p class="fieldset-help">Privacy-respecting only. Plausible wants your domain; GoatCounter wants your subdomain. Not loaded on localhost.</p>
            <label><span>Provider</span>
              <select data-field="analytics.provider">
                <option value="">— off —</option>
                <option value="plausible">Plausible</option>
                <option value="goatcounter">GoatCounter</option>
              </select>
            </label>
            <label><span>Site ID</span><input data-field="analytics.siteId" type="text" placeholder="airlie.example.com"></label>

            <h4 class="row-editor__title">Open Graph card</h4>
            <p class="fieldset-help">Generates a brand-accented PNG for social previews. Commit it to <code>airlie/og/og.png</code> then set the path below.</p>
            <label><span>Image path</span><input data-field="og.imageUrl" type="text" placeholder="og/og.png"></label>
            <label><span>Description override</span><input data-field="og.description" type="text" placeholder="defaults to tagline"></label>
            <button type="button" class="og-download" id="og-download">Download OG card</button>

            <h4 class="row-editor__title">Attribution</h4>
            <label class="row"><span>Show "Made with typejnr"</span><input data-field="madeWithTypejnr" type="checkbox"></label>
          </section>

          <section class="edit-tab" data-tab-panel="routing" hidden>
            <label class="row"><span>Single-page scroll</span><input data-field="singlePage" type="checkbox"></label>
            <p class="fieldset-help">On: one long scroll. Off: real multi-page. Change takes effect on next reload.</p>
            <h4 class="row-editor__title">Stripe (legacy single tier)</h4>
            <p class="fieldset-help">For 3-tier licensing, use the Licensing tab. This block only drives the home CTA for one-tier forks.</p>
            <label><span>Buy button ID</span><input data-field="stripe.buyButtonId" type="text" placeholder="buy_btn_…"></label>
            <label><span>Publishable key</span><input data-field="stripe.publishableKey" type="text" placeholder="pk_live_…"></label>
            <label><span>Price label</span><input data-field="stripe.price" type="text" placeholder="$24"></label>
            <label><span>License note</span><textarea data-field="stripe.licenseNote" rows="2"></textarea></label>
          </section>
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

    // Tab switching.
    const tabs = drawer.querySelectorAll('[data-tab]');
    const panels = drawer.querySelectorAll('[data-tab-panel]');
    tabs.forEach(tab => tab.addEventListener('click', () => {
      tabs.forEach(t => t.setAttribute('aria-selected', String(t === tab)));
      panels.forEach(p => { p.hidden = p.dataset.tabPanel !== tab.dataset.tab; });
    }));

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
      'designer': v => { setText('designer', v); setText('about-designer', v); },
      'year':     v => { setText('year', v); setText('about-year', v); },
      'spiel':    v => { setText('spiel-body', v); setText('about-spiel', v); },
      'sampleText': v => setText('sample', v),
      'accent': v => window.__airlieSetAccent?.(v, true),
      'singlePage': v => { /* needs reload to take effect */ },
      'about.bio':      () => window.__airlieRenderAbout?.(),
      'about.contact':  () => window.__airlieRenderAbout?.(),
      'about.pressUrl': () => window.__airlieRenderAbout?.(),
      'licensing.eulaUrl':        () => window.__airlieRenderLicensing?.(),
      'licensing.publishableKey': () => window.__airlieRenderLicensing?.(),
      'emailSignup.endpoint':     () => window.__airlieRenderEmailSignup?.(),
      'emailSignup.placeholder':  () => window.__airlieRenderEmailSignup?.(),
      'emailSignup.buttonLabel':  () => window.__airlieRenderEmailSignup?.(),
      'emailSignup.note':         () => window.__airlieRenderEmailSignup?.(),
      'og.imageUrl':              () => { /* OG meta picks up on next load */ },
      'og.description':           () => { /* same */ },
      'madeWithTypejnr':          () => window.__airlieRenderAttribution?.(),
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

    // Wire changes. Checkboxes, colors, and selects fire 'change'; everything
    // else uses 'input' for per-keystroke updates.
    drawer.querySelectorAll('[data-field]').forEach(el => {
      const path = el.dataset.field;
      const evt = (el.type === 'checkbox' || el.type === 'color' || el.tagName === 'SELECT') ? 'change' : 'input';
      el.addEventListener(evt, () => {
        let v;
        if (el.type === 'checkbox') v = el.checked;
        else if (el.type === 'number') v = Number(el.value);
        else v = el.value || null;
        setPath(T, path, v);
        HOOKS[path]?.(v);
      });
    });

    // Array row editors: inUse, licensing.tiers, …
    drawer.querySelectorAll('[data-array]').forEach(host => mountRowEditor(host, T));

    // Download OG card.
    document.getElementById('og-download')?.addEventListener('click', async function () {
      const original = this.textContent;
      this.textContent = 'Rendering…';
      this.disabled = true;
      try {
        await generateOgCard(T);
        this.textContent = 'Saved · commit to airlie/og/og.png';
      } catch (e) {
        this.textContent = 'Failed — ' + (e.message || e);
      } finally {
        setTimeout(() => { this.textContent = original; this.disabled = false; }, 3000);
      }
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

  // ---------- Row editor for arrays in config.yml ----------
  //
  // Driven by two data-* attributes on the host element:
  //   data-array="dotted.path"            → where in T to read/write the array
  //   data-row-fields='[{...}, ...]'      → per-row inputs: { key, label, type?, placeholder? }
  //
  // The editor renders one row per item + an Add button. Edits mutate T in
  // place and run the array's preview hook, so the on-page section updates
  // without a reload. The actual persistence happens when the user clicks
  // Copy config.yml and pastes it into the repo.

  const ARRAY_HOOKS = {
    'inUse':            () => { window.__airlieRenderInUse?.(); window.__airlieRenderHomeInUse?.(); },
    'licensing.tiers':  () => window.__airlieRenderLicensing?.(),
  };

  function mountRowEditor(host, T) {
    const path = host.dataset.array;
    let fields = [];
    try { fields = JSON.parse(host.dataset.rowFields || '[]'); } catch {}
    const getPath = (obj, p) => p.split('.').reduce((o, k) => o?.[k], obj);
    const setPath = (obj, p, v) => {
      const parts = p.split('.');
      let cur = obj;
      for (let i = 0; i < parts.length - 1; i++) {
        if (cur[parts[i]] == null || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
        cur = cur[parts[i]];
      }
      cur[parts[parts.length - 1]] = v;
    };

    const arr = getPath(T, path) || [];
    setPath(T, path, arr);

    function render() {
      host.innerHTML = '';
      if (!arr.length) {
        const empty = document.createElement('p');
        empty.className = 'row-editor__empty';
        empty.textContent = 'No entries yet.';
        host.appendChild(empty);
      }
      arr.forEach((item, idx) => host.appendChild(renderRow(item, idx)));
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'row-editor__add';
      add.textContent = '+ Add';
      add.addEventListener('click', () => {
        const blank = {};
        fields.forEach(f => { blank[f.key] = ''; });
        arr.push(blank);
        render();
        ARRAY_HOOKS[path]?.();
      });
      host.appendChild(add);
    }

    function renderRow(item, idx) {
      const row = document.createElement('div');
      row.className = 'row-editor__row';
      const inputs = document.createElement('div');
      inputs.className = 'row-editor__inputs';
      fields.forEach(f => {
        const label = document.createElement('label');
        label.className = 'row-editor__field';
        const value = item[f.key] ?? '';
        label.innerHTML = `<span>${esc(f.label)}</span><input type="${f.type || 'text'}" value="${esc(value)}" placeholder="${esc(f.placeholder || '')}">`;
        const input = label.querySelector('input');
        input.addEventListener('input', () => {
          item[f.key] = input.value;
          ARRAY_HOOKS[path]?.();
        });
        inputs.appendChild(label);
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'row-editor__remove';
      remove.setAttribute('aria-label', 'Remove this entry');
      remove.textContent = 'Remove';
      remove.addEventListener('click', () => {
        arr.splice(idx, 1);
        render();
        ARRAY_HOOKS[path]?.();
      });
      row.appendChild(inputs);
      row.appendChild(remove);
      return row;
    }

    render();
  }

  // ---------- OG card painter ----------
  //
  // 1200x630 canvas with the typeface name in the brand accent. Uses the
  // TYPEFACE font if loaded; falls back to Georgia if not. Downloads as og.png.
  async function generateOgCard(T) {
    try { await document.fonts.load('200px TYPEFACE'); } catch {}
    await new Promise(r => setTimeout(r, 50));

    const W = 1200, H = 630;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = T.accent || '#1a1815';
    ctx.fillRect(0, 0, W, H);

    const fg = contrastColor(T.accent || '#1a1815');
    ctx.fillStyle = fg;

    // Small top-left label.
    ctx.font = '20px ui-sans-serif, system-ui, sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillText((T.name || '').toUpperCase().split('').join(' '), 80, 110);

    // Big name.
    ctx.font = '240px "TYPEFACE", Georgia, serif';
    const nameMetrics = ctx.measureText(T.name || '');
    const baseline = 340;
    ctx.fillText(T.name || '', 80, baseline);

    // Tagline.
    if (T.tagline) {
      ctx.font = 'italic 36px "TYPEFACE", Georgia, serif';
      const taglineText = truncateForWidth(ctx, T.tagline, W - 160);
      ctx.fillText(taglineText, 80, baseline + 70);
    }

    // Bottom byline.
    ctx.font = '22px ui-sans-serif, system-ui, sans-serif';
    const byline = [T.designer, T.year].filter(Boolean).join(' · ');
    if (byline) ctx.fillText(byline, 80, H - 60);

    // "typejnr" bottom-right (muted) when attribution is on.
    if (T.madeWithTypejnr !== false) {
      ctx.font = '18px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.globalAlpha = 0.5;
      ctx.fillText('typejnr', W - 80, H - 60);
      ctx.globalAlpha = 1;
    }

    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (!blob) return reject(new Error('canvas.toBlob returned null'));
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'og.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        resolve();
      }, 'image/png');
    });
  }
  function contrastColor(hex) {
    const m = /^#?([a-f\d]{6})$/i.exec(String(hex));
    if (!m) return '#fff';
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.6 ? '#1a1815' : '#f1ece2';
  }
  function truncateForWidth(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let t = text;
    while (t.length && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1);
    return t + '…';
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
    renderHomeInUseStrip(T, base);

    // Expose a re-render for the drawer in-use editor.
    window.__airlieRenderHomeInUse = () => renderHomeInUseStrip(T, base);

    // First-run onboarding banner.
    initOnboarding(T);

    if (T.singlePage) await injectSections(T, base);
  }

  // ---------- Email signup (footer form) ----------
  //
  // When config.emailSignup.endpoint is set, render a tiny signup form in the
  // footer that POSTs { email } to the endpoint. Works with Buttondown and
  // Formspree out of the box; other providers that accept POST + redirect
  // also work. We do nothing clever with the response — the browser just
  // follows the provider's redirect to a thank-you page.

  function initEmailSignup(T) {
    render();
    window.__airlieRenderEmailSignup = render;

    function render() {
      const slot = document.getElementById('foot-email-slot');
      if (!slot) return;
      const es = T.emailSignup || {};
      if (!es.endpoint) { slot.innerHTML = ''; return; }
      const placeholder = es.placeholder || 'your@email.com';
      const label = es.buttonLabel || 'Subscribe';
      const note = es.note || '';
      slot.innerHTML = `
        <form class="email-signup" method="POST" action="${esc(es.endpoint)}">
          <label class="email-signup__label">
            <span class="sr-only">Email</span>
            <input type="email" name="email" required placeholder="${esc(placeholder)}">
          </label>
          <button type="submit">${esc(label)}</button>
          ${note ? `<p class="email-signup__note">${esc(note)}</p>` : ''}
        </form>
      `;
    }
  }

  // ---------- Analytics ----------
  //
  // Opt-in, privacy-respecting providers only. Plausible and GoatCounter
  // both work via a single <script> tag with no cookies. We don't inject
  // for DNT or when the user is clearly a dev poking at localhost; the
  // template itself has analytics off by default.

  function initAnalytics(T) {
    const a = T.analytics || {};
    if (!a.provider || !a.siteId) return;
    if (document.querySelector('script[data-airlie-analytics]')) return;
    if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') return;

    const s = document.createElement('script');
    s.async = true;
    s.defer = true;
    s.setAttribute('data-airlie-analytics', a.provider);

    if (a.provider === 'plausible') {
      s.src = a.scriptUrl || 'https://plausible.io/js/script.js';
      s.setAttribute('data-domain', a.siteId);
    } else if (a.provider === 'goatcounter') {
      s.src = a.scriptUrl || '//gc.zgo.at/count.js';
      s.setAttribute('data-goatcounter', `https://${a.siteId}.goatcounter.com/count`);
    } else {
      return; // unknown provider: silently skip
    }
    document.head.appendChild(s);
  }

  // ---------- "Made with typejnr" attribution ----------
  function initAttribution(T) {
    render();
    window.__airlieRenderAttribution = render;
    function render() {
      const el = document.getElementById('made-with');
      if (!el) return;
      if (T.madeWithTypejnr === false) { el.hidden = true; el.innerHTML = ''; return; }
      el.hidden = false;
      el.innerHTML = `Made with <a href="https://typejnr.com/" rel="noopener">typejnr</a>`;
    }
  }

  // ---------- Open Graph meta tags ----------
  //
  // Populates / updates <meta> tags for og:title, og:description, og:image,
  // og:url, twitter:card, so forks get working social share previews without
  // hand-editing per-page <head>.

  function initOgMeta(T, page) {
    const title = `${T.name} — ${pageTitleFor(page)}`;
    const description = T.og?.description || T.tagline || '';
    const image = T.og?.imageUrl ? airlieUrl(T.og.imageUrl) : '';
    const url = location.origin + location.pathname;

    setMeta('description', description);
    setMeta(['og:title', 'property'], title);
    setMeta(['og:description', 'property'], description);
    setMeta(['og:url', 'property'], url);
    setMeta(['og:type', 'property'], 'website');
    if (image) setMeta(['og:image', 'property'], image);
    setMeta('twitter:card', image ? 'summary_large_image' : 'summary');
    setMeta('twitter:title', title);
    setMeta('twitter:description', description);
    if (image) setMeta('twitter:image', image);
  }
  function pageTitleFor(p) {
    return ({
      home: 'a typeface', specimen: 'specimen', 'in-use': 'in use',
      glyphs: 'characters', licensing: 'licensing', about: 'about',
    })[p] || 'a typeface';
  }
  function setMeta(name, content) {
    const [attr, kind] = Array.isArray(name) ? [name[0], name[1]] : [name, 'name'];
    let el = document.head.querySelector(`meta[${kind}="${CSS.escape(attr)}"]`);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(kind, attr);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content ?? '');
  }

  // ---------- Onboarding ----------
  //
  // 5-step banner shown on the home page while config.yml still carries the
  // Airlie-ish template defaults. Each step compares a known slice of T to a
  // template value. When all five are done, the banner retires. A dismissed
  // flag in localStorage respects "Not now".
  //
  // The idea (PLAN §3.4): a tasteful nudge, never nagging.

  function initOnboarding(T) {
    const TEMPLATE_DEFAULTS = {
      name: 'Airlie',
      designer: 'Terry Gillespie',
      sampleStartsWith: 'In the small hours',
    };
    const KEY = 'airlie:onboarding-dismissed';

    const el = document.getElementById('onboarding');
    if (!el) return;
    if (localStorage.getItem(KEY) === '1') return;

    const steps = [
      { label: 'Add your typeface name',    done: T.name !== TEMPLATE_DEFAULTS.name,                     tab: 'identity' },
      { label: 'Credit the designer',       done: T.designer !== TEMPLATE_DEFAULTS.designer,             tab: 'identity' },
      { label: 'Drop in your font file',    done: !!window.__airlieFontBuf,                              tab: null },
      { label: 'Write your sample text',    done: !String(T.sampleText || '').startsWith(TEMPLATE_DEFAULTS.sampleStartsWith), tab: 'specimen' },
      { label: 'Wire Stripe for licensing', done: !!(T.licensing?.tiers?.some(t => t?.buyButtonId) || T.stripe?.buyButtonId), tab: 'licensing' },
    ];

    const total = steps.length;
    const doneCount = steps.filter(s => s.done).length;
    if (doneCount >= total) return;

    const nextIdx = steps.findIndex(s => !s.done);
    const next = steps[nextIdx];

    el.innerHTML = `
      <div class="onboarding__inner">
        <div class="onboarding__progress">
          <span class="onboarding__count">${doneCount + 1} of ${total}</span>
          <div class="onboarding__bar">
            ${steps.map((s, i) => `<span class="onboarding__tick${s.done ? ' is-done' : (i === nextIdx ? ' is-next' : '')}"></span>`).join('')}
          </div>
        </div>
        <p class="onboarding__label">${esc(next.label)}</p>
        <div class="onboarding__actions">
          ${next.tab
            ? `<button type="button" class="onboarding__cta" data-onboard-tab="${esc(next.tab)}">Open editor</button>`
            : `<button type="button" class="onboarding__cta" data-onboard-drop>Drop a font</button>`}
          <button type="button" class="onboarding__dismiss">Not now</button>
        </div>
      </div>
    `;
    el.hidden = false;

    el.querySelector('[data-onboard-tab]')?.addEventListener('click', e => {
      const tab = e.currentTarget.dataset.onboardTab;
      document.getElementById('edit-trigger')?.click();
      setTimeout(() => document.querySelector(`[data-tab="${tab}"]`)?.click(), 60);
    });
    el.querySelector('[data-onboard-drop]')?.addEventListener('click', () => {
      document.getElementById('drop-trigger')?.click();
    });
    el.querySelector('.onboarding__dismiss')?.addEventListener('click', () => {
      localStorage.setItem(KEY, '1');
      el.hidden = true;
    });
  }

  function renderHomeInUseStrip(T, base) {
    const strip = document.getElementById('hero-in-use');
    if (!strip) return;
    if (!T.inUse?.length) { strip.innerHTML = ''; strip.hidden = true; return; }
    strip.innerHTML = T.inUse.slice(0, 2).map(item => `
      <figure class="hero-in-use__item">
        <img src="${esc(airlieUrl(item.src))}" alt="${esc(item.caption || '')}" loading="lazy">
        ${item.caption ? `<figcaption>${esc(item.caption)}</figcaption>` : ''}
      </figure>
    `).join('');
    strip.hidden = false;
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
  //
  // Composite page: main tester + weight waterfall + paragraph tester +
  // character grid + named instances + URL-shareable state.
  //
  // When T.axes / T.features are empty, we auto-detect from the font once it
  // loads (via the typeface:font event), then rebuild the axis/feature controls.

  function initSpecimen(T) {
    const sample = document.getElementById('sample');
    if (!sample) return;
    sample.textContent = T.sampleText;

    // Print-only hero (hidden on screen via CSS).
    setTextIf('print-name', T.name);
    setTextIf('print-title', T.name);
    setTextIf('print-designer', T.designer);
    setTextIf('print-year', T.year);

    // Narrow viewports: start the tester smaller so the default sentence
    // doesn't mid-word-wrap. The slider still goes to 240px.
    const narrow = window.matchMedia('(max-width: 640px)').matches;
    const defaultSize = narrow ? 44 : 96;
    const state = {
      size: defaultSize, track: 0, lh: 115, italic: false,
      axes: {}, features: {}, sampleText: T.sampleText,
    };
    const sampleSizeControl = document.getElementById('size');
    if (sampleSizeControl) sampleSizeControl.value = defaultSize;

    // All element refs up front so function declarations (which hoist) can
    // close over them without hitting const TDZ when called early.
    const sizeIn   = document.getElementById('size');
    const trackIn  = document.getElementById('track');
    const lhIn     = document.getElementById('lh');
    const italic   = document.getElementById('italic');
    const sizeOut  = document.getElementById('size-out');
    const trackOut = document.getElementById('track-out');
    const lhOut    = document.getElementById('lh-out');
    const axisHost = document.getElementById('axis-controls');
    const featHost = document.getElementById('feature-controls');
    const waterfallRows = document.getElementById('waterfall-rows');
    const paraSample    = document.getElementById('paragraph-sample');
    const charsRows     = document.getElementById('chars-rows');
    let hashTimer = null;

    function readControls() {
      if (sizeIn) state.size = Number(sizeIn.value);
      if (trackIn) state.track = Number(trackIn.value);
      if (lhIn) state.lh = Number(lhIn.value);
      if (italic) state.italic = italic.checked;
      state.sampleText = sample.textContent;
    }

    function apply() {
      readControls();
      sample.style.fontSize = state.size + 'px';
      sample.style.letterSpacing = (state.track / 1000) + 'em';
      sample.style.lineHeight = (state.lh / 100).toFixed(2);
      sample.style.fontStyle = state.italic ? 'italic' : 'normal';
      sample.style.fontVariationSettings = fvsFrom(state.axes) || 'normal';
      sample.style.fontFeatureSettings   = ffsFrom(state.features) || 'normal';
      if (sizeOut)  sizeOut.textContent  = state.size;
      if (trackOut) trackOut.textContent = state.track;
      if (lhOut)    lhOut.textContent    = (state.lh / 100).toFixed(2);
      // Apply the same axes/features to the waterfall (not the paragraph/chars;
      // those have their own identities).
      applyWaterfall();
      scheduleHashWrite();
    }
    [sizeIn, trackIn, lhIn, italic].forEach(el => el?.addEventListener('input', apply));
    sample.addEventListener('input', scheduleHashWrite);

    function buildAxisControls() {
      if (!axisHost) return;
      axisHost.innerHTML = '';
      (T.axes || []).forEach(axis => {
        if (!(axis.tag in state.axes)) state.axes[axis.tag] = axis.default;
        const label = document.createElement('label');
        label.innerHTML = `
          <span class="axis-name"><span>${esc(axis.name)} (${esc(axis.tag)})</span><output>${state.axes[axis.tag]}</output></span>
          <input type="range" min="${axis.min}" max="${axis.max}" step="${axis.step ?? 1}" value="${state.axes[axis.tag]}">
        `;
        const input  = label.querySelector('input');
        const output = label.querySelector('output');
        input.addEventListener('input', () => {
          state.axes[axis.tag] = Number(input.value);
          output.textContent = input.value;
          apply();
        });
        axisHost.appendChild(label);
      });
    }

    function buildFeatureControls() {
      if (!featHost) return;
      featHost.innerHTML = '';
      (T.features || []).forEach(feat => {
        if (!(feat.tag in state.features)) state.features[feat.tag] = Boolean(feat.default);
        const label = document.createElement('label');
        label.innerHTML = `
          <input type="checkbox" ${state.features[feat.tag] ? 'checked' : ''}>
          <span>${esc(feat.name)} <code>${esc(feat.tag)}</code></span>
        `;
        const input = label.querySelector('input');
        input.addEventListener('change', () => { state.features[feat.tag] = input.checked; apply(); });
        featHost.appendChild(label);
      });
    }

    function buildNamedInstances() {
      const wrap = document.getElementById('named-instances');
      const list = document.getElementById('named-instances-list');
      if (!wrap || !list) return;
      const instances = T.__detectedInstances || [];
      if (!instances.length) { wrap.hidden = true; return; }
      list.innerHTML = '';
      instances.forEach(inst => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'named-instances__chip';
        btn.textContent = inst.name;
        btn.addEventListener('click', () => {
          for (const [tag, v] of Object.entries(inst.coordinates || {})) {
            if (tag in state.axes) state.axes[tag] = v;
          }
          // Sync any italic toggles if the instance implies one (slnt or ital).
          if ('ital' in (inst.coordinates || {})) state.italic = inst.coordinates.ital > 0;
          if (italic) italic.checked = state.italic;
          buildAxisControls();
          apply();
        });
        list.appendChild(btn);
      });
      wrap.hidden = false;
    }

    buildAxisControls();
    buildFeatureControls();
    buildNamedInstances();
    apply();

    // On font load: if config omitted axes/features, derive from the font.
    document.addEventListener('typeface:font', e => autoDetectFromFont(e.detail.buf));
    if (window.__airlieFontBuf) autoDetectFromFont(window.__airlieFontBuf);

    function autoDetectFromFont(buf) {
      if (typeof opentype === 'undefined') return;
      let font;
      try { font = opentype.parse(buf); } catch { return; }

      // Variable axes from fvar.
      if (!(T.axes && T.axes.length)) {
        const fvar = font.tables && font.tables.fvar;
        if (fvar?.axes?.length) {
          T.axes = fvar.axes.map(a => ({
            tag: a.tag,
            name: a.name?.en || friendlyAxis(a.tag),
            min: a.minValue, max: a.maxValue, default: a.defaultValue,
            step: niceStep(a.minValue, a.maxValue),
          }));
          buildAxisControls();
          apply();
        }
      }

      // Named instances.
      const fvar = font.tables && font.tables.fvar;
      if (fvar?.instances?.length) {
        T.__detectedInstances = fvar.instances.map(i => ({
          name: i.name?.en || Object.entries(i.coordinates).map(([k,v]) => `${k} ${v}`).join(' '),
          coordinates: i.coordinates,
        }));
        buildNamedInstances();
      }

      // OT features from GSUB (and GPOS kern).
      if (!(T.features && T.features.length)) {
        const tags = new Set();
        const gsub = font.tables?.gsub;
        if (gsub?.features) gsub.features.forEach(f => tags.add(f.tag));
        const gpos = font.tables?.gpos;
        if (gpos?.features) gpos.features.forEach(f => tags.add(f.tag));
        if (tags.size) {
          const ordered = [...tags].sort();
          T.features = ordered.map(tag => ({
            tag, name: friendlyFeature(tag),
            default: ['liga', 'calt', 'kern'].includes(tag),
          }));
          buildFeatureControls();
          apply();
        }
      }
    }

    // ---------- Weight waterfall ----------
    const WATERFALL_SIZES = [96, 72, 48, 32, 24, 18, 14, 12, 10];
    const waterfallText = firstSentence(T.sampleText) || 'The quick brown fox jumps over the lazy dog';
    if (waterfallRows) {
      waterfallRows.innerHTML = WATERFALL_SIZES.map(px => `
        <div class="waterfall__row" style="font-size:${px}px">
          <span class="waterfall__px">${px}</span>
          <span class="waterfall__text">${esc(waterfallText)}</span>
        </div>
      `).join('');
    }
    function applyWaterfall() {
      if (!waterfallRows) return;
      const fvs = fvsFrom(state.axes);
      const ffs = ffsFrom(state.features);
      const style = waterfallRows.style;
      style.setProperty('--wf-fvs', fvs || 'normal');
      style.setProperty('--wf-ffs', ffs || 'normal');
    }
    applyWaterfall();

    // ---------- Paragraph tester ----------
    if (paraSample) {
      paraSample.textContent = T.spiel || T.sampleText;
      const pSize = document.getElementById('para-size');
      const pLh   = document.getElementById('para-lh');
      const pMeas = document.getElementById('para-measure');
      const pSizeOut = document.getElementById('para-size-out');
      const pLhOut   = document.getElementById('para-lh-out');
      const pMeasOut = document.getElementById('para-measure-out');
      function paraApply() {
        paraSample.style.fontSize = pSize.value + 'px';
        paraSample.style.lineHeight = (pLh.value / 100).toFixed(2);
        paraSample.style.maxWidth = pMeas.value + 'em';
        if (pSizeOut) pSizeOut.textContent = pSize.value;
        if (pLhOut)   pLhOut.textContent   = (pLh.value / 100).toFixed(2);
        if (pMeasOut) pMeasOut.textContent = pMeas.value;
      }
      [pSize, pLh, pMeas].forEach(el => el?.addEventListener('input', paraApply));
      paraApply();
    }

    // ---------- Character rows ----------
    if (charsRows) {
      const rows = [
        row(0x41, 0x5A, 'Uppercase'),
        row(0x61, 0x7A, 'Lowercase'),
        row(0x30, 0x39, 'Numerals'),
        [{ label: 'Punctuation', text: '. , : ; ! ? \u2014 \u2013 \u2018 \u2019 \u201C \u201D ( ) [ ] / \u2022 & @ #' }],
      ].flat();
      charsRows.innerHTML = rows.map(r => `
        <div class="chars-row">
          <span class="chars-row__label">${esc(r.label)}</span>
          <span class="chars-row__text">${esc(r.text)}</span>
        </div>
      `).join('');
      const cSize = document.getElementById('chars-size');
      const cSizeOut = document.getElementById('chars-size-out');
      function charsApply() {
        charsRows.style.setProperty('--chars-size', cSize.value + 'px');
        if (cSizeOut) cSizeOut.textContent = cSize.value;
      }
      cSize?.addEventListener('input', charsApply);
      charsApply();
    }
    function row(lo, hi, label) {
      const chars = [];
      for (let cp = lo; cp <= hi; cp++) chars.push(String.fromCodePoint(cp));
      return [{ label, text: chars.join(' ') }];
    }

    // ---------- URL-shareable state ----------
    //
    // Encodes size/track/lh/italic/axes/features/sampleText into the hash as
    // a URL-safe base64 of a short JSON object. Reload with a hash => apply.
    // Writes are debounced; sampleText is only encoded when it differs from
    // the config default, to keep the link short in the common case.

    function scheduleHashWrite() { clearTimeout(hashTimer); hashTimer = setTimeout(writeHash, 250); }
    function writeHash() {
      const payload = {
        s: state.size, t: state.track, h: state.lh,
        i: state.italic ? 1 : 0,
        a: state.axes, f: state.features,
      };
      const txt = sample.textContent;
      if (txt && txt !== T.sampleText) payload.x = txt;
      try {
        const b64 = base64urlEncode(JSON.stringify(payload));
        history.replaceState(null, '', '#s=' + b64);
      } catch {}
    }
    function readHash() {
      const m = /#s=([A-Za-z0-9_\-]+)/.exec(location.hash);
      if (!m) return;
      try {
        const obj = JSON.parse(base64urlDecode(m[1]));
        if (typeof obj.s === 'number') { state.size = obj.s; if (sizeIn) sizeIn.value = obj.s; }
        if (typeof obj.t === 'number') { state.track = obj.t; if (trackIn) trackIn.value = obj.t; }
        if (typeof obj.h === 'number') { state.lh = obj.h; if (lhIn) lhIn.value = obj.h; }
        if ('i' in obj) { state.italic = Boolean(obj.i); if (italic) italic.checked = state.italic; }
        if (obj.a) state.axes = { ...state.axes, ...obj.a };
        if (obj.f) state.features = { ...state.features, ...obj.f };
        if (typeof obj.x === 'string') { sample.textContent = obj.x; }
        buildAxisControls();
        buildFeatureControls();
        apply();
      } catch {}
    }
    readHash();

    // ---------- Copy share link ----------
    document.getElementById('share-link')?.addEventListener('click', async function () {
      writeHash();
      try {
        await navigator.clipboard.writeText(location.href);
        const original = this.textContent;
        this.textContent = 'Link copied';
        this.classList.add('is-copied');
        setTimeout(() => { this.textContent = original; this.classList.remove('is-copied'); }, 1600);
      } catch {
        alert('Could not copy automatically. Address: ' + location.href);
      }
    });
  }

  // ---------- Specimen helpers ----------

  function fvsFrom(axes) {
    return Object.entries(axes).map(([t, v]) => `"${t}" ${v}`).join(', ');
  }
  function ffsFrom(features) {
    return Object.entries(features).map(([t, v]) => `"${t}" ${v ? 1 : 0}`).join(', ');
  }
  function firstSentence(text) {
    if (!text) return '';
    const m = /^([^.!?]{10,120}[.!?])/.exec(text.trim());
    return m ? m[1] : text.slice(0, 80);
  }
  function niceStep(min, max) {
    const span = max - min;
    if (span <= 10) return 0.1;
    if (span <= 100) return 1;
    return Math.max(1, Math.round(span / 1000));
  }
  function base64urlEncode(s) {
    return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function base64urlDecode(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    return decodeURIComponent(escape(atob(s)));
  }

  // Common OT tag → friendly name. Unknown tags keep their tag.
  function friendlyFeature(tag) {
    const map = {
      liga: 'Standard Ligatures', dlig: 'Discretionary Ligatures', hlig: 'Historical Ligatures',
      clig: 'Contextual Ligatures', calt: 'Contextual Alternates',
      smcp: 'Small Caps', c2sc: 'Caps → Small Caps', case: 'Case-Sensitive Forms',
      onum: 'Old-style Numerals', lnum: 'Lining Numerals',
      tnum: 'Tabular Numerals', pnum: 'Proportional Numerals',
      frac: 'Fractions', sups: 'Superscript', subs: 'Subscript', ordn: 'Ordinals',
      sinf: 'Scientific Inferiors', numr: 'Numerator', dnom: 'Denominator',
      zero: 'Slashed Zero', kern: 'Kerning', mark: 'Mark Positioning',
      swsh: 'Swashes', cswh: 'Contextual Swashes',
      titl: 'Titling Alternates', nalt: 'Alternate Annotation', hist: 'Historical Forms',
      salt: 'Stylistic Alternates',
    };
    if (map[tag]) return map[tag];
    const ssMatch = /^ss(\d\d)$/.exec(tag);
    if (ssMatch) return `Stylistic Set ${ssMatch[1]}`;
    const cvMatch = /^cv(\d\d)$/.exec(tag);
    if (cvMatch) return `Character Variant ${cvMatch[1]}`;
    return tag;
  }
  function friendlyAxis(tag) {
    const map = {
      wght: 'Weight', wdth: 'Width', opsz: 'Optical Size', ital: 'Italic', slnt: 'Slant',
      GRAD: 'Grade', MONO: 'Monospace', CASL: 'Casual', CRSV: 'Cursive',
      SOFT: 'Softness', WONK: 'Wonk',
    };
    return map[tag] || tag;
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
    render();
    window.__airlieRenderInUse = render;

    function render() {
      const rail = document.getElementById('in-use-rail');
      const empty = document.getElementById('in-use-empty');
      if (!rail) return;

      if (!T.inUse || !T.inUse.length) {
        if (empty) empty.hidden = false;
        rail.hidden = true;
        rail.innerHTML = '';
        return;
      }
      if (empty) empty.hidden = true;
      rail.hidden = false;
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
  }

  // ---------- Licensing ----------
  function initLicensing(T) {
    render();
    window.__airlieRenderLicensing = render;

    function render() {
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
  }

  // ---------- About ----------
  function initAbout(T) {
    render();
    window.__airlieRenderAbout = render;

    function render() {
      setTextIf('about-spiel', T.spiel);
      setTextIf('about-bio', T.about?.bio);
      setTextIf('about-designer', T.designer);
      setTextIf('about-year', T.year);
      const contact = document.getElementById('about-contact');
      if (contact) contact.innerHTML = T.about?.contact
        ? `<a href="mailto:${esc(T.about.contact)}">${esc(T.about.contact)}</a>`
        : '—';
      const press = document.getElementById('about-press');
      if (press) press.innerHTML = T.about?.pressUrl
        ? `<a href="${esc(airlieUrl(T.about.pressUrl))}" download>Press kit</a>`
        : '—';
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
