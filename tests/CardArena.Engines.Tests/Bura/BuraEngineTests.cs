using System.Text.Json;
using System.Text.Json.Serialization;
using CardArena.Core.Cards;
using CardArena.Core.Engine;
using CardArena.Core.Table;
using CardArena.Engines.Bura;
using FluentAssertions;

namespace CardArena.Engines.Tests.Bura;

/// <summary>
/// Deterministic tests for <see cref="BuraEngine"/> covering 1v1, 3-player, and 2v2 co-op rules,
/// exact 31-point Stop, Bura instant win, Davi/Se doubling, deck exhaustion, draws, multi-hand
/// matches, information hiding, and illegal action rejection.
/// </summary>
public sealed class BuraEngineTests
{
    private readonly BuraEngine _engine = new();

    [Theory]
    [InlineData(2, false, 30)]
    [InlineData(3, false, 27)]
    [InlineData(4, true, 24)]
    public void CreateInitialState_SetsExpectedDeckAndHandCounts(int seatCount, bool isTeamMode, int expectedDeckCount)
    {
        var setup = CreateSetup(seatCount, isTeamMode);
        var state = _engine.CreateInitialState(setup, new SeededRandomSource(42));

        state.Phase.Should().Be(BuraPhase.Lead);
        state.ActiveSeatIndex.Should().Be(0);
        state.Deck.Should().HaveCount(expectedDeckCount);
        state.IsTrumpCardStillInDeck.Should().BeTrue();
        state.TrumpCard.Should().Be(state.Deck[^1]);
        state.TrumpSuit.Should().Be(state.TrumpCard.Suit!.Value);
        state.StakeMultiplier.Should().Be(1);
        state.Hands.Values.Should().OnlyContain(hand => hand.Count == 3);

        if (isTeamMode)
        {
            state.Seats.GetSeat(0).Team.Should().Be(Team.TeamA);
            state.Seats.GetSeat(2).Team.Should().Be(Team.TeamA);
            state.Seats.GetSeat(1).Team.Should().Be(Team.TeamB);
            state.Seats.GetSeat(3).Team.Should().Be(Team.TeamB);
            state.HandPointsByTeam.Should().NotBeNull();
        }
        else
        {
            state.HandPointsByTeam.Should().BeNull();
        }
    }

    [Fact]
    public void CreateInitialState_IsDeterministicForIdenticalSeed()
    {
        var setup = CreateSetup(2, isTeamMode: false);

        var first = _engine.CreateInitialState(setup, new SeededRandomSource(12345));
        var second = _engine.CreateInitialState(setup, new SeededRandomSource(12345));

        first.TrumpCard.Should().Be(second.TrumpCard);
        first.Deck.Should().Equal(second.Deck);
        first.Hands[0].Should().Equal(second.Hands[0]);
        first.Hands[1].Should().Equal(second.Hands[1]);
    }

