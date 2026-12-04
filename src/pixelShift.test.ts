import { expect, test } from 'bun:test';

import {
  PIXEL_SHIFT_HELD_INTERVAL_MS,
  PIXEL_SHIFT_NORMAL_INTERVAL_MS,
  PIXEL_SHIFT_ORBIT,
  PIXEL_SHIFT_OVERSCAN_PT,
  PIXEL_SHIFT_RADIUS_PT,
  pixelShiftIntervalMs,
  pixelShiftOffsetForStep,
} from './pixelShift';

test('pixel shift orbit visits all 25 unique grid positions within radius and moves smoothly by <= 3pt per axis', () => {
  expect(PIXEL_SHIFT_ORBIT).toHaveLength(25);

  const unique = new Set<string>();
  for (let i = 0; i < PIXEL_SHIFT_ORBIT.length; i++) {
    const pt = PIXEL_SHIFT_ORBIT[i];
    expect(Math.abs(pt.x)).toBeLessThanOrEqual(PIXEL_SHIFT_RADIUS_PT);
    expect(Math.abs(pt.y)).toBeLessThanOrEqual(PIXEL_SHIFT_RADIUS_PT);
    unique.add(`${pt.x},${pt.y}`);

    const next = PIXEL_SHIFT_ORBIT[(i + 1) % PIXEL_SHIFT_ORBIT.length];
    expect(Math.abs(next.x - pt.x)).toBeLessThanOrEqual(3);
    expect(Math.abs(next.y - pt.y)).toBeLessThanOrEqual(3);
  }

  expect(unique.size).toBe(25);
  expect(PIXEL_SHIFT_OVERSCAN_PT).toBeGreaterThan(PIXEL_SHIFT_RADIUS_PT);
});

test('pixelShiftOffsetForStep wraps cleanly and held mode uses tighter shift cadence', () => {
  expect(pixelShiftOffsetForStep(0)).toEqual({ x: 0, y: 0 });
  expect(pixelShiftOffsetForStep(25)).toEqual({ x: 0, y: 0 });
  expect(pixelShiftOffsetForStep(-1)).toEqual(PIXEL_SHIFT_ORBIT[24]);

  expect(pixelShiftIntervalMs(true)).toBe(PIXEL_SHIFT_HELD_INTERVAL_MS);
  expect(pixelShiftIntervalMs(false)).toBe(PIXEL_SHIFT_NORMAL_INTERVAL_MS);
  expect(PIXEL_SHIFT_HELD_INTERVAL_MS).toBeLessThan(PIXEL_SHIFT_NORMAL_INTERVAL_MS);
});
