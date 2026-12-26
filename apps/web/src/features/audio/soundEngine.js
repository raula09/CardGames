/**
 * @file Zero-dependency Web Audio sound engine for short, warm lounge cues.
 *
 * The engine stays deliberately small and defensive:
 * - it never creates an `AudioContext` until a sound is actually requested with sound enabled,
 * - a suspended context is resumed on demand (autoplay policies),
 * - every Web Audio call is guarded so restricted browsers and JSDOM simply stay silent.
 *
 * All sounds are synthesized on the fly (no asset downloads, no network, no bundle weight).
 */

import { usePreferencesStore } from '../preferences/usePreferencesStore.js';

/** @typedef {'deal' | 'play' | 'flip' | 'trick' | 'chips' | 'win' | 'select'} SoundKind */

/**
 * @typedef {Object} ToneSpec
 * @property {OscillatorType} type Oscillator waveform.
 * @property {number} from Starting frequency in Hz.
 * @property {number} to Ending frequency in Hz (equal to `from` for a flat note).
 * @property {number} duration Note length in seconds.
 * @property {number} peak Peak gain (kept very low: these are background cues).
 * @property {number} [delay=0] Offset from `AudioContext.currentTime`, in seconds.
 */

/** Every sound the engine can synthesize. @type {ReadonlyArray<SoundKind>} */
export const SOUND_KINDS = Object.freeze(['deal', 'play', 'flip', 'trick', 'chips', 'win', 'select']);

/** Gain floor used instead of 0 so exponential ramps stay legal. */
const SILENCE = 0.0001;

/**
 * Per-sound tone recipes. Each entry is a short, quiet, warm note (or a tiny cluster) tuned so
 * the whole table feels like a lounge rather than a slot machine.
 *
 * @type {Record<SoundKind, ReadonlyArray<ToneSpec>>}
 */
const SOUND_RECIPES = {
  // Ultra-soft tick for selection.
  select: [{ type: 'sine', from: 520, to: 640, duration: 0.025, peak: 0.035 }],
  // Crisp card snap: short triangle with a damped drop.
  play: [{ type: 'triangle', from: 320, to: 110, duration: 0.055, peak: 0.055 }],
  // Paper slide of a card leaving the deck.
  deal: [{ type: 'triangle', from: 260, to: 180, duration: 0.07, peak: 0.04 }],
  // Light flick when a card turns face up.
  flip: [{ type: 'triangle', from: 340, to: 480, duration: 0.065, peak: 0.04 }],
  // Warm two-note muted chime for a taken trick.
  trick: [
    { type: 'sine', from: 440, to: 440, duration: 0.075, peak: 0.045 },
    { type: 'sine', from: 554, to: 554, duration: 0.075, peak: 0.045, delay: 0.07 },
  ],
  // Ceramic double-clink of chips pushed into the pot.
  chips: [
    { type: 'triangle', from: 1480, to: 1480, duration: 0.05, peak: 0.035 },
    { type: 'triangle', from: 1860, to: 1860, duration: 0.055, peak: 0.035, delay: 0.035 },
  ],
  // Gentle lounge triad for a win.
  win: [
    { type: 'sine', from: 392, to: 392, duration: 0.16, peak: 0.05 },
    { type: 'sine', from: 494, to: 494, duration: 0.16, peak: 0.05, delay: 0.065 },
    { type: 'sine', from: 587, to: 587, duration: 0.16, peak: 0.05, delay: 0.13 },
  ],
};

/** @type {AudioContext | null} */
let audioContext = null;

/**
 * Lazily resolves the shared `AudioContext`, tolerating browsers without Web Audio.
 *
 * @returns {AudioContext | null} The cached context, or `null` when unavailable.
 */
function getAudioContext() {
  if (audioContext) {
    return audioContext;
  }

  if (typeof window === 'undefined') {
    return null;
  }

  const AudioContextCtor = window.AudioContext ?? window.webkitAudioContext;

  if (typeof AudioContextCtor !== 'function') {
    return null;
  }

  try {
    audioContext = new AudioContextCtor();
  } catch {
    // Restricted browser (or a jsdom stub that refuses to construct): stay silent.
    audioContext = null;
  }

  return audioContext;
}

/**
 * Schedules one short, enveloped note on the shared context.
 *
 * @param {AudioContext} ctx Destination context.
 * @param {ToneSpec} spec Note description.
 * @returns {void}
 */
function scheduleTone(ctx, spec) {
  const { type, from, to, duration, peak, delay = 0 } = spec;
  const start = ctx.currentTime + delay;
  const attack = Math.min(0.008, duration / 3);
  const end = start + duration;

  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(from, start);

  if (to !== from) {
    // Exponential sweeps are smoother to the ear; never ramp to zero (illegal for exp ramps).
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(to, 1), end);
  }

  gain.gain.setValueAtTime(SILENCE, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(peak, SILENCE), start + attack);
  gain.gain.exponentialRampToValueAtTime(SILENCE, end);

  oscillator.connect(gain);
  gain.connect(ctx.destination);

  oscillator.start(start);
  oscillator.stop(end + 0.02);
}

/**
 * Plays one of the built-in lounge cues.
 *
 * No-ops when sound is muted, when `window`/`AudioContext` is unavailable, or when the browser
 * throws while scheduling — a missing sound must never break gameplay.
 *
 * @param {SoundKind} kind Which cue to play.
 * @returns {void}
 */
export function playSound(kind) {
  if (!SOUND_KINDS.includes(kind)) {
    return;
  }

  let soundEnabled = false;

  try {
    soundEnabled = Boolean(usePreferencesStore.getState().soundEnabled);
  } catch {
    soundEnabled = false;
  }

  if (!soundEnabled) {
    return;
  }

  const ctx = getAudioContext();

  if (!ctx) {
    return;
  }

  try {
    if (ctx.state === 'suspended') {
      const resumed = ctx.resume?.();

      if (resumed && typeof resumed.catch === 'function') {
        resumed.catch(() => {});
      }
    }

    for (const spec of SOUND_RECIPES[kind]) {
      scheduleTone(ctx, spec);
    }
  } catch {
    // Ignore: audio is decoration, never a requirement.
  }
}

/**
 * Drops the cached context so the next `playSound` builds a fresh one. Intended for tests and
 * for hot-reload teardown.
 *
 * @returns {void}
 */
export function resetSoundEngine() {
  const ctx = audioContext;
  audioContext = null;

  if (!ctx) {
    return;
  }

  try {
    const closed = ctx.close?.();

    if (closed && typeof closed.catch === 'function') {
      closed.catch(() => {});
    }
  } catch {
    // A context that refuses to close is harmless: it is already unreachable.
  }
}
