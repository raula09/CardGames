namespace CardArena.Core.Cards;

/// <summary>
/// Abstraction over a source of randomness. Game engines depend on this interface (never on
/// <see cref="System.Random"/>) so that shuffling and dealing stay injectable and deterministic
/// in tests.
/// </summary>
public interface IRandomSource
{
    /// <summary>Returns a non-negative random integer that is less than <paramref name="maxExclusive"/>.</summary>
    int NextInt(int maxExclusive);

    /// <summary>
    /// Returns a random integer that is greater than or equal to <paramref name="minInclusive"/>
    /// and less than <paramref name="maxExclusive"/>.
    /// </summary>
    int NextInt(int minInclusive, int maxExclusive);
}
