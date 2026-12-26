/**
 * @typedef {Object} BuraCard
 * @property {string} suit Suit name (e.g. "Spades", "Hearts").
 * @property {string} rank Rank name (e.g. "Six", "Ten", "Ace").
 */

/**
 * @typedef {Object} BuraActionDto
 * @property {string} kind Action kind ("PlayCards", "DeclareBura", "DeclareStop", "OfferDouble", "AcceptDouble", "DeclineDouble").
 * @property {BuraCard | null} [card1] First card for PlayCards.
 * @property {BuraCard | null} [card2] Second card for PlayCards.
 * @property {BuraCard | null} [card3] Third card for PlayCards.
 * @property {BuraCard | null} [card4] Fourth card for PlayCards.
 * @property {BuraCard | null} [card5] Fifth card for PlayCards.
 */

/**
 * @typedef {Object} BuraTableOptions
 * @property {'1v1' | '3p' | '2v2'} mode Table mode.
 * @property {'Easy' | 'Medium' | 'Hard'} botDifficulty AI bot difficulty.
 * @property {3 | 5} handSize Cards dealt per hand (3 or 5).
 * @property {number} baseStake Base stake per hand.
 * @property {number} targetMatchScore Target match score (1 for single hand).
 * @property {string} playerName Display name for the human seat.
 */

import { create } from 'zustand';

import {
  getActiveConnection,
  useConnectionStore,
} from './useConnectionStore.js';

const STATE_UPDATED_EVENT = 'BuraStateUpdated';

/** @type {((view: object) => void) | null} */
let activeStateHandler = null;

/**
 * Normalizes a card into a deterministic string key for matching against `legalActions`.
 *
 * @param {BuraCard} card Card object.
 * @returns {string} Canonical card key.
 */
export function getCardKey(card) {
  return `${card.suit}:${card.rank}`;
}

/**
 * Extracts the non-null cards from a server `BuraActionDto`.
 *
 * @param {BuraActionDto} action Server legal action entry.
 * @returns {BuraCard[]} Cards carried by the action.
 */
function getActionCards(action) {
  /** @type {BuraCard[]} */
  const cards = [];

  if (action.card1) {
    cards.push(action.card1);
  }
  if (action.card2) {
    cards.push(action.card2);
  }
  if (action.card3) {
    cards.push(action.card3);
  }
  if (action.card4) {
    cards.push(action.card4);
  }
  if (action.card5) {
    cards.push(action.card5);
  }

  return cards;
}

/**
 * Checks whether the currently selected cards match an entry in `legalActions`.
 * Pure lookup against server-provided legal actions — never validates rules client-side.
 *
 * @param {BuraActionDto[] | undefined} legalActions Legal actions from the server view.
 * @param {BuraCard[]} selectedCards Cards selected by the player.
 * @returns {BuraActionDto | null} The matching server legal action, or null.
 */
export function findMatchingPlayAction(legalActions, selectedCards) {
  if (!legalActions || !selectedCards || selectedCards.length === 0) {
    return null;
  }

  const selectedKey = selectedCards.map(getCardKey).sort().join('|');

  for (const action of legalActions) {
    if (action.kind !== 'PlayCards') {
      continue;
    }

    const actionKey = getActionCards(action).map(getCardKey).sort().join('|');

    if (actionKey === selectedKey) {
      return action;
    }
  }

  return null;
}

/**
 * Checks whether a non-card action kind is currently permitted by the server view.
 *
 * @param {BuraActionDto[] | undefined} legalActions Legal actions from the server view.
 * @param {string} kind Action kind name.
 * @returns {boolean} True when the server includes that action.
 */
export function hasLegalAction(legalActions, kind) {
  return Boolean(legalActions?.some((action) => action.kind === kind));
}

/**
 * Generates an idempotency key for hub action invocations.
 *
 * @returns {string} Unique request key.
 */
function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Detaches the previously registered `BuraStateUpdated` listener, if any.
 *
 * @param {import('@microsoft/signalr').HubConnection | null} connection Active connection.
 */
function detachListener(connection) {
  if (connection && activeStateHandler) {
    connection.off(STATE_UPDATED_EVENT, activeStateHandler);
  }

  activeStateHandler = null;
}

/**
 * Keeps the newer projected view by monotonic version so a late response cannot overwrite a
 * newer SignalR broadcast.
 *
 * @param {object | null} currentView Currently stored view.
 * @param {object | null | undefined} incomingView Newly received view.
 * @returns {object | null} The view to retain.
 */
function applyIfNewerView(currentView, incomingView) {
  if (!incomingView) {
    return currentView;
  }

  if (
    !currentView ||
    incomingView.tableId !== currentView.tableId ||
    incomingView.version >= currentView.version
  ) {
    return incomingView;
  }

  return currentView;
}

const DEFAULT_OPTIONS = /** @type {BuraTableOptions} */ ({
  mode: '1v1',
  botDifficulty: 'Medium',
  handSize: 3,
  baseStake: 10,
  targetMatchScore: 11,
  playerName: 'You',
});

/**
 * Zustand store managing the active Bura table's real-time view and user intents.
 */
