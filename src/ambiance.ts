import type { FrameMode } from './frame';

export type TimeOfDayProfile = {
  isEvening: boolean;
  defaultFrameMode: FrameMode;
  /** Subtle ambient scrim over the frame/mat in evening hours to soften room glare on OLED. */
  eveningScrimOpacity: number;
  /** Matte OLED luminance ceiling scrim applied over the full artwork stage to cap peak whites & cut retention. */
  oledDimmerOpacity: number;
};

/**
 * Derives ambient presentation defaults from the local wall clock (Apple TV has no ambient light sensor).
 * Applies a subtle matte gallery luminance ceiling in daytime (14%) and a deeper evening veil (26%)
 * so paintings look like matte canvas rather than glowing displays while cutting OLED retention.
 */
export function getTimeOfDayProfile(hour: number): TimeOfDayProfile {
  const isEvening = hour >= 20 || hour < 7;
  return {
    isEvening,
    defaultFrameMode: 'ambient-glow',
    eveningScrimOpacity: isEvening ? 0.14 : 0,
    oledDimmerOpacity: isEvening ? 0.26 : 0.14,
  };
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
