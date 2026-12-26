using CardArena.Core.Cards;
using CardArena.Core.Table;

namespace CardArena.Engines.Bura;

/// <summary>A single seat's contribution to the currently open trick.</summary>
public sealed record BuraTrickPlay(
    int SeatIndex,
    IReadOnlyList<Card> Cards,
    bool IsCurrentlyWinning);

/// <summary>A completed trick preserved for scoring, UI history, and fair card counting.</summary>
public sealed record BuraCompletedTrick(
    int TrickNumber,
    int WinnerSeatIndex,
    Team? WinnerTeam,
    IReadOnlyList<Card> Cards,
    int Points,
    IReadOnlyList<BuraTrickPlay> Plays);

/// <summary>
/// Full, server-authoritative state for a Bura game. Must never be sent directly to clients or bots;
/// project via <see cref="BuraEngine.ProjectView"/> first.
/// </summary>
public sealed record BuraGameState(
    Guid TableId,
    SeatLayout Seats,
    decimal BaseStake,
    int TargetMatchScore,
    int MaxStakeMultiplier,
    int HandNumber,
    long Version,
    BuraPhase Phase,
    int? ActiveSeatIndex,
    Suit TrumpSuit,
    Card TrumpCard,
    bool IsTrumpCardStillInDeck,
    IReadOnlyList<Card> Deck,
    IReadOnlyDictionary<int, IReadOnlyList<Card>> Hands,
    int TrickLeaderSeatIndex,
    IReadOnlyList<BuraTrickPlay> CurrentTrick,
    int? CurrentWinningSeatIndex,
    IReadOnlyList<Card>? CurrentWinningCards,
    int? RequiredCardCount,
    IReadOnlyList<BuraCompletedTrick> CompletedTricks,
    IReadOnlyDictionary<int, int> HandPointsBySeat,
    IReadOnlyDictionary<Team, int>? HandPointsByTeam,
    int StakeMultiplier,
    int? PendingDoubleOfferBySeat,
    IReadOnlyList<int> PendingDoubleResponders,
    int? LastAcceptedDoubleBySeat,
    Team? LastAcceptedDoubleByTeam,
    IReadOnlyDictionary<int, int> MatchScoresBySeat,
    IReadOnlyDictionary<Team, int>? MatchScoresByTeam,
    BuraHandEndReason? LastHandEndReason,
    int? WinningSeatIndex,
    Team? WinningTeam,
    bool IsDraw,
    int LastHandAwardedRounds = 0,
    int HandSize = 3);