    [Fact]
    public void TrickResolution_AwardsPointsAndRefillsClockwiseFromWinner()
    {
        var baseState = _engine.CreateInitialState(CreateSetup(2, false), new SeededRandomSource(7));
        var trump = Suit.Spades;

        var seat0Hand = new[]
        {
            Card.Standard(Suit.Hearts, Rank.Ace),
            Card.Standard(Suit.Clubs, Rank.Six),
            Card.Standard(Suit.Diamonds, Rank.Seven),
        };
        var seat1Hand = new[]
        {
            Card.Standard(Suit.Spades, Rank.Six), // Trump beats Ace of Hearts.
            Card.Standard(Suit.Clubs, Rank.Seven),
            Card.Standard(Suit.Diamonds, Rank.Six),
        };
        var deck = new[]
        {
            Card.Standard(Suit.Hearts, Rank.Nine), // Refills seat 1 (winner) first.
            Card.Standard(Suit.Clubs, Rank.Nine),  // Refills seat 0 second.
            Card.Standard(Suit.Spades, Rank.Nine), // Bottom trump card.
        };

        var state = baseState with
        {
            TrumpSuit = trump,
            TrumpCard = deck[^1],
            Deck = deck,
            Hands = new Dictionary<int, IReadOnlyList<Card>>
            {
                [0] = seat0Hand,
                [1] = seat1Hand,
            }.AsReadOnly(),
        };

        var rng = new SeededRandomSource(1);
        var leadResult = _engine.ApplyAction(state, 0, BuraAction.Play(seat0Hand[0]), rng);
        leadResult.IsValid.Should().BeTrue();
        leadResult.NewState.Phase.Should().Be(BuraPhase.Follow);
        leadResult.NewState.ActiveSeatIndex.Should().Be(1);

        var followResult = _engine.ApplyAction(leadResult.NewState, 1, BuraAction.Play(seat1Hand[0]), rng);
        followResult.IsValid.Should().BeTrue();

        var afterTrick = followResult.NewState;
        afterTrick.Phase.Should().Be(BuraPhase.Lead);
        afterTrick.ActiveSeatIndex.Should().Be(1);
        afterTrick.HandPointsBySeat[1].Should().Be(11);
        afterTrick.HandPointsBySeat[0].Should().Be(0);
        afterTrick.Hands[1].Should().Contain(deck[0]);
        afterTrick.Hands[0].Should().Contain(deck[1]);
        afterTrick.Deck.Should().Equal([deck[2]]);
        afterTrick.IsTrumpCardStillInDeck.Should().BeTrue();
        afterTrick.CompletedTricks.Should().ContainSingle();
        afterTrick.CompletedTricks[0].Plays.Should().HaveCount(2);
        afterTrick.CompletedTricks[0].Plays.Select(p => p.SeatIndex).Should().Equal([0, 1]);
    }

    [Fact]
    public void StopDeclaration_AtExactly31Wins_AndDoesNotAutoEnd()
    {
        var state = _engine.CreateInitialState(CreateSetup(2, false), new SeededRandomSource(10)) with
        {
            HandPointsBySeat = new Dictionary<int, int> { [0] = 31, [1] = 10 }.AsReadOnly(),
            Phase = BuraPhase.Lead,
            ActiveSeatIndex = 0,
        };

        _engine.IsGameOver(state).Should().BeFalse();

        var result = _engine.ApplyAction(state, 0, BuraAction.DeclareStop(), new SeededRandomSource(1));
        result.IsValid.Should().BeTrue();
        result.NewState.Phase.Should().Be(BuraPhase.GameOver);
        result.NewState.LastHandEndReason.Should().Be(BuraHandEndReason.DeclaredStopSuccess);
        result.NewState.WinningSeatIndex.Should().Be(0);
        result.NewState.IsDraw.Should().BeFalse();
    }

    [Fact]
    public void StopDeclaration_At30OrLessFails_AndOpponentWins()
    {
        var state1v1 = _engine.CreateInitialState(CreateSetup(2, false), new SeededRandomSource(11)) with
        {
            HandPointsBySeat = new Dictionary<int, int> { [0] = 30, [1] = 0 }.AsReadOnly(),
            Phase = BuraPhase.Lead,
            ActiveSeatIndex = 0,
        };

        var result1v1 = _engine.ApplyAction(state1v1, 0, BuraAction.DeclareStop(), new SeededRandomSource(1));
        result1v1.IsValid.Should().BeTrue();
        result1v1.NewState.LastHandEndReason.Should().Be(BuraHandEndReason.DeclaredStopFailed);
        result1v1.NewState.WinningSeatIndex.Should().Be(1);

        var state2v2 = _engine.CreateInitialState(CreateSetup(4, true), new SeededRandomSource(12)) with
        {
            HandPointsByTeam = new Dictionary<Team, int> { [Team.TeamA] = 29, [Team.TeamB] = 10 }.AsReadOnly(),
            Phase = BuraPhase.Lead,
            ActiveSeatIndex = 0,
        };

        var result2v2 = _engine.ApplyAction(state2v2, 0, BuraAction.DeclareStop(), new SeededRandomSource(1));
        result2v2.IsValid.Should().BeTrue();
        result2v2.NewState.LastHandEndReason.Should().Be(BuraHandEndReason.DeclaredStopFailed);
        result2v2.NewState.WinningTeam.Should().Be(Team.TeamB);
    }

