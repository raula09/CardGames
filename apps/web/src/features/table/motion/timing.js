/**
 * Central animation timing for every card table. Keep these in sync with the server-side
 * bot pacing in `BuraTableService` (trick resolve pause ≈ hold + sweep, deal pause ≈ full deal).
 * All values are in seconds unless the name ends in `_MS`.
 *
 * Core durations are deliberately clamped to the 0.15–0.40s band: long enough to read as
 * physical, short enough that the table never feels sluggish on a fast click-through.
 */

/** @typedef {'normal' | 'fast' | 'reduced'} AnimationSpeed */

/** Smooth "settle" curve used for cards landing. */
export const EASE_OUT = [0.23, 1, 0.32, 1];

/** Gentle in-out curve used for sweeps. */
export const EASE_IN_OUT = [0.77, 0, 0.175, 1];

/** Delay before the first card of a fresh deal leaves the deck. */
export const DEAL_START = 0.12;

/** Gap between consecutive cards in a deal (round-robin around the table). */
export const DEAL_STAGGER = 0.055;

/** Flight time of a single dealt card. */
export const DEAL_DURATION = 0.3;

/** Flight time of a card played from a seat into the trick area. */
export const PLAY_DURATION = 0.24;

/** Duration of the 3D flip when a card is revealed. */
export const CARD_FLIP_DURATION = 0.26;

/** How long a completed trick stays visible (winner highlighted) before being collected. */
export const TRICK_HOLD_MS = 950;

/** Flight time when a completed trick is swept to the winner. */
export const SWEEP_DURATION = 0.3;

/** When freshly drawn cards start flying after a trick completes. */
export const DRAW_AFTER_TRICK = TRICK_HOLD_MS / 1000 + SWEEP_DURATION * 0.65;

/** Gap between seats drawing replacement cards. */
export const DRAW_STAGGER = 0.06;

/** Duration used when motion is effectively off: a single frame, not a transition. */
const REDUCED_DURATION = 0.01;

/** Fast mode multiplier: quick, but never so quick the flight reads as a teleport. */
const FAST_FACTOR = 0.65;

/** Floor for scaled durations in seconds. */
const FAST_FLOOR = 0.15;

/**
 * Scales a duration by the user's animation-speed preference.
 *
 * `'reduced'` collapses to a single frame so callers can keep one animation code path, and
 * `'fast'` compresses to 65% while never dropping below 0.15s.
 *
 * @param {number} seconds Base duration in seconds.
 * @param {AnimationSpeed | string} [speed='normal'] Preference value.
 * @returns {number} Scaled duration in seconds.
 */
export function getScaledDuration(seconds, speed = 'normal') {
  const base = Number.isFinite(seconds) ? seconds : 0;

  if (speed === 'reduced') {
    return REDUCED_DURATION;
  }

  if (speed === 'fast') {
    return Math.max(FAST_FLOOR, Number((base * FAST_FACTOR).toFixed(3)));
  }

  return base;
}
