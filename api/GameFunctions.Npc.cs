using System.Net;
using System.Text.Json;
using Azure;
using Azure.Data.Tables;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

// Computer players and their comments.
public sealed partial class GameFunctions
{
    [Function("AddNpc")]
    public async Task<HttpResponseData> AddNpc(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/npcs")] HttpRequestData req,
        string code)
    {
        code = code.ToUpperInvariant();
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var leader = await Authenticate(req, code);
        if (leader is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(room, "OwnerParticipantId") != leader.RowKey) return Error(req, HttpStatusCode.Forbidden, "forbidden");
        if (GameStatus(room) is not ("waiting" or "ended") || (GameStatus(room) == "waiting" && IsRoundStarted(room)))
            return Error(req, HttpStatusCode.Conflict, "npc_configuration_locked");
        var input = await JsonSerializer.DeserializeAsync<NpcRequest>(req.Body, JsonOptions) ?? new();
        using var catalog = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(
            AppContext.BaseDirectory,
            "data",
            "npc-catalog.json")));
        var npcProfile = catalog.RootElement
            .GetProperty("profiles")
            .EnumerateArray()
            .FirstOrDefault(profile => profile.GetProperty("id").GetString() == input.CatalogId);
        if (npcProfile.ValueKind != JsonValueKind.Object
            || !npcProfile.TryGetProperty("isPublic", out var isPublic)
            || isPublic.ValueKind != JsonValueKind.True)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var gameKey = RoomGameKey(room);
        if (!RoomGame(room).SupportsNpcs) return Error(req, HttpStatusCode.Conflict, "npc_game_unsupported");
        if (!npcProfile.TryGetProperty("abilities", out var abilities)
            || AbilityFor(abilities, gameKey) is null)
            return Error(req, HttpStatusCode.BadRequest, "npc_game_unsupported");
        var profileName = npcProfile.GetProperty("name").GetString() ?? "NPC";
        var avatar = npcProfile
            .GetProperty("avatar")
            .Deserialize<AvatarConfig>(JsonOptions) ?? new AvatarConfig("motif");
        var preferences = npcProfile.GetProperty("preferences").GetRawText();
        var messages = npcProfile.TryGetProperty("messages", out var configuredMessages)
            ? configuredMessages.GetRawText()
            : "{}";
        var playerCount = 0;
        await foreach (var item in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code && x.GetString("Role") == "player"))
        {
            if (!OfflineTooLong(item)) playerCount++;
            if (Text(item, "NpcCatalogId") == input.CatalogId)
                return Error(req, HttpStatusCode.Conflict, "npc_already_added");
        }
        if (playerCount >= PlayerSlots(room)) return Error(req, HttpStatusCode.Conflict, "player_slots_full");
        var id = $"npc-{Guid.NewGuid():N}";
        var profile = new ParticipantProfile(profileName, Language: "de", Avatar: avatar);
        var name = profile.Name;
        await participants.AddEntityAsync(new TableEntity(code, id)
        {
            ["DisplayName"] = name, ["Role"] = "player", ["ProfileJson"] = JsonSerializer.Serialize(profile, JsonOptions),
            ["JoinedAt"] = DateTimeOffset.UtcNow, ["LastSeen"] = DateTimeOffset.UtcNow, ["IsNpc"] = true,
            ["NpcCatalogId"] = input.CatalogId, ["NpcAbilitiesJson"] = abilities.GetRawText(),
            ["NpcPreferencesJson"] = preferences, ["NpcMessagesJson"] = messages
        });
        room = await BumpRoom(code);
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    [Function("GetNpcHand")]
    public async Task<HttpResponseData> GetNpcHand(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "rooms/{code}/npcs/{npcId}/hand")] HttpRequestData req,
        string code,
        string npcId)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var leader = await Authenticate(req, code);
        if (leader is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(room, "OwnerParticipantId") != leader.RowKey) return Error(req, HttpStatusCode.Forbidden, "forbidden");
        var npc = await participants.GetEntityIfExistsAsync<TableEntity>(code.ToUpperInvariant(), npcId);
        if (!npc.HasValue || !IsNpc(npc.Value!)) return Error(req, HttpStatusCode.NotFound, "npc_not_found");
        return await Json(req, HttpStatusCode.OK, PrivateHand(room, npc.Value!));
    }

    [Function("RemoveNpc")]
    public async Task<HttpResponseData> RemoveNpc(
        [HttpTrigger(AuthorizationLevel.Anonymous, "delete", Route = "rooms/{code}/npcs/{npcId}")] HttpRequestData req,
        string code,
        string npcId)
    {
        code = code.ToUpperInvariant();
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var leader = await Authenticate(req, code);
        if (leader is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(room, "OwnerParticipantId") != leader.RowKey) return Error(req, HttpStatusCode.Forbidden, "forbidden");
        if (GameStatus(room) is not ("waiting" or "ended") || (GameStatus(room) == "waiting" && IsRoundStarted(room)))
            return Error(req, HttpStatusCode.Conflict, "npc_configuration_locked");
        var npc = await participants.GetEntityIfExistsAsync<TableEntity>(code, npcId);
        if (!npc.HasValue || !IsNpc(npc.Value!)) return Error(req, HttpStatusCode.NotFound, "npc_not_found");
        await ReleaseName(npc.Value!);
        await participants.DeleteEntityAsync(code, npcId, npc.Value!.ETag);
        room = await BumpRoom(code);
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    private async Task AppendNpcWinComments(string code, IReadOnlyList<GameStandingDto> standings)
    {
        if (comments is null || standings.Count == 0) return;
        var winningScore = standings.Max(standing => standing.TotalPoints);
        foreach (var winner in standings.Where(standing => !standing.Departed
            && standing.TotalPoints == winningScore
            && standing.ParticipantId is not null))
        {
            var result = await participants.GetEntityIfExistsAsync<TableEntity>(code.ToUpperInvariant(), winner.ParticipantId!);
            if (result.HasValue) await AppendNpcEventComment(code, result.Value!, "gameWon");
        }
    }

    private async Task AppendNpcComment(string code, TableEntity npc, string text)
    {
        if (comments is null) return;
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var room = await FindRoom(code);
            if (room is null) return;
            var sequence = (room.GetInt64("CommentSequence") ?? 0) + 1;
            room["CommentSequence"] = sequence;
            room["Version"] = Version(room) + 1;
            room["LastActivityAt"] = DateTimeOffset.UtcNow;
            try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
            catch (RequestFailedException ex) when (ex.Status == 412) { continue; }
            var comment = new CommentDto(
                sequence,
                Text(npc, "DisplayName") ?? "",
                ProfileColor(npc),
                text,
                DateTimeOffset.UtcNow);
            await comments
                .GetBlobClient($"{code.ToUpperInvariant()}/{sequence}.json")
                .UploadAsync(BinaryData.FromObjectAsJson(comment, JsonOptions), overwrite: false);
            await PublishSignal(code, Version(room));
            return;
        }
    }

    private async Task AppendNpcEventComment(string code, TableEntity npc, string eventName)
    {
        if (IsNpc(npc) && NpcMessage(npc, eventName) is { } text)
            await AppendNpcComment(code, npc, text);
    }

    // An event has one text or a list of texts. One of them is chosen at random.
    private static string? NpcMessage(TableEntity npc, string eventName)
    {
        if (Text(npc, "NpcMessagesJson") is not { Length: > 0 } configured) return null;
        using var messages = JsonDocument.Parse(configured);
        if (!messages.RootElement.TryGetProperty(eventName, out var value)) return null;
        var entries = value.ValueKind == JsonValueKind.Array ? value.EnumerateArray().ToArray() : [value];
        var choices = entries
            .Where(entry => entry.ValueKind == JsonValueKind.String)
            .Select(entry => entry.GetString()!.Trim())
            .Where(text => text.Length is > 0 and <= 500)
            .ToArray();
        return choices.Length == 0 ? null : choices[Random.Shared.Next(choices.Length)];
    }

    // An NPC can be good at one game and not know another. The room may change its game while the NPC stays.
    private static bool CanNpcPlay(TableEntity room, TableEntity npc) =>
        RoomGame(room).SupportsNpcs && NpcDifficulty(npc, RoomGameKey(room)) is not null;

    private static string? NpcDifficulty(TableEntity npc, string gameKey)
    {
        if (Text(npc, "NpcAbilitiesJson") is not { Length: > 0 } json) return null;
        using var abilities = JsonDocument.Parse(json);
        return AbilityFor(abilities.RootElement, gameKey);
    }

    private static string? AbilityFor(JsonElement abilities, string gameKey) =>
        abilities.TryGetProperty(gameKey, out var ability) && ability.GetString() is "easy" or "medium" or "strong"
            ? ability.GetString()
            : null;

    private static bool IsNpc(TableEntity participant)
        => participant.TryGetValue("IsNpc", out var value) && value is true;
}
