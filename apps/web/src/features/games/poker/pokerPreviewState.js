/**
 * @file Deterministic preview state for the Texas Hold'em Poker table.
 *
 * This is a client-side showcase state machine for the lobby "Preview Table" flow. It is
 * deliberately pure (no timers, no I/O, no randomness) so the UI can be exercised in tests
 * and so the real server engine stays the only authority on live play.
 */

/** @typedef {'Spades' | 'Hearts' | 'Diamonds' | 'Clubs'} Suit */
/** @typedef {'Two' | 'Three' | 'Four' | 'Five' | 'Six' | 'Seven' | 'Eight' | 'Nine' | 'Ten' | 'Jack' | 'Queen' | 'King' | 'Ace'} Rank */
/** @typedef {{ suit: Suit, rank: Rank }} PokerCard */
/** @typedef {'Turn' | 'River' | 'Showdown'} PokerStreet */

/**
 * @typedef {Object} PokerSeat
 * @property {number} seatIndex Seat index (0 = viewer, 1..3 = opponents).
 * @property {string} name Display name.
 * @property {boolean} isBot Whether the seat is a bot.
 * @property {number} chips Remaining chip stack.
 * @property {number} streetBet Chips committed on the current street.
 * @property {PokerCard[]} holeCards Two private hole cards.
 * @property {boolean} isFolded Whether the seat has folded this hand.
 * @property {boolean} isAllIn Whether the seat is all-in.
 */

/**
 * @typedef {Object} PokerPot
 * @property {string} id Stable pot identifier.
 * @property {string} label Display label (e.g. `Main Pot`, `Side Pot 1`).
 * @property {number} amount Chips in the pot.
 * @property {number[]} eligibleSeatIndices Seats eligible to win this pot.
 */

/**
 * @typedef {Object} PokerHandEvaluation
 * @property {string} name Human-readable hand name (e.g. `Flush, Ace High`).
 * @property {number} rankValue Numeric strength for comparison.
 * @property {PokerCard[]} winningCards The five cards forming the best hand.
 */

/**
 * @typedef {Object} PokerState
 * @property {number} handNumber Hand counter.
 * @property {PokerStreet} street Current street.
 * @property {number} smallBlind Small blind amount.
 * @property {number} bigBlind Big blind amount.
 * @property {number} dealerSeatIndex Dealer button seat.
 * @property {number} smallBlindSeatIndex Small blind seat.
 * @property {number} bigBlindSeatIndex Big blind seat.
 * @property {number} viewerSeatIndex Viewer seat index (always 0).
 * @property {PokerSeat[]} seats All four seats in index order.
 * @property {PokerCard[]} board Dealt community cards (4 on Turn, 5 on River/Showdown).
 * @property {PokerCard | null} riverCard Card ready to deal on the River.
 * @property {PokerPot[]} pots Main pot plus any side pots.
 * @property {number} currentBet Highest street bet to match.
 * @property {number} toCall Chips the viewer must call.
 * @property {number} minRaiseTo Minimum legal raise-to total.
 * @property {number} maxRaiseTo Maximum legal raise-to total (all-in).
 * @property {number[]} winnerSeatIndices Winning seats at showdown.
 * @property {string | null} winningHandName Winning hand name at showdown.
 * @property {string[]} winningCardKeys Keys of the five winning cards.
 * @property {boolean} isFoldWin Whether the hand ended by fold.
 * @property {number} potAwarded Total chips awarded at showdown.
 */

/** Seat display names for the four-handed preview table. */
const SEAT_NAMES = ['You', 'Nino', 'Giorgi', 'Levan'];

/** Numeric rank values for standard 52-card evaluation. */
const RANK_VALUES = {
  Two: 2,
  Three: 3,
  Four: 4,
  Five: 5,
  Six: 6,
  Seven: 7,
  Eight: 8,
  Nine: 9,
  Ten: 10,
  Jack: 11,
  Queen: 12,
  King: 13,
  Ace: 14,
};

/** Singular rank names used in hand descriptions. */
const RANK_NAMES = {
  Two: 'Two',
  Three: 'Three',
  Four: 'Four',
  Five: 'Five',
  Six: 'Six',
  Seven: 'Seven',
  Eight: 'Eight',
  Nine: 'Nine',
  Ten: 'Ten',
  Jack: 'Jack',
  Queen: 'Queen',
  King: 'King',
  Ace: 'Ace',
};

