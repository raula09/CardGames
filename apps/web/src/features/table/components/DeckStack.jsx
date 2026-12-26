import PlayingCard from '../cards/PlayingCard.jsx';
import { useTableAnchor } from '../geometry/TableGeometry.jsx';

const MAX_VISIBLE_LAYERS = 7;

/**
 * Draw pile with the face-up trump card tucked underneath (traditional Bura/Durak layout)
 * and a remaining-card counter.
 *
 * @param {Object} props
 * @param {number} props.count Cards remaining in the deck (including the visible trump card).
 * @param {{ suit: string, rank: string } | null} [props.trumpCard] Visible bottom trump card.
 * @returns {import('react').JSX.Element}
 */
export default function DeckStack({ count, trumpCard = null }) {
  const anchorRef = useTableAnchor('deck');
  const backCount = Math.max(0, count - (trumpCard ? 1 : 0));
  const layers = Math.min(backCount, MAX_VISIBLE_LAYERS);

  return (
    <div className="deck-stack" aria-label={`Deck, ${count} remaining`}>
      {trumpCard ? (
        <div className="deck-trump">
          <PlayingCard card={trumpCard} trump size="sm" />
        </div>
      ) : null}

      <div ref={anchorRef} className="deck-pile">
        {layers === 0 && !trumpCard ? <div className="deck-empty">Empty</div> : null}
        {Array.from({ length: layers }).map((_, idx) => (
          <div
            key={idx}
            className="deck-layer"
            style={{ transform: `translate(${-idx * 0.6}px, ${-idx * 0.9}px)` }}
          >
            <PlayingCard faceDown decorative size="sm" />
          </div>
        ))}
      </div>

      {count > 0 ? <div className="deck-count">{count}</div> : null}
    </div>
  );
}
