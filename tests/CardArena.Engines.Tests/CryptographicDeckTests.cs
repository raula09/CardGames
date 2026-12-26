using CardArena.Core.Cards;
using FluentAssertions;

namespace CardArena.Engines.Tests;

/// <summary>
/// Tests for <see cref="CryptographicDeck"/>: deck composition, deterministic and cryptographic
/// Fisher-Yates shuffling, FIFO dealing, error paths, and immutability of the remaining-cards view.
/// </summary>
public sealed class CryptographicDeckTests
{
    private static readonly Suit[] AllSuits =
    [
        Suit.Clubs,
        Suit.Diamonds,
        Suit.Hearts,
        Suit.Spades,
    ];

    [Fact]
    public void CreateStandard52_ProducesCompleteUniqueDeckWithoutJokers()
    {
        var deck = CryptographicDeck.CreateStandard52();

        deck.Count.Should().Be(52);
        deck.IsEmpty.Should().BeFalse();
        deck.RemainingCards.Should().OnlyHaveUniqueItems();
        deck.RemainingCards.Should().NotContain(card => card.IsJoker);

        var expected = BuildStandardCards(Rank.Two, Rank.Ace);

        deck.RemainingCards.Should().BeEquivalentTo(expected);
        deck.RemainingCards.Should().HaveCount(52);
    }

    [Fact]
    public void CreateStandard52_ContainsEverySuitRankCombinationForTwoThroughAce()
    {
        var deck = CryptographicDeck.CreateStandard52();

        foreach (var suit in AllSuits)
        {
            for (var value = (int)Rank.Two; value <= (int)Rank.Ace; value++)
            {
                var card = Card.Standard(suit, (Rank)value);
                deck.RemainingCards.Should().Contain(card, "{0} must be in a standard 52-card deck", card);
            }
        }
    }

    [Fact]
    public void CreateDeck36_ProducesCompleteUniqueDeckWithoutJokers()
    {
        var deck = CryptographicDeck.CreateDeck36();

        deck.Count.Should().Be(36);
        deck.RemainingCards.Should().OnlyHaveUniqueItems();
        deck.RemainingCards.Should().NotContain(card => card.IsJoker);
        deck.RemainingCards.Should().BeEquivalentTo(BuildStandardCards(Rank.Six, Rank.Ace));
    }

    [Fact]
    public void CreateDeck36_ExcludesTwoThroughFive()
    {
        var deck = CryptographicDeck.CreateDeck36();

        var excluded = new[] { Rank.Two, Rank.Three, Rank.Four, Rank.Five };

        deck.RemainingCards.Should().NotContain(card => card.Rank.HasValue && excluded.Contains(card.Rank.Value));
        deck.RemainingCards.Should().OnlyContain(card => card.Rank >= Rank.Six);
    }

    [Fact]
    public void CreateDeck38_Contains36StandardCardsPlusBothJokers()
    {
        var deck = CryptographicDeck.CreateDeck38();

        deck.Count.Should().Be(38);
        deck.RemainingCards.Should().OnlyHaveUniqueItems();

        var standardCards = deck.RemainingCards.Where(card => !card.IsJoker).ToList();
        var jokers = deck.RemainingCards.Where(card => card.IsJoker).ToList();

        standardCards.Should().HaveCount(36);
        standardCards.Should().BeEquivalentTo(BuildStandardCards(Rank.Six, Rank.Ace));

        jokers.Should().HaveCount(2);
        jokers.Should().BeEquivalentTo([Card.Joker(JokerColor.Black), Card.Joker(JokerColor.Red)]);
        jokers.Should().Contain(Card.Joker(JokerColor.Black));
        jokers.Should().Contain(Card.Joker(JokerColor.Red));
    }

    [Fact]
    public void Shuffle_WithDeterministicRandomSource_ProducesExactExpectedPermutation()
    {
        var deck = CryptographicDeck.CreateDeck36();
        var original = deck.RemainingCards.ToList();

        // A constant-zero source makes Fisher-Yates pick index 0 at every swap step, which moves the
        // card at index i to the front on each iteration.
        deck.Shuffle(new ZeroRandomSource());

        var expected = ApplyFisherYates(original, _ => 0);

        deck.RemainingCards.Should().Equal(expected);
        deck.RemainingCards.Should().BeEquivalentTo(original);
        deck.Count.Should().Be(36);
    }

    [Fact]
    public void Shuffle_WithDeterministicSequence_ProducesExactExpectedPermutation()
    {
        var deck = CryptographicDeck.CreateDeck38();
        var original = deck.RemainingCards.ToList();
        var sequence = new SequenceRandomSource(seed: 4242);
        var expectedSequence = new SequenceRandomSource(seed: 4242);

        deck.Shuffle(sequence);

        var expected = ApplyFisherYates(original, expectedSequence.NextInt);

        deck.RemainingCards.Should().Equal(expected);
    }

