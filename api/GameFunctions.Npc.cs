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
    private const string SilentNpc = "none";
    private const string DefaultNpcLanguage = "en";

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
        if (await ReadInput<NpcRequest>(req) is not { } input)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var language = input.Language ?? DefaultNpcLanguage;
        if (language is not ("tlh" or "de" or "en" or SilentNpc))
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        using var catalog = await ReadNpcCatalog();
        var npcProfile = FindNpcProfile(catalog.RootElement, input.CatalogId);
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
        var playerCount = 0;
        await foreach (var item in participants.QueryAsync<TableEntity>(
            x => x.PartitionKey == code && x.GetString("Role") == "player"))
        {
            if (!OfflineTooLong(item)) playerCount++;
            if (Text(item, "NpcCatalogId") == input.CatalogId)
                return Error(req, HttpStatusCode.Conflict, "npc_already_added");
        }
        if (playerCount >= PlayerSlots(room)) return Error(req, HttpStatusCode.Conflict, "player_slots_full");
        var id = $"npc-{Guid.NewGuid():N}";
        // The list of players shows this language, so it is empty for an NPC that says nothing.
        var shownLanguage = language == SilentNpc ? "" : language;
        var profile = new ParticipantProfile(profileName, Language: shownLanguage, Avatar: avatar);
        var name = profile.Name;
        await participants.AddEntityAsync(new TableEntity(code, id)
        {
            ["DisplayName"] = name,
            ["Role"] = "player",
            ["ProfileJson"] = JsonSerializer.Serialize(profile, JsonOptions),
            ["JoinedAt"] = DateTimeOffset.UtcNow,
            ["LastSeen"] = DateTimeOffset.UtcNow,
            ["IsNpc"] = true,
            ["NpcCatalogId"] = input.CatalogId,
            ["NpcAbilitiesJson"] = abilities.GetRawText(),
            ["NpcPreferencesJson"] = preferences,
            ["NpcLanguage"] = language
        });
        room = await BumpRoom(code);
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    [Function("GetNpcHand")]
    public async Task<HttpResponseData> GetNpcHand(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "rooms/{code}/npcs/{npcId}/hand")]
        HttpRequestData req,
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

    private static async Task<JsonDocument> ReadNpcCatalog() =>
        JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(
            AppContext.BaseDirectory,
            "data",
            "npc-catalog.json")));

    // Without such a profile, the result has the kind Undefined.
    private static JsonElement FindNpcProfile(JsonElement catalog, string? catalogId) =>
        catalog
            .GetProperty("profiles")
            .EnumerateArray()
            .FirstOrDefault(profile => profile.GetProperty("id").GetString() == catalogId);

    private static string NpcLanguage(TableEntity npc) => Text(npc, "NpcLanguage") ?? DefaultNpcLanguage;

    // At the end of the game: every NPC in the first place says something, but only one of those who lost.
    private async Task AppendNpcResultComments(string code, IReadOnlyList<GameStandingDto> standings)
    {
        if (comments is null || standings.Count == 0) return;
        var winningScore = standings.Max(standing => standing.TotalPoints);
        var winners = standings.Where(standing => standing.TotalPoints == winningScore).ToArray();
        var eventName = winners.Length > 1 ? "gameTied" : "gameWon";
        foreach (var winner in winners.Where(winner => !winner.Departed))
        {
            var result = await participants.GetEntityIfExistsAsync<TableEntity>(
                code.ToUpperInvariant(),
                winner.ParticipantId);
            if (result.HasValue) await AppendNpcEventComment(code, result.Value!, eventName);
        }
        var losers = standings
            .Where(standing => standing.TotalPoints < winningScore && !standing.Departed)
            .ToArray();
        Random.Shared.Shuffle(losers);
        foreach (var loser in losers)
        {
            var result = await participants.GetEntityIfExistsAsync<TableEntity>(
                code.ToUpperInvariant(),
                loser.ParticipantId);
            if (result.HasValue && await AppendNpcEventComment(code, result.Value!, "gameLost")) return;
        }
    }

    // False if the participant has nothing to say about this event.
    private async Task<bool> AppendNpcEventComment(string code, TableEntity npc, string eventName)
    {
        if (!IsNpc(npc) || await NpcMessage(npc, eventName) is not { } text) return false;
        return await AppendComment(code, sequence => new(
            sequence,
            Text(npc, "DisplayName") ?? "",
            ProfileColor(npc),
            text,
            DateTimeOffset.UtcNow)) is not null;
    }

    // One of the texts for the event in the language of the NPC, chosen at random.
    // They come from the catalog, so new texts also reach the NPCs that are already in a room.
    private static async Task<string?> NpcMessage(TableEntity npc, string eventName)
    {
        var language = NpcLanguage(npc);
        if (language == SilentNpc) return null;
        using var catalog = await ReadNpcCatalog();
        var profile = FindNpcProfile(catalog.RootElement, Text(npc, "NpcCatalogId"));
        if (profile.ValueKind != JsonValueKind.Object
            || !profile.TryGetProperty("messages", out var messages)
            || !messages.TryGetProperty(language, out var texts)
            || !texts.TryGetProperty(eventName, out var entries))
            return null;
        var choices = entries
            .EnumerateArray()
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
