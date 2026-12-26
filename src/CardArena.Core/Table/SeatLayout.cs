namespace CardArena.Core.Table;

/// <summary>
/// An immutable, validated seating arrangement for a table. Seats are stored ordered by
/// <see cref="Seat.SeatIndex"/> in the range <c>0..Count-1</c> clockwise.
/// Teammates are assigned by seat parity so partners sit opposite each other.
/// </summary>
public sealed class SeatLayout
{
    /// <summary>Number of seats required for a supported team mode (2v2).</summary>
    private const int TeamModeSeatCount = 4;

    private readonly Seat[] _seats;

    private SeatLayout(Seat[] seats, bool isTeamMode)
    {
        _seats = seats;
        IsTeamMode = isTeamMode;
    }

    /// <summary>Seats ordered <c>0..Count-1</c> clockwise.</summary>
    public IReadOnlyList<Seat> Seats => Array.AsReadOnly(_seats);

    /// <summary>Whether this layout is a team-mode (2v2) table.</summary>
    public bool IsTeamMode { get; }

    /// <summary>Number of seats at the table.</summary>
    public int Count => _seats.Length;

    /// <summary>
    /// Creates a validated layout. In team mode, exactly 4 seats are required and
    /// <see cref="Seat.Team"/> is derived from seat parity (seats 0 &amp; 2 = <see cref="Team.TeamA"/>,
    /// seats 1 &amp; 3 = <see cref="Team.TeamB"/>).
    /// </summary>
    /// <exception cref="ArgumentNullException"><paramref name="seats"/> is <c>null</c>.</exception>
    /// <exception cref="ArgumentException">
    /// <paramref name="seats"/> is empty, contains duplicate indices, or has gaps in
    /// <c>0..N-1</c> numbering; or team mode was requested with a seat count other than 4.
    /// </exception>
    public static SeatLayout Create(IReadOnlyList<Seat> seats, bool isTeamMode = false)
    {
        ArgumentNullException.ThrowIfNull(seats);

        if (seats.Count == 0)
        {
            throw new ArgumentException("At least one seat is required.", nameof(seats));
        }

        if (seats.Any(seat => seat is null))
        {
            throw new ArgumentException("Seats must not contain null entries.", nameof(seats));
        }

        var ordered = seats.OrderBy(seat => seat.SeatIndex).ToArray();

        for (var expected = 0; expected < ordered.Length; expected++)
        {
            if (ordered[expected].SeatIndex != expected)
            {
                throw new ArgumentException(
                    $"Seat indices must be contiguous 0..{ordered.Length - 1} with no duplicates. " +
                    $"Found {ordered[expected].SeatIndex} where {expected} was expected.",
                    nameof(seats));
            }
        }

        if (isTeamMode)
        {
            if (ordered.Length != TeamModeSeatCount)
            {
                throw new ArgumentException(
                    $"Team mode requires exactly {TeamModeSeatCount} seats but received {ordered.Length}.",
                    nameof(seats));
            }

            for (var i = 0; i < ordered.Length; i++)
            {
                ordered[i] = ordered[i] with { Team = (Team)(ordered[i].SeatIndex % 2) };
            }
        }

        return new SeatLayout(ordered, isTeamMode);
    }

    /// <summary>Returns the seat at <paramref name="seatIndex"/>.</summary>
    /// <exception cref="ArgumentOutOfRangeException"><paramref name="seatIndex"/> is out of range.</exception>
    public Seat GetSeat(int seatIndex)
    {
        ValidateSeatIndex(seatIndex);

        return _seats[seatIndex];
    }

    /// <summary>Returns the next seat clockwise from <paramref name="seatIndex"/>.</summary>
    /// <exception cref="ArgumentOutOfRangeException"><paramref name="seatIndex"/> is out of range.</exception>
    public Seat GetNextSeatClockwise(int seatIndex)
    {
        ValidateSeatIndex(seatIndex);

        return _seats[(seatIndex + 1) % Count];
    }

    /// <summary>
    /// Returns the seat directly opposite <paramref name="seatIndex"/>
    /// (<c>(seatIndex + Count / 2) % Count</c>).
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException"><paramref name="seatIndex"/> is out of range.</exception>
    /// <exception cref="InvalidOperationException">The layout has an odd number of seats.</exception>
    public Seat GetOppositeSeat(int seatIndex)
    {
        ValidateSeatIndex(seatIndex);

        if (Count % 2 != 0)
        {
            throw new InvalidOperationException(
                $"An opposite seat requires an even number of seats; this layout has {Count}.");
        }

        return _seats[(seatIndex + (Count / 2)) % Count];
    }

    /// <summary>
    /// Returns the partner of <paramref name="seatIndex"/> when in team mode, otherwise <c>null</c>.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException"><paramref name="seatIndex"/> is out of range.</exception>
    /// <exception cref="InvalidOperationException">Team mode with an odd seat count.</exception>
    public Seat? GetPartner(int seatIndex)
    {
        ValidateSeatIndex(seatIndex);

        return IsTeamMode ? GetOppositeSeat(seatIndex) : null;
    }

    /// <summary>
    /// Whether <paramref name="seatA"/> and <paramref name="seatB"/> are on the same team.
    /// Always <c>false</c> outside team mode, and <c>false</c> for a seat compared with itself.
    /// </summary>
    /// <exception cref="ArgumentOutOfRangeException">Either index is out of range.</exception>
    public bool AreTeammates(int seatA, int seatB)
    {
        ValidateSeatIndex(seatA);
        ValidateSeatIndex(seatB);

        if (!IsTeamMode)
        {
            return false;
        }

        return seatA != seatB && _seats[seatA].Team == _seats[seatB].Team;
    }

    private void ValidateSeatIndex(int seatIndex)
    {
        if (seatIndex < 0 || seatIndex >= Count)
        {
            throw new ArgumentOutOfRangeException(
                nameof(seatIndex),
                seatIndex,
                $"Seat index must be in the range 0..{Count - 1}.");
        }
    }
}
