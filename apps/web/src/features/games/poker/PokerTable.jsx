import { useEffect, useMemo, useReducer, useState } from 'react';

import { motion, useReducedMotion } from 'motion/react';

import { useT } from '../../i18n/translations.js';
import { playSound } from '../../audio/soundEngine.js';
import { usePreferencesStore } from '../../preferences/usePreferencesStore.js';
import { EASE_OUT, getScaledDuration } from '../../table/motion/timing.js';
import PlayingCard from '../../table/cards/PlayingCard.jsx';
import TableSeat from '../../table/components/TableSeat.jsx';
import TableShell from '../../table/components/TableShell.jsx';
import {
  createInitialPokerState,
  getCardKey,
  pokerReducer,
} from './pokerPreviewState.js';

/**
 * Clamps a numeric value into an inclusive range.
 *
 * @param {number} value Value to clamp.
 * @param {number} min Lower bound.
 * @param {number} max Upper bound.
 * @returns {number} Clamped value.
 */
function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/**
 * Texas Hold'em Poker preview table: a four-handed No-Limit hand with a side pot, an
 * interactive raise slider with pot presets, a five-card community board, and a showdown
 * that reveals active opponents and highlights the five winning cards. Entirely client-side
 * preview state — no server calls.
 *
 * @param {Object} props
 * @param {() => void} [props.onLeave] Returns to the lobby.
 * @returns {import('react').JSX.Element} The Poker table.
 */
