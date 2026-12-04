import type { TvDisplayState } from '../modules/tv-display-mode';
import type { CatalogueEntry } from './catalogue';
import { DEFAULT_FRAME_MODE, type FrameMode } from './frame';

export type GalleryHoursMode = 'off' | 'evening' | 'daytime' | 'smart-night';

export const GALLERY_HOURS_MODES: readonly GalleryHoursMode[] = [
  'off',
  'smart-night',
  'evening',
  'daytime',
];

export const GALLERY_HOURS_LABELS: Record<GalleryHoursMode, string> = {
  off: 'Always On',
  'smart-night': 'Smart Night (7a–11p)',
  evening: 'Evening Only (5–11p)',
  daytime: 'Daytime (8a–10p)',
};

export type SessionDuration = '1h' | '2h' | '4h';

export const SESSION_DURATIONS: readonly SessionDuration[] = ['1h', '2h', '4h'];

export const SESSION_DURATION_LABELS: Record<SessionDuration, string> = {
  '1h': '1 hour',
  '2h': '2 hours',
  '4h': '4 hours',
};

export const SESSION_DURATION_MS: Record<SessionDuration, number> = {
  '1h': 60 * 60 * 1000,
  '2h': 2 * 60 * 60 * 1000,
  '4h': 4 * 60 * 60 * 1000,
};

export type TimeOfDayProfile = {
  isEvening: boolean;
  defaultFrameMode: FrameMode;
  /** Subtle ambient scrim over the frame/mat in evening hours to soften room glare on OLED. */
  eveningScrimOpacity: number;
  /** Matte OLED luminance ceiling scrim applied over the full artwork stage to cap peak whites & cut retention. */
  oledDimmerOpacity: number;
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

/**
 * Derives ambient presentation defaults from the local wall clock (Apple TV has no ambient light sensor).
 * Uses a smooth twilight ramp (18:00–20:30 dusk and 06:00–07:30 dawn) instead of an abrupt jump,
 * applying a subtle matte gallery luminance ceiling by day (14%) and a deeper evening veil (26%).
 */
export function getTimeOfDayProfile(hour: number, minute = 0): TimeOfDayProfile {
  const clock = ((hour % 24) + 24) % 24 + Math.max(0, Math.min(59, minute)) / 60;
  let nightFactor = 0;
  if (clock >= 20 || clock < 6) {
    nightFactor = 1;
  } else if (clock >= 18 && clock < 20) {
    nightFactor = (clock - 18) / 2;
  } else if (clock >= 6 && clock < 7.5) {
    nightFactor = 1 - (clock - 6) / 1.5;
  }
  const isEvening = clock >= 20 || clock < 7;
  return {
    isEvening,
    defaultFrameMode: DEFAULT_FRAME_MODE,
    eveningScrimOpacity: Number(lerp(0, 0.14, nightFactor).toFixed(3)),
    oledDimmerOpacity: Number(lerp(0.14, 0.26, nightFactor).toFixed(3)),
  };
}

/**
 * Computes the per-artwork adaptive OLED luminance ceiling combining:
 * 1. Time-of-day matte baseline (`0.14` day -> `0.26` night)
 * 2. Measured pixel APL (`luma` & `lumaP95`) so bright white-paper prints/airy skies get up to +15% extra dimming
 *    while dark chiaroscuro/nocturnes remain rich and un-muddied
 * 3. Conservative fallback for unmeasured prints/drawings or `unknown` / `hdr` display states
 */
export function computeArtworkOledDimmer(
  entry: CatalogueEntry | null,
  profile: TimeOfDayProfile,
  displayState: TvDisplayState = 'sdr',
  hdrWarningVisible = false
): number {
  if (hdrWarningVisible) return 0.68;

  let extra = 0;

  if (entry) {
    if (typeof entry.luma === 'number' && typeof entry.lumaP95 === 'number') {
      // Measured pixel-based APL governor: cap extra dimming at +0.15 so bright Impressionist works stay natural.
      if (entry.luma > 46) {
        extra += Math.min(0.11, ((entry.luma - 46) / 42) * 0.11);
      }
      if (entry.lumaP95 > 76) {
        extra += Math.min(0.05, ((entry.lumaP95 - 76) / 24) * 0.05);
      }
      extra = Math.min(0.15, extra);
    } else {
      // Unmeasured fallback priors: prints & drawings on paper are frequently high-APL bright white.
      const isPaperWork =
        entry.type === 'Print' ||
        entry.type === 'Drawing' ||
        /\b(paper|print|etching|engraving|lithograph|woodcut|watercolor)\b/i.test(entry.technique ?? '');
      if (entry.mood === 'dark') {
        extra += 0;
      } else if (entry.mood === 'airy' || isPaperWork) {
        extra += 0.09;
      } else {
        extra += 0.04;
      }
    }
  }

  if (displayState === 'hdr') {
    extra += 0.14;
  } else if (displayState === 'unknown') {
    extra += 0.05;
  }

  return Number(Math.min(0.46, profile.oledDimmerOpacity + extra).toFixed(3));
}

export type GalleryHoursStatus = {
  isOpen: boolean;
  preferNocturnes: boolean;
};

/** Evaluates whether the gallery should be displaying or parked in pure black based on wall clock. */
export function evaluateGalleryHours(mode: GalleryHoursMode, hour: number): GalleryHoursStatus {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (mode === 'off') {
    return { isOpen: true, preferNocturnes: false };
  }
  if (mode === 'evening') {
    const isOpen = h >= 17 && h < 23;
    return { isOpen, preferNocturnes: h >= 20 };
  }
  if (mode === 'daytime') {
    const isOpen = h >= 8 && h < 22;
    return { isOpen, preferNocturnes: h >= 20 };
  }
  // 'smart-night': open 7am–11pm, auto-switches to measured dark OLED nocturnes from 8pm–11pm
  const isOpen = h >= 7 && h < 23;
  return { isOpen, preferNocturnes: h >= 20 || h < 7 };
}

/** Formats "Claude Monet (French, 1840–1926)" into name + optional biographical note. */
export function formatArtist(raw: string): { name: string; detail: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { name: '', detail: '' };
  const match = trimmed.match(/^([^(]+?)\s*\(([^)]+)\)\s*$/);
  if (match) {
    return { name: match[1].trim(), detail: match[2].trim() };
  }
  return { name: trimmed, detail: '' };
}
