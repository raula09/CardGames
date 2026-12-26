/**
 * @file Deterministic preview state for the Georgian Joker table.
 *
 * This is a client-side showcase state machine for the lobby "Preview Table" flow. It is
 * deliberately pure (no timers, no I/O, no randomness) so the UI can be exercised in tests
 * and so the real server engine stays the only authority on live play.
 */

/** @typedef {'Spades' | 'Hearts' | 'Diamonds' | 'Clubs'} Suit */
/** @typedef {'Six' | 'Seven' | 'Eight' | 'Nine' | 'Ten' | 'Jack' | 'Queen' | 'King' | 'Ace'} Rank */
/** @typedef {{ suit: Suit, rank: Rank }} StandardCard */
/** @typedef {{ isJoker: true, jokerColor: 'Red' | 'Black', id: string }} JokerCard */
/** @typedef {StandardCard | JokerCard} JokerTableCard */
/** @typedef {{ mode: 'High' | 'Low', suit?: Suit }} JokerDeclaration */
/** @typedef {'Bidding' | 'Playing' | 'TrickComplete' | 'RoundComplete'} JokerPhase */

/** Georgian 36-card deck ranks, low to high. */
export const JOKER_RANKS = /** @type {Rank[]} */ ([
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Jack',
  'Queen',
  'King',
  'Ace',
]);

/** Suit order used when building the deterministic deck. */
export const JOKER_SUITS = /** @type {Suit[]} */ (['Spades', 'Hearts', 'Diamonds', 'Clubs']);

/** Points awarded per fulfilled bid trick. */
export const BID_TRICK_VALUE = 10;

/** Classic Georgian Khishti penalty for missing a bid. */
export const KHISHTI_PENALTY = -200;

/** Premia bonus for taking every trick in a round. */
export const PREMIA_BONUS = 50;

/** Seat names for the four-handed preview table. */
const SEAT_NAMES = ['You', 'Nino', 'Giorgi', 'Levan'];

/**
 * Stable identity for any card in the preview, matching `PlayerHandFan`'s default resolver.
 *
 * @param {JokerTableCard} card Card to key.
 * @returns {string} e.g. `Hearts:Ace` or `joker:Red:0`.
 */
export function getJokerCardKey(card) {
  if (card?.isJoker) {
    return `joker:${card.jokerColor}:${card.id ?? '0'}`;
  }

  return `${card?.suit}:${card?.rank}`;
}

/**
 * Builds the deterministic 36-card Georgian deck plus the two Jokers.
 *
 * @returns {JokerTableCard[]} Deck in a fixed order.
 */
function buildDeck() {
  /** @type {JokerTableCard[]} */
  const deck = [];

  for (const suit of JOKER_SUITS) {
    for (const rank of JOKER_RANKS) {
      deck.push({ suit, rank });
    }
  }

  return deck;
}

/**
 * Numeric strength of a rank inside the Georgian deck (`Six` = 0 … `Ace` = 8).
 *
 * @param {string} rank Rank name.
 * @returns {number} Rank index, or `-1` when unknown.
 */
function rankStrength(rank) {
  return JOKER_RANKS.indexOf(/** @type {Rank} */ (rank));
}

/**
 * Computes the bid the current dealer may not make: the value that would make the total of
 * all bids equal the number of cards dealt.
 *
 * @param {number} cardsDealt Cards dealt this round.
 * @param {number} totalOtherBids Sum of every other player's bid.
 * @returns {number | null} The blocked bid, or `null` when nothing is blocked.
 */
export function getDisallowedBid(cardsDealt, totalOtherBids) {
  const blocked = cardsDealt - totalOtherBids;

  return blocked >= 0 && blocked <= cardsDealt ? blocked : null;
}

/**
 * Effective suit of a play, used for following and for trick resolution.
 *
 * @param {{ card: JokerTableCard, declaration?: JokerDeclaration | null }} play Play entry.
 * @param {Suit | null} leadSuit Suit that led the trick.
 * @returns {Suit | null} Effective suit.
 */
