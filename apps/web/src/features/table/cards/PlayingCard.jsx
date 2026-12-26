import { motion } from 'motion/react';

import { getCardLabel } from './cardModel.js';
import { CARD_BACK_URL, getCardFaceUrl } from '../utils/cardAssets.js';
import { CARD_FLIP_DURATION, EASE_OUT } from '../motion/timing.js';

/**
 * Ornate card back rendered from the playing-card model texture. Purely decorative.
 *
 * @returns {import('react').JSX.Element}
 */
export function CardBackFace() {
  return (
    <div className="pc-face pc-back" aria-hidden="true">
      <img src={CARD_BACK_URL} alt="" draggable={false} className="pc-art" />
    </div>
  );
}

/**
 * Premium, game-agnostic playing card backed by the sliced playing-card model textures,
 * with a 3D flip reveal and decorative back. Interaction affordances (selection, playable
 * hints) are driven entirely by props — no rules live here.
 *
 * @param {Object} props Component props.
 * @param {{ suit: string, rank: string }} [props.card] Card to display face-up.
 * @param {boolean} [props.faceDown=false] Render a card back only.
 * @param {'xs' | 'sm' | 'md'} [props.size='md'] Visual size.
 * @param {boolean} [props.trump=false] Card is of the trump suit (gold edge + star).
 * @param {boolean} [props.selected=false] Lifted, glowing selection state.
 * @param {boolean} [props.dimmed=false] De-emphasised (e.g. not part of any legal play).
 * @param {boolean} [props.winning=false] Highlights the currently winning card(s).
 * @param {boolean} [props.disabled=false] Disables interaction.
 * @param {number | null} [props.revealDelay=null] If set, card flips from back to face after this many seconds.
 * @param {boolean} [props.decorative=false] Hide from assistive tech (e.g. deck stack backs).
 * @param {() => void} [props.onClick] Click handler (renders a button).
 * @param {() => void} [props.onDoubleClick] Double-click handler.
 * @param {string} [props.className] Extra classes.
 * @returns {import('react').JSX.Element}
 */
export default function PlayingCard({
  card,
  faceDown = false,
  size = 'md',
  trump = false,
  selected = false,
  dimmed = false,
  winning = false,
  disabled = false,
  revealDelay = null,
  decorative = false,
  onClick,
  onDoubleClick,
  className = '',
}) {
  const baseClass = `pc pc-${size} ${className}`;

  if (faceDown || !card) {
    return (
      <div
        className={`${baseClass} pc-back-only`}
        aria-label={decorative ? undefined : 'Face-down card'}
        aria-hidden={decorative ? 'true' : undefined}
      >
        <div className="pc-inner">
          <CardBackFace />
        </div>
      </div>
    );
  }

  const interactive = Boolean(onClick) && !disabled;
  const faceUrl = getCardFaceUrl(card);

  const classes = [
    baseClass,
    interactive ? 'pc-interactive' : '',
    selected ? 'is-selected' : '',
    dimmed ? 'is-dimmed' : '',
    winning ? 'is-winning' : '',
    disabled && onClick ? 'is-disabled' : '',
  ].join(' ');

  const inner = (
    <motion.div
      className="pc-inner"
      initial={revealDelay != null ? { rotateY: 180 } : false}
      animate={{ rotateY: 0 }}
      transition={{
        delay: revealDelay ?? 0,
        duration: CARD_FLIP_DURATION,
        ease: EASE_OUT,
      }}
    >
      <div className={`pc-face pc-front ${trump ? 'is-trump' : ''}`}>
        {faceUrl ? (
          <img src={faceUrl} alt="" draggable={false} className="pc-art" />
        ) : null}
        {trump ? (
          <span className="pc-trump-badge" title="Trump suit" aria-hidden="true">
            ★
          </span>
        ) : null}
      </div>
      <CardBackFace />
    </motion.div>
  );

  const label = getCardLabel(card, trump);

  if (onClick) {
    return (
      <button
        type="button"
        className={classes}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        disabled={disabled}
        aria-pressed={selected}
        aria-label={label}
      >
        {inner}
      </button>
    );
  }

  return (
    <div
      className={classes}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? 'true' : undefined}
    >
      {inner}
    </div>
  );
}
