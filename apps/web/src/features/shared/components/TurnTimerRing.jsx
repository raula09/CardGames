/**
 * @file Circular turn-timer ring used around avatars and status chips.
 */

/**
 * Clamps a number into the `[0, 1]` range, treating non-finite input as `0`.
 *
 * @param {number} value Raw progress.
 * @returns {number} Clamped progress.
 */
function clampProgress(value) {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.min(1, Math.max(0, value));
}

/**
 * SVG ring that visualizes remaining turn time around its children.
 * The arc is brass while time remains and switches to wine once the remaining
 * progress drops to `urgentThreshold` or below.
 *
 * @param {Object} props
 * @param {number} [props.progress=1] Remaining progress in `[0, 1]`; clamped.
 * @param {number} [props.size=44] Outer diameter in pixels.
 * @param {number} [props.strokeWidth=2.5] Ring thickness in pixels.
 * @param {boolean} [props.active=false] Whether the ring is live (adds a11y semantics + transition).
 * @param {number} [props.urgentThreshold=0.25] Progress at/below which the arc turns wine.
 * @param {import('react').ReactNode} [props.children] Content rendered inside the ring.
 * @param {string} [props.className=''] Extra classes.
 * @returns {import('react').JSX.Element} Ring element.
 */
export default function TurnTimerRing({
  progress = 1,
  size = 44,
  strokeWidth = 2.5,
  active = false,
  urgentThreshold = 0.25,
  children,
  className = '',
}) {
  const clamped = clampProgress(progress);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped);
  const isUrgent = clamped <= urgentThreshold;
  const arcColor = isUrgent ? 'var(--accent-wine)' : 'var(--accent-brass)';

  return (
    <div
      className={`turn-timer-ring ${className}`}
      style={{ width: size, height: size }}
      role={active ? 'progressbar' : undefined}
      aria-valuemin={active ? 0 : undefined}
      aria-valuemax={active ? 100 : undefined}
      aria-valuenow={active ? Math.round(clamped * 100) : undefined}
      data-testid="turn-timer-ring"
      data-urgent={isUrgent ? 'true' : 'false'}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden="true"
        focusable="false"
        className="turn-timer-ring-svg"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={arcColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className={`turn-timer-ring-arc ${active ? 'is-active' : ''}`}
          data-testid="turn-timer-arc"
        />
      </svg>
      {children ? <div className="turn-timer-ring-content">{children}</div> : null}
    </div>
  );
}
