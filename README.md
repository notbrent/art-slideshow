# Art Slideshow

An Apple TV (tvOS) app built with Expo SDK 58 and `react-native-tvos` that turns an OLED TV into a calm, gallery-style art display—the slideshow side of Samsung's *The Frame*, powered by public-domain museum art, native tvOS Liquid Glass (`expo-glass-effect`) and Apple SF Symbols (`expo-symbols`), and OLED burn-in care.

| Ambient Glow *(Default)* | Bottom Deck *(Liquid Glass)* |
|---|---|
| ![Ambient Glow Default Frame](docs/screenshots/ambient-glow.jpg) | ![Liquid Glass Bottom Deck](docs/screenshots/panel-deck.jpg) |

| Curator's Wall Sidebar *(Liquid Glass)* | Walnut Floater |
|---|---|
| ![Liquid Glass Wall Sidebar](docs/screenshots/panel-sidebar.jpg) | ![Walnut Floater Frame](docs/screenshots/walnut-floater.jpg) |

| White Oak & Belgian Linen | Brushed Satin Brass |
|---|---|
| ![White Oak and Belgian Linen Frame](docs/screenshots/oak-linen.jpg) | ![Brushed Satin Brass Frame](docs/screenshots/brushed-brass.jpg) |

| Museum Salon Wall | Obsidian Mat |
|---|---|
| ![Museum Salon Wall](docs/screenshots/salon-wall.jpg) | ![Obsidian Mat Frame](docs/screenshots/obsidian-mat.jpg) |