/** Plural rank names used in hand descriptions. */
const RANK_PLURALS = {
  Two: 'Twos',
  Three: 'Threes',
  Four: 'Fours',
  Five: 'Fives',
  Six: 'Sixes',
  Seven: 'Sevens',
  Eight: 'Eights',
  Nine: 'Nines',
  Ten: 'Tens',
  Jack: 'Jacks',
  Queen: 'Queens',
  King: 'Kings',
  Ace: 'Aces',
};

/** Deterministic fresh hands used after the showcase hand completes. */
const FRESH_HAND_TEMPLATES = [
  {
    board: [
      { suit: 'Hearts', rank: 'King' },
      { suit: 'Diamonds', rank: 'Nine' },
      { suit: 'Clubs', rank: 'Four' },
      { suit: 'Hearts', rank: 'Two' },
    ],
    river: { suit: 'Clubs', rank: 'Seven' },
    hands: {
      0: [
        { suit: 'Hearts', rank: 'Ace' },
        { suit: 'Diamonds', rank: 'King' },
      ],
      1: [
        { suit: 'Clubs', rank: 'Queen' },
        { suit: 'Hearts', rank: 'Queen' },
      ],
      2: [
        { suit: 'Spades', rank: 'Jack' },
        { suit: 'Spades', rank: 'Ten' },
      ],
      3: [
        { suit: 'Diamonds', rank: 'Eight' },
        { suit: 'Clubs', rank: 'Eight' },
      ],
    },
  },
  {
    board: [
      { suit: 'Diamonds', rank: 'Jack' },
      { suit: 'Spades', rank: 'Eight' },
      { suit: 'Hearts', rank: 'Five' },
      { suit: 'Clubs', rank: 'Three' },
    ],
    river: { suit: 'Diamonds', rank: 'Nine' },
    hands: {
      0: [
        { suit: 'Clubs', rank: 'Ace' },
        { suit: 'Diamonds', rank: 'Ace' },
      ],
      1: [
        { suit: 'Spades', rank: 'King' },
        { suit: 'Spades', rank: 'Queen' },
      ],
      2: [
        { suit: 'Hearts', rank: 'Ten' },
        { suit: 'Diamonds', rank: 'Ten' },
      ],
      3: [
        { suit: 'Clubs', rank: 'Seven' },
        { suit: 'Clubs', rank: 'Six' },
      ],
    },
  },
  {
    board: [
      { suit: 'Hearts', rank: 'Ten' },
      { suit: 'Diamonds', rank: 'Six' },
      { suit: 'Spades', rank: 'Three' },
      { suit: 'Clubs', rank: 'Two' },
    ],
    river: { suit: 'Hearts', rank: 'Five' },
    hands: {
      0: [
        { suit: 'Clubs', rank: 'King' },
        { suit: 'Hearts', rank: 'King' },
      ],
      1: [
        { suit: 'Spades', rank: 'Ace' },
        { suit: 'Diamonds', rank: 'Jack' },
      ],
      2: [
        { suit: 'Clubs', rank: 'Queen' },
        { suit: 'Diamonds', rank: 'Queen' },
      ],
      3: [
        { suit: 'Spades', rank: 'Nine' },
        { suit: 'Hearts', rank: 'Nine' },
      ],
    },
  },
  {
    board: [
      { suit: 'Clubs', rank: 'Ten' },
      { suit: 'Hearts', rank: 'Six' },
      { suit: 'Diamonds', rank: 'Three' },
      { suit: 'Spades', rank: 'Two' },
    ],
    river: { suit: 'Clubs', rank: 'Five' },
    hands: {
      0: [
        { suit: 'Hearts', rank: 'Ace' },
        { suit: 'Spades', rank: 'Ace' },
      ],
      1: [
        { suit: 'Spades', rank: 'King' },
        { suit: 'Spades', rank: 'Queen' },
      ],
      2: [
        { suit: 'Hearts', rank: 'Jack' },
        { suit: 'Diamonds', rank: 'Jack' },
      ],
      3: [
        { suit: 'Clubs', rank: 'Nine' },
        { suit: 'Diamonds', rank: 'Nine' },
      ],
    },
  },
];