function effectiveSuit(play, leadSuit) {
  if (play.card.isJoker) {
    return play.declaration?.suit ?? leadSuit ?? null;
  }

  return /** @type {StandardCard} */ (play.card).suit;
}

/**
 * Scores a single completed trick and returns the winning seat index.
 *
 * Jokers are absolute: a `High` declaration takes the trick, a `Low` declaration always
 * loses it. Otherwise trump beats the lead suit, which beats every discard.
 *
 * @param {Array<{ seatIndex: number, card: JokerTableCard, declaration?: JokerDeclaration | null }>} plays Plays in order.
 * @param {Suit} trumpSuit Trump suit for the round.
 * @returns {number} Winning seat index.
 */
export function getTrickWinnerSeatIndex(plays, trumpSuit) {
  if (plays.length === 0) {
    return -1;
  }

  const leadSuit = effectiveSuit(plays[0], null);
  let bestSeat = plays[0].seatIndex;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const play of plays) {
    const suit = effectiveSuit(play, leadSuit);
    let score;

    if (play.card.isJoker) {
      score = play.declaration?.mode === 'Low' ? -1000 : 1000;
    } else if (suit === trumpSuit) {
      score = 100 + rankStrength(/** @type {StandardCard} */ (play.card).rank);
    } else if (suit === leadSuit) {
      score = rankStrength(/** @type {StandardCard} */ (play.card).rank);
    } else {
      score = -500;
    }

    if (score > bestScore) {
      bestScore = score;
      bestSeat = play.seatIndex;
    }
  }

  return bestSeat;
}

/**
 * Cards the viewer may legally play right now.
 *
 * Jokers are always playable. Otherwise the viewer must follow the lead suit when holding it.
 *
 * @param {ReturnType<typeof createInitialJokerState>} state Preview state.
 * @returns {JokerTableCard[]} Playable cards (empty when it is not the viewer's turn).
 */
export function getLegalJokerCards(state) {
  if (state.phase !== 'Playing' || state.activeSeatIndex !== state.viewerSeatIndex) {
    return [];
  }

  const leadPlay = state.currentTrick[0];

  if (!leadPlay) {
    return state.hand;
  }

  const leadSuit = effectiveSuit(leadPlay, null);
  const followers = state.hand.filter(
    (card) => card.isJoker || /** @type {StandardCard} */ (card).suit === leadSuit,
  );

  return followers.length > 0 ? followers : state.hand;
}

/**
 * Deterministic bot choice: follow suit with the lowest card when possible, otherwise throw
 * away the lowest non-trump, and only fall back to a trump (or the Joker) when forced.
 *
 * @param {JokerTableCard[]} hand Bot hand.
 * @param {Suit | null} leadSuit Suit that led the trick.
 * @param {Suit} trumpSuit Trump suit.
 * @returns {JokerTableCard | null} Card to play, or `null` for an empty hand.
 */
function pickBotCard(hand, leadSuit, trumpSuit) {
  if (hand.length === 0) {
    return null;
  }

  const standards = hand.filter((card) => !card.isJoker);
  const sorted = [...standards].sort((a, b) => {
    const left = /** @type {StandardCard} */ (a);
    const right = /** @type {StandardCard} */ (b);

    return rankStrength(left.rank) - rankStrength(right.rank);
  });

  if (leadSuit) {
    const followers = sorted.filter((card) => /** @type {StandardCard} */ (card).suit === leadSuit);

    if (followers.length > 0) {
      return followers[0];
    }
  }

  const offSuit = sorted.filter((card) => /** @type {StandardCard} */ (card).suit !== trumpSuit);

  if (offSuit.length > 0) {
    return offSuit[0];
  }

  return sorted[0] ?? hand[0];
}

/**
 * Applies the Georgian Joker scoring rule for one player's round.
 *
 * @param {number} bid Bid placed.
 * @param {number} taken Tricks taken.
 * @param {number} cardsDealt Cards dealt this round.
 * @returns {{ points: number, khishti: boolean, premia: boolean }} Round result.
 */
