import { useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';

import { usePreferencesStore } from '../../preferences/usePreferencesStore.js';
import JokerCardFace from '../../shared/components/JokerCardFace.jsx';
import PlayingCard from '../cards/PlayingCard.jsx';

/**
 * @typedef {{ suit: string, rank: string, isJoker?: false }} StandardCard
 * @typedef {{ isJoker: true, jokerColor: 'Red' | 'Black', id?: string | number }} JokerCard
 * @typedef {StandardCard | JokerCard} FanCard
 */

/**
 * Default card identity: standard cards key on suit + rank, Jokers on their colour + id.
 *
 * @param {FanCard} card Card to key.
 * @returns {string} Stable key, e.g. `Hearts:Ace` or `joker:Red:0`.
 */
export function defaultGetCardKey(card) {
  if (card?.isJoker) {
    return `joker:${card.jokerColor}:${card.id ?? '0'}`;
  }

  return `${card?.suit}:${card?.rank}`;
}

/**
 * Projects where a flicked card would come to rest using Apple's exponential-decay form.
 *
 * @param {number} velocity Release velocity in px/s.
 * @param {number} [decelerationRate=0.992] Deceleration factor per millisecond.
 * @returns {number} Projected displacement in px.
 */
export function projectMomentum(velocity, decelerationRate = 0.992) {
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

/**
 * Accessible label for a card inside the fan.
 *
 * @param {FanCard} card Card to describe.
 * @returns {string} Human-readable label.
 */
function getFanCardLabel(card) {
  if (card?.isJoker) {
    return `${card.jokerColor} Joker`;
  }

  return `${card?.rank} of ${card?.suit}`;
}

/**
 * The viewer's hand: a subtly fanned, responsive row of cards supporting
 * click-to-select, tap-again-to-play, drag-upward-to-play and arrow-key navigation.
 *
 * All legality comes from `playableKeys`; this component never applies game rules.
 *
 * @param {Object} props
 * @param {Array<FanCard>} [props.cards=[]] Cards in hand, left to right.
 * @param {Array<string>} [props.selectedKeys=[]] Keys of the currently selected cards.
 * @param {Set<string> | null} [props.playableKeys] Keys that can legally be played right now.
 * @param {(card: FanCard) => string} [props.getCardKey] Key resolver; defaults to `defaultGetCardKey`.
 * @param {string | null} [props.trumpSuit=null] Trump suit, highlighted on standard cards.
 * @param {boolean} [props.disabled=false] Disables every interaction (e.g. not your turn).
 * @param {boolean} [props.tapAgainToPlay=true] A second tap on a selected card plays it.
 * @param {(card: FanCard) => void} [props.onToggleCard] Selection toggle handler.
 * @param {(card: FanCard) => void} [props.onPlayCard] Play handler (tap-again, drag-up, keyboard).
 * @param {string} [props.ariaLabel='Your hand'] Accessible name for the fan region.
 * @param {string} [props.className=''] Extra classes.
 * @returns {import('react').JSX.Element} Hand fan element.
 */
export default function PlayerHandFan({
  cards = [],
  selectedKeys = [],
  playableKeys,
  getCardKey = defaultGetCardKey,
  trumpSuit = null,
  disabled = false,
  tapAgainToPlay = true,
  onToggleCard,
  onPlayCard,
  ariaLabel = 'Your hand',
  className = '',
}) {
  /** @type {import('react').MutableRefObject<Array<HTMLButtonElement | null>>} */
  const buttonRefs = useRef([]);
  /** Set when a drag ends so the synthetic click that follows cannot also toggle selection. */
  const draggedRef = useRef(false);
  const reduceMotion = useReducedMotion();
  const animationSpeed = usePreferencesStore((state) => state.animationSpeed);
  const reduced = Boolean(reduceMotion) || animationSpeed === 'reduced';
  const selected = new Set(selectedKeys);

  /**
   * Moves focus to the neighbouring card button, wrapping at both ends.
   *
   * @param {number} index Index of the card that received the key.
   * @param {number} delta `-1` for previous, `+1` for next.
   * @returns {void}
   */
  const focusSibling = (index, delta) => {
    if (cards.length === 0) {
      return;
    }

    const next = (index + delta + cards.length) % cards.length;
    buttonRefs.current[next]?.focus();
  };

  /** @param {number} index Slot index. @returns {(event: import('react').KeyboardEvent) => void} Handler. */
  const handleKeyDown = (index) => (event) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      focusSibling(index, -1);
      return;
    }

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      focusSibling(index, 1);
    }
  };

  /**
   * One interaction path for click, tap-again and keyboard activation.
   *
   * @param {FanCard} card Activated card.
   * @param {boolean} isPlayable Whether the card is in `playableKeys`.
   * @returns {void}
   */
  const handleActivate = (card, isPlayable) => {
    if (disabled || draggedRef.current) {
      return;
    }

    const key = getCardKey(card);

    if (tapAgainToPlay && isPlayable && selected.has(key)) {
      onPlayCard?.(card);
      return;
    }

    onToggleCard?.(card);
  };

  return (
    <div
      className={`table-hand-fan ${className}`}
      role="group"
      aria-label={ariaLabel}
      data-testid="player-hand-fan"
      data-count={cards.length}
    >
      {cards.map((card, index) => {
        const key = getCardKey(card);
        const isSelected = selected.has(key);
        const isPlayable = playableKeys ? playableKeys.has(key) : !disabled;
        const isDimmed = Boolean(playableKeys) && !isPlayable;
        const center = index - (cards.length - 1) / 2;
        const canDrag = isPlayable && !disabled;

        return (
          <motion.div
            key={key}
            className="table-hand-slot"
            style={{ zIndex: isSelected ? 30 : index + 1 }}
            drag={canDrag ? 'y' : false}
            dragConstraints={{ top: -90, bottom: 0 }}
            dragElastic={0.2}
            dragSnapToOrigin
            dragTransition={{ bounceStiffness: 420, bounceDamping: 32 }}
            transition={
              reduced ? { duration: 0.01 } : { type: 'spring', bounce: 0, duration: 0.34 }
            }
            onDragStart={() => {
              draggedRef.current = true;
            }}
            onDragEnd={(_, info) => {
              // A flick that would have travelled past the play threshold counts as a play,
              // so a fast release never has to be dragged the full distance.
              const projectedY =
                (info.offset?.y ?? 0) + projectMomentum(info.velocity?.y ?? 0);

              if (projectedY < -75 || (info.offset?.y ?? 0) < -52) {
                onPlayCard?.(card);
              }

              // Release the guard after the click that follows the pointer-up has been handled.
              setTimeout(() => {
                draggedRef.current = false;
              }, 0);
            }}
            data-testid={`hand-slot-${key}`}
            data-card-label={getFanCardLabel(card)}
          >
            {/* The fan curvature lives on a plain wrapper so it never fights Motion's drag transform. */}
            <div
              className="table-hand-tilt"
              style={{
                rotate: `${center * 3.5}deg`,
                translate: `0 ${Math.abs(center) * Math.abs(center) * 2.5}px`,
              }}
              onKeyDown={handleKeyDown(index)}
              ref={(node) => {
                buttonRefs.current[index] = node?.querySelector('button') ?? null;
              }}
            >
              {card.isJoker ? (
                <JokerCardFace
                  color={card.jokerColor}
                  selected={isSelected}
                  dimmed={isDimmed}
                  disabled={disabled}
                  onClick={() => handleActivate(card, isPlayable)}
                />
              ) : (
                <PlayingCard
                  card={card}
                  trump={Boolean(trumpSuit) && card.suit === trumpSuit}
                  selected={isSelected}
                  dimmed={isDimmed}
                  disabled={disabled}
                  onClick={() => handleActivate(card, isPlayable)}
                />
              )}
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}
