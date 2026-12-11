import {
  BANDS, GAIN_MIN, GAIN_MAX, VOLUME_MAX, Q, PRESETS,
  formatFreq, filterTypeFor, sanitizeSettings, clamp,
} from '../shared.js';

const $ = (id) => document.getElementById(id);
const app = document.querySelector('.app');
const els = {
  power: $('power'), powerLabel: $('powerLabel'), tabTitle: $('tabTitle'), notice: $('notice'),
  bands: $('bands'), presets: $('presets'), volume: $('volume'), volumeValue: $('volumeValue'),
  eqOn: $('eqOn'), limiter: $('limiter'), reset: $('reset'), viz: $('viz'),
};

let settings = sanitizeSettings();
let tab = null;
let active = false;
const sliders = [];

// ---------- Хранилище и отправка настроек ----------

let saveTimer = 0;
let applyQueued = false;
function commit() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => chrome.storage.local.set({ settings }), 150);
  if (!applyQueued) {
    applyQueued = true;
    requestAnimationFrame(() => {
      applyQueued = false;
      chrome.runtime.sendMessage({ target: 'offscreen', type: 'apply', settings }).catch(() => {});
    });
  }
  drawCurveCache = null;
}

function detectPreset() {
  const match = Object.entries(PRESETS).find(([, p]) => p.gains.every((g, i) => g === settings.gains[i]));
  settings.preset = match ? match[0] : 'custom';
}

// ---------- Вертикальные ползунки ----------

function buildBands() {
  BANDS.forEach((freq, i) => {
    const band = document.createElement('div');
    band.className = 'band';
    band.innerHTML = `
      <div class="band-value"></div>
      <div class="vslider" tabindex="0" role="slider" aria-orientation="vertical"
           aria-valuemin="${GAIN_MIN}" aria-valuemax="${GAIN_MAX}" aria-label="${formatFreq(freq)} Гц">
        <div class="track"></div><div class="zero"></div><div class="fill"></div><div class="thumb"></div>
      </div>
      <div class="band-freq">${formatFreq(freq)}</div>`;
    els.bands.append(band);

    const el = band.querySelector('.vslider');
    const s = { band, el, fill: el.querySelector('.fill'), thumb: el.querySelector('.thumb'), value: band.querySelector('.band-value') };
    sliders.push(s);

    const setFromY = (clientY) => {
      const r = el.getBoundingClientRect();
      const t = clamp((clientY - r.top) / r.height, 0, 1);
      setGain(i, Math.round((GAIN_MAX - t * (GAIN_MAX - GAIN_MIN)) * 2) / 2);
    };
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      el.classList.add('dragging');
      setFromY(e.clientY);
    });
    el.addEventListener('pointermove', (e) => { if (el.hasPointerCapture(e.pointerId)) setFromY(e.clientY); });
    el.addEventListener('pointerup', () => el.classList.remove('dragging'));
    el.addEventListener('dblclick', () => setGain(i, 0));
    el.addEventListener('wheel', (e) => { e.preventDefault(); setGain(i, settings.gains[i] + (e.deltaY < 0 ? 0.5 : -0.5)); }, { passive: false });
    el.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 3 : 0.5;
      const map = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: 3, PageDown: -3 };
      if (e.key in map) { e.preventDefault(); setGain(i, settings.gains[i] + map[e.key]); }
      if (e.key === 'Home' || e.key === '0') { e.preventDefault(); setGain(i, 0); }
    });
  });
}

function setGain(i, value) {
  const v = clamp(value, GAIN_MIN, GAIN_MAX);
  if (v === settings.gains[i]) return;
  settings.gains[i] = v;
  detectPreset();
  renderBand(i);
  renderPresets();
  commit();
}

function renderBand(i) {
  const s = sliders[i];
  const g = settings.gains[i];
  const pos = (GAIN_MAX - g) / (GAIN_MAX - GAIN_MIN) * 100; // % сверху
  s.thumb.style.top = `${pos}%`;
  s.fill.style.top = `${Math.min(pos, 50)}%`;
  s.fill.style.height = `${Math.abs(pos - 50)}%`;
  s.value.textContent = g === 0 ? '0' : `${g > 0 ? '+' : '−'}${Math.abs(g)}`;
  s.band.classList.toggle('changed', g !== 0);
  s.el.setAttribute('aria-valuenow', String(g));
  s.el.setAttribute('aria-valuetext', `${g} дБ`);
}

// ---------- Пресеты ----------

