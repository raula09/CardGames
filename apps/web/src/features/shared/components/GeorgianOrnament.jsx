/**
 * @file Restrained Georgian-inspired ornament primitives.
 * Decorative only: every element is hidden from assistive technology.
 */

/**
 * Horizontal hairline divider with a small centered diamond/cross knot.
 * Uses `currentColor`, so it inherits the surrounding text color.
 *
 * @param {Object} props
 * @param {string} [props.className=''] Extra classes.
 * @returns {import('react').JSX.Element} Divider element.
 */
export function OrnamentDivider({ className = '' }) {
  return (
    <div
      className={`ornament-divider ${className}`}
      aria-hidden="true"
      data-testid="ornament-divider"
    >
      <span className="ornament-divider-line" />
      <svg
        className="ornament-divider-knot"
        viewBox="0 0 24 12"
        width="24"
        height="12"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M12 1.5 17.5 6 12 10.5 6.5 6Z" />
        <path d="M12 4.2 14.4 6 12 7.8 9.6 6Z" />
        <path d="M2 6h4.5M17.5 6H22" />
      </svg>
      <span className="ornament-divider-line" />
    </div>
  );
}

/**
 * Small geometric crest for loading screens and empty states only.
 * Deliberately quiet — no crown, no lettering, no gradient.
 *
 * @param {Object} props
 * @param {number} [props.size=36] Rendered size in pixels.
 * @param {string} [props.className=''] Extra classes.
 * @returns {import('react').JSX.Element} Emblem element.
 */
export function OrnamentEmblem({ size = 36, className = '' }) {
  return (
    <svg
      className={`ornament-emblem ${className}`}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-testid="ornament-emblem"
    >
      <path d="M24 3 45 24 24 45 3 24Z" />
      <path d="M24 9.5 38.5 24 24 38.5 9.5 24Z" opacity="0.55" />
      <path d="M24 15 33 24 24 33 15 24Z" />
      <path d="M24 19.5 28.5 24 24 28.5 19.5 24Z" opacity="0.7" />
    </svg>
  );
}

export default OrnamentDivider;