/**
 * Stable identity for any standard playing card.
 *
 * @param {PokerCard} card Card to key.
 * @returns {string} e.g. `Spades:Ace`.
 */
export function getCardKey(card) {
  return `${card.suit}:${card.rank}`;
}

/**
 * Generates every 5-card combination from a small card list.
 *
 * @param {PokerCard[]} cards Combined hole and board cards (5..7 cards).
 * @returns {PokerCard[][]} All 5-card combinations.
 */
function combinationsOfFive(cards) {
  const n = cards.length;
  /** @type {PokerCard[][]} */
  const result = [];

  for (let a = 0; a < n - 4; a += 1) {
    for (let b = a + 1; b < n - 3; b += 1) {
      for (let c = b + 1; c < n - 2; c += 1) {
        for (let d = c + 1; d < n - 1; d += 1) {
          for (let e = d + 1; e < n; e += 1) {
            result.push([cards[a], cards[b], cards[c], cards[d], cards[e]]);
          }
        }
      }
    }
  }

  return result;
}

/**
 * Encodes an ordered list of rank values into a single comparable tiebreaker integer.
 *
 * @param {number[]} ranks Rank values in priority order.
 * @returns {number} Base-15 encoded score.
 */
function encodeRanks(ranks) {
  return ranks.reduce((acc, rank) => acc * 15 + rank, 0);
}

/**
 * Evaluates exactly five cards and returns their category, tiebreak score and name.
 *
 * @param {PokerCard[]} cards Five cards.
 * @returns {PokerHandEvaluation} Evaluation for the five-card hand.
 */
function evaluateFiveCards(cards) {
  const ranked = cards
    .map((card) => ({ card, value: RANK_VALUES[card.rank] ?? 0 }))
    .sort((left, right) => right.value - left.value);
  const values = ranked.map((entry) => entry.value);
  const isFlush = cards.every((card) => card.suit === cards[0].suit);

  /** @type {Map<number, number>} */
  const counts = new Map();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  const entries = Array.from(counts.entries()).sort((left, right) => {
    if (right[1] !== left[1]) {
      return right[1] - left[1];
    }
    return right[0] - left[0];
  });

  const uniqueValues = Array.from(new Set(values)).sort((left, right) => right - left);
  let straightHigh = 0;
  if (uniqueValues.length === 5) {
    if (uniqueValues[0] - uniqueValues[4] === 4) {
      straightHigh = uniqueValues[0];
    } else if (
      uniqueValues[0] === 14 &&
      uniqueValues[1] === 5 &&
      uniqueValues[2] === 4 &&
      uniqueValues[3] === 3 &&
      uniqueValues[4] === 2
    ) {
      straightHigh = 5;
    }
  }

  const isStraight = straightHigh > 0;
  const isQuads = entries[0]?.[1] === 4;
  const isFullHouse = entries[0]?.[1] === 3 && entries[1]?.[1] === 2;
  const isTrips = entries[0]?.[1] === 3;
  const isTwoPair = entries[0]?.[1] === 2 && entries[1]?.[1] === 2;
  const isPair = entries[0]?.[1] === 2;

  const rankName = (value) => RANK_NAMES[Object.keys(RANK_VALUES).find((key) => RANK_VALUES[key] === value)] ?? String(value);
  const rankPlural = (value) => RANK_PLURALS[Object.keys(RANK_VALUES).find((key) => RANK_VALUES[key] === value)] ?? `${value}s`;

  if (isFlush && isStraight) {
    return {
      name: `Straight Flush, ${rankName(straightHigh)} High`,
      rankValue: 8_000_000 + straightHigh * 10_000,
      winningCards: cards,
    };
  }

  if (isQuads) {
    const quadRank = entries[0][0];
    const kicker = entries[1][0];
    return {
      name: `Four of a Kind, ${rankPlural(quadRank)}`,
      rankValue: 7_000_000 + quadRank * 100 + kicker,
      winningCards: cards,
    };
  }

  if (isFullHouse) {
    const tripRank = entries[0][0];
    const pairRank = entries[1][0];
    return {
      name: `Full House, ${rankPlural(tripRank)} full of ${rankPlural(pairRank)}`,
      rankValue: 6_000_000 + tripRank * 100 + pairRank,
      winningCards: cards,
    };
  }

  if (isFlush) {
    return {
      name: `Flush, ${rankName(values[0])} High`,
      rankValue: 5_000_000 + encodeRanks(values),
      winningCards: cards,
    };
  }

  if (isStraight) {
    return {
      name: `Straight, ${rankName(straightHigh)} High`,
      rankValue: 4_000_000 + straightHigh * 10_000,
      winningCards: cards,
    };
  }

  if (isTrips) {
    const tripRank = entries[0][0];
    const kickers = entries
      .slice(1)
      .map((entry) => entry[0])
      .sort((left, right) => right - left);
    return {
      name: `Three of a Kind, ${rankPlural(tripRank)}`,
      rankValue: 3_000_000 + tripRank * 10_000 + encodeRanks(kickers),
      winningCards: cards,
    };
  }

  if (isTwoPair) {
    const highPair = entries[0][0];
    const lowPair = entries[1][0];
    const kicker = entries[2][0];
    return {
      name: `Two Pair, ${rankPlural(highPair)} and ${rankPlural(lowPair)}`,
      rankValue: 2_000_000 + highPair * 10_000 + lowPair * 100 + kicker,
      winningCards: cards,
    };
  }

  if (isPair) {
    const pairRank = entries[0][0];
    const kickers = entries
      .slice(1)
      .map((entry) => entry[0])
      .sort((left, right) => right - left);
    return {
      name: `Pair of ${rankPlural(pairRank)}`,
      rankValue: 1_000_000 + pairRank * 10_000 + encodeRanks(kickers),
      winningCards: cards,
    };
  }

  return {
    name: `${rankName(values[0])} High`,
    rankValue: encodeRanks(values),
    winningCards: cards,
  };
}

