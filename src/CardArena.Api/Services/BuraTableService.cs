using System.Collections.Concurrent;
using CardArena.Api.Contracts;
using CardArena.Api.Hubs;
using CardArena.Bots.Bura;
using CardArena.Core.Bots;
using CardArena.Core.Cards;
using CardArena.Core.Engine;
using CardArena.Core.Table;
using CardArena.Engines.Bura;
using Microsoft.AspNetCore.SignalR;

namespace CardArena.Api.Services;

/// <summary>
/// In-memory server-authoritative coordinator for active Bura tables. Enforces version checks,
/// idempotency keys, per-player view projection, and paced bot turns.
/// </summary>
public sealed class BuraTableService(
    BuraEngine engine,
    BuraBotStrategy botStrategy,
    IHubContext<GameHub> hubContext,
    ILogger<BuraTableService> logger) : IBuraTableService
{
    /// <summary>Minimum simulated "think" time before a bot move is broadcast.</summary>
    internal const int BotMinDelayMs = 550;

    /// <summary>Maximum simulated "think" time before a bot move is broadcast.</summary>
    internal const int BotMaxDelayMs = 1150;

    /// <summary>Extra pause after a trick resolves so clients can show the trick being collected.</summary>
    internal const int TrickResolvePauseMs = 1300;

    /// <summary>Extra pause after a new hand is dealt so clients can play the dealing animation.</summary>
    internal const int DealPauseMs = 2000;

    /// <summary>Extra pause after a double is offered/answered so the stake change is readable.</summary>
    internal const int StakeChangePauseMs = 600;

    private const string BuraStateUpdatedEvent = "BuraStateUpdated";

    private readonly ConcurrentDictionary<Guid, BuraTableSession> _tables = new();

    /// <inheritdoc />
    public Task<BuraTableJoinedResponse> CreateTableAsync(
        CreateBuraTableRequest request,
        string connectionId,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentException.ThrowIfNullOrWhiteSpace(connectionId);

        if (request.BaseStake < 0m)
        {
            throw new ArgumentOutOfRangeException(nameof(request), request.BaseStake, "BaseStake must not be negative.");
        }

        if (request.TargetMatchScore < 1)
        {
            throw new ArgumentOutOfRangeException(nameof(request), request.TargetMatchScore, "TargetMatchScore must be at least 1.");
        }

        if (!Enum.IsDefined(request.BotDifficulty))
        {
            throw new ArgumentOutOfRangeException(nameof(request), request.BotDifficulty, "Unsupported bot difficulty.");
        }

        if (request.HandSize is not (BuraEngine.DefaultHandSize or BuraEngine.FiveCardHandSize))
        {
            throw new ArgumentOutOfRangeException(
                nameof(request),
                request.HandSize,
                $"HandSize must be either {BuraEngine.DefaultHandSize} or {BuraEngine.FiveCardHandSize}.");
        }

        var (seatCount, isTeamMode) = ParseMode(request.Mode);
        var playerName = string.IsNullOrWhiteSpace(request.PlayerName) ? "You" : request.PlayerName.Trim();

        var seats = new List<Seat>(seatCount)
        {
            new(0, Guid.NewGuid(), playerName, IsBot: false),
        };

        for (var i = 1; i < seatCount; i++)
        {
            var botName = isTeamMode && i == 2 ? "Partner Bot" : $"Bot {i}";
            seats.Add(new Seat(i, null, botName, IsBot: true, BotDifficulty: request.BotDifficulty));
        }

        var tableId = Guid.NewGuid();
        var options = new Dictionary<string, string>
        {
            ["TargetMatchScore"] = request.TargetMatchScore.ToString(),
            [BuraEngine.HandSizeOption] = request.HandSize.ToString(),
        };

        var setup = new GameSetup(
            TableId: tableId,
            GameType: GameType.Bura,
            Seats: SeatLayout.Create(seats, isTeamMode),
            BaseStake: request.BaseStake,
            Options: options);

        var initialState = engine.CreateInitialState(setup, CryptoRandomSource.Shared);
        var session = new BuraTableSession(tableId, initialState);
        session.ConnectionToSeat[connectionId] = 0;

        _tables[tableId] = session;

        var initialView = engine.ProjectView(initialState, 0);

        logger.LogInformation(
            "Created Bura table. TableId={TableId} GameType={GameType} Mode={Mode} HandSize={HandSize} BotDifficulty={BotDifficulty} UserId={UserId}",
            tableId,
            GameType.Bura,
            request.Mode,
            request.HandSize,
            request.BotDifficulty,
            connectionId);

        return Task.FromResult(new BuraTableJoinedResponse(tableId, 0, initialView));
    }

    /// <inheritdoc />
    public async Task<BuraActionResponse> SubmitActionAsync(
        Guid tableId,
        string connectionId,
        BuraActionRequest request,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        if (!_tables.TryGetValue(tableId, out var session))
        {
            return new BuraActionResponse(false, "Table was not found.", null);
        }

        PlayerGameView<BuraAction> callerView;
        List<(string ConnectionId, PlayerGameView<BuraAction> View)> broadcasts;
        var shouldStartBots = false;

        await session.Gate.WaitAsync(cancellationToken);
        try
        {
            if (!session.ConnectionToSeat.TryGetValue(connectionId, out var seatIndex))
            {
                return new BuraActionResponse(false, "You are not seated at this table.", null);
            }

            if (!string.IsNullOrWhiteSpace(request.IdempotencyKey)
                && session.ProcessedIdempotencyKeys.Contains(request.IdempotencyKey))
            {
                return new BuraActionResponse(true, null, engine.ProjectView(session.State, seatIndex));
            }

            if (request.ExpectedVersion.HasValue && request.ExpectedVersion.Value != session.State.Version)
            {
                return new BuraActionResponse(
                    false,
                    "Stale state version.",
                    engine.ProjectView(session.State, seatIndex));
            }

            if (!TryMapAction(request, out var action, out var mappingError))
            {
                return new BuraActionResponse(
                    false,
                    mappingError,
                    engine.ProjectView(session.State, seatIndex));
            }

            var result = engine.ApplyAction(session.State, seatIndex, action!, CryptoRandomSource.Shared);

            if (!result.IsValid)
            {
                return new BuraActionResponse(
                    false,
                    result.ErrorMessage,
                    engine.ProjectView(session.State, seatIndex));
            }

            session.NextBotDelayMs = ComputeBotDelayMs(session.State, result.NewState);
            session.State = result.NewState;

            if (!string.IsNullOrWhiteSpace(request.IdempotencyKey))
            {
                session.ProcessedIdempotencyKeys.Add(request.IdempotencyKey);
            }

            callerView = engine.ProjectView(session.State, seatIndex);
            broadcasts = BuildBroadcastViews(session);

            if (!engine.IsGameOver(session.State) && IsActiveSeatBot(session.State) && !session.IsBotLoopRunning)
            {
                session.IsBotLoopRunning = true;
                shouldStartBots = true;
            }
        }
        finally
        {
            session.Gate.Release();
        }

        await BroadcastViewsAsync(broadcasts, tableId, cancellationToken);

        if (shouldStartBots)
        {
            _ = RunBotTurnsAsync(session);
        }

        return new BuraActionResponse(true, null, callerView);
    }

    /// <inheritdoc />
    public async Task LeaveTableAsync(Guid tableId, string connectionId)
    {
        if (!_tables.TryGetValue(tableId, out var session))
        {
            return;
        }

        var removeTable = false;

        await session.Gate.WaitAsync();
        try
        {
            session.ConnectionToSeat.Remove(connectionId);
            removeTable = session.ConnectionToSeat.Count == 0;
        }
        finally
        {
            session.Gate.Release();
        }

        if (removeTable && _tables.TryRemove(tableId, out var removed))
        {
            await removed.BotLoopCts.CancelAsync();
            removed.BotLoopCts.Dispose();
            logger.LogInformation(
                "Removed empty Bura table. TableId={TableId} GameType={GameType} UserId={UserId}",
                tableId,
                GameType.Bura,
                connectionId);
        }
    }

    /// <inheritdoc />
    public async Task HandleDisconnectAsync(string connectionId)
    {
        var tableIds = _tables
            .Where(kvp => kvp.Value.ConnectionToSeat.ContainsKey(connectionId))
            .Select(kvp => kvp.Key)
            .ToArray();

        foreach (var tableId in tableIds)
        {
            await LeaveTableAsync(tableId, connectionId);
        }
    }

    private async Task RunBotTurnsAsync(BuraTableSession session)
    {
        var ct = session.BotLoopCts.Token;

        try
        {
            while (!ct.IsCancellationRequested)
            {
                await Task.Delay(session.NextBotDelayMs, ct);

                List<(string ConnectionId, PlayerGameView<BuraAction> View)>? broadcasts = null;
                var keepRunning = false;

                await session.Gate.WaitAsync(ct);
                try
                {
                    if (session.ConnectionToSeat.Count == 0
                        || engine.IsGameOver(session.State)
                        || !IsActiveSeatBot(session.State))
                    {
                        session.IsBotLoopRunning = false;
                        return;
                    }

                    var botSeatIndex = session.State.ActiveSeatIndex!.Value;
                    var botSeat = session.State.Seats.GetSeat(botSeatIndex);
                    var botDifficulty = botSeat.BotDifficulty ?? BotDifficulty.Medium;

                    // Information hiding: bots only ever see PlayerGameView, never BuraGameState.
                    var botView = engine.ProjectView(session.State, botSeatIndex);
                    var botAction = await botStrategy.ChooseActionAsync(
                        botView,
                        botDifficulty,
                        CryptoRandomSource.Shared,
                        ct);

                    var result = engine.ApplyAction(session.State, botSeatIndex, botAction, CryptoRandomSource.Shared);

                    if (!result.IsValid)
                    {
                        logger.LogError(
                            "Bot proposed illegal Bura action. TableId={TableId} GameType={GameType} UserId={UserId} Error={Error}",
                            session.TableId,
                            GameType.Bura,
                            $"bot:{botSeatIndex}",
                            result.ErrorMessage);
                        session.IsBotLoopRunning = false;
                        return;
                    }

                    session.NextBotDelayMs = ComputeBotDelayMs(session.State, result.NewState);
                    session.State = result.NewState;
                    broadcasts = BuildBroadcastViews(session);
                    keepRunning = !engine.IsGameOver(session.State) && IsActiveSeatBot(session.State);

                    if (!keepRunning)
                    {
                        session.IsBotLoopRunning = false;
                    }
                }
                finally
                {
                    session.Gate.Release();
                }

                if (broadcasts is not null)
                {
                    await BroadcastViewsAsync(broadcasts, session.TableId, ct);
                }

                if (!keepRunning)
                {
                    return;
                }
            }
        }
        catch (OperationCanceledException)
        {
            // Table was removed or closed cleanly.
        }
        catch (Exception ex)
        {
            logger.LogError(
                ex,
                "Unexpected error during Bura bot turn loop. TableId={TableId} GameType={GameType} UserId={UserId}",
                session.TableId,
                GameType.Bura,
                "bot");

            await session.Gate.WaitAsync();
            try
            {
                session.IsBotLoopRunning = false;
            }
            finally
            {
                session.Gate.Release();
            }
        }
    }

    private List<(string ConnectionId, PlayerGameView<BuraAction> View)> BuildBroadcastViews(BuraTableSession session)
    {
        var list = new List<(string, PlayerGameView<BuraAction>)>(session.ConnectionToSeat.Count);

        foreach (var (connId, seatIndex) in session.ConnectionToSeat)
        {
            list.Add((connId, engine.ProjectView(session.State, seatIndex)));
        }

        return list;
    }

    private async Task BroadcastViewsAsync(
        List<(string ConnectionId, PlayerGameView<BuraAction> View)> broadcasts,
        Guid tableId,
        CancellationToken cancellationToken)
    {
        foreach (var (connId, view) in broadcasts)
        {
            try
            {
                await hubContext.Clients.Client(connId).SendAsync(BuraStateUpdatedEvent, view, cancellationToken);
            }
            catch (Exception ex)
            {
                logger.LogWarning(
                    ex,
                    "Failed to broadcast Bura state update. TableId={TableId} GameType={GameType} UserId={UserId}",
                    tableId,
                    GameType.Bura,
                    connId);
            }
        }
    }

    /// <summary>
    /// Computes a natural, readable delay before the next bot move based on what the last
    /// transition did (trick resolved, hand dealt, stake changed). Pacing is presentation only,
    /// so a non-cryptographic jitter source is acceptable here (never used for dealing).
    /// </summary>
    internal static int ComputeBotDelayMs(BuraGameState previous, BuraGameState next)
    {
        var delay = Random.Shared.Next(BotMinDelayMs, BotMaxDelayMs + 1);

        if (next.HandNumber != previous.HandNumber)
        {
            return delay + DealPauseMs;
        }

        if (next.CompletedTricks.Count > previous.CompletedTricks.Count)
        {
            delay += TrickResolvePauseMs;
        }

        if (next.StakeMultiplier != previous.StakeMultiplier
            || next.PendingDoubleOfferBySeat != previous.PendingDoubleOfferBySeat)
        {
            delay += StakeChangePauseMs;
        }

        return delay;
    }

    private static bool IsActiveSeatBot(BuraGameState state)
    {
        if (!state.ActiveSeatIndex.HasValue)
        {
            return false;
        }

        return state.Seats.GetSeat(state.ActiveSeatIndex.Value).IsBot;
    }

    private static (int SeatCount, bool IsTeamMode) ParseMode(string mode)
        => mode?.Trim().ToLowerInvariant() switch
        {
            "1v1" => (2, false),
            "3p" => (3, false),
            "2v2" => (4, true),
            _ => throw new ArgumentException($"Unsupported Bura mode '{mode}'. Use '1v1', '3p', or '2v2'.", nameof(mode)),
        };

    private static bool TryMapAction(BuraActionRequest request, out BuraAction? action, out string? error)
    {
        action = null;
        error = null;

        if (!Enum.IsDefined(request.Kind))
        {
            error = $"Unsupported action kind '{request.Kind}'.";
            return false;
        }

        switch (request.Kind)
        {
            case BuraActionKind.PlayCards:
                if (request.Cards is null || request.Cards.Count is < 1 or > 5)
                {
                    error = "PlayCards requires between 1 and 5 cards.";
                    return false;
                }

                try
                {
                    var cards = request.Cards
                        .Select(dto => Card.Standard(dto.Suit, dto.Rank))
                        .ToArray();
                    action = BuraAction.Play(cards);
                    return true;
                }
                catch (ArgumentException ex)
                {
                    error = ex.Message;
                    return false;
                }

            case BuraActionKind.DeclareBura:
                action = BuraAction.DeclareBura();
                return true;

            case BuraActionKind.DeclareStop:
                action = BuraAction.DeclareStop();
                return true;

            case BuraActionKind.OfferDouble:
                action = BuraAction.OfferDouble();
                return true;

            case BuraActionKind.AcceptDouble:
                action = BuraAction.AcceptDouble();
                return true;

            case BuraActionKind.DeclineDouble:
                action = BuraAction.DeclineDouble();
                return true;

            default:
                error = $"Unsupported action kind '{request.Kind}'.";
                return false;
        }
    }

    private sealed class BuraTableSession(Guid tableId, BuraGameState initialState)
    {
        public Guid TableId { get; } = tableId;

        public BuraGameState State { get; set; } = initialState;

        public SemaphoreSlim Gate { get; } = new(1, 1);

        public Dictionary<string, int> ConnectionToSeat { get; } = new();

        public HashSet<string> ProcessedIdempotencyKeys { get; } = new(StringComparer.Ordinal);

        public CancellationTokenSource BotLoopCts { get; } = new();

        public bool IsBotLoopRunning { get; set; }

        public int NextBotDelayMs { get; set; } = BotMinDelayMs;
    }
}