    [Fact]
    public void Shuffle_WithSameFakeSource_IsReproducibleAcrossDecks()
    {
        var first = CryptographicDeck.CreateDeck38();
        var second = CryptographicDeck.CreateDeck38();

        first.Shuffle(new SequenceRandomSource(seed: 12345));
        second.Shuffle(new SequenceRandomSource(seed: 12345));

        first.RemainingCards.Should().Equal(second.RemainingCards);
    }

    [Fact]
    public void Shuffle_WithDifferentFakeSources_ProducesDifferentOrders()
    {
        var first = CryptographicDeck.CreateDeck38();
        var second = CryptographicDeck.CreateDeck38();

        first.Shuffle(new SequenceRandomSource(seed: 1));
        second.Shuffle(new SequenceRandomSource(seed: 2));

        first.RemainingCards.Should().NotEqual(second.RemainingCards);
        first.RemainingCards.Should().BeEquivalentTo(second.RemainingCards);
    }

    [Fact]
    public void Shuffle_WithCryptoSource_PreservesAllCardsAndChangesOrder()
    {
        var deck = CryptographicDeck.CreateDeck38();
        var original = deck.RemainingCards.ToList();

        deck.Shuffle(CryptoRandomSource.Shared);

        deck.Count.Should().Be(original.Count);
        deck.RemainingCards.Should().OnlyHaveUniqueItems();
        deck.RemainingCards.Should().BeEquivalentTo(original);

        // A correctly shuffled 38-card deck landing in its original order has probability 1/38!.
        deck.RemainingCards.Should().NotEqual(original);
    }

    [Fact]
    public void Shuffle_WithoutRandomSource_DefaultsToCryptoSourceAndPreservesCards()
    {
        var deck = CryptographicDeck.CreateStandard52();
        var original = deck.RemainingCards.ToList();

        deck.Shuffle();

        deck.Count.Should().Be(52);
        deck.RemainingCards.Should().BeEquivalentTo(original);
        deck.RemainingCards.Should().OnlyHaveUniqueItems();
        deck.RemainingCards.Should().NotEqual(original);
    }

    [Fact]
    public void Shuffle_AfterPartialDeal_OnlyPermutesRemainingCards()
    {
        var deck = CryptographicDeck.CreateDeck36();
        deck.Draw(6);
        var remaining = deck.RemainingCards.ToList();

        deck.Shuffle();

        deck.Count.Should().Be(30);
        deck.RemainingCards.Should().BeEquivalentTo(remaining);
    }

    [Fact]
    public void Draw_ReturnsTopCardAndDecrementsCount()
    {
        var deck = CryptographicDeck.CreateDeck36();
        var expectedTop = deck.RemainingCards[0];

        var drawn = deck.Draw();

        drawn.Should().Be(expectedTop);
        deck.Count.Should().Be(35);
        deck.IsEmpty.Should().BeFalse();
        deck.RemainingCards.Should().NotContain(drawn);
    }

    [Fact]
    public void Draw_ReturnsCardsInFifoOrderFromTop()
    {
        var deck = CryptographicDeck.CreateStandard52();
        var snapshot = deck.RemainingCards.ToList();

        var first = deck.Draw();
        var nextThree = deck.Draw(3);

        first.Should().Be(snapshot[0]);
        nextThree.Should().Equal(snapshot[1], snapshot[2], snapshot[3]);
        deck.Count.Should().Be(48);
        deck.RemainingCards[0].Should().Be(snapshot[4]);
    }

    [Fact]
    public void Draw_LastCardMakesDeckEmpty()
    {
        var deck = CryptographicDeck.CreateDeck36();

        deck.Draw(36);

        deck.Count.Should().Be(0);
        deck.IsEmpty.Should().BeTrue();
        deck.RemainingCards.Should().BeEmpty();
    }

    [Fact]
    public void Draw_WholeDeck_IsEmptyAfterwardsAndContainsEveryCard()
    {
        var deck = CryptographicDeck.CreateDeck38();
        var expected = deck.RemainingCards.ToList();
        deck.IsEmpty.Should().BeFalse();

        var drawn = deck.Draw(deck.Count);

        drawn.Should().HaveCount(38);
        drawn.Should().OnlyHaveUniqueItems();
        drawn.Should().Equal(expected);
        deck.IsEmpty.Should().BeTrue();
    }

    [Fact]
    public void Draw_Zero_ReturnsEmptyListAndRemovesNothing()
    {
        var deck = CryptographicDeck.CreateDeck36();
        var before = deck.RemainingCards.ToList();

        var drawn = deck.Draw(0);

        drawn.Should().BeEmpty();
        deck.Count.Should().Be(36);
        deck.RemainingCards.Should().Equal(before);
    }

