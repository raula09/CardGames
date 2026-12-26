import { useT } from '../../i18n/translations.js';

/**
 * @typedef {'Spades' | 'Hearts' | 'Diamonds' | 'Clubs'} Suit
 */

/** Refined lounge crimson — high contrast on dark surfaces. */
export const SUIT_RED = '#d9626c';

/** Ivory used for the dark suits. */
export const SUIT_DARK = '#F2EDE2';

/**
 * Suit metadata: translation key, red/dark classification and the inline SVG path.
 * Each shape is deliberately distinct so it reads without relying on color alone.
 *
 * @type {Record<Suit, { key: string, red: boolean, path: string }>}
 */
const SUITS = {
  Spades: {
    key: 'suitSpades',
    red: false,
    path: 'M12 2.6c3.1 3.5 6.4 5.9 6.4 9a3.6 3.6 0 0 1-6.4 2.2 3.6 3.6 0 0 1-6.4-2.2c0-3.1 3.3-5.5 6.4-9Zm-1.9 12.7h3.8l1.3 3.6H8.8Z',
  },
  Hearts: {
    key: 'suitHearts',
    red: true,
    path: 'M12 20.6C7.1 16.6 3.2 13.5 3.2 9.6a4.4 4.4 0 0 1 8.8-1.2 4.4 4.4 0 0 1 8.8 1.2c0 3.9-3.9 7-8.8 11Z',
  },
  Diamonds: {
    key: 'suitDiamonds',
    red: true,
    path: 'M12 2.4 18.6 12 12 21.6 5.4 12Z',
  },
  Clubs: {
    key: 'suitClubs',
    red: false,
    path: 'M12 2.6a3.5 3.5 0 0 1 2.9 5.4 3.5 3.5 0 1 1 1.3 6.6 3.5 3.5 0 0 1-3-1.7 3.5 3.5 0 0 1-6.5 1.5 3.5 3.5 0 1 1 1.3-6.4A3.5 3.5 0 0 1 12 2.6Zm-1.9 12.5h3.8l1.3 3.7H8.8Z',
  },
};

/** Pixel sizes per `size` preset. */
const SIZES = {
  sm: 14,
  md: 18,
  lg: 24,
};

/**
 * Crisp inline suit glyph with an accessible name.
 *
 * @param {Object} props
 * @param {Suit | string} props.suit Suit enum string.
 * @param {boolean} [props.showLabel=true] Render the translated suit name next to the glyph.
 * @param {'sm' | 'md' | 'lg'} [props.size='sm'] Glyph size preset.
 * @param {string} [props.className=''] Extra classes.
 * @returns {import('react').JSX.Element | null} Badge element, or `null` for unknown suits.
 */
export default function SuitBadge({ suit, showLabel = true, size = 'sm', className = '' }) {
  const t = useT();
  const config = SUITS[suit];

  if (!config) {
    return null;
  }

  const label = t(config.key);
  const pixels = SIZES[size] ?? SIZES.sm;
  const color = config.red ? SUIT_RED : SUIT_DARK;

  return (
    <span
      role="img"
      aria-label={label}
      className={`suit-badge suit-badge-${size} ${className}`}
      data-testid={`suit-badge-${config.key}`}
      data-suit={suit}
    >
      <svg
        width={pixels}
        height={pixels}
        viewBox="0 0 24 24"
        fill={color}
        aria-hidden="true"
        focusable="false"
        className="suit-badge-glyph"
        data-testid={`suit-glyph-${config.key}`}
      >
        <path d={config.path} />
      </svg>
      {showLabel ? <span className="suit-badge-label">{label}</span> : null}
    </span>
  );
}
