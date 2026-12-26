/**
 * Central animation timing for every card table. Keep these in sync with the server-side
 * bot pacing in `BuraTableService` (trick resolve pause ≈ hold + sweep, deal pause ≈ full deal).
 * All values are in seconds unless the name ends in `_MS`.
 */

/** Smooth "settle" curve used for cards landing. */
export const EASE_OUT = [0.23, 1, 0.32, 1];

/** Gentle in-out curve used for sweeps. */
export const EASE_IN_OUT = [0.77, 0, 0.175, 1];

/** Delay before the first card of a fresh deal leaves the deck. */
export const DEAL_START = 0.12;

/** Gap between consecutive cards in a deal (round-robin around the table). */
export const DEAL_STAGGER = 0.055;

/** Flight time of a single dealt card. */
export const DEAL_DURATION = 0.32;

/** Flight time of a card played from a seat into the trick area. */
export const PLAY_DURATION = 0.26;

/** Duration of the 3D flip when a card is revealed. */
export const CARD_FLIP_DURATION = 0.28;

/** How long a completed trick stays visible (winner highlighted) before being collected. */
export const TRICK_HOLD_MS = 950;

/** Flight time when a completed trick is swept to the winner. */
export const SWEEP_DURATION = 0.32;

/** When freshly drawn cards start flying after a trick completes. */
export const DRAW_AFTER_TRICK = TRICK_HOLD_MS / 1000 + SWEEP_DURATION * 0.65;

/** Gap between seats drawing replacement cards. */
export const DRAW_STAGGER = 0.06;
