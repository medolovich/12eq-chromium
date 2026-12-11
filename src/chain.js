// Reusable Web Audio processing chain:
//   input -> [active EQ bands] -> gain -> [limiter] -> destination
//                                               \-> analyser (on demand)
// A classic script (no import/export): used by the offscreen document (tab
// capture) and by the content script (media elements on regular pages).
(() => {
  const { BANDS, Q, filterTypeFor, sanitizeSettings } = globalThis.EQ12;

  const SMOOTH = 0.03; // s, parameter glide to avoid clicks
  const PRUNE_DELAY = 250; // ms before silent nodes are removed from the chain
  const TAP_IDLE = 1000; // ms without spectrum requests before the analyser is detached

  function createChain(ac) {
    const input = ac.createGain();
    const gain = ac.createGain();
    const filters = BANDS.map((freq, i) => {
      const f = ac.createBiquadFilter();
      f.type = filterTypeFor(i);
      f.frequency.value = freq;
      f.Q.value = Q;
      f.gain.value = 0;
      return f;
    });
    const limiter = ac.createDynamicsCompressor();
    limiter.threshold.value = -1;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;

    let route = null;
    let routeFilters = [];
    let tail = null;
    let analyser = null;
    let settings = null;
    let pruneTimer = 0;
    let tapTimer = 0;

    // Only nodes that actually change the sound are processed: a band at 0 dB is
    // transparent, the limiter is only needed when the signal can get louder.
    function needed(s) {
      const active = s.eqOn ? filters.filter((_, i) => s.gains[i] !== 0) : [];
      const louder = s.volume > 100 || (s.eqOn && s.gains.some((g) => g > 0));
      return { filters: active, limiter: s.limiter && louder };
    }

    function rewire(list, useLimiter) {
      const key = list.map((f) => f.frequency.value).join(',') + ':' + useLimiter;
      if (key === route) return;
      const nodes = [input, ...list, gain];
      if (useLimiter) nodes.push(limiter);
      // All changes in one task, so the audio thread sees them at once.
      input.disconnect();
      filters.forEach((f) => f.disconnect());
      gain.disconnect();
      limiter.disconnect();
      for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
      tail = nodes[nodes.length - 1];
      tail.connect(ac.destination);
      if (analyser) tail.connect(analyser);
      route = key;
      routeFilters = list;
    }

    function apply(raw, immediate = false) {
      const s = sanitizeSettings(raw);
      settings = s;
      const now = ac.currentTime;
      const set = (param, value) => {
        if (immediate) param.value = value;
        else param.setTargetAtTime(value, now, SMOOTH);
      };
      const need = needed(s);
      if (immediate) {
        rewire(need.filters, need.limiter);
      } else {
        // New nodes join immediately (transparent at 0 dB, then glide to their
        // gain); unneeded ones leave once their gain has glided back to 0.
        const union = filters.filter((f) => routeFilters.includes(f) || need.filters.includes(f));
        rewire(union, need.limiter || tail === limiter);
        clearTimeout(pruneTimer);
        pruneTimer = setTimeout(() => {
          const n = needed(settings);
          rewire(n.filters, n.limiter);
        }, PRUNE_DELAY);
      }
      filters.forEach((f, i) => set(f.gain, s.eqOn ? s.gains[i] : 0));
      set(gain.gain, s.volume / 100);
    }

    const freqBuf = new Uint8Array(1024);
    // Spectrum as `bins` log-spaced bars (20 Hz .. 20 kHz), 0..255.
    function spectrum(bins) {
      if (!analyser) {
        analyser = ac.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.75;
        analyser.minDecibels = -90;
        analyser.maxDecibels = -10;
        tail.connect(analyser);
      }
      clearTimeout(tapTimer);
      tapTimer = setTimeout(() => {
        try { tail.disconnect(analyser); } catch (_) { /* already disconnected */ }
        analyser = null;
      }, TAP_IDLE);

      analyser.getByteFrequencyData(freqBuf);
      const nyquist = ac.sampleRate / 2;
      const out = new Array(bins);
      for (let b = 0; b < bins; b++) {
        const f0 = 20 * Math.pow(1000, b / bins);
        const f1 = 20 * Math.pow(1000, (b + 1) / bins);
        const i0 = Math.floor((f0 / nyquist) * freqBuf.length);
        const i1 = Math.min(freqBuf.length, Math.max(i0 + 1, Math.ceil((f1 / nyquist) * freqBuf.length)));
        let max = 0;
        for (let i = i0; i < i1; i++) if (freqBuf[i] > max) max = freqBuf[i];
        out[b] = max;
      }
      return out;
    }

    function dispose() {
      clearTimeout(pruneTimer);
      clearTimeout(tapTimer);
      try { input.disconnect(); tail && tail.disconnect(); } catch (_) { /* already disconnected */ }
    }

    return { input, apply, spectrum, dispose };
  }

  globalThis.EQ12.createChain = createChain;
})();
