# Art Slideshow

An Apple TV (tvOS) app built with Expo SDK 57 and `react-native-tvos` that turns an OLED TV into a calm, gallery-style art display—the slideshow side of Samsung's *The Frame*, powered by public-domain museum art and designed from the ground up with OLED burn-in safety in mind.

| Dark Gallery Mode (Default) | Floating Frame Mode |
|---|---|
| ![Dark Gallery Mode](docs/screenshots/dark-gallery-room.jpg) | ![Floating Frame Mode](docs/screenshots/floating-frame.jpg) |

The bundled catalogue holds 14,805 CC0 paintings, drawings, and prints from the [Cleveland Museum of Art's open access collection](https://www.clevelandart.org/open-access) (filtered at runtime to 14,699 works excluding extreme >3:1 scrolls). Every work is high enough resolution that a 4K (`3840×2160`) screen never enlarges it, and four iconic CC0 works are bundled locally for instant cold start and seamless offline fallback.

Apple TV only. The app displays art while it is open in the foreground; it is not a system tvOS screensaver and does not run while the Apple TV sleeps.

> **About this project:** Planned, built, and iteratively reviewed across multiple AI models (Claude, Codex/GPT, and Gemini) in T3 Code, then verified on the Apple TV 4K Simulator (`tvOS 27.2`).

## Run on a local Apple TV Simulator

### Prerequisites
- macOS with Xcode and a **tvOS Simulator runtime** installed (`Xcode → Settings → Components → tvOS`).
- Node.js + CocoaPods (`pod`), and optionally [Bun](https://bun.sh) for running tests and the catalogue builder.

### 1. Clone and install dependencies

```sh
git clone https://github.com/notbrent/art-slideshow.git
cd art-slideshow
npm install
```

### 2. Generate the tvOS native project and install Pods

```sh
npx expo prebuild --platform ios
```

*(Includes [plugins/withUIScene.js](plugins/withUIScene.js), which configures Expo SDK 57's `EXExpoAppSceneDelegate` required by tvOS 27+.)*

### 3. Boot an Apple TV 4K Simulator

Find an available Apple TV simulator UDID and boot it:

```sh
xcrun simctl list devices available | grep "Apple TV"
xcrun simctl boot "<APPLE_TV_UDID>"
```

### 4. Start Metro and build/run the app

In one terminal, start Metro (set `EXPO_PUBLIC_INTERVAL_SECONDS` if you want faster rotation while testing):

```sh
EXPO_PUBLIC_INTERVAL_SECONDS=15 npx expo start --clear
```

In a second terminal, build, install, and launch onto the booted Apple TV Simulator:

```sh
xcodebuild -workspace ios/ArtSlideshow.xcworkspace \
  -scheme ArtSlideshow \
  -configuration Debug \
  -sdk appletvsimulator \
  -destination "id=<APPLE_TV_UDID>" \
  -derivedDataPath /tmp/dd-artslideshow build

xcrun simctl install "<APPLE_TV_UDID>" \
  /tmp/dd-artslideshow/Build/Products/Debug-appletvsimulator/ArtSlideshow.app

xcrun simctl launch "<APPLE_TV_UDID>" com.brentsagents.art-slideshow
```

*(You can also run `npx expo run:ios` directly if your Apple TV Simulator is already selected/booted.)*

## Commands

```sh
# Run all unit tests (35 tests)
bun test

# Typecheck
npx tsc --noEmit

# Rebuild assets/catalogue.json from the museum's data dump
bun tools/catalogue/build.ts path/to/data.json

# Print catalogue counts without writing
bun tools/catalogue/build.ts path/to/data.json --dry-run

# Build with EAS and send to TestFlight
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

## Additional information

<details>
<summary><strong>How a session works & remote controls</strong></summary>

A session starts when the app opens, launching immediately on a bundled CC0 highlight and then flowing through curated thematic rooms (6–7 works per room—e.g. Impressionism, 19th-Century Landscapes, Japanese Woodblocks, Artist Spotlights, and Archive Discovery) with smooth 2.8-second crossfades. Seen history, favorites, hidden works, and your chosen frame mode are persisted locally in tvOS `Library/Caches`.

While a session runs, the app sets `UIApplication.isIdleTimerDisabled` (through `expo-keep-awake`) to hold off the tvOS screensaver. During brief network outages, it falls back seamlessly to disk-cached and bundled starter works rather than going black.

| Remote input | Action |
|---|---|
| `Right` / `Left` (or swipe) | Next / previous artwork in session history |
| `Select` | Toggle on-demand museum placard (auto-hides after 12s), or start a new session when ended |
| `Play/Pause` | Hold current work (auto-resumes after 30 minutes for OLED safety) |
| `Up` | Cycle frame mode (*Dark Gallery* → *Floating Frame* → *Minimal Black* → *Daytime Mat*) |
| `Down` (or long-press `Select`) | Favorite / unfavorite current work |
| Long-press `Down` | Permanently hide current work and advance |

A session ends after 4 hours. The screen fades to black and tvOS idle behaviour is back in control.

</details>

<details>
<summary><strong>OLED burn-in</strong></summary>

A static image wears an OLED panel unevenly. The app reduces this risk and does not remove it.

- Each image is visible for one interval (default 5 minutes). When the next image is slow to load, a 10-second OLED grace deadline fades the current image to pure black so no artwork overstays. Play/Pause holds are capped at 30 minutes.
- Default framing uses low-luminance **Dark Gallery** mats with soft inset shadows and per-slide frame-width variation (plus a **Floating Frame** mode on pure black where the entire framed object jitters).
- Every artwork is drawn at a random size between 94% and 100% of its fitted aperture and jitters by up to ±3% around center, while evening hours (20:00–06:59) apply a subtle dark scrim over the mat.
- The launch screen is black, there is no standing UI on screen (the museum placard and status pills auto-hide), and a session ends after 4 hours.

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

Verify `expo.ios.bundleIdentifier` in `app.json` and run `npx eas-cli@latest init` before the first build.

EAS creates iOS provisioning profiles, not tvOS ones. For a tvOS-only project, create the tvOS App Store provisioning profile on Apple's developer site and upload it to the project's credentials page. See [Build Expo apps for TV](https://docs.expo.dev/guides/building-for-tv/#credentials-for-tvos-app-store-builds).

</details>

## License

The catalogue data and artwork images come from the Cleveland Museum of Art under [CC0](https://creativecommons.org/publicdomain/zero/1.0/).
