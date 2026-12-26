using System.Diagnostics;
using CardArena.Core.Bots;
using CardArena.Core.Cards;
using CardArena.Core.Engine;
using CardArena.Core.Table;
using CardArena.Engines.Bura;

namespace CardArena.Bots.Bura;

/// <summary>
/// Difficulty-tiered AI strategy for traditional 36-card Bura (1v1, 3-player, and 2v2 co-op).
/// Consumes only the viewer's <see cref="PlayerGameView{TAction}"/> and <see cref="BuraPublicView"/>;
/// never accesses full game state or undealt deck order.
/// </summary>
public sealed class BuraBotStrategy : IBotStrategy<BuraAction>
{
    private const int HardMaxRollouts = 48;
    private const int HardTimeBudgetMs = 200;
    private const int HardLookaheadTricks = 2;

    private static readonly Card[] Deck36 = BuildDeck36();

    /// <inheritdoc />
    public GameType GameType => GameType.Bura;

    /// <inheritdoc />
    public ValueTask<BuraAction> ChooseActionAsync(
        PlayerGameView<BuraAction> view,
        BotDifficulty difficulty,
        IRandomSource random,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(view);
        ArgumentNullException.ThrowIfNull(random);

        if (view.PublicView is not BuraPublicView publicView)
        {
            throw new ArgumentException(
                $"Expected {nameof(BuraPublicView)} but received {view.PublicView?.GetType().Name ?? "null"}.",
                nameof(view));
        }

        if (view.LegalActions.Count == 0)
        {
            throw new InvalidOperationException(
                $"No legal actions are available for seat {view.ViewerSeatIndex} in table {view.TableId}.");
        }

        if (view.LegalActions.Count == 1)
        {
            return ValueTask.FromResult(view.LegalActions[0]);
        }

        var chosen = difficulty switch
        {
            BotDifficulty.Easy => ChooseEasyAction(view, publicView, random),
            BotDifficulty.Medium => ChooseMediumAction(view, publicView, random),
            BotDifficulty.Hard => ChooseHardAction(view, publicView, random, cancellationToken),
            _ => throw new ArgumentOutOfRangeException(nameof(difficulty), difficulty, "Unsupported bot difficulty."),
        };

        return ValueTask.FromResult(chosen);
    }

    private static BuraAction ChooseEasyAction(
        PlayerGameView<BuraAction> view,
        BuraPublicView publicView,
        IRandomSource random)
    {
        var legal = view.LegalActions;
        var ownPoints = GetOwnPoints(publicView, view.ViewerSeatIndex);
        var trumpSuit = publicView.TrumpSuit;

        if (ContainsAction(legal, BuraAction.DeclareBura()))
        {
            return BuraAction.DeclareBura();
        }

        if (ContainsAction(legal, BuraAction.DeclareStop()) && ownPoints >= BuraCardRules.StopPointThreshold)
        {
            if (random.NextInt(100) < 85)
            {
                return BuraAction.DeclareStop();
            }
        }

        if (IsDoubleResponsePhase(publicView))
        {
            var hasTrump = view.Hand.Any(card => card.Suit == trumpSuit);
            var acceptChance = hasTrump || ownPoints >= 15 ? 70 : 40;
            var desired = random.NextInt(100) < acceptChance
                ? BuraAction.AcceptDouble()
                : BuraAction.DeclineDouble();

            return ContainsAction(legal, desired) ? desired : legal[0];
        }

        var playActions = legal
            .Where(action => action.Kind == BuraActionKind.PlayCards)
            .ToArray();

        if (playActions.Length == 0)
        {
            return legal[random.NextInt(legal.Count)];
        }

        // Occasional suboptimal move to keep Easy beatable.
        if (random.NextInt(100) < 30)
        {
            return playActions[random.NextInt(playActions.Length)];
        }

        if (IsFollowPhase(publicView))
        {
            var currentWinningCards = GetCurrentWinningCards(publicView);
            var winning = playActions
                .Where(action => BuraCardRules.PlayBeats(action.GetCards(), currentWinningCards, trumpSuit))
                .ToArray();

            if (winning.Length > 0)
            {
                return winning
                    .OrderBy(action => CountTrumps(action.GetCards(), trumpSuit))
                    .ThenBy(action => SumRankStrength(action.GetCards()))
                    .First();
            }

            return playActions
                .OrderBy(action => BuraCardRules.GetPoints(action.GetCards()))
                .ThenBy(action => CountTrumps(action.GetCards(), trumpSuit))
                .First();
        }

        // Lead phase: discard cheap non-trumps first.
        return playActions
            .OrderBy(action => CountTrumps(action.GetCards(), trumpSuit))
            .ThenBy(action => BuraCardRules.GetPoints(action.GetCards()))
            .ThenBy(action => SumRankStrength(action.GetCards()))
            .First();
    }

