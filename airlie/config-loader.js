// Loads config.yml, parses with js-yaml, exposes window.TYPEFACE and a
// window.typefaceReady Promise. viewer.js awaits that Promise before booting.
//
// Legacy escape hatch: if something sets window.TYPEFACE before this file
// runs (e.g. a forked config.js), we skip the YAML fetch and use what's there.

window.typefaceReady = (async () => {
  if (window.TYPEFACE) return window.TYPEFACE;

  // Resolve config.yml and all other airlie-root assets (fonts, in-use images,
  // EULA, etc.) against this script's location, not the current page — so
  // sub-pages (/specimen/, /in-use/, …) still hit files at the airlie root.
  const me = document.querySelector('script[data-airlie-loader]');
  if (!me) throw new Error('config-loader.js must carry data-airlie-loader');
  const base = new URL('.', me.src).toString();
  window.__airlieBase = base;

  // js-yaml is expected to be loaded by the page via vendor/js-yaml.min.js
  // before this script runs. Both scripts are `defer`, so we poll briefly in
  // case ordering ever gets re-arranged.
  if (!window.jsyaml) {
    for (let i = 0; i < 50 && !window.jsyaml; i++) await new Promise(r => setTimeout(r, 20));
    if (!window.jsyaml) throw new Error('js-yaml not loaded — ensure vendor/js-yaml.min.js is included before config-loader.js');
  }

  let text;
  try {
    const res = await fetch(base + 'config.yml', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    text = await res.text();
  } catch (e) {
    showConfigError(`Could not fetch config.yml — ${e.message}`);
    throw e;
  }

  let data;
  try {
    data = window.jsyaml.load(text);
  } catch (e) {
    showConfigError(`config.yml is not valid YAML — ${e.message}`);
    throw e;
  }

  // Shape fill-ins so downstream code never has to null-check.
  data.axes ??= [];
  data.features ??= [];
  data.inUse ??= [];
  data.licensing ??= { tiers: [] };
  data.licensing.tiers ??= [];
  data.about ??= {};
  data.stripe ??= {};
  data.emailSignup ??= {};
  data.analytics ??= {};
  data.og ??= {};
  data.madeWithTypejnr = data.madeWithTypejnr !== false;
  data.fallbackGoogleFont ??= null;
  data.singlePage = Boolean(data.singlePage);

  window.TYPEFACE = data;
  return data;
})();

function showConfigError(msg) {
  const run = () => {
    const el = document.createElement('div');
    el.setAttribute('role', 'alert');
    el.style.cssText = [
      'position:fixed', 'top:0', 'left:0', 'right:0', 'z-index:9999',
      'padding:12px 16px', 'background:#b13b1f', 'color:#fff',
      'font:13px/1.4 ui-sans-serif,system-ui,sans-serif', 'text-align:center',
    ].join(';');
    el.textContent = msg;
    document.body.appendChild(el);
  };
  if (document.body) run();
  else document.addEventListener('DOMContentLoaded', run, { once: true });
}
