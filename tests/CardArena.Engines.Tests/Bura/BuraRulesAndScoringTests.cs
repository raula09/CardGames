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

    [Fact]
    public void BuraAction_Play_FourAndFiveCards_CanonicalizesOrderForRecordEquality()
    {
        var a = Card.Standard(Suit.Spades, Rank.Ace);
        var b = Card.Standard(Suit.Clubs, Rank.Six);
        var c = Card.Standard(Suit.Hearts, Rank.Ten);
        var d = Card.Standard(Suit.Diamonds, Rank.Queen);
        var e = Card.Standard(Suit.Hearts, Rank.Seven);

        var four1 = BuraAction.Play(a, b, c, d);
        var four2 = BuraAction.Play(d, c, a, b);
        four1.Should().Be(four2);
        four1.GetHashCode().Should().Be(four2.GetHashCode());
        four1.GetCards().Should().HaveCount(4);

        var five1 = BuraAction.Play(a, b, c, d, e);
        var five2 = BuraAction.Play(e, d, c, b, a);
        five1.Should().Be(five2);
        five1.GetHashCode().Should().Be(five2.GetHashCode());
        five1.GetCards().Should().HaveCount(5);

        var actSix = () => BuraAction.Play(a, b, c, d, e, Card.Standard(Suit.Spades, Rank.Six));
        actSix.Should().Throw<ArgumentException>();
    }

    [Fact]
    public void PlayBeats_FourAndFiveCards_UsesOrderIndependentBijection()
    {
        var trump = Suit.Diamonds;

        // 4-card play: scrambled order beats all four.
        BuraCardRules.PlayBeats(
            [
                Card.Standard(Suit.Diamonds, Rank.Six),
                Card.Standard(Suit.Hearts, Rank.Ace),
                Card.Standard(Suit.Clubs, Rank.Ten),
                Card.Standard(Suit.Spades, Rank.King),
            ],
            [
                Card.Standard(Suit.Spades, Rank.Queen),
                Card.Standard(Suit.Clubs, Rank.King),
                Card.Standard(Suit.Hearts, Rank.Ten),
                Card.Standard(Suit.Clubs, Rank.Ace),
            ],
            trump).Should().BeTrue();

        // 4-card play: one card cannot be beaten.
        BuraCardRules.PlayBeats(
            [
                Card.Standard(Suit.Hearts, Rank.Ace),
                Card.Standard(Suit.Hearts, Rank.Ten),
                Card.Standard(Suit.Hearts, Rank.King),
                Card.Standard(Suit.Clubs, Rank.Six),
            ],
            [
                Card.Standard(Suit.Hearts, Rank.Queen),
                Card.Standard(Suit.Hearts, Rank.Jack),
                Card.Standard(Suit.Hearts, Rank.Nine),
                Card.Standard(Suit.Clubs, Rank.Seven),
            ],
            trump).Should().BeFalse();

        // 5-card play: scrambled order beats all five.
        BuraCardRules.PlayBeats(
            [
                Card.Standard(Suit.Diamonds, Rank.Seven),
                Card.Standard(Suit.Hearts, Rank.Ace),
                Card.Standard(Suit.Clubs, Rank.Ace),
                Card.Standard(Suit.Spades, Rank.Ace),
                Card.Standard(Suit.Diamonds, Rank.Six),
            ],
            [
                Card.Standard(Suit.Clubs, Rank.Ten),
                Card.Standard(Suit.Spades, Rank.Ten),
                Card.Standard(Suit.Hearts, Rank.Ten),
                Card.Standard(Suit.Clubs, Rank.King),
                Card.Standard(Suit.Hearts, Rank.King),
            ],
            trump).Should().BeTrue();
    }

    [Fact]
    public void ClassifyLeadCombination_RecognizesFourAndFiveCardCombinations()
    {
        var trump = Suit.Spades;

        BuraCardRules.ClassifyLeadCombination(
            [
                Card.Standard(Suit.Hearts, Rank.Ten),
                Card.Standard(Suit.Clubs, Rank.Ten),
                Card.Standard(Suit.Diamonds, Rank.Ten),
                Card.Standard(Suit.Spades, Rank.Ten),
            ],
            trump).Should().Be(BuraCombinationType.FourOfAKind);

        BuraCardRules.ClassifyLeadCombination(
            [
                Card.Standard(Suit.Hearts, Rank.Six),
                Card.Standard(Suit.Hearts, Rank.Seven),
                Card.Standard(Suit.Hearts, Rank.Eight),
                Card.Standard(Suit.Hearts, Rank.Nine),
            ],
            trump).Should().Be(BuraCombinationType.Molodka);

        BuraCardRules.ClassifyLeadCombination(
            [
                Card.Standard(Suit.Hearts, Rank.Six),
                Card.Standard(Suit.Hearts, Rank.Seven),
                Card.Standard(Suit.Hearts, Rank.Eight),
                Card.Standard(Suit.Hearts, Rank.Nine),
                Card.Standard(Suit.Hearts, Rank.Jack),
            ],
            trump).Should().Be(BuraCombinationType.Molodka);

        BuraCardRules.ClassifyLeadCombination(
            [
                Card.Standard(Suit.Spades, Rank.Six),
                Card.Standard(Suit.Spades, Rank.Seven),
                Card.Standard(Suit.Spades, Rank.Eight),
                Card.Standard(Suit.Spades, Rank.Nine),
            ],
            trump).Should().Be(BuraCombinationType.Bura);

        BuraCardRules.ClassifyLeadCombination(
            [
                Card.Standard(Suit.Spades, Rank.Six),
                Card.Standard(Suit.Spades, Rank.Seven),
                Card.Standard(Suit.Spades, Rank.Eight),
                Card.Standard(Suit.Spades, Rank.Nine),
                Card.Standard(Suit.Spades, Rank.Jack),
            ],
            trump).Should().Be(BuraCombinationType.Bura);

        // Invalid 4- and 5-card mixes.
        BuraCardRules.ClassifyLeadCombination(
            [
                Card.Standard(Suit.Hearts, Rank.Six),
                Card.Standard(Suit.Hearts, Rank.Seven),
                Card.Standard(Suit.Hearts, Rank.Eight),
                Card.Standard(Suit.Clubs, Rank.Nine),
            ],
            trump).Should().BeNull();

        BuraCardRules.ClassifyLeadCombination(
            [
                Card.Standard(Suit.Hearts, Rank.Six),
                Card.Standard(Suit.Hearts, Rank.Seven),
                Card.Standard(Suit.Hearts, Rank.Eight),
                Card.Standard(Suit.Hearts, Rank.Nine),
                Card.Standard(Suit.Clubs, Rank.Ten),
            ],
            trump).Should().BeNull();
    }

    [Fact]
    public void IsBuraHand_RespectsHandSize()
    {
        var trump = Suit.Spades;
        Card[] fiveTrumps =
        [
            Card.Standard(Suit.Spades, Rank.Six),
            Card.Standard(Suit.Spades, Rank.Seven),
            Card.Standard(Suit.Spades, Rank.Eight),
            Card.Standard(Suit.Spades, Rank.Nine),
            Card.Standard(Suit.Spades, Rank.Jack),
        ];

        BuraCardRules.IsBuraHand(fiveTrumps, trump, handSize: 5).Should().BeTrue();
        BuraCardRules.IsBuraHand(fiveTrumps.Take(3).ToArray(), trump, handSize: 5).Should().BeFalse();
        BuraCardRules.IsBuraHand(fiveTrumps.Take(4).ToArray(), trump, handSize: 5).Should().BeFalse();
        BuraCardRules.IsBuraHand(fiveTrumps.Take(3).ToArray(), trump).Should().BeTrue();
    }

    [Fact]
    public void GenerateLegalPlays_FiveCardHand_IncludesFourAndFiveCardCombinationsAndFollows()
    {
        var trump = Suit.Spades;
        Card[] fiveTrumps =
        [
            Card.Standard(Suit.Spades, Rank.Six),
            Card.Standard(Suit.Spades, Rank.Seven),
            Card.Standard(Suit.Spades, Rank.Eight),
            Card.Standard(Suit.Spades, Rank.Nine),
            Card.Standard(Suit.Spades, Rank.Jack),
        ];

        var leads = BuraCardRules.GenerateLegalLeadCardPlays(fiveTrumps, trump);
        // All non-empty subsets of 5 same-suit cards: 2^5 - 1 = 31.
        leads.Should().HaveCount(31);
        leads.Should().Contain(BuraAction.Play(fiveTrumps));

        var followsFour = BuraCardRules.GenerateLegalFollowCardPlays(fiveTrumps, 4);
        followsFour.Should().HaveCount(5);

        var followsFive = BuraCardRules.GenerateLegalFollowCardPlays(fiveTrumps, 5);
        followsFive.Should().ContainSingle().Which.Should().Be(BuraAction.Play(fiveTrumps));
    }
}