    [Fact]
    public void DeclareBura_WhenHoldingThreeTrumps_ImmediatelyWinsHand()
    {
        var baseState = _engine.CreateInitialState(CreateSetup(2, false), new SeededRandomSource(20));
        var buraHand = new[]
        {
            Card.Standard(Suit.Clubs, Rank.Six),
            Card.Standard(Suit.Clubs, Rank.Queen),
            Card.Standard(Suit.Clubs, Rank.Ace),
        };

        var state = baseState with
        {
            TrumpSuit = Suit.Clubs,
            Hands = new Dictionary<int, IReadOnlyList<Card>>
            {
                [0] = buraHand,
                [1] = baseState.Hands[1],
            }.AsReadOnly(),
        };

        var legal = _engine.GetLegalActions(state, 0);
        legal.Should().Contain(BuraAction.DeclareBura());

        var result = _engine.ApplyAction(state, 0, BuraAction.DeclareBura(), new SeededRandomSource(1));
        result.IsValid.Should().BeTrue();
        result.NewState.Phase.Should().Be(BuraPhase.GameOver);
        result.NewState.LastHandEndReason.Should().Be(BuraHandEndReason.BuraDeclared);
        result.NewState.WinningSeatIndex.Should().Be(0);
    }

    [Fact]
    public void DaviAndSeDoubling_AlternatesOwnershipAndEnforcesCap()
    {
        var rng = new SeededRandomSource(30);
        var state = _engine.CreateInitialState(CreateSetup(2, false, baseStake: 10m), rng);

        // Seat 0 offers Davi (1 -> 2).
        var offerDavi = _engine.ApplyAction(state, 0, BuraAction.OfferDouble(), rng);
        offerDavi.IsValid.Should().BeTrue();
        offerDavi.NewState.Phase.Should().Be(BuraPhase.DoubleResponse);
        offerDavi.NewState.ActiveSeatIndex.Should().Be(1);

        // Seat 1 accepts Davi -> multiplier is now 2, seat 0 cannot immediately re-double.
        var acceptDavi = _engine.ApplyAction(offerDavi.NewState, 1, BuraAction.AcceptDouble(), rng);
        acceptDavi.IsValid.Should().BeTrue();
        acceptDavi.NewState.StakeMultiplier.Should().Be(2);
        _engine.ProjectView(acceptDavi.NewState, 0).PublicView.Should().BeOfType<BuraPublicView>()
            .Which.CurrentStake.Should().Be(20m);
        _engine.GetLegalActions(acceptDavi.NewState, 0).Should().NotContain(BuraAction.OfferDouble());

        // Seat 0 plays a card, seat 1 wins trick and leads, seat 1 can now offer Se (2 -> 3).
        var seat1LeadState = acceptDavi.NewState with
        {
            Phase = BuraPhase.Lead,
            ActiveSeatIndex = 1,
        };
        _engine.GetLegalActions(seat1LeadState, 1).Should().Contain(BuraAction.OfferDouble());

        var offerSe = _engine.ApplyAction(seat1LeadState, 1, BuraAction.OfferDouble(), rng);
        var acceptSe = _engine.ApplyAction(offerSe.NewState, 0, BuraAction.AcceptDouble(), rng);
        acceptSe.NewState.StakeMultiplier.Should().Be(3);

        // Cap at MaxStakeMultiplier (6).
        var cappedState = acceptSe.NewState with
        {
            StakeMultiplier = 6,
            LastAcceptedDoubleBySeat = 1,
            ActiveSeatIndex = 0,
            Phase = BuraPhase.Lead,
        };
        _engine.GetLegalActions(cappedState, 0).Should().NotContain(BuraAction.OfferDouble());
    }

