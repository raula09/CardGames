import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';

import {
  findMatchingPlayAction,
  getCardKey,
  hasLegalAction,
  useBuraTableStore,
} from '../../table/store/useBuraTableStore.js';
import BuraCard, { getSuitSymbol } from './BuraCard.jsx';
import useTrickPresentation from './useTrickPresentation.js';
import AnimatedNumber from '../../table/components/AnimatedNumber.jsx';
import DeckStack from '../../table/components/DeckStack.jsx';
import SeatPlate from '../../table/components/SeatPlate.jsx';
import {
  FlyCard,
  TableGeometryProvider,
  useTableAnchor,
} from '../../table/geometry/TableGeometry.jsx';
import { stableJitter } from '../../table/cards/cardModel.js';
import {
  DEAL_DURATION,
  DEAL_STAGGER,
  DEAL_START,
  DRAW_AFTER_TRICK,
  DRAW_STAGGER,
  EASE_OUT,
  PLAY_DURATION,
} from '../../table/motion/timing.js';

const END_REASON_LABELS = {
  DeclaredStopSuccess: 'Stop declared (31+ points)',
  DeclaredStopFailed: 'Failed Stop declaration (< 31 points)',
  BuraDeclared: 'Bura! (3 trumps)',
  DoubleDeclined: 'Double declined',
  DeckExhausted: 'All cards played',
};

/** Seat positions around the felt (viewer is always at the bottom), by number of other seats. */
const POSITIONS_BY_OTHER_COUNT = {
  1: ['top'],
  2: ['left', 'right'],
  3: ['left', 'top', 'right'],
};

/**
 * @param {object} publicView Server BuraPublicView payload.
 * @returns {string} Human-readable mode label.
 */
function getModeLabel(publicView) {
  if (publicView.isTeamMode) {
    return '2v2 Co-op';
  }

  const count = publicView.seats?.seats?.length ?? 2;

  return count === 3 ? '3-Player' : '1v1';
}

/**
 * Reads a seat-keyed dictionary safely across numeric/string keys.
 *
 * @param {Record<string, number> | undefined} map Dictionary keyed by seat index.
 * @param {number} seatIndex Seat index.
 * @returns {number} Value or 0.
 */
function readSeatValue(map, seatIndex) {
  if (!map) {
    return 0;
  }

  return map[seatIndex] ?? map[String(seatIndex)] ?? 0;
}

const MULTIPLIER_LABELS = {
  1: 'Normal',
  2: 'Davi',
  3: 'Se',
  4: 'Chari',
  5: 'Fanji',
  6: 'Shashi',
};

/**
 * Formats a stake/round multiplier into its traditional Bura call name.
 *
 * @param {number | null | undefined} multiplier Multiplier value (1..6).
 * @returns {string} Call name, e.g. "Davi", "Se", or "7x".
 */
function getMultiplierLabel(multiplier) {
  const value = multiplier ?? 1;
  return MULTIPLIER_LABELS[value] ?? `${value}x`;
}

/**
 * @param {object} publicView Server BuraPublicView payload.
 * @param {number} viewerSeatIndex Viewer's seat index.
 * @param {Array<{ seatIndex: number, displayName: string, team?: string | null }>} seats Seats.
 * @returns {{ text: string, won: boolean | null }} Result headline and whether the viewer won.
 */
function getOutcome(publicView, viewerSeatIndex, seats) {
  const isMatch = (publicView.targetMatchScore ?? 1) > 1;
  const scope = isMatch ? 'match' : 'hand';

  if (publicView.isDraw) {
    return { text: isMatch ? 'Round ended in a draw!' : 'Hand ended in a draw!', won: null };
  }

  if (publicView.isTeamMode && publicView.winningTeam) {
    const viewerSeat = seats.find((s) => s.seatIndex === viewerSeatIndex);
    const won = viewerSeat?.team === publicView.winningTeam;
    return {
      text: won
        ? `Your team (${publicView.winningTeam}) wins the ${scope}!`
        : `${publicView.winningTeam} wins the ${scope}!`,
      won,
    };
  }

  const winner = seats.find((s) => s.seatIndex === publicView.winningSeatIndex);

  if (!winner) {
    return { text: isMatch ? 'Match complete' : 'Hand complete', won: null };
  }

  const won = winner.seatIndex === viewerSeatIndex;
  return {
    text: won ? `You win the ${scope}!` : `${winner.displayName} wins the ${scope}!`,
    won,
  };
}

