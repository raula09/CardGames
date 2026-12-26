using CardArena.Core.Cards;
using CardArena.Engines.Bura;
using FluentAssertions;

namespace CardArena.Engines.Tests.Bura;

/// <summary>
/// Deterministic tests for <see cref="BuraCardRules"/>: point values, rank strength ordering,
/// beating logic (single and multi-card permutations), and valid lead combinations.
/// </summary>
public sealed class BuraRulesAndScoringTests
{
    [Theory]
    [InlineData(Rank.Ace, 11)]
    [InlineData(Rank.Ten, 10)]
    [InlineData(Rank.King, 4)]
    [InlineData(Rank.Queen, 3)]
    [InlineData(Rank.Jack, 2)]
    [InlineData(Rank.Nine, 0)]
    [InlineData(Rank.Eight, 0)]
    [InlineData(Rank.Seven, 0)]
    [InlineData(Rank.Six, 0)]
    public void GetPointValue_ReturnsTraditionalBuraValues(Rank rank, int expectedPoints)
    {
        var card = Card.Standard(Suit.Hearts, rank);

        BuraCardRules.GetPointValue(card).Should().Be(expectedPoints);
    }

    [Fact]
    public void GetPoints_Full36CardDeck_SumsTo120()
    {
        var deck = CryptographicDeck.CreateDeck36();

        BuraCardRules.GetPoints(deck.RemainingCards).Should().Be(120);
    }

    [Fact]
    public void GetPointValue_RejectsJokerAndRanksBelowSix()
    {
        var actJoker = () => BuraCardRules.GetPointValue(Card.Joker(JokerColor.Red));
        var actFive = () => BuraCardRules.GetPointValue(Card.Standard(Suit.Spades, Rank.Five));

        actJoker.Should().Throw<ArgumentException>();
        actFive.Should().Throw<ArgumentException>();
    }

    [Fact]
    public void GetRankStrength_OrdersTenAboveKing()
    {
        Rank[] expectedAscending =
        [
            Rank.Six,
            Rank.Seven,
            Rank.Eight,
            Rank.Nine,
            Rank.Jack,
            Rank.Queen,
            Rank.King,
            Rank.Ten,
            Rank.Ace,
        ];

        for (var i = 1; i < expectedAscending.Length; i++)
        {
            var lower = expectedAscending[i - 1];
            var higher = expectedAscending[i];

            BuraCardRules.GetRankStrength(higher)
                .Should()
                .BeGreaterThan(BuraCardRules.GetRankStrength(lower), "{0} must beat {1} in Bura", higher, lower);
        }

        BuraCardRules.CardBeats(
            Card.Standard(Suit.Clubs, Rank.Ten),
            Card.Standard(Suit.Clubs, Rank.King),
            Suit.Spades).Should().BeTrue();
    }

    [Fact]
    public void CardBeats_HandlesSameSuitTrumpAndOffSuit()
    {
        var trump = Suit.Spades;

        BuraCardRules.CardBeats(
            Card.Standard(Suit.Hearts, Rank.Ace),
            Card.Standard(Suit.Hearts, Rank.Ten),
            trump).Should().BeTrue();

        BuraCardRules.CardBeats(
            Card.Standard(Suit.Spades, Rank.Six),
            Card.Standard(Suit.Hearts, Rank.Ace),
            trump).Should().BeTrue();

        BuraCardRules.CardBeats(
            Card.Standard(Suit.Clubs, Rank.Ace),
            Card.Standard(Suit.Hearts, Rank.Six),
            trump).Should().BeFalse();

        BuraCardRules.CardBeats(
            Card.Standard(Suit.Hearts, Rank.King),
            Card.Standard(Suit.Spades, Rank.Six),
            trump).Should().BeFalse();
    }

