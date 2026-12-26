using CardArena.Core.Cards;

namespace CardArena.Engines.Bura;

/// <summary>
/// Pure rule helpers for traditional 36-card Bura: point values, rank strength ordering,
/// card/combination beating checks, and legal play enumeration.
/// </summary>
public static class BuraCardRules
{
    /// <summary>The minimum number of points required to win a declared Stop.</summary>
    public const int StopPointThreshold = 31;

    /// <summary>
    /// Returns the traditional Bura point value of <paramref name="card"/>:
    /// A=11, 10=10, K=4, Q=3, J=2, 9..6=0.
    /// </summary>
    /// <exception cref="ArgumentNullException"><paramref name="card"/> is <c>null</c>.</exception>
    /// <exception cref="ArgumentException">The card is a joker or has rank below Six.</exception>
    public static int GetPointValue(Card card)
    {
        ArgumentNullException.ThrowIfNull(card);

        if (card.IsJoker)
        {
            throw new ArgumentException("Jokers are not valid in Bura.", nameof(card));
        }

        return card.Rank!.Value switch
        {
            Rank.Ace => 11,
            Rank.Ten => 10,
            Rank.King => 4,
            Rank.Queen => 3,
            Rank.Jack => 2,
            Rank.Nine or Rank.Eight or Rank.Seven or Rank.Six => 0,
            _ => throw new ArgumentException($"Rank {card.Rank.Value} is not part of the 36-card Bura deck.", nameof(card)),
        };
    }

    /// <summary>Returns the sum of traditional Bura point values for <paramref name="cards"/>.</summary>
    public static int GetPoints(IEnumerable<Card> cards)
    {
        ArgumentNullException.ThrowIfNull(cards);

        var total = 0;

        foreach (var card in cards)
        {
            total += GetPointValue(card);
        }

        return total;
    }

    /// <summary>
    /// Returns the trick-taking strength of <paramref name="rank"/> in traditional Bura:
    /// Six(1) &lt; Seven(2) &lt; Eight(3) &lt; Nine(4) &lt; Jack(5) &lt; Queen(6) &lt; King(7) &lt; Ten(8) &lt; Ace(9).
    /// </summary>
    /// <exception cref="ArgumentException"><paramref name="rank"/> is below Six or undefined.</exception>
    public static int GetRankStrength(Rank rank)
        => rank switch
        {
            Rank.Six => 1,
            Rank.Seven => 2,
            Rank.Eight => 3,
            Rank.Nine => 4,
            Rank.Jack => 5,
            Rank.Queen => 6,
            Rank.King => 7,
            Rank.Ten => 8,
            Rank.Ace => 9,
            _ => throw new ArgumentException($"Rank {rank} is not part of the 36-card Bura deck.", nameof(rank)),
        };

    /// <summary>
    /// Returns <c>true</c> when <paramref name="challenger"/> beats <paramref name="defender"/>
    /// given <paramref name="trumpSuit"/>.
    /// </summary>
    public static bool CardBeats(Card challenger, Card defender, Suit trumpSuit)
    {
        ArgumentNullException.ThrowIfNull(challenger);
        ArgumentNullException.ThrowIfNull(defender);

        if (challenger.IsJoker || defender.IsJoker)
        {
            throw new ArgumentException("Jokers are not valid in Bura.");
        }

        var challengerSuit = challenger.Suit!.Value;
        var defenderSuit = defender.Suit!.Value;

        if (challengerSuit == defenderSuit)
        {
            return GetRankStrength(challenger.Rank!.Value) > GetRankStrength(defender.Rank!.Value);
        }

        return challengerSuit == trumpSuit;
    }

    /// <summary>
    /// Returns <c>true</c> iff there exists a 1-to-1 pairing between <paramref name="challenger"/>
    /// and <paramref name="defender"/> such that every challenger card beats its paired defender card.
    /// </summary>
    public static bool PlayBeats(IReadOnlyList<Card> challenger, IReadOnlyList<Card> defender, Suit trumpSuit)
    {
        ArgumentNullException.ThrowIfNull(challenger);
        ArgumentNullException.ThrowIfNull(defender);

        if (challenger.Count != defender.Count || challenger.Count is < 1 or > 5)
        {
            return false;
        }

        return challenger.Count switch
        {
            1 => CardBeats(challenger[0], defender[0], trumpSuit),
            2 => (CardBeats(challenger[0], defender[0], trumpSuit) && CardBeats(challenger[1], defender[1], trumpSuit))
                 || (CardBeats(challenger[0], defender[1], trumpSuit) && CardBeats(challenger[1], defender[0], trumpSuit)),
            _ => BeatsAll(challenger, defender, trumpSuit, challengerIndex: 0, usedDefenderMask: 0),
        };
    }

