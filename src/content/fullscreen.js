// While a tab is being captured, Chrome keeps page fullscreen (e.g. a YouTube
// player) inside the browser window. Tell the extension when the page enters or
// leaves fullscreen so it can make the whole window fullscreen instead.
// The script does nothing until a fullscreen change happens.
(() => {
  if (window !== top) return;
  let last = false;
  document.addEventListener('fullscreenchange', () => {
    const on = !!document.fullscreenElement;
    if (on === last) return;
    last = on;
    try {
      chrome.runtime.sendMessage({ type: 'pageFullscreen', on }).catch(() => {});
    } catch (_) {
      // The extension was reloaded or removed: nothing to do.
    }
  });
})();
