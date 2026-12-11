// Offscreen-документ: здесь живёт Web Audio граф для каждой захваченной вкладки.
import { BANDS, Q, filterTypeFor, sanitizeSettings } from '../shared.js';

const SMOOTH = 0.03; // сек, плавное изменение параметров без щелчков
const PRUNE_DELAY = 250; // мс: через сколько убирать из цепочки затихшие узлы
const TAP_IDLE = 1000; // мс: отключать анализатор, если попап не запрашивает спектр

let ctx = null;
const chains = new Map(); // tabId -> chain

function audioContext() {
  if (!ctx) ctx = new AudioContext({ latencyHint: 'interactive' });
  return ctx;
}

async function startCapture(tabId, streamId, settings) {
  if (chains.has(tabId)) {
    applySettings(chains.get(tabId), settings);
    return;
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } },
    video: false,
  });

  const ac = audioContext();
  if (ac.state === 'suspended') await ac.resume();

  // Узлы создаются один раз, но в цепочку попадают только нужные:
  // полоса на 0 дБ ничего не меняет, поэтому её не обсчитываем вовсе.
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

  const chain = {
    stream,
    source: ac.createMediaStreamSource(stream),
    filters,
    gain: ac.createGain(),
    limiter,
    analyser: null,
    route: null, // ключ текущей цепочки
    routeFilters: [],
    tail: null, // последний узел, идущий в destination
    pruneTimer: 0,
    tapTimer: 0,
    settings: null,
  };
  chains.set(tabId, chain);
  applySettings(chain, settings, true);

  // Вкладку закрыли — поток завершился.
  stream.getAudioTracks().forEach((t) => t.addEventListener('ended', () => stopCapture(tabId, true)));
}

// Какие узлы реально нужны при данных настройках.
function neededNodes(chain, s) {
  const filters = s.eqOn ? chain.filters.filter((_, i) => s.gains[i] !== 0) : [];
  const louder = s.volume > 100 || (s.eqOn && s.gains.some((g) => g > 0));
  return { filters, limiter: s.limiter && louder };
}

function rewire(chain, filters, useLimiter) {
  const nodes = [chain.source, ...filters, chain.gain];
  if (useLimiter) nodes.push(chain.limiter);
  const key = filters.map((f) => f.frequency.value).join(',') + ':' + useLimiter;
  if (key === chain.route) return;

  // Все переключения в одной задаче — аудиопоток увидит их разом.
  chain.source.disconnect();
  chain.filters.forEach((f) => f.disconnect());
  chain.gain.disconnect();
  chain.limiter.disconnect();
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
  const tail = nodes[nodes.length - 1];
  tail.connect(audioContext().destination);
  if (chain.analyser) tail.connect(chain.analyser);
  chain.tail = tail;
  chain.route = key;
  chain.routeFilters = filters;
}

function applySettings(chain, raw, immediate = false) {
  const s = sanitizeSettings(raw);
  chain.settings = s;
  const now = audioContext().currentTime;
  const set = (param, value) => {
    if (immediate) param.value = value;
    else param.setTargetAtTime(value, now, SMOOTH);
  };

  const need = neededNodes(chain, s);
  if (immediate) {
    rewire(chain, need.filters, need.limiter);
  } else {
    // Новые узлы добавляем сразу (на 0 дБ они прозрачны и плавно выйдут на нужное
    // усиление), а лишние убираем, когда их усиление уже плавно опустилось до нуля.
    const union = chain.filters.filter((f) => chain.routeFilters.includes(f) || need.filters.includes(f));
    rewire(chain, union, need.limiter || chain.tail === chain.limiter);
    clearTimeout(chain.pruneTimer);
    chain.pruneTimer = setTimeout(() => {
      const n = neededNodes(chain, chain.settings);
      rewire(chain, n.filters, n.limiter);
    }, PRUNE_DELAY);
  }

  chain.filters.forEach((f, i) => set(f.gain, s.eqOn ? s.gains[i] : 0));
  set(chain.gain.gain, s.volume / 100);
}

function stopCapture(tabId, notify = false) {
  const chain = chains.get(tabId);
  if (!chain) return;
  chains.delete(tabId);
  clearTimeout(chain.pruneTimer);
  clearTimeout(chain.tapTimer);
  chain.stream.getTracks().forEach((t) => t.stop());
  try { chain.source.disconnect(); chain.tail.disconnect(); } catch (_) { /* уже отключено */ }
  if (notify) chrome.runtime.sendMessage({ type: 'captureEnded', tabId }).catch(() => {});
  if (chains.size === 0 && ctx) {
    ctx.close();
    ctx = null;
  }
}

// Анализатор подключается только пока открыт попап и просит спектр.
function ensureTap(chain) {
  if (!chain.analyser) {
    const a = audioContext().createAnalyser();
    a.fftSize = 2048;
    a.smoothingTimeConstant = 0.75;
    a.minDecibels = -90;
    a.maxDecibels = -10;
    chain.analyser = a;
    chain.tail.connect(a);
  }
  clearTimeout(chain.tapTimer);
  chain.tapTimer = setTimeout(() => {
    try { chain.tail.disconnect(chain.analyser); } catch (_) { /* уже отключено */ }
    chain.analyser = null;
  }, TAP_IDLE);
  return chain.analyser;
}

const freqBuf = new Uint8Array(1024);
function spectrum(tabId, bins) {
  const chain = chains.get(tabId);
  if (!chain) return null;
  ensureTap(chain).getByteFrequencyData(freqBuf);
  // Логарифмическая раскладка 20 Гц .. 20 кГц по `bins` столбикам.
  const nyquist = audioContext().sampleRate / 2;
  const out = new Array(bins);
  for (let b = 0; b < bins; b++) {
    const f0 = 20 * Math.pow(1000, b / bins);
    const f1 = 20 * Math.pow(1000, (b + 1) / bins);
    let i0 = Math.floor((f0 / nyquist) * freqBuf.length);
    let i1 = Math.max(i0 + 1, Math.ceil((f1 / nyquist) * freqBuf.length));
    i1 = Math.min(i1, freqBuf.length);
    let max = 0;
    for (let i = i0; i < i1; i++) if (freqBuf[i] > max) max = freqBuf[i];
    out[b] = max;
  }
  return out;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return false;
  switch (msg.type) {
    case 'start':
      startCapture(msg.tabId, msg.streamId, msg.settings)
        .then(() => sendResponse({ ok: true }))
        .catch((e) => sendResponse({ ok: false, error: String(e?.message || e) }));
      return true;
    case 'stop':
      stopCapture(msg.tabId);
      sendResponse({ ok: true, remaining: chains.size });
      return false;
    case 'apply':
      chains.forEach((c) => applySettings(c, msg.settings));
      sendResponse({ ok: true });
      return false;
    case 'status':
      sendResponse({ active: chains.has(msg.tabId), tabs: [...chains.keys()] });
      return false;
    case 'spectrum':
      sendResponse({ data: spectrum(msg.tabId, msg.bins || 48) });
      return false;
    default:
      return false;
  }
});