    private static BuraAction ChooseMediumAction(
        PlayerGameView<BuraAction> view,
        BuraPublicView publicView,
        IRandomSource random)
    {
        var legal = view.LegalActions;
        var ownPoints = GetOwnPoints(publicView, view.ViewerSeatIndex);
        var maxOpponentPoints = GetMaxOpponentPoints(publicView, view.ViewerSeatIndex);
        var trumpSuit = publicView.TrumpSuit;

        if (ContainsAction(legal, BuraAction.DeclareBura()))
        {
            return BuraAction.DeclareBura();
        }

        if (ContainsAction(legal, BuraAction.DeclareStop()) && ownPoints >= BuraCardRules.StopPointThreshold)
        {
            return BuraAction.DeclareStop();
        }

        if (IsDoubleResponsePhase(publicView))
        {
            return DecideDoubleResponseMedium(view.Hand, trumpSuit, ownPoints, maxOpponentPoints, legal);
        }

        if (ContainsAction(legal, BuraAction.OfferDouble())
            && ShouldOfferDoubleMedium(view.Hand, trumpSuit, ownPoints, maxOpponentPoints))
        {
            return BuraAction.OfferDouble();
        }

        var playActions = legal
            .Where(action => action.Kind == BuraActionKind.PlayCards)
            .ToArray();

        if (playActions.Length == 0)
        {
            return legal.FirstOrDefault(action => action.Kind != BuraActionKind.DeclareStop) ?? legal[0];
        }

        if (IsFollowPhase(publicView))
        {
            return ChooseMediumFollowPlay(view, publicView, playActions);
        }

        return ChooseMediumLeadPlay(playActions, trumpSuit, random);
    }

    private static BuraAction ChooseHardAction(
        PlayerGameView<BuraAction> view,
        BuraPublicView publicView,
        IRandomSource random,
        CancellationToken cancellationToken)
    {
        var legal = view.LegalActions;
        var ownPoints = GetOwnPoints(publicView, view.ViewerSeatIndex);
        var maxOpponentPoints = GetMaxOpponentPoints(publicView, view.ViewerSeatIndex);
        var trumpSuit = publicView.TrumpSuit;

        if (ContainsAction(legal, BuraAction.DeclareBura()))
        {
            return BuraAction.DeclareBura();
        }

        if (ContainsAction(legal, BuraAction.DeclareStop()) && ownPoints >= BuraCardRules.StopPointThreshold)
        {
            return BuraAction.DeclareStop();
        }

        var unseenCards = BuildUnseenCards(view.Hand, publicView);

        if (IsFollowPhase(publicView) && IsPartnerCurrentlyWinning(publicView, view.ViewerSeatIndex))
        {
            var currentWinningCards = GetCurrentWinningCards(publicView);
            var opponentsRemaining = CountRemainingOpponentsInTrick(publicView, view.ViewerSeatIndex);

            if (opponentsRemaining == 0 || !CanUnseenBeatPlay(unseenCards, currentWinningCards, trumpSuit))
            {
                var playActions = legal.Where(action => action.Kind == BuraActionKind.PlayCards).ToArray();

                if (playActions.Length > 0)
                {
                    return ChoosePartnerFeedPlay(playActions, trumpSuit);
                }
            }
        }

        var candidates = legal
            .Where(action => action.Kind != BuraActionKind.DeclareStop)
            .ToArray();

        if (candidates.Length == 0)
        {
            return legal[0];
        }

        if (candidates.Length == 1)
        {
            return candidates[0];
        }

        if (IsDoubleResponsePhase(publicView))
        {
            return DecideDoubleResponseHard(view.ViewerSeatIndex, view.Hand, publicView, unseenCards, ownPoints, maxOpponentPoints, candidates, random, cancellationToken);
        }

        // For non-trivial Lead/Follow decisions, keep OfferDouble gated by a sound heuristic
        // unless we are comparing play actions via Monte Carlo rollouts.
        var playCandidates = candidates
            .Where(action => action.Kind == BuraActionKind.PlayCards)
            .ToArray();

        if (ContainsAction(candidates, BuraAction.OfferDouble())
            && ShouldOfferDoubleHard(view.Hand, publicView, unseenCards, ownPoints, maxOpponentPoints))
        {
            return BuraAction.OfferDouble();
        }

        if (playCandidates.Length == 0)
        {
            return candidates[0];
        }

        if (playCandidates.Length == 1)
        {
            return playCandidates[0];
        }

        return RunMonteCarloSelection(view, publicView, playCandidates, unseenCards, random, cancellationToken);
    }

    private static BuraAction DecideDoubleResponseMedium(
        IReadOnlyList<Card> hand,
        Suit trumpSuit,
        int ownPoints,
        int maxOpponentPoints,
        IReadOnlyList<BuraAction> legal)
    {
        var trumpCount = CountTrumps(hand, trumpSuit);
        var accept = ownPoints >= 20
                     || trumpCount >= 2
                     || (trumpCount >= 1 && maxOpponentPoints < 20);

        var action = accept ? BuraAction.AcceptDouble() : BuraAction.DeclineDouble();

        return ContainsAction(legal, action) ? action : legal[0];
    }

