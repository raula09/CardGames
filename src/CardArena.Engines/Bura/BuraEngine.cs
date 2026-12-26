using CardArena.Core.Cards;
using CardArena.Core.Engine;
using CardArena.Core.Table;

namespace CardArena.Engines.Bura;

/// <summary>
/// Pure, deterministic game engine for traditional 36-card Bura supporting 1v1, 3-player,
/// and 2v2 co-op modes (teams assigned by seat parity).
/// </summary>
public sealed class BuraEngine : IGameEngine<BuraGameState, BuraAction>
{
    /// <summary>Default hand size for traditional Bura.</summary>
    public const int DefaultHandSize = 3;

    /// <summary>Alternate hand size for 5-card Bura.</summary>
    public const int FiveCardHandSize = 5;

    /// <summary>Option key controlling the dealt hand size (3 or 5).</summary>
    public const string HandSizeOption = "HandSize";

    private const int DefaultTargetMatchScore = 1;
    private const int DefaultMaxStakeMultiplier = 6;
    private const string TargetMatchScoreOption = "TargetMatchScore";
    private const string MaxStakeMultiplierOption = "MaxStakeMultiplier";

    /// <inheritdoc />
    public GameType GameType => GameType.Bura;

    /// <inheritdoc />
    public BuraGameState CreateInitialState(GameSetup setup, IRandomSource random)
    {
        ArgumentNullException.ThrowIfNull(setup);
        ArgumentNullException.ThrowIfNull(random);

        if (setup.GameType != GameType.Bura)
        {
            throw new ArgumentException($"Expected GameType.Bura but received {setup.GameType}.", nameof(setup));
        }

        if (setup.BaseStake < 0m)
        {
            throw new ArgumentOutOfRangeException(nameof(setup), setup.BaseStake, "BaseStake must not be negative.");
        }

        ValidateSeatsForBura(setup.Seats);

        var targetMatchScore = ParseIntOption(setup.Options, TargetMatchScoreOption, DefaultTargetMatchScore, min: 1, max: int.MaxValue);
        var maxStakeMultiplier = ParseIntOption(setup.Options, MaxStakeMultiplierOption, DefaultMaxStakeMultiplier, min: 1, max: DefaultMaxStakeMultiplier);
        var handSize = ParseHandSizeOption(setup.Options);

        var matchScoresBySeat = CreateZeroSeatScores(setup.Seats.Count);
        IReadOnlyDictionary<Team, int>? matchScoresByTeam = setup.Seats.IsTeamMode ? CreateZeroTeamScores() : null;

        return DealNewHand(
            tableId: setup.TableId,
            seats: setup.Seats,
            baseStake: setup.BaseStake,
            targetMatchScore: targetMatchScore,
            maxStakeMultiplier: maxStakeMultiplier,
            handSize: handSize,
            handNumber: 1,
            version: 0,
            leaderSeatIndex: 0,
            matchScoresBySeat: matchScoresBySeat,
            matchScoresByTeam: matchScoresByTeam,
            random: random);
    }

    /// <inheritdoc />
    public IReadOnlyList<BuraAction> GetLegalActions(BuraGameState state, int seatIndex)
    {
        ArgumentNullException.ThrowIfNull(state);
        ValidateSeatIndex(state, seatIndex);

        if (IsGameOver(state) || state.ActiveSeatIndex != seatIndex)
        {
            return Array.Empty<BuraAction>();
        }

        var hand = state.Hands[seatIndex];

        return state.Phase switch
        {
            BuraPhase.Lead => BuildLeadLegalActions(state, seatIndex, hand),
            BuraPhase.Follow => BuraCardRules.GenerateLegalFollowCardPlays(hand, state.RequiredCardCount!.Value),
            BuraPhase.DoubleResponse => [BuraAction.AcceptDouble(), BuraAction.DeclineDouble()],
            _ => Array.Empty<BuraAction>(),
        };
    }

