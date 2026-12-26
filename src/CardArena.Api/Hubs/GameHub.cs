using CardArena.Api.Contracts;
using CardArena.Api.Services;
using CardArena.Core.Table;
using Microsoft.AspNetCore.SignalR;

namespace CardArena.Api.Hubs;

/// <summary>Response payload for the hub connectivity check.</summary>
/// <param name="Status">Always "pong" for a successful round trip.</param>
/// <param name="ServerTimeUtc">Server time at which the ping was answered.</param>
/// <param name="ConnectionId">The caller's SignalR connection identifier.</param>
public sealed record PingResponse(string Status, DateTimeOffset ServerTimeUtc, string ConnectionId);

/// <summary>
/// Thin real-time hub. It validates/logs the connection lifecycle and delegates all game work to
/// application services; no game rules or state live here.
/// </summary>
/// <param name="buraTableService">Server-authoritative Bura table coordinator.</param>
/// <param name="logger">Structured logger for connection lifecycle and hub actions.</param>
public sealed class GameHub(IBuraTableService buraTableService, ILogger<GameHub> logger) : Hub
{
    /// <inheritdoc />
    public override async Task OnConnectedAsync()
    {
        logger.LogInformation(
            "SignalR client connected. ConnectionId={ConnectionId} UserId={UserId}",
            Context.ConnectionId,
            Context.UserIdentifier ?? "anonymous");

        await base.OnConnectedAsync();
    }

    /// <inheritdoc />
    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        if (exception is null)
        {
            logger.LogInformation(
                "SignalR client disconnected. ConnectionId={ConnectionId} UserId={UserId}",
                Context.ConnectionId,
                Context.UserIdentifier ?? "anonymous");
        }
        else
        {
            logger.LogWarning(
                exception,
                "SignalR client disconnected with error. ConnectionId={ConnectionId} UserId={UserId}",
                Context.ConnectionId,
                Context.UserIdentifier ?? "anonymous");
        }

        await buraTableService.HandleDisconnectAsync(Context.ConnectionId);
        await base.OnDisconnectedAsync(exception);
    }

    /// <summary>
    /// Connectivity round trip used by clients to verify the hub connection (and, when supplied,
    /// to log the table context). Never hides failures: any exception surfaces to the caller.
    /// </summary>
    /// <param name="tableId">Optional table identifier for diagnostics.</param>
    /// <param name="gameType">Optional game type for diagnostics.</param>
    public Task<PingResponse> Ping(string? tableId = null, string? gameType = null)
    {
        logger.LogInformation(
            "Ping received. TableId={TableId} GameType={GameType} UserId={UserId} ConnectionId={ConnectionId}",
            tableId ?? "none",
            gameType ?? "none",
            Context.UserIdentifier ?? "anonymous",
            Context.ConnectionId);

        return Task.FromResult(new PingResponse("pong", DateTimeOffset.UtcNow, Context.ConnectionId));
    }

    /// <summary>Creates a new Bura table against AI bots and seats the caller at seat 0.</summary>
    public async Task<BuraTableJoinedResponse> CreateBuraTable(CreateBuraTableRequest request)
    {
        var response = await buraTableService.CreateTableAsync(
            request,
            Context.ConnectionId,
            Context.ConnectionAborted);

        await Groups.AddToGroupAsync(Context.ConnectionId, GetBuraGroupName(response.TableId));

        logger.LogInformation(
            "Client joined Bura table. TableId={TableId} GameType={GameType} UserId={UserId}",
            response.TableId,
            GameType.Bura,
            Context.UserIdentifier ?? Context.ConnectionId);

        return response;
    }

    /// <summary>Submits a player action to an active Bura table.</summary>
    public async Task<BuraActionResponse> SubmitBuraAction(Guid tableId, BuraActionRequest request)
    {
        logger.LogInformation(
            "Bura action submitted. TableId={TableId} GameType={GameType} Kind={Kind} UserId={UserId}",
            tableId,
            GameType.Bura,
            request?.Kind,
            Context.UserIdentifier ?? Context.ConnectionId);

        return await buraTableService.SubmitActionAsync(
            tableId,
            Context.ConnectionId,
            request!,
            Context.ConnectionAborted);
    }

    /// <summary>Leaves an active Bura table.</summary>
    public async Task LeaveBuraTable(Guid tableId)
    {
        await Groups.RemoveFromGroupAsync(Context.ConnectionId, GetBuraGroupName(tableId));
        await buraTableService.LeaveTableAsync(tableId, Context.ConnectionId);

        logger.LogInformation(
            "Client left Bura table. TableId={TableId} GameType={GameType} UserId={UserId}",
            tableId,
            GameType.Bura,
            Context.UserIdentifier ?? Context.ConnectionId);
    }

    private static string GetBuraGroupName(Guid tableId) => $"bura:{tableId}";
}