    [Fact]
    public void Draw_OnEmptyDeck_ThrowsInvalidOperationException()
    {
        var deck = CryptographicDeck.CreateDeck36();
        deck.Draw(36);

        var act = () => deck.Draw();

        act.Should().Throw<InvalidOperationException>();
    }

    [Fact]
    public void DrawMoreThanRemaining_ThrowsInvalidOperationExceptionAndLeavesDeckUnchanged()
    {
        var deck = CryptographicDeck.CreateDeck36();
        deck.Draw(34);
        var before = deck.RemainingCards.ToList();

        var act = () => deck.Draw(3);

        act.Should().Throw<InvalidOperationException>();
        deck.Count.Should().Be(2);
        deck.RemainingCards.Should().Equal(before);
    }

    [Fact]
    public void Draw_NegativeCount_ThrowsArgumentOutOfRangeException()
    {
        var deck = CryptographicDeck.CreateDeck36();

        var act = () => deck.Draw(-1);

        act.Should().Throw<ArgumentOutOfRangeException>();
        deck.Count.Should().Be(36);
    }

    [Fact]
    public void RemainingCards_DoesNotAllowMutatingTheDeck()
    {
        var deck = CryptographicDeck.CreateStandard52();
        var before = deck.RemainingCards.ToList();

        var mutableView = deck.RemainingCards as IList<Card>;
        mutableView.Should().NotBeNull("the view is a read-only wrapper that rejects mutation");
        ((Action)(() => mutableView!.Clear())).Should().Throw<NotSupportedException>();
        ((Action)(() => mutableView!.Add(Card.Joker(JokerColor.Black)))).Should().Throw<NotSupportedException>();

        deck.Count.Should().Be(52);
        deck.RemainingCards.Should().Equal(before);
    }

    [Fact]
    public void RemainingCards_IsAReadOnlyViewOverCurrentDeckState()
    {
        var deck = CryptographicDeck.CreateDeck36();
        var view = deck.RemainingCards;

        view.Should().HaveCount(36);

        deck.Draw(5);

        view.Should().HaveCount(31);
        view.Should().Equal(deck.RemainingCards);
    }

    [Fact]
    public void DeckInstances_AreIndependent()
    {
        var first = CryptographicDeck.CreateStandard52();
        var second = CryptographicDeck.CreateStandard52();

        first.Draw(10);

        first.Count.Should().Be(42);
        second.Count.Should().Be(52);
    }

    private static List<Card> BuildStandardCards(Rank lowest, Rank highest)
    {
        var cards = new List<Card>();

        for (var value = (int)lowest; value <= (int)highest; value++)
        {
            foreach (var suit in AllSuits)
            {
                cards.Add(Card.Standard(suit, (Rank)value));
            }
        }

        return cards;
    }

    /// <summary>
    /// Reference implementation of the Fisher-Yates loop used by <see cref="CryptographicDeck"/>,
    /// used to compute the exact expected permutation for a deterministic random source.
    /// </summary>
    private static List<Card> ApplyFisherYates(List<Card> source, Func<int, int> nextIndex)
    {
        var cards = new List<Card>(source);

        for (var i = cards.Count - 1; i > 0; i--)
        {
            var j = nextIndex(i + 1);
            (cards[i], cards[j]) = (cards[j], cards[i]);
        }

        return cards;
    }

    /// <summary>Deterministic random source that always returns zero.</summary>
    private sealed class ZeroRandomSource : IRandomSource
    {
        public int NextInt(int maxExclusive) => 0;

        public int NextInt(int minInclusive, int maxExclusive) => minInclusive;
    }

    /// <summary>
    /// Deterministic pseudo-random source (simple linear congruential generator) that replays an
    /// identical index sequence for the same seed. Deliberately avoids <see cref="System.Random"/>.
    /// </summary>
    private sealed class SequenceRandomSource : IRandomSource
    {
        private ulong _state;

        public SequenceRandomSource(int seed) => _state = unchecked((ulong)seed + 0x9E3779B97F4A7C15UL);

        public int NextInt(int maxExclusive)
        {
            ArgumentOutOfRangeException.ThrowIfNegativeOrZero(maxExclusive);

            return (int)NextUInt64((ulong)maxExclusive);
        }

        public int NextInt(int minInclusive, int maxExclusive)
            => minInclusive + NextInt(maxExclusive - minInclusive);

        private ulong NextUInt64(ulong modulo)
        {
            // xorshift64*
            var x = _state;
            x ^= x >> 12;
            x ^= x << 25;
            x ^= x >> 27;
            _state = x;

            return (x * 0x2545F4914F6CDD1DUL) % modulo;
        }
    }
}