export function scoreJokerRound(bid, taken, cardsDealt) {
  if (taken < bid) {
    return { points: KHISHTI_PENALTY, khishti: true, premia: false };
  }

  const premia = bid === cardsDealt && taken === cardsDealt;

  return {
    points: bid * BID_TRICK_VALUE + (premia ? PREMIA_BONUS : 0),
    khishti: false,
    premia,
  };
}

/**
 * @typedef {Object} JokerScoreEntry
 * @property {number} seatIndex Seat index.
 * @property {number} bid Bid placed.
 * @property {number} taken Tricks taken.
 * @property {number} points Points earned (or lost).
 * @property {boolean} khishti Whether the bid was missed.
 * @property {boolean} premia Whether the all-tricks bonus applied.
 */

/**
 * @typedef {Object} JokerScoreRow
 * @property {number} round Round number.
 * @property {number} cardsDealt Cards dealt that round.
 * @property {JokerScoreEntry[]} entries Per-seat results.
 */

/**
 * Builds the pre-populated score sheet for rounds 1–4 of the preview match.
 *
 * Round 1 is the classic one-card round where the dealer restriction forces every bid to
 * zero; rounds 2–4 carry a Khishti on Giorgi, a Khishti on Levan and a Premia on Nino.
 *
 * @returns {JokerScoreRow[]} Completed rounds.
 */
function buildScoreSheet() {
  /** @type {Array<{ round: number, cardsDealt: number, bids: number[], taken: number[] }>} */
  const rounds = [
    { round: 1, cardsDealt: 1, bids: [0, 0, 0, 0], taken: [1, 0, 0, 0] },
    { round: 2, cardsDealt: 2, bids: [1, 1, 1, 0], taken: [1, 1, 0, 0] },
    { round: 3, cardsDealt: 3, bids: [0, 1, 1, 0], taken: [1, 1, 1, 0] },
    { round: 4, cardsDealt: 4, bids: [0, 4, 0, 1], taken: [0, 4, 0, 0] },
  ];

  return rounds.map(({ round, cardsDealt, bids, taken }) => ({
    round,
    cardsDealt,
    entries: bids.map((bid, seatIndex) => ({
      seatIndex,
      bid,
      taken: taken[seatIndex],
      ...scoreJokerRound(bid, taken[seatIndex], cardsDealt),
    })),
  }));
}

/**
 * Running totals per seat across the completed rounds.
 *
 * @param {JokerScoreRow[]} scoreSheet Completed rounds.
 * @returns {number[]} Points per seat index.
 */
export function getJokerTotals(scoreSheet) {
  const totals = [0, 0, 0, 0];

  for (const row of scoreSheet) {
    for (const entry of row.entries) {
      totals[entry.seatIndex] = (totals[entry.seatIndex] ?? 0) + entry.points;
    }
  }

  return totals;
}

/**
 * Creates the initial preview state: round 5, five cards each, viewer is the dealer, the
 * three bots have already bid 1 each (so bidding 2 is blocked), and the viewer holds the
 * Red Joker plus two trumps.
 *
 * @returns {object} Fresh preview state.
 */
export function createInitialJokerState() {
  const viewerHand = /** @type {JokerTableCard[]} */ ([
    { suit: 'Hearts', rank: 'Ace' },
    { suit: 'Hearts', rank: 'King' },
    { suit: 'Spades', rank: 'Ten' },
    { suit: 'Clubs', rank: 'Nine' },
    { isJoker: true, jokerColor: 'Red', id: '0' },
  ]);

  const used = new Set(viewerHand.map(getJokerCardKey));
  const rest = buildDeck().filter((card) => !used.has(getJokerCardKey(card)));

  /** @type {Record<number, JokerTableCard[]>} */
  const botHands = {
    1: rest.slice(0, 5),
    2: rest.slice(5, 10),
    3: rest.slice(10, 15),
  };

  const cardsDealt = 5;
  const bids = [null, 1, 1, 1];
  const totalOtherBids = 3;

  return {
    phase: /** @type {JokerPhase} */ ('Bidding'),
    roundNumber: 5,
    totalRounds: 24,
    cardsDealt,
    trumpSuit: /** @type {Suit} */ ('Hearts'),
    dealerSeatIndex: 0,
    viewerSeatIndex: 0,
    activeSeatIndex: 0,
    leadSeatIndex: 0,
    trickNumber: 1,
    trickWinnerSeatIndex: null,
    seats: SEAT_NAMES.map((name, seatIndex) => ({
      seatIndex,
      name,
      isBot: seatIndex !== 0,
      bid: bids[seatIndex],
      taken: 0,
    })),
    hand: viewerHand,
    botHands,
    handCountsBySeat: { 0: 5, 1: 5, 2: 5, 3: 5 },
    currentTrick: /** @type {Array<{ seatIndex: number, card: JokerTableCard, declaration: JokerDeclaration | null }>} */ ([]),
    scoreSheet: buildScoreSheet(),
    disallowedBid: getDisallowedBid(cardsDealt, totalOtherBids),
    lastTrickWinnerSeatIndex: null,
  };
}