    private static bool ShouldOfferDoubleMedium(
        IReadOnlyList<Card> hand,
        Suit trumpSuit,
        int ownPoints,
        int maxOpponentPoints)
    {
        if (maxOpponentPoints >= 20)
        {
            return false;
        }

        var trumpCount = CountTrumps(hand, trumpSuit);
        var hasHighTrump = hand.Any(card => card.Suit == trumpSuit && IsHighRank(card.Rank!.Value));

        return (ownPoints >= 20 && hasHighTrump) || (trumpCount >= 2 && ownPoints >= 10);
    }

    private static bool ShouldOfferDoubleHard(
        IReadOnlyList<Card> hand,
        BuraPublicView publicView,
        IReadOnlyList<Card> unseenCards,
        int ownPoints,
        int maxOpponentPoints)
    {
        if (maxOpponentPoints >= 18)
        {
            return false;
        }

        var trumpSuit = publicView.TrumpSuit;
        var trumpCount = CountTrumps(hand, trumpSuit);
        var unseenTrumps = CountTrumps(unseenCards, trumpSuit);
        var handPoints = BuraCardRules.GetPoints(hand);

        if (ownPoints >= 22 && (trumpCount >= 1 || handPoints >= 14))
        {
            return true;
        }

        if (trumpCount >= 2 && (ownPoints >= 11 || unseenTrumps <= 3))
        {
            return true;
        }

        return false;
    }

    private static BuraAction DecideDoubleResponseHard(
        int viewerSeatIndex,
        IReadOnlyList<Card> hand,
        BuraPublicView publicView,
        IReadOnlyList<Card> unseenCards,
        int ownPoints,
        int maxOpponentPoints,
        IReadOnlyList<BuraAction> candidates,
        IRandomSource random,
        CancellationToken cancellationToken)
    {
        var trumpSuit = publicView.TrumpSuit;
        var trumpCount = CountTrumps(hand, trumpSuit);
        var unseenTrumps = CountTrumps(unseenCards, trumpSuit);

        if (ownPoints >= 24 || (trumpCount >= 2 && maxOpponentPoints < 22))
        {
            return ContainsAction(candidates, BuraAction.AcceptDouble())
                ? BuraAction.AcceptDouble()
                : candidates[0];
        }

        if (trumpCount == 0 && ownPoints < 12 && unseenTrumps >= 4 && maxOpponentPoints >= 12)
        {
            return ContainsAction(candidates, BuraAction.DeclineDouble())
                ? BuraAction.DeclineDouble()
                : candidates[0];
        }

        // Estimate expected hand advantage using quick determinized playouts.
        var stopwatch = Stopwatch.StartNew();
        var wins = 0;
        var total = 0;
        var rollouts = Math.Min(24, HardMaxRollouts);

        for (var i = 0; i < rollouts; i++)
        {
            if (cancellationToken.IsCancellationRequested || stopwatch.ElapsedMilliseconds >= HardTimeBudgetMs)
            {
                break;
            }

            var sim = CreateDeterminization(viewerSeatIndex, hand, publicView, unseenCards, random);
            var delta = SimulateFromCurrentState(sim, publicView, viewViewerSeat: sim.ViewerSeatIndex, initialAction: null, trumpSuit, HardLookaheadTricks);
            total++;

            if (delta >= 0)
            {
                wins++;
            }
        }

        if (total == 0)
        {
            return DecideDoubleResponseMedium(hand, trumpSuit, ownPoints, maxOpponentPoints, candidates);
        }

        var accept = wins * 2 >= total;
        var chosen = accept ? BuraAction.AcceptDouble() : BuraAction.DeclineDouble();

        return ContainsAction(candidates, chosen) ? chosen : candidates[0];
    }

    private static BuraAction ChooseMediumLeadPlay(
        IReadOnlyList<BuraAction> playActions,
        Suit trumpSuit,
        IRandomSource random)
    {
        var bestScore = double.NegativeInfinity;
        var bestActions = new List<BuraAction>();

        foreach (var action in playActions)
        {
            var score = EvaluateLeadPlay(action.GetCards(), trumpSuit);

            if (score > bestScore + 1e-6)
            {
                bestScore = score;
                bestActions.Clear();
                bestActions.Add(action);
            }
            else if (Math.Abs(score - bestScore) <= 1e-6)
            {
                bestActions.Add(action);
            }
        }

        return bestActions.Count == 1
            ? bestActions[0]
            : bestActions[random.NextInt(bestActions.Count)];
    }