    [Fact]
    public void DeclineDouble_EndsHandImmediatelyAtCurrentPreRaiseMultiplier()
    {
        var rng = new SeededRandomSource(31);
        var state = _engine.CreateInitialState(CreateSetup(2, false, baseStake: 10m), rng);

        // Decline Davi -> wins at 1x (10m).
        var offerDavi = _engine.ApplyAction(state, 0, BuraAction.OfferDouble(), rng).NewState;
        var declineDavi = _engine.ApplyAction(offerDavi, 1, BuraAction.DeclineDouble(), rng);
        declineDavi.NewState.LastHandEndReason.Should().Be(BuraHandEndReason.DoubleDeclined);
        declineDavi.NewState.WinningSeatIndex.Should().Be(0);
        declineDavi.Events!.OfType<BuraHandEndedEvent>().Single().AwardedStake.Should().Be(10m);

        // Accept Davi (2x), then decline Se -> wins at 2x (20m).
        var afterDavi = _engine.ApplyAction(offerDavi, 1, BuraAction.AcceptDouble(), rng).NewState with
        {
            ActiveSeatIndex = 1,
            Phase = BuraPhase.Lead,
        };
        var offerSe = _engine.ApplyAction(afterDavi, 1, BuraAction.OfferDouble(), rng).NewState;
        var declineSe = _engine.ApplyAction(offerSe, 0, BuraAction.DeclineDouble(), rng);
        declineSe.NewState.LastHandEndReason.Should().Be(BuraHandEndReason.DoubleDeclined);
        declineSe.NewState.WinningSeatIndex.Should().Be(1);
        declineSe.Events!.OfType<BuraHandEndedEvent>().Single().AwardedStake.Should().Be(20m);
    }

    [Fact]
    public void TeamMode2v2_AlternatesDoubleByTeamAndHidesPartnerAndDeckInfo()
    {
        var rng = new SeededRandomSource(40);
        var state = _engine.CreateInitialState(CreateSetup(4, true), rng);

        // Seat 0 (TeamA) offers double, seat 1 (TeamB) accepts.
        var offered = _engine.ApplyAction(state, 0, BuraAction.OfferDouble(), rng).NewState;
        offered.ActiveSeatIndex.Should().Be(1);
        var accepted = _engine.ApplyAction(offered, 1, BuraAction.AcceptDouble(), rng).NewState;

        // Seat 2 (partner on TeamA) cannot immediately re-double.
        var partnerLead = accepted with { ActiveSeatIndex = 2, Phase = BuraPhase.Lead };
        _engine.GetLegalActions(partnerLead, 2).Should().NotContain(BuraAction.OfferDouble());

        // Seat 3 (TeamB) can offer double.
        var oppLead = accepted with { ActiveSeatIndex = 3, Phase = BuraPhase.Lead };
        _engine.GetLegalActions(oppLead, 3).Should().Contain(BuraAction.OfferDouble());

        // Information hiding: seat 0's view only contains seat 0's hand; partner (seat 2),
        // opponents (1, 3), and deck cards are never exposed.
        var view0 = _engine.ProjectView(state, 0);
        var pub0 = (BuraPublicView)view0.PublicView;
        view0.Hand.Should().Equal(state.Hands[0]);
        pub0.PlayedCards.Should().BeEmpty();
        pub0.VisibleTrumpCard.Should().Be(state.TrumpCard);
        pub0.DeckRemainingCount.Should().Be(state.Deck.Count);
        pub0.HandCountsBySeat[2].Should().Be(3);

        // Ensure no card from seat 1, 2, or 3 is duplicated into viewer's hand.
        view0.Hand.Should().NotIntersectWith(state.Hands[1]);
        view0.Hand.Should().NotIntersectWith(state.Hands[2]);
        view0.Hand.Should().NotIntersectWith(state.Hands[3]);
    }

    [Fact]
    public void DeckExhaustion_ResolvesHighestScorerAndDrawTie()
    {
        var rng = new SeededRandomSource(50);
        var baseState = _engine.CreateInitialState(CreateSetup(2, false), rng);

        // 60-60 tie on final trick.
        var tieState = baseState with
        {
            TrumpSuit = Suit.Spades,
            Deck = [],
            IsTrumpCardStillInDeck = false,
            HandPointsBySeat = new Dictionary<int, int> { [0] = 60, [1] = 49 }.AsReadOnly(),
            Hands = new Dictionary<int, IReadOnlyList<Card>>
            {
                [0] = [Card.Standard(Suit.Hearts, Rank.Ace)], // 11 pts
                [1] = [Card.Standard(Suit.Spades, Rank.Six)], // 0 pts, wins trick -> 49 + 11 = 60
            }.AsReadOnly(),
            Phase = BuraPhase.Lead,
            ActiveSeatIndex = 0,
        };

        var lead = _engine.ApplyAction(tieState, 0, BuraAction.Play(Card.Standard(Suit.Hearts, Rank.Ace)), rng).NewState;
        var finish = _engine.ApplyAction(lead, 1, BuraAction.Play(Card.Standard(Suit.Spades, Rank.Six)), rng);
        finish.IsValid.Should().BeTrue();
        finish.NewState.Phase.Should().Be(BuraPhase.GameOver);
        finish.NewState.LastHandEndReason.Should().Be(BuraHandEndReason.DeckExhausted);
        finish.NewState.IsDraw.Should().BeTrue();
        finish.NewState.WinningSeatIndex.Should().BeNull();

        var viewAfter = (BuraPublicView)_engine.ProjectView(finish.NewState, 0).PublicView;
        viewAfter.VisibleTrumpCard.Should().BeNull();
    }

