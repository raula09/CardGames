using CardArena.Core.Cards;
using CardArena.Core.Table;

namespace CardArena.Core.Engine;

/// <summary>
/// The per-player projection of a game state. This is the only game-state shape that may be sent
/// to a client or handed to a bot.
/// </summary>
/// <typeparam name="TAction">The action type accepted by the engine.</typeparam>
/// <param name="TableId">Identifier of the table.</param>
/// <param name="GameType">The game being played.</param>
/// <param name="ViewerSeatIndex">The seat this view was projected for.</param>
/// <param name="Hand">The viewer's own hand (never an opponent's).</param>
/// <param name="PublicView">The information-safe public state.</param>
/// <param name="LegalActions">Only these actions are legal for the viewer right now.</param>
/// <param name="Version">Monotonic state version used to reject stale actions/responses.</param>
public sealed record PlayerGameView<TAction>(
    Guid TableId,
    GameType GameType,
    int ViewerSeatIndex,
    IReadOnlyList<Card> Hand,
    IGamePublicView PublicView,
    IReadOnlyList<TAction> LegalActions,
    long Version);
