/**
 * Shared, game-agnostic presentation model for standard playing cards.
 * Contains no game rules — only how a card looks.
 */

/** @type {Record<string, string>} */
export const SUIT_SYMBOLS = {
  Spades: '♠',
  Hearts: '♥',
  Diamonds: '♦',
  Clubs: '♣',
};

/** @type {Record<string, string>} */
export const RANK_LABELS = {
  Two: '2',
  Three: '3',
  Four: '4',
  Five: '5',
  Six: '6',
  Seven: '7',
  Eight: '8',
  Nine: '9',
  Ten: '10',
  Jack: 'J',
  Queen: 'Q',
  King: 'K',
  Ace: 'A',
};

const L = 0;
const C = 50;
const R = 100;

/**
 * Classic pip layouts as `[x%, y%]` positions inside the pip box.
 * Pips in the lower half are rendered upside-down like a real deck.
 *
 * @type {Record<string, Array<[number, number]>>}
 */
export const PIP_LAYOUTS = {
  Two: [[C, 0], [C, 100]],
  Three: [[C, 0], [C, 50], [C, 100]],
  Four: [[L, 0], [R, 0], [L, 100], [R, 100]],
  Five: [[L, 0], [R, 0], [C, 50], [L, 100], [R, 100]],
  Six: [[L, 0], [L, 50], [L, 100], [R, 0], [R, 50], [R, 100]],
  Seven: [[L, 0], [L, 50], [L, 100], [R, 0], [R, 50], [R, 100], [C, 25]],
  Eight: [[L, 0], [L, 50], [L, 100], [R, 0], [R, 50], [R, 100], [C, 25], [C, 75]],
  Nine: [
    [L, 0], [L, 33.3], [L, 66.6], [L, 100],
    [R, 0], [R, 33.3], [R, 66.6], [R, 100],
    [C, 50],
  ],
  Ten: [
    [L, 0], [L, 33.3], [L, 66.6], [L, 100],
    [R, 0], [R, 33.3], [R, 66.6], [R, 100],
    [C, 16.6], [C, 83.3],
  ],
};

/** Court ranks rendered with a framed portrait panel. */
export const COURT_RANKS = new Set(['Jack', 'Queen', 'King']);

/**
 * Formats a suit name into its symbol.
 *
 * @param {string | null | undefined} suit Suit enum string.
 * @returns {string} Unicode suit symbol, or `?` when unknown.
 */
export function getSuitSymbol(suit) {
  return (suit && SUIT_SYMBOLS[suit]) || '?';
}

/**
 * @param {string | null | undefined} suit Suit enum string.
 * @returns {boolean} True for Hearts and Diamonds.
 */
export function isRedSuit(suit) {
  return suit === 'Hearts' || suit === 'Diamonds';
}

/**
 * @param {string} rank Rank enum string.
 * @returns {string} Short corner label (e.g. `10`, `K`).
 */
export function getRankLabel(rank) {
  return RANK_LABELS[rank] ?? rank;
}

/**
 * Builds the accessible label for a face-up card.
 *
 * @param {{ suit: string, rank: string }} card Card.
 * @param {boolean} [isTrump=false] Whether the card belongs to the trump suit.
 * @returns {string} e.g. `Ace of Spades (trump)`.
 */
export function getCardLabel(card, isTrump = false) {
  return `${card.rank} of ${card.suit}${isTrump ? ' (trump)' : ''}`;
}

/**
 * Small deterministic hash used for stable "natural" jitter (e.g. trick card tilt),
 * so cards don't jump around between renders.
 *
 * @param {string} value Input string.
 * @returns {number} Value in [-1, 1].
 */
export function stableJitter(value) {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }

  return ((Math.abs(hash) % 2001) - 1000) / 1000;
}
