# Art Slideshow

An Apple TV (tvOS) fine-art gallery built with Expo SDK 58 and `react-native-tvos` that turns an OLED TV into a calm, museum-grade art display—the slideshow side of Samsung's *The Frame*, powered by public-domain museum art, native tvOS Liquid Glass (`expo-glass-effect`) and Apple SF Symbols (`expo-symbols`), and hardware-first OLED burn-in protection.

| Bottom Deck, Curator's Note & Send-to-Phone QR | Curated Exhibitions & Finite Museum Visits |
|---|---|
| ![Liquid Glass Bottom Deck with Curator Note and QR](docs/screenshots/panel-deck.jpg) | ![Curated Exhibitions and Finite Visits](docs/screenshots/exhibitions-overlay.jpg) |

| OLED Care, Gallery Hours & Stop Timer | Native OLED-Safe HDR Warning |
|---|---|
| ![OLED Care Tab](docs/screenshots/oled-care.jpg) | ![HDR Output Detected Alert](docs/screenshots/hdr-warning.jpg) |

| 16:9 Fill *(OLED Edge-to-Edge)* | Gallery Diptych *(2-Up Portraits, OLED)* |
|---|---|
| ![16:9 Fill OLED Frame](docs/screenshots/fill-screen.jpg) | ![Gallery Diptych OLED Frame](docs/screenshots/gallery-diptych.jpg) |

| Ambient Glow *(Default)* | Curator's Wall Sidebar *(Liquid Glass)* |
|---|---|
| ![Ambient Glow Default Frame](docs/screenshots/ambient-glow.jpg) | ![Liquid Glass Wall Sidebar](docs/screenshots/panel-sidebar.jpg) |

<details>
<summary><strong>More museum frame styles (Walnut Floater, White Oak & Linen, Brushed Brass, Salon Wall, Obsidian Mat)</strong></summary>

| Walnut Floater | White Oak & Belgian Linen |
|---|---|
| ![Walnut Floater Frame](docs/screenshots/walnut-floater.jpg) | ![White Oak and Belgian Linen Frame](docs/screenshots/oak-linen.jpg) |

| Brushed Satin Brass | Museum Salon Wall |
|---|---|
| ![Brushed Satin Brass Frame](docs/screenshots/brushed-brass.jpg) | ![Museum Salon Wall](docs/screenshots/salon-wall.jpg) |

| Obsidian Mat |
|---|
| ![Obsidian Mat Frame](docs/screenshots/obsidian-mat.jpg) |

</details>

