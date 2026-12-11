// ES-module view of core.js for the popup, service worker and offscreen document.
import './core.js';
import './chain.js';

export const {
  BANDS, GAIN_MIN, GAIN_MAX, VOLUME_MAX, Q, PRESETS, DEFAULT_SETTINGS,
  formatFreq, filterTypeFor, sanitizeSettings, clamp,
} = globalThis.EQ12;
export const { createChain } = globalThis.EQ12;
