import { describe, expect, it } from 'vitest';

import {
  CARD_FLIP_DURATION,
  DEAL_DURATION,
  DRAW_AFTER_TRICK,
  PLAY_DURATION,
  SWEEP_DURATION,
  TRICK_HOLD_MS,
  getScaledDuration,
} from './timing.js';

/** Every core flight/animation duration, with its exported name for readable failures. */
const CORE_DURATIONS = [
  ['DEAL_DURATION', DEAL_DURATION],
  ['PLAY_DURATION', PLAY_DURATION],
  ['CARD_FLIP_DURATION', CARD_FLIP_DURATION],
  ['SWEEP_DURATION', SWEEP_DURATION],
];

describe('motion timing', () => {
  it.each(CORE_DURATIONS)('%s stays inside the 0.15–0.40s band', (_name, value) => {
    expect(value).toBeGreaterThanOrEqual(0.15);
    expect(value).toBeLessThanOrEqual(0.4);
  });

  it('starts replacement draws right after the trick sweep', () => {
    expect(DRAW_AFTER_TRICK).toBeCloseTo(TRICK_HOLD_MS / 1000 + SWEEP_DURATION * 0.65, 6);
    expect(DRAW_AFTER_TRICK).toBeGreaterThan(TRICK_HOLD_MS / 1000);
  });
});

describe('getScaledDuration', () => {
  it('returns the base duration for normal speed (and by default)', () => {
    expect(getScaledDuration(PLAY_DURATION, 'normal')).toBe(PLAY_DURATION);
    expect(getScaledDuration(PLAY_DURATION)).toBe(PLAY_DURATION);
    expect(getScaledDuration(0.2, 'anything-else')).toBe(0.2);
  });

  it('compresses fast mode to 65% but never below 0.15s', () => {
    expect(getScaledDuration(DEAL_DURATION, 'fast')).toBe(0.195);
    expect(getScaledDuration(PLAY_DURATION, 'fast')).toBe(0.156);
    expect(getScaledDuration(0.22, 'fast')).toBe(0.15);
    expect(getScaledDuration(0.1, 'fast')).toBe(0.15);
    expect(getScaledDuration(1, 'fast')).toBe(0.65);
  });

  it('collapses to a single frame in reduced mode', () => {
    expect(getScaledDuration(DEAL_DURATION, 'reduced')).toBe(0.01);
    expect(getScaledDuration(0, 'reduced')).toBe(0.01);
    expect(getScaledDuration(5, 'reduced')).toBe(0.01);
  });

  it('treats non-numeric input as zero', () => {
    expect(getScaledDuration(/** @type {number} */ (undefined), 'normal')).toBe(0);
    expect(getScaledDuration(Number.NaN, 'normal')).toBe(0);
    expect(getScaledDuration(Number.NaN, 'fast')).toBe(0.15);
  });
});