export const useBuraTableStore = create((set, get) => ({
  /** @type {string | null} */
  tableId: null,
  /** @type {number | null} */
  seatIndex: null,
  /** @type {object | null} */
  view: null,
  /** @type {BuraCard[]} */
  selectedCards: [],
  isCreating: false,
  isSubmitting: false,
  /** @type {string | null} */
  error: null,
  /** @type {BuraTableOptions} */
  lastOptions: DEFAULT_OPTIONS,

  /**
   * Connects to SignalR if needed, creates a new Bura table, and subscribes to state updates.
   *
   * @param {Partial<BuraTableOptions>} [overrides] Table configuration overrides.
   * @returns {Promise<void>}
   */
  createTable: async (overrides = {}) => {
    const options = { ...DEFAULT_OPTIONS, ...get().lastOptions, ...overrides };
    set({ isCreating: true, error: null, lastOptions: options });

    try {
      const connectionState = useConnectionStore.getState();

      if (connectionState.status !== 'connected') {
        await connectionState.connect();
      }

      const connection = getActiveConnection();

      if (!connection) {
        const connError = useConnectionStore.getState().error;
        throw new Error(connError || 'Unable to connect to game hub.');
      }

      detachListener(connection);

      /** @param {object} updatedView */
      const handler = (updatedView) => {
        set((state) => {
          if (state.tableId && updatedView?.tableId !== state.tableId) {
            return state;
          }

          const nextView = applyIfNewerView(state.view, updatedView);
          if (nextView === state.view) {
            return state;
          }

          return {
            view: nextView,
            selectedCards: [],
            error: null,
          };
        });
      };

      activeStateHandler = handler;
      connection.on(STATE_UPDATED_EVENT, handler);

      const response = await connection.invoke('CreateBuraTable', options);

      set({
        tableId: response.tableId,
        seatIndex: response.seatIndex,
        view: response.view,
        selectedCards: [],
        isCreating: false,
        error: null,
      });
    } catch (error) {
      set({
        isCreating: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },

  /**
   * Toggles a card in the player's current selection (up to the table's hand size).
   *
   * @param {BuraCard} card Card clicked by the player.
   */
  toggleCard: (card) => {
    set((state) => {
      const key = getCardKey(card);
      const exists = state.selectedCards.some((c) => getCardKey(c) === key);

      if (exists) {
        return {
          selectedCards: state.selectedCards.filter((c) => getCardKey(c) !== key),
          error: null,
        };
      }

      const maxSelection = state.view?.publicView?.handSize ?? 3;

      if (state.selectedCards.length >= maxSelection) {
        return state;
      }

      return {
        selectedCards: [...state.selectedCards, card],
        error: null,
      };
    });
  },

  clearSelection: () => set({ selectedCards: [] }),

  /**
   * Submits the selected cards (or an explicit card list, e.g. from a double-click quick play)
   * as a `PlayCards` action if allowed by `view.legalActions`.
   *
   * @param {BuraCard[]} [cardsOverride] Cards to play instead of the current selection.
   * @returns {Promise<void>}
   */
  submitPlaySelected: async (cardsOverride) => {
    const { tableId, view, isSubmitting } = get();
    const selectedCards = Array.isArray(cardsOverride) ? cardsOverride : get().selectedCards;

    if (!tableId || !view || isSubmitting) {
      return;
    }

    const match = findMatchingPlayAction(view.legalActions, selectedCards);

    if (!match) {
      return;
    }

    const connection = getActiveConnection();

    if (!connection) {
      set({ error: 'Not connected to game hub.' });
      return;
    }

    set({ isSubmitting: true, error: null });

    try {
      const response = await connection.invoke('SubmitBuraAction', tableId, {
        kind: 'PlayCards',
        cards: selectedCards.map((c) => ({ suit: c.suit, rank: c.rank })),
        expectedVersion: view.version,
        idempotencyKey: createIdempotencyKey(),
      });

      if (!response.isValid) {
        set((state) => ({
          isSubmitting: false,
          error: response.errorMessage || 'Action was rejected by the server.',
          view: applyIfNewerView(state.view, response.view),
        }));
        return;
      }

      set((state) => ({
        isSubmitting: false,
        view: applyIfNewerView(state.view, response.view),
        selectedCards: [],
        error: null,
      }));
    } catch (error) {
      set({
        isSubmitting: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },

  /**
   * Submits a non-card action (`DeclareBura`, `DeclareStop`, `OfferDouble`, `AcceptDouble`, `DeclineDouble`).
   *
   * @param {string} kind Action kind name.
   * @returns {Promise<void>}
   */
  submitSpecialAction: async (kind) => {
    const { tableId, view, isSubmitting } = get();

    if (!tableId || !view || isSubmitting) {
      return;
    }

    if (!hasLegalAction(view.legalActions, kind)) {
      return;
    }

    const connection = getActiveConnection();

    if (!connection) {
      set({ error: 'Not connected to game hub.' });
      return;
    }

    set({ isSubmitting: true, error: null });

    try {
      const response = await connection.invoke('SubmitBuraAction', tableId, {
        kind,
        expectedVersion: view.version,
        idempotencyKey: createIdempotencyKey(),
      });

      if (!response.isValid) {
        set((state) => ({
          isSubmitting: false,
          error: response.errorMessage || 'Action was rejected by the server.',
          view: applyIfNewerView(state.view, response.view),
        }));
        return;
      }

      set((state) => ({
        isSubmitting: false,
        view: applyIfNewerView(state.view, response.view),
        selectedCards: [],
        error: null,
      }));
    } catch (error) {
      set({
        isSubmitting: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },

  /** Starts a fresh table using the previous game settings. */
  playAgain: async () => {
    await get().createTable(get().lastOptions);
  },

  /** Leaves the active table, cleans up the listener, and returns to the lobby. */
  leaveTable: async () => {
    const { tableId } = get();
    const connection = getActiveConnection();

    detachListener(connection);

    set({
      tableId: null,
      seatIndex: null,
      view: null,
      selectedCards: [],
      isCreating: false,
      isSubmitting: false,
      error: null,
    });

    if (connection && tableId) {
      try {
        await connection.invoke('LeaveBuraTable', tableId);
      } catch {
        // Connection may already be closed; local state is already cleared.
      }
    }
  },
}));