/**
 * Evaluates the best five-card Texas Hold'em hand from hole cards and community cards.
 *
 * Supports High Card, Pair, Two Pair, Three of a Kind, Straight, Flush, Full House,
 * Four of a Kind and Straight Flush.
 *
 * @param {PokerCard[]} holeCards Two hole cards.
 * @param {PokerCard[]} boardCards Community cards (0..5 cards).
 * @returns {PokerHandEvaluation} Best hand evaluation.
 */
export function evaluateBestHand(holeCards, boardCards) {
  const allCards = [...(holeCards ?? []), ...(boardCards ?? [])];

  if (allCards.length < 5) {
    const sorted = [...allCards].sort(
      (left, right) => (RANK_VALUES[right.rank] ?? 0) - (RANK_VALUES[left.rank] ?? 0),
    );
    const high = sorted[0];

    return {
      name: high ? `${RANK_NAMES[high.rank] ?? high.rank} High` : 'High Card',
      rankValue: 0,
      winningCards: sorted,
    };
  }

  const combos = combinationsOfFive(allCards);
  let best = evaluateFiveCards(combos[0]);

  for (let i = 1; i < combos.length; i += 1) {
    const candidate = evaluateFiveCards(combos[i]);
    if (candidate.rankValue > best.rankValue) {
      best = candidate;
    }
  }

  return best;
}

/**
 * Creates the initial showcase hand: Turn, 4 spades on the board, viewer holding the
 * Ace-King of spades with a Nut Flush draw, Giorgi already all-in, and a side pot.
 *
 * @returns {PokerState} Fresh preview state.
 */
