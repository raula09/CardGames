import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SOUND_KINDS, playSound, resetSoundEngine } from './soundEngine.js';
import { usePreferencesStore } from '../preferences/usePreferencesStore.js';

/**
 * Minimal `AudioContext` stand-in that records every scheduling call the engine makes.
 *
 * @param {{ state?: string }} [options] Initial context state.
 * @returns {{ context: object, calls: { oscillators: number, gains: number, resumed: number, closed: number, starts: number, stops: number, ramps: number, connects: number } }} Mock context and its counters.
 */
function createMockAudioContext({ state = 'running' } = {}) {
  const calls = {
    oscillators: 0,
    gains: 0,
    resumed: 0,
    closed: 0,
    starts: 0,
    stops: 0,
    ramps: 0,
    connects: 0,
  };

  const context = {
    currentTime: 1,
    state,
    destination: { name: 'destination' },
    createOscillator() {
      calls.oscillators += 1;

      return {
        type: 'sine',
        frequency: {
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {
            calls.ramps += 1;
          },
        },
        connect: () => {
          calls.connects += 1;
        },
        start: () => {
          calls.starts += 1;
        },
        stop: () => {
          calls.stops += 1;
        },
      };
    },
    createGain() {
      calls.gains += 1;

      return {
        gain: {
          setValueAtTime: () => {},
          exponentialRampToValueAtTime: () => {
            calls.ramps += 1;
          },
        },
        connect: () => {
          calls.connects += 1;
        },
      };
    },
    resume() {
      calls.resumed += 1;
      return Promise.resolve();
    },
    close() {
      calls.closed += 1;
      return Promise.resolve();
    },
  };

  return { context, calls };
}

/**
 * Installs a fake `AudioContext` constructor on `window`.
 *
 * @param {object} context Mock context instance handed to the constructor.
 * @returns {import('vitest').Mock} The constructor spy.
 */
function installAudioContext(context) {
  const ctor = vi.fn(function MockAudioContext() {
    return context;
  });

  Object.defineProperty(window, 'AudioContext', {
    value: ctor,
    configurable: true,
    writable: true,
  });

  return ctor;
}

/**
 * Removes any `AudioContext` so a test can prove the engine degrades gracefully.
 *
 * @returns {void}
 */
function removeAudioContext() {
  Object.defineProperty(window, 'AudioContext', {
    value: undefined,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(window, 'webkitAudioContext', {
    value: undefined,
    configurable: true,
    writable: true,
  });
}

describe('soundEngine', () => {
  beforeEach(() => {
    resetSoundEngine();
    usePreferencesStore.setState({ soundEnabled: true });
  });

  afterEach(() => {
    resetSoundEngine();
    removeAudioContext();
    vi.restoreAllMocks();
    usePreferencesStore.setState({ soundEnabled: true });
  });

  it('exposes the documented sound kinds', () => {
    expect(SOUND_KINDS).toEqual(['deal', 'play', 'flip', 'trick', 'chips', 'win', 'select']);
  });

  it('does not instantiate an AudioContext while sound is muted', () => {
    const { context } = createMockAudioContext();
    const ctor = installAudioContext(context);

    usePreferencesStore.setState({ soundEnabled: false });

    for (const kind of SOUND_KINDS) {
      playSound(kind);
    }

    expect(ctor).not.toHaveBeenCalled();
  });

  it('no-ops gracefully when the browser has no AudioContext', () => {
    removeAudioContext();
    usePreferencesStore.setState({ soundEnabled: true });

    expect(() => {
      for (const kind of SOUND_KINDS) {
        playSound(kind);
      }
    }).not.toThrow();
  });

  it('schedules an oscillator and a gain envelope for every sound kind', () => {
    const { context, calls } = createMockAudioContext();
    installAudioContext(context);

    for (const kind of SOUND_KINDS) {
      const before = { ...calls };
      playSound(kind);

      expect(calls.oscillators).toBeGreaterThan(before.oscillators);
      expect(calls.gains).toBeGreaterThan(before.gains);
      expect(calls.starts).toBeGreaterThan(before.starts);
      expect(calls.stops).toBeGreaterThan(before.stops);
      expect(calls.ramps).toBeGreaterThan(before.ramps);
      expect(calls.connects).toBeGreaterThan(before.connects);
    }
  });

  it('reuses one context across consecutive sounds', () => {
    const { context } = createMockAudioContext();
    const ctor = installAudioContext(context);

    playSound('select');
    playSound('play');

    expect(ctor).toHaveBeenCalledTimes(1);
  });

  it('resumes a suspended context before scheduling', () => {
    const { context, calls } = createMockAudioContext({ state: 'suspended' });
    installAudioContext(context);

    playSound('deal');

    expect(calls.resumed).toBe(1);
    expect(calls.oscillators).toBeGreaterThan(0);
  });

  it('closes the cached context on reset so a fresh one is built next time', () => {
    const first = createMockAudioContext();
    const ctor = installAudioContext(first.context);

    playSound('select');
    resetSoundEngine();

    expect(first.calls.closed).toBe(1);

    playSound('select');

    expect(ctor).toHaveBeenCalledTimes(2);
  });

  it('ignores unknown sound kinds', () => {
    const { context, calls } = createMockAudioContext();
    installAudioContext(context);

    /** @type {(kind: string) => void} */
    const playUnknown = playSound;
    playUnknown('explosion');

    expect(calls.oscillators).toBe(0);
  });
});
