import { useT } from '../../i18n/translations.js';
import { OrnamentDivider } from './GeorgianOrnament.jsx';

/**
 * @typedef {Object} ResultsRow
 * @property {string | number} key Stable row identity.
 * @property {string} name Player name.
 * @property {string | number} points Primary figure (points scored, tricks taken, …).
 * @property {string | number} score Secondary figure (match score, round points, …).
 * @property {boolean} [isViewer] Marks the viewer's own row.
 * @property {string} [detail] Optional muted sub-label (e.g. `Bid 2 · Taken 3`).
 */

/**
 * @typedef {Object} ResultsPanelProps
 * @property {string} title Winner heading.
 * @property {string} [subtitle] Quiet one-line explanation (end reason, round label, …).
 * @property {ResultsRow[]} [rows] Score breakdown rows.
 * @property {Array<{ label: string, value: string | number }>} [summaryItems] Extra stats.
 * @property {string} [primaryLabel] Primary action label.
 * @property {() => void} [onPrimary] Primary action handler.
 * @property {boolean} [primaryDisabled] Disables the primary action.
 * @property {string} [secondaryLabel] Secondary action label.
 * @property {() => void} [onSecondary] Secondary action handler.
 * @property {string} [tertiaryLabel] Optional third action label.
 * @property {() => void} [onTertiary] Optional third action handler.
 * @property {string} [testId] `data-testid` for the panel root.
 * @property {boolean | null} [won] Tri-state win flag used only for accent colouring.
 * @property {string} [className] Extra classes for layout tweaks.
 */

/**
 * Reusable Tbilisi night lounge results view: a serif winner heading, a hairline ornament,
 * a crisp tabular score breakdown, quiet summary stats and two actions. Presentation only —
 * every figure is supplied by the caller.
 *
 * @param {ResultsPanelProps} props Panel props.
 * @returns {import('react').JSX.Element} Results panel.
 */
export default function ResultsPanel({
  title,
  subtitle = null,
  rows = [],
  summaryItems = [],
  primaryLabel,
  onPrimary,
  primaryDisabled = false,
  secondaryLabel,
  onSecondary,
  tertiaryLabel,
  onTertiary,
  testId,
  won = null,
  className = '',
}) {
  const t = useT();
  const toneClass = won === true ? 'is-win' : won === false ? 'is-loss' : '';

  return (
    <div
      role="status"
      aria-label={t('resultsTitle')}
      data-testid={testId}
      data-won={won === null ? undefined : String(won)}
      className={`results-panel ${toneClass} ${className}`.trim()}
    >
      {won === true ? <p className="results-eyebrow">{t('winner')}</p> : null}

      <h2 className="results-title font-serif-georgian">{title}</h2>

      {subtitle ? <p className="results-subtitle">{subtitle}</p> : null}

      <OrnamentDivider className="results-divider" />

      {rows.length > 0 ? (
        <table className="results-table">
          <caption className="results-caption">{t('scoreBreakdown')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('player')}</th>
              <th scope="col">{t('points')}</th>
              <th scope="col">{t('delta')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.key}
                className={row.isViewer ? 'is-viewer' : undefined}
                data-testid={row.isViewer ? 'results-row-viewer' : undefined}
              >
                <th scope="row">
                  <span className="results-row-name">{row.name}</span>
                  {row.detail ? <span className="results-row-detail">{row.detail}</span> : null}
                </th>
                <td className="results-num">{row.points}</td>
                <td className="results-num">{row.score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {summaryItems.length > 0 ? (
        <dl className="results-summary">
          {summaryItems.map((item) => (
            <div key={item.label} className="results-summary-item">
              <dt>{item.label}</dt>
              <dd className="tabular-nums">{item.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className="results-actions">
        {primaryLabel ? (
          <button
            type="button"
            className="btn-primary"
            disabled={primaryDisabled}
            onClick={onPrimary}
          >
            {primaryLabel}
          </button>
        ) : null}

        {secondaryLabel ? (
          <button type="button" className="btn-secondary" onClick={onSecondary}>
            {secondaryLabel}
          </button>
        ) : null}

        {tertiaryLabel ? (
          <button type="button" className="btn-ghost" onClick={onTertiary}>
            {tertiaryLabel}
          </button>
        ) : null}
      </div>
    </div>
  );
}