export function createInitialPokerState() {
  const board = [
    { suit: 'Spades', rank: 'Queen' },
    { suit: 'Spades', rank: 'Ten' },
    { suit: 'Hearts', rank: 'Seven' },
    { suit: 'Spades', rank: 'Two' },
  ];

  const seats = [
    {
      seatIndex: 0,
      name: SEAT_NAMES[0],
      isBot: false,
      chips: 540,
      streetBet: 40,
      holeCards: [
        { suit: 'Spades', rank: 'Ace' },
        { suit: 'Spades', rank: 'King' },
      ],
      isFolded: false,
      isAllIn: false,
    },
    {
      seatIndex: 1,
      name: SEAT_NAMES[1],
      isBot: true,
      chips: 420,
      streetBet: 80,
      holeCards: [
        { suit: 'Hearts', rank: 'Ace' },
        { suit: 'Diamonds', rank: 'Queen' },
      ],
      isFolded: false,
      isAllIn: false,
    },
    {
      seatIndex: 2,
      name: SEAT_NAMES[2],
      isBot: true,
      chips: 0,
      streetBet: 80,
      holeCards: [
        { suit: 'Clubs', rank: 'Jack' },
        { suit: 'Diamonds', rank: 'Jack' },
      ],
      isFolded: false,
      isAllIn: true,
    },
    {
      seatIndex: 3,
      name: SEAT_NAMES[3],
      isBot: true,
      chips: 380,
      streetBet: 80,
      holeCards: [
        { suit: 'Clubs', rank: 'Nine' },
        { suit: 'Hearts', rank: 'Eight' },
      ],
      isFolded: false,
      isAllIn: false,
    },
  ];

  return {
    handNumber: 1,
    street: 'Turn',
    smallBlind: 10,
    bigBlind: 20,
    dealerSeatIndex: 1,
    smallBlindSeatIndex: 2,
    bigBlindSeatIndex: 3,
    viewerSeatIndex: 0,
    seats,
    board,
    riverCard: { suit: 'Spades', rank: 'Four' },
    pots: [
      { id: 'main', label: 'Main Pot', amount: 360, eligibleSeatIndices: [0, 1, 2, 3] },
      { id: 'side-1', label: 'Side Pot 1', amount: 120, eligibleSeatIndices: [0, 1, 3] },
    ],
    currentBet: 80,
    toCall: 40,
    minRaiseTo: 120,
    maxRaiseTo: 580,
    winnerSeatIndices: [],
    winningHandName: null,
    winningCardKeys: [],
    isFoldWin: false,
    potAwarded: 0,
  };
}

/**
 * Deals the river card and resets street bets for a fresh betting round.
 *
 * @param {PokerState} state State at the end of the Turn.
 * @returns {PokerState} River state.
 */
function advanceToRiver(state) {
  const board = [...state.board];
  if (state.riverCard && board.length < 5) {
    board.push(state.riverCard);
  }

  const seats = state.seats.map((seat) => ({ ...seat, streetBet: 0 }));
  const viewer = seats.find((seat) => seat.seatIndex === state.viewerSeatIndex);
  const maxRaiseTo = viewer ? viewer.chips : 0;

  return {
    ...state,
    street: 'River',
    board,
    seats,
    currentBet: 0,
    toCall: 0,
    minRaiseTo: Math.min(state.bigBlind, maxRaiseTo),
    maxRaiseTo,
  };
}

/**
 * Evaluates every active seat and awards each pot to its best eligible hand.
 *
 * @param {PokerState} state State entering showdown.
 * @returns {PokerState} Showdown state with winners and winning cards.
 */
function resolveShowdown(state) {
  const activeSeats = state.seats.filter((seat) => !seat.isFolded);
  /** @type {Map<number, PokerHandEvaluation>} */
  const evaluations = new Map();

  for (const seat of activeSeats) {
    evaluations.set(seat.seatIndex, evaluateBestHand(seat.holeCards, state.board));
  }

  const seats = state.seats.map((seat) => ({ ...seat }));
  const seatByIndex = new Map(seats.map((seat) => [seat.seatIndex, seat]));
  /** @type {Set<number>} */
  const mainWinners = new Set();
  let totalAwarded = 0;

  state.pots.forEach((pot, potIndex) => {
    const eligible = pot.eligibleSeatIndices
      .map((seatIndex) => evaluations.get(seatIndex))
      .filter(Boolean);

    if (eligible.length === 0) {
      return;
    }

    const bestValue = Math.max(...eligible.map((evaluation) => evaluation.rankValue));
    const winners = pot.eligibleSeatIndices.filter(
      (seatIndex) => evaluations.get(seatIndex)?.rankValue === bestValue,
    );
    const share = Math.floor(pot.amount / winners.length);
    const remainder = pot.amount - share * winners.length;

    winners.forEach((seatIndex, index) => {
      const seat = seatByIndex.get(seatIndex);
      if (seat) {
        seat.chips += share + (index === 0 ? remainder : 0);
      }
      if (potIndex === 0) {
        mainWinners.add(seatIndex);
      }
    });

    totalAwarded += pot.amount;
  });

  const winnerSeatIndices = Array.from(mainWinners);
  const primaryWinner = winnerSeatIndices[0] ?? activeSeats[0]?.seatIndex ?? 0;
  const primaryEvaluation = evaluations.get(primaryWinner) ?? {
    name: 'High Card',
    rankValue: 0,
    winningCards: [],
  };

  return {
    ...state,
    street: 'Showdown',
    seats,
    winnerSeatIndices,
    winningHandName: primaryEvaluation.name,
    winningCardKeys: primaryEvaluation.winningCards.map(getCardKey),
    isFoldWin: false,
    potAwarded: totalAwarded,
    toCall: 0,
    minRaiseTo: 0,
    maxRaiseTo: 0,
  };
}

