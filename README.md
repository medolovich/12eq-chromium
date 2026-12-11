# EQ12 — 12-band equalizer and volume booster for Chrome

<p align="center">
  <img src="docs/screenshot.png" alt="EQ12 popup" width="420">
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
- **Per-tab control.** Turn it on only where you need it. Other tabs and other
  apps are not affected. An `ON` badge on the icon shows where it is active.
- **Feather-light.** Zero processes when off, about 1–2.5% of one CPU core when
  on. Idle bands are skipped entirely (details below).
- **Private by design.** No accounts, no analytics, no network requests. Audio
  is processed locally and never leaves your computer.
- **Fullscreen just works.** Videos (e.g. YouTube) go truly fullscreen even
  while the equalizer is active.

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
2. Click the EQ12 icon and press the power button so it shows **Вкл** (on).
3. Drag the band sliders, pick a preset, or raise the volume.

Tips:

- Sliders react to mouse drag, the mouse wheel and arrow keys
  (`Shift` + arrow for 3 dB steps). **Double-click** a slider to reset it to 0.
- Double-click the volume slider to return to 100%.
- **Equalizer** toggle bypasses all bands to compare with the original sound.
- **Limiter** toggle disables the clipping protection if you prefer raw output.
- Settings are saved automatically and shared by all tabs. The power state is
  per tab.

> The popup interface is currently in Russian.

## How it works

```
 tab audio ──► tabCapture stream ──► offscreen document (Web Audio API)
                                         │
     source ─► [active EQ bands] ─► gain (0–400%) ─► [limiter] ─► speakers
                                                         └─► analyser (only while the popup is open)
```

1. When you switch EQ12 on, the popup asks Chrome's
   [`tabCapture`](https://developer.chrome.com/docs/extensions/reference/api/tabCapture)
   API for that tab's audio stream.
2. A hidden [offscreen document](https://developer.chrome.com/docs/extensions/reference/api/offscreen)
   runs a Web Audio graph: a low-shelf filter, ten peaking filters and a
   high-shelf filter, followed by a gain node and a dynamics-compressor limiter.
   The processed audio is played back to your output device.
3. The popup sends setting changes to the graph; parameters glide over ~30 ms
   so there are no clicks.
4. When you switch it off on every tab, the offscreen document is closed and no
   extension code keeps running.

### Performance

The graph only contains the nodes that change the sound. A band at 0 dB is
removed from the chain, and the limiter is inserted only when the signal can
get louder than the original. The spectrum analyzer is connected only while the
popup is open and polls 25 times per second, less often during silence. The
response curve is redrawn only when settings change.

Measured in Chrome, percentage of one CPU core:

| State | CPU |
|---|---|
| Off | 0% (no processes) |
| On, all bands at 0 | ~1% |
| On, *Rock* preset, volume 250% | ~2.5% |
| Popup open with animated spectrum | ~12% (only while it is open) |

An active equalizer adds roughly 12 MB of memory.

## Permissions

| Permission | Why |
|---|---|
| `tabCapture` | Read the audio of the tab you switch EQ12 on for. |
| `offscreen` | Run the audio processing in the background after the popup closes. |
| `storage` | Remember your bands, preset and volume. |
| `activeTab` | Access only the tab you clicked the icon on. |
| Content script on all sites | A few lines that notice when a page enters fullscreen, so the window can go fullscreen while audio is captured. It reads nothing on the page. |

## Limitations

- Chrome does not allow capturing its own pages (`chrome://…`) or the Chrome
  Web Store.
- A tab can be captured by only one extension at a time, so EQ12 cannot run
  together with another tab-audio extension or screen recorder on the same tab.
- Capturing adds a small audio delay (tens of milliseconds), which is normally
  not noticeable.

## Project structure

```
manifest.json            Extension manifest (Manifest V3)
src/background.js        Service worker: offscreen document, capture, fullscreen fix
src/offscreen/           Web Audio graph
src/popup/               Popup UI: sliders, presets, spectrum and curve
src/content/fullscreen.js  Fullscreen helper
src/shared.js            Band frequencies, presets and defaults
icons/                   Extension icons
```

There is no build step: the source files are loaded by Chrome as they are.

## License

[MIT](LICENSE)
