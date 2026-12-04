import { fitScale, type Size } from './catalogue';

type Random = () => number;

/** The indices 0..count-1 in random order (Fisher–Yates). */
export function shuffledOrder(count: number, random: Random = Math.random): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export type Placement = { left: number; top: number; width: number; height: number };

/** Smallest size, as a fraction of the fitted size, that an image is shown at (varied to prevent static vertical edge stacking on OLEDs). */
export const MIN_PLACEMENT_SCALE = 0.88;

/** Maximum random shift around center, as a fraction of each screen dimension (±2.5% ≈ ±48pt / ±96px on 4K so vertical frame boundaries never stack on the same pixel columns). */
export const MAX_CENTER_JITTER = 0.025;

/**
 * Parses an interval in seconds (e.g. from EXPO_PUBLIC_INTERVAL_SECONDS) into milliseconds.
 * Falls back to `defaultSeconds` when unset, empty, non-finite, or non-positive.
 */
export function parseIntervalMs(raw: string | undefined, defaultSeconds = 300): number {
  if (raw == null || raw.trim() === '') return defaultSeconds * 1000;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds <= 0) return defaultSeconds * 1000;
  return seconds * 1000;
}

/**
 * Where to draw an image on the screen, in the units of `screen`.
 *
 * The whole image is visible and is never enlarged. Size varies between
 * `MIN_PLACEMENT_SCALE` and 100% of the fitted size, and position jitters
 * around the center within the smaller of the free space or `MAX_CENTER_JITTER`
 * of the screen, so edges do not land on the same pixels every time while
 * portrait works stay visually centered.
 */
export function placement(image: Size, screen: Size, random: Random = Math.random): Placement {
  const fitted = Math.min(1, fitScale(image, screen));
  const scale = fitted * (MIN_PLACEMENT_SCALE + random() * (1 - MIN_PLACEMENT_SCALE));
  const width = image.width * scale;
  const height = image.height * scale;
  const centerX = (screen.width - width) / 2;
  const centerY = (screen.height - height) / 2;
  const maxShiftX = Math.min(centerX, screen.width * MAX_CENTER_JITTER);
  const maxShiftY = Math.min(centerY, screen.height * MAX_CENTER_JITTER);
  return {
    left: centerX + (random() * 2 - 1) * maxShiftX,
    top: centerY + (random() * 2 - 1) * maxShiftY,
    width,
    height,
  };
}
