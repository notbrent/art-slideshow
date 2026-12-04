export type PixelOffset = {
  x: number;
  y: number;
};

/** Maximum pixel-shift excursion from center in Apple TV points (±18pt = ±36 physical pixels on 4K). */
export const PIXEL_SHIFT_RADIUS_PT = 18;

/** Background overscan padding (in pt) so full-screen walls/mats never expose black edge slivers while orbiting. */
export const PIXEL_SHIFT_OVERSCAN_PT = PIXEL_SHIFT_RADIUS_PT + 10;

/** Max Ken Burns horizontal pan excursion in 16:9 Fill (OLED) mode. */
export const FILL_KEN_BURNS_PAN_PT = 14;

/**
 * Combined overscan padding for 16:9 Fill (OLED) so `orbitX (±18pt) + Ken Burns pan (±14pt) + rounding`
 * can never expose a black edge sliver at minimum zoom.
 */
export const FILL_OVERSCAN_PT = PIXEL_SHIFT_RADIUS_PT + FILL_KEN_BURNS_PAN_PT + 8;

/** Interval between subtle orbital steps during normal slideshow playback (60 seconds). */
export const PIXEL_SHIFT_NORMAL_INTERVAL_MS = 60 * 1000;

/** Tighter interval while holding / studying (45 seconds — completes all 25 grid positions in ~19 min). */
export const PIXEL_SHIFT_HELD_INTERVAL_MS = 45 * 1000;

/** Slow, imperceptible glide duration for each 9pt orbital nudge. */
export const PIXEL_SHIFT_GLIDE_MS = 4000;

/**
 * 25-point clockwise spiral covering every position in the 5×5 grid `[-18, -9, 0, +9, +18]²`
 * exactly once per cycle. Each step moves by at most 9pt (18px on 4K) over 4 seconds,
 * wide enough to sweep past frame rails and shadow edges on OLED panels.
 */
export const PIXEL_SHIFT_ORBIT: readonly PixelOffset[] = [
  { x: 0, y: 0 },
  { x: 9, y: 0 },
  { x: 18, y: 0 },
  { x: 18, y: 9 },
  { x: 18, y: 18 },
  { x: 9, y: 18 },
  { x: 0, y: 18 },
  { x: -9, y: 18 },
  { x: -18, y: 18 },
  { x: -18, y: 9 },
  { x: -18, y: 0 },
  { x: -18, y: -9 },
  { x: -18, y: -18 },
  { x: -9, y: -18 },
  { x: 0, y: -18 },
  { x: 9, y: -18 },
  { x: 18, y: -18 },
  { x: 18, y: -9 },
  { x: 9, y: -9 },
  { x: 0, y: -9 },
  { x: -9, y: -9 },
  { x: -9, y: 0 },
  { x: -9, y: 9 },
  { x: 0, y: 9 },
  { x: 9, y: 9 },
];

export function pixelShiftOffsetForStep(step: number): PixelOffset {
  const len = PIXEL_SHIFT_ORBIT.length;
  const idx = ((Math.trunc(step) % len) + len) % len;
  return PIXEL_SHIFT_ORBIT[idx];
}

export function pixelShiftIntervalMs(held: boolean): number {
  return held ? PIXEL_SHIFT_HELD_INTERVAL_MS : PIXEL_SHIFT_NORMAL_INTERVAL_MS;
}