    /// <inheritdoc />
    public GameTransitionResult<BuraGameState> ApplyAction(
        BuraGameState state,
        int seatIndex,
        BuraAction action,
        IRandomSource random)
    {
        ArgumentNullException.ThrowIfNull(state);
        ArgumentNullException.ThrowIfNull(random);

        if (seatIndex < 0 || seatIndex >= state.Seats.Count)
        {
            return GameTransitionResult<BuraGameState>.Failure(state, $"Seat index {seatIndex} is out of range.");
        }

        if (action is null)
        {
            return GameTransitionResult<BuraGameState>.Failure(state, "Action must not be null.");
        }

        if (IsGameOver(state))
        {
            return GameTransitionResult<BuraGameState>.Failure(state, "The game is already over.");
        }

        if (state.ActiveSeatIndex != seatIndex)
        {
            return GameTransitionResult<BuraGameState>.Failure(state, $"It is not seat {seatIndex}'s turn.");
        }

        BuraAction normalizedAction;

        if (action.Kind == BuraActionKind.PlayCards)
        {
            try
            {
                normalizedAction = BuraAction.Play(action.GetCards());
            }
            catch (ArgumentException ex)
            {
                return GameTransitionResult<BuraGameState>.Failure(state, ex.Message);
            }
        }
        else
        {
            normalizedAction = action;
        }

        var legalActions = GetLegalActions(state, seatIndex);

        if (!legalActions.Contains(normalizedAction))
        {
            return GameTransitionResult<BuraGameState>.Failure(
                state,
                $"Action '{normalizedAction}' is not legal for seat {seatIndex} in phase {state.Phase}.");
        }

        return normalizedAction.Kind switch
        {
            BuraActionKind.DeclareBura => ApplyDeclareBura(state, seatIndex, random),
            BuraActionKind.DeclareStop => ApplyDeclareStop(state, seatIndex, random),
            BuraActionKind.OfferDouble => ApplyOfferDouble(state, seatIndex),
            BuraActionKind.AcceptDouble => ApplyAcceptDouble(state, seatIndex),
            BuraActionKind.DeclineDouble => ApplyDeclineDouble(state, seatIndex, random),
            BuraActionKind.PlayCards => ApplyPlayCards(state, seatIndex, normalizedAction.GetCards(), random),
            _ => GameTransitionResult<BuraGameState>.Failure(state, $"Unsupported action kind {normalizedAction.Kind}."),
        };
    }

    /// <inheritdoc />
    public PlayerGameView<BuraAction> ProjectView(BuraGameState state, int seatIndex)
    {
        ArgumentNullException.ThrowIfNull(state);
        ValidateSeatIndex(state, seatIndex);

        var hand = state.Hands[seatIndex];
        var publicView = BuildPublicView(state);
        var legalActions = GetLegalActions(state, seatIndex);

        return new PlayerGameView<BuraAction>(
            TableId: state.TableId,
            GameType: GameType.Bura,
            ViewerSeatIndex: seatIndex,
            Hand: hand,
            PublicView: publicView,
            LegalActions: legalActions,
            Version: state.Version);
    }

    /// <inheritdoc />
    public bool IsGameOver(BuraGameState state)
    {
        ArgumentNullException.ThrowIfNull(state);

        return state.Phase == BuraPhase.GameOver;
    }

    private static IReadOnlyList<BuraAction> BuildLeadLegalActions(BuraGameState state, int seatIndex, IReadOnlyList<Card> hand)
    {
        var actions = new List<BuraAction>(BuraCardRules.GenerateLegalLeadCardPlays(hand, state.TrumpSuit));

        if (BuraCardRules.IsBuraHand(hand, state.TrumpSuit, state.HandSize))
        {
            actions.Add(BuraAction.DeclareBura());
        }

        actions.Add(BuraAction.DeclareStop());

        if (CanOfferDouble(state, seatIndex))
        {
            actions.Add(BuraAction.OfferDouble());
        }

        return actions.AsReadOnly();
    }

    private static bool CanOfferDouble(BuraGameState state, int seatIndex)
    {
        if (state.StakeMultiplier >= state.MaxStakeMultiplier)
        {
            return false;
        }

        if (state.Seats.IsTeamMode)
        {
            var team = state.Seats.GetSeat(seatIndex).Team;

            return state.LastAcceptedDoubleByTeam != team;
        }

        return state.LastAcceptedDoubleBySeat != seatIndex;
    }

    private static GameTransitionResult<BuraGameState> ApplyDeclareBura(
        BuraGameState state,
        int seatIndex,
        IRandomSource random)
    {
        var winningTeam = state.Seats.IsTeamMode ? state.Seats.GetSeat(seatIndex).Team : null;

        return CompleteHand(
            state: state,
            reason: BuraHandEndReason.BuraDeclared,
            winningSeatIndex: seatIndex,
            winningTeam: winningTeam,
            isDraw: false,
            events: [],
            random: random);
    }

