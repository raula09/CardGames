using CardArena.Core.Bots;
using CardArena.Core.Cards;
using CardArena.Core.Engine;
using CardArena.Engines.Bura;

namespace CardArena.Api.Contracts;

/// <summary>Request payload to start a new server-authoritative Bura table against AI bots.</summary>
/// <param name="Mode">Game mode: "1v1", "3p", or "2v2".</param>
/// <param name="BotDifficulty">Difficulty tier for AI bot seats.</param>
/// <param name="BaseStake">Base stake per hand in decimal currency units.</param>
/// <param name="TargetMatchScore">Target match score (default 11 rounds).</param>
/// <param name="PlayerName">Display name for the human seat.</param>
/// <param name="HandSize">Number of cards dealt per hand (3 or 5).</param>
public sealed record CreateBuraTableRequest(
    string Mode = "1v1",
    BotDifficulty BotDifficulty = BotDifficulty.Medium,
    decimal BaseStake = 10m,
    int TargetMatchScore = 11,
    string PlayerName = "You",
    int HandSize = 3);

/// <summary>Serializable card DTO submitted by clients when playing cards.</summary>
/// <param name="Suit">Standard card suit.</param>
/// <param name="Rank">Standard card rank (Six..Ace in Bura).</param>
public sealed record BuraCardDto(Suit Suit, Rank Rank);

/// <summary>Request payload to submit a single player action to an active Bura table.</summary>
/// <param name="Kind">Action kind to perform.</param>
/// <param name="Cards">Cards to play when <paramref name="Kind"/> is <see cref="BuraActionKind.PlayCards"/>.</param>
/// <param name="ExpectedVersion">Optional state version to prevent stale submissions.</param>
/// <param name="IdempotencyKey">Optional client-generated key to deduplicate retries.</param>
public sealed record BuraActionRequest(
    BuraActionKind Kind,
    IReadOnlyList<BuraCardDto>? Cards = null,
    long? ExpectedVersion = null,
    string? IdempotencyKey = null);

/// <summary>Response returned when a client creates and joins a Bura table.</summary>
/// <param name="TableId">Unique identifier of the created table.</param>
/// <param name="SeatIndex">Seat assigned to the caller.</param>
/// <param name="View">Initial information-safe per-player view.</param>
public sealed record BuraTableJoinedResponse(
    Guid TableId,
    int SeatIndex,
    PlayerGameView<BuraAction> View);

/// <summary>Response returned after submitting an action to a Bura table.</summary>
/// <param name="IsValid">Whether the action was accepted by the engine.</param>
/// <param name="ErrorMessage">Rejection reason when <paramref name="IsValid"/> is false.</param>
/// <param name="View">Updated projected view for the caller, when available.</param>
public sealed record BuraActionResponse(
    bool IsValid,
    string? ErrorMessage,
    PlayerGameView<BuraAction>? View);
