using CardArena.Core.Table;

namespace CardArena.Core.Engine;

/// <summary>
/// The public, information-safe portion of a game state that every player at the table may see.
/// Implementations must never expose hidden information (opponent hands, undealt deck order, etc.).
/// </summary>
public interface IGamePublicView
{
    /// <summary>Identifier of the table this view belongs to.</summary>
    Guid TableId { get; }

    /// <summary>The game being played.</summary>
    GameType GameType { get; }

    /// <summary>Seat index that must act next, or <c>null</c> when no seat is active.</summary>
    int? ActiveSeatIndex { get; }

    /// <summary>Current game phase (engine-defined name, e.g. "Bidding", "Play", "Showdown").</summary>
    string Phase { get; }
}
