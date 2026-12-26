using CardArena.Core.Bots;
using CardArena.Core.Table;
using FluentAssertions;

namespace CardArena.Engines.Tests;

/// <summary>
/// Tests for <see cref="Seat"/> validation and <see cref="SeatLayout"/> clockwise indexing,
/// partner/opposite lookup, and 2v2 team parity (SeatIndex % 2).
/// </summary>
public sealed class SeatAndTeamParityTests
{
    [Theory]
    [InlineData(2, 0, 1)]
    [InlineData(3, 1, 2)]
    [InlineData(4, 3, 0)]
    [InlineData(6, 5, 0)]
    public void GetNextSeatClockwise_AdvancesAndWrapsAround(int seatCount, int from, int expectedNext)
    {
        var layout = CreateLayout(seatCount);

        var next = layout.GetNextSeatClockwise(from);

        next.SeatIndex.Should().Be(expectedNext);
        next.Should().Be(layout.GetSeat(expectedNext));
    }

    [Fact]
    public void Create_StoresUnorderedInputSeatsSortedBySeatIndex()
    {
        var layout = SeatLayout.Create(new[]
        {
            new Seat(2, Guid.NewGuid(), "P2", false),
            new Seat(0, Guid.NewGuid(), "P0", false),
            new Seat(3, Guid.NewGuid(), "P3", false),
            new Seat(1, Guid.NewGuid(), "P1", false),
        });

        layout.Count.Should().Be(4);
        layout.Seats.Select(seat => seat.SeatIndex).Should().Equal(0, 1, 2, 3);
        layout.Seats.Select(seat => seat.DisplayName).Should().Equal("P0", "P1", "P2", "P3");
        layout.Seats.Should().Equal(Enumerable.Range(0, 4).Select(layout.GetSeat));
    }

    [Fact]
    public void Create_WithEmptySeatList_ThrowsArgumentException()
    {
        var act = () => SeatLayout.Create(Array.Empty<Seat>());

        act.Should().Throw<ArgumentException>();
    }

    [Fact]
    public void Create_WithNullSeatList_ThrowsArgumentNullException()
    {
        var act = () => SeatLayout.Create(null!);

        act.Should().Throw<ArgumentNullException>();
    }

    [Fact]
    public void Create_WithDuplicateSeatIndices_ThrowsArgumentException()
    {
        var act = () => SeatLayout.Create(new[]
        {
            new Seat(0, Guid.NewGuid(), "P0", false),
            new Seat(0, Guid.NewGuid(), "P0-Duplicate", false),
        });

        act.Should().Throw<ArgumentException>();
    }

    [Fact]
    public void Create_WithGapInSeatIndices_ThrowsArgumentException()
    {
        var act = () => SeatLayout.Create(new[]
        {
            new Seat(0, Guid.NewGuid(), "P0", false),
            new Seat(2, Guid.NewGuid(), "P2", false),
        });

        act.Should().Throw<ArgumentException>();
    }

    [Fact]
    public void Create_WithIndicesNotStartingAtZero_ThrowsArgumentException()
    {
        var act = () => SeatLayout.Create(new[]
        {
            new Seat(1, Guid.NewGuid(), "P1", false),
            new Seat(2, Guid.NewGuid(), "P2", false),
        });

        act.Should().Throw<ArgumentException>();
    }

    [Fact]
    public void Create_TeamModeWithWrongSeatCount_ThrowsArgumentException()
    {
        foreach (var count in new[] { 1, 2, 3, 5, 6 })
        {
            var seats = CreateSeats(count);
            var act = () => SeatLayout.Create(seats, isTeamMode: true);

            act.Should().Throw<ArgumentException>($"team mode requires exactly 4 seats, not {count}");
        }
    }