function buildPresets() {
  for (const [key, p] of Object.entries(PRESETS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.dataset.key = key;
    b.textContent = p.name;
    b.addEventListener('click', () => {
      settings.gains = p.gains.slice();
      settings.preset = key;
      if (!settings.eqOn) { settings.eqOn = true; els.eqOn.checked = true; app.classList.remove('eq-off'); }
      sliders.forEach((_, i) => renderBand(i));
      renderPresets();
      commit();
    });
    els.presets.append(b);
  }
}

function renderPresets() {
  els.presets.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c.dataset.key === settings.preset));
}

// ---------- Громкость и переключатели ----------

function renderVolume() {
  const v = settings.volume;
  els.volume.value = String(v);
  els.volume.style.setProperty('--pos', `${(v / VOLUME_MAX) * 100}%`);
  els.volumeValue.textContent = `${v}%`;
  els.volumeValue.classList.toggle('boost', v > 100);
}

els.volume.addEventListener('input', () => {
  let v = Number(els.volume.value);
  if (Math.abs(v - 100) <= 5) v = 100; // «прилипание» к 100%
  settings.volume = v;
  renderVolume();
  commit();
});
els.volume.addEventListener('dblclick', () => { settings.volume = 100; renderVolume(); commit(); });

els.eqOn.addEventListener('change', () => {
  settings.eqOn = els.eqOn.checked;
  app.classList.toggle('eq-off', !settings.eqOn);
  commit();
});
els.limiter.addEventListener('change', () => { settings.limiter = els.limiter.checked; commit(); });
els.reset.addEventListener('click', () => {
  settings = sanitizeSettings({ limiter: settings.limiter });
  renderAll();
  commit();
});

function renderAll() {
  sliders.forEach((_, i) => renderBand(i));
  renderPresets();
  renderVolume();
  els.eqOn.checked = settings.eqOn;
  els.limiter.checked = settings.limiter;
  app.classList.toggle('eq-off', !settings.eqOn);
}

// ---------- Включение для вкладки ----------

function showNotice(text) {
  els.notice.hidden = !text;
  els.notice.textContent = text || '';
}

function renderPower() {
  els.power.setAttribute('aria-pressed', String(active));
  els.powerLabel.textContent = active ? 'Вкл' : 'Выкл';
  els.power.title = active ? 'Выключить для этой вкладки' : 'Включить для этой вкладки';
}

els.power.addEventListener('click', async () => {
  if (!tab) return;
  els.power.disabled = true;
  showNotice('');
  try {
    let res;
    if (active) {
      res = await chrome.runtime.sendMessage({ type: 'stop', tabId: tab.id });
    } else {
      const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
      res = await chrome.runtime.sendMessage({ type: 'start', tabId: tab.id, streamId });
    }
    if (res && res.ok === false) throw new Error(res.error);
    active = !active;
  } catch (e) {
    showNotice(humanError(e));
  } finally {
    els.power.disabled = false;
    renderPower();
  }
});

function humanError(e) {
  const m = String(e?.message || e);
  if (/Chrome pages|cannot be captured|chrome:\/\/|brave:\/\/|extension/i.test(m)) {
    return 'Эту страницу нельзя захватить: браузер не разрешает расширениям обрабатывать звук служебных страниц и магазина расширений.';
  }
  if (/active stream/i.test(m)) return 'Звук этой вкладки уже захвачен другим расширением или записью экрана.';
  if (/invoked|activeTab|permission/i.test(m)) return 'Нет доступа к вкладке. Закройте и снова откройте окно расширения на нужной вкладке.';
  return `Не удалось включить: ${m}`;
}

// ---------- Визуализация: спектр + кривая АЧХ ----------

const W = els.viz.width;
const H = els.viz.height;
const g2d = els.viz.getContext('2d');
const BINS = 64;
const peaks = new Float32Array(BINS);
let spectrum = null;
let drawCurveCache = null;

const curveCtx = new OfflineAudioContext(1, 1, 48000);
const curveFilters = BANDS.map((f, i) => {
  const n = curveCtx.createBiquadFilter();
  n.type = filterTypeFor(i); n.frequency.value = f; n.Q.value = Q;
  return n;
});
const CURVE_POINTS = 260;
const curveFreqs = new Float32Array(CURVE_POINTS).map((_, i) => 20 * Math.pow(1000, i / (CURVE_POINTS - 1)));

function responseDb() {
  const mag = new Float32Array(CURVE_POINTS);
  const phase = new Float32Array(CURVE_POINTS);
  const total = new Float32Array(CURVE_POINTS).fill(0);
  curveFilters.forEach((f, i) => {
    f.gain.value = settings.eqOn ? settings.gains[i] : 0;
    f.getFrequencyResponse(curveFreqs, mag, phase);
    for (let k = 0; k < CURVE_POINTS; k++) total[k] += 20 * Math.log10(mag[k]);
  });
  return total;
}

