import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

import { useT } from '../../i18n/translations.js';
import { getJokerScoreRows, getJokerTotals } from './jokerPreviewState.js';

/**
 * Slide-out Georgian Joker score sheet: one row per round with each player's bid, tricks
 * taken and points, Khishti penalties in wine, Premia bonuses in brass, and a running
 * total footer.
 *
 * Escape and backdrop clicks close it; nothing renders while it is closed.
 *
 * @param {Object} props
 * @param {boolean} props.isOpen Whether the drawer is visible.
 * @param {() => void} props.onClose Close handler.
 * @param {object} props.state Joker preview state.
 * @returns {import('react').JSX.Element} Score sheet drawer.
 */
export default function JokerScoreSheet({ isOpen, onClose, state }) {
  const t = useT();
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    /** @param {KeyboardEvent} event */
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose?.();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const rows = getJokerScoreRows(state);
  const totals = getJokerTotals(rows);

  // The panel slides on Apple's critically damped drawer spring; the scrim just fades.
  const transition = reduceMotion
    ? { duration: 0.15 }
    : { type: 'spring', bounce: 0, duration: 0.32 };
  const scrimTransition = { duration: reduceMotion ? 0.15 : 0.2 };

  const panelMotion = reduceMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : { initial: { x: '100%' }, animate: { x: 0 }, exit: { x: '100%' } };

  // Portalled to <body>: the tilted felt is a transformed ancestor, which would otherwise
  // become the containing block for this fixed drawer.
  return createPortal(
    <AnimatePresence>
      {isOpen ? (
        <motion.div
          key="joker-scoresheet"
          className="joker-scoresheet-root"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={scrimTransition}
        >
          <button
            type="button"
            className="joker-scoresheet-backdrop"
            aria-label={t('close')}
            data-testid="joker-scoresheet-backdrop"
            onClick={onClose}
            tabIndex={-1}
          />

          <motion.aside
            role="dialog"
            aria-label={t('scoreSheet')}
            aria-modal="false"
            data-testid="joker-scoresheet"
            className="joker-scoresheet"
            {...panelMotion}
            transition={transition}
          >
            <header className="joker-scoresheet-header">
              <h2 className="joker-scoresheet-title">{t('scoreSheet')}</h2>
              <button
                type="button"
                onClick={onClose}
                className="btn-ghost"
                aria-label={t('close')}
              >
                <span aria-hidden="true">✕</span>
              </button>
            </header>

            <table className="joker-scoresheet-table">
              <thead>
                <tr>
                  <th scope="col">{t('round')}</th>
                  {state.seats.map((seat) => (
                    <th key={seat.seatIndex} scope="col">
                      {seat.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const isActive = row.round === state.roundNumber;

                  return (
                    <tr
                      key={row.round}
                      className={`joker-scoresheet-row ${isActive ? 'is-active' : ''}`}
                      data-testid={`joker-score-row-${row.round}`}
                    >
                      <td>
                        {row.round}
                        <span className="joker-scoresheet-taken">{row.cardsDealt} cards</span>
                      </td>

                      {state.seats.map((seat) => {
                        const entry = row.entries.find((e) => e.seatIndex === seat.seatIndex);
                        const pending = !entry || entry.pending;

                        return (
                          <td key={seat.seatIndex}>
                            <span className="joker-scoresheet-bid">
                              {pending ? `${t('bid')} —` : `${t('bid')} ${entry.bid}`}
                            </span>
                            <span className="joker-scoresheet-taken">
                              {pending ? `${t('taken')} —` : `${t('taken')} ${entry.taken}`}
                            </span>
                            <span
                              className={`joker-scoresheet-points ${
                                entry?.khishti ? 'is-khishti' : ''
                              } ${entry?.premia ? 'is-premia' : ''}`}
                            >
                              {pending ? '—' : entry.points}
                            </span>
                            {entry?.khishti ? (
                              <span className="joker-scoresheet-flag is-khishti">
                                {t('khishti')}
                              </span>
                            ) : null}
                            {entry?.premia ? (
                              <span className="joker-scoresheet-flag is-premia">
                                {t('premia')}
                              </span>
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="joker-scoresheet-total" data-testid="joker-score-totals">
                  <td>{t('total')}</td>
                  {state.seats.map((seat) => (
                    <td key={seat.seatIndex} className="joker-scoresheet-points">
                      {totals[seat.seatIndex] ?? 0}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </motion.aside>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
