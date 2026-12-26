import { useEffect } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * @typedef {'en' | 'ka' | 'ru'} Language
 * @typedef {'tbilisi' | 'batumi' | 'kakheti'} TableSkin
 * @typedef {'classic' | 'brass' | 'wine'} CardBack
 * @typedef {'normal' | 'fast' | 'reduced'} AnimationSpeed
 */

/** LocalStorage key for the persisted preference document. */
export const PREFERENCES_STORAGE_KEY = 'cardarena.preferences.v1';

/** @type {ReadonlyArray<Language>} */
export const LANGUAGES = ['en', 'ka', 'ru'];

/** @type {ReadonlyArray<TableSkin>} */
export const TABLE_SKINS = ['tbilisi', 'batumi', 'kakheti'];

/** @type {ReadonlyArray<CardBack>} */
export const CARD_BACKS = ['classic', 'brass', 'wine'];

/** @type {ReadonlyArray<AnimationSpeed>} */
export const ANIMATION_SPEEDS = ['normal', 'fast', 'reduced'];

/** Maximum length of the player's display name, in characters. */
export const PLAYER_NAME_MAX_LENGTH = 24;

/**
 * Default preference document. Also used by `resetPreferences()` so the reset path can
 * never drift from the initial state.
 *
 * @type {{
 *   language: Language,
 *   tableSkin: TableSkin,
 *   cardBack: CardBack,
 *   soundEnabled: boolean,
 *   animationSpeed: AnimationSpeed,
 *   playerName: string,
 * }}
 */
export const DEFAULT_PREFERENCES = Object.freeze({
  language: 'en',
  tableSkin: 'tbilisi',
  cardBack: 'classic',
  soundEnabled: true,
  animationSpeed: 'normal',
  playerName: 'You',
});

/**
 * Normalizes a display name: trimmed, non-empty, and never longer than
 * `PLAYER_NAME_MAX_LENGTH`. Anything unusable falls back to the default name.
 *
 * @param {unknown} value Candidate display name.
 * @returns {string} A safe, non-empty display name.
 */
export function normalizePlayerName(value) {
  if (typeof value !== 'string') {
    return DEFAULT_PREFERENCES.playerName;
  }

  const trimmed = value.trim().slice(0, PLAYER_NAME_MAX_LENGTH);

  return trimmed.length > 0 ? trimmed : DEFAULT_PREFERENCES.playerName;
}

/**
 * In-memory fallback used when `localStorage` is unavailable or throws
 * (SSR, Safari private mode, locked-down JSDOM, quota errors).
 *
 * @type {Map<string, string>}
 */
const memoryFallback = new Map();

/** @type {{ getItem: (name: string) => string | null, setItem: (name: string, value: string) => void, removeItem: (name: string) => void }} */
const memoryStorage = {
  getItem: (name) => (memoryFallback.has(name) ? memoryFallback.get(name) : null),
  setItem: (name, value) => {
    memoryFallback.set(name, String(value));
  },
  removeItem: (name) => {
    memoryFallback.delete(name);
  },
};

/**
 * Resolves a writable `localStorage`, probing it first so a throwing implementation
 * (private mode / disabled storage) degrades to the in-memory fallback instead of crashing.
 *
 * @returns {{ getItem: (name: string) => string | null, setItem: (name: string, value: string) => void, removeItem: (name: string) => void }} Storage adapter.
 */
function resolveStorage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return memoryStorage;
    }

    const probeKey = '__cardarena_storage_probe__';
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);

    return window.localStorage;
  } catch {
    return memoryStorage;
  }
}

/**
 * Storage adapter that never throws, so a single failed write cannot break the UI.
 * `createJSONStorage` calls these methods directly.
 */
const safeStorage = {
  /** @param {string} name Storage key. @returns {string | null} Raw JSON or `null`. */
  getItem: (name) => {
    try {
      return resolveStorage().getItem(name);
    } catch {
      return memoryStorage.getItem(name);
    }
  },
  /** @param {string} name Storage key. @param {string} value Raw JSON. */
  setItem: (name, value) => {
    try {
      resolveStorage().setItem(name, value);
    } catch {
      memoryStorage.setItem(name, value);
    }
  },
  /** @param {string} name Storage key. */
  removeItem: (name) => {
    try {
      resolveStorage().removeItem(name);
    } catch {
      memoryStorage.removeItem(name);
    }
  },
};

/**
 * Keeps a persisted value only when it is one of the allowed options.
 *
 * @template {string} T
 * @param {unknown} value Candidate value from storage.
 * @param {ReadonlyArray<T>} allowed Allowed values.
 * @param {T} fallback Value to use when the candidate is invalid.
 * @returns {T} A valid value.
 */
function pickOption(value, allowed, fallback) {
  return typeof value === 'string' && allowed.includes(/** @type {T} */ (value))
    ? /** @type {T} */ (value)
    : fallback;
}

