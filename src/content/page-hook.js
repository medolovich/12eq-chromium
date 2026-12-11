// Runs in the page's own JavaScript world (MAIN) at document_start. It only
// leaves marks on media elements for the EQ12 content script:
//   data-eq12-page  the page routes this element through its own Web Audio graph
//   data-eq12-drm   the element plays protected (EME) media
// and keeps a page working if it asks for a Web Audio source for an element
// EQ12 has already routed.
(() => {
  const mark = (el, name) => {
    try { el.setAttribute(name, ''); } catch (_) { /* not an element */ }
  };

  const AC = globalThis.AudioContext;
  const createSource = AC && AC.prototype.createMediaElementSource;
  if (createSource) {
    AC.prototype.createMediaElementSource = function (el) {
      mark(el, 'data-eq12-page');
      try {
        return createSource.call(this, el);
      } catch (e) {
        // An element can feed only one source. If EQ12 got there first, hand the
        // page a silent stand-in node instead of breaking its player: the audio
        // itself still plays through EQ12.
        if (el && el.hasAttribute && el.hasAttribute('data-eq12-routed')) return this.createGain();
        throw e;
      }
    };
  }

  const setMediaKeys = globalThis.HTMLMediaElement && HTMLMediaElement.prototype.setMediaKeys;
  if (setMediaKeys) {
    HTMLMediaElement.prototype.setMediaKeys = function (keys) {
      if (keys) mark(this, 'data-eq12-drm');
      return setMediaKeys.call(this, keys);
    };
  }
})();
