# EQ12 privacy policy

_Last updated: December 11, 2026_

EQ12 is a browser extension that changes how audio in your browser tabs
sounds: a 12-band equalizer and a volume booster.

## What EQ12 collects

Nothing. EQ12 does not collect, store, transmit, sell or share any personal
or sensitive user data. It has no accounts, analytics, telemetry, ads or
tracking, and it makes no network requests.

## What stays on your device

- **Your settings** (equalizer bands, preset, volume, limiter, on/off) are
  saved with `chrome.storage.local` in your browser profile so they survive
  restarts. They never leave your device.
- **Audio** from tabs is processed in real time by the Web Audio API inside
  your browser and played back to you. It is never recorded, saved or sent
  anywhere.

## Permissions and why they are needed

| Permission | Use |
|---|---|
| Content scripts on all sites | Apply the equalizer to `<video>` and `<audio>` elements in the tabs you use, and notice when a captured tab enters fullscreen. The scripts do not read, collect or change page content. |
| `storage` | Save your settings locally. |
| `tabCapture` | Optional fallback for pages with protected audio, used only for the tab where you click "Use tab capture". |
| `offscreen` | Process that captured audio in the background after the popup closes. |
| `activeTab` | Access only the tab you opened the EQ12 window on. |

## Changes

If this policy changes, the new version will be published at this address
with a new date. If EQ12 ever started to handle user data, it would ask for
your consent first.

## Contact

Questions: open an issue at
https://github.com/medolovich/12eq-chromium/issues
