import type { FrameMode } from './frame';

export type TimeOfDayProfile = {
  isEvening: boolean;
  defaultFrameMode: FrameMode;
  /** Subtle ambient scrim over the frame/mat in evening hours to soften room glare on OLED. */
  eveningScrimOpacity: number;
};

/**
 * Derives ambient presentation defaults from the local wall clock (Apple TV has no ambient light sensor).
 * Evening (20:00–06:59) adds a gentle dark veil over the mat; daytime stays crisp.
 */
export function getTimeOfDayProfile(hour: number): TimeOfDayProfile {
  const isEvening = hour >= 20 || hour < 7;
  return {
    isEvening,
    defaultFrameMode: 'dark-gallery',
    eveningScrimOpacity: isEvening ? 0.14 : 0,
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
