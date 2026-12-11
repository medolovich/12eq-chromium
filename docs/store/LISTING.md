# Chrome Web Store listing

Text and answers for the Developer Dashboard. Package: run
`scripts/package.sh` and upload `dist/eq12-<version>.zip`.

## Store listing tab

**Name and summary** come from the manifest (`_locales/*/messages.json`).

**Category:** Tools. **Language:** English, plus a Russian translation.

### Detailed description (English)

```
EQ12 puts a real 12-band graphic equalizer and a volume booster on every browser tab.

Turn it on once and every tab that plays audio gets the same sound: YouTube, music and podcast sites, online courses, video calls in the browser. Turn it off and everything is back to normal. Your settings survive browser restarts.

WHAT YOU GET
• 12 bands from 32 Hz to 16 kHz, ±12 dB each
• Volume boost up to 400% for quiet videos and streams
• Built-in limiter that keeps boosted sound clean instead of distorted
• 12 presets: Flat, Bass, Bass & treble, Rock, Pop, Electronic, Hip-hop, Jazz, Classical, Vocal, Treble, Night
• Live spectrum and the exact response curve of your settings
• Works with protected players too: one click switches that tab to tab capture
• Interface in English and Russian

LIGHTWEIGHT
Silent tabs cost nothing. Bands at 0 dB are skipped, the audio engine sleeps when playback pauses, and the spectrum runs only while the EQ12 window is open. A playing tab typically uses under 1% of one CPU core.

PRIVATE
EQ12 collects no data, has no accounts, ads or analytics, and makes no network requests. Audio is processed locally in your browser and never recorded or sent anywhere.

Source code: https://github.com/medolovich/12eq-chromium
```

### Detailed description (Russian)

```
EQ12 добавляет настоящий 12-полосный эквалайзер и усилитель громкости во все вкладки браузера.

Включите его один раз, и все вкладки со звуком звучат одинаково: YouTube, музыка и подкасты, онлайн-курсы, видеозвонки в браузере. Выключите, и всё вернётся как было. Настройки сохраняются после перезапуска браузера.

ЧТО ВНУТРИ
• 12 полос от 32 Гц до 16 кГц, ±12 дБ каждая
• Усиление громкости до 400% для тихих видео и трансляций
• Встроенный лимитер, чтобы усиленный звук не хрипел
• 12 пресетов: Ровно, Бас, Бас и верха, Рок, Поп, Электроника, Хип-хоп, Джаз, Классика, Голос, Верха, Ночной
• Живой спектр и точная кривая ваших настроек
• Работает и с защищёнными плеерами: один клик переводит вкладку на захват звука
• Интерфейс на русском и английском

ЛЁГКИЙ
Вкладки без звука ничего не нагружают. Полосы на 0 дБ не обсчитываются, звуковой движок засыпает на паузе, а спектр работает только пока открыто окно EQ12. Играющая вкладка обычно занимает меньше 1% одного ядра процессора.

ПРИВАТНЫЙ
EQ12 не собирает данные, в нём нет аккаунтов, рекламы и аналитики, и он не обращается к сети. Звук обрабатывается прямо в браузере и никуда не записывается и не отправляется.

Исходный код: https://github.com/medolovich/12eq-chromium
```

### Graphics

| Field | File |
|---|---|
| Store icon (128×128) | `store-icon-128.png` |
| Screenshots, English (1280×800) | `screenshot-1-bass-en.png` … `screenshot-4-drm-en.png` |
| Screenshots, Russian (1280×800) | `screenshot-1-bass-ru.png` … `screenshot-4-drm-ru.png` |
| Small promo tile (440×280) | `promo-small-440x280.png` |
| Marquee promo tile (1400×560), optional | `promo-marquee-1400x560.png` |

**Homepage URL:** https://github.com/medolovich/12eq-chromium
**Support URL:** https://github.com/medolovich/12eq-chromium/issues

## Privacy practices tab

**Single purpose**

```
EQ12 adjusts the sound of audio and video playing in browser tabs with a 12-band equalizer and a volume booster.
```

**Permission justifications**

| Permission | Justification |
|---|---|
| Host permission (content scripts on all URLs) | The equalizer must apply to audio and video on whatever site the user plays media, in every tab, from a single on/off switch. The content scripts only route the page's own <video>/<audio> elements through a local Web Audio equalizer, and mark media the page already processes itself so it is left alone. They do not read, collect, modify or transmit page content. |
| storage | Saves the user's equalizer settings (bands, preset, volume, limiter, on/off) locally so they apply to all tabs and survive browser restarts. |
| tabCapture | Fallback for pages whose audio cannot be reached by the content script (DRM-protected or cross-origin media). Used only for the tab where the user clicks "Use tab capture" in the popup; the captured audio is equalized and played back locally, never recorded or sent anywhere. |
| offscreen | Hosts the Web Audio processing for a captured tab after the popup closes, as tab-capture streams need a document context. |
| activeTab | Lets the popup read the current tab's title and address to show its status, and authorizes tab capture for that tab after the user's click. |

**Remote code:** No, I am not using remote code. (All scripts and fonts are in the package.)

**Data usage:** leave every data type unchecked (EQ12 collects none). Check all three certifications:
- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:** https://github.com/medolovich/12eq-chromium/blob/main/PRIVACY.md

## Distribution tab

Free, Public, all regions.
