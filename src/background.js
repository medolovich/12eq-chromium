// Фоновый service worker: управляет offscreen-документом и захватом вкладок.
import { sanitizeSettings } from './shared.js';

const OFFSCREEN_URL = 'src/offscreen/offscreen.html';
let creating = null;

async function hasOffscreen() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)],
  });
  return contexts.length > 0;
}

async function ensureOffscreen() {
  if (await hasOffscreen()) return;
  if (!creating) {
    creating = chrome.offscreen.createDocument({
      url: OFFSCREEN_URL,
      reasons: ['USER_MEDIA'],
      justification: 'Обработка звука вкладки эквалайзером',
    }).finally(() => { creating = null; });
  }
  await creating;
}

function toOffscreen(message) {
  return chrome.runtime.sendMessage({ target: 'offscreen', ...message });
}

async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return sanitizeSettings(settings);
}

async function setBadge(tabId, on) {
  try {
    await chrome.action.setBadgeText({ tabId, text: on ? 'ON' : '' });
    if (on) await chrome.action.setBadgeBackgroundColor({ tabId, color: '#7c5cff' });
  } catch (_) { /* вкладка уже закрыта */ }
}

// streamId обычно получает попап (в момент, когда пользователь его открыл),
// но если его нет — запрашиваем сами.
async function start(tabId, streamId) {
  await ensureOffscreen();
  const status = await toOffscreen({ type: 'status', tabId });
  if (status?.active) return { ok: true };
  if (!streamId) streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
  const res = await toOffscreen({ type: 'start', tabId, streamId, settings: await getSettings() });
  if (res?.ok) await setBadge(tabId, true);
  return res;
}

async function stop(tabId) {
  if (!(await hasOffscreen())) return { ok: true };
  const res = await toOffscreen({ type: 'stop', tabId });
  await setBadge(tabId, false);
  if (res?.remaining === 0) await chrome.offscreen.closeDocument().catch(() => {});
  return { ok: true };
}

async function status(tabId) {
  if (!(await hasOffscreen())) return { active: false };
  return toOffscreen({ type: 'status', tabId });
}

// Page fullscreen on a captured tab only fills the tab area, so switch the
// whole window to fullscreen and restore its previous state afterwards.
async function pageFullscreen(tab, on) {
  if (!tab) return { ok: false };
  const st = await status(tab.id).catch(() => null);
  const key = `winState:${tab.windowId}`;
  if (on) {
    if (!st?.active) return { ok: true };
    const win = await chrome.windows.get(tab.windowId);
    if (win.state === 'fullscreen') return { ok: true };
    await chrome.storage.session.set({ [key]: win.state });
    await chrome.windows.update(tab.windowId, { state: 'fullscreen' });
  } else {
    const { [key]: prev } = await chrome.storage.session.get(key);
    if (!prev) return { ok: true };
    await chrome.storage.session.remove(key);
    await chrome.windows.update(tab.windowId, { state: prev });
  }
  return { ok: true };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.target === 'offscreen') return false; // адресовано offscreen-документу

  const handlers = {
    start: () => start(msg.tabId, msg.streamId),
    stop: () => stop(msg.tabId),
    status: () => status(msg.tabId),
    pageFullscreen: () => pageFullscreen(sender.tab, !!msg.on),
    captureEnded: async () => {
      await setBadge(msg.tabId, false);
      const s = await status(-1).catch(() => null);
      if (s && s.tabs?.length === 0) await chrome.offscreen.closeDocument().catch(() => {});
      return { ok: true };
    },
  };
  const handler = handlers[msg?.type];
  if (!handler) return false;

  handler()
    .then((res) => sendResponse(res))
    .catch((e) => sendResponse({ ok: false, error: String(e?.message || e) }));
  return true;
});