/**
 * Plays deterministic bot cards until the trick is full or it is the viewer's turn.
 *
 * @param {object} state Preview state (mutated copy).
 * @returns {object} Updated state.
 */
function fillTrickWithBots(state) {
  const players = state.seats.length;
  let next = state;

  while (next.currentTrick.length < players) {
    const seatIndex = (next.leadSeatIndex + next.currentTrick.length) % players;

    if (seatIndex === next.viewerSeatIndex) {
      next.activeSeatIndex = seatIndex;
      return next;
    }

    const hand = next.botHands[seatIndex] ?? [];
    const leadSuit = next.currentTrick[0] ? effectiveSuit(next.currentTrick[0], null) : null;
    const card = pickBotCard(hand, leadSuit, next.trumpSuit);

    if (!card) {
      return next;
    }

    next = {
      ...next,
      botHands: { ...next.botHands, [seatIndex]: hand.filter((c) => c !== card) },
      handCountsBySeat: {
        ...next.handCountsBySeat,
        [seatIndex]: (next.handCountsBySeat[seatIndex] ?? 1) - 1,
      },
      currentTrick: [...next.currentTrick, { seatIndex, card, declaration: null }],
    };
  }

  return next;
}

/**
 * Resolves a full trick: marks the winner, records the taken trick and moves the phase to
 * `TrickComplete` (or `RoundComplete` when every hand is empty).
 *
 * @param {object} state Preview state with a full `currentTrick`.
 * @returns {object} Updated state.
 */
function completeTrick(state) {
  const winnerSeatIndex = getTrickWinnerSeatIndex(state.currentTrick, state.trumpSuit);
  const seats = state.seats.map((seat) =>
    seat.seatIndex === winnerSeatIndex ? { ...seat, taken: seat.taken + 1 } : seat,
  );
  const handsEmpty = Object.values(state.handCountsBySeat).every((count) => count === 0);

  return {
    ...state,
    seats,
    trickWinnerSeatIndex: winnerSeatIndex,
    lastTrickWinnerSeatIndex: winnerSeatIndex,
    activeSeatIndex: null,
    phase: /** @type {JokerPhase} */ (handsEmpty ? 'RoundComplete' : 'TrickComplete'),
  };
}

/**
 * Applies the viewer's bid and starts play. The viewer always leads trick 1 so the hand is
 * immediately interactive after bidding.
 *
 * @param {object} state Preview state.
 * @param {number} bid Bid value.
 * @returns {object} Updated state.
 */
function submitBid(state, bid) {
  const value = Number(bid);

  if (
    state.phase !== 'Bidding' ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > state.cardsDealt ||
    value === state.disallowedBid
  ) {
    return state;
  }

  return {
    ...state,
    phase: /** @type {JokerPhase} */ ('Playing'),
    seats: state.seats.map((seat) =>
      seat.seatIndex === state.viewerSeatIndex ? { ...seat, bid: value } : seat,
    ),
    activeSeatIndex: state.viewerSeatIndex,
    leadSeatIndex: state.viewerSeatIndex,
    currentTrick: [],
  };
}

/**
 * Plays a card for the viewer, then resolves the remaining bot responses deterministically.
 *
 * @param {object} state Preview state.
 * @param {{ card: JokerTableCard, declaration?: JokerDeclaration | null }} action Play action.
 * @returns {object} Updated state.
 */
