namespace CardArena.Core.Table;

/// <summary>
/// Team assignment in team modes. Teams are assigned by seat parity
/// (<c>SeatIndex % 2</c>) so partners sit opposite each other.
/// </summary>
public enum Team
{
    TeamA = 0,
    TeamB = 1,
}
