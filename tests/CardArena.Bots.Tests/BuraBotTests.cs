using System.Diagnostics;
using CardArena.Bots.Bura;
using CardArena.Core.Bots;
using CardArena.Core.Cards;
using CardArena.Core.Engine;
using CardArena.Core.Table;
using CardArena.Engines.Bura;
using FluentAssertions;

namespace CardArena.Bots.Tests;

/// <summary>
/// Automated simulation, timing, and strategy tests for <see cref="BuraBotStrategy"/> across
/// Easy, Medium, and Hard difficulties in 1v1, 3-player, and 2v2 co-op modes.
/// </summary>
public sealed class BuraBotTests
{
    private readonly BuraEngine _engine = new();
    private readonly BuraBotStrategy _bot = new();

    [Theory]
    [InlineData(BotDifficulty.Easy)]
    [InlineData(BotDifficulty.Medium)]
    [InlineData(BotDifficulty.Hard)]
    public async Task Bots_NeverReturnIllegalAction_Across100PlusRandomizedHands(BotDifficulty difficulty)
    {
        const int handCount = 102; // 34 each of 1v1, 3-player, 2v2 co-op.

        for (var i = 0; i < handCount; i++)
        {
            var mode = i % 3;
            var (seatCount, isTeamMode) = mode switch
            {
                0 => (2, false),
                1 => (3, false),
                _ => (4, true),
            };

            var rng = new SeededRandomSource(1000 + ((int)difficulty * 10000) + i);
            var state = _engine.CreateInitialState(CreateSetup(seatCount, isTeamMode, difficulty), rng);
            var steps = 0;

            while (!_engine.IsGameOver(state))
            {
                steps++;
                steps.Should().BeLessThan(200, "hand {0} in mode {1} should terminate without deadlock", i, mode);

                var seat = state.ActiveSeatIndex!.Value;
                var view = _engine.ProjectView(state, seat);

                var action = await _bot.ChooseActionAsync(view, difficulty, rng);

                view.LegalActions.Should().Contain(
                    action,
                    "bot ({0}) must only choose from legal actions",
                    difficulty);

                var transition = _engine.ApplyAction(state, seat, action, rng);
                transition.IsValid.Should().BeTrue(
                    "bot action {0} must be accepted by engine (error: {1})",
                    action,
                    transition.ErrorMessage);

                state = transition.NewState;
            }
        }
    }

    [Fact]
    public async Task HardBot_StaysWithin300msBudgetPerMove()
    {
        var rng = new SeededRandomSource(9999);
        var state = _engine.CreateInitialState(CreateSetup(4, true, BotDifficulty.Hard), rng);
        var stopwatch = new Stopwatch();
        var moves = 0;

        while (!_engine.IsGameOver(state) && moves < 80)
        {
            var seat = state.ActiveSeatIndex!.Value;
            var view = _engine.ProjectView(state, seat);

            stopwatch.Restart();
            var action = await _bot.ChooseActionAsync(view, BotDifficulty.Hard, rng);
            stopwatch.Stop();

            stopwatch.ElapsedMilliseconds.Should().BeLessThanOrEqualTo(300);

            var transition = _engine.ApplyAction(state, seat, action, rng);
            transition.IsValid.Should().BeTrue();
            state = transition.NewState;
            moves++;
        }

        moves.Should().BeGreaterThan(0);
    }

    [Theory]
    [InlineData(BotDifficulty.Medium)]
    [InlineData(BotDifficulty.Hard)]
    public async Task MediumAndHardBots_AlwaysDeclareBuraWhenLegal(BotDifficulty difficulty)
    {
        var rng = new SeededRandomSource(42);
        var baseState = _engine.CreateInitialState(CreateSetup(2, false, difficulty), rng);
        var buraHand = new[]
        {
            Card.Standard(Suit.Hearts, Rank.Six),
            Card.Standard(Suit.Hearts, Rank.Seven),
            Card.Standard(Suit.Hearts, Rank.Ace),
        };
        var state = baseState with
        {
            TrumpSuit = Suit.Hearts,
            Hands = new Dictionary<int, IReadOnlyList<Card>>
            {
                [0] = buraHand,
                [1] = baseState.Hands[1],
            }.AsReadOnly(),
        };

        var view = _engine.ProjectView(state, 0);
        var action = await _bot.ChooseActionAsync(view, difficulty, rng);

        action.Should().Be(BuraAction.DeclareBura());
    }

    [Theory]
    [InlineData(BotDifficulty.Medium)]
    [InlineData(BotDifficulty.Hard)]
    public async Task MediumAndHardBots_DeclareStopAt31AndNeverBelow31(BotDifficulty difficulty)
    {
        var rng = new SeededRandomSource(77);
        var baseState = _engine.CreateInitialState(CreateSetup(2, false, difficulty), rng);

        var at31 = baseState with
        {
            HandPointsBySeat = new Dictionary<int, int> { [0] = 31, [1] = 10 }.AsReadOnly(),
        };
        var stopAction = await _bot.ChooseActionAsync(_engine.ProjectView(at31, 0), difficulty, rng);
        stopAction.Should().Be(BuraAction.DeclareStop());

        var at30 = baseState with
        {
            HandPointsBySeat = new Dictionary<int, int> { [0] = 30, [1] = 10 }.AsReadOnly(),
        };
        var playAction = await _bot.ChooseActionAsync(_engine.ProjectView(at30, 0), difficulty, rng);
        playAction.Should().NotBe(BuraAction.DeclareStop());
    }

