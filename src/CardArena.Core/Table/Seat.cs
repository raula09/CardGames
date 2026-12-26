using CardArena.Core.Bots;

namespace CardArena.Core.Table;

/// <summary>
/// A single seat at a table. Seats are indexed <c>0..N-1</c> clockwise.
/// </summary>
/// <exception cref="ArgumentOutOfRangeException"><c>SeatIndex</c> is negative.</exception>
/// <exception cref="ArgumentException"><c>DisplayName</c> is null or whitespace.</exception>
public sealed record Seat
{
    /// <summary>Creates a validated seat.</summary>
    /// <param name="SeatIndex">Zero-based position of the seat at the table.</param>
    /// <param name="PlayerId">The seated player, or <c>null</c> for an empty/bot-only seat.</param>
    /// <param name="DisplayName">Name shown at the table.</param>
    /// <param name="IsBot">Whether this seat is occupied by an AI bot.</param>
    /// <param name="BotDifficulty">Difficulty tier when <paramref name="IsBot"/> is <c>true</c>.</param>
    /// <param name="Team">Team assignment for team modes; set by <see cref="SeatLayout.Create"/>.</param>
    public Seat(
        int SeatIndex,
        Guid? PlayerId,
        string DisplayName,
        bool IsBot,
        BotDifficulty? BotDifficulty = null,
        Team? Team = null)
    {
        if (SeatIndex < 0)
        {
            throw new ArgumentOutOfRangeException(nameof(SeatIndex), SeatIndex, "SeatIndex must not be negative.");
        }

        if (string.IsNullOrWhiteSpace(DisplayName))
        {
            throw new ArgumentException("DisplayName must not be null or whitespace.", nameof(DisplayName));
        }

        this.SeatIndex = SeatIndex;
        this.PlayerId = PlayerId;
        this.DisplayName = DisplayName;
        this.IsBot = IsBot;
        this.BotDifficulty = BotDifficulty;
        this.Team = Team;
    }

    /// <summary>Zero-based position of the seat at the table.</summary>
    public int SeatIndex { get; }

    /// <summary>The seated player, or <c>null</c> for an empty/bot-only seat.</summary>
    public Guid? PlayerId { get; init; }

    /// <summary>Name shown at the table.</summary>
    public string DisplayName { get; }

    /// <summary>Whether this seat is occupied by an AI bot.</summary>
    public bool IsBot { get; init; }

    /// <summary>Difficulty tier when <see cref="IsBot"/> is <c>true</c>.</summary>
    public BotDifficulty? BotDifficulty { get; init; }

    /// <summary>Team assignment for team modes; <c>null</c> outside team mode.</summary>
    public Team? Team { get; init; }

    /// <summary>Human-readable description of the seat.</summary>
    public override string ToString()
        => $"{SeatIndex}: {DisplayName}{(IsBot ? " (bot)" : string.Empty)}";
}
