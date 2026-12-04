export type PixelOffset = {
  x: number;
  y: number;
};

/** Maximum pixel-shift excursion from center in Apple TV points (±6pt = ±12 physical pixels on 4K). */
export const PIXEL_SHIFT_RADIUS_PT = 6;

/** Background overscan padding (in pt) so full-screen walls/mats never expose black edge slivers while orbiting. */
export const PIXEL_SHIFT_OVERSCAN_PT = PIXEL_SHIFT_RADIUS_PT + 6;

/** Interval between subtle orbital steps during normal slideshow playback (90 seconds). */
export const PIXEL_SHIFT_NORMAL_INTERVAL_MS = 90 * 1000;

/** Tighter interval while holding on a single artwork (60 seconds — completes all 25 grid positions in 25 min). */
export const PIXEL_SHIFT_HELD_INTERVAL_MS = 60 * 1000;

/** Slow, imperceptible glide duration for each 3pt orbital nudge. */
export const PIXEL_SHIFT_GLIDE_MS = 2500;

/**
 * 25-point clockwise spiral covering every position in the 5×5 grid `[-6, -3, 0, +3, +6]²`
 * exactly once per cycle. Each step moves by at most 3pt (6px on 4K), matching Samsung OLED
 * Pixel Shift / orbiting without jarring jumps.
 */
export const PIXEL_SHIFT_ORBIT: readonly PixelOffset[] = [
  { x: 0, y: 0 },
  { x: 3, y: 0 },
  { x: 6, y: 0 },
  { x: 6, y: 3 },
  { x: 6, y: 6 },
  { x: 3, y: 6 },
  { x: 0, y: 6 },
  { x: -3, y: 6 },
  { x: -6, y: 6 },
  { x: -6, y: 3 },
  { x: -6, y: 0 },
  { x: -6, y: -3 },
  { x: -6, y: -6 },
  { x: -3, y: -6 },
  { x: 0, y: -6 },
  { x: 3, y: -6 },
  { x: 6, y: -6 },
  { x: 6, y: -3 },
  { x: 3, y: -3 },
  { x: 0, y: -3 },
  { x: -3, y: -3 },
  { x: -3, y: 0 },
  { x: -3, y: 3 },
  { x: 0, y: 3 },
  { x: 3, y: 3 },
];

export function pixelShiftOffsetForStep(step: number): PixelOffset {
  const len = PIXEL_SHIFT_ORBIT.length;
  const idx = ((Math.trunc(step) % len) + len) % len;
  return PIXEL_SHIFT_ORBIT[idx];
}

export function pixelShiftIntervalMs(held: boolean): number {
  return held ? PIXEL_SHIFT_HELD_INTERVAL_MS : PIXEL_SHIFT_NORMAL_INTERVAL_MS;
}