    private static GameTransitionResult<BuraGameState> ApplyDeclareStop(
        BuraGameState state,
        int seatIndex,
        IRandomSource random)
    {
        if (state.Seats.IsTeamMode)
        {
            var declarerTeam = state.Seats.GetSeat(seatIndex).Team!.Value;
            var declarerPoints = state.HandPointsByTeam![declarerTeam];

            if (declarerPoints >= BuraCardRules.StopPointThreshold)
            {
                return CompleteHand(
                    state,
                    BuraHandEndReason.DeclaredStopSuccess,
                    winningSeatIndex: seatIndex,
                    winningTeam: declarerTeam,
                    isDraw: false,
                    events: [],
                    random: random);
            }

            var opposingTeam = declarerTeam == Team.TeamA ? Team.TeamB : Team.TeamA;
            var opposingSeat = state.Seats.GetNextSeatClockwise(seatIndex).SeatIndex;

            return CompleteHand(
                state,
                BuraHandEndReason.DeclaredStopFailed,
                winningSeatIndex: opposingSeat,
                winningTeam: opposingTeam,
                isDraw: false,
                events: [],
                random: random);
        }

        var seatPoints = state.HandPointsBySeat[seatIndex];

        if (seatPoints >= BuraCardRules.StopPointThreshold)
        {
            return CompleteHand(
                state,
                BuraHandEndReason.DeclaredStopSuccess,
                winningSeatIndex: seatIndex,
                winningTeam: null,
                isDraw: false,
                events: [],
                random: random);
        }

        var winnerSeat = FindHighestOpponentSeat(state, seatIndex);

        return CompleteHand(
            state,
            BuraHandEndReason.DeclaredStopFailed,
            winningSeatIndex: winnerSeat,
            winningTeam: null,
            isDraw: false,
            events: [],
            random: random);
    }

    private static GameTransitionResult<BuraGameState> ApplyOfferDouble(BuraGameState state, int seatIndex)
    {
        var responders = BuildDoubleResponders(state.Seats, seatIndex);
        var proposedMultiplier = state.StakeMultiplier + 1;

        var nextState = state with
        {
            Version = state.Version + 1,
            Phase = BuraPhase.DoubleResponse,
            ActiveSeatIndex = responders[0],
            PendingDoubleOfferBySeat = seatIndex,
            PendingDoubleResponders = responders,
        };

        var events = new object[] { new BuraDoubleOfferedEvent(seatIndex, proposedMultiplier) };

        return GameTransitionResult<BuraGameState>.Success(nextState, events);
    }

    private static GameTransitionResult<BuraGameState> ApplyAcceptDouble(BuraGameState state, int seatIndex)
    {
        var remaining = state.PendingDoubleResponders.Where(seat => seat != seatIndex).ToArray();

        if (remaining.Length > 0)
        {
            var waitingState = state with
            {
                Version = state.Version + 1,
                ActiveSeatIndex = remaining[0],
                PendingDoubleResponders = Array.AsReadOnly(remaining),
            };

            return GameTransitionResult<BuraGameState>.Success(
                waitingState,
                [new BuraDoubleAcceptedEvent(seatIndex, state.StakeMultiplier)]);
        }

        var offererSeat = state.PendingDoubleOfferBySeat!.Value;
        var offererTeam = state.Seats.IsTeamMode ? state.Seats.GetSeat(offererSeat).Team : null;
        var newMultiplier = state.StakeMultiplier + 1;

        var nextState = state with
        {
            Version = state.Version + 1,
            Phase = BuraPhase.Lead,
            ActiveSeatIndex = offererSeat,
            StakeMultiplier = newMultiplier,
            PendingDoubleOfferBySeat = null,
            PendingDoubleResponders = Array.Empty<int>(),
            LastAcceptedDoubleBySeat = offererSeat,
            LastAcceptedDoubleByTeam = offererTeam,
        };

        return GameTransitionResult<BuraGameState>.Success(
            nextState,
            [new BuraDoubleAcceptedEvent(seatIndex, newMultiplier)]);
    }

    private static GameTransitionResult<BuraGameState> ApplyDeclineDouble(
        BuraGameState state,
        int seatIndex,
        IRandomSource random)
    {
        var offererSeat = state.PendingDoubleOfferBySeat!.Value;
        var offererTeam = state.Seats.IsTeamMode ? state.Seats.GetSeat(offererSeat).Team : null;
        var events = new List<object> { new BuraDoubleDeclinedEvent(seatIndex, state.StakeMultiplier) };

        return CompleteHand(
            state,
            BuraHandEndReason.DoubleDeclined,
            winningSeatIndex: offererSeat,
            winningTeam: offererTeam,
            isDraw: false,
            events: events,
            random: random);
    }