const xOf = (freq) => (Math.log(freq / 20) / Math.log(1000)) * W;
const yOf = (db) => H / 2 - (clamp(db, -14, 14) / 12) * (H / 2 - 14);

function draw() {
  g2d.clearRect(0, 0, W, H);

  // Сетка
  g2d.strokeStyle = 'rgba(255,255,255,0.05)';
  g2d.lineWidth = 2;
  BANDS.forEach((f) => { const x = xOf(f); g2d.beginPath(); g2d.moveTo(x, 0); g2d.lineTo(x, H); g2d.stroke(); });
  g2d.strokeStyle = 'rgba(255,255,255,0.1)';
  g2d.beginPath(); g2d.moveTo(0, H / 2); g2d.lineTo(W, H / 2); g2d.stroke();

  // Спектр
  const bw = W / BINS;
  const barGrad = g2d.createLinearGradient(0, H, 0, 0);
  barGrad.addColorStop(0, 'rgba(124,92,255,0.05)');
  barGrad.addColorStop(1, 'rgba(34,211,238,0.35)');
  g2d.fillStyle = barGrad;
  for (let b = 0; b < BINS; b++) {
    const v = spectrum ? spectrum[b] / 255 : 0;
    peaks[b] = Math.max(v, peaks[b] * 0.94);
    const h = peaks[b] * H;
    g2d.beginPath();
    g2d.roundRect(b * bw + 2, H - h, bw - 4, h, 3);
    g2d.fill();
  }

  // Кривая АЧХ
  if (!drawCurveCache) drawCurveCache = responseDb();
  const db = drawCurveCache;
  g2d.beginPath();
  for (let k = 0; k < CURVE_POINTS; k++) {
    const x = (k / (CURVE_POINTS - 1)) * W;
    const y = yOf(db[k]);
    k ? g2d.lineTo(x, y) : g2d.moveTo(x, y);
  }
  const lineGrad = g2d.createLinearGradient(0, 0, W, 0);
  lineGrad.addColorStop(0, '#22d3ee');
  lineGrad.addColorStop(1, '#7c5cff');
  g2d.strokeStyle = lineGrad;
  g2d.lineWidth = 4;
  g2d.shadowColor = 'rgba(124,92,255,0.8)';
  g2d.shadowBlur = 16;
  g2d.stroke();
  g2d.shadowBlur = 0;

  g2d.lineTo(W, H / 2); g2d.lineTo(0, H / 2); g2d.closePath();
  const areaGrad = g2d.createLinearGradient(0, 0, 0, H);
  areaGrad.addColorStop(0, 'rgba(124,92,255,0.25)');
  areaGrad.addColorStop(0.5, 'rgba(124,92,255,0.02)');
  areaGrad.addColorStop(1, 'rgba(124,92,255,0.25)');
  g2d.fillStyle = areaGrad;
  g2d.fill();

  // Точки полос
  BANDS.forEach((f, i) => {
    const k = Math.round((Math.log(f / 20) / Math.log(1000)) * (CURVE_POINTS - 1));
    g2d.beginPath();
    g2d.arc(xOf(f), yOf(db[k]), 5, 0, Math.PI * 2);
    g2d.fillStyle = settings.gains[i] !== 0 && settings.eqOn ? '#fff' : 'rgba(255,255,255,0.35)';
    g2d.fill();
  });

  requestAnimationFrame(draw);
}

let polling = false;
async function pollSpectrum() {
  if (polling || !active || !tab) { spectrum = null; return; }
  polling = true;
  try {
    const res = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'spectrum', tabId: tab.id, bins: BINS });
    spectrum = res?.data || null;
  } catch (_) { spectrum = null; }
  polling = false;
}
setInterval(pollSpectrum, 33);

// ---------- Старт ----------

async function init() {
  buildBands();
  buildPresets();
  const { settings: stored } = await chrome.storage.local.get('settings');
  settings = sanitizeSettings(stored);
  detectPreset();
  renderAll();
  requestAnimationFrame(draw);

  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  els.tabTitle.textContent = tab?.title || tab?.url || '—';
  els.tabTitle.title = els.tabTitle.textContent;
  try {
    const st = await chrome.runtime.sendMessage({ type: 'status', tabId: tab.id });
    active = !!st?.active;
  } catch (_) { active = false; }
  renderPower();
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'captureEnded' && tab && msg.tabId === tab.id) { active = false; renderPower(); }
});

init();