    [Fact]
    public void Seat_WithNegativeSeatIndex_ThrowsArgumentOutOfRangeException()
    {
        var act = () => new Seat(-1, Guid.NewGuid(), "P", false);

        act.Should().Throw<ArgumentOutOfRangeException>();
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public void Seat_WithBlankDisplayName_ThrowsArgumentException(string? displayName)
    {
        var act = () => new Seat(0, Guid.NewGuid(), displayName!, false);

        act.Should().Throw<ArgumentException>();
    }

    [Fact]
    public void Create_TeamMode_AssignsTeamsBySeatParityIgnoringCallerValues()
    {
        var layout = SeatLayout.Create(new[]
        {
            new Seat(0, Guid.NewGuid(), "P0", false, Team: Team.TeamB),
            new Seat(1, Guid.NewGuid(), "P1", false, Team: Team.TeamA),
            new Seat(2, null, "Bot", true, BotDifficulty.Hard, Team: Team.TeamB),
            new Seat(3, Guid.NewGuid(), "P3", false),
        }, isTeamMode: true);

        layout.IsTeamMode.Should().BeTrue();
        layout.Count.Should().Be(4);

        layout.GetSeat(0).Team.Should().Be(Team.TeamA);
        layout.GetSeat(1).Team.Should().Be(Team.TeamB);
        layout.GetSeat(2).Team.Should().Be(Team.TeamA);
        layout.GetSeat(3).Team.Should().Be(Team.TeamB);

        layout.Seats.Should().OnlyContain(seat => seat.Team == (Team)(seat.SeatIndex % 2));
    }

    [Fact]
    public void Create_NonTeamMode_LeavesTeamAssignmentsUntouched()
    {
        var layout = SeatLayout.Create(new[]
        {
            new Seat(0, Guid.NewGuid(), "P0", false),
            new Seat(1, Guid.NewGuid(), "P1", false),
            new Seat(2, Guid.NewGuid(), "P2", false),
        });

        layout.IsTeamMode.Should().BeFalse();
        layout.Seats.Should().OnlyContain(seat => seat.Team == null);
    }

    [Fact]
    public void GetPartner_InTeamMode_ReturnsOppositeSeatForEverySeat()
    {
        var layout = CreateTeamLayout();

        layout.GetPartner(0)!.SeatIndex.Should().Be(2);
        layout.GetPartner(2)!.SeatIndex.Should().Be(0);
        layout.GetPartner(1)!.SeatIndex.Should().Be(3);
        layout.GetPartner(3)!.SeatIndex.Should().Be(1);
    }

    [Fact]
    public void GetPartner_InNonTeamMode_ReturnsNull()
    {
        foreach (var count in new[] { 2, 3, 4, 6 })
        {
            var layout = CreateLayout(count);

            for (var seatIndex = 0; seatIndex < count; seatIndex++)
            {
                layout.GetPartner(seatIndex).Should().BeNull();
            }
        }
    }

    [Theory]
    [InlineData(0, 2)]
    [InlineData(1, 3)]
    [InlineData(2, 0)]
    [InlineData(3, 1)]
    public void GetOppositeSeat_OnFourSeatTeamLayout_ReturnsSeatAcrossTheTable(int seatIndex, int expected)
    {
        var layout = CreateTeamLayout();

        layout.GetOppositeSeat(seatIndex).SeatIndex.Should().Be(expected);
    }

    [Fact]
    public void GetOppositeSeat_OnTwoSeatLayout_ReturnsTheOtherSeat()
    {
        var layout = CreateLayout(2);

        layout.GetOppositeSeat(0).SeatIndex.Should().Be(1);
        layout.GetOppositeSeat(1).SeatIndex.Should().Be(0);
    }

    [Fact]
    public void GetOppositeSeat_OnSixSeatLayout_ReturnsSeatThreePlacesAway()
    {
        var layout = CreateLayout(6);

        layout.GetOppositeSeat(0).SeatIndex.Should().Be(3);
        layout.GetOppositeSeat(4).SeatIndex.Should().Be(1);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(3)]
    [InlineData(5)]
    public void GetOppositeSeat_WithOddSeatCount_ThrowsInvalidOperationException(int seatCount)
    {
        var layout = CreateLayout(seatCount);

        var act = () => layout.GetOppositeSeat(0);

        act.Should().Throw<InvalidOperationException>();
    }

    [Fact]
    public void AreTeammates_InTeamMode_DetectsSameTeamOnly()
    {
        var layout = CreateTeamLayout();

        layout.AreTeammates(0, 2).Should().BeTrue();
        layout.AreTeammates(2, 0).Should().BeTrue();
        layout.AreTeammates(1, 3).Should().BeTrue();
        layout.AreTeammates(3, 1).Should().BeTrue();

        layout.AreTeammates(0, 1).Should().BeFalse();
        layout.AreTeammates(0, 3).Should().BeFalse();
        layout.AreTeammates(2, 2).Should().BeFalse("a seat is not its own teammate");
        layout.AreTeammates(0, 0).Should().BeFalse();
    }

    [Fact]
    public void AreTeammates_InNonTeamMode_AlwaysReturnsFalse()
    {
        foreach (var count in new[] { 2, 3, 4, 5, 6 })
        {
            var layout = CreateLayout(count);

            for (var seatA = 0; seatA < count; seatA++)
            {
                for (var seatB = 0; seatB < count; seatB++)
                {
                    layout.AreTeammates(seatA, seatB).Should().BeFalse();
                }
            }
        }
    }

    [Theory]
    [InlineData(0, 1)]
    [InlineData(1, 2)]
    [InlineData(2, 3)]
    [InlineData(3, 0)]
    public void IndexedLookups_ReturnSeatAndClockwiseSuccessorIncludingWrap(int seatIndex, int expectedNext)
    {
        var layout = CreateTeamLayout();

        layout.GetSeat(seatIndex).SeatIndex.Should().Be(seatIndex);
        layout.GetNextSeatClockwise(seatIndex).SeatIndex.Should().Be(expectedNext);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(4)]
    [InlineData(99)]
    public void IndexedLookups_WithOutOfRangeSeatIndex_ThrowArgumentOutOfRangeException(int seatIndex)
    {
        var layout = CreateTeamLayout();

        ((Action)(() => layout.GetSeat(seatIndex))).Should().Throw<ArgumentOutOfRangeException>();
        ((Action)(() => layout.GetNextSeatClockwise(seatIndex))).Should().Throw<ArgumentOutOfRangeException>();
        ((Action)(() => layout.GetOppositeSeat(seatIndex))).Should().Throw<ArgumentOutOfRangeException>();
        ((Action)(() => layout.GetPartner(seatIndex))).Should().Throw<ArgumentOutOfRangeException>();
        ((Action)(() => layout.AreTeammates(seatIndex, 0))).Should().Throw<ArgumentOutOfRangeException>();
        ((Action)(() => layout.AreTeammates(0, seatIndex))).Should().Throw<ArgumentOutOfRangeException>();
    }

    private static SeatLayout CreateLayout(int seatCount)
        => SeatLayout.Create(CreateSeats(seatCount));

    private static SeatLayout CreateTeamLayout()
        => SeatLayout.Create(CreateSeats(4), isTeamMode: true);

    private static Seat[] CreateSeats(int seatCount)
        => Enumerable.Range(0, seatCount)
            .Select(index => new Seat(index, Guid.NewGuid(), $"P{index}", false))
            .ToArray();
}