    private static GameTransitionResult<BuraGameState> ApplyPlayCards(
        BuraGameState state,
        int seatIndex,
        IReadOnlyList<Card> playedCards,
        IRandomSource random)
    {
        var updatedHands = RemoveCardsFromHand(state.Hands, seatIndex, playedCards);
        var events = new List<object>();

        if (state.Phase == BuraPhase.Lead)
        {
            var play = new BuraTrickPlay(seatIndex, playedCards, IsCurrentlyWinning: true);
            var nextSeat = state.Seats.GetNextSeatClockwise(seatIndex).SeatIndex;

            events.Add(new BuraCardsPlayedEvent(seatIndex, playedCards, TookLead: true));

            var nextState = state with
            {
                Version = state.Version + 1,
                Phase = BuraPhase.Follow,
                ActiveSeatIndex = nextSeat,
                Hands = updatedHands,
                TrickLeaderSeatIndex = seatIndex,
                CurrentTrick = Array.AsReadOnly(new[] { play }),
                CurrentWinningSeatIndex = seatIndex,
                CurrentWinningCards = playedCards,
                RequiredCardCount = playedCards.Count,
            };

            return GameTransitionResult<BuraGameState>.Success(nextState, events);
        }

        // Follow phase.
        var beats = BuraCardRules.PlayBeats(playedCards, state.CurrentWinningCards!, state.TrumpSuit);
        var newTrick = new List<BuraTrickPlay>(state.CurrentTrick.Count + 1);

        foreach (var existing in state.CurrentTrick)
        {
            newTrick.Add(beats && existing.IsCurrentlyWinning
                ? existing with { IsCurrentlyWinning = false }
                : existing);
        }

        newTrick.Add(new BuraTrickPlay(seatIndex, playedCards, IsCurrentlyWinning: beats));

        var winningSeat = beats ? seatIndex : state.CurrentWinningSeatIndex!.Value;
        var winningCards = beats ? playedCards : state.CurrentWinningCards!;

        events.Add(new BuraCardsPlayedEvent(seatIndex, playedCards, TookLead: beats));

        if (newTrick.Count < state.Seats.Count)
        {
            var nextSeat = state.Seats.GetNextSeatClockwise(seatIndex).SeatIndex;

            var midTrickState = state with
            {
                Version = state.Version + 1,
                ActiveSeatIndex = nextSeat,
                Hands = updatedHands,
                CurrentTrick = newTrick.AsReadOnly(),
                CurrentWinningSeatIndex = winningSeat,
                CurrentWinningCards = winningCards,
            };

            return GameTransitionResult<BuraGameState>.Success(midTrickState, events);
        }

        // Trick complete.
        var trickCards = newTrick.SelectMany(play => play.Cards).ToArray();
        var trickPoints = BuraCardRules.GetPoints(trickCards);
        var winnerTeam = state.Seats.IsTeamMode ? state.Seats.GetSeat(winningSeat).Team : null;

        var updatedHandPointsBySeat = new Dictionary<int, int>(state.HandPointsBySeat);
        updatedHandPointsBySeat[winningSeat] += trickPoints;

        IReadOnlyDictionary<Team, int>? updatedHandPointsByTeam = null;

        if (state.Seats.IsTeamMode)
        {
            var mutableTeamPoints = new Dictionary<Team, int>(state.HandPointsByTeam!);
            mutableTeamPoints[winnerTeam!.Value] += trickPoints;
            updatedHandPointsByTeam = mutableTeamPoints.AsReadOnly();
        }

        var completedTricks = new List<BuraCompletedTrick>(state.CompletedTricks)
        {
            new(
                TrickNumber: state.CompletedTricks.Count + 1,
                WinnerSeatIndex: winningSeat,
                WinnerTeam: winnerTeam,
                Cards: Array.AsReadOnly(trickCards),
                Points: trickPoints,
                Plays: newTrick.AsReadOnly()),
        };

        events.Add(new BuraTrickCompletedEvent(winningSeat, winnerTeam, Array.AsReadOnly(trickCards), trickPoints));

        var (refilledHands, remainingDeck) = RefillHands(updatedHands, state.Deck, state.Seats, winningSeat, state.HandSize);
        var isTrumpStillInDeck = remainingDeck.Count > 0;

        var postTrickState = state with
        {
            Version = state.Version + 1,
            Hands = refilledHands,
            Deck = remainingDeck,
            IsTrumpCardStillInDeck = isTrumpStillInDeck,
            CurrentTrick = Array.Empty<BuraTrickPlay>(),
            CurrentWinningSeatIndex = null,
            CurrentWinningCards = null,
            RequiredCardCount = null,
            CompletedTricks = completedTricks.AsReadOnly(),
            HandPointsBySeat = updatedHandPointsBySeat.AsReadOnly(),
            HandPointsByTeam = updatedHandPointsByTeam,
            TrickLeaderSeatIndex = winningSeat,
            ActiveSeatIndex = winningSeat,
            Phase = BuraPhase.Lead,
        };

        var allHandsEmpty = refilledHands.Values.All(hand => hand.Count == 0);

        if (allHandsEmpty)
        {
            var (deckWinnerSeat, deckWinnerTeam, isDraw) = DetermineDeckExhaustedWinner(postTrickState);

            return CompleteHand(
                state: postTrickState,
                reason: BuraHandEndReason.DeckExhausted,
                winningSeatIndex: deckWinnerSeat,
                winningTeam: deckWinnerTeam,
                isDraw: isDraw,
                events: events,
                random: random,
                versionAlreadyIncremented: true);
        }

        return GameTransitionResult<BuraGameState>.Success(postTrickState, events);
    }