function playCard(state, action) {
  const card = action?.card;

  if (state.phase !== 'Playing' || !card || state.activeSeatIndex !== state.viewerSeatIndex) {
    return state;
  }

  const legal = getLegalJokerCards(state);
  const isLegal = legal.some((candidate) => getJokerCardKey(candidate) === getJokerCardKey(card));

  if (!isLegal) {
    return state;
  }

  const declaration = card.isJoker
    ? {
        mode: action.declaration?.mode === 'Low' ? 'Low' : 'High',
        suit: action.declaration?.suit ?? state.currentTrick[0]?.card?.suit ?? state.trumpSuit,
      }
    : null;

  const withViewerPlay = {
    ...state,
    hand: state.hand.filter((c) => getJokerCardKey(c) !== getJokerCardKey(card)),
    handCountsBySeat: {
      ...state.handCountsBySeat,
      [state.viewerSeatIndex]: (state.handCountsBySeat[state.viewerSeatIndex] ?? 1) - 1,
    },
    currentTrick: [...state.currentTrick, { seatIndex: state.viewerSeatIndex, card, declaration }],
    activeSeatIndex: null,
  };

  const filled = fillTrickWithBots(withViewerPlay);

  if (filled.currentTrick.length === filled.seats.length) {
    return completeTrick(filled);
  }

  return filled;
}

/**
 * Clears the felt and starts the next trick with the previous winner leading.
 *
 * @param {object} state Preview state in `TrickComplete`.
 * @returns {object} Updated state.
 */
function nextTrick(state) {
  if (state.phase !== 'TrickComplete' || state.trickWinnerSeatIndex == null) {
    return state;
  }

  const leadSeatIndex = state.trickWinnerSeatIndex;
  const started = {
    ...state,
    phase: /** @type {JokerPhase} */ ('Playing'),
    currentTrick: [],
    trickNumber: state.trickNumber + 1,
    trickWinnerSeatIndex: null,
    leadSeatIndex,
    activeSeatIndex: leadSeatIndex,
  };

  const filled = fillTrickWithBots(started);

  if (filled.currentTrick.length === filled.seats.length) {
    return completeTrick(filled);
  }

  return filled;
}

/**
 * Reducer for the Georgian Joker preview table.
 *
 * Supported actions: `SUBMIT_BID` (`{ bid }`), `PLAY_CARD` (`{ card, declaration }`),
 * `NEXT_TRICK` and `RESET_PREVIEW`.
 *
 * @param {object} state Current preview state.
 * @param {{ type: string, bid?: number, card?: JokerTableCard, declaration?: JokerDeclaration | null }} action Action to apply.
 * @returns {object} Next state.
 */
export function jokerReducer(state, action) {
  switch (action?.type) {
    case 'SUBMIT_BID':
      return submitBid(state, action.bid ?? 0);
    case 'PLAY_CARD':
      return playCard(state, action);
    case 'NEXT_TRICK':
      return nextTrick(state);
    case 'RESET_PREVIEW':
      return createInitialJokerState();
    default:
      return state;
  }
}

/**
 * Live score-sheet rows: the completed rounds plus the round in progress.
 *
 * @param {object} state Preview state.
 * @returns {JokerScoreRow[]} Rows to render.
 */
export function getJokerScoreRows(state) {
  const isRoundScored = state.phase === 'RoundComplete';

  const activeRow = {
    round: state.roundNumber,
    cardsDealt: state.cardsDealt,
    entries: state.seats.map((seat) => {
      const scored =
        isRoundScored && seat.bid != null
          ? scoreJokerRound(seat.bid, seat.taken, state.cardsDealt)
          : { points: 0, khishti: false, premia: false };

      return {
        seatIndex: seat.seatIndex,
        bid: seat.bid ?? 0,
        taken: seat.taken,
        points: scored.points,
        khishti: scored.khishti,
        premia: scored.premia,
        pending: seat.bid == null,
      };
    }),
  };

  return [...state.scoreSheet, /** @type {JokerScoreRow} */ (activeRow)];
}
