# EQ12 — 12-band equalizer and volume booster for Chrome

<p align="center">
  <img src="docs/store/screenshot-1-bass-en.png" alt="EQ12 popup with the Bass preset: twelve faders, a glowing response curve and the live spectrum">
</p>

EQ12 is a lightweight Chrome extension that puts a proper 12-band graphic
equalizer and a volume booster (up to 400%) on any browser tab. Make quiet
videos audible, add punch to music on streaming sites, tame harsh treble or
pull voices forward in podcasts and calls — all without installing system-wide
audio software.

## Why EQ12

- **Real 12-band EQ, not 3 knobs.** Bands at 32, 64, 125, 250, 500 Hz and 1, 2,
  4, 6, 8, 12, 16 kHz, ±12 dB each, so you can shape bass, mids and treble
  precisely.
- **Volume boost up to 400%** for videos and streams that are mastered too
  quietly, with a built-in **limiter** that prevents clipping and distortion
  when you push it.
- **12 ready-made presets**: Flat, Bass, Bass & Treble, Rock, Pop, Electronic,
  Hip-hop, Jazz, Classical, Vocal, Treble and Night mode.
- **See what you hear.** A live spectrum analyzer and the exact frequency
  response curve of your settings are drawn in real time.
- **One switch for every tab.** Turn EQ12 on once and every tab that plays
  audio uses the same sound, including tabs you open later. Turn it off and
  everything is back to normal. An `ON` badge on the icon shows the state.
- **Remembers everything.** The on/off state, bands, preset and volume survive
  browser restarts.
- **Feather-light.** About 0.3–1% of one CPU core per playing tab, nothing at
  all in silent tabs. Idle bands are skipped entirely (details below).
- **Private by design.** No accounts, no analytics, no network requests. Audio
  is processed locally and never leaves your computer.
- **Works with protected players too.** For DRM-protected services (e.g.
  Spotify Web, Netflix) one click enables a tab-capture fallback, and
  fullscreen video still fills the screen.

## Screenshots

| | |
|---|---|
| ![Volume boosted to 300% with the Rock preset](docs/store/screenshot-2-boost-en.png) | ![Vocal preset with its response curve](docs/store/screenshot-3-vocal-en.png) |
| **Boost quiet videos up to 400%** with a limiter that keeps the sound clean. | **Twelve presets or your own curve**, with a live spectrum. |
| ![Tab-capture fallback offered on a page with protected audio](docs/store/screenshot-4-drm-en.png) | |
| **Protected players** switch to tab capture with one click. | |

## Who it is for

- **Music listeners** on YouTube, SoundCloud, Bandcamp, Spotify Web and similar
  services who want more bass, clearer vocals or a different sound signature.
- **Laptop and cheap-speaker users** who need extra loudness or want to
  compensate for weak bass.
- **Podcast, lecture and meeting watchers** who need to make speech clearer
  (try the *Vocal* preset) or boost a quiet recording.
- **Night-time viewers** who want dialogue intelligible at low volume without
  booming explosions (*Night* preset).
- **Headphone users** who like to fine-tune the tonal balance of their gear.

## Installation

EQ12 is not on the Chrome Web Store yet, so install it as an unpacked
extension:

1. Download this repository (`Code → Download ZIP`) or clone it, and keep the
   folder in a permanent place.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top-right corner).
4. Click **Load unpacked** and select the folder that contains `manifest.json`.
5. Pin EQ12 to the toolbar via the puzzle-piece icon.

To update, replace the files in that folder and press the reload button on the
extension card. EQ12 works in Chrome 116+ and other Chromium-based browsers.

## Usage

1. Open a tab that plays audio.
2. Click the EQ12 icon and press the power button so it shows **On**.
   It is now active in all tabs.
3. Drag the band sliders, pick a preset, or raise the volume.

The status line under the header tells you what happens in the current tab:
green means the tab is processed. If the page's audio is protected, press
**Use tab capture** to process that tab through tab capture.
Tabs that were open before installing EQ12 need a reload.

Tips:

- Sliders react to mouse drag, the mouse wheel and arrow keys
  (`Shift` + arrow for 3 dB steps). **Double-click** a slider to reset it to 0.
- Double-click the volume slider to return to 100%.
- **Equalizer** toggle bypasses all bands to compare with the original sound.
- **Limiter** toggle disables the clipping protection if you prefer raw output.
- Settings are saved automatically and shared by all tabs.

> The interface follows your browser language: English or Russian.

## How it works

EQ12 has two ways to reach a tab's audio and picks the lightest one.

**1. Page mode (default, all tabs).** A small content script waits until a
`<video>` or `<audio>` element starts playing and, only if EQ12 is on, routes it
through a Web Audio graph inside that page:

