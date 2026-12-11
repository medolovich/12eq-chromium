import {
  BANDS, GAIN_MIN, GAIN_MAX, VOLUME_MAX, Q, PRESETS,
  formatFreq, filterTypeFor, sanitizeSettings, clamp,
} from '../shared.js';

const $ = (id) => document.getElementById(id);
const app = document.querySelector('.plate');
const els = {
  power: $('power'), powerLabel: $('powerLabel'), tabTitle: $('tabTitle'), notice: $('notice'),
  tabbar: $('tabbar'), tabText: $('tabText'), captureBtn: $('captureBtn'),
  bands: $('bands'), presets: $('presets'), volume: $('volume'), volumeValue: $('volumeValue'),
  eqOn: $('eqOn'), limiter: $('limiter'), reset: $('reset'), viz: $('viz'),
};

let settings = sanitizeSettings();
let tab = null;
let captured = false; // this tab is processed via tab capture
let pageStatus = null; // answer of the page's content script
const sliders = [];

// ---------- Хранилище и отправка настроек ----------

let saveTimer = 0;
let applyQueued = false;
function save() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  return chrome.storage.local.set({ settings });
}
// Save right away when a gesture ends, so closing the popup never loses a change.
function flushSave() {
  if (saveTimer) save();
}
addEventListener('pagehide', flushSave);
function commit() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 150);
  if (!applyQueued) {
    applyQueued = true;
    requestAnimationFrame(() => {
      applyQueued = false;
      chrome.runtime.sendMessage({ target: 'offscreen', type: 'apply', settings }).catch(() => {});
      // Live preview on this tab; other tabs follow when the settings are saved.
      if (tab) chrome.tabs.sendMessage(tab.id, { type: 'apply', settings }).catch(() => {});
    });
  }
  invalidateCurve();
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
    el.addEventListener('pointerup', () => { el.classList.remove('dragging'); flushSave(); });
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
    b.className = 'key chip';
    b.dataset.key = key;
    const led = document.createElement('span');
    led.className = 'led';
    led.setAttribute('aria-hidden', 'true');
    b.append(led, p.name);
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
  els.presets.querySelectorAll('.chip').forEach((c) => {
    const on = c.dataset.key === settings.preset;
    c.classList.toggle('active', on);
    c.classList.toggle('is-down', on);
    c.setAttribute('aria-pressed', String(on));
  });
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
els.volume.addEventListener('change', flushSave);
els.volume.addEventListener('dblclick', () => { settings.volume = 100; renderVolume(); commit(); });

