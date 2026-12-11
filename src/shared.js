// Общие константы для попапа, фонового воркера и offscreen-документа.

export const BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 6000, 8000, 12000, 16000];

export const GAIN_MIN = -12;
export const GAIN_MAX = 12;
export const VOLUME_MAX = 400; // проценты
export const Q = 1.1;

export const PRESETS = {
  flat:       { name: 'Ровно',         gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  bass:       { name: 'Бас',           gains: [7, 6, 5, 3, 1, 0, 0, 0, 0, 0, 0, 0] },
  bassTreble: { name: 'Бас и верха',   gains: [6, 5, 3, 1, 0, -1, -1, 0, 2, 3, 4, 5] },
  rock:       { name: 'Рок',           gains: [5, 4, 3, 1, -1, -2, -1, 1, 3, 4, 4, 4] },
  pop:        { name: 'Поп',           gains: [-1, 0, 2, 3, 4, 3, 1, 0, 0, 1, 1, 1] },
  electronic: { name: 'Электроника',   gains: [6, 5, 2, 0, -2, 0, 1, 2, 3, 4, 4, 5] },
  hiphop:     { name: 'Хип-хоп',       gains: [6, 6, 4, 2, -1, -1, 1, 0, 1, 2, 2, 2] },
  jazz:       { name: 'Джаз',          gains: [3, 2, 1, 2, -1, -1, 0, 1, 2, 3, 3, 3] },
  classical:  { name: 'Классика',      gains: [4, 3, 2, 1, 0, 0, 0, 0, 1, 2, 3, 4] },
  vocal:      { name: 'Голос',         gains: [-3, -2, -1, 0, 2, 4, 5, 4, 2, 1, 0, -1] },
  treble:     { name: 'Верха',         gains: [0, 0, 0, 0, 0, 0, 1, 3, 5, 6, 7, 7] },
  night:      { name: 'Ночной',        gains: [-4, -3, -2, 0, 1, 2, 3, 2, 1, 0, -1, -2] },
};

export const DEFAULT_SETTINGS = {
  gains: PRESETS.flat.gains.slice(),
  volume: 100,
  eqOn: true,
  limiter: true,
  preset: 'flat',
};

export function formatFreq(f) {
  return f >= 1000 ? `${+(f / 1000).toFixed(1)}k` : String(f);
}

export function filterTypeFor(index) {
  if (index === 0) return 'lowshelf';
  if (index === BANDS.length - 1) return 'highshelf';
  return 'peaking';
}

export function sanitizeSettings(raw) {
  const s = { ...DEFAULT_SETTINGS, ...(raw || {}) };
  const gains = Array.isArray(s.gains) ? s.gains : [];
  s.gains = BANDS.map((_, i) => clamp(Number(gains[i]) || 0, GAIN_MIN, GAIN_MAX));
  s.volume = clamp(Number(s.volume) || 0, 0, VOLUME_MAX);
  s.eqOn = s.eqOn !== false;
  s.limiter = s.limiter !== false;
  return s;
}

export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}
