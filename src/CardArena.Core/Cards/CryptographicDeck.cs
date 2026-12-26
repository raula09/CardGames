namespace CardArena.Core.Cards;

/// <summary>
/// A pre-built deck that supports a cryptographically secure, in-place Fisher-Yates shuffle.
/// Cards are dealt from the top of the deck (index 0).
/// </summary>
public sealed class CryptographicDeck
{
    private readonly List<Card> _cards;

    private CryptographicDeck(IEnumerable<Card> cards)
    {
        _cards = new List<Card>(cards);
    }

    /// <summary>Number of cards remaining in the deck.</summary>
    public int Count => _cards.Count;

    /// <summary><c>true</c> when no cards remain.</summary>
    public bool IsEmpty => _cards.Count == 0;

    /// <summary>
    /// A read-only snapshot of the remaining cards, in deck order (top first). Callers cannot
    /// mutate the deck through this view.
    /// </summary>
    public IReadOnlyList<Card> RemainingCards => _cards.AsReadOnly();

    /// <summary>Creates a standard 52-card deck (Two..Ace, ordered by rank then suit).</summary>
    public static CryptographicDeck CreateStandard52()
        => new(BuildStandardCards(Rank.Two, Rank.Ace));

    /// <summary>Creates a 36-card deck (Six..Ace, ordered by rank then suit).</summary>
    public static CryptographicDeck CreateDeck36()
        => new(BuildStandardCards(Rank.Six, Rank.Ace));

    /// <summary>
    /// Creates a 38-card deck: 36 standard cards (Six..Ace) plus the Black and Red jokers.
    /// </summary>
    public static CryptographicDeck CreateDeck38()
    {
        var cards = BuildStandardCards(Rank.Six, Rank.Ace);
        cards.Add(Card.Joker(JokerColor.Black));
        cards.Add(Card.Joker(JokerColor.Red));

        return new CryptographicDeck(cards);
    }

    /// <summary>
    /// Shuffles the remaining cards in place using Fisher-Yates driven by
    /// <paramref name="randomSource"/> (defaults to <see cref="CryptoRandomSource.Shared"/>).
    /// </summary>
    public void Shuffle(IRandomSource? randomSource = null)
    {
        var rng = randomSource ?? CryptoRandomSource.Shared;

        for (var i = _cards.Count - 1; i > 0; i--)
        {
            var j = rng.NextInt(i + 1);
            (_cards[i], _cards[j]) = (_cards[j], _cards[i]);
        }
    }

    /// <summary>Draws the top card of the deck.</summary>
    /// <exception cref="InvalidOperationException">The deck is empty.</exception>
    public Card Draw()
    {
        if (_cards.Count == 0)
        {
            throw new InvalidOperationException("Cannot draw from an empty deck.");
        }

        var card = _cards[0];
        _cards.RemoveAt(0);

        return card;
    }

    /// <summary>
    /// Draws <paramref name="count"/> cards from the top of the deck, in FIFO order.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException"><paramref name="count"/> is negative.</exception>
    /// <exception cref="InvalidOperationException">
    /// <paramref name="count"/> exceeds <see cref="Count"/>.
    /// </exception>
    public IReadOnlyList<Card> Draw(int count)
    {
        if (count < 0)
        {
            throw new ArgumentOutOfRangeException(nameof(count), count, "count must not be negative.");
        }

        if (count > _cards.Count)
        {
            throw new InvalidOperationException(
                $"Cannot draw {count} card(s); only {_cards.Count} remain in the deck.");
        }

        var drawn = _cards.GetRange(0, count);
        _cards.RemoveRange(0, count);

        return drawn.AsReadOnly();
    }

    private static List<Card> BuildStandardCards(Rank lowestRank, Rank highestRank)
    {
        var cards = new List<Card>((int)highestRank - (int)lowestRank + 1);

        for (var rankValue = (int)lowestRank; rankValue <= (int)highestRank; rankValue++)
        {
            var rank = (Rank)rankValue;

            foreach (var suit in Enum.GetValues<Suit>())
            {
                cards.Add(Card.Standard(suit, rank));
            }
        }

        return cards;
    }
}
