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
        if (gameKey != "scrabble") return Error(req, HttpStatusCode.Conflict, "npc_game_unsupported");
        if (!npcProfile.TryGetProperty("abilities", out var abilities)
            || !abilities.TryGetProperty(gameKey, out var gameAbility)
            || gameAbility.GetString() is not ("easy" or "medium" or "strong"))
            return Error(req, HttpStatusCode.BadRequest, "npc_game_unsupported");
        var profileName = npcProfile.GetProperty("name").GetString() ?? "NPC";
        var difficulty = gameAbility.GetString()!;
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
            playerCount++;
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
            ["JoinedAt"] = DateTimeOffset.UtcNow, ["LastSeen"] = DateTimeOffset.UtcNow, ["IsNpc"] = true, ["NpcDifficulty"] = difficulty,
            ["NpcCatalogId"] = input.CatalogId, ["NpcPreferencesJson"] = preferences, ["NpcMessagesJson"] = messages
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
        if (RoomGameKey(room) != "scrabble") return Error(req, HttpStatusCode.Conflict, "game_not_ready");
        var tiles = GameStatus(room) == "waiting" ? null : ScrabbleHand(room, npc.Value!, ReadScrabbleHands(room));
        return await Json(req, HttpStatusCode.OK, new PrivateHandDto(tiles ?? [], tiles is not null));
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

    private async Task AppendNpcWinComments(string code, string gameId, IReadOnlyList<GameStandingDto> standings)
    {
        if (comments is null || standings.Count == 0) return;
        var winningScore = standings.Max(standing => standing.TotalPoints);
        foreach (var winner in standings.Where(standing => !standing.Departed
            && standing.TotalPoints == winningScore
            && standing.ParticipantId is not null))
        {
            var result = await participants.GetEntityIfExistsAsync<TableEntity>(code.ToUpperInvariant(), winner.ParticipantId!);
            if (!result.HasValue || !IsNpc(result.Value!)) continue;
            var configured = Text(result.Value!, "NpcMessagesJson");
            if (string.IsNullOrWhiteSpace(configured)) continue;
            using var messages = JsonDocument.Parse(configured);
            if (!messages.RootElement.TryGetProperty("gameWon", out var value)) continue;
            var choices = value.ValueKind switch
            {
                JsonValueKind.String => new[] { value.GetString() ?? "" },
                JsonValueKind.Array => value
                    .EnumerateArray()
                    .Where(item => item.ValueKind == JsonValueKind.String)
                    .Select(item => item.GetString() ?? "")
                    .ToArray(),
                _ => []
            };
            choices = choices.Select(text => text.Trim()).Where(text => text.Length is > 0 and <= 500).ToArray();
            if (choices.Length == 0) continue;
            await AppendNpcComment(code, gameId, result.Value!, "gameWon", choices[Random.Shared.Next(choices.Length)]);
        }
    }

    private async Task AppendNpcComment(string code, string gameId, TableEntity npc, string eventName, string text)
    {
        if (comments is null) return;
        var key = $"{gameId}:{npc.RowKey}:{eventName}";
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var room = await FindRoom(code);
            if (room is null) return;
            var sent = JsonSerializer.Deserialize<HashSet<string>>(
                Text(room, "NpcMessagesSentJson") ?? "[]",
                JsonOptions) ?? new();
            if (!sent.Add(key)) return;
            var sequence = (room.GetInt64("CommentSequence") ?? 0) + 1;
            room["CommentSequence"] = sequence;
            room["NpcMessagesSentJson"] = JsonSerializer.Serialize(sent, JsonOptions);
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

    private async Task AppendNpcEventComment(string code, string gameId, TableEntity npc, string eventName)
    {
        if (!IsNpc(npc) || comments is null || Text(npc, "NpcMessagesJson") is not { } configured) return;
        using var messages = JsonDocument.Parse(configured);
        if (!messages.RootElement.TryGetProperty(eventName, out var value)) return;
        var text = value.ValueKind == JsonValueKind.String
            ? value.GetString()
            : value.ValueKind == JsonValueKind.Array
                ? value.EnumerateArray().FirstOrDefault(item => item.ValueKind == JsonValueKind.String).GetString()
                : null;
        if (!string.IsNullOrWhiteSpace(text) && text.Trim().Length <= 500)
            await AppendNpcComment(code, gameId, npc, eventName, text.Trim());
    }

    private static bool IsNpc(TableEntity participant)
        => participant.TryGetValue("IsNpc", out var value) && value is true;
}