    private static GameTransitionResult<BuraGameState> CompleteHand(
        BuraGameState state,
        BuraHandEndReason reason,
        int? winningSeatIndex,
        Team? winningTeam,
        bool isDraw,
        List<object> events,
        IRandomSource random,
        bool versionAlreadyIncremented = false)
    {
        var nextVersion = versionAlreadyIncremented ? state.Version : state.Version + 1;
        var awardedStake = isDraw ? 0m : state.BaseStake * state.StakeMultiplier;

        var updatedMatchScoresBySeat = new Dictionary<int, int>(state.MatchScoresBySeat);
        IReadOnlyDictionary<Team, int>? updatedMatchScoresByTeam = state.MatchScoresByTeam;
        var winnerReachedTarget = false;

        if (!isDraw)
        {
            if (state.Seats.IsTeamMode)
            {
                var mutableTeamMatch = new Dictionary<Team, int>(state.MatchScoresByTeam!);
                mutableTeamMatch[winningTeam!.Value] += state.StakeMultiplier;
                updatedMatchScoresByTeam = mutableTeamMatch.AsReadOnly();
                winnerReachedTarget = mutableTeamMatch[winningTeam.Value] >= state.TargetMatchScore;
            }
            else
            {
                updatedMatchScoresBySeat[winningSeatIndex!.Value] += state.StakeMultiplier;
                winnerReachedTarget = updatedMatchScoresBySeat[winningSeatIndex.Value] >= state.TargetMatchScore;
            }
        }

        events.Add(new BuraHandEndedEvent(
            HandNumber: state.HandNumber,
            Reason: reason,
            WinningSeatIndex: winningSeatIndex,
            WinningTeam: winningTeam,
            IsDraw: isDraw,
            StakeMultiplier: state.StakeMultiplier,
            AwardedStake: awardedStake));

        if (state.TargetMatchScore <= 1 || winnerReachedTarget)
        {
            var gameOverState = state with
            {
                Version = nextVersion,
                Phase = BuraPhase.GameOver,
                ActiveSeatIndex = null,
                PendingDoubleOfferBySeat = null,
                PendingDoubleResponders = Array.Empty<int>(),
                MatchScoresBySeat = updatedMatchScoresBySeat.AsReadOnly(),
                MatchScoresByTeam = updatedMatchScoresByTeam,
                LastHandEndReason = reason,
                WinningSeatIndex = winningSeatIndex,
                WinningTeam = winningTeam,
                IsDraw = isDraw,
                LastHandAwardedRounds = isDraw ? 0 : state.StakeMultiplier,
            };

            return GameTransitionResult<BuraGameState>.Success(gameOverState, events);
        }

        var nextLeader = isDraw
            ? state.Seats.GetNextSeatClockwise(state.TrickLeaderSeatIndex).SeatIndex
            : winningSeatIndex!.Value;

        var nextHandState = DealNewHand(
            tableId: state.TableId,
            seats: state.Seats,
            baseStake: state.BaseStake,
            targetMatchScore: state.TargetMatchScore,
            maxStakeMultiplier: state.MaxStakeMultiplier,
            handSize: state.HandSize,
            handNumber: state.HandNumber + 1,
            version: nextVersion,
            leaderSeatIndex: nextLeader,
            matchScoresBySeat: updatedMatchScoresBySeat.AsReadOnly(),
            matchScoresByTeam: updatedMatchScoresByTeam,
            random: random) with
        {
            LastHandEndReason = reason,
            WinningSeatIndex = winningSeatIndex,
            WinningTeam = winningTeam,
            IsDraw = isDraw,
            LastHandAwardedRounds = isDraw ? 0 : state.StakeMultiplier,
        };

        events.Add(new BuraHandStartedEvent(
            HandNumber: nextHandState.HandNumber,
            TrumpSuit: nextHandState.TrumpSuit,
            VisibleTrumpCard: nextHandState.TrumpCard,
            LeaderSeatIndex: nextHandState.TrickLeaderSeatIndex));

        return GameTransitionResult<BuraGameState>.Success(nextHandState, events);
    }

