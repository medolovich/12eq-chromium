// Offscreen document: processes the audio of tabs captured with tabCapture
// (pages whose audio the content script cannot reach, e.g. DRM-protected).
import { createChain } from '../shared.js';

let ctx = null;
const captures = new Map(); // tabId -> { stream, source, chain }

function audioContext() {
  if (!ctx) ctx = new AudioContext({ latencyHint: 'interactive' });
  return ctx;
}

async function startCapture(tabId, streamId, settings) {
  if (captures.has(tabId)) {
    captures.get(tabId).chain.apply(settings);
    return;
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } },
    video: false,
  });
  const ac = audioContext();
  if (ac.state === 'suspended') await ac.resume();

  const chain = createChain(ac);
  chain.apply(settings, true);
  const source = ac.createMediaStreamSource(stream);
  source.connect(chain.input);
  captures.set(tabId, { stream, source, chain });

  // The tab was closed: the stream has ended.
  stream.getAudioTracks().forEach((t) => t.addEventListener('ended', () => stopCapture(tabId, true)));
}

function stopCapture(tabId, notify = false) {
  const c = captures.get(tabId);
  if (!c) return;
  captures.delete(tabId);
  c.stream.getTracks().forEach((t) => t.stop());
  c.source.disconnect();
  c.chain.dispose();
  if (notify) chrome.runtime.sendMessage({ type: 'captureEnded', tabId }).catch(() => {});
  if (captures.size === 0 && ctx) {
    ctx.close();
    ctx = null;
  }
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
      sendResponse({ ok: true, remaining: captures.size });
      return false;
    case 'apply':
      captures.forEach((c) => c.chain.apply(msg.settings));
      sendResponse({ ok: true });
      return false;
    case 'status':
      sendResponse({ active: captures.has(msg.tabId), tabs: [...captures.keys()] });
      return false;
    case 'spectrum': {
      const c = captures.get(msg.tabId);
      sendResponse({ data: c ? c.chain.spectrum(msg.bins || 48) : null });
      return false;
    }
    default:
      return false;
  }
});