    [Fact]
    public void PlayBeats_SinglePairAndTriple_UsesOrderIndependentBijection()
    {
        var trump = Suit.Diamonds;

        // Single card.
        BuraCardRules.PlayBeats(
            [Card.Standard(Suit.Diamonds, Rank.Six)],
            [Card.Standard(Suit.Clubs, Rank.Ace)],
            trump).Should().BeTrue();

        // 2-card play: reversed order still matches 1-to-1 beating bijection.
        BuraCardRules.PlayBeats(
            [Card.Standard(Suit.Hearts, Rank.Ace), Card.Standard(Suit.Clubs, Rank.Ten)],
            [Card.Standard(Suit.Clubs, Rank.King), Card.Standard(Suit.Hearts, Rank.Queen)],
            trump).Should().BeTrue();

        // 2-card play: partial beat fails.
        BuraCardRules.PlayBeats(
            [Card.Standard(Suit.Hearts, Rank.Ace), Card.Standard(Suit.Clubs, Rank.Six)],
            [Card.Standard(Suit.Hearts, Rank.King), Card.Standard(Suit.Clubs, Rank.Seven)],
            trump).Should().BeFalse();

        // 3-card play: scrambled order beats all three.
        BuraCardRules.PlayBeats(
            [
                Card.Standard(Suit.Diamonds, Rank.Six),
                Card.Standard(Suit.Hearts, Rank.Ten),
                Card.Standard(Suit.Spades, Rank.Ace),
            ],
            [
                Card.Standard(Suit.Spades, Rank.Ten),
                Card.Standard(Suit.Clubs, Rank.Ace),
                Card.Standard(Suit.Hearts, Rank.King),
            ],
            trump).Should().BeTrue();

        // Mismatched counts always return false.
        BuraCardRules.PlayBeats(
            [Card.Standard(Suit.Diamonds, Rank.Ace)],
            [Card.Standard(Suit.Clubs, Rank.Six), Card.Standard(Suit.Clubs, Rank.Seven)],
            trump).Should().BeFalse();
    }

    [Fact]
    public void ClassifyLeadCombination_RecognizesAllValidAndRejectsInvalidLeads()
    {
        var trump = Suit.Spades;

        BuraCardRules.ClassifyLeadCombination(
            [Card.Standard(Suit.Hearts, Rank.Seven)],
            trump).Should().Be(BuraCombinationType.Single);

        BuraCardRules.ClassifyLeadCombination(
            [Card.Standard(Suit.Hearts, Rank.Seven), Card.Standard(Suit.Hearts, Rank.Ace)],
            trump).Should().Be(BuraCombinationType.PairSameSuit);

        BuraCardRules.ClassifyLeadCombination(
            [Card.Standard(Suit.Hearts, Rank.Six), Card.Standard(Suit.Hearts, Rank.Queen), Card.Standard(Suit.Hearts, Rank.Ace)],
            trump).Should().Be(BuraCombinationType.Molodka);

        BuraCardRules.ClassifyLeadCombination(
            [Card.Standard(Suit.Spades, Rank.Six), Card.Standard(Suit.Spades, Rank.Queen), Card.Standard(Suit.Spades, Rank.Ace)],
            trump).Should().Be(BuraCombinationType.Bura);

        BuraCardRules.ClassifyLeadCombination(
            [Card.Standard(Suit.Hearts, Rank.Ten), Card.Standard(Suit.Clubs, Rank.Ten), Card.Standard(Suit.Diamonds, Rank.Ten)],
            trump).Should().Be(BuraCombinationType.ThreeOfAKind);

        // Invalid: 2 different suits.
        BuraCardRules.ClassifyLeadCombination(
            [Card.Standard(Suit.Hearts, Rank.Seven), Card.Standard(Suit.Clubs, Rank.Seven)],
            trump).Should().BeNull();

        // Invalid: 3 mixed suits and ranks.
        BuraCardRules.ClassifyLeadCombination(
            [Card.Standard(Suit.Hearts, Rank.Seven), Card.Standard(Suit.Hearts, Rank.Eight), Card.Standard(Suit.Clubs, Rank.Seven)],
            trump).Should().BeNull();

        // Invalid: duplicate card.
        BuraCardRules.ClassifyLeadCombination(
            [Card.Standard(Suit.Hearts, Rank.Seven), Card.Standard(Suit.Hearts, Rank.Seven)],
            trump).Should().BeNull();

        // Invalid: joker or empty.
        BuraCardRules.ClassifyLeadCombination([], trump).Should().BeNull();
        BuraCardRules.ClassifyLeadCombination([Card.Joker(JokerColor.Black)], trump).Should().BeNull();
    }

    [Fact]
    public void BuraAction_Play_CanonicalizesOrderForRecordEquality()
    {
        var a = Card.Standard(Suit.Spades, Rank.Ace);
        var b = Card.Standard(Suit.Clubs, Rank.Six);
        var c = Card.Standard(Suit.Hearts, Rank.Ten);

        var first = BuraAction.Play(a, b, c);
        var second = BuraAction.Play(c, a, b);

        first.Should().Be(second);
        first.GetHashCode().Should().Be(second.GetHashCode());
    }
}
