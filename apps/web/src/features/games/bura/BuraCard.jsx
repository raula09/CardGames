import PlayingCard from '../../table/cards/PlayingCard.jsx';
import { getSuitSymbol } from '../../table/cards/cardModel.js';

export { getSuitSymbol };

/**
 * Bura-flavored wrapper around the shared {@link PlayingCard} component.
 * Resolves `trumpSuit` into the card's `trump` flag; no game rules live here.
 *
 * @param {Object} props Component props.
 * @param {{ suit: string, rank: string }} [props.card] Card to display when face-up.
 * @param {string | null} [props.trumpSuit] Active trump suit for highlighting.
 * @param {boolean} [props.faceDown=false] Renders a card back when true.
 * @param {boolean} [props.selected=false] Elevates card when selected.
 * @param {'xs' | 'sm' | 'md'} [props.size='md'] Card size preset.
 * @param {boolean} [props.compact=false] Legacy alias for `size="sm"`.
 * @param {boolean} [props.dimmed=false] De-emphasizes cards not in any legal play.
 * @param {boolean} [props.winning=false] Highlights currently winning cards.
 * @param {boolean} [props.disabled=false] Disables interaction.
 * @param {number | null} [props.revealDelay=null] Optional flip-reveal delay in seconds.
 * @param {() => void} [props.onClick] Optional click handler.
 * @param {() => void} [props.onDoubleClick] Optional double-click handler.
 * @returns {import('react').JSX.Element} Playing card element.
 */
export default function BuraCard({
  card,
  trumpSuit = null,
  faceDown = false,
  selected = false,
  size = 'md',
  compact = false,
  dimmed = false,
  winning = false,
  disabled = false,
  revealDelay = null,
  onClick,
  onDoubleClick,
}) {
  const isTrump = Boolean(card && trumpSuit && card.suit === trumpSuit);

  return (
    <PlayingCard
      card={card}
      faceDown={faceDown}
      size={compact ? 'sm' : size}
      trump={isTrump}
      selected={selected}
      dimmed={dimmed}
      winning={winning}
      disabled={disabled}
      revealDelay={revealDelay}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
    />
  );
}
