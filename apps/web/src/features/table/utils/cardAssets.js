/**
 * Public URL for the shared ornate playing card back texture.
 */
export const CARD_BACK_URL = '/cards/back.webp';

/**
 * Resolves the public WebP asset URL for a standard playing card face.
 *
 * @param {{ suit?: string | null, rank?: string | null } | null | undefined} card Card object.
 * @returns {string | null} Relative public URL (e.g. `/cards/spades-ace.webp`), or `null` if invalid.
 */
export function getCardFaceUrl(card) {
  if (!card?.suit || !card?.rank) {
    return null;
  }

  return `/cards/${card.suit.toLowerCase()}-${card.rank.toLowerCase()}.webp`;
}
