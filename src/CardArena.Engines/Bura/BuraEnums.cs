namespace CardArena.Engines.Bura;

/// <summary>The current phase of a Bura hand or match.</summary>
public enum BuraPhase
{
    /// <summary>The trick leader may play a valid combination, declare Bura/Stop, or offer a stake double.</summary>
    Lead,

    /// <summary>A follower must play the required number of cards into the current trick.</summary>
    Follow,

    /// <summary>One or more opponents must accept or decline a pending stake double (Davi/Se).</summary>
    DoubleResponse,

    /// <summary>The game/match has finished.</summary>
    GameOver,
}

/// <summary>The kind of action a player can take in Bura.</summary>
public enum BuraActionKind
{
    /// <summary>Play 1 to 5 cards into the current trick.</summary>
    PlayCards,

    /// <summary>Declare Bura (all cards in hand are trumps on lead) to immediately win the hand.</summary>
    DeclareBura,

    /// <summary>Declare Stop (claim at least 31 points) on lead to end the hand.</summary>
    DeclareStop,

    /// <summary>Offer to raise the stake multiplier by 1 (Davi, Se, etc.).</summary>
    OfferDouble,

    /// <summary>Accept a pending stake double offer.</summary>
    AcceptDouble,

    /// <summary>Decline a pending stake double offer and forfeit the hand at the current multiplier.</summary>
    DeclineDouble,
}

/// <summary>Valid leading card combinations in traditional Bura.</summary>
public enum BuraCombinationType
{
    /// <summary>Any single card.</summary>
    Single,

    /// <summary>Two cards of the same suit.</summary>
    PairSameSuit,

    /// <summary>Three cards of the same non-trump suit (Molodka).</summary>
    Molodka,

    /// <summary>Three cards of the same rank.</summary>
    ThreeOfAKind,

    /// <summary>Four cards of the same rank.</summary>
    FourOfAKind,

    /// <summary>Full hand of trump cards (Bura).</summary>
    Bura,
}

/// <summary>The reason a Bura hand ended.</summary>
public enum BuraHandEndReason
{
    /// <summary>The declarer called Stop with at least 31 points and won the hand.</summary>
    DeclaredStopSuccess,

    /// <summary>The declarer called Stop with fewer than 31 points and lost the hand.</summary>
    DeclaredStopFailed,

    /// <summary>A player declared Bura (3 trumps in hand) and immediately won.</summary>
    BuraDeclared,

    /// <summary>An opponent declined a stake double offer; the offerer won at the pre-raise multiplier.</summary>
    DoubleDeclined,

    /// <summary>All cards were played; the highest-scoring side won (or the hand ended in a draw).</summary>
    DeckExhausted,
}