    private static BuraGameState DealNewHand(
        Guid tableId,
        SeatLayout seats,
        decimal baseStake,
        int targetMatchScore,
        int maxStakeMultiplier,
        int handSize,
        int handNumber,
        long version,
        int leaderSeatIndex,
        IReadOnlyDictionary<int, int> matchScoresBySeat,
        IReadOnlyDictionary<Team, int>? matchScoresByTeam,
        IRandomSource random)
    {
        var deck = CryptographicDeck.CreateDeck36();
        deck.Shuffle(random);

        var hands = new Dictionary<int, IReadOnlyList<Card>>(seats.Count);

        for (var seatIndex = 0; seatIndex < seats.Count; seatIndex++)
        {
            hands[seatIndex] = deck.Draw(handSize);
        }

        var remainingCards = deck.RemainingCards.ToArray();
        var trumpCard = remainingCards[^1];
        var trumpSuit = trumpCard.Suit!.Value;

        return new BuraGameState(
            TableId: tableId,
            Seats: seats,
            BaseStake: baseStake,
            TargetMatchScore: targetMatchScore,
            MaxStakeMultiplier: maxStakeMultiplier,
            HandNumber: handNumber,
            Version: version,
            Phase: BuraPhase.Lead,
            ActiveSeatIndex: leaderSeatIndex,
            TrumpSuit: trumpSuit,
            TrumpCard: trumpCard,
            IsTrumpCardStillInDeck: true,
            Deck: Array.AsReadOnly(remainingCards),
            Hands: hands.AsReadOnly(),
            TrickLeaderSeatIndex: leaderSeatIndex,
            CurrentTrick: Array.Empty<BuraTrickPlay>(),
            CurrentWinningSeatIndex: null,
            CurrentWinningCards: null,
            RequiredCardCount: null,
            CompletedTricks: Array.Empty<BuraCompletedTrick>(),
            HandPointsBySeat: CreateZeroSeatScores(seats.Count),
            HandPointsByTeam: seats.IsTeamMode ? CreateZeroTeamScores() : null,
            StakeMultiplier: 1,
            PendingDoubleOfferBySeat: null,
            PendingDoubleResponders: Array.Empty<int>(),
            LastAcceptedDoubleBySeat: null,
            LastAcceptedDoubleByTeam: null,
            MatchScoresBySeat: matchScoresBySeat,
            MatchScoresByTeam: matchScoresByTeam,
            LastHandEndReason: null,
            WinningSeatIndex: null,
            WinningTeam: null,
            IsDraw: false,
            LastHandAwardedRounds: 0,
            HandSize: handSize);
    }