    private static BuraAction ChooseMediumFollowPlay(
        PlayerGameView<BuraAction> view,
        BuraPublicView publicView,
        IReadOnlyList<BuraAction> playActions)
    {
        var trumpSuit = publicView.TrumpSuit;
        var currentWinningCards = GetCurrentWinningCards(publicView);

        if (IsPartnerCurrentlyWinning(publicView, view.ViewerSeatIndex))
        {
            var opponentsRemaining = CountRemainingOpponentsInTrick(publicView, view.ViewerSeatIndex);
            var partnerUsedTrump = currentWinningCards.Any(card => card.Suit == trumpSuit);

            if (opponentsRemaining == 0 || partnerUsedTrump)
            {
                return ChoosePartnerFeedPlay(playActions, trumpSuit);
            }
        }

        var winning = playActions
            .Where(action => BuraCardRules.PlayBeats(action.GetCards(), currentWinningCards, trumpSuit))
            .ToArray();

        if (winning.Length > 0)
        {
            var trickPoints = GetCurrentTrickPoints(publicView);

            return winning
                .OrderBy(action =>
                {
                    var cards = action.GetCards();
                    var trumpCost = CountTrumps(cards, trumpSuit);
                    var strengthCost = SumRankStrength(cards);
                    // Value taking high-point tricks even if it costs a trump.
                    return trickPoints >= 10
                        ? (trumpCost * 5) + strengthCost
                        : (trumpCost * 20) + strengthCost;
                })
                .First();
        }

        return playActions
            .OrderBy(action => BuraCardRules.GetPoints(action.GetCards()))
            .ThenBy(action => CountTrumps(action.GetCards(), trumpSuit))
            .ThenBy(action => SumRankStrength(action.GetCards()))
            .First();
    }

    private static BuraAction ChoosePartnerFeedPlay(IReadOnlyList<BuraAction> playActions, Suit trumpSuit)
    {
        return playActions
            .OrderByDescending(action =>
            {
                var cards = action.GetCards();
                var nonTrumpPoints = cards.Where(card => card.Suit != trumpSuit).Sum(BuraCardRules.GetPointValue);
                return nonTrumpPoints;
            })
            .ThenBy(action => CountTrumps(action.GetCards(), trumpSuit))
            .ThenByDescending(action => BuraCardRules.GetPoints(action.GetCards()))
            .First();
    }

    private static BuraAction RunMonteCarloSelection(
        PlayerGameView<BuraAction> view,
        BuraPublicView publicView,
        IReadOnlyList<BuraAction> playCandidates,
        IReadOnlyList<Card> unseenCards,
        IRandomSource random,
        CancellationToken cancellationToken)
    {
        var trumpSuit = publicView.TrumpSuit;
        var totalScores = new double[playCandidates.Count];
        var counts = new int[playCandidates.Count];
        var stopwatch = Stopwatch.StartNew();

        for (var rollout = 0; rollout < HardMaxRollouts; rollout++)
        {
            if (cancellationToken.IsCancellationRequested || stopwatch.ElapsedMilliseconds >= HardTimeBudgetMs)
            {
                break;
            }

            var baseDeterminization = CreateDeterminization(view.ViewerSeatIndex, view.Hand, publicView, unseenCards, random);

            for (var c = 0; c < playCandidates.Count; c++)
            {
                if (cancellationToken.IsCancellationRequested || stopwatch.ElapsedMilliseconds >= HardTimeBudgetMs)
                {
                    break;
                }

                var sim = baseDeterminization.Clone();
                totalScores[c] += SimulateFromCurrentState(
                    sim,
                    publicView,
                    view.ViewerSeatIndex,
                    playCandidates[c],
                    trumpSuit,
                    HardLookaheadTricks);
                counts[c]++;
            }
        }

        var bestIndex = 0;
        var bestAverage = double.NegativeInfinity;

        for (var c = 0; c < playCandidates.Count; c++)
        {
            double average;

            if (counts[c] > 0)
            {
                average = totalScores[c] / counts[c];
            }
            else
            {
                // Fallback heuristic if time budget or cancellation stopped before scoring.
                average = IsFollowPhase(publicView)
                    ? EvaluateFollowPlayFallback(playCandidates[c].GetCards(), GetCurrentWinningCards(publicView), trumpSuit)
                    : EvaluateLeadPlay(playCandidates[c].GetCards(), trumpSuit);
            }

            if (average > bestAverage)
            {
                bestAverage = average;
                bestIndex = c;
            }
        }

        return playCandidates[bestIndex];
    }

