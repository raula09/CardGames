/**
 * @file Georgian Joker card face, styled to sit alongside the 52 `.webp` faces.
 */

/**
 * The emblem: a restrained geometric diamond lattice, no crown and no lettering.
 * Rendered in the card's own ink color so red/black variants stay consistent.
 *
 * @param {Object} props
 * @param {string} props.ink Base ink color.
 * @param {string} props.accent Brass accent color.
 * @returns {import('react').JSX.Element} Emblem SVG.
 */
function JokerEmblem({ ink, accent }) {
  return (
    <svg
      className="pc-joker-emblem"
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M24 4 44 24 24 44 4 24Z" stroke={accent} strokeWidth="1.1" opacity="0.85" />
      <path d="M24 10 38 24 24 38 10 24Z" stroke={ink} strokeWidth="1.2" opacity="0.75" />
      <path d="M24 16 32 24 24 32 16 24Z" fill={ink} opacity="0.9" />
      <path d="M24 20.5 27.5 24 24 27.5 20.5 24Z" fill={accent} />
      <path d="M24 4v6M24 38v6M4 24h6M38 24h6" stroke={accent} strokeWidth="1.1" opacity="0.7" />
    </svg>
  );
}

/**
 * A Joker card that matches the shared `.pc` paper frame exactly (2.5:3.5, `#f8f7f4`),
 * so it can be mixed into a hand of image-backed cards without a seam.
 * Renders a `<button>` when `onClick` is provided, otherwise a static element.
 *
 * @param {Object} props
 * @param {'Red' | 'Black'} [props.color='Red'] Joker color variant.
 * @param {'xs' | 'sm' | 'md'} [props.size='md'] Card size preset.
 * @param {boolean} [props.selected=false] Selected (lifted + brass ring).
 * @param {boolean} [props.disabled=false] Disables interaction.
 * @param {boolean} [props.dimmed=false] De-emphasises the card.
 * @param {() => void} [props.onClick] Click handler; renders a button when present.
 * @param {string} [props.className=''] Extra classes.
 * @returns {import('react').JSX.Element} Joker card element.
 */
export default function JokerCardFace({
  color = 'Red',
  size = 'md',
  selected = false,
  disabled = false,
  dimmed = false,
  onClick,
  className = '',
}) {
  const isRed = color === 'Red';
  const ink = isRed ? '#8E2C3B' : '#1c211f';
  const accent = '#C9A45C';
  const label = `${color} Joker`;

  const classes = [
    'pc',
    `pc-${size}`,
    'pc-joker',
    isRed ? 'is-red' : 'is-black',
    onClick && !disabled ? 'pc-interactive' : '',
    selected ? 'is-selected' : '',
    dimmed ? 'is-dimmed' : '',
    disabled && onClick ? 'is-disabled' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const inner = (
    <div className="pc-inner">
      <div className="pc-face pc-front">
        <span className="pc-joker-frame" aria-hidden="true" />
        <JokerEmblem ink={ink} accent={accent} />
        <span className="pc-joker-corner pc-joker-corner-tl" aria-hidden="true">
          <span className="pc-joker-corner-text">JKR</span>
          <span className="pc-joker-star">★</span>
        </span>
        <span className="pc-joker-corner pc-joker-corner-br" aria-hidden="true">
          <span className="pc-joker-corner-text">JKR</span>
          <span className="pc-joker-star">★</span>
        </span>
      </div>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className={classes}
        onClick={onClick}
        disabled={disabled}
        aria-pressed={selected}
        aria-label={label}
        data-testid={`joker-card-${color.toLowerCase()}`}
      >
        {inner}
      </button>
    );
  }

  return (
    <div className={classes} aria-label={label} data-testid={`joker-card-${color.toLowerCase()}`}>
      {inner}
    </div>
  );
}