/**
 * Normalizes any (possibly stale or hand-edited) persisted document into a valid one.
 *
 * @param {unknown} candidate Persisted or partial state.
 * @returns {typeof DEFAULT_PREFERENCES} A valid preference document.
 */
export function normalizePreferences(candidate) {
  const source = candidate && typeof candidate === 'object' ? candidate : {};

  return {
    language: pickOption(source.language, LANGUAGES, DEFAULT_PREFERENCES.language),
    tableSkin: pickOption(source.tableSkin, TABLE_SKINS, DEFAULT_PREFERENCES.tableSkin),
    cardBack: pickOption(source.cardBack, CARD_BACKS, DEFAULT_PREFERENCES.cardBack),
    soundEnabled:
      typeof source.soundEnabled === 'boolean'
        ? source.soundEnabled
        : DEFAULT_PREFERENCES.soundEnabled,
    animationSpeed: pickOption(
      source.animationSpeed,
      ANIMATION_SPEEDS,
      DEFAULT_PREFERENCES.animationSpeed,
    ),
    playerName: normalizePlayerName(source.playerName),
  };
}

/**
 * @typedef {typeof DEFAULT_PREFERENCES & {
 *   setLanguage: (language: Language) => void,
 *   setTableSkin: (tableSkin: TableSkin) => void,
 *   setCardBack: (cardBack: CardBack) => void,
 *   setSoundEnabled: (soundEnabled: boolean) => void,
 *   toggleSound: () => void,
 *   setAnimationSpeed: (animationSpeed: AnimationSpeed) => void,
 *   setPlayerName: (playerName: string) => void,
 *   resetPreferences: () => void,
 * }} PreferencesState
 */

/**
 * User preferences (language, table skin, card back, sound, animation speed).
 * Persisted to `localStorage` under `cardarena.preferences.v1`; every write is guarded so
 * SSR, private mode and JSDOM without storage keep working in memory only.
 *
 * @type {import('zustand').UseBoundStore<import('zustand').StoreApi<PreferencesState>>}
 */
export const usePreferencesStore = create(
  persist(
    (set, get) => ({
      ...DEFAULT_PREFERENCES,

      /** @param {Language} language */
      setLanguage: (language) => set({ language: pickOption(language, LANGUAGES, get().language) }),

      /** @param {TableSkin} tableSkin */
      setTableSkin: (tableSkin) =>
        set({ tableSkin: pickOption(tableSkin, TABLE_SKINS, get().tableSkin) }),

      /** @param {CardBack} cardBack */
      setCardBack: (cardBack) => set({ cardBack: pickOption(cardBack, CARD_BACKS, get().cardBack) }),

      /** @param {boolean} soundEnabled */
      setSoundEnabled: (soundEnabled) => set({ soundEnabled: Boolean(soundEnabled) }),

      toggleSound: () => set({ soundEnabled: !get().soundEnabled }),

      /** @param {AnimationSpeed} animationSpeed */
      setAnimationSpeed: (animationSpeed) =>
        set({
          animationSpeed: pickOption(
            animationSpeed,
            ANIMATION_SPEEDS,
            get().animationSpeed,
          ),
        }),

      /** @param {string} playerName */
      setPlayerName: (playerName) => set({ playerName: normalizePlayerName(playerName) }),

      resetPreferences: () => set({ ...DEFAULT_PREFERENCES }),
    }),
    {
      name: PREFERENCES_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({
        language: state.language,
        tableSkin: state.tableSkin,
        cardBack: state.cardBack,
        soundEnabled: state.soundEnabled,
        animationSpeed: state.animationSpeed,
        playerName: state.playerName,
      }),
      merge: (persistedState, currentState) => ({
        ...currentState,
        ...normalizePreferences(persistedState),
      }),
    },
  ),
);

/**
 * Applies the current preferences to the document root as `data-*` hooks the stylesheet reads:
 * `data-table-skin`, `data-card-back`, `data-anim-speed` and `<html lang>`.
 * Mount once (in `App`) — it is a pure side effect on `documentElement`.
 *
 * @returns {void}
 */
export function useApplyThemePreferences() {
  const language = usePreferencesStore((state) => state.language);
  const tableSkin = usePreferencesStore((state) => state.tableSkin);
  const cardBack = usePreferencesStore((state) => state.cardBack);
  const animationSpeed = usePreferencesStore((state) => state.animationSpeed);

  useEffect(() => {
    if (typeof document === 'undefined') {
      return;
    }

    const root = document.documentElement;
    root.dataset.tableSkin = tableSkin;
    root.dataset.cardBack = cardBack;
    root.dataset.animSpeed = animationSpeed;
    root.lang = language;
  }, [tableSkin, cardBack, animationSpeed, language]);
}