/**
 * Responsive, animated Bura table. All legal actions come strictly from `view.legalActions`
 * provided by the authoritative server engine; animations are presentation only.
 *
 * @returns {import('react').JSX.Element | null} The active Bura table screen.
 */
export default function BuraTable() {
  const view = useBuraTableStore((state) => state.view);

  if (!view || !view.publicView) {
    return null;
  }

  return (
    <MotionConfig reducedMotion="user">
      <TableGeometryProvider>
        <BuraTableScene key={view.tableId} view={view} />
      </TableGeometryProvider>
    </MotionConfig>
  );
}

/**
 * Opponent / partner seat with its face-down hand.
 *
 * @param {Object} props
 * @param {{ seatIndex: number, displayName: string, isBot?: boolean, team?: string | null }} props.seat Seat.
 * @param {string} props.position Felt position (`top` | `left` | `right`).
 * @param {boolean} props.isActive Seat is currently acting.
 * @param {boolean} props.isPartner Seat is the viewer's team-mate.
 * @param {'ally' | 'opponent' | 'neutral'} props.teamRole Team alignment for colour coding.
 * @param {boolean} props.showTeam Show the team tag.
 * @param {number} props.points Points to display.
 * @param {number} props.tricksWon Tricks won this hand.
 * @param {number} props.cardCount Face-down cards to render.
 * @param {(seatIndex: number, cardIndex: number) => number} props.getEntryDelay Entrance delay helper.
 * @returns {import('react').JSX.Element}
 */