    private static double SimulateFromCurrentState(
        SimState sim,
        BuraPublicView publicView,
        int viewViewerSeat,
        BuraAction? initialAction,
        Suit trumpSuit,
        int lookaheadTricks)
    {
        var initialOwn = GetSimSidePoints(sim, publicView, viewViewerSeat);
        var initialOpp = GetSimMaxOpponentPoints(sim, publicView, viewViewerSeat);

        var tricksCompleted = 0;
        var safetySteps = 0;

        while (tricksCompleted <= lookaheadTricks && safetySteps < 32)
        {
            safetySteps++;
            var seat = sim.ActiveSeat;

            if (sim.Hands[seat].Count == 0)
            {
                break;
            }

            IReadOnlyList<Card> chosenCards;

            if (initialAction is not null && seat == viewViewerSeat && safetySteps == 1)
            {
                chosenCards = initialAction.GetCards();
            }
            else
            {
                chosenCards = ChooseFastSimCards(sim, publicView, seat, trumpSuit);
            }

            RemoveCards(sim.Hands[seat], chosenCards);

            if (sim.CurrentTrick.Count == 0)
            {
                sim.CurrentTrick.Add((seat, chosenCards));
                sim.WinningSeat = seat;
                sim.WinningCards = chosenCards;
                sim.RequiredCount = chosenCards.Count;
                sim.ActiveSeat = (seat + 1) % sim.SeatCount;
            }
            else
            {
                var beats = BuraCardRules.PlayBeats(chosenCards, sim.WinningCards!, trumpSuit);
                sim.CurrentTrick.Add((seat, chosenCards));

                if (beats)
                {
                    sim.WinningSeat = seat;
                    sim.WinningCards = chosenCards;
                }

                if (sim.CurrentTrick.Count < sim.SeatCount)
                {
                    sim.ActiveSeat = (seat + 1) % sim.SeatCount;
                }
                else
                {
                    var trickPoints = sim.CurrentTrick.Sum(entry => BuraCardRules.GetPoints(entry.Cards));
                    var winner = sim.WinningSeat;

                    if (publicView.IsTeamMode)
                    {
                        var team = publicView.Seats.GetSeat(winner).Team!.Value;
                        sim.TeamPoints![team] += trickPoints;
                    }
                    else
                    {
                        sim.SeatPoints[winner] += trickPoints;
                    }

                    sim.CurrentTrick.Clear();
                    sim.WinningCards = null;
                    sim.RequiredCount = null;
                    sim.ActiveSeat = winner;
                    tricksCompleted++;

                    RefillSimHands(sim, winner);

                    // Check stop threshold inside simulation.
                    var ownNow = GetSimSidePoints(sim, publicView, viewViewerSeat);
                    var oppNow = GetSimMaxOpponentPoints(sim, publicView, viewViewerSeat);

                    if (ownNow >= BuraCardRules.StopPointThreshold || oppNow >= BuraCardRules.StopPointThreshold)
                    {
                        break;
                    }

                    if (sim.Hands[winner].Count == 0)
                    {
                        break;
                    }
                }
            }
        }

        var finalOwn = GetSimSidePoints(sim, publicView, viewViewerSeat);
        var finalOpp = GetSimMaxOpponentPoints(sim, publicView, viewViewerSeat);

        var score = (double)((finalOwn - initialOwn) - (finalOpp - initialOpp));

        if (finalOwn >= BuraCardRules.StopPointThreshold && finalOwn > finalOpp)
        {
            score += 40;
        }
        else if (finalOpp >= BuraCardRules.StopPointThreshold && finalOpp > finalOwn)
        {
            score -= 40;
        }

        // Small tie-breaker for preserving trumps and high cards in hand.
        score += sim.Hands[viewViewerSeat].Sum(card =>
            card.Suit == trumpSuit ? 1.5 + (BuraCardRules.GetRankStrength(card.Rank!.Value) * 0.15) : BuraCardRules.GetPointValue(card) * 0.05);

        return score;
    }

    private static IReadOnlyList<Card> ChooseFastSimCards(
        SimState sim,
        BuraPublicView publicView,
        int seat,
        Suit trumpSuit)
    {
        var hand = sim.Hands[seat];

        if (sim.CurrentTrick.Count == 0)
        {
            var leads = BuraCardRules.GenerateLegalLeadCardPlays(hand, trumpSuit);
            var best = leads[0];
            var bestScore = double.NegativeInfinity;

            for (var i = 0; i < leads.Count; i++)
            {
                var score = EvaluateLeadPlay(leads[i].GetCards(), trumpSuit);

                if (score > bestScore)
                {
                    bestScore = score;
                    best = leads[i];
                }
            }

            return best.GetCards();
        }

        var follows = BuraCardRules.GenerateLegalFollowCardPlays(hand, sim.RequiredCount!.Value);

        if (publicView.IsTeamMode && publicView.Seats.AreTeammates(seat, sim.WinningSeat))
        {
            return ChoosePartnerFeedPlay(follows, trumpSuit).GetCards();
        }

        var currentWinning = sim.WinningCards!;
        var trickPoints = sim.CurrentTrick.Sum(entry => BuraCardRules.GetPoints(entry.Cards));

        BuraAction? bestWin = null;
        var bestWinCost = int.MaxValue;
        BuraAction? bestLose = null;
        var bestLoseCost = int.MaxValue;

        for (var i = 0; i < follows.Count; i++)
        {
            var action = follows[i];
            var cards = action.GetCards();

            if (BuraCardRules.PlayBeats(cards, currentWinning, trumpSuit))
            {
                var cost = (CountTrumps(cards, trumpSuit) * (trickPoints >= 10 ? 5 : 20)) + SumRankStrength(cards);

                if (cost < bestWinCost)
                {
                    bestWinCost = cost;
                    bestWin = action;
                }
            }
            else
            {
                var cost = (BuraCardRules.GetPoints(cards) * 10) + (CountTrumps(cards, trumpSuit) * 30) + SumRankStrength(cards);

                if (cost < bestLoseCost)
                {
                    bestLoseCost = cost;
                    bestLose = action;
                }
            }
        }

        return (bestWin ?? bestLose ?? follows[0]).GetCards();
    }

