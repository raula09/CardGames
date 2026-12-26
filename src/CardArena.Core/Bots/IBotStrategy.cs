using CardArena.Core.Cards;
using CardArena.Core.Engine;
using CardArena.Core.Table;

namespace CardArena.Core.Bots;

/// <summary>
/// Difficulty-tiered AI for a specific game. Bots receive only a
/// <see cref="PlayerGameView{TAction}"/> — never the full game state or deck — and must return an
/// action contained in the view's legal actions.
/// </summary>
/// <typeparam name="TAction">The action type accepted by the target engine.</typeparam>
public interface IBotStrategy<TAction>
{
    /// <summary>The game this strategy plays.</summary>
    GameType GameType { get; }

    /// <summary>Selects an action for the viewer of <paramref name="view"/>.</summary>
    /// <param name="view">The information-safe, per-player view of the game.</param>
    /// <param name="difficulty">The difficulty tier to play at.</param>
    /// <param name="random">Randomness source supplied by the caller.</param>
    /// <param name="cancellationToken">Cancels the computation (stays within the time budget).</param>
    ValueTask<TAction> ChooseActionAsync(
        PlayerGameView<TAction> view,
        BotDifficulty difficulty,
        IRandomSource random,
        CancellationToken cancellationToken = default);
}