The bundled catalogue holds **19,665 CC0 artworks** (**7,629 color paintings**, with **5,623 paintings pixel-measured** for mean/highlight luminance, 3-stop palette, and smart focal-point cropping) across four public-domain museum collections — the [Cleveland Museum of Art](https://www.clevelandart.org/open-access) (`14,805`), the [National Gallery of Art](https://github.com/NationalGalleryOfArt/opendata) (`2,894`), [SMK — National Gallery of Denmark](https://open.smk.dk) (`1,900`), and [The Metropolitan Museum of Art](https://github.com/metmuseum/openaccess) curated highlights (`66`). Every work is delivered at 4K-ready resolution, and four iconic CC0 works are bundled locally for instant cold start and seamless offline fallback.

Apple TV only. The app displays art while it is open in the foreground; it is not a system tvOS screensaver and does not run while the Apple TV sleeps.

> **About this project:** Planned, built, and iteratively reviewed across multiple frontier AI models (Claude Opus, Codex/GPT, and Gemini) in T3 Code, and verified on Apple TV 4K (`tvOS 27.2`).

## Run on a local Apple TV Simulator

### Prerequisites
- macOS with Xcode and a **tvOS Simulator runtime** installed (`Xcode → Settings → Components → tvOS`).
- [Bun](https://bun.sh) and CocoaPods (`pod`).

```sh
git clone https://github.com/notbrent/art-slideshow.git
cd art-slideshow
bun install
bun run tvos
```

`bun run tvos` (`expo run:ios`) handles everything automatically: prebuilding the tvOS Xcode project, installing Pods (including the local `TvDisplayMode` Swift Expo module), booting an Apple TV Simulator, compiling, launching the app, and starting Metro.

To test with faster slide transitions (15 seconds instead of 5 minutes):

```sh
EXPO_PUBLIC_INTERVAL_SECONDS=15 bun run tvos
```

## Commands

```sh
# Run all unit tests (47 tests)
bun test

# Typecheck
bun run typecheck

# Enrich & merge all 4 CC0 museums (Cleveland, NGA, SMK Denmark, The Met) into assets/catalogue.json
bun tools/catalogue/ingest-museums.ts

# Compute pixel-measured luminance, 3-stop palette, and focal-point metadata via native macOS Swift
bun tools/catalogue/run-pixel-analysis.ts

# Rebuild Cleveland base records from the museum's data dump
bun tools/catalogue/build.ts path/to/data.json

# Print catalogue counts without writing
bun tools/catalogue/build.ts path/to/data.json --dry-run

# Build with EAS and send to TestFlight
bunx eas-cli build --platform ios --profile production --auto-submit
```

## Additional information

<details>
<summary><strong>9 museum frame styles & native tvOS gallery interface</strong></summary>

### 9 Curated Frame Styles
- **Ambient Glow** *(default)* — fast, low-heat atmospheric palette wash derived from each painting's precomputed 3-stop palette (zero duplicate 4K blur decoding) with softened edges for OLED uniformity
- **16:9 Fill (OLED)** — gap-free edge-to-edge full-screen canvas (`40pt` combined overscan) with smart `focalY` cropping (preserving faces/horizons) and an imperceptible slow Ken Burns drift (`1.02×–1.07×`), eliminating static vertical pillarbox bars completely
- **Gallery Diptych (OLED)** — pairs two harmonious portrait paintings side-by-side filling the 16:9 screen with zero vertical pillarbox voids (automatically falls back to softened Ambient Glow for landscape works)
- **Walnut Floater** — directional American Walnut hardwood floater frame with a recessed black shadow gap on a softly spotlighted plaster wall
- **White Oak & Linen** — oiled Scandinavian White Oak moulding framing a woven Belgian linen mat with an OLED luminance cap and 8-ply cream beveled core
- **Brushed Brass** — slim architectural brushed satin brass rail with dark archival or capped ivory linen mat
- **Museum Salon Wall** — heritage European museum walls (Hunter Green, Prussian Blue, Venetian Oxblood, Warm Umber) lit by a warm overhead track spotlight
- **Obsidian Mat** — deep OLED-friendly archival charcoal/graphite mat with subtle cotton-rag tooth and recessed window
- **Full Screen** — pure `#000` OLED black with zero frame or mat

### Switchable Liquid Glass Panels, Look Closer & Curator's Note + QR
- **Bottom Deck** *(default)* — two-tier Apple TV+ Liquid Glass layout with spring-elevated `56×56pt` SF Symbol actions (**Favorite**, **Look Closer**, **Study**, **Info & QR**, **Hide**, **Layout**) above a floating 3-segment settings dock (**Frame**, **Gallery**, **Auto Title**)
- **Wall Sidebar** — compact floating left-edge Liquid Glass gallery placard respecting tvOS safe zones
- **Look Closer** — silky `1.9×` slow 4K brushwork detail tour gliding continuously across quadrants of the high-resolution scan (inherently OLED-safe motion)
- **Curator's Note & Send to Phone QR** — lazily fetches official museum wall descriptions and renders a scannable QR code opening the artwork's museum page on iPhone, plus a one-click **More by [Artist]** pill
- **Auto Title (`On` / `Off`)** — moves inside the OLED pixel-shift orbit with vertical jitter, dims text luminance, and gates to room transitions at fast `1m`/`2m` paces

### Tabbed Native tvOS Gallery Sheet (`Exhibitions` · `Filters` · `OLED Care`)
- **Exhibitions Tab**:
  - **5 Curated Exhibitions** with native tvOS 3D card parallax: **Impressionist Light**, **Evening Nocturnes** *(Measured Dark OLED)*, **Japanese Woodblocks**, **Nordic & Dutch Seas**, and **Your Favorites**
  - **3 Authored Finite Museum Visits**: **Water After Dark**, **Light & Atmosphere**, and **Quiet Interiors** — ordered 8-work ~20-minute exhibitions that fade cleanly to pure black at close
  - **One-Tap Evening Gallery** *(Measured Dark OLED + 60-min stop timer + auto-titles off)* and **Recently Viewed**
- **Filters Tab**: Spacious tvOS tiles for **Museum**, **Subject**, **TV Fit**, **Mood**, and **Pace** (`1m / 2m / 3m / 5m`), plus **Reset All Filters**
- **OLED Care Tab**: **Stop Timer** (`1h / 2h / 4h`), **Gallery Hours** (`Always On`, `Smart Night 7a–11p`, `Evening 5–11p`, `Daytime 8a–10p`), and **OLED Display** (`SDR / HDR` live status & alert toggle)

</details>

<details>
<summary><strong>How a session works, deep links & remote controls</strong></summary>

A session launches immediately on a bundled CC0 highlight and flows through curated thematic rooms (6–7 works per room) with palette-harmonious ordering, smooth 2.8-second crossfades, and local implicit personalization (gently down-weighting artists/styles you hide or quickly skip within 8 seconds). Preferences, favorites, hidden works, recently viewed history, and skip weights persist locally in tvOS `Library/Caches`. Startup, image load, display mode, and session exposure summaries are instrumented via `expo-observe`.

Deep links are supported via the `artslideshow://` scheme (`artslideshow://evening`, `artslideshow://exhibition/<id>`, `artslideshow://authored/<id>`, `artslideshow://artwork/<id>`).

| Remote input | Action |
|---|---|
| `Right` / `Left` (or swipe) | Next / previous artwork in session history (prefetches 3 slides ahead; supports rapid browsing) |
| `Down` / `Select` | Open the native Liquid Glass museum panel (**Bottom Deck** or **Wall Sidebar**) |
| `Back` *(while panel or Gallery sheet is open)* | Step back from Gallery sheet to panel, exit Look Closer, or dismiss cleanly |
| `Up` / Long-press `Up` | Crossfade forward / backward through the 9 museum frame styles |
| `Play/Pause` | Study current work (pauses rotation strictly up to the remaining 5-minute OLED ceiling) |
| Long-press `Play/Pause` | Toggle **Look Closer** 4K brushwork detail tour |
| Long-press `Select` | Favorite / unfavorite current work |
| Long-press `Down` | Permanently hide current work and advance |

</details>

<details>
<summary><strong>OLED burn-in protection</strong></summary>

A static image wears an OLED panel unevenly. Art Slideshow layers hardware, native tvOS, and rendering protections to minimize risk (no app can eliminate OLED wear completely):

- **Strict 5-minute monotonic exposure ceiling**: Every displayed artwork gets a single monotonic 5-minute deadline when first shown. Study/Hold toggles, frame switches, and failed-load retries cannot extend it; single-work collections park pure black at expiry.
- **Native Swift blanking watchdog (`modules/tv-display-mode`)**: Arms a monotonic native timer on tvOS that covers the key window in pure `#000` above all modals and releases `UIApplication.isIdleTimerDisabled` if JS ever stalls or when the app resigns active/backgrounds.
- **Automatic SDR forcing + live HDR output detection**: Sets `UIAppSupportsHDR: false` in `app.json` so Apple TV 4K steps down to SDR on launch (and restores HDR on exit). `TvDisplayModeModule` observes `AVDisplayManager` mode switches and `UIScreen.currentEDRHeadroom`; if Apple TV still outputs HDR (e.g. Match Dynamic Range is Off), an OLED-safe subdued **HDR Output Detected** alert appears with continuous drift and a 75-second idle auto-blank timeout.
- **Thermal protection**: Monitors `ProcessInfo.thermalState`, cutting prefetch and simplifying motion at `.serious` and parking pure black at `.critical`.
- **Pixel-measured adaptive dimming & twilight ramp**: Uses offline-measured `luma` and `lumaP95` per painting to apply up to +15% extra matte dimming on bright/white-paper works on top of a smooth twilight luminance ramp (`14%` daytime → `26%` night), plus a dedicated luminance cap on bright cream mats.
- **Gap-free motion, anti-stacking & orbiting**: **16:9 Fill (OLED)** and **Gallery Diptych (OLED)** eliminate static vertical pillarbox bars. All framed modes vary scale/offset (widened when Orientation is locked), anchor vignettes to each slide's jittered artwork rect, alternate aspect ratios across room boundaries, and run continuous `±18pt` (`±36px` on 4K) 25-point pixel-shift orbiting (including the auto-caption).
- **Zero standing UI & scheduled shutdown**: Auto-captions fade out after 6 seconds (and gate to room changes at `1m`/`2m`), modals enforce a 15s idle + 60s hard ceiling, and **Stop Timer** (`1h / 2h / 4h`) + **Gallery Hours** fade to pure black and return control to tvOS sleep.

Also recommended on your TV & Apple TV:
- Enable **Apple TV Settings → Video and Audio → Match Content → Match Dynamic Range: On** (or set Format to **4K SDR**).
- Lower SDR OLED pixel brightness for the Apple TV HDMI input and keep your TV's built-in Pixel Shift / Panel Care enabled.
- Do not set the Apple TV screensaver or sleep timer to Never.

</details>

<details>
<summary><strong>Catalogue builder options</strong></summary>

Get `data.json` from [ClevelandMuseumArt/openaccess](https://github.com/ClevelandMuseumArt/openaccess) (it is stored with git LFS).

| Option | Default | Meaning |
|---|---|---|
| `--output WxH` | `3840x2160` | The screen size in pixels. A work passes when the screen shows the whole image without enlarging it. |
| `--types A,B` | `Painting,Drawing,Print` | The values of the dump's `type` field to keep. |
| `--max-aspect N` | `3` | Maximum aspect ratio (`max(w/h, h/w)`) to keep, excluding extreme scrolls/strips. |
| `--dry-run` | off | Print the counts and write nothing. |

The builder keeps only records whose `share_license_status` is `CC0`. It uses the museum's `web` and `print` JPEG files. It does not use the `full` files, which are uncompressed TIFFs of several hundred megabytes.

</details>

<details>
<summary><strong>TestFlight setup</strong></summary>

1. Verify `expo.ios.bundleIdentifier` in `app.json` and link the project to EAS:
   ```sh
   bunx eas-cli init
   ```
2. Create the tvOS app record in App Store Connect (matching your bundle ID) before your first submission.
3. Build and submit to TestFlight (`eas.json` sets `EXPO_TV=1` so EAS CLI automatically creates and manages the tvOS App Store provisioning profile):
   ```sh
   bunx eas-cli build --platform ios --profile production --auto-submit
   ```

</details>

## License

The catalogue data and artwork images come under [CC0](https://creativecommons.org/publicdomain/zero/1.0/) from the Cleveland Museum of Art, National Gallery of Art, SMK — National Gallery of Denmark, and The Metropolitan Museum of Art.
