using CardArena.Core.Cards;

namespace CardArena.Engines.Bura;

/// <summary>
/// An immutable action in Bura. For <see cref="BuraActionKind.PlayCards"/>, played cards are
/// stored canonically sorted by <see cref="Suit"/> then <see cref="Rank"/> in
/// <see cref="Card1"/> through <see cref="Card5"/> so record equality works
/// reliably regardless of selection order.
/// </summary>
public sealed record BuraAction(
    BuraActionKind Kind,
    Card? Card1 = null,
    Card? Card2 = null,
    Card? Card3 = null,
    Card? Card4 = null,
    Card? Card5 = null)
{
    private static readonly BuraAction DeclareBuraInstance = new(BuraActionKind.DeclareBura);
    private static readonly BuraAction DeclareStopInstance = new(BuraActionKind.DeclareStop);
    private static readonly BuraAction OfferDoubleInstance = new(BuraActionKind.OfferDouble);
    private static readonly BuraAction AcceptDoubleInstance = new(BuraActionKind.AcceptDouble);
    private static readonly BuraAction DeclineDoubleInstance = new(BuraActionKind.DeclineDouble);

    /// <summary>Returns the non-null cards carried by this action in canonical order.</summary>
    public IReadOnlyList<Card> GetCards()
    {
        if (Card1 is null)
        {
            return Array.Empty<Card>();
        }

        if (Card2 is null)
        {
            return [Card1];
        }

        if (Card3 is null)
        {
            return [Card1, Card2];
        }

        if (Card4 is null)
        {
            return [Card1, Card2, Card3];
        }

        if (Card5 is null)
        {
            return [Card1, Card2, Card3, Card4];
        }

        return [Card1, Card2, Card3, Card4, Card5];
    }

    /// <summary>Creates a canonical <see cref="BuraActionKind.PlayCards"/> action for 1 to 5 cards.</summary>
    public static BuraAction Play(params Card[] cards)
        => Play((IReadOnlyList<Card>)cards);

    /// <summary>Creates a canonical <see cref="BuraActionKind.PlayCards"/> action for 1 to 5 cards.</summary>
    /// <exception cref="ArgumentNullException"><paramref name="cards"/> is <c>null</c>.</exception>
    /// <exception cref="ArgumentException">
    /// The card count is outside <c>1..5</c>, or any card is <c>null</c>, a joker, or duplicated.
    /// </exception>
    public static BuraAction Play(IReadOnlyList<Card> cards)
    {
        ArgumentNullException.ThrowIfNull(cards);

        if (cards.Count is < 1 or > 5)
        {
            throw new ArgumentException("A Bura play must contain between 1 and 5 cards.", nameof(cards));
        }

        var buffer = new Card[cards.Count];

        for (var i = 0; i < cards.Count; i++)
        {
            var card = cards[i] ?? throw new ArgumentException("Played cards must not contain null entries.", nameof(cards));

            if (card.IsJoker)
            {
                throw new ArgumentException("Jokers are not valid in Bura.", nameof(cards));
            }

            buffer[i] = card;
        }

        Array.Sort(buffer, CompareCanonical);

        for (var i = 1; i < buffer.Length; i++)
        {
            if (buffer[i] == buffer[i - 1])
            {
                throw new ArgumentException($"Duplicate card {buffer[i]} in Bura play.", nameof(cards));
            }
        }

        return buffer.Length switch
        {
            1 => new BuraAction(BuraActionKind.PlayCards, buffer[0]),
            2 => new BuraAction(BuraActionKind.PlayCards, buffer[0], buffer[1]),
            3 => new BuraAction(BuraActionKind.PlayCards, buffer[0], buffer[1], buffer[2]),
            4 => new BuraAction(BuraActionKind.PlayCards, buffer[0], buffer[1], buffer[2], buffer[3]),
            _ => new BuraAction(BuraActionKind.PlayCards, buffer[0], buffer[1], buffer[2], buffer[3], buffer[4]),
        };
    }

    /// <summary>Creates a <see cref="BuraActionKind.DeclareBura"/> action.</summary>
    public static BuraAction DeclareBura() => DeclareBuraInstance;

    /// <summary>Creates a <see cref="BuraActionKind.DeclareStop"/> action.</summary>
    public static BuraAction DeclareStop() => DeclareStopInstance;

    /// <summary>Creates a <see cref="BuraActionKind.OfferDouble"/> action.</summary>
    public static BuraAction OfferDouble() => OfferDoubleInstance;

    /// <summary>Creates a <see cref="BuraActionKind.AcceptDouble"/> action.</summary>
    public static BuraAction AcceptDouble() => AcceptDoubleInstance;

    /// <summary>Creates a <see cref="BuraActionKind.DeclineDouble"/> action.</summary>
    public static BuraAction DeclineDouble() => DeclineDoubleInstance;

    private static int CompareCanonical(Card left, Card right)
    {
        var suitComparison = left.Suit!.Value.CompareTo(right.Suit!.Value);

        return suitComparison != 0
            ? suitComparison
            : left.Rank!.Value.CompareTo(right.Rank!.Value);
    }

    /// <summary>Human-readable description of the action.</summary>
    public override string ToString()
        => Kind == BuraActionKind.PlayCards
            ? $"Play [{string.Join(", ", GetCards())}]"
            : Kind.ToString();
}
