// Applies the equalizer to <video>/<audio> elements on regular pages, so one
// global switch works in every tab without capturing it. Does nothing until the
// equalizer is on and a media element actually plays.
(() => {
  if (globalThis.__eq12Loaded) return;
  globalThis.__eq12Loaded = true;
  const { createChain, sanitizeSettings } = globalThis.EQ12;

  let settings = null;
  let ctx = null;
  let chain = null;
  let bypass = false; // the tab is processed by tab capture instead
  const routed = new WeakSet();
  const skipped = new WeakSet();
  const pending = new Set();
  const stats = { routed: 0, skipped: 0, reason: null };

  const effective = () =>
    (!settings.enabled || bypass ? { ...settings, eqOn: false, volume: 100 } : settings);

  function update() {
    if (chain) chain.apply(effective());
  }

  // Media whose audio Web Audio would turn into silence must be left alone.
  function blocker(el) {
    if (el.mediaKeys) return 'drm';
    const src = el.currentSrc || el.src;
    if (!src || /^(blob|data|mediastream):/.test(src)) return null;
    try {
      if (new URL(src, location.href).origin !== location.origin && !el.crossOrigin) return 'cross-origin';
    } catch (_) { /* unparsable URL: treat as same origin */ }
    return null;
  }

  function ensureContext() {
    if (ctx) return;
    ctx = new AudioContext({ latencyHint: 'interactive' });
    chain = createChain(ctx);
    chain.apply(effective(), true);
  }

  function connect(el) {
    try {
      ctx.createMediaElementSource(el).connect(chain.input);
      routed.add(el);
      stats.routed++;
    } catch (_) {
      // The page already routes this element through its own Web Audio graph.
      skipped.add(el);
      stats.skipped++;
      stats.reason = 'page-audio';
    }
  }

  // Routing an element into a suspended AudioContext would mute it, so wait
  // until the context runs (it may need a click or key press on the page).
  function flushPending() {
    if (!ctx || ctx.state !== 'running') return;
    pending.forEach(connect);
    pending.clear();
  }
  function onGesture() {
    if (ctx) ctx.resume().then(flushPending).catch(() => {});
  }

  function route(el) {
    if (!settings?.enabled || routed.has(el) || skipped.has(el) || pending.has(el)) return;
    const why = blocker(el);
    if (why) {
      skipped.add(el);
      stats.skipped++;
      stats.reason = why;
      return;
    }
    ensureContext();
    if (ctx.state === 'running') {
      connect(el);
      return;
    }
    pending.add(el);
    ctx.resume().then(flushPending).catch(() => {});
    ['pointerdown', 'keydown'].forEach((t) => addEventListener(t, onGesture, { capture: true, once: true }));
  }

  function scan() {
    document.querySelectorAll('video, audio').forEach((el) => {
      if (!el.paused) route(el);
    });
  }

  document.addEventListener('play', (e) => {
    if (e.target instanceof HTMLMediaElement) route(e.target);
  }, true);

  function setSettings(raw) {
    const wasOn = settings?.enabled;
    settings = sanitizeSettings(raw);
    update();
    if (settings.enabled && !wasOn) scan();
  }

  chrome.storage.local.get('settings').then(({ settings: s }) => setSettings(s));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) setSettings(changes.settings.newValue);
  });

  const hasMedia = () => stats.routed > 0 || stats.skipped > 0 || !!document.querySelector('video, audio');

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    switch (msg?.type) {
      case 'apply': // live preview from the popup, before it is saved
        setSettings(msg.settings);
        return false;
      case 'captureBypass':
        bypass = !!msg.on;
        update();
        return false;
      case 'eqStatus': {
        const reply = () => sendResponse({ ...stats, media: hasMedia(), pending: pending.size });
        // Frames with media answer first; the top frame answers last as a fallback.
        if (hasMedia()) { reply(); return false; }
        if (window === top) { setTimeout(reply, 60); return true; }
        return false;
      }
      case 'spectrum':
        if (!chain || stats.routed === 0) return false;
        sendResponse({ data: chain.spectrum(msg.bins || 48) });
        return false;
      default:
        return false;
    }
  });
})();