/**
 * Applies the viewer's fold: the viewer mucks and the first remaining opponent takes the pot.
 *
 * @param {PokerState} state Current state.
 * @returns {PokerState} Fold-win showdown state.
 */
function handleFold(state) {
  if (state.street === 'Showdown') {
    return state;
  }

  const seats = state.seats.map((seat) =>
    seat.seatIndex === state.viewerSeatIndex ? { ...seat, isFolded: true } : { ...seat },
  );
  const remainingOpponents = seats.filter(
    (seat) => seat.seatIndex !== state.viewerSeatIndex && !seat.isFolded,
  );
  const winner =
    remainingOpponents[0] ?? seats.find((seat) => seat.seatIndex !== state.viewerSeatIndex);
  const winnerSeatIndex = winner?.seatIndex ?? 1;
  const totalPot = state.pots.reduce((sum, pot) => sum + pot.amount, 0);

  if (winner) {
    winner.chips += totalPot;
  }

  return {
    ...state,
    street: 'Showdown',
    seats,
    winnerSeatIndices: [winnerSeatIndex],
    winningHandName: 'Opponents folded',
    winningCardKeys: [],
    isFoldWin: true,
    potAwarded: totalPot,
    toCall: 0,
    minRaiseTo: 0,
    maxRaiseTo: 0,
  };
}

/**
 * Matches the outstanding bet (or checks when nothing is owed) and advances the street.
 *
 * @param {PokerState} state Current state.
 * @returns {PokerState} Next state (River or Showdown).
 */
function handleCheckOrCall(state) {
  if (state.street === 'Showdown') {
    return state;
  }

  const toCall = Math.max(0, state.toCall ?? 0);
  const seats = state.seats.map((seat) => ({ ...seat }));
  const pots = state.pots.map((pot) => ({ ...pot }));
  const viewer = seats.find((seat) => seat.seatIndex === state.viewerSeatIndex);

  if (toCall > 0 && viewer) {
    const paid = Math.min(toCall, viewer.chips);
    viewer.chips -= paid;
    viewer.streetBet += paid;

    if (paid > 0 && pots[0]) {
      pots[0] = { ...pots[0], amount: pots[0].amount + paid };
    }
  }

  if (state.street === 'Turn') {
    return advanceToRiver({ ...state, seats, pots });
  }

  return resolveShowdown({ ...state, seats, pots });
}

/**
 * Raises to `amount` within the legal range, lets bots respond deterministically, and
 * advances to the River or Showdown.
 *
 * @param {PokerState} state Current state.
 * @param {number} rawAmount Raise-to total.
 * @returns {PokerState} Next state.
 */
function handleRaise(state, rawAmount) {
  if (state.street === 'Showdown') {
    return state;
  }

  const amount = Number(rawAmount);
  if (!Number.isFinite(amount) || amount < state.minRaiseTo || amount > state.maxRaiseTo) {
    return state;
  }

  const seats = state.seats.map((seat) => ({ ...seat }));
  const pots = state.pots.map((pot) => ({ ...pot }));
  const viewer = seats.find((seat) => seat.seatIndex === state.viewerSeatIndex);

  if (!viewer) {
    return state;
  }

  const viewerExtra = amount - viewer.streetBet;
  viewer.chips -= viewerExtra;
  viewer.streetBet = amount;

  if (pots[0]) {
    pots[0] = { ...pots[0], amount: pots[0].amount + viewerExtra };
  }

  // Deterministic bot response thresholds (chips in raise-to terms).
  const botCallThresholds = { 1: 240, 3: 160 };

  for (const seat of seats) {
    if (seat.seatIndex === state.viewerSeatIndex || seat.isFolded || seat.isAllIn) {
      continue;
    }

    const threshold = botCallThresholds[seat.seatIndex] ?? 120;

    if (amount <= threshold) {
      const callAmount = Math.min(Math.max(0, amount - seat.streetBet), seat.chips);
      seat.chips -= callAmount;
      seat.streetBet += callAmount;

      if (callAmount > 0 && pots[0]) {
        pots[0] = { ...pots[0], amount: pots[0].amount + callAmount };
      }
    } else {
      seat.isFolded = true;
    }
  }

  if (state.street === 'Turn') {
    return advanceToRiver({ ...state, seats, pots });
  }

  return resolveShowdown({ ...state, seats, pots });
}

