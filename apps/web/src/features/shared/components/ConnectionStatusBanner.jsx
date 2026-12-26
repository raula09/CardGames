import { useT } from '../../i18n/translations.js';

/**
 * @typedef {'my_turn' | 'waiting' | 'disconnected' | 'reconnecting'} ConnectionState
 */

/**
 * Per-state presentation: a distinct glyph (never color alone), a translation key,
 * and the theme variable that tints the chip.
 *
 * @type {Record<ConnectionState, { key: string, tint: string, glyph: import('react').JSX.Element }>}
 */
const STATES = {
  my_turn: {
    key: 'myTurn',
    tint: 'var(--accent-brass)',
    glyph: (
      <>
        <circle cx="8" cy="8" r="5.25" />
        <path d="M8 5.4v3.2l2 1.3" />
      </>
    ),
  },
  waiting: {
    key: 'waiting',
    tint: 'var(--text-muted)',
    glyph: (
      <>
        <circle cx="8" cy="8" r="5.25" strokeDasharray="2 2.4" />
        <circle cx="8" cy="8" r="1.15" fill="currentColor" stroke="none" />
      </>
    ),
  },
  disconnected: {
    key: 'disconnected',
    tint: 'var(--accent-wine)',
    glyph: (
      <>
        <path d="M3.2 3.2 12.8 12.8" />
        <path d="M5.1 6.2a5.6 5.6 0 0 1 5.8-.6" />
        <path d="M10.9 9.8a5.6 5.6 0 0 1-5.8.6" />
        <circle cx="8" cy="13.1" r="0.9" fill="currentColor" stroke="none" />
      </>
    ),
  },
  reconnecting: {
    key: 'reconnecting',
    tint: 'var(--accent-brass)',
    glyph: (
      <>
        <path d="M12.6 8a4.6 4.6 0 1 1-1.6-3.5" />
        <path d="M12.9 2.9v2.2h-2.2" />
      </>
    ),
  },
};

/**
 * Compact status chip: a distinct icon per state plus a translated label.
 * The tint is decorative reinforcement only — the icon and text carry the meaning.
 *
 * @param {Object} props
 * @param {ConnectionState} props.state Current state.
 * @param {string} [props.label] Optional label override (skips translation).
 * @param {string} [props.className=''] Extra classes.
 * @returns {import('react').JSX.Element | null} Banner element, or `null` for unknown states.
 */
export default function ConnectionStatusBanner({ state, label, className = '' }) {
  const t = useT();
  const config = STATES[state];

  if (!config) {
    return null;
  }

  return (
    <div
      role="status"
      className={`connection-status-banner ${className}`}
      data-testid="connection-status-banner"
      data-state={state}
      style={{ '--status-tint': config.tint }}
    >
      <svg
        className="connection-status-icon"
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
        data-testid={`connection-status-icon-${state}`}
      >
        {config.glyph}
      </svg>
      <span className="connection-status-label">{label ?? t(config.key)}</span>
    </div>
  );
}