export default function PokerTable({ onLeave }) {
  const t = useT();
  const reduceMotion = useReducedMotion();
  const animationSpeed = usePreferencesStore((state) => state.animationSpeed);
  const effectivelyReduced = Boolean(reduceMotion) || animationSpeed === 'reduced';
  // Pot bump and board entrances stay crisp and compositor-only.
  const potPopDuration = getScaledDuration(0.22, animationSpeed);
  const boardEntryDuration = getScaledDuration(0.2, animationSpeed);

  const [state, dispatch] = useReducer(pokerReducer, undefined, createInitialPokerState);
  const [rawRaiseAmount, setRaiseAmount] = useState(() => state.minRaiseTo);

  const isShowdown = state.street === 'Showdown';
  const minRaise = state.minRaiseTo;
  const maxRaise = state.maxRaiseTo;
  const raiseAmount = clamp(rawRaiseAmount, minRaise, maxRaise);

  // Reset the slider whenever the street or hand changes so it starts at the new minimum.
  useEffect(() => {
    setRaiseAmount(state.minRaiseTo);
  }, [state.street, state.handNumber, state.minRaiseTo]);

  const totalPot = useMemo(
    () => state.pots.reduce((sum, pot) => sum + pot.amount, 0),
    [state.pots],
  );

  // Ceramic clink once, when the viewer actually wins a showdown (never on a fold win).
  const viewerWonShowdown = Boolean(
    isShowdown &&
      !state.isFoldWin &&
      state.winnerSeatIndices?.includes(state.viewerSeatIndex),
  );

  useEffect(() => {
    if (viewerWonShowdown) {
      playSound('win');
    }
  }, [viewerWonShowdown]);

  const winningKeySet = useMemo(
    () => new Set(state.winningCardKeys ?? []),
    [state.winningCardKeys],
  );

  const viewer = state.seats[state.viewerSeatIndex];
  const seatByIndex = (seatIndex) => state.seats.find((seat) => seat.seatIndex === seatIndex);

  const winnerNames = (state.winnerSeatIndices ?? [])
    .map((seatIndex) => seatByIndex(seatIndex)?.name ?? `Seat ${seatIndex}`)
    .join(' & ');

  const halfPotTarget = clamp(
    state.currentBet + Math.round(totalPot * 0.5),
    minRaise,
    maxRaise,
  );
  const fullPotTarget = clamp(state.currentBet + totalPot, minRaise, maxRaise);

  /**
   * Renders one opponent seat around the felt with chips, dealer/blind markers, street bet,
   * status and either face-down hole cards or revealed showdown cards.
   *
   * @param {import('./pokerPreviewState.js').PokerSeat | undefined} seat Seat to render.
   * @param {'top' | 'left' | 'right'} position Felt position.
   * @returns {import('react').JSX.Element | null} Seat element.
   */
  const renderOpponentSeat = (seat, position) => {
    if (!seat) {
      return null;
    }

    const isDealer = state.dealerSeatIndex === seat.seatIndex;
    const isSmallBlind = state.smallBlindSeatIndex === seat.seatIndex;
    const isBigBlind = state.bigBlindSeatIndex === seat.seatIndex;
    const showRevealed = isShowdown && !seat.isFolded;

    return (
      <TableSeat
        name={seat.name}
        isBot={seat.isBot}
        position={position}
        compact
        isActive={false}
        score={seat.chips}
        scoreLabel={t('chips')}
        cardCount={showRevealed ? 0 : seat.holeCards.length}
        badge={
          <div className="poker-seat-badges">
            <div className="poker-seat-markers">
              {isDealer ? (
                <span
                  className="poker-dealer-btn"
                  title={t('dealer')}
                  aria-label={t('dealer')}
                >
                  D
                </span>
              ) : null}
              {isSmallBlind ? <span className="poker-blind-tag">SB</span> : null}
              {isBigBlind ? <span className="poker-blind-tag">BB</span> : null}
              {seat.streetBet > 0 ? (
                <span className="poker-bet-chip tabular-nums">{seat.streetBet}</span>
              ) : null}
            </div>

            {seat.isFolded ? (
              <span className="poker-seat-status is-folded">{t('folded')}</span>
            ) : null}
            {seat.isAllIn ? (
              <span className="poker-seat-status is-allin">{t('allIn')}</span>
            ) : null}

            {showRevealed ? (
              <div
                className="poker-revealed-cards"
                data-testid={`poker-revealed-${seat.seatIndex}`}
              >
                {seat.holeCards.map((card) => {
                  const key = getCardKey(card);

                  return (
                    <PlayingCard
                      key={key}
                      card={card}
                      size="xs"
                      winning={winningKeySet.has(key)}
                    />
                  );
                })}
              </div>
            ) : null}
          </div>
        }
      />
    );
  };

  const viewerIsDealer = viewer && state.dealerSeatIndex === viewer.seatIndex;
  const viewerIsSmallBlind = viewer && state.smallBlindSeatIndex === viewer.seatIndex;
  const viewerIsBigBlind = viewer && state.bigBlindSeatIndex === viewer.seatIndex;

  const viewerSeat = viewer ? (
    <TableSeat
      name={viewer.name}
      isBot={false}
      position="bottom"
      score={viewer.chips}
      scoreLabel={t('chips')}
      isActive={!isShowdown}
      timerProgress={isShowdown ? 1 : 0.78}
      badge={
        <div className="poker-seat-badges">
          <div className="poker-seat-markers">
            {viewerIsDealer ? (
              <span
                className="poker-dealer-btn"
                title={t('dealer')}
                aria-label={t('dealer')}
              >
                D
              </span>
            ) : null}
            {viewerIsSmallBlind ? <span className="poker-blind-tag">SB</span> : null}
            {viewerIsBigBlind ? <span className="poker-blind-tag">BB</span> : null}
            {viewer.streetBet > 0 ? (
              <span className="poker-bet-chip tabular-nums">{viewer.streetBet}</span>
            ) : null}
          </div>
          {viewer.isFolded ? (
            <span className="poker-seat-status is-folded">{t('folded')}</span>
          ) : null}
        </div>
      }
    />
  ) : null;

  const feltContent = (
    <div className="poker-felt-center">
      <motion.div
        // Remounting on every pot change replays the tiny "chips to pot" bump.
        key={totalPot}
        className="poker-pot-strip"
        data-testid="poker-pot"
        animate={
          effectivelyReduced ? undefined : { transform: ['scale(0.96)', 'scale(1.04)', 'scale(1)'] }
        }
        transition={
          effectivelyReduced ? undefined : { duration: potPopDuration, ease: EASE_OUT }
        }
      >
        {state.pots.map((pot) => (
          <div key={pot.id} className="poker-pot-pill">
            <span className="poker-pot-label">{pot.label}</span>
            <span className="poker-pot-amount tabular-nums">{pot.amount}</span>
          </div>
        ))}
      </motion.div>

      <div className="poker-board" data-testid="poker-board">
        {Array.from({ length: 5 }).map((_, index) => {
          const card = state.board[index];

          if (!card) {
            return (
              <div
                key={`placeholder-${index}`}
                className="poker-card-placeholder"
                aria-hidden="true"
              />
            );
          }

          const key = getCardKey(card);

          return (
            <motion.div
              // Keyed per card so each newly dealt community card replays its entrance.
              key={key}
              className="poker-board-card"
              initial={effectivelyReduced ? false : { opacity: 0, transform: 'translate3d(0, 8px, 0)' }}
              animate={{ opacity: 1, transform: 'translate3d(0, 0, 0)' }}
              transition={
                effectivelyReduced
                  ? { duration: 0 }
                  : { duration: boardEntryDuration, ease: EASE_OUT }
              }
            >
              <PlayingCard card={card} size="sm" winning={winningKeySet.has(key)} />
            </motion.div>
          );
        })}
      </div>

      {isShowdown ? (
        <div className="poker-showdown-banner" data-testid="poker-winning-hand" role="status">
          <span className="poker-showdown-winner">
            {winnerNames} {t('winsPot')}
          </span>
          <span className="poker-showdown-hand">{state.winningHandName}</span>
          <span className="poker-showdown-amount tabular-nums">{state.potAwarded}</span>
        </div>
      ) : null}
    </div>
  );

  const handContent = viewer ? (
    <div className="poker-hole-cards" aria-label="Your hand" data-testid="poker-viewer-hand">
      {viewer.holeCards.map((card) => {
        const key = getCardKey(card);

        return (
          <PlayingCard
            key={key}
            card={card}
            size="md"
            winning={winningKeySet.has(key)}
          />
        );
      })}
    </div>
  ) : null;

  const actionControls = isShowdown ? (
    <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-end">
      <button
        type="button"
        className="btn-primary"
        onClick={() => dispatch({ type: 'NEXT_HAND' })}
        data-testid="poker-next-hand"
      >
        {t('nextHand')}
      </button>
    </div>
  ) : (
    <div className="poker-action-panel">
      <div className="poker-raise-row">
        <div className="poker-preset-group" role="group" aria-label={t('raise')}>
          <button
            type="button"
            className="poker-preset-btn"
            onClick={() => setRaiseAmount(minRaise)}
          >
            {t('minRaise')}
          </button>
          <button
            type="button"
            className="poker-preset-btn"
            onClick={() => setRaiseAmount(halfPotTarget)}
          >
            {t('halfPot')}
          </button>
          <button
            type="button"
            className="poker-preset-btn"
            onClick={() => setRaiseAmount(fullPotTarget)}
          >
            {t('fullPot')}
          </button>
          <button
            type="button"
            className="poker-preset-btn"
            onClick={() => setRaiseAmount(maxRaise)}
          >
            {t('allIn')}
          </button>
        </div>

        <input
          type="range"
          aria-label="Raise amount"
          className="poker-raise-slider"
          min={minRaise}
          max={maxRaise}
          step={state.bigBlind}
          value={raiseAmount}
          onChange={(event) => setRaiseAmount(Number(event.target.value))}
        />
      </div>

      <div className="poker-action-row">
        <button
          type="button"
          className="btn-danger"
          onClick={() => {
            dispatch({ type: 'FOLD' });
            playSound('play');
          }}
        >
          {t('fold')}
        </button>

        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            // A call moves chips; a check does not, so it only gets the soft tick.
            playSound(state.toCall > 0 ? 'chips' : 'select');
            dispatch({ type: 'CHECK_OR_CALL' });
          }}
        >
          {state.toCall > 0 ? `${t('call')} ${state.toCall}` : t('check')}
        </button>

        <button
          type="button"
          className="btn-primary tabular-nums"
          onClick={() => {
            dispatch({ type: 'RAISE', amount: raiseAmount });
            playSound('chips');
          }}
        >
          {`${t('raiseTo')} ${raiseAmount}`}
        </button>
      </div>
    </div>
  );

  return (
    <div data-testid="poker-table">
      <TableShell
        title={t('poker')}
        modeLabel={`No-Limit · ${state.smallBlind}/${state.bigBlind}`}
        roundLabel={`Hand #${state.handNumber} · ${state.street}`}
        trumpSuit={null}
        statusState={isShowdown ? 'waiting' : 'my_turn'}
        onLeave={onLeave}
        hudRight={
          <div className="flex items-center gap-3 tabular-nums" data-testid="poker-hud">
            <span>
              <span className="hidden sm:inline">{t('blinds')} </span>
              <span className="table-shell-hud-value">
                {state.smallBlind}/{state.bigBlind}
              </span>
            </span>
            <span className="hud-divider" aria-hidden="true" />
            <span>
              <span className="hidden sm:inline">{t('pot')} </span>
              <span className="table-shell-hud-value" data-testid="poker-total-pot">
                {totalPot}
              </span>
            </span>
          </div>
        }
        topSeat={renderOpponentSeat(seatByIndex(2), 'top')}
        leftSeat={renderOpponentSeat(seatByIndex(1), 'left')}
        rightSeat={renderOpponentSeat(seatByIndex(3), 'right')}
        feltContent={feltContent}
        viewerSeat={viewerSeat}
        handContent={handContent}
        actionControls={actionControls}
      />
    </div>
  );
}
