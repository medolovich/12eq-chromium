// Shared constants and helpers. A classic script (no import/export) so it can be
// loaded both as a content script and from ES modules (see shared.js).
(() => {
  const BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 6000, 8000, 12000, 16000];

  const GAIN_MIN = -12;
  const GAIN_MAX = 12;
  const VOLUME_MAX = 400; // percent
  const Q = 1.1;

  const PRESETS = {
    flat:       { name: 'Flat',         gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    bass:       { name: 'Bass',           gains: [7, 6, 5, 3, 1, 0, 0, 0, 0, 0, 0, 0] },
    bassTreble: { name: 'Bass & treble',   gains: [6, 5, 3, 1, 0, -1, -1, 0, 2, 3, 4, 5] },
    rock:       { name: 'Rock',           gains: [5, 4, 3, 1, -1, -2, -1, 1, 3, 4, 4, 4] },
    pop:        { name: 'Pop',           gains: [-1, 0, 2, 3, 4, 3, 1, 0, 0, 1, 1, 1] },
    electronic: { name: 'Electronic',   gains: [6, 5, 2, 0, -2, 0, 1, 2, 3, 4, 4, 5] },
    hiphop:     { name: 'Hip-hop',       gains: [6, 6, 4, 2, -1, -1, 1, 0, 1, 2, 2, 2] },
    jazz:       { name: 'Jazz',          gains: [3, 2, 1, 2, -1, -1, 0, 1, 2, 3, 3, 3] },
    classical:  { name: 'Classical',      gains: [4, 3, 2, 1, 0, 0, 0, 0, 1, 2, 3, 4] },
    vocal:      { name: 'Vocal',         gains: [-3, -2, -1, 0, 2, 4, 5, 4, 2, 1, 0, -1] },
    treble:     { name: 'Treble',         gains: [0, 0, 0, 0, 0, 0, 1, 3, 5, 6, 7, 7] },
    night:      { name: 'Night',        gains: [-4, -3, -2, 0, 1, 2, 3, 2, 1, 0, -1, -2] },
  };

  const DEFAULT_SETTINGS = {
    gains: PRESETS.flat.gains.slice(),
    volume: 100,
    eqOn: true,
    limiter: true,
    preset: 'flat',
    enabled: false, // global on/off for all tabs
  };

  function formatFreq(f) {
    return f >= 1000 ? `${+(f / 1000).toFixed(1)}k` : String(f);
  }

  function filterTypeFor(index) {
    if (index === 0) return 'lowshelf';
    if (index === BANDS.length - 1) return 'highshelf';
    return 'peaking';
  }

  function sanitizeSettings(raw) {
    const s = { ...DEFAULT_SETTINGS, ...(raw || {}) };
    const gains = Array.isArray(s.gains) ? s.gains : [];
    s.gains = BANDS.map((_, i) => clamp(Number(gains[i]) || 0, GAIN_MIN, GAIN_MAX));
    s.volume = clamp(Number(s.volume) || 0, 0, VOLUME_MAX);
    s.eqOn = s.eqOn !== false;
    s.limiter = s.limiter !== false;
    s.enabled = s.enabled === true;
    return s;
  }

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  globalThis.EQ12 = {
    BANDS, GAIN_MIN, GAIN_MAX, VOLUME_MAX, Q, PRESETS, DEFAULT_SETTINGS,
    formatFreq, filterTypeFor, sanitizeSettings, clamp,
  };
})();
