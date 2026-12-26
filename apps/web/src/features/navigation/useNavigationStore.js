import { create } from 'zustand';

/**
 * @typedef {'joker' | 'poker'} PreviewGame
 * @typedef {'home' | 'lobby' | 'profile'} Screen
 */

/** Every screen the lounge shell can render. */
export const SCREENS = /** @type {ReadonlyArray<Screen>} */ (['home', 'lobby', 'profile']);

/**
 * Normalizes a room code to the canonical upper-case shape (trimmed), or `null` when
 * nothing usable was supplied.
 *
 * @param {unknown} code Raw room code.
 * @returns {string | null} Normalized code, or `null`.
 */
export function normalizeRoomCode(code) {
  if (typeof code !== 'string') {
    return null;
  }

  const trimmed = code.trim().toUpperCase();

  return trimmed.length > 0 ? trimmed : null;
}

/**
 * @typedef {Object} NavigationState
 * @property {PreviewGame | null} activePreviewGame Open preview table, if any.
 * @property {Screen} activeScreen Active lounge screen.
 * @property {string | null} joinedRoomCode Room the viewer asked to join from Home.
 * @property {boolean} shouldFocusCreateRoom Set when Home asks the lobby to create a room.
 * @property {(game: PreviewGame) => void} openPreviewGame Opens a preview table.
 * @property {() => void} closePreviewGame Closes the preview table.
 * @property {(screen: Screen) => void} setActiveScreen Switches the lounge screen.
 * @property {(code: string | null) => void} setJoinedRoomCode Remembers a room to join.
 * @property {(flag: boolean) => void} setShouldFocusCreateRoom Requests room creation.
 */

/**
 * Client-only navigation state for the lounge shell and the preview tables. Live,
 * server-authoritative play still lives in the table stores; this only decides which
 * screen `App` renders.
 *
 * @type {import('zustand').UseBoundStore<import('zustand').StoreApi<NavigationState>>}
 */
export const useNavigationStore = create((set) => ({
  activePreviewGame: null,
  activeScreen: /** @type {Screen} */ ('home'),
  joinedRoomCode: /** @type {string | null} */ (null),
  shouldFocusCreateRoom: false,

  /** @param {PreviewGame} game Game to preview. */
  openPreviewGame: (game) => set({ activePreviewGame: game }),

  closePreviewGame: () => set({ activePreviewGame: null }),

  /** @param {Screen} screen Screen to show. Unknown values fall back to Home. */
  setActiveScreen: (screen) => set({ activeScreen: SCREENS.includes(screen) ? screen : 'home' }),

  /** @param {string | null} code Room code to join on the lobby. */
  setJoinedRoomCode: (code) => set({ joinedRoomCode: normalizeRoomCode(code) }),

  /** @param {boolean} flag Whether the lobby should immediately create a room. */
  setShouldFocusCreateRoom: (flag) => set({ shouldFocusCreateRoom: Boolean(flag) }),
}));
