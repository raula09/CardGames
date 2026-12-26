import { useEffect, useMemo, useReducer, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

import { useT } from '../../i18n/translations.js';
import { playSound } from '../../audio/soundEngine.js';
import JokerCardFace from '../../shared/components/JokerCardFace.jsx';
import SuitBadge from '../../shared/components/SuitBadge.jsx';
import PlayingCard from '../../table/cards/PlayingCard.jsx';
import PlayerHandFan from '../../table/components/PlayerHandFan.jsx';
import TableSeat from '../../table/components/TableSeat.jsx';
import TableShell from '../../table/components/TableShell.jsx';
import ResultsPanel from '../../shared/components/ResultsPanel.jsx';
import JokerScoreSheet from './JokerScoreSheet.jsx';
import { usePreferencesStore } from '../../preferences/usePreferencesStore.js';
import { EASE_OUT, getScaledDuration } from '../../table/motion/timing.js';
import {
  getJokerCardKey,
  getJokerScoreRows,
  getJokerTotals,
  getLegalJokerCards,
  jokerReducer,
  createInitialJokerState,
} from './jokerPreviewState.js';

/** Suits offered by the Joker declaration popup, in felt order. */
const DECLARATION_SUITS = ['Spades', 'Hearts', 'Diamonds', 'Clubs'];

/**
 * Renders a single played card, using the Joker face for Jokers so the felt stays visually
 * consistent with the hand.
 *
 * @param {Object} props
 * @param {{ suit?: string, rank?: string, isJoker?: boolean, jokerColor?: 'Red' | 'Black' }} props.card Card to render.
 * @param {string | null} [props.trumpSuit] Trump suit for the gold edge.
 * @param {'xs' | 'sm' | 'md'} [props.size='sm'] Card size.
 * @returns {import('react').JSX.Element} Card element.
 */
function TrickCard({ card, trumpSuit = null, size = 'sm' }) {
  if (card.isJoker) {
    return <JokerCardFace color={card.jokerColor} size={size} />;
  }

  return (
    <PlayingCard
      card={card}
      size={size}
      trump={Boolean(trumpSuit) && card.suit === trumpSuit}
    />
  );
}

/**
 * Georgian Joker preview table: bidding with the dealer restriction, a fanned hand that
 * plays by tap-again or drag, a Joker declaration popup, the centre trick and a slide-out
 * score sheet. Entirely client-side preview state — no server calls.
 *
 * @param {Object} props
 * @param {() => void} [props.onLeave] Returns to the lobby.
 * @returns {import('react').JSX.Element} The Joker table.
 */
export default function JokerTable({ onLeave }) {
  const t = useT();
  const reduceMotion = useReducedMotion();
  const animationSpeed = usePreferencesStore((state) => state.animationSpeed);
  const effectivelyReduced = Boolean(reduceMotion) || animationSpeed === 'reduced';
  // Trick cards land in a crisp 0.18–0.24s transform/opacity transition.
  const trickEntryDuration = getScaledDuration(0.22, animationSpeed);

  const [state, dispatch] = useReducer(jokerReducer, undefined, createInitialJokerState);
  const [selectedKeys, setSelectedKeys] = useState(/** @type {string[]} */ ([]));
  const [declaringCard, setDeclaringCard] = useState(
    /** @type {{ isJoker: true, jokerColor: 'Red' | 'Black', id?: string } | null} */ (null),
  );
  const [declarationMode, setDeclarationMode] = useState(/** @type {'High' | 'Low'} */ ('High'));
  const [declarationSuit, setDeclarationSuit] = useState(
    /** @type {import('./jokerPreviewState.js').Suit | null} */ (null),
  );
  const [isScoreSheetOpen, setScoreSheetOpen] = useState(false);

  const isMyTurn = state.phase === 'Playing' && state.activeSeatIndex === state.viewerSeatIndex;
  const isLeading = state.currentTrick.length === 0;

  // Soft cue each time a trick is settled, and a warm triad when the round is scored.
  useEffect(() => {
    if (state.phase === 'TrickComplete') {
      playSound('trick');
    }

    if (state.phase === 'RoundComplete') {
      playSound('win');
    }
  }, [state.phase]);

  // Escape cancels the Joker declaration, matching the backdrop-less modal's expected behaviour.
  useEffect(() => {
    if (!declaringCard) {
      return undefined;
    }

    /** @param {KeyboardEvent} event */
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setDeclaringCard(null);
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [declaringCard]);

  const legalKeys = useMemo(
    () => new Set(getLegalJokerCards(state).map((card) => getJokerCardKey(card))),
    [state],
  );

  // Outside the playing phase nothing is dimmed: the hand is simply not interactive yet.
  const playableKeys = state.phase === 'Playing' ? legalKeys : undefined;

  const scoreRows = useMemo(() => getJokerScoreRows(state), [state]);
  const totals = useMemo(() => getJokerTotals(scoreRows), [scoreRows]);

  // Round-complete score breakdown: bid, tricks taken and points for every seat.
  const roundResultRows = useMemo(() => {
    const activeRow = scoreRows.find((row) => row.round === state.roundNumber);

    return state.seats.map((seat) => {
      const entry = activeRow?.entries.find((candidate) => candidate.seatIndex === seat.seatIndex);

      return {
        key: seat.seatIndex,
        name: seat.name,
        points: entry && !entry.pending ? entry.points : 0,
        score: totals[seat.seatIndex] ?? 0,
        isViewer: seat.seatIndex === state.viewerSeatIndex,
        detail:
          entry && !entry.pending
            ? `${t('bid')} ${entry.bid} · ${t('taken')} ${entry.taken}`
            : undefined,
      };
    });
  }, [state.seats, state.roundNumber, state.viewerSeatIndex, scoreRows, totals, t]);

  const roundWinner = roundResultRows.reduce(
    (best, row) => (row.points > (best?.points ?? Number.NEGATIVE_INFINITY) ? row : best),
    /** @type {typeof roundResultRows[number] | null} */ (null),
  );

  const activeSeat = state.seats.find((seat) => seat.seatIndex === state.activeSeatIndex);
  const viewerSeat = state.seats.find((seat) => seat.seatIndex === state.viewerSeatIndex);
  const seatByIndex = (seatIndex) => state.seats.find((seat) => seat.seatIndex === seatIndex);

  const statusState = isMyTurn ? 'my_turn' : 'waiting';
  const statusLabel = isMyTurn
    ? t('myTurn')
    : state.phase === 'Bidding'
      ? t('biddingTitle')
      : state.phase === 'TrickComplete'
        ? t('trickComplete')
        : state.phase === 'RoundComplete'
          ? t('roundComplete')
          : activeSeat
            ? `${activeSeat.name}…`
            : t('waiting');

  /** @param {string} key Card key. */
  const toggleSelection = (key) => {
    setSelectedKeys((current) =>
      current.includes(key) ? current.filter((k) => k !== key) : [key],
    );
  };

  /**
   * Plays a card immediately, or opens the declaration popup for a Joker.
   *
   * @param {object} card Card to play.
   * @returns {void}
   */
  const playCard = (card) => {
    if (!isMyTurn) {
      return;
    }

    const key = getJokerCardKey(card);

    if (!legalKeys.has(key)) {
      return;
    }

    if (card.isJoker) {
      setDeclaringCard(card);
      setDeclarationMode('High');
      // Leading the trick needs a suit; pre-select trump so Confirm is always meaningful.
      setDeclarationSuit(state.currentTrick.length === 0 ? state.trumpSuit : null);
      return;
    }

    setSelectedKeys([]);
    dispatch({ type: 'PLAY_CARD', card, declaration: null });
    playSound('play');
  };

  /**
   * Confirms the Joker declaration and plays the card.
   *
   * @returns {void}
   */
  const confirmDeclaration = () => {
    if (!declaringCard) {
      return;
    }

    const suit = declarationSuit ?? state.trumpSuit;

    setSelectedKeys([]);
    setDeclaringCard(null);
    dispatch({
      type: 'PLAY_CARD',
      card: declaringCard,
      declaration: { mode: declarationMode, suit },
    });
    playSound('play');
  };

  const selectedCard =
    selectedKeys.length === 1
      ? state.hand.find((card) => getJokerCardKey(card) === selectedKeys[0])
      : null;

  const canPlaySelected = Boolean(
    selectedCard && isMyTurn && legalKeys.has(getJokerCardKey(selectedCard)),
  );

  /**
   * Renders one seat around the felt, or nothing when the seat index is unknown.
   *
   * @param {{ seatIndex: number, bid: number | null, taken: number, name: string, isBot: boolean } | undefined} seat Seat to render.
   * @param {'top' | 'left' | 'right' | 'bottom'} position Felt position.
   * @param {boolean} compact Tighter variant.
   * @returns {import('react').JSX.Element | null} Seat element.
   */
  const renderSeat = (seat, position, compact) =>
    seat ? (
      <TableSeat
        name={seat.name}
        isBot={seat.isBot}
        position={position}
        compact={compact}
        isActive={state.activeSeatIndex === seat.seatIndex}
        timerProgress={state.activeSeatIndex === seat.seatIndex ? 0.72 : 1}
        score={totals[seat.seatIndex] ?? 0}
        scoreLabel={t('score')}
        cardCount={state.handCountsBySeat[seat.seatIndex] ?? 0}
        badge={
          <span className="table-seat-badge">
            {seat.bid == null ? `${t('bid')} —` : `${t('bid')} ${seat.bid}`}
            <span aria-hidden="true">·</span>
            {`${t('taken')} ${seat.taken}`}
          </span>
        }
      />
    ) : null;

  const biddingPanel = (
    <div
      className="joker-bidding-panel"
      role="group"
      aria-label={t('biddingTitle')}
      data-testid="joker-bidding-panel"
    >
      <h2 className="joker-bidding-title">{t('biddingTitle')}</h2>
      <p className="joker-bidding-note">
        {state.cardsDealt} cards · {t('trump')} <SuitBadge suit={state.trumpSuit} size="sm" />
      </p>

      <div className="joker-bid-grid">
        {Array.from({ length: state.cardsDealt + 1 }).map((_, bid) => {
          const blocked = bid === state.disallowedBid;

          return (
            <button
              key={bid}
              type="button"
              className="joker-bid-btn"
              disabled={blocked}
              onClick={() => {
                playSound('select');
                dispatch({ type: 'SUBMIT_BID', bid });
              }}
              aria-label={`${t('bid')} ${bid}`}
              data-testid={`joker-bid-${bid}`}
            >
              {bid}
            </button>
          );
        })}
      </div>

      {state.disallowedBid != null ? (
        <p className="joker-bidding-note" data-testid="joker-dealer-restriction">
          {t('dealerRestriction').replace('{bid}', String(state.disallowedBid))}
        </p>
      ) : null}
    </div>
  );

  const leadSuit = state.currentTrick[0]
    ? state.currentTrick[0].card.isJoker
      ? (state.currentTrick[0].declaration?.suit ?? null)
      : state.currentTrick[0].card.suit
    : null;

  const trickCenter = (
    <div className="joker-trick-area" aria-label={t('trickComplete')}>
      {leadSuit ? (
        <div className="joker-trick-lead" data-testid="joker-lead-suit">
          <span>{t('leadSuit')}</span>
          <SuitBadge suit={leadSuit} size="sm" />
        </div>
      ) : null}

      <div className="joker-trick-grid">
        {state.currentTrick.map((play) => {
          const seat = seatByIndex(play.seatIndex);
          const isWinner = state.trickWinnerSeatIndex === play.seatIndex;

          return (
            <motion.div
              key={`${play.seatIndex}-${getJokerCardKey(play.card)}`}
              className={`joker-trick-slot ${isWinner ? 'is-winner' : ''}`}
              data-testid={`joker-trick-play-${play.seatIndex}`}
              initial={
                effectivelyReduced
                  ? false
                  : { opacity: 0, transform: 'translate3d(0, 10px, 0) scale(0.94)' }
              }
              animate={{ opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' }}
              transition={
                effectivelyReduced
                  ? { duration: 0 }
                  : { duration: trickEntryDuration, ease: EASE_OUT }
              }
            >
              <TrickCard card={play.card} trumpSuit={state.trumpSuit} size="sm" />
              <span className="joker-trick-owner">{seat?.name ?? `Seat ${play.seatIndex}`}</span>
              {play.card.isJoker && play.declaration ? (
                <span className="joker-declare-pill" data-testid="joker-declaration-pill">
                  {play.declaration.mode === 'High' ? t('jokerHigh') : t('jokerLow')}
                  {play.declaration.suit ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <SuitBadge suit={play.declaration.suit} showLabel={false} size="sm" />
                    </>
                  ) : null}
                </span>
              ) : null}
            </motion.div>
          );
        })}
      </div>
    </div>
  );

  // Portalled to <body>: the tilted felt is a transformed ancestor, which would otherwise
  // become the containing block for this fixed dialog.
  const declarationDialog = createPortal(
    <AnimatePresence>
      {declaringCard ? (
        <motion.div
          key="joker-declare"
          className="joker-declare-root"
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.18 }}
        >
          <motion.div
            role="dialog"
            aria-label={t('jokerDeclareTitle')}
            aria-modal="true"
            data-testid="joker-declare-dialog"
            className="joker-declare-panel"
            initial={reduceMotion ? false : { opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
          >
            <h2 className="joker-declare-title">{t('jokerDeclareTitle')}</h2>

            <div className="joker-declare-group">
              <div className="joker-declare-options">
                <button
                  type="button"
                  className={`joker-declare-option ${
                    declarationMode === 'High' ? 'is-selected' : ''
                  }`}
                  aria-pressed={declarationMode === 'High'}
                  onClick={() => setDeclarationMode('High')}
                >
                  {t('jokerHigh')}
                </button>
                <button
                  type="button"
                  className={`joker-declare-option ${
                    declarationMode === 'Low' ? 'is-selected' : ''
                  }`}
                  aria-pressed={declarationMode === 'Low'}
                  onClick={() => setDeclarationMode('Low')}
                >
                  {t('jokerLow')}
                </button>
              </div>
            </div>

            {isLeading ? (
              <div className="joker-declare-group">
                <span className="joker-declare-label">{t('jokerChooseSuit')}</span>
                <div className="joker-declare-options">
                  {DECLARATION_SUITS.map((suit) => (
                    <button
                      key={suit}
                      type="button"
                      className={`joker-declare-option ${
                        declarationSuit === suit ? 'is-selected' : ''
                      }`}
                      aria-pressed={declarationSuit === suit}
                      onClick={() => setDeclarationSuit(suit)}
                      data-testid={`joker-declare-suit-${suit.toLowerCase()}`}
                    >
                      <SuitBadge suit={suit} size="sm" />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="joker-declare-actions">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setDeclaringCard(null)}
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={confirmDeclaration}
                data-testid="joker-declare-confirm"
              >
                {t('confirmPlay')}
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );

  // Portalled to <body> for the same reason as the declaration dialog.
  const roundResults = createPortal(
    <AnimatePresence>
      {state.phase === 'RoundComplete' ? (
        <motion.div
          key="joker-round-results"
          className="results-overlay"
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.2 }}
        >
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 26 }}
          >
            <ResultsPanel
              testId="joker-round-results"
              title={
                roundWinner
                  ? `${roundWinner.name} — ${t('roundComplete')}`
                  : t('roundComplete')
              }
              subtitle={`${t('round')} ${state.roundNumber} · ${state.cardsDealt} cards`}
              rows={roundResultRows}
              summaryItems={[
                { label: t('trump'), value: state.trumpSuit },
                { label: t('total'), value: totals[state.viewerSeatIndex] ?? 0 },
              ]}
              primaryLabel={t('nextRound')}
              onPrimary={() => {
                setSelectedKeys([]);
                dispatch({ type: 'RESET_PREVIEW' });
              }}
              secondaryLabel={t('backToLobby')}
              onSecondary={onLeave}
              won={
                roundWinner ? roundWinner.key === state.viewerSeatIndex : null
              }
            />
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );

  const actionControls = (
    <>
      <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-end">
        {state.phase === 'TrickComplete' ? (
          <button
            type="button"
            className="btn-primary"
            onClick={() => dispatch({ type: 'NEXT_TRICK' })}
            data-testid="joker-next-trick"
          >
            {t('nextTrick')}
          </button>
        ) : state.phase === 'RoundComplete' ? (
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setSelectedKeys([]);
              dispatch({ type: 'RESET_PREVIEW' });
            }}
            data-testid="joker-next-round"
          >
            {t('nextRound')}
          </button>
        ) : (
          <button
            type="button"
            className="btn-primary"
            disabled={!canPlaySelected}
            onClick={() => selectedCard && playCard(selectedCard)}
          >
            {t('playSelected')}
          </button>
        )}

        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            setSelectedKeys([]);
            setDeclaringCard(null);
            dispatch({ type: 'RESET_PREVIEW' });
          }}
          data-testid="joker-reset-preview"
        >
          {t('resetPreview')}
        </button>
      </div>

      <p className="joker-hint">
        {state.phase === 'Bidding'
          ? t('biddingTitle')
          : state.phase === 'TrickComplete'
            ? t('trickComplete')
            : state.phase === 'RoundComplete'
              ? t('roundComplete')
              : t('dragOrTapHint')}
      </p>
    </>
  );

  return (
    <div data-testid="joker-table">
      <TableShell
        title={t('joker')}
        modeLabel="Classic · 4 Players"
        roundLabel={`${t('round')} ${state.roundNumber} / ${state.totalRounds}`}
        trumpSuit={state.trumpSuit}
        statusState={statusState}
        statusLabel={statusLabel}
        onLeave={onLeave}
        hudRight={
          <span className="flex items-center gap-1.5" data-testid="joker-trick-indicator">
            <span className="hidden sm:inline">{t('taken')}</span>
            <span className="table-shell-hud-value">
              {viewerSeat ? viewerSeat.taken : 0}/{state.cardsDealt}
            </span>
          </span>
        }
        extraTopActions={
          <button
            type="button"
            className="table-shell-icon-btn"
            onClick={() => setScoreSheetOpen(true)}
            aria-label={t('scoreSheet')}
            data-testid="joker-scoresheet-toggle"
          >
            <span aria-hidden="true">≡</span>
          </button>
        }
        topSeat={renderSeat(seatByIndex(2), 'top', true)}
        leftSeat={renderSeat(seatByIndex(1), 'left', true)}
        rightSeat={renderSeat(seatByIndex(3), 'right', true)}
        feltContent={
          <div className="joker-felt-center">
            {state.phase === 'Bidding' ? biddingPanel : trickCenter}
          </div>
        }
        viewerSeat={renderSeat(viewerSeat, 'bottom', false)}
        handContent={
          <PlayerHandFan
            cards={state.hand}
            selectedKeys={selectedKeys}
            playableKeys={playableKeys}
            getCardKey={getJokerCardKey}
            trumpSuit={state.trumpSuit}
            disabled={!isMyTurn}
            onToggleCard={(card) => {
              playSound('select');
              toggleSelection(getJokerCardKey(card));
            }}
            onPlayCard={playCard}
            ariaLabel="Your hand"
          />
        }
        actionControls={actionControls}
      />

      {/* Both dialogs portal to <body>, so they live outside the tilted felt. */}
      {declarationDialog}
      {roundResults}
      <JokerScoreSheet
        isOpen={isScoreSheetOpen}
        onClose={() => setScoreSheetOpen(false)}
        state={state}
      />
    </div>
  );
}
