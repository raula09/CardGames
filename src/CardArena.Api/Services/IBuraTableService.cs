using CardArena.Api.Contracts;

namespace CardArena.Api.Services;

/// <summary>
/// Server-authoritative manager for active Bura tables, bot turn progression, and projected
/// per-player SignalR broadcasts.
/// </summary>
public interface IBuraTableService
{
    /// <summary>Creates a new Bura table seated with the caller and AI bots.</summary>
    Task<BuraTableJoinedResponse> CreateTableAsync(
        CreateBuraTableRequest request,
        string connectionId,
        CancellationToken cancellationToken = default);

    /// <summary>Validates and applies a player's action to an active Bura table.</summary>
    Task<BuraActionResponse> SubmitActionAsync(
        Guid tableId,
        string connectionId,
        BuraActionRequest request,
        CancellationToken cancellationToken = default);

    /// <summary>Removes a connection from a specific Bura table and cleans up empty tables.</summary>
    Task LeaveTableAsync(Guid tableId, string connectionId);

    /// <summary>Removes a disconnected client from any Bura tables it belongs to.</summary>
    Task HandleDisconnectAsync(string connectionId);
}
