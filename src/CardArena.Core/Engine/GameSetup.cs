using CardArena.Core.Table;

namespace CardArena.Core.Engine;

/// <summary>
/// Everything an engine needs to build a fresh game state. Deliberately free of infrastructure
/// concerns (no database, no SignalR, no clock).
/// </summary>
/// <param name="TableId">Identifier of the table this game belongs to.</param>
/// <param name="GameType">The game being played.</param>
/// <param name="Seats">The validated seat layout for the table.</param>
/// <param name="BaseStake">The base stake for the game, in <see cref="decimal"/> currency units.</param>
/// <param name="Options">Optional game-specific configuration values.</param>
public sealed record GameSetup(
    Guid TableId,
    GameType GameType,
    SeatLayout Seats,
    decimal BaseStake,
    IReadOnlyDictionary<string, string>? Options = null);
