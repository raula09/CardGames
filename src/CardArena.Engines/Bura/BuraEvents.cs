using CardArena.Core.Cards;
using CardArena.Core.Table;

namespace CardArena.Engines.Bura;

/// <summary>Raised when a new Bura hand begins.</summary>
public sealed record BuraHandStartedEvent(
    int HandNumber,
    Suit TrumpSuit,
    Card VisibleTrumpCard,
    int LeaderSeatIndex);

/// <summary>Raised when a player plays 1 to 3 cards into the current trick.</summary>
public sealed record BuraCardsPlayedEvent(
    int SeatIndex,
    IReadOnlyList<Card> Cards,
    bool TookLead);

/// <summary>Raised when all seats have played into the current trick.</summary>
public sealed record BuraTrickCompletedEvent(
    int WinnerSeatIndex,
    Team? WinnerTeam,
    IReadOnlyList<Card> TrickCards,
    int TrickPoints);

/// <summary>Raised when a player offers a stake double (Davi/Se).</summary>
public sealed record BuraDoubleOfferedEvent(
    int OfferedBySeatIndex,
    int ProposedMultiplier);

/// <summary>Raised when an opponent accepts a pending stake double offer.</summary>
public sealed record BuraDoubleAcceptedEvent(
    int AcceptedBySeatIndex,
    int NewMultiplier);

/// <summary>Raised when an opponent declines a pending stake double offer.</summary>
public sealed record BuraDoubleDeclinedEvent(
    int DeclinedBySeatIndex,
    int FinalMultiplier);

/// <summary>Raised when a Bura hand concludes.</summary>
public sealed record BuraHandEndedEvent(
    int HandNumber,
    BuraHandEndReason Reason,
    int? WinningSeatIndex,
    Team? WinningTeam,
    bool IsDraw,
    int StakeMultiplier,
    decimal AwardedStake);
