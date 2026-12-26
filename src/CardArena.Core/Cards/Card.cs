namespace CardArena.Core.Cards;

/// <summary>
/// An immutable playing card that is strictly either a standard card (suit + rank) or a joker
/// (color). Invariants are enforced by the private constructor; use
/// <see cref="Standard"/> or <see cref="Joker(JokerColor)"/> to create instances.
/// </summary>
public sealed record Card
{
    private Card(Suit? suit, Rank? rank, JokerColor? jokerColor)
    {
        Suit = suit;
        Rank = rank;
        JokerColor = jokerColor;
    }

    /// <summary>The suit of a standard card; <c>null</c> for a joker.</summary>
    public Suit? Suit { get; }

    /// <summary>The rank of a standard card; <c>null</c> for a joker.</summary>
    public Rank? Rank { get; }

    /// <summary>The joker color; <c>null</c> for a standard card.</summary>
    public JokerColor? JokerColor { get; }

    /// <summary><c>true</c> when this card is a joker.</summary>
    public bool IsJoker => JokerColor.HasValue;

    /// <summary>
    /// Creates a standard card.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">
    /// <paramref name="suit"/> or <paramref name="rank"/> is not a defined enum value.
    /// </exception>
    public static Card Standard(Suit suit, Rank rank)
    {
        if (!Enum.IsDefined(suit))
        {
            throw new ArgumentOutOfRangeException(nameof(suit), suit, "Undefined suit value.");
        }

        if (!Enum.IsDefined(rank))
        {
            throw new ArgumentOutOfRangeException(nameof(rank), rank, "Undefined rank value.");
        }

        return new Card(suit, rank, jokerColor: null);
    }

    /// <summary>
    /// Creates a joker of the given color.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">
    /// <paramref name="color"/> is not a defined enum value.
    /// </exception>
    public static Card Joker(JokerColor color)
    {
        if (!Enum.IsDefined(color))
        {
            throw new ArgumentOutOfRangeException(nameof(color), color, "Undefined joker color value.");
        }

        return new Card(suit: null, rank: null, jokerColor: color);
    }

    /// <summary>Human-readable description, e.g. "Ace of Spades" or "Red Joker".</summary>
    public override string ToString()
    {
        if (IsJoker)
        {
            return $"{JokerColor!.Value} Joker";
        }

        return $"{Rank!.Value} of {Suit!.Value}";
    }
}