    private static double EvaluateLeadPlay(IReadOnlyList<Card> cards, Suit trumpSuit)
    {
        var combo = BuraCardRules.ClassifyLeadCombination(cards, trumpSuit);
        var points = BuraCardRules.GetPoints(cards);
        var trumps = CountTrumps(cards, trumpSuit);
        var strength = SumRankStrength(cards);

        return combo switch
        {
            BuraCombinationType.Bura => 100.0,
            BuraCombinationType.FourOfAKind => 18.0 + (strength * 0.4) - (trumps * 1.5),
            BuraCombinationType.Molodka => 16.0 + (strength * 0.4),
            BuraCombinationType.ThreeOfAKind => 14.0 + (strength * 0.4) - (trumps * 1.5),
            BuraCombinationType.PairSameSuit when trumps == 2 => 10.0 + (strength * 0.5),
            BuraCombinationType.PairSameSuit => 6.0 + (strength * 0.2) - (points * 0.15),
            _ when trumps == 1 => IsHighRank(cards[0].Rank!.Value) ? 5.5 + (strength * 0.2) : 2.0,
            _ => 4.5 - (points * 0.25) - (strength * 0.15),
        };
    }

    private static double EvaluateFollowPlayFallback(
        IReadOnlyList<Card> cards,
        IReadOnlyList<Card> currentWinningCards,
        Suit trumpSuit)
    {
        var beats = BuraCardRules.PlayBeats(cards, currentWinningCards, trumpSuit);
        var trumps = CountTrumps(cards, trumpSuit);
        var points = BuraCardRules.GetPoints(cards);
        var strength = SumRankStrength(cards);

        return beats
            ? 20.0 - (trumps * 4.0) - (strength * 0.2)
            : -points - (trumps * 8.0) - (strength * 0.1);
    }

    private static SimState CreateDeterminization(
        int viewerSeat,
        IReadOnlyList<Card> viewerHand,
        BuraPublicView publicView,
        IReadOnlyList<Card> unseenCards,
        IRandomSource random)
    {
        var pool = new List<Card>(unseenCards);

        for (var i = pool.Count - 1; i > 0; i--)
        {
            var j = random.NextInt(i + 1);
            (pool[i], pool[j]) = (pool[j], pool[i]);
        }

        var seatCount = publicView.Seats.Count;
        var hands = new List<Card>[seatCount];
        var poolIndex = 0;

        // Fill unknown seats strictly from unseen cards matching HandCountsBySeat.
        hands[viewerSeat] = new List<Card>(viewerHand);

        for (var seat = 0; seat < seatCount; seat++)
        {
            if (seat == viewerSeat)
            {
                continue;
            }

            var target = publicView.HandCountsBySeat[seat];
            var list = new List<Card>(target);

            for (var k = 0; k < target && poolIndex < pool.Count; k++)
            {
                list.Add(pool[poolIndex++]);
            }

            hands[seat] = list;
        }

        var deck = new List<Card>();

        while (poolIndex < pool.Count)
        {
            deck.Add(pool[poolIndex++]);
        }

        if (publicView.VisibleTrumpCard is not null && deck.Count < publicView.DeckRemainingCount)
        {
            deck.Add(publicView.VisibleTrumpCard);
        }

        var currentTrick = publicView.CurrentTrick
            .Select(play => (play.SeatIndex, play.Cards))
            .ToList();

        var seatPoints = new int[seatCount];

        for (var seat = 0; seat < seatCount; seat++)
        {
            seatPoints[seat] = publicView.HandPointsBySeat[seat];
        }

        Dictionary<Team, int>? teamPoints = publicView.IsTeamMode
            ? new Dictionary<Team, int>(publicView.HandPointsByTeam!)
            : null;

        return new SimState
        {
            SeatCount = seatCount,
            HandSize = publicView.HandSize,
            ViewerSeatIndex = viewerSeat,
            ActiveSeat = viewerSeat,
            Hands = hands,
            Deck = deck,
            CurrentTrick = currentTrick,
            WinningSeat = publicView.CurrentWinningSeatIndex ?? viewerSeat,
            WinningCards = publicView.CurrentTrick.FirstOrDefault(play => play.IsCurrentlyWinning)?.Cards,
            RequiredCount = publicView.RequiredCardCount,
            SeatPoints = seatPoints,
            TeamPoints = teamPoints,
        };
    }

