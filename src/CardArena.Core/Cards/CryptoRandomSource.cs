using System.Security.Cryptography;

namespace CardArena.Core.Cards;

/// <summary>
/// Cryptographically secure implementation of <see cref="IRandomSource"/>, backed exclusively by
/// <see cref="RandomNumberGenerator.GetInt32(int)"/>. This is the only randomness source that may
/// be used for shuffling or dealing.
/// </summary>
public sealed class CryptoRandomSource : IRandomSource
{
    /// <summary>Process-wide shared instance. The implementation is stateless and thread-safe.</summary>
    public static CryptoRandomSource Shared { get; } = new();

    /// <inheritdoc />
    public int NextInt(int maxExclusive)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(maxExclusive);

        return RandomNumberGenerator.GetInt32(maxExclusive);
    }

    /// <inheritdoc />
    public int NextInt(int minInclusive, int maxExclusive)
    {
        if (minInclusive >= maxExclusive)
        {
            throw new ArgumentOutOfRangeException(
                nameof(minInclusive),
                minInclusive,
                "minInclusive must be less than maxExclusive.");
        }

        return RandomNumberGenerator.GetInt32(minInclusive, maxExclusive);
    }
}
