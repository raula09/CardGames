import TurnTimerRing from '../../shared/components/TurnTimerRing.jsx';
import PlayingCard from '../cards/PlayingCard.jsx';

/**
 * Derives a single-letter monogram from a display name, tolerating emoji, Georgian
 * script and empty names.
 *
 * @param {string | null | undefined} name Display name.
 * @returns {string} One-character monogram, or `?` when the name is unusable.
 */
export function getMonogram(name) {
  const trimmed = (name ?? '').trim();

  if (!trimmed) {
    return '?';
  }

  return Array.from(trimmed)[0].toUpperCase();
}

/**
 * A single seat around the felt for the shared, game-agnostic table shell: a turn-timer
 * ring around a lounge monogram avatar, the player's name (with an optional `BOT` tag),
 * their score, an optional status badge/meta line, and a compact face-down card fan for
 * opponents.
 *
 * Pure presentation — it never decides whose turn it is or what a score means.
 *
 * @param {Object} props
 * @param {string} props.name Player display name.
 * @param {boolean} [props.isBot=false] Render the subtle `BOT` tag.
 * @param {number | string | null} [props.score] Score value shown next to `scoreLabel`.
 * @param {string} [props.scoreLabel='pts'] Suffix for the score.
 * @param {boolean} [props.isActive=false] Seat is currently acting (brass ring + timer).
 * @param {number} [props.timerProgress=1] Remaining turn time in `[0, 1]`.
 * @param {import('react').ReactNode} [props.badge=null] Optional pill, e.g. `Bid 1 · Taken 0`.
 * @param {import('react').ReactNode} [props.meta=null] Optional secondary line.
 * @param {number} [props.cardCount=0] Face-down cards to fan out for opponent seats.
 * @param {'top' | 'left' | 'right' | 'bottom'} [props.position='top'] Felt position.
 * @param {boolean} [props.compact=false] Tighter variant for small viewports.
 * @param {string} [props.className=''] Extra classes.
 * @returns {import('react').JSX.Element} Seat element.
 */
export default function TableSeat({
  name,
  isBot = false,
  score,
  scoreLabel = 'pts',
  isActive = false,
  timerProgress = 1,
  badge = null,
  meta = null,
  cardCount = 0,
  position = 'top',
  compact = false,
  className = '',
}) {
  const monogram = getMonogram(name);
  const ringSize = compact ? 38 : 44;
  const showCards = position !== 'bottom' && cardCount > 0;

  return (
    <div
      className={`table-seat-shell ${compact ? 'is-compact' : ''} ${className}`}
      data-testid={`table-seat-${position}`}
      data-active={isActive ? 'true' : 'false'}
    >
      <TurnTimerRing
        progress={timerProgress}
        size={ringSize}
        active={isActive}
        className="table-seat-ring"
      >
        <span
          className="table-seat-avatar bg-[var(--bg-panel-elevated)] border border-[var(--border-strong)] text-[var(--accent-brass)] font-serif-georgian"
          style={{ width: ringSize - 9, height: ringSize - 9 }}
          aria-hidden="true"
        >
          {monogram}
        </span>
      </TurnTimerRing>

      <div className={`table-seat-plate ${isActive ? 'is-active' : ''}`}>
        <div className="table-seat-name">
          <span className="table-seat-name-text" title={name}>
            {name}
          </span>
          {isBot ? <span className="table-seat-bot-tag">BOT</span> : null}
        </div>

        <div className="table-seat-meta">
          {score != null ? (
            <span>
              <span className="table-seat-score">{score}</span> {scoreLabel}
            </span>
          ) : null}
          {meta ? <span>{meta}</span> : null}
        </div>

        {badge ? <div data-testid={`table-seat-badge-${position}`}>{badge}</div> : null}
      </div>

      {showCards ? (
        <div className="table-seat-cards" aria-hidden="true">
          {Array.from({ length: cardCount }).map((_, index) => {
            const center = index - (cardCount - 1) / 2;

            return (
              <div
                key={index}
                className="table-seat-card"
                style={{
                  rotate: `${center * 6}deg`,
                  translate: `0 ${Math.abs(center) * 1.5}px`,
                }}
              >
                <PlayingCard faceDown size="xs" decorative />
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