    private static void RefillSimHands(SimState sim, int winner)
    {
        var deckIndex = 0;

        while (deckIndex < sim.Deck.Count)
        {
            var dealt = false;

            for (var offset = 0; offset < sim.SeatCount && deckIndex < sim.Deck.Count; offset++)
            {
                var seat = (winner + offset) % sim.SeatCount;

                if (sim.Hands[seat].Count < sim.HandSize)
                {
                    sim.Hands[seat].Add(sim.Deck[deckIndex++]);
                    dealt = true;
                }
            }

            if (!dealt)
            {
                break;
            }
        }

        if (deckIndex > 0)
        {
            sim.Deck.RemoveRange(0, deckIndex);
        }
    }

    private static void RemoveCards(List<Card> hand, IReadOnlyList<Card> cards)
    {
        for (var i = 0; i < cards.Count; i++)
        {
            hand.Remove(cards[i]);
        }
    }

    private static List<Card> BuildUnseenCards(IReadOnlyList<Card> hand, BuraPublicView publicView)
    {
        var seen = new HashSet<Card>(hand);

        foreach (var card in publicView.PlayedCards)
        {
            seen.Add(card);
        }

        foreach (var play in publicView.CurrentTrick)
        {
            foreach (var card in play.Cards)
            {
                seen.Add(card);
            }
        }

        if (publicView.VisibleTrumpCard is not null)
        {
            seen.Add(publicView.VisibleTrumpCard);
        }

        var unseen = new List<Card>(Deck36.Length - seen.Count);

        for (var i = 0; i < Deck36.Length; i++)
        {
            if (!seen.Contains(Deck36[i]))
            {
                unseen.Add(Deck36[i]);
            }
        }

        return unseen;
    }

    private static bool CanUnseenBeatPlay(
        IReadOnlyList<Card> unseenCards,
        IReadOnlyList<Card> targetPlay,
        Suit trumpSuit)
    {
        var needed = targetPlay.Count;

        if (unseenCards.Count < needed)
        {
            return false;
        }

        if (needed == 1)
        {
            return unseenCards.Any(card => BuraCardRules.CardBeats(card, targetPlay[0], trumpSuit));
        }

        // For 2 or 3 cards, check if each target card has enough distinct unseen beaters.
        var assigned = new bool[unseenCards.Count];

        return CanMatchBeaters(unseenCards, targetPlay, trumpSuit, 0, assigned);
    }

    private static bool CanMatchBeaters(
        IReadOnlyList<Card> unseenCards,
        IReadOnlyList<Card> targetPlay,
        Suit trumpSuit,
        int targetIndex,
        bool[] assigned)
    {
        if (targetIndex == targetPlay.Count)
        {
            return true;
        }

        var target = targetPlay[targetIndex];

        for (var i = 0; i < unseenCards.Count; i++)
        {
            if (!assigned[i] && BuraCardRules.CardBeats(unseenCards[i], target, trumpSuit))
            {
                assigned[i] = true;

                if (CanMatchBeaters(unseenCards, targetPlay, trumpSuit, targetIndex + 1, assigned))
                {
                    return true;
                }

                assigned[i] = false;
            }
        }

        return false;
    }

    private static int GetOwnPoints(BuraPublicView publicView, int seatIndex)
    {
        if (publicView.IsTeamMode)
        {
            var team = publicView.Seats.GetSeat(seatIndex).Team!.Value;
            return publicView.HandPointsByTeam![team];
        }

        return publicView.HandPointsBySeat[seatIndex];
    }

    private static int GetMaxOpponentPoints(BuraPublicView publicView, int seatIndex)
    {
        if (publicView.IsTeamMode)
        {
            var ownTeam = publicView.Seats.GetSeat(seatIndex).Team!.Value;
            var opposingTeam = ownTeam == Team.TeamA ? Team.TeamB : Team.TeamA;
            return publicView.HandPointsByTeam![opposingTeam];
        }

        var max = 0;

        foreach (var kvp in publicView.HandPointsBySeat)
        {
            if (kvp.Key != seatIndex && kvp.Value > max)
            {
                max = kvp.Value;
            }
        }

        return max;
    }

    private static int GetSimSidePoints(SimState sim, BuraPublicView publicView, int seatIndex)
    {
        if (publicView.IsTeamMode)
        {
            var team = publicView.Seats.GetSeat(seatIndex).Team!.Value;
            return sim.TeamPoints![team];
        }

        return sim.SeatPoints[seatIndex];
    }

