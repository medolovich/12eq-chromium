// Service worker: global badge, tab-capture fallback (offscreen document) and
// the fullscreen fix for captured tabs.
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

async function updateBadge() {
  const { enabled } = await getSettings();
  await chrome.action.setBadgeText({ text: enabled ? 'ON' : '' });
  await chrome.action.setBadgeBackgroundColor({ color: '#7c5cff' });
}

// Tell the tab's content script to stand aside while tab capture processes it.
function setBypass(tabId, on) {
  return chrome.tabs.sendMessage(tabId, { type: 'captureBypass', on }).catch(() => {});
}

// The popup normally obtains streamId right after the user's click; request it
// here only as a fallback.
async function start(tabId, streamId) {
  await ensureOffscreen();
  const status = await toOffscreen({ type: 'status', tabId });
  if (status?.active) return { ok: true };
  if (!streamId) streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
  const res = await toOffscreen({ type: 'start', tabId, streamId, settings: await getSettings() });
  if (res?.ok) await setBypass(tabId, true);
  return res;
}

async function stop(tabId) {
  if (!(await hasOffscreen())) return { ok: true };
  const res = await toOffscreen({ type: 'stop', tabId });
  await setBypass(tabId, false);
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
  if (msg?.target === 'offscreen') return false; // for the offscreen document
  // Content scripts may only report about their own tab.
  const fromPage = !sender.url?.startsWith(chrome.runtime.getURL(''));
  if (fromPage && !['pageFullscreen', 'isCaptured'].includes(msg?.type)) return false;

  const handlers = {
    start: () => start(msg.tabId, msg.streamId),
    stop: () => stop(msg.tabId),
    status: () => status(msg.tabId),
    pageFullscreen: () => pageFullscreen(sender.tab, !!msg.on),
    isCaptured: async () => ({ captured: !!(await status(sender.tab.id).catch(() => null))?.active }),
    captureEnded: async () => {
      await setBypass(msg.tabId, false);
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

async function stopAllCaptures() {
  if (!(await hasOffscreen())) return;
  const { tabs = [] } = (await toOffscreen({ type: 'status', tabId: -1 })) || {};
  for (const tabId of tabs) await stop(tabId);
}

// The global switch lives in storage, so it survives browser restarts.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.settings) return;
  const was = changes.settings.oldValue?.enabled === true;
  const now = changes.settings.newValue?.enabled === true;
  if (was === now) return;
  updateBadge();
  if (!now) stopAllCaptures();
});
chrome.runtime.onStartup.addListener(updateBadge);
chrome.runtime.onInstalled.addListener(updateBadge);
