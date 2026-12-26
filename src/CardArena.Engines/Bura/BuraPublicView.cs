using CardArena.Core.Cards;
using CardArena.Core.Engine;
using CardArena.Core.Table;

namespace CardArena.Engines.Bura;

/// <summary>
/// The information-safe public projection of a Bura game state. Never exposes undealt deck order
/// or any seat's hidden hand.
/// </summary>
public sealed record BuraPublicView(
    Guid TableId,
    GameType GameType,
    int? ActiveSeatIndex,
    string Phase,
    SeatLayout Seats,
    bool IsTeamMode,
    Suit TrumpSuit,
    Card? VisibleTrumpCard,
    int DeckRemainingCount,
    IReadOnlyDictionary<int, int> HandCountsBySeat,
    int TrickLeaderSeatIndex,
    IReadOnlyList<BuraTrickPlay> CurrentTrick,
    int? CurrentWinningSeatIndex,
    int? RequiredCardCount,
    IReadOnlyList<Card> PlayedCards,
    IReadOnlyList<BuraCompletedTrick> CompletedTricks,
    IReadOnlyDictionary<int, int> HandPointsBySeat,
    IReadOnlyDictionary<Team, int>? HandPointsByTeam,
    decimal BaseStake,
    int StakeMultiplier,
    decimal CurrentStake,
    int MaxStakeMultiplier,
    int? PendingDoubleOfferBySeat,
    int? PendingDoubleMultiplier,
    int? LastAcceptedDoubleBySeat,
    Team? LastAcceptedDoubleByTeam,
    int HandNumber,
    int TargetMatchScore,
    IReadOnlyDictionary<int, int> MatchScoresBySeat,
    IReadOnlyDictionary<Team, int>? MatchScoresByTeam,
    BuraHandEndReason? LastHandEndReason,
    int? WinningSeatIndex,
    Team? WinningTeam,
    bool IsDraw,
    int LastHandAwardedRounds = 0,
    int HandSize = 3) : IGamePublicView;