```
 <video>/<audio> ─► [active EQ bands] ─► gain (0–400%) ─► [limiter] ─► speakers
                                                              └─► analyser (only while the popup is open)
```

Settings live in `chrome.storage.local`; every tab listens for changes, so one
switch and one set of sliders control all tabs and persist across restarts.
Media that Web Audio would turn into silence is never touched: DRM-protected
streams, cross-origin files without CORS, and elements the page already
processes with its own Web Audio graph. A tiny hook in the page's own script
world marks such elements, and EQ12 waits 300 ms after playback starts so a
page can set up its audio first. If a page asks for an element EQ12 already
processes, it gets a stand-in node instead of an error, so its player keeps
working. If the extension is disabled or updated, open pages fall back to
flat, unboosted sound.

**2. Tab-capture mode (fallback, per tab).** For those protected pages the
popup offers **Use tab capture**. It uses Chrome's
[`tabCapture`](https://developer.chrome.com/docs/extensions/reference/api/tabCapture)
API, which needs a click on that tab, and processes the stream in a hidden
[offscreen document](https://developer.chrome.com/docs/extensions/reference/api/offscreen)
with the same audio chain. Chrome keeps fullscreen video inside the window for
captured tabs, so EQ12 switches the whole window to fullscreen for you. Turning
the global switch off stops all captures and closes the offscreen document.

The EQ itself is a low-shelf filter, ten peaking filters and a high-shelf
filter followed by a gain node and a dynamics-compressor limiter. Parameter
changes glide over ~30 ms, so there are no clicks.

### Performance

The graph only contains the nodes that change the sound. A band at 0 dB is
removed from the chain, and the limiter is inserted only when the signal can
get louder than the original. The spectrum analyzer is connected only while the
popup is open and polls 25 times per second, less often during silence. The
response curve is redrawn only when settings change.

Measured in Chrome, percentage of one CPU core, one tab playing audio:

| State | Page mode | Tab-capture mode |
|---|---|---|
| Off | 0% | 0% (no processes) |
| On, all bands at 0 | ~0.3% | ~1% |
| On, *Rock* preset, volume 250% | ~1% | ~2.5% |

Silent tabs cost nothing: no audio graph is created until something plays,
and a tab's audio context goes to sleep 3 seconds after its media is paused.
The popup with its animated spectrum takes ~12% only while it is open. Page
mode adds about 5 MB of memory per playing tab, tab-capture mode about 12 MB.

## Permissions

| Permission | Why |
|---|---|
| Content scripts on all sites | Apply the EQ to media elements in every tab (page mode), mark media the page processes itself, and notice fullscreen on captured tabs. They do not read page content and send nothing anywhere. |
| `storage` | Remember the on/off state, bands, preset and volume. |
| `tabCapture` | Fallback mode for pages with protected audio, only after you click **Use tab capture**. |
| `offscreen` | Run the tab-capture processing in the background after the popup closes. |
| `activeTab` | Access only the tab you clicked the icon on. |

## Limitations

- Chrome does not allow capturing its own pages (`chrome://…`) or the Chrome
  Web Store.
- Page mode covers HTML `<video>`/`<audio>`. Sound produced directly with Web
  Audio (browser games, some web synths) or protected media needs the
  tab-capture mode.
- Chrome requires a click on a page before Web Audio may start. If a video
  autoplays on a page you have never interacted with, EQ12 waits for your
  first click there (the status line says so). Audio is never muted while
  waiting.
- A tab can be captured by only one extension at a time, and capture adds a
  small audio delay (tens of milliseconds).

## Project structure

```
manifest.json            Extension manifest (Manifest V3)
src/core.js              Band frequencies, presets, defaults (shared everywhere)
src/chain.js             The audio chain: EQ bands, gain, limiter, analyser
src/shared.js            ES-module wrapper around core.js and chain.js
src/content/eq.js        Page mode: routes media elements through the chain
src/content/page-hook.js Page-world hook that marks DRM and page-owned media
src/content/fullscreen.js  Fullscreen helper for captured tabs
src/background.js        Service worker: badge, tab capture, fullscreen fix
src/offscreen/           Tab-capture mode audio processing
src/popup/               Popup UI: sliders, presets, spectrum and curve
src/popup/fonts/         Fira Sans Condensed (SIL Open Font License, see OFL.txt)
icons/                   Extension icons
_locales/                Extension and popup texts (English, Russian)
scripts/package.sh       Builds the Chrome Web Store zip into dist/
docs/store/              Store screenshots, promo tiles and listing texts
PRIVACY.md               Privacy policy
```

There is no build step: the source files are loaded by Chrome as they are.
`scripts/package.sh` only zips them for the Chrome Web Store.

## Privacy

EQ12 collects no data. See [PRIVACY.md](PRIVACY.md).

## License

[MIT](LICENSE)
