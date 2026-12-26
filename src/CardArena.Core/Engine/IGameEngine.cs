using CardArena.Core.Cards;
using CardArena.Core.Table;

namespace CardArena.Core.Engine;

/// <summary>
/// A deterministic, pure state machine for a single game. Implementations must not perform I/O,
/// use ambient clocks, or touch infrastructure; all randomness arrives via
/// <see cref="IRandomSource"/>.
/// </summary>
/// <typeparam name="TState">The engine's game state type.</typeparam>
/// <typeparam name="TAction">The action type accepted by the engine.</typeparam>
public interface IGameEngine<TState, TAction>
{
    /// <summary>The game this engine implements.</summary>
    GameType GameType { get; }

    /// <summary>Creates the initial state for a new game.</summary>
    TState CreateInitialState(GameSetup setup, IRandomSource random);

    /// <summary>Returns exactly the actions <paramref name="seatIndex"/> may legally take.</summary>
    IReadOnlyList<TAction> GetLegalActions(TState state, int seatIndex);

    /// <summary>
    /// Applies <paramref name="action"/> for <paramref name="seatIndex"/>. Illegal actions must
    /// produce a <see cref="GameTransitionResult{TState}.Failure"/> result and leave the state
    /// unchanged.
    /// </summary>
    GameTransitionResult<TState> ApplyAction(TState state, int seatIndex, TAction action, IRandomSource random);

    /// <summary>
    /// Projects the full state into an information-safe view for <paramref name="seatIndex"/>.
    /// Hidden information (opponent hands, undealt deck order) must be stripped.
    /// </summary>
    PlayerGameView<TAction> ProjectView(TState state, int seatIndex);

    /// <summary>Whether the game has finished.</summary>
    bool IsGameOver(TState state);
}
