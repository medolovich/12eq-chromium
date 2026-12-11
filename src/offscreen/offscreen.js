// Offscreen-документ: здесь живёт Web Audio граф для каждой захваченной вкладки.
import { BANDS, Q, filterTypeFor, sanitizeSettings } from '../shared.js';

const SMOOTH = 0.03; // сек, плавное изменение параметров без щелчков

let ctx = null;
const chains = new Map(); // tabId -> { stream, source, filters, gain, limiter, analyser }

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

  const source = ac.createMediaStreamSource(stream);
  const filters = BANDS.map((freq, i) => {
    const f = ac.createBiquadFilter();
    f.type = filterTypeFor(i);
    f.frequency.value = freq;
    f.Q.value = Q;
    f.gain.value = 0;
    return f;
  });
  const gain = ac.createGain();
  const limiter = ac.createDynamicsCompressor();
  limiter.threshold.value = -1;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;
  const analyser = ac.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.8;
  analyser.minDecibels = -90;
  analyser.maxDecibels = -10;

  source.connect(filters[0]);
  for (let i = 0; i < filters.length - 1; i++) filters[i].connect(filters[i + 1]);
  filters[filters.length - 1].connect(gain);

  const chain = { stream, source, filters, gain, limiter, analyser, limiterOn: null };
  chains.set(tabId, chain);
  applySettings(chain, settings, true);
  analyser.connect(ac.destination);

  // Вкладку закрыли — поток завершился.
  stream.getAudioTracks().forEach((t) => t.addEventListener('ended', () => stopCapture(tabId, true)));
}

function applySettings(chain, raw, immediate = false) {
  const s = sanitizeSettings(raw);
  const now = audioContext().currentTime;
  const set = (param, value) => {
    if (immediate) param.value = value;
    else param.setTargetAtTime(value, now, SMOOTH);
  };
  chain.filters.forEach((f, i) => set(f.gain, s.eqOn ? s.gains[i] : 0));
  set(chain.gain.gain, s.volume / 100);

  if (chain.limiterOn !== s.limiter) {
    chain.gain.disconnect();
    chain.limiter.disconnect();
    if (s.limiter) {
      chain.gain.connect(chain.limiter);
      chain.limiter.connect(chain.analyser);
    } else {
      chain.gain.connect(chain.analyser);
    }
    chain.limiterOn = s.limiter;
  }
}

function stopCapture(tabId, notify = false) {
  const chain = chains.get(tabId);
  if (!chain) return;
  chains.delete(tabId);
  chain.stream.getTracks().forEach((t) => t.stop());
  try { chain.source.disconnect(); chain.analyser.disconnect(); } catch (_) { /* уже отключено */ }
  if (notify) chrome.runtime.sendMessage({ type: 'captureEnded', tabId }).catch(() => {});
  if (chains.size === 0 && ctx) {
    ctx.close();
    ctx = null;
  }
}

const freqBuf = new Uint8Array(1024);
function spectrum(tabId, bins) {
  const chain = chains.get(tabId);
  if (!chain) return null;
  chain.analyser.getByteFrequencyData(freqBuf);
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