    /// <summary>
    /// Classifies a leading card combination, or returns <c>null</c> if the cards cannot be led together.
    /// </summary>
    public static BuraCombinationType? ClassifyLeadCombination(IReadOnlyList<Card> cards, Suit trumpSuit)
    {
        ArgumentNullException.ThrowIfNull(cards);

        if (cards.Count is < 1 or > 5)
        {
            return null;
        }

        for (var i = 0; i < cards.Count; i++)
        {
            if (cards[i] is null || cards[i].IsJoker)
            {
                return null;
            }

            for (var j = i + 1; j < cards.Count; j++)
            {
                if (cards[i] == cards[j])
                {
                    return null;
                }
            }
        }

        if (cards.Count == 1)
        {
            return BuraCombinationType.Single;
        }

        var firstSuit = cards[0].Suit!.Value;

        if (cards.Count == 2)
        {
            return cards[1].Suit!.Value == firstSuit
                ? BuraCombinationType.PairSameSuit
                : null;
        }

        var allSameSuit = true;

        for (var i = 1; i < cards.Count; i++)
        {
            if (cards[i].Suit!.Value != firstSuit)
            {
                allSameSuit = false;
                break;
            }
        }

        if (allSameSuit)
        {
            return firstSuit == trumpSuit
                ? BuraCombinationType.Bura
                : BuraCombinationType.Molodka;
        }

        if (cards.Count is 3 or 4)
        {
            var firstRank = cards[0].Rank!.Value;
            var allSameRank = true;

            for (var i = 1; i < cards.Count; i++)
            {
                if (cards[i].Rank!.Value != firstRank)
                {
                    allSameRank = false;
                    break;
                }
            }

            if (allSameRank)
            {
                return cards.Count == 3
                    ? BuraCombinationType.ThreeOfAKind
                    : BuraCombinationType.FourOfAKind;
            }
        }

        return null;
    }

    /// <summary>
    /// Returns <c>true</c> when <paramref name="hand"/> is a Bura hand (a full hand of trump cards).
    /// </summary>
    public static bool IsBuraHand(IReadOnlyList<Card> hand, Suit trumpSuit, int handSize = 3)
    {
        ArgumentNullException.ThrowIfNull(hand);

        if (handSize <= 0 || hand.Count != handSize)
        {
            return false;
        }

        for (var i = 0; i < handSize; i++)
        {
            var card = hand[i];

            if (card is null || card.IsJoker || card.Suit != trumpSuit)
            {
                return false;
            }
        }

        return true;
    }

    /// <summary>
    /// Enumerates every valid 1- to 5-card leading play from <paramref name="hand"/>.
    /// </summary>
    public static IReadOnlyList<BuraAction> GenerateLegalLeadCardPlays(IReadOnlyList<Card> hand, Suit trumpSuit)
    {
        ArgumentNullException.ThrowIfNull(hand);

        var plays = new List<BuraAction>();
        var seen = new HashSet<BuraAction>();
        var maxSize = Math.Min(5, hand.Count);
        var buffer = new Card[maxSize];

        for (var size = 1; size <= maxSize; size++)
        {
            CollectCombinations(
                hand,
                size,
                startIndex: 0,
                depth: 0,
                buffer,
                filter: size >= 2 ? cards => ClassifyLeadCombination(cards, trumpSuit) is not null : null,
                plays,
                seen);
        }

        return plays.AsReadOnly();
    }

    /// <summary>
    /// Enumerates every subset of size <paramref name="requiredCount"/> from <paramref name="hand"/>.
    /// In Bura, followers do not need to follow suit.
    /// </summary>
    public static IReadOnlyList<BuraAction> GenerateLegalFollowCardPlays(IReadOnlyList<Card> hand, int requiredCount)
    {
        ArgumentNullException.ThrowIfNull(hand);

        if (requiredCount is < 1 or > 5 || requiredCount > hand.Count)
        {
            return Array.Empty<BuraAction>();
        }

        var plays = new List<BuraAction>();
        var seen = new HashSet<BuraAction>();
        var buffer = new Card[requiredCount];

        CollectCombinations(
            hand,
            requiredCount,
            startIndex: 0,
            depth: 0,
            buffer,
            filter: null,
            plays,
            seen);

        return plays.AsReadOnly();
    }

    private static void CollectCombinations(
        IReadOnlyList<Card> hand,
        int targetSize,
        int startIndex,
        int depth,
        Card[] buffer,
        Func<Card[], bool>? filter,
        List<BuraAction> plays,
        HashSet<BuraAction> seen)
    {
        if (depth == targetSize)
        {
            var subset = new Card[targetSize];
            Array.Copy(buffer, subset, targetSize);

            if (filter is null || filter(subset))
            {
                var action = BuraAction.Play(subset);

                if (seen.Add(action))
                {
                    plays.Add(action);
                }
            }

            return;
        }

        var remainingNeeded = targetSize - depth;

        for (var i = startIndex; i <= hand.Count - remainingNeeded; i++)
        {
            buffer[depth] = hand[i];
            CollectCombinations(hand, targetSize, i + 1, depth + 1, buffer, filter, plays, seen);
        }
    }

    private static bool BeatsAll(
        IReadOnlyList<Card> challenger,
        IReadOnlyList<Card> defender,
        Suit trumpSuit,
        int challengerIndex,
        int usedDefenderMask)
    {
        if (challengerIndex == challenger.Count)
        {
            return true;
        }

        var card = challenger[challengerIndex];

        for (var d = 0; d < defender.Count; d++)
        {
            var bit = 1 << d;

            if ((usedDefenderMask & bit) == 0 && CardBeats(card, defender[d], trumpSuit))
            {
                if (BeatsAll(challenger, defender, trumpSuit, challengerIndex + 1, usedDefenderMask | bit))
                {
                    return true;
                }
            }
        }

        return false;
    }
}