    [Fact]
    public async Task HardBot_In2v2_FeedsHighestPointNonTrumpWhenPartnerIsWinningLastToAct()
    {
        var rng = new SeededRandomSource(88);
        var baseState = _engine.CreateInitialState(CreateSetup(4, true, BotDifficulty.Hard), rng);
        var trump = Suit.Spades;

        var viewerHand = new[]
        {
            Card.Standard(Suit.Hearts, Rank.Ace),   // 11 pts non-trump — feed this!
            Card.Standard(Suit.Clubs, Rank.Six),    // 0 pts
            Card.Standard(Suit.Diamonds, Rank.Six), // 0 pts
        };

        var trick = new BuraTrickPlay[]
        {
            new(SeatIndex: 0, [Card.Standard(Suit.Spades, Rank.Ace)], IsCurrentlyWinning: true), // Partner winning!
            new(SeatIndex: 1, [Card.Standard(Suit.Clubs, Rank.Seven)], IsCurrentlyWinning: false),
            new(SeatIndex: 3, [Card.Standard(Suit.Diamonds, Rank.Seven)], IsCurrentlyWinning: false),
        };

        var state = baseState with
        {
            TrumpSuit = trump,
            Phase = BuraPhase.Follow,
            ActiveSeatIndex = 2,
            TrickLeaderSeatIndex = 0,
            CurrentTrick = trick,
            CurrentWinningSeatIndex = 0,
            CurrentWinningCards = [Card.Standard(Suit.Spades, Rank.Ace)],
            RequiredCardCount = 1,
            Hands = new Dictionary<int, IReadOnlyList<Card>>
            {
                [0] = [Card.Standard(Suit.Hearts, Rank.Seven), Card.Standard(Suit.Hearts, Rank.Eight)],
                [1] = [Card.Standard(Suit.Clubs, Rank.Eight), Card.Standard(Suit.Clubs, Rank.Nine)],
                [2] = viewerHand,
                [3] = [Card.Standard(Suit.Diamonds, Rank.Eight), Card.Standard(Suit.Diamonds, Rank.Nine)],
            }.AsReadOnly(),
        };

        var view = _engine.ProjectView(state, 2);
        var action = await _bot.ChooseActionAsync(view, BotDifficulty.Hard, rng);

        action.Should().Be(BuraAction.Play(Card.Standard(Suit.Hearts, Rank.Ace)));
    }

    [Theory]
    [InlineData(BotDifficulty.Easy)]
    [InlineData(BotDifficulty.Medium)]
    [InlineData(BotDifficulty.Hard)]
    public async Task Bots_FiveCardBura_NeverReturnIllegalAction_Across100PlusRandomizedHands(BotDifficulty difficulty)
    {
        const int handCount = 102; // 34 each of 1v1, 3-player, 2v2 co-op.

        for (var i = 0; i < handCount; i++)
        {
            var mode = i % 3;
            var (seatCount, isTeamMode) = mode switch
            {
                0 => (2, false),
                1 => (3, false),
                _ => (4, true),
            };

            var rng = new SeededRandomSource(5000 + ((int)difficulty * 10000) + i);
            var state = _engine.CreateInitialState(CreateSetup(seatCount, isTeamMode, difficulty, handSize: 5), rng);
            var steps = 0;

            while (!_engine.IsGameOver(state))
            {
                steps++;
                steps.Should().BeLessThan(200, "5-card hand {0} in mode {1} should terminate without deadlock", i, mode);

                var seat = state.ActiveSeatIndex!.Value;
                var view = _engine.ProjectView(state, seat);

                var action = await _bot.ChooseActionAsync(view, difficulty, rng);

                view.LegalActions.Should().Contain(
                    action,
                    "bot ({0}) must only choose from legal actions in 5-card Bura",
                    difficulty);

                var transition = _engine.ApplyAction(state, seat, action, rng);
                transition.IsValid.Should().BeTrue(
                    "bot action {0} must be accepted by engine in 5-card Bura (error: {1})",
                    action,
                    transition.ErrorMessage);

                state = transition.NewState;
            }
        }
    }

    [Fact]
    public async Task HardBot_FiveCard2v2_StaysWithin300msBudgetPerMove()
    {
        var rng = new SeededRandomSource(12345);
        var state = _engine.CreateInitialState(CreateSetup(4, true, BotDifficulty.Hard, handSize: 5), rng);
        var stopwatch = new Stopwatch();
        var moves = 0;

        while (!_engine.IsGameOver(state) && moves < 60)
        {
            var seat = state.ActiveSeatIndex!.Value;
            var view = _engine.ProjectView(state, seat);

            stopwatch.Restart();
            var action = await _bot.ChooseActionAsync(view, BotDifficulty.Hard, rng);
            stopwatch.Stop();

            stopwatch.ElapsedMilliseconds.Should().BeLessThanOrEqualTo(300);

            var transition = _engine.ApplyAction(state, seat, action, rng);
            transition.IsValid.Should().BeTrue();
            state = transition.NewState;
            moves++;
        }

        moves.Should().BeGreaterThan(0);
    }

    private static GameSetup CreateSetup(
        int seatCount,
        bool isTeamMode,
        BotDifficulty difficulty,
        int handSize = 3)
    {
        var seats = Enumerable.Range(0, seatCount)
            .Select(i => new Seat(i, null, $"Bot {i}", IsBot: true, BotDifficulty: difficulty))
            .ToArray();

        return new GameSetup(
            TableId: Guid.NewGuid(),
            GameType: GameType.Bura,
            Seats: SeatLayout.Create(seats, isTeamMode),
            BaseStake: 1m,
            Options: new Dictionary<string, string> { [BuraEngine.HandSizeOption] = handSize.ToString() });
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