    [Fact]
    public void MultiHandMatch_AdvancesHandNumberUntilTargetMatchScoreReached()
    {
        var rng = new SeededRandomSource(60);
        var setup = CreateSetup(2, false, options: new Dictionary<string, string> { ["TargetMatchScore"] = "2" });
        var state = _engine.CreateInitialState(setup, rng);

        // Win hand 1 with Stop.
        var readyToStop = state with
        {
            HandPointsBySeat = new Dictionary<int, int> { [0] = 31, [1] = 0 }.AsReadOnly(),
        };
        var afterHand1 = _engine.ApplyAction(readyToStop, 0, BuraAction.DeclareStop(), rng).NewState;
        afterHand1.Phase.Should().Be(BuraPhase.Lead);
        afterHand1.HandNumber.Should().Be(2);
        afterHand1.MatchScoresBySeat[0].Should().Be(1);
        afterHand1.StakeMultiplier.Should().Be(1);

        // Win hand 2 -> match complete.
        var readyToStop2 = afterHand1 with
        {
            HandPointsBySeat = new Dictionary<int, int> { [0] = 35, [1] = 0 }.AsReadOnly(),
        };
        var afterHand2 = _engine.ApplyAction(readyToStop2, 0, BuraAction.DeclareStop(), rng).NewState;
        afterHand2.Phase.Should().Be(BuraPhase.GameOver);
        afterHand2.MatchScoresBySeat[0].Should().Be(2);
    }

    [Fact]
    public void ElevenRoundMatch_CountsDaviSeAndNormalWinsUpToEleven()
    {
        var rng = new SeededRandomSource(61);
        var setup = CreateSetup(2, false, options: new Dictionary<string, string> { ["TargetMatchScore"] = "11" });
        var state = _engine.CreateInitialState(setup, rng);

        // Round 1: normal win (+1) -> score 1.
        state = state with { HandPointsBySeat = new Dictionary<int, int> { [0] = 31, [1] = 0 }.AsReadOnly() };
        state = _engine.ApplyAction(state, 0, BuraAction.DeclareStop(), rng).NewState;
        state.Phase.Should().Be(BuraPhase.Lead);
        state.HandNumber.Should().Be(2);
        state.MatchScoresBySeat[0].Should().Be(1);
        state.LastHandAwardedRounds.Should().Be(1);
        state.StakeMultiplier.Should().Be(1);

        // Round 2: Davi accepted (2x) win (+2) -> score 3.
        state = _engine.ApplyAction(state, 0, BuraAction.OfferDouble(), rng).NewState;
        state = _engine.ApplyAction(state, 1, BuraAction.AcceptDouble(), rng).NewState;
        state.StakeMultiplier.Should().Be(2);
        state = state with { HandPointsBySeat = new Dictionary<int, int> { [0] = 32, [1] = 0 }.AsReadOnly() };
        state = _engine.ApplyAction(state, 0, BuraAction.DeclareStop(), rng).NewState;
        state.Phase.Should().Be(BuraPhase.Lead);
        state.HandNumber.Should().Be(3);
        state.MatchScoresBySeat[0].Should().Be(3);
        state.LastHandAwardedRounds.Should().Be(2);
        state.StakeMultiplier.Should().Be(1);

        // Round 3: Davi accepted (2x), Se accepted (3x) win (+3) -> score 6.
        state = _engine.ApplyAction(state, 0, BuraAction.OfferDouble(), rng).NewState;
        state = _engine.ApplyAction(state, 1, BuraAction.AcceptDouble(), rng).NewState;
        state = state with { ActiveSeatIndex = 1, Phase = BuraPhase.Lead };
        state = _engine.ApplyAction(state, 1, BuraAction.OfferDouble(), rng).NewState;
        state = _engine.ApplyAction(state, 0, BuraAction.AcceptDouble(), rng).NewState;
        state.StakeMultiplier.Should().Be(3);
        state = state with
        {
            ActiveSeatIndex = 0,
            Phase = BuraPhase.Lead,
            HandPointsBySeat = new Dictionary<int, int> { [0] = 35, [1] = 0 }.AsReadOnly(),
        };
        state = _engine.ApplyAction(state, 0, BuraAction.DeclareStop(), rng).NewState;
        state.Phase.Should().Be(BuraPhase.Lead);
        state.HandNumber.Should().Be(4);
        state.MatchScoresBySeat[0].Should().Be(6);
        state.LastHandAwardedRounds.Should().Be(3);
        state.StakeMultiplier.Should().Be(1);

        // Round 4: Se accepted (3x) win (+3) -> score 9 (still playing).
        state = state with
        {
            StakeMultiplier = 3,
            HandPointsBySeat = new Dictionary<int, int> { [0] = 31, [1] = 0 }.AsReadOnly(),
        };
        state = _engine.ApplyAction(state, 0, BuraAction.DeclareStop(), rng).NewState;
        state.Phase.Should().Be(BuraPhase.Lead);
        state.MatchScoresBySeat[0].Should().Be(9);
        state.LastHandAwardedRounds.Should().Be(3);

        // Round 5: Se accepted (3x) win (+3) -> score 12 (>= 11, GameOver!).
        state = state with
        {
            StakeMultiplier = 3,
            HandPointsBySeat = new Dictionary<int, int> { [0] = 31, [1] = 0 }.AsReadOnly(),
        };
        state = _engine.ApplyAction(state, 0, BuraAction.DeclareStop(), rng).NewState;
        state.Phase.Should().Be(BuraPhase.GameOver);
        state.MatchScoresBySeat[0].Should().Be(12);
        state.LastHandAwardedRounds.Should().Be(3);
        state.WinningSeatIndex.Should().Be(0);
    }