The bundled catalogue holds **19,665 CC0 artworks** (**7,629 color paintings**) across four public-domain museum collections — the [Cleveland Museum of Art](https://www.clevelandart.org/open-access) (`14,805`), the [National Gallery of Art](https://github.com/NationalGalleryOfArt/opendata) (`2,894`), [SMK — National Gallery of Denmark](https://open.smk.dk) (`1,900`), and [The Metropolitan Museum of Art](https://github.com/metmuseum/openaccess) curated highlights (`66`). Every work is delivered at 4K-ready resolution, and four iconic CC0 works are bundled locally for instant cold start and seamless offline fallback.

Apple TV only. The app displays art while it is open in the foreground; it is not a system tvOS screensaver and does not run while the Apple TV sleeps.

> **About this project:** Planned, built, and iteratively reviewed across multiple AI models (Claude, Codex/GPT, and Gemini) in T3 Code, then verified on the Apple TV 4K Simulator (`tvOS 27.2`).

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

`bun run tvos` (`expo run:ios`) handles everything automatically: prebuilding the tvOS Xcode project, installing Pods, booting an Apple TV Simulator, compiling, launching the app, and starting Metro.

To test with faster slide transitions (15 seconds instead of 5 minutes):

```sh
EXPO_PUBLIC_INTERVAL_SECONDS=15 bun run tvos
```

## Commands

```sh
# Run all unit tests (40 tests)
bun test

# Typecheck
bun run typecheck

# Enrich & merge all 4 CC0 museums (Cleveland, NGA, SMK Denmark, The Met) into assets/catalogue.json
bun tools/catalogue/ingest-museums.ts

# Rebuild Cleveland base records from the museum's data dump
bun tools/catalogue/build.ts path/to/data.json

# Print catalogue counts without writing
bun tools/catalogue/build.ts path/to/data.json --dry-run

# Build with EAS and send to TestFlight
bunx eas-cli build --platform ios --profile production --auto-submit
```

## Additional information

<details>
<summary><strong>Frame styles & collection filters</strong></summary>

### 8 Museum Frame Styles
- **Ambient Glow** *(default)* — soft atmospheric blurred color wash derived from the current painting with softened edges for OLED uniformity
- **16:9 Fill (OLED)** — edge-to-edge full-screen fill with an imperceptible slow Ken Burns drift (`scale 1.00×–1.06×`), eliminating static vertical pillarbox bars completely
- **Walnut Floater** — directional American Walnut hardwood floater frame with a recessed black shadow gap on a softly spotlighted plaster wall
- **White Oak & Linen** — oiled Scandinavian White Oak moulding framing a woven Belgian linen mat with an 8-ply cream beveled core
- **Brushed Brass** — slim architectural brushed satin brass rail with dark archival or ivory linen mat
- **Museum Salon Wall** — heritage European museum walls (Hunter Green, Prussian Blue, Venetian Oxblood, Warm Umber) lit by a warm overhead track spotlight
- **Obsidian Mat** — deep OLED-friendly archival charcoal/graphite mat with subtle cotton-rag tooth and recessed window
- **Full Screen** — pure `#000` OLED black with zero frame or mat

### Switchable Liquid Glass Panels & Auto Title
- **Bottom Deck** *(default)* — two-tier Apple TV+ Liquid Glass layout with inline circular SF Symbol actions and a floating settings capsule
- **Wall Sidebar** — compact floating left-edge Liquid Glass gallery placard leaving the artwork unobstructed; switch freely between **Bottom Deck** and **Wall Sidebar** right from the panel
- **Auto Title (`On` / `Off`)** — toggle whether a brief title caption automatically fades in on slide changes (press **Down** or **Select** anytime to inspect a piece)

### Curated Exhibitions & Quick Filter Bar
Opening **Exhibitions** from either the Bottom Deck or Wall Sidebar presents a visual 1-click **Curated Exhibitions** ribbon above a floating Liquid Glass 5-pill filter capsule:
- **5 Curated Exhibitions**: **Impressionist Light**, **Evening Nocturnes** *(Dark OLED Palette)*, **Japanese Woodblocks**, **Nordic & Dutch Seas**, and **★ Your Favorites**
- **5 Composable Quick Filters**:
  - **Museum** — All (4), Cleveland, National Gallery, SMK Denmark, The Met
  - **Subject** — All, Landscapes, Seascapes, Portraits, Still Life, Cityscapes, Night
  - **Fit** — All, Landscape *(16:9 friendly)*, Portrait
  - **Mood** — All, Dark OLED, Warm, Cool, Airy
  - **Pace** — 1 min, 3 min, 5 min, 15 min, 30 min, or **Stay** *(holds indefinitely with 45s Samsung OLED-style pixel orbiting)*

</details>

<details>
<summary><strong>How a session works & remote controls</strong></summary>

A session starts when the app opens, launching immediately on a bundled CC0 highlight and then flowing through curated thematic rooms (6–7 works per room—e.g. Impressionism, 19th-Century Landscapes, Japanese Woodblocks, Artist Spotlights, and Archive Discovery) with smooth 2.8-second crossfades. Seen history, favorites, hidden works, frame style, exhibition & facet filters (Museum, Subject, Fit, Mood, Slide Pace), panel layout, and Auto Title preference are persisted locally in tvOS `Library/Caches`. Runtime startup, navigation, and image-load telemetry is instrumented via `expo-observe`.

While a session runs, the app sets `UIApplication.isIdleTimerDisabled` (through `expo-keep-awake`) to hold off the tvOS screensaver. During brief network outages, it falls back seamlessly to disk-cached and bundled starter works rather than going black.

| Remote input | Action |
|---|---|
| `Right` / `Left` (or swipe) | Next / previous artwork in session history (prefetches 3 slides ahead; supports rapid browsing) |
| `Down` / `Select` | Open the native Liquid Glass museum panel (**Bottom Deck** or **Wall Sidebar**) with **Frame**, **Exhibitions**, **Auto Title**, **Panel**, **Favorite**, **Hold**, and **Hide** controls |
| `Back` *(while panel or Exhibitions is open)* | Step back from Exhibitions to the panel, or dismiss cleanly |
| `Up` / Long-press `Up` | Crossfade forward / backward through the 7 museum frame styles |
| `Play/Pause` | Hold current work (auto-resumes after 30 minutes for OLED safety) |
| Long-press `Select` | Favorite / unfavorite current work |
| Long-press `Down` | Permanently hide current work and advance |

A session ends after 4 hours. The screen fades to black and tvOS idle behaviour is back in control.

</details>

<details>
<summary><strong>OLED burn-in</strong></summary>

A static image wears an OLED panel unevenly. The app reduces this risk and does not remove it.

- Each image is visible for one interval (default 5 minutes). When the next image is slow to load, a 10-second OLED grace deadline fades the current image to pure black so no artwork overstays. Play/Pause holds are capped at 30 minutes.
- `UIAppSupportsHDR` is set to `false` in `app.json`, so Apple TV 4K automatically steps down to SDR while displaying art (preventing peak HDR nit blasting) and switches back to HDR/Dolby Vision when you exit.
- Default framing uses **Ambient Glow** (a softened blurred color wash with no hard edge border), with **16:9 Fill (OLED)** (zero vertical pillarbox bars + slow Ken Burns drift), **Obsidian Mat**, dark gallery walls, and **Full Screen** also available. A subtle matte **OLED luminance ceiling** (14% daytime / 26% evening) caps peak whites across the entire stage to cut retention and give paintings a matte canvas look.
- Every framed artwork varies scale (`88%–100%`) and horizontal placement (`±2.5%`), alternates aspect ratios across consecutive slides so vertical frame boundaries don't stack on identical pixel columns, and runs continuous **pixel-shift orbiting**—imperceptibly gliding the entire stage along a 25-point clockwise 5×5 orbit (`±18pt` / `±36px` on 4K) every 60 seconds during playback and every 45 seconds while Held/Stay, with overscan backdrops so edges never show black gaps.
- The launch screen is black, there is no standing UI on screen (**Auto Title** can be disabled completely or fades out after 6 seconds, and the Liquid Glass panel fades completely to 0%), and a session ends after 4 hours.

Also do these on the TV and the Apple TV:

- Lower the brightness in the TV's picture settings for the Apple TV's HDMI input.
- Turn on the TV's own pixel shift and panel care features if it has them.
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
