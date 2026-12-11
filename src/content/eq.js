// Applies the equalizer to <video>/<audio> elements on regular pages, so one
// global switch works in every tab without capturing it. Does nothing until the
// equalizer is on and a media element actually plays, and lets the audio
// context sleep while nothing plays.
(() => {
  if (globalThis.__eq12Loaded) return;
  globalThis.__eq12Loaded = true;
  const { createChain, sanitizeSettings } = globalThis.EQ12;

  const ROUTE_DELAY = 300; // ms: let the page set up its own audio first
  const IDLE_SUSPEND = 3000; // ms of silence before the audio context sleeps

  let settings = null;
  let ctx = null;
  let chain = null;
  let bypass = false; // the tab is processed by tab capture instead
  let captureCheck = null;
  let orphaned = false;
  let idleTimer = 0;
  let orphanTimer = 0;
  const routedEls = new Set();
  const handled = new WeakSet(); // routed, skipped or scheduled
  const pending = new Set(); // waiting for a running context
  const stats = { routed: 0, skipped: 0, reason: null, changed: 0 };

  const flat = (s) => ({ ...s, eqOn: false, volume: 100 });
  const effective = () => (!settings.enabled || bypass || orphaned ? flat(settings) : settings);

  function update() {
    if (chain) chain.apply(effective());
  }

  // Media whose audio Web Audio would turn into silence must be left alone.
  function blocker(el) {
    if (el.mediaKeys || el.hasAttribute('data-eq12-drm')) return 'drm';
    if (el.hasAttribute('data-eq12-page')) return 'page-audio';
    const src = el.currentSrc || el.src;
    if (!src || /^(blob|data|mediastream):/.test(src)) return null;
    try {
      if (new URL(src, location.href).origin !== location.origin && !el.crossOrigin) return 'cross-origin';
    } catch (_) { /* unparsable URL: treat as same origin */ }
    return null;
  }

  function skip(el, reason) {
    stats.skipped++;
    stats.reason = reason;
    handled.add(el);
  }

  // If the extension is disabled or updated, this script is cut off from it
  // while the audio graph keeps running: fall back to flat settings.
  function watchOrphan() {
    if (orphanTimer) return;
    orphanTimer = setInterval(() => {
      if (chrome.runtime?.id) return;
      orphaned = true;
      clearInterval(orphanTimer);
      update();
    }, 5000);
  }

  function ensureContext() {
    if (ctx) return;
    ctx = new AudioContext({ latencyHint: 'interactive' });
    chain = createChain(ctx);
    chain.apply(effective(), true);
    watchOrphan();
  }

  function connect(el) {
    if (!el.isConnected && el.paused) return;
    const why = blocker(el);
    if (why) { skip(el, why); return; }
    try {
      ctx.createMediaElementSource(el).connect(chain.input);
      el.setAttribute('data-eq12-routed', '');
      routedEls.add(el);
      stats.routed++;
    } catch (_) {
      skip(el, 'page-audio'); // the page already routes it through Web Audio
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
  function waitForGesture() {
    ['pointerdown', 'keydown'].forEach((t) => addEventListener(t, onGesture, { capture: true, once: true }));
  }

  // Ask once per frame whether the tab is processed by tab capture (it may have
  // been captured before this page loaded).
  function checkCapture() {
    if (!captureCheck) {
      captureCheck = chrome.runtime.sendMessage({ type: 'isCaptured' })
        .then((r) => { bypass = !!r?.captured; update(); })
        .catch(() => {});
    }
    return captureCheck;
  }

  function route(el) {
    if (!settings?.enabled || orphaned || handled.has(el)) return;
    const why = blocker(el);
    if (why) { skip(el, why); return; }
    handled.add(el);
    setTimeout(async () => {
      const late = blocker(el); // e.g. the page has set up its own Web Audio meanwhile
      if (late) { skip(el, late); return; }
      await checkCapture();
      ensureContext();
      if (ctx.state === 'running') { connect(el); return; }
      pending.add(el);
      ctx.resume().then(flushPending).catch(waitForGesture);
      waitForGesture();
    }, ROUTE_DELAY);
  }

  function scan() {
    document.querySelectorAll('video, audio').forEach((el) => {
      if (!el.paused) route(el);
    });
  }

  const isPlaying = (el) => !el.paused && !el.ended;

  // Sleep while nothing routed is playing; wake up on the next play.
  function scheduleIdleCheck() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      routedEls.forEach((el) => { if (!el.isConnected && el.paused) routedEls.delete(el); });
      if (ctx && ctx.state === 'running' && ![...routedEls].some(isPlaying)) ctx.suspend();
    }, IDLE_SUSPEND);
  }

  document.addEventListener('play', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLMediaElement)) return;
    if (routedEls.has(el)) {
      clearTimeout(idleTimer);
      if (ctx.state === 'suspended') ctx.resume().catch(waitForGesture);
    } else {
      route(el);
    }
  }, true);
  ['pause', 'ended', 'emptied'].forEach((t) => document.addEventListener(t, (e) => {
    if (routedEls.has(e.target)) scheduleIdleCheck();
  }, true));
  // A routed element switched to media Web Audio cannot play: report it so the
  // popup can offer tab capture.
  document.addEventListener('loadstart', (e) => {
    if (routedEls.has(e.target) && blocker(e.target) && blocker(e.target) !== 'page-audio') {
      stats.changed++;
      stats.reason = blocker(e.target);
    }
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

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id) return false;
    switch (msg?.type) {
      case 'apply': // live preview from the popup, before it is saved
        setSettings(msg.settings);
        return false;
      case 'captureBypass':
        bypass = !!msg.on;
        captureCheck = Promise.resolve();
        update();
        return false;
      case 'eqStatus': {
        const reply = () => sendResponse({
          ...stats,
          media: hasMedia(),
          state: ctx?.state ?? 'none',
          // waiting for a click: queued elements, or a playing one the context cannot wake up for
          pending: pending.size + (ctx?.state === 'suspended' && [...routedEls].some(isPlaying) ? 1 : 0),
        });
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