    [Fact]
    public void ApplyAction_RejectsIllegalMovesWithoutMutatingState()
    {
        var rng = new SeededRandomSource(70);
        var state = _engine.CreateInitialState(CreateSetup(2, false), rng);

        // Wrong turn.
        var wrongTurn = _engine.ApplyAction(state, 1, BuraAction.DeclareStop(), rng);
        wrongTurn.IsValid.Should().BeFalse();
        wrongTurn.NewState.Should().BeSameAs(state);

        // Card not in hand.
        var missingCard = CryptographicDeck.CreateDeck36().RemainingCards
            .First(c => !state.Hands[0].Contains(c));
        var notInHand = _engine.ApplyAction(state, 0, BuraAction.Play(missingCard), rng);
        notInHand.IsValid.Should().BeFalse();
        notInHand.NewState.Should().BeSameAs(state);

        // Wrong follow card count.
        var ledTwoOrOne = _engine.ApplyAction(state, 0, BuraAction.Play(state.Hands[0][0]), rng).NewState;
        var wrongFollowCount = _engine.ApplyAction(
            ledTwoOrOne,
            1,
            BuraAction.Play(ledTwoOrOne.Hands[1][0], ledTwoOrOne.Hands[1][1]),
            rng);
        wrongFollowCount.IsValid.Should().BeFalse();
        wrongFollowCount.NewState.Should().BeSameAs(ledTwoOrOne);

        // Illegal double during follow phase.
        var illegalDouble = _engine.ApplyAction(ledTwoOrOne, 1, BuraAction.OfferDouble(), rng);
        illegalDouble.IsValid.Should().BeFalse();
        illegalDouble.NewState.Should().BeSameAs(ledTwoOrOne);
    }

    [Fact]
    public void ProjectView_JsonSerializationWithConcretePublicViewConverter_PreservesBuraFields()
    {
        var state = _engine.CreateInitialState(CreateSetup(2, false), new SeededRandomSource(99));
        var view = _engine.ProjectView(state, 0);

        var options = new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        };
        options.Converters.Add(new JsonStringEnumConverter());
        options.Converters.Add(new TestPublicViewJsonConverter());

        var json = JsonSerializer.Serialize(view, options);
        using var doc = JsonDocument.Parse(json);
        var publicView = doc.RootElement.GetProperty("publicView");

