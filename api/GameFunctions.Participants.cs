using System.Net;
using System.Text.Json;
using Azure;
using Azure.Data.Tables;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

// What the leader can do with the other people in the room: remove them or change their role.
public sealed partial class GameFunctions
{
    private const int MaxRememberedRemovals = 50;

    [Function("RemoveParticipant")]
    public async Task<HttpResponseData> RemoveParticipant(
        [HttpTrigger(AuthorizationLevel.Anonymous, "delete", Route = "rooms/{code}/participants/{participantId}")]
        HttpRequestData req,
        string code,
        string participantId)
    {
        var (room, target, error) = await FindForLeader(req, code, participantId);
        if (error is not null) return error;
        return await ParticipantResult(req, code, await RemoveByLeader(code, room!, target!));
    }

    [Function("ChangeRole")]
    public async Task<HttpResponseData> ChangeRole(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/participants/{participantId}/role")]
        HttpRequestData req,
        string code,
        string participantId)
    {
        var (room, target, error) = await FindForLeader(req, code, participantId);
        if (error is not null) return error;
        RoleRequest? input;
        try { input = await JsonSerializer.DeserializeAsync<RoleRequest>(req.Body, JsonOptions); }
        catch (JsonException) { return Error(req, HttpStatusCode.BadRequest, "invalid_request"); }
        if (input?.Role is not ("player" or "spectator"))
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var result = input.Role == Text(target!, "Role") ? null
            : input.Role == "player" ? await MakePlayer(code, room!, target!)
            : await MakeSpectator(code, room!, target!);
        return await ParticipantResult(req, code, result);
    }

    // The leader cannot choose themselves, so the room always keeps a leader who plays.
    private async Task<(TableEntity? Room, TableEntity? Target, HttpResponseData? Error)> FindForLeader(
        HttpRequestData req,
        string code,
        string participantId)
    {
        var room = await FindRoom(code);
        if (room is null) return (null, null, Error(req, HttpStatusCode.NotFound, "room_not_found"));
        var leader = await Authenticate(req, code);
        if (leader is null) return (null, null, Error(req, HttpStatusCode.Unauthorized, "invalid_session"));
        if (Text(room, "OwnerParticipantId") != leader.RowKey || participantId == leader.RowKey)
            return (null, null, Error(req, HttpStatusCode.Forbidden, "forbidden"));
        var target = await participants.GetEntityIfExistsAsync<TableEntity>(code.ToUpperInvariant(), participantId);
        if (!target.HasValue || IsNpc(target.Value!) || Text(target.Value!, "Role") is not ("player" or "spectator"))
            return (null, null, Error(req, HttpStatusCode.NotFound, "participant_not_found"));
        return (await ExpireTurnIfNeeded(code, room), target.Value, null);
    }

    private async Task<HttpResponseData> ParticipantResult(HttpRequestData req, string code, string? error)
    {
        if (error is not null) return Error(req, HttpStatusCode.Conflict, error);
        return await FindRoom(code) is { } room
            ? await Json(req, HttpStatusCode.OK, await State(code, room))
            : Error(req, HttpStatusCode.NotFound, "room_not_found");
    }

    private async Task<string?> RemoveByLeader(string code, TableEntity room, TableEntity target)
    {
        var leaving = LeavingEntry(target, room);
        leaving["RemovedByLeader"] = true;
        try { await participants.UpdateEntityAsync(leaving, ETag.All, TableUpdateMode.Replace); }
        catch (RequestFailedException ex) when (ex.Status == 404) { return null; }
        // If it does not succeed, RemoveOfflinePlayers completes it later.
        return await FinishLeave(code, leaving) is null ? null : "version_conflict";
    }

    // In a running game the player drops out as if they had left, but stays in the room.
    private async Task<string?> MakeSpectator(string code, TableEntity room, TableEntity target)
    {
        var leaving = LeavingEntry(target, room);
        if (!await StoreRole(target, "spectator")) return "participant_not_found";
        if (await FinishLeave(code, leaving, staysInRoom: true) is null) return null;
        await StoreRole(target, "player");
        return "version_conflict";
    }

    // Players only join before or after a game, as with a normal join.
    private async Task<string?> MakePlayer(string code, TableEntity room, TableEntity target)
    {
        if (IsRoundStarted(room) && GameStatus(room) != "ended") return "role_change_locked";
        if ((await Counts(code)).players >= PlayerSlots(room)) return "player_slots_full";
        if (!await StoreRole(target, "player")) return "participant_not_found";
        room = await BumpRoom(code, returningPlayer: target.RowKey);
        await PublishSignal(code, Version(room));
        return null;
    }

    // JoinedAt puts a new player at the end of the turn order. BumpRoom removes the old place in the saved order.
    private async Task<bool> StoreRole(TableEntity participant, string role)
    {
        var change = new TableEntity(participant.PartitionKey, participant.RowKey) { ["Role"] = role };
        if (role == "player" && Text(participant, "Role") == "spectator") change["JoinedAt"] = DateTimeOffset.UtcNow;
        try { await participants.UpdateEntityAsync(change, ETag.All, TableUpdateMode.Merge); }
        catch (RequestFailedException ex) when (ex.Status == 404) { return false; }
        return true;
    }

    // Lets the browser of a removed person tell this apart from a lost connection, so it does not join again by itself.
    private static void RememberRemoval(TableEntity room, TableEntity participant)
    {
        var removed = ReadRemovedSessions(room);
        removed.Add(Text(participant, "SessionTokenHash") ?? "");
        room["RemovedSessionsJson"] = JsonSerializer.Serialize(removed.TakeLast(MaxRememberedRemovals), JsonOptions);
    }

    private static List<string> ReadRemovedSessions(TableEntity room) =>
        JsonSerializer.Deserialize<List<string>>(Text(room, "RemovedSessionsJson") ?? "[]", JsonOptions) ?? [];

    private async Task<HttpResponseData> SessionError(HttpRequestData req, string code)
    {
        // During the removal the entry still exists. Afterwards only the room knows about it.
        var leaving = await Authenticate(req, code, includeLeaving: true);
        var removed = leaving?.GetBoolean("RemovedByLeader") == true
            || (SessionTokenHash(req) is { } hash
                && await FindRoom(code) is { } room
                && ReadRemovedSessions(room).Contains(hash));
        return Error(req, HttpStatusCode.Unauthorized, removed ? "removed_by_leader" : "invalid_session");
    }
}