function OpponentSeat({
  seat,
  position,
  isActive,
  isPartner,
  teamRole,
  showTeam,
  points,
  tricksWon,
  cardCount,
  getEntryDelay,
}) {
  const anchorRef = useTableAnchor(`seat-${seat.seatIndex}`);

  return (
    <div
      data-testid={`seat-panel-${seat.seatIndex}`}
      className={`table-seat table-seat-${position} ${isActive ? 'is-active' : ''}`}
    >
      <SeatPlate
        seat={seat}
        isActive={isActive}
        isPartner={isPartner}
        teamRole={teamRole}
        showTeam={showTeam}
        points={points}
        tricksWon={tricksWon}
        compact
      />
      <div ref={anchorRef} className="seat-cards">
        {Array.from({ length: cardCount }).map((_, idx) => {
          const center = idx - (cardCount - 1) / 2;
          return (
            <FlyCard
              key={idx}
              from="deck"
              delay={getEntryDelay(seat.seatIndex, idx)}
              duration={DEAL_DURATION}
              fromScale={1.5}
              fromRotate={-30}
              className="seat-card-slot"
            >
              <div style={{ rotate: `${center * 7}deg`, translate: `0 ${Math.abs(center) * 2}px` }}>
                <BuraCard faceDown size="xs" />
              </div>
            </FlyCard>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Animated trick area: plays fly in from their seat, the winner glows, and the completed trick
 * is swept to the winner after a short hold.
 *
 * @param {Object} props
 * @returns {import('react').JSX.Element}
 */
function TrickArea({ plays, trickNumber, winnerSeatIndex, resolving, seatName, positionOf, trumpSuit, isLive }) {
  return (
    <div className="trick-area" aria-label={isLive ? 'Current trick' : undefined}>
      <AnimatePresence>
        {plays.map((play, order) => {
          const key = `${trickNumber}-${play.seatIndex}`;
          const position = positionOf(play.seatIndex);
          const isWinner =
            winnerSeatIndex != null ? play.seatIndex === winnerSeatIndex : play.isCurrentlyWinning;
          const tilt = stableJitter(key) * 7;

          return (
            <FlyCard
              key={key}
              from={`seat-${play.seatIndex}`}
              exitTo={winnerSeatIndex != null ? `seat-${winnerSeatIndex}` : null}
              duration={PLAY_DURATION}
              fromRotate={tilt * 3}
              fromScale={position === 'bottom' ? 1.25 : 0.7}
              className={`trick-slot trick-slot-${position}`}
              style={{ zIndex: order + 1 }}
            >
              <div className="trick-cards" style={{ rotate: `${tilt}deg` }}>
                {play.cards.map((card, idx) => (
                  <div
                    key={getCardKey(card)}
                    className="trick-card"
                    style={{ rotate: `${(idx - (play.cards.length - 1) / 2) * 9}deg` }}
                  >
                    <BuraCard card={card} trumpSuit={trumpSuit} size="sm" winning={isWinner} />
                  </div>
                ))}
              </div>
              <div className={`trick-label ${isWinner ? 'is-winning' : ''}`}>
                {seatName(play.seatIndex)}
                {isWinner ? <span>{resolving ? ' · Takes' : ' · Winning'}</span> : null}
              </div>
            </FlyCard>
          );
        })}
      </AnimatePresence>

      <AnimatePresence>
        {resolving ? (
          <motion.div
            key={`result-${trickNumber}`}
            className="trick-result"
            initial={{ opacity: 0, y: 12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ duration: 0.3, ease: EASE_OUT, delay: 0.15 }}
          >
            {seatName(resolving.winnerSeatIndex)} takes <strong>+{resolving.points}</strong>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/**
 * Compact history chip showing the previous trick.
 *
 * @param {Object} props
 * @returns {import('react').JSX.Element}
 */
function LastTrickPanel({ trick, seatName, trumpSuit }) {
  const plays = trick.plays?.length > 0 ? trick.plays : null;

  return (
    <motion.div
      aria-label="Last completed trick"
      data-testid="bura-last-trick"
      className="last-trick"
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="text-[10px] font-medium text-white/70">
        Last trick #{trick.trickNumber}:{' '}
        <span className="font-semibold text-amber-200">{seatName(trick.winnerSeatIndex)}</span>{' '}
        won +{trick.points} pts
      </div>
      <div className="mt-1.5 flex items-center gap-1">
        {(plays ? plays.flatMap((p) => p.cards) : (trick.cards ?? [])).map((card) => (
          <BuraCard key={getCardKey(card)} card={card} trumpSuit={trumpSuit} size="xs" />
        ))}
      </div>
    </motion.div>
  );
}

/**
 * The full table scene for one table id.
 *
 * @param {{ view: object }} props
 * @returns {import('react').JSX.Element}
 */
function BuraTableScene({ view }) {
  const selectedCards = useBuraTableStore((state) => state.selectedCards);
  const isSubmitting = useBuraTableStore((state) => state.isSubmitting);
  const isCreating = useBuraTableStore((state) => state.isCreating);
  const error = useBuraTableStore((state) => state.error);
  const toggleCard = useBuraTableStore((state) => state.toggleCard);
  const clearSelection = useBuraTableStore((state) => state.clearSelection);
  const submitPlaySelected = useBuraTableStore((state) => state.submitPlaySelected);
  const submitSpecialAction = useBuraTableStore((state) => state.submitSpecialAction);
  const playAgain = useBuraTableStore((state) => state.playAgain);
  const leaveTable = useBuraTableStore((state) => state.leaveTable);

  const publicView = view.publicView;
  const viewerSeatIndex = view.viewerSeatIndex;
  const seats = useMemo(() => publicView.seats?.seats ?? [], [publicView.seats]);
  const seatCount = Math.max(seats.length, 2);
  const viewerSeat = seats.find((s) => s.seatIndex === viewerSeatIndex);
  const legalActions = view.legalActions ?? [];
  const completedTricks = publicView.completedTricks ?? [];
  const currentTrick = publicView.currentTrick ?? [];

  const handKey = `${view.tableId}:${publicView.handNumber}`;
  const resolving = useTrickPresentation(completedTricks, handKey);
  const viewerAnchorRef = useTableAnchor(`seat-${viewerSeatIndex}`);

  // The first render of each hand plays the full round-robin deal from the deck.
  const [dealtHandKey, setDealtHandKey] = useState(/** @type {string | null} */ (null));
  const isInitialDeal = dealtHandKey !== handKey;
  useEffect(() => {
    setDealtHandKey(handKey);
  }, [handKey]);

  // Transient summary banner whenever a new round begins in a multi-round match.
  const [dismissedRoundKey, setDismissedRoundKey] = useState(/** @type {string | null} */ (null));
  const showRoundSummary =
    publicView.handNumber > 1 &&
    Boolean(publicView.lastHandEndReason) &&
    publicView.phase !== 'GameOver' &&
    dismissedRoundKey !== handKey;

  useEffect(() => {
    if (!showRoundSummary) {
      return undefined;
    }

    const timer = setTimeout(() => setDismissedRoundKey(handKey), 3000);
    return () => clearTimeout(timer);
  }, [showRoundSummary, handKey]);

  const isGameOver = publicView.phase === 'GameOver';
  const isDoubleResponse = publicView.phase === 'DoubleResponse';
  const isMyTurn = publicView.activeSeatIndex === viewerSeatIndex && !isGameOver;

  const canPlaySelected = Boolean(findMatchingPlayAction(legalActions, selectedCards));
  const canDeclareBura = hasLegalAction(legalActions, 'DeclareBura');
  const canDeclareStop = hasLegalAction(legalActions, 'DeclareStop');
  const canOfferDouble = hasLegalAction(legalActions, 'OfferDouble');
  const canAcceptDouble = hasLegalAction(legalActions, 'AcceptDouble');
  const canDeclineDouble = hasLegalAction(legalActions, 'DeclineDouble');

  // Cards that appear in at least one server-provided legal play (pure lookup, no rules).
  const playableKeys = new Set(
    legalActions
      .filter((a) => a.kind === 'PlayCards')
      .flatMap((a) => [a.card1, a.card2, a.card3].filter(Boolean).map(getCardKey)),
  );

  const otherSeats = [];
  for (let offset = 1; offset < seats.length; offset += 1) {
    const idx = (viewerSeatIndex + offset) % seats.length;
    const seat = seats.find((s) => s.seatIndex === idx);
    if (seat) {
      otherSeats.push(seat);
    }
  }
  const positions = POSITIONS_BY_OTHER_COUNT[otherSeats.length] ?? ['left', 'top', 'right'];
  /** @param {number} seatIndex */
  const positionOf = (seatIndex) => {
    if (seatIndex === viewerSeatIndex) {
      return 'bottom';
    }
    const i = otherSeats.findIndex((s) => s.seatIndex === seatIndex);
    return positions[i] ?? 'top';
  };
  /** @param {number} seatIndex */
  const seatName = (seatIndex) =>
    seats.find((s) => s.seatIndex === seatIndex)?.displayName ?? `Seat ${seatIndex}`;

  /**
   * Entrance delay for a card arriving in a seat's hand: round-robin for the opening deal,
   * after the trick sweep for replacement draws (winner draws first), otherwise immediate.
   *
   * @param {number} seatIndex Receiving seat.
   * @param {number} cardIndex Card position in that hand.
   * @returns {number} Delay in seconds.
   */
  const getEntryDelay = (seatIndex, cardIndex) => {
    if (isInitialDeal) {
      const order = (seatIndex - viewerSeatIndex - 1 + seatCount) % seatCount;
      return DEAL_START + (cardIndex * seatCount + order) * DEAL_STAGGER;
    }
    if (resolving) {
      const order = (seatIndex - resolving.winnerSeatIndex + seatCount) % seatCount;
      return DRAW_AFTER_TRICK + order * DRAW_STAGGER;
    }
    return 0.05;
  };

  const tricksWonBySeat = completedTricks.reduce((acc, t) => {
    acc[t.winnerSeatIndex] = (acc[t.winnerSeatIndex] ?? 0) + 1;
    return acc;
  }, /** @type {Record<number, number>} */ ({}));

  const activeSeat = seats.find((s) => s.seatIndex === publicView.activeSeatIndex);
  const viewerPoints = publicView.isTeamMode
    ? (publicView.handPointsByTeam?.[viewerSeat?.team] ?? 0)
    : readSeatValue(publicView.handPointsBySeat, viewerSeatIndex);

  const trumpSymbol = getSuitSymbol(publicView.trumpSuit);
  const trumpIsRed = publicView.trumpSuit === 'Hearts' || publicView.trumpSuit === 'Diamonds';

  const lastCompletedTrick =
    completedTricks.length > 0 ? completedTricks[completedTricks.length - 1] : null;

  const showingLive = currentTrick.length > 0;
  const centerPlays = showingLive ? currentTrick : resolving ? (resolving.plays ?? []) : [];
  const centerTrickNumber = showingLive ? completedTricks.length + 1 : completedTricks.length;
  const centerWinner = !showingLive && resolving ? resolving.winnerSeatIndex : null;

  const turnStatusText = isGameOver
    ? 'Game Over'
    : isMyTurn
      ? isDoubleResponse
        ? 'Double offered — respond now'
        : publicView.phase === 'Follow' && publicView.requiredCardCount
          ? `Your turn — Follow with ${publicView.requiredCardCount} card${publicView.requiredCardCount > 1 ? 's' : ''}`
          : 'Your turn — Lead card(s)'
      : `Waiting for ${activeSeat?.displayName ?? 'player'}…`;

  const stakeMultiplier = publicView.stakeMultiplier ?? 1;
  const stakeMultiplierLabel = getMultiplierLabel(stakeMultiplier);
  const nextMultiplier = stakeMultiplier + 1;
  const nextMultiplierLabel = getMultiplierLabel(nextMultiplier);
  const pendingMultiplier = publicView.pendingDoubleMultiplier ?? nextMultiplier;
  const pendingMultiplierLabel = getMultiplierLabel(pendingMultiplier);
  const awardedRounds = publicView.lastHandAwardedRounds ?? 0;

  const previousRoundWinnerText = publicView.isDraw
    ? 'Draw'
    : publicView.isTeamMode && publicView.winningTeam
      ? `${publicView.winningTeam} won +${awardedRounds} round${awardedRounds === 1 ? '' : 's'}`
      : `${seatName(publicView.winningSeatIndex)} won +${awardedRounds} round${awardedRounds === 1 ? '' : 's'}`;

  const matchScoreSummary = publicView.isTeamMode
    ? `TeamA ${publicView.matchScoresByTeam?.TeamA ?? 0} – ${publicView.matchScoresByTeam?.TeamB ?? 0} TeamB`
    : seats
        .map((seat) => `${seat.displayName} ${readSeatValue(publicView.matchScoresBySeat, seat.seatIndex)}`)
        .join(' · ');

  const outcome = isGameOver ? getOutcome(publicView, viewerSeatIndex, seats) : null;
  const handDisabled = !isMyTurn || isDoubleResponse || isSubmitting;

  /** @param {{ suit: string, rank: string }} card */
  const quickPlay = (card) => {
    if (
      handDisabled ||
      (publicView.requiredCardCount && publicView.requiredCardCount > 1) ||
      !findMatchingPlayAction(legalActions, [card])
    ) {
      return;
    }
    submitPlaySelected([card]);
  };

  return (
    <div className="table-room h-dvh overflow-hidden text-slate-100">
      <div className="mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col gap-2 px-3 py-2 sm:gap-2.5 sm:px-5 sm:py-3">
        <header className="glass-bar shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-4">
          <div className="flex items-center gap-3">
            <button type="button" onClick={leaveTable} className="btn-ghost">
              <span aria-hidden="true">← </span>Back to Lobby
            </button>
            <div>
              <h1 className="font-display text-lg font-bold tracking-wide text-amber-100">
                Bura <span className="text-amber-300/70">·</span> {getModeLabel(publicView)}
              </h1>
              <p className="text-[11px] uppercase tracking-[0.18em] text-white/45">
                Round #{publicView.handNumber} · First to {publicView.targetMatchScore}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <div className="hud-chip tabular-nums" data-testid="bura-match-score">
              <span className="text-white/55">Match (to {publicView.targetMatchScore}):</span>
              <span className="font-semibold text-emerald-200">{matchScoreSummary}</span>
            </div>

            <div className="hud-chip tabular-nums">
              <span className="hud-coin" aria-hidden="true" />
              <span className="text-white/55">Stake:</span>
              <span className="font-semibold tabular-nums text-amber-200" data-testid="bura-stake">
                {publicView.currentStake} (
                {stakeMultiplier > 1
                  ? `${stakeMultiplierLabel} · ${stakeMultiplier}x`
                  : `${stakeMultiplier}x`}
                )
              </span>
            </div>

            <div className="hud-chip">
              <span className="text-white/55">Trump:</span>
              <span
                data-testid="bura-trump"
                className={`font-semibold ${trumpIsRed ? 'text-rose-300' : 'text-white'}`}
              >
                {trumpSymbol} {publicView.trumpSuit}
              </span>
            </div>

            <div className="hud-chip tabular-nums">
              <span className="text-white/55">Deck:</span>
              <span className="font-semibold tabular-nums text-white" data-testid="bura-deck-count">
                {publicView.deckRemainingCount}
              </span>
            </div>

            {publicView.isTeamMode && publicView.handPointsByTeam ? (
              <div data-testid="bura-team-scores" className="hud-chip tabular-nums">
                <span className="text-white/55">Teams:</span>
                <span
                  className={`font-semibold ${
                    viewerSeat?.team === 'TeamA' ? 'text-emerald-300' : 'text-amber-200/85'
                  }`}
                >
                  TeamA {publicView.handPointsByTeam.TeamA ?? 0}
                </span>
                <span className="text-white/30">·</span>
                <span
                  className={`font-semibold ${
                    viewerSeat?.team === 'TeamB' ? 'text-emerald-300' : 'text-amber-200/85'
                  }`}
                >
                  TeamB {publicView.handPointsByTeam.TeamB ?? 0}
                </span>
              </div>
            ) : null}
          </div>
        </header>

        <main className="table-rim relative min-h-0 flex-1">
          <div className="table-felt">
            <div className="felt-logo" aria-hidden="true">
              <span>{trumpSymbol}</span>
              CardArena
            </div>

            {otherSeats.map((seat, i) => {
              const isPartner = Boolean(
                publicView.isTeamMode && viewerSeat?.team && seat.team === viewerSeat.team,
              );
              return (
                <OpponentSeat
                  key={seat.seatIndex}
                  seat={seat}
                  position={positions[i] ?? 'top'}
                  isActive={publicView.activeSeatIndex === seat.seatIndex && !isGameOver}
                  isPartner={isPartner}
                  teamRole={
                    publicView.isTeamMode ? (isPartner ? 'ally' : 'opponent') : 'neutral'
                  }
                  showTeam={publicView.isTeamMode}
                  points={readSeatValue(publicView.handPointsBySeat, seat.seatIndex)}
                  tricksWon={tricksWonBySeat[seat.seatIndex] ?? 0}
                  cardCount={readSeatValue(publicView.handCountsBySeat, seat.seatIndex)}
                  getEntryDelay={getEntryDelay}
                />
              );
            })}

            <div className="deck-anchor">
              <DeckStack
                count={publicView.deckRemainingCount}
                trumpCard={publicView.visibleTrumpCard ?? null}
              />
            </div>

            {lastCompletedTrick && !resolving ? (
              <div className="last-trick-anchor">
                <LastTrickPanel
                  trick={lastCompletedTrick}
                  seatName={seatName}
                  trumpSuit={publicView.trumpSuit}
                />
              </div>
            ) : null}

            <TrickArea
              plays={centerPlays}
              trickNumber={centerTrickNumber}
              winnerSeatIndex={centerWinner}
              resolving={showingLive ? null : resolving}
              seatName={seatName}
              positionOf={positionOf}
              trumpSuit={publicView.trumpSuit}
              isLive={showingLive}
            />

            {centerPlays.length === 0 && !isGameOver && !isDoubleResponse ? (
              <div className="felt-hint">
                {publicView.phase === 'Lead' ? 'Waiting for lead card(s)' : 'No cards on table'}
              </div>
            ) : null}

            <AnimatePresence>
              {showRoundSummary ? (
                <motion.div
                  key={`round-summary-${handKey}`}
                  role="status"
                  data-testid="bura-round-summary"
                  className="pointer-events-auto absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full border border-amber-400/50 bg-slate-950/90 px-4 py-1.5 text-xs font-medium text-amber-100 shadow-lg"
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.25 }}
                >
                  Round #{publicView.handNumber - 1}: {previousRoundWinnerText} (
                  {END_REASON_LABELS[publicView.lastHandEndReason] ?? publicView.lastHandEndReason})
                </motion.div>
              ) : null}
            </AnimatePresence>

            <AnimatePresence>
              {isDoubleResponse && (canAcceptDouble || canDeclineDouble) ? (
                <motion.div
                  key="double"
                  role="region"
                  aria-label="Double offer"
                  className="felt-modal"
                  initial={{ opacity: 0, scale: 0.94, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                >
                  <div className="double-badge" aria-hidden="true">
                    ×{pendingMultiplier}
                  </div>
                  <p className="text-sm font-semibold text-amber-200">
                    {pendingMultiplierLabel} offered — worth {pendingMultiplier} rounds!
                  </p>
                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      disabled={!canAcceptDouble || isSubmitting}
                      onClick={() => submitSpecialAction('AcceptDouble')}
                      className="btn-gold"
                    >
                      Accept Double
                    </button>
                    <button
                      type="button"
                      disabled={!canDeclineDouble || isSubmitting}
                      onClick={() => submitSpecialAction('DeclineDouble')}
                      className="btn-danger"
                    >
                      Decline Double
                    </button>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        </main>

        <section aria-label="Your hand and actions" className="player-dock relative shrink-0">
          {error ? (
            <motion.div
              role="alert"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="absolute bottom-full left-1/2 z-30 mb-2 max-w-md -translate-x-1/2 rounded-lg border border-rose-500/50 bg-rose-950/90 px-3 py-2 text-sm text-rose-200 shadow-lg backdrop-blur-sm"
            >
              {error}
            </motion.div>
          ) : null}

          <div className="grid grid-cols-1 items-center gap-2 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 lg:flex-col lg:items-start lg:gap-1.5">
              {viewerSeat ? (
                <SeatPlate
                  seat={viewerSeat}
                  isActive={isMyTurn}
                  teamRole={publicView.isTeamMode ? 'ally' : 'neutral'}
                  showTeam={publicView.isTeamMode}
                  points={viewerPoints}
                  pointsLabel={publicView.isTeamMode ? 'team pts' : 'pts'}
                  tricksWon={tricksWonBySeat[viewerSeatIndex] ?? 0}
                  pointsTestId="bura-viewer-points"
                />
              ) : (
                <span data-testid="bura-viewer-points">{viewerPoints}</span>
              )}

              <motion.div
                key={turnStatusText}
                data-testid="bura-turn-status"
                className={`turn-banner ${isMyTurn ? 'is-mine' : ''}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
              >
                {turnStatusText}
              </motion.div>
            </div>

            <div ref={viewerAnchorRef} className="hand-fan justify-self-center" aria-label="Your hand">
              {view.hand.map((card, idx) => {
                const key = getCardKey(card);
                const selected = selectedCards.some((c) => getCardKey(c) === key);
                const center = idx - (view.hand.length - 1) / 2;
                const delay = getEntryDelay(viewerSeatIndex, idx);

                return (
                  <FlyCard
                    key={key}
                    from="deck"
                    delay={delay}
                    duration={DEAL_DURATION}
                    fromScale={0.7}
                    fromRotate={-20}
                    className="hand-slot"
                    style={{ zIndex: idx + 1 }}
                  >
                    <div
                      style={{
                        rotate: `${center * 4}deg`,
                        translate: `0 ${Math.abs(center) * Math.abs(center) * 3}px`,
                      }}
                    >
                      <BuraCard
                        card={card}
                        trumpSuit={publicView.trumpSuit}
                        selected={selected}
                        disabled={handDisabled}
                        dimmed={isMyTurn && !isDoubleResponse && !playableKeys.has(key)}
                        revealDelay={delay + DEAL_DURATION * 0.55}
                        onClick={() => toggleCard(card)}
                        onDoubleClick={() => quickPlay(card)}
                      />
                    </div>
                  </FlyCard>
                );
              })}
            </div>

            <div className="flex flex-col items-center gap-1.5 lg:items-end">
              <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-end">
                {publicView.requiredCardCount && isMyTurn && publicView.phase === 'Follow' ? (
                  <span className="w-full text-center text-xs font-medium text-amber-300 lg:text-right">
                    Select {publicView.requiredCardCount} card
                    {publicView.requiredCardCount > 1 ? 's' : ''} to follow
                  </span>
                ) : null}

                {selectedCards.length > 0 ? (
                  <button type="button" onClick={clearSelection} className="btn-ghost">
                    Clear
                  </button>
                ) : null}

                <button
                  type="button"
                  disabled={!canPlaySelected || isSubmitting}
                  onClick={() => submitPlaySelected()}
                  className={`btn-gold ${canPlaySelected && !isSubmitting ? 'is-ready' : ''}`}
                >
                  Play Selected
                </button>

                {canDeclareBura ? (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => submitSpecialAction('DeclareBura')}
                    className="btn-gold is-ready"
                  >
                    Declare Bura
                  </button>
                ) : null}

                <button
                  type="button"
                  disabled={!canDeclareStop || isSubmitting}
                  onClick={() => submitSpecialAction('DeclareStop')}
                  className="btn-outline-emerald"
                >
                  Stop (31+)
                </button>

                <button
                  type="button"
                  disabled={!canOfferDouble || isSubmitting}
                  onClick={() => submitSpecialAction('OfferDouble')}
                  className="btn-outline-amber"
                >
                  Offer {nextMultiplierLabel} ({nextMultiplier}x)
                </button>
              </div>

              <p className="hidden text-[11px] text-white/35 sm:block">
                Tip: double-click a card to play it instantly.
              </p>
            </div>
          </div>
        </section>
      </div>

      <AnimatePresence>
        {isGameOver && outcome ? (
          <motion.div
            key="game-over"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3, delay: 0.4 }}
          >
            <motion.div
              role="status"
              data-testid="bura-game-over"
              className={`result-card ${outcome.won ? 'is-win' : outcome.won === false ? 'is-loss' : ''}`}
              initial={{ opacity: 0, scale: 0.94, y: 24 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 22, delay: 0.5 }}
            >
              <div className="result-crest" aria-hidden="true">
                {outcome.won ? '♛' : outcome.won === false ? '♠' : '♦'}
              </div>
              <h2 className="font-display text-2xl font-bold text-amber-100">{outcome.text}</h2>
              <p className="text-sm text-white/70">
                {END_REASON_LABELS[publicView.lastHandEndReason] ??
                  publicView.lastHandEndReason ??
                  'Hand finished'}
              </p>
              <p className="text-xs uppercase tracking-[0.2em] text-white/45">
                Match score: <span className="text-emerald-200">{matchScoreSummary}</span>
              </p>
              <p className="text-xs uppercase tracking-[0.2em] text-white/45">
                Your points: <span className="text-amber-200">{viewerPoints}</span> · Stake{' '}
                <AnimatedNumber value={publicView.currentStake} className="text-amber-200" />
              </p>
              <div className="mt-2 flex flex-wrap justify-center gap-3">
                <button type="button" disabled={isCreating} onClick={playAgain} className="btn-gold is-ready">
                  Play Again
                </button>
                <button type="button" onClick={leaveTable} className="btn-ghost">
                  Back to Lobby
                </button>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
