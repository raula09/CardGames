namespace CardArena.Core.Engine;

/// <summary>
/// Outcome of applying an action to a game state: either the new state plus any domain events, or
/// the unchanged state plus an error message describing why the action was rejected.
/// </summary>
/// <typeparam name="TState">The game state type.</typeparam>
/// <param name="NewState">The resulting state (the unchanged current state on failure).</param>
/// <param name="IsValid">Whether the action was legal and applied.</param>
/// <param name="ErrorMessage">Why the action was rejected; <c>null</c> on success.</param>
/// <param name="Events">Domain events produced by a successful transition.</param>
public sealed record GameTransitionResult<TState>(
    TState NewState,
    bool IsValid,
    string? ErrorMessage = null,
    IReadOnlyList<object>? Events = null)
{
    /// <summary>Creates a successful transition result.</summary>
    public static GameTransitionResult<TState> Success(TState newState, IReadOnlyList<object>? events = null)
        => new(newState, true, null, events);

    /// <summary>Creates a failed transition result that leaves the state untouched.</summary>
    public static GameTransitionResult<TState> Failure(TState currentState, string errorMessage)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(errorMessage);

        return new GameTransitionResult<TState>(currentState, false, errorMessage, null);
    }
}