    private static BuraPublicView BuildPublicView(BuraGameState state)
    {
        var handCounts = new Dictionary<int, int>(state.Seats.Count);

        for (var seatIndex = 0; seatIndex < state.Seats.Count; seatIndex++)
        {
            handCounts[seatIndex] = state.Hands[seatIndex].Count;
        }

        var playedCards = state.CompletedTricks
            .SelectMany(trick => trick.Cards)
            .ToArray();

        return new BuraPublicView(
            TableId: state.TableId,
            GameType: GameType.Bura,
            ActiveSeatIndex: state.ActiveSeatIndex,
            Phase: state.Phase.ToString(),
            Seats: state.Seats,
            IsTeamMode: state.Seats.IsTeamMode,
            TrumpSuit: state.TrumpSuit,
            VisibleTrumpCard: state.IsTrumpCardStillInDeck ? state.TrumpCard : null,
            DeckRemainingCount: state.Deck.Count,
            HandCountsBySeat: handCounts.AsReadOnly(),
            TrickLeaderSeatIndex: state.TrickLeaderSeatIndex,
            CurrentTrick: state.CurrentTrick,
            CurrentWinningSeatIndex: state.CurrentWinningSeatIndex,
            RequiredCardCount: state.RequiredCardCount,
            PlayedCards: Array.AsReadOnly(playedCards),
            CompletedTricks: state.CompletedTricks,
            HandPointsBySeat: state.HandPointsBySeat,
            HandPointsByTeam: state.HandPointsByTeam,
            BaseStake: state.BaseStake,
            StakeMultiplier: state.StakeMultiplier,
            CurrentStake: state.BaseStake * state.StakeMultiplier,
            MaxStakeMultiplier: state.MaxStakeMultiplier,
            PendingDoubleOfferBySeat: state.PendingDoubleOfferBySeat,
            PendingDoubleMultiplier: state.PendingDoubleOfferBySeat.HasValue ? state.StakeMultiplier + 1 : null,
            LastAcceptedDoubleBySeat: state.LastAcceptedDoubleBySeat,
            LastAcceptedDoubleByTeam: state.LastAcceptedDoubleByTeam,
            HandNumber: state.HandNumber,
            TargetMatchScore: state.TargetMatchScore,
            MatchScoresBySeat: state.MatchScoresBySeat,
            MatchScoresByTeam: state.MatchScoresByTeam,
            LastHandEndReason: state.LastHandEndReason,
            WinningSeatIndex: state.WinningSeatIndex,
            WinningTeam: state.WinningTeam,
            IsDraw: state.IsDraw,
            LastHandAwardedRounds: state.LastHandAwardedRounds,
            HandSize: state.HandSize);
    }

    private static IReadOnlyList<int> BuildDoubleResponders(SeatLayout seats, int offererSeatIndex)
    {
        if (seats.IsTeamMode)
        {
            var offererTeam = seats.GetSeat(offererSeatIndex).Team;
            var current = seats.GetNextSeatClockwise(offererSeatIndex);

            while (current.Team == offererTeam)
            {
                current = seats.GetNextSeatClockwise(current.SeatIndex);
            }

            return [current.SeatIndex];
        }

        var responders = new List<int>(seats.Count - 1);
        var seat = seats.GetNextSeatClockwise(offererSeatIndex);

        while (seat.SeatIndex != offererSeatIndex)
        {
            responders.Add(seat.SeatIndex);
            seat = seats.GetNextSeatClockwise(seat.SeatIndex);
        }

        return responders.AsReadOnly();
    }

    private static int FindHighestOpponentSeat(BuraGameState state, int excludedSeatIndex)
    {
        var bestSeat = state.Seats.GetNextSeatClockwise(excludedSeatIndex).SeatIndex;
        var bestPoints = state.HandPointsBySeat[bestSeat];

        var current = state.Seats.GetNextSeatClockwise(bestSeat).SeatIndex;

        while (current != excludedSeatIndex)
        {
            var points = state.HandPointsBySeat[current];

            if (points > bestPoints)
            {
                bestPoints = points;
                bestSeat = current;
            }

            current = state.Seats.GetNextSeatClockwise(current).SeatIndex;
        }

        return bestSeat;
    }

    private static (int? WinningSeat, Team? WinningTeam, bool IsDraw) DetermineDeckExhaustedWinner(BuraGameState state)
    {
        if (state.Seats.IsTeamMode)
        {
            var teamAPoints = state.HandPointsByTeam![Team.TeamA];
            var teamBPoints = state.HandPointsByTeam[Team.TeamB];

            if (teamAPoints == teamBPoints)
            {
                return (null, null, true);
            }

            var winningTeam = teamAPoints > teamBPoints ? Team.TeamA : Team.TeamB;
            var repSeat = winningTeam == Team.TeamA ? 0 : 1;

            return (repSeat, winningTeam, false);
        }

        var maxPoints = state.HandPointsBySeat.Values.Max();
        var winners = state.HandPointsBySeat
            .Where(kvp => kvp.Value == maxPoints)
            .Select(kvp => kvp.Key)
            .ToArray();

        if (winners.Length > 1)
        {
            return (null, null, true);
        }

        return (winners[0], null, false);
    }