        publicView.TryGetProperty("seats", out _).Should().BeTrue();
        publicView.TryGetProperty("trumpSuit", out _).Should().BeTrue();
        publicView.TryGetProperty("visibleTrumpCard", out _).Should().BeTrue();
        publicView.TryGetProperty("deckRemainingCount", out _).Should().BeTrue();
        publicView.TryGetProperty("handCountsBySeat", out _).Should().BeTrue();
        publicView.TryGetProperty("currentTrick", out _).Should().BeTrue();
        publicView.TryGetProperty("completedTricks", out _).Should().BeTrue();
        publicView.TryGetProperty("handPointsBySeat", out _).Should().BeTrue();
        publicView.TryGetProperty("currentStake", out _).Should().BeTrue();
        publicView.TryGetProperty("stakeMultiplier", out _).Should().BeTrue();
        publicView.TryGetProperty("handSize", out _).Should().BeTrue();
    }

    [Theory]
    [InlineData(2, false, 26)]
    [InlineData(3, false, 21)]
    [InlineData(4, true, 16)]
    public void CreateInitialState_FiveCardHand_SetsExpectedDeckAndHandCounts(
        int seatCount,
        bool isTeamMode,
        int expectedDeckCount)
    {
        var options = new Dictionary<string, string> { [BuraEngine.HandSizeOption] = "5" };
        var setup = CreateSetup(seatCount, isTeamMode, options: options);
        var state = _engine.CreateInitialState(setup, new SeededRandomSource(42));

        state.HandSize.Should().Be(5);
        state.Deck.Should().HaveCount(expectedDeckCount);
        state.Hands.Values.Should().OnlyContain(hand => hand.Count == 5);

        var pub = (BuraPublicView)_engine.ProjectView(state, 0).PublicView;
        pub.HandSize.Should().Be(5);
    }

    [Theory]
    [InlineData("0")]
    [InlineData("2")]
    [InlineData("4")]
    [InlineData("6")]
    [InlineData("abc")]
    public void CreateInitialState_InvalidHandSizeOption_Throws(string rawHandSize)
    {
        var options = new Dictionary<string, string> { [BuraEngine.HandSizeOption] = rawHandSize };
        var setup = CreateSetup(2, false, options: options);

        var act = () => _engine.CreateInitialState(setup, new SeededRandomSource(1));
        act.Should().Throw<ArgumentException>();
    }

    [Fact]
    public void FiveCardBura_RefillsToFiveAndRequiresFiveTrumpsForDeclareBura()
    {
        var options = new Dictionary<string, string> { [BuraEngine.HandSizeOption] = "5" };
        var baseState = _engine.CreateInitialState(CreateSetup(2, false, options: options), new SeededRandomSource(7));
        var trump = Suit.Hearts;

        Card[] fourTrumpsOneOff =
        [
            Card.Standard(Suit.Hearts, Rank.Six),
            Card.Standard(Suit.Hearts, Rank.Seven),
            Card.Standard(Suit.Hearts, Rank.Eight),
            Card.Standard(Suit.Hearts, Rank.Nine),
            Card.Standard(Suit.Clubs, Rank.Six),
        ];

        var fourTrumpState = baseState with
        {
            TrumpSuit = trump,
            Hands = new Dictionary<int, IReadOnlyList<Card>>
            {
                [0] = fourTrumpsOneOff,
                [1] = baseState.Hands[1],
            }.AsReadOnly(),
        };

        _engine.GetLegalActions(fourTrumpState, 0).Should().NotContain(BuraAction.DeclareBura());

        Card[] fiveTrumps =
        [
            Card.Standard(Suit.Hearts, Rank.Six),
            Card.Standard(Suit.Hearts, Rank.Seven),
            Card.Standard(Suit.Hearts, Rank.Eight),
            Card.Standard(Suit.Hearts, Rank.Nine),
            Card.Standard(Suit.Hearts, Rank.Jack),
        ];

        var fiveTrumpState = baseState with
        {
            TrumpSuit = trump,
            Hands = new Dictionary<int, IReadOnlyList<Card>>
            {
                [0] = fiveTrumps,
                [1] = baseState.Hands[1],
            }.AsReadOnly(),
        };

        _engine.GetLegalActions(fiveTrumpState, 0).Should().Contain(BuraAction.DeclareBura());

        var buraResult = _engine.ApplyAction(fiveTrumpState, 0, BuraAction.DeclareBura(), new SeededRandomSource(1));
        buraResult.IsValid.Should().BeTrue();
        buraResult.NewState.LastHandEndReason.Should().Be(BuraHandEndReason.BuraDeclared);

        // Verify refill back to 5 cards after a 2-card trick.
        var rng = new SeededRandomSource(2);
        var leadCards = new[] { fourTrumpsOneOff[0], fourTrumpsOneOff[1] };
        var followCards = baseState.Hands[1].Take(2).ToArray();
        var afterLead = _engine.ApplyAction(fourTrumpState, 0, BuraAction.Play(leadCards), rng);
        afterLead.IsValid.Should().BeTrue();
        var afterFollow = _engine.ApplyAction(afterLead.NewState, 1, BuraAction.Play(followCards), rng);
        afterFollow.IsValid.Should().BeTrue();
        afterFollow.NewState.Hands[0].Should().HaveCount(5);
        afterFollow.NewState.Hands[1].Should().HaveCount(5);
    }

    [Fact]
    public void FiveCardBura_MultiHandMatch_PreservesHandSize()
    {
        var options = new Dictionary<string, string>
        {
            [BuraEngine.HandSizeOption] = "5",
            ["TargetMatchScore"] = "2",
        };
        var rng = new SeededRandomSource(11);
        var state = _engine.CreateInitialState(CreateSetup(2, false, options: options), rng);

        var readyToStop = state with
        {
            HandPointsBySeat = new Dictionary<int, int> { [0] = 31, [1] = 0 }.AsReadOnly(),
        };

        var afterHand1 = _engine.ApplyAction(readyToStop, 0, BuraAction.DeclareStop(), rng);
        afterHand1.IsValid.Should().BeTrue();
        afterHand1.NewState.HandNumber.Should().Be(2);
        afterHand1.NewState.HandSize.Should().Be(5);
        afterHand1.NewState.Hands.Values.Should().OnlyContain(hand => hand.Count == 5);
        afterHand1.NewState.Deck.Should().HaveCount(26);
    }

    private sealed class TestPublicViewJsonConverter : JsonConverter<IGamePublicView>
    {
        public override IGamePublicView? Read(
            ref Utf8JsonReader reader,
            Type typeToConvert,
            JsonSerializerOptions options)
            => throw new NotSupportedException();

        public override void Write(
            Utf8JsonWriter writer,
            IGamePublicView value,
            JsonSerializerOptions options)
            => JsonSerializer.Serialize(writer, value, value.GetType(), options);
    }

    private static GameSetup CreateSetup(
        int seatCount,
        bool isTeamMode,
        decimal baseStake = 1m,
        IReadOnlyDictionary<string, string>? options = null)
    {
        var seats = Enumerable.Range(0, seatCount)
            .Select(i => new Seat(i, Guid.NewGuid(), $"Player {i}", IsBot: false))
            .ToArray();

        return new GameSetup(
            TableId: Guid.NewGuid(),
            GameType: GameType.Bura,
            Seats: SeatLayout.Create(seats, isTeamMode),
            BaseStake: baseStake,
            Options: options);
    }

    private sealed class SeededRandomSource(int seed) : IRandomSource
    {
        private ulong _state = (ulong)(uint)seed + 0x9E3779B97F4A7C15UL;

        public int NextInt(int maxExclusive)
        {
            ArgumentOutOfRangeException.ThrowIfNegativeOrZero(maxExclusive);
            return (int)(NextUInt64() % (ulong)maxExclusive);
        }

        public int NextInt(int minInclusive, int maxExclusive)
        {
            if (minInclusive >= maxExclusive)
            {
                throw new ArgumentOutOfRangeException(nameof(maxExclusive));
            }

            return minInclusive + NextInt(maxExclusive - minInclusive);
        }

        private ulong NextUInt64()
        {
            _state += 0x9E3779B97F4A7C15UL;
            var z = _state;
            z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9UL;
            z = (z ^ (z >> 27)) * 0x94D049BB133111EBUL;
            return z ^ (z >> 31);
        }
    }
}