/**
 * Rotates the button/blinds, increments the hand counter, and deals a fresh deterministic
 * Turn hand.
 *
 * @param {PokerState} state Completed hand state.
 * @returns {PokerState} Fresh hand state.
 */
function createNextHandState(state) {
  const handNumber = state.handNumber + 1;
  const dealerSeatIndex = (state.dealerSeatIndex + 1) % 4;
  const smallBlindSeatIndex = (dealerSeatIndex + 1) % 4;
  const bigBlindSeatIndex = (dealerSeatIndex + 2) % 4;
  const templateIndex = (handNumber - 2) % FRESH_HAND_TEMPLATES.length;
  const template = FRESH_HAND_TEMPLATES[templateIndex];

  const viewerChips = Math.max(500, state.seats[state.viewerSeatIndex]?.chips ?? 500);
  const seats = SEAT_NAMES.map((name, seatIndex) => ({
    seatIndex,
    name,
    isBot: seatIndex !== 0,
    chips: seatIndex === 0 ? viewerChips : 600,
    streetBet: 0,
    holeCards: template.hands[seatIndex],
    isFolded: false,
    isAllIn: false,
  }));

  const smallBlindSeat = seats.find((seat) => seat.seatIndex === smallBlindSeatIndex);
  const bigBlindSeat = seats.find((seat) => seat.seatIndex === bigBlindSeatIndex);

  if (smallBlindSeat) {
    smallBlindSeat.chips = Math.max(0, smallBlindSeat.chips - state.smallBlind);
    smallBlindSeat.streetBet = state.smallBlind;
  }

  if (bigBlindSeat) {
    bigBlindSeat.chips = Math.max(0, bigBlindSeat.chips - state.bigBlind);
    bigBlindSeat.streetBet = state.bigBlind;
  }

  const viewer = seats[0];
  const currentBet = state.bigBlind;
  const toCall = Math.max(0, currentBet - viewer.streetBet);
  const minRaiseTo = currentBet + state.bigBlind;
  const maxRaiseTo = viewer.chips + viewer.streetBet;

  return {
    handNumber,
    street: 'Turn',
    smallBlind: state.smallBlind,
    bigBlind: state.bigBlind,
    dealerSeatIndex,
    smallBlindSeatIndex,
    bigBlindSeatIndex,
    viewerSeatIndex: 0,
    seats,
    board: template.board,
    riverCard: template.river,
    pots: [
      {
        id: 'main',
        label: 'Main Pot',
        amount: state.smallBlind + state.bigBlind,
        eligibleSeatIndices: [0, 1, 2, 3],
      },
    ],
    currentBet,
    toCall,
    minRaiseTo,
    maxRaiseTo,
    winnerSeatIndices: [],
    winningHandName: null,
    winningCardKeys: [],
    isFoldWin: false,
    potAwarded: 0,
  };
}

/**
 * Reducer for the Texas Hold'em preview table.
 *
 * Supported actions: `FOLD`, `CHECK_OR_CALL`, `RAISE` (`{ amount }`) and `NEXT_HAND`.
 *
 * @param {PokerState} state Current preview state.
 * @param {{ type: string, amount?: number }} action Action to apply.
 * @returns {PokerState} Next state.
 */
export function pokerReducer(state, action) {
  switch (action?.type) {
    case 'FOLD':
      return handleFold(state);
    case 'CHECK_OR_CALL':
      return handleCheckOrCall(state);
    case 'RAISE':
      return handleRaise(state, action.amount ?? 0);
    case 'NEXT_HAND':
      return createNextHandState(state);
    default:
      return state;
  }
}