    private static IReadOnlyDictionary<int, IReadOnlyList<Card>> RemoveCardsFromHand(
        IReadOnlyDictionary<int, IReadOnlyList<Card>> hands,
        int seatIndex,
        IReadOnlyList<Card> playedCards)
    {
        var updated = new Dictionary<int, IReadOnlyList<Card>>(hands);
        var remaining = hands[seatIndex].Where(card => !playedCards.Contains(card)).ToArray();
        updated[seatIndex] = Array.AsReadOnly(remaining);

        return updated.AsReadOnly();
    }

    private static (IReadOnlyDictionary<int, IReadOnlyList<Card>> Hands, IReadOnlyList<Card> Deck) RefillHands(
        IReadOnlyDictionary<int, IReadOnlyList<Card>> currentHands,
        IReadOnlyList<Card> currentDeck,
        SeatLayout seats,
        int startSeatIndex,
        int handSize)
    {
        if (currentDeck.Count == 0)
        {
            return (currentHands, currentDeck);
        }

        var hands = new Dictionary<int, List<Card>>(seats.Count);

        for (var i = 0; i < seats.Count; i++)
        {
            hands[i] = new List<Card>(currentHands[i]);
        }

        var deckIndex = 0;

        while (deckIndex < currentDeck.Count)
        {
            var dealtAny = false;
            var seatIndex = startSeatIndex;

            for (var i = 0; i < seats.Count && deckIndex < currentDeck.Count; i++)
            {
                if (hands[seatIndex].Count < handSize)
                {
                    hands[seatIndex].Add(currentDeck[deckIndex++]);
                    dealtAny = true;
                }

                seatIndex = seats.GetNextSeatClockwise(seatIndex).SeatIndex;
            }

            if (!dealtAny)
            {
                break;
            }
        }

        var finalHands = hands.ToDictionary(
            kvp => kvp.Key,
            kvp => (IReadOnlyList<Card>)kvp.Value.AsReadOnly());

        var remainingDeck = deckIndex >= currentDeck.Count
            ? Array.Empty<Card>()
            : currentDeck.Skip(deckIndex).ToArray();

        return (finalHands.AsReadOnly(), Array.AsReadOnly(remainingDeck));
    }

    private static IReadOnlyDictionary<int, int> CreateZeroSeatScores(int seatCount)
    {
        var scores = new Dictionary<int, int>(seatCount);

        for (var i = 0; i < seatCount; i++)
        {
            scores[i] = 0;
        }

        return scores.AsReadOnly();
    }

    private static IReadOnlyDictionary<Team, int> CreateZeroTeamScores()
        => new Dictionary<Team, int>
        {
            [Team.TeamA] = 0,
            [Team.TeamB] = 0,
        }.AsReadOnly();

    private static void ValidateSeatsForBura(SeatLayout seats)
    {
        if (seats.IsTeamMode)
        {
            if (seats.Count != 4)
            {
                throw new ArgumentException($"Bura team mode requires 4 seats, but received {seats.Count}.", nameof(seats));
            }

            return;
        }

        if (seats.Count is not (2 or 3))
        {
            throw new ArgumentException(
                $"Bura non-team mode supports 2 or 3 seats, but received {seats.Count}.",
                nameof(seats));
        }
    }

    private static void ValidateSeatIndex(BuraGameState state, int seatIndex)
    {
        if (seatIndex < 0 || seatIndex >= state.Seats.Count)
        {
            throw new ArgumentOutOfRangeException(
                nameof(seatIndex),
                seatIndex,
                $"Seat index must be in the range 0..{state.Seats.Count - 1}.");
        }
    }

    private static int ParseHandSizeOption(IReadOnlyDictionary<string, string>? options)
    {
        var handSize = ParseIntOption(options, HandSizeOption, DefaultHandSize, min: DefaultHandSize, max: FiveCardHandSize);

        if (handSize is not (DefaultHandSize or FiveCardHandSize))
        {
            throw new ArgumentException($"Option '{HandSizeOption}' must be either {DefaultHandSize} or {FiveCardHandSize}, but got '{handSize}'.");
        }

        return handSize;
    }

    private static int ParseIntOption(
        IReadOnlyDictionary<string, string>? options,
        string key,
        int defaultValue,
        int min,
        int max)
    {
        if (options is null || !options.TryGetValue(key, out var raw))
        {
            return defaultValue;
        }

        if (!int.TryParse(raw, out var value) || value < min || value > max)
        {
            throw new ArgumentException($"Option '{key}' must be an integer in [{min}, {max}], but got '{raw}'.");
        }

        return value;
    }
}