els.eqOn.addEventListener('change', () => {
  settings.eqOn = els.eqOn.checked;
  app.classList.toggle('eq-off', !settings.eqOn);
  commit();
});
els.limiter.addEventListener('change', () => { settings.limiter = els.limiter.checked; commit(); });
els.reset.addEventListener('click', () => {
  settings = sanitizeSettings({ limiter: settings.limiter, enabled: settings.enabled });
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

// ---------- Global switch and tab state ----------

function showNotice(text) {
  els.notice.hidden = !text;
  els.notice.textContent = text || '';
}

function renderPower() {
  const on = settings.enabled;
  els.power.setAttribute('aria-pressed', String(on));
  els.powerLabel.textContent = on ? 'Вкл' : 'Выкл';
  els.power.title = on ? 'Выключить на всех вкладках' : 'Включить на всех вкладках';
  renderTabState();
  startSpectrum();
}

els.power.addEventListener('click', async () => {
  settings.enabled = !settings.enabled;
  if (!settings.enabled) captured = false; // turning off stops every capture
  showNotice('');
  await save(); // saved at once: all tabs react
  renderPower();
  setTimeout(refreshPageStatus, 300);
});

const RESTRICTED = /^(chrome|edge|brave|opera|vivaldi|about|devtools|chrome-extension|view-source):|^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/;

function renderTabState() {
  const bar = els.tabbar;
  const btn = els.captureBtn;
  let text = '';
  let kind = '';
  let button = null;

  if (!settings.enabled || !tab) {
    bar.className = 'display-status';
    els.tabText.textContent = settings.enabled ? '' : 'Выключено на всех вкладках.';
    btn.hidden = true;
    return;
  }
  if (tab.url && RESTRICTED.test(tab.url)) {
    text = 'На служебных страницах браузера эквалайзер не работает.';
    kind = 'warn';
  } else if (captured) {
    text = 'Звук вкладки обрабатывается через захват.';
    kind = 'ok';
    button = 'Отключить захват';
  } else if (!pageStatus) {
    text = 'Страница открыта до установки расширения. Обновите её или включите захват.';
    kind = 'warn';
    button = 'Включить захват';
  } else if (pageStatus.pending > 0) {
    text = 'Кликните по странице: браузер ждёт действия, чтобы разрешить обработку звука.';
    kind = 'warn';
  } else if (pageStatus.routed > 0) {
    text = 'Работает на этой вкладке.';
    kind = 'ok';
  } else if (pageStatus.skipped > 0) {
    text = pageStatus.reason === 'drm'
      ? 'Звук здесь защищён (DRM). Включите захват вкладки.'
      : 'Этот плеер недоступен обычному режиму. Включите захват вкладки.';
    kind = 'warn';
    button = 'Включить захват';
  } else {
    text = 'Подключится автоматически, когда на странице заиграет звук.';
  }

  bar.className = `display-status ${kind}`;
  els.tabText.textContent = text;
  btn.hidden = !button;
  if (button) btn.textContent = button;
}

async function refreshPageStatus() {
  if (!tab) return;
  try {
    pageStatus = (await chrome.tabs.sendMessage(tab.id, { type: 'eqStatus' })) || null;
  } catch (_) {
    pageStatus = null;
  }
  renderTabState();
  startSpectrum();
}

els.captureBtn.addEventListener('click', async () => {
  if (!tab) return;
  els.captureBtn.disabled = true;
  showNotice('');
  try {
    let res;
    if (captured) {
      res = await chrome.runtime.sendMessage({ type: 'stop', tabId: tab.id });
    } else {
      const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
      res = await chrome.runtime.sendMessage({ type: 'start', tabId: tab.id, streamId });
    }
    if (res && res.ok === false) throw new Error(res.error);
    captured = !captured;
  } catch (e) {
    showNotice(humanError(e));
  } finally {
    els.captureBtn.disabled = false;
    renderTabState();
    startSpectrum();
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
// Экономный режим: кривая рисуется в отдельный слой только при изменении настроек,
// спектр — не чаще 30 раз в секунду и только когда эквалайзер включён, есть звук
// и окно видно. В остальное время холст не перерисовывается вовсе.

const DPR = Math.min(window.devicePixelRatio || 1, 2);
const rect = els.viz.getBoundingClientRect();
const W = (els.viz.width = Math.round(rect.width * DPR));
const H = (els.viz.height = Math.round(rect.height * DPR));
const g2d = els.viz.getContext('2d');
const layer = new OffscreenCanvas(W, H);
const lctx = layer.getContext('2d');
const BINS = 48;
const FRAME_MS = 40; // 25 кадров/с — глазу хватает
const IDLE_MS = 250; // в тишине опрашиваем редко
const peaks = new Float32Array(BINS);
let layerDirty = true;
let drawQueued = false;

const curveCtx = new OfflineAudioContext(1, 1, 48000);
const curveFilters = BANDS.map((f, i) => {
  const n = curveCtx.createBiquadFilter();
  n.type = filterTypeFor(i); n.frequency.value = f; n.Q.value = Q;
  return n;
});
const CURVE_POINTS = 160;
const curveFreqs = new Float32Array(CURVE_POINTS).map((_, i) => 20 * Math.pow(1000, i / (CURVE_POINTS - 1)));

function responseDb() {
  const mag = new Float32Array(CURVE_POINTS);
  const phase = new Float32Array(CURVE_POINTS);
  const total = new Float32Array(CURVE_POINTS);
  curveFilters.forEach((f, i) => {
    const g = settings.eqOn ? settings.gains[i] : 0;
    if (g === 0) return;
    f.gain.value = g;
    f.getFrequencyResponse(curveFreqs, mag, phase);
    for (let k = 0; k < CURVE_POINTS; k++) total[k] += 20 * Math.log10(mag[k]);
  });
  return total;
}

const xOf = (freq) => (Math.log(freq / 20) / Math.log(1000)) * W;
const yOf = (db) => H / 2 - (clamp(db, -14, 14) / 12) * (H / 2 - 7 * DPR);

// VFD (vacuum fluorescent display) look: phosphor on dark glass.
const PHOSPHOR = '125,249,211';

function renderLayer() {
  const c = lctx;
  c.clearRect(0, 0, W, H);
  c.lineWidth = DPR;
  c.strokeStyle = `rgba(${PHOSPHOR},0.07)`;
  c.beginPath();
  BANDS.forEach((f) => { const x = Math.round(xOf(f)) + 0.5; c.moveTo(x, 0); c.lineTo(x, H); });
  [-6, 6].forEach((db) => { const y = Math.round(yOf(db)) + 0.5; c.moveTo(0, y); c.lineTo(W, y); });
  c.stroke();
  c.strokeStyle = `rgba(${PHOSPHOR},0.18)`;
  c.beginPath(); c.moveTo(0, Math.round(H / 2) + 0.5); c.lineTo(W, Math.round(H / 2) + 0.5); c.stroke();

  const db = responseDb();
  const path = new Path2D();
  for (let k = 0; k < CURVE_POINTS; k++) {
    const x = (k / (CURVE_POINTS - 1)) * W;
    const y = yOf(db[k]);
    k ? path.lineTo(x, y) : path.moveTo(x, y);
  }
  const area = new Path2D(path);
  area.lineTo(W, H / 2); area.lineTo(0, H / 2); area.closePath();
  c.fillStyle = `rgba(${PHOSPHOR},0.08)`;
  c.fill(area);

  const live = settings.eqOn;
  c.strokeStyle = `rgba(${PHOSPHOR},${live ? 1 : 0.4})`;
  c.lineWidth = 2 * DPR;
  c.shadowColor = `rgba(${PHOSPHOR},0.9)`;
  c.shadowBlur = live ? 8 * DPR : 0; // the glow is drawn once per change, not per frame
  c.stroke(path);
  c.shadowBlur = 0;

  BANDS.forEach((f, i) => {
    const k = Math.round((Math.log(f / 20) / Math.log(1000)) * (CURVE_POINTS - 1));
    const moved = settings.gains[i] !== 0 && live;
    c.fillStyle = moved ? `rgb(${PHOSPHOR})` : `rgba(${PHOSPHOR},0.35)`;
    const r = (moved ? 3 : 2) * DPR;
    c.fillRect(xOf(f) - r, yOf(db[k]) - r, r * 2, r * 2);
  });
  layerDirty = false;
}

const SEG = 3 * DPR; // segment height of the spectrum bars
const SEG_GAP = DPR;

function draw() {
  drawQueued = false;
  if (layerDirty) renderLayer();
  g2d.clearRect(0, 0, W, H);

  const bw = W / BINS;
  g2d.fillStyle = `rgba(${PHOSPHOR},0.28)`;
  g2d.beginPath();
  for (let b = 0; b < BINS; b++) {
    const segs = Math.floor((peaks[b] * H) / (SEG + SEG_GAP));
    const x = Math.round(b * bw + DPR);
    const w = Math.max(1, Math.round(bw - 2 * DPR));
    for (let k = 0; k < segs; k++) g2d.rect(x, H - (k + 1) * (SEG + SEG_GAP), w, SEG);
  }
  g2d.fill();
  g2d.drawImage(layer, 0, 0);
}

function invalidate() {
  if (!drawQueued) { drawQueued = true; requestAnimationFrame(draw); }
}

function invalidateCurve() {
  layerDirty = true;
  invalidate();
}

// Опрос спектра: цикл на setTimeout, который сам останавливается.
let specTimer = 0;
const spectrumWanted = () => settings.enabled && (captured || pageStatus?.routed > 0) && !document.hidden;
function startSpectrum() {
  if (!specTimer && spectrumWanted()) specTimer = setTimeout(spectrumTick, 0);
}
async function spectrumTick() {
  let data = null;
  try {
    const res = captured
      ? await chrome.runtime.sendMessage({ target: 'offscreen', type: 'spectrum', tabId: tab.id, bins: BINS })
      : await chrome.tabs.sendMessage(tab.id, { type: 'spectrum', bins: BINS });
    data = res?.data || null;
  } catch (_) { /* nothing is processing audio in this tab */ }

  let moving = false;
  let silent = true;
  for (let b = 0; b < BINS; b++) {
    const v = data ? data[b] / 255 : 0;
    if (v > 0) silent = false;
    const p = Math.max(v, peaks[b] * 0.85);
    const next = p < 0.004 ? 0 : p;
    if (next !== peaks[b]) moving = true;
    peaks[b] = next;
  }
  if (moving) invalidate(); // тишина — холст не трогаем

  specTimer = 0;
  if (spectrumWanted()) specTimer = setTimeout(spectrumTick, silent && !moving ? IDLE_MS : FRAME_MS);
  else if (peaks.some((p) => p > 0)) { peaks.fill(0); invalidate(); }
}
document.addEventListener('visibilitychange', startSpectrum);

// ---------- Старт ----------

async function init() {
  buildBands();
  buildPresets();
  const { settings: stored } = await chrome.storage.local.get('settings');
  settings = sanitizeSettings(stored);
  detectPreset();
  renderAll();
  invalidateCurve();

  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  els.tabTitle.textContent = tab?.title || tab?.url || '—';
  els.tabTitle.title = els.tabTitle.textContent;
  try {
    const st = await chrome.runtime.sendMessage({ type: 'status', tabId: tab.id });
    captured = !!st?.active;
  } catch (_) { captured = false; }
  renderPower();
  await refreshPageStatus();
  // The page may start playing while the popup is open.
  setInterval(() => { if (settings.enabled && !captured && !(pageStatus?.routed > 0)) refreshPageStatus(); }, 1500);
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'captureEnded' && tab && msg.tabId === tab.id) { captured = false; renderPower(); }
});

init();