    private static int GetSimMaxOpponentPoints(SimState sim, BuraPublicView publicView, int seatIndex)
    {
        if (publicView.IsTeamMode)
        {
            var ownTeam = publicView.Seats.GetSeat(seatIndex).Team!.Value;
            var opposingTeam = ownTeam == Team.TeamA ? Team.TeamB : Team.TeamA;
            return sim.TeamPoints![opposingTeam];
        }

        var max = 0;

        for (var i = 0; i < sim.SeatPoints.Length; i++)
        {
            if (i != seatIndex && sim.SeatPoints[i] > max)
            {
                max = sim.SeatPoints[i];
            }
        }

        return max;
    }

    private static bool IsFollowPhase(BuraPublicView publicView)
        => string.Equals(publicView.Phase, nameof(BuraPhase.Follow), StringComparison.Ordinal);

    private static bool IsDoubleResponsePhase(BuraPublicView publicView)
        => string.Equals(publicView.Phase, nameof(BuraPhase.DoubleResponse), StringComparison.Ordinal);

    private static bool IsPartnerCurrentlyWinning(BuraPublicView publicView, int viewerSeatIndex)
    {
        if (!publicView.IsTeamMode || !publicView.CurrentWinningSeatIndex.HasValue)
        {
            return false;
        }

        return publicView.Seats.AreTeammates(viewerSeatIndex, publicView.CurrentWinningSeatIndex.Value);
    }

    private static int CountRemainingOpponentsInTrick(BuraPublicView publicView, int viewerSeatIndex)
    {
        var seatCount = publicView.Seats.Count;
        var acted = new HashSet<int>(publicView.CurrentTrick.Select(play => play.SeatIndex))
        {
            viewerSeatIndex,
        };

        var remaining = 0;

        for (var seat = 0; seat < seatCount; seat++)
        {
            if (!acted.Contains(seat) && !publicView.Seats.AreTeammates(viewerSeatIndex, seat))
            {
                remaining++;
            }
        }

        return remaining;
    }

    private static IReadOnlyList<Card> GetCurrentWinningCards(BuraPublicView publicView)
        => publicView.CurrentTrick.First(play => play.IsCurrentlyWinning).Cards;

    private static int GetCurrentTrickPoints(BuraPublicView publicView)
        => publicView.CurrentTrick.Sum(play => BuraCardRules.GetPoints(play.Cards));

    private static int CountTrumps(IReadOnlyList<Card> cards, Suit trumpSuit)
    {
        var count = 0;

        for (var i = 0; i < cards.Count; i++)
        {
            if (cards[i].Suit == trumpSuit)
            {
                count++;
            }
        }

        return count;
    }

    private static int SumRankStrength(IReadOnlyList<Card> cards)
    {
        var total = 0;

        for (var i = 0; i < cards.Count; i++)
        {
            total += BuraCardRules.GetRankStrength(cards[i].Rank!.Value);
        }

        return total;
    }

    private static bool IsHighRank(Rank rank)
        => rank is Rank.Ace or Rank.Ten or Rank.King;

    private static bool ContainsAction(IReadOnlyList<BuraAction> legal, BuraAction action)
    {
        for (var i = 0; i < legal.Count; i++)
        {
            if (legal[i] == action)
            {
                return true;
            }
        }

        return false;
    }

    private static Card[] BuildDeck36()
    {
        var deck = CryptographicDeck.CreateDeck36();
        return deck.RemainingCards.ToArray();
    }

    private sealed class SimState
    {
        public required int SeatCount { get; init; }

        public required int HandSize { get; init; }

        public required int ViewerSeatIndex { get; init; }

        public required int ActiveSeat { get; set; }

        public required List<Card>[] Hands { get; init; }

        public required List<Card> Deck { get; init; }

        public required List<(int SeatIndex, IReadOnlyList<Card> Cards)> CurrentTrick { get; init; }

        public required int WinningSeat { get; set; }

        public required IReadOnlyList<Card>? WinningCards { get; set; }

        public required int? RequiredCount { get; set; }

        public required int[] SeatPoints { get; init; }

        public required Dictionary<Team, int>? TeamPoints { get; init; }

        public SimState Clone()
            => new()
            {
                SeatCount = SeatCount,
                HandSize = HandSize,
                ViewerSeatIndex = ViewerSeatIndex,
                ActiveSeat = ActiveSeat,
                Hands = Hands.Select(hand => new List<Card>(hand)).ToArray(),
                Deck = new List<Card>(Deck),
                CurrentTrick = new List<(int SeatIndex, IReadOnlyList<Card> Cards)>(CurrentTrick),
                WinningSeat = WinningSeat,
                WinningCards = WinningCards,
                RequiredCount = RequiredCount,
                SeatPoints = (int[])SeatPoints.Clone(),
                TeamPoints = TeamPoints is null ? null : new Dictionary<Team, int>(TeamPoints),
            };
    }
}
