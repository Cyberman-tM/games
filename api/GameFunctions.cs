using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Azure;
using Azure.Data.Tables;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

public sealed class GameFunctions
{
    private readonly TableClient rooms = new(Environment.GetEnvironmentVariable("AzureWebJobsStorage"), "Rooms");
    private readonly TableClient participants = new(
        Environment.GetEnvironmentVariable("AzureWebJobsStorage"),
        "Participants");
    private readonly TableClient nameClaims = new(
        Environment.GetEnvironmentVariable("AzureWebJobsStorage"),
        "NameClaims");
    private readonly TableClient blockedNames = new(
        Environment.GetEnvironmentVariable("AzureWebJobsStorage"),
        "BlockedNames");
    private readonly TableClient managedAvatars = new(
        Environment.GetEnvironmentVariable("AzureWebJobsStorage"),
        "ManagedProfiles");
    private readonly BlobContainerClient? signals;
    private readonly BlobContainerClient? comments;
    private readonly BlobContainerClient? history;
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private static readonly TimeSpan OnlineWindow = TimeSpan.FromSeconds(15);
    private static readonly TimeSpan AbandonedRoomTimeout = TimeSpan.FromMinutes(30);
    private const int MaxRoomsClosedPerRequest = 5;
    private const string ApiVersion = "1.0";
    private const string BackendVersion = "2026.12.15-dev";
    private const int MaxDisplayNameLength = 20;
    private static readonly ParticipantDto SystemParticipant = new("system-beq", "beq", "spectator", true, false,
        new ParticipantProfile(
            "beq",
            Language: "",
            Avatar: new AvatarConfig(Type: "system", Url: "assets/avatar-beq.png")),
        IsSystem: true);
    private static readonly IReadOnlyDictionary<string, int> TilePoints = new Dictionary<string, int>(StringComparer.Ordinal)
    {
        ["n"] = 1, ["H"] = 1, ["'"] = 1, ["r"] = 2, ["q"] = 2, ["m"] = 2, ["p"] = 2, ["j"] = 2, ["S"] = 2, ["D"] = 2,
        ["l"] = 2, ["gh"] = 2, ["b"] = 3, ["tlh"] = 3, ["ch"] = 3, ["Q"] = 3, ["v"] = 3, ["ng"] = 3, ["y"] = 3,
        ["w"] = 3, ["t"] = 3
    };
    private sealed record DiceSet(string?[] Vowels, Dictionary<string, string[]> Dice, string[][] Starter);
    private static readonly Lazy<DiceSet> Dice = new(() =>
        JsonSerializer.Deserialize<DiceSet>(
            File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "data", "scrabble-dice.json")),
            JsonOptions)
        ?? throw new InvalidDataException("Scrabble Dice set is missing."));

    public GameFunctions()
    {
        rooms.CreateIfNotExists();
        participants.CreateIfNotExists();
        nameClaims.CreateIfNotExists();
        blockedNames.CreateIfNotExists();
        managedAvatars.CreateIfNotExists();
        var connection = Environment.GetEnvironmentVariable("SignalStorageConnection");
        if (!string.IsNullOrWhiteSpace(connection))
        {
            signals = new BlobContainerClient(connection, "signals");
            signals.CreateIfNotExists();
            comments = new BlobContainerClient(connection, "comments");
            comments.CreateIfNotExists();
            history = new BlobContainerClient(connection, "history");
            history.CreateIfNotExists();
        }
    }

    [Function("ClaimManagedAvatar")]
    public async Task<HttpResponseData> ClaimManagedAvatar(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "managed/{id}/claim")] HttpRequestData req,
        string id)
    {
        var input = await JsonSerializer.DeserializeAsync<ManagedAvatarClaimRequest>(req.Body, JsonOptions) ?? new();
        if (string.IsNullOrWhiteSpace(input.ClaimCode))
            return Error(req, HttpStatusCode.BadRequest, "managed_claim_invalid");
        var row = await managedAvatars.GetEntityIfExistsAsync<TableEntity>("managed", id);
        if (!row.HasValue) return Error(req, HttpStatusCode.NotFound, "managed_claim_invalid");
        var entity = row.Value!;
        if (Text(entity, "Status") == "disabled"
            || !CryptographicEquals(Text(entity, "ClaimCodeHash"), Hash(input.ClaimCode.Trim())))
            return Error(req, HttpStatusCode.NotFound, "managed_claim_invalid");
        var profile = JsonSerializer.Deserialize<ParticipantProfile>(Text(entity, "ProfileJson") ?? "{}", JsonOptions);
        if (profile is null || string.IsNullOrWhiteSpace(profile.Name))
            return Error(req, HttpStatusCode.InternalServerError, "managed_profile_invalid");
        var url = Text(entity, "AvatarUrl");
        if (!Uri.TryCreate(url, UriKind.Absolute, out var avatarUrl) || avatarUrl.Scheme != Uri.UriSchemeHttps)
            return Error(req, HttpStatusCode.InternalServerError, "managed_profile_invalid");
        var avatar = new AvatarConfig("managed", ManagedId: id, Url: url, Proof: ManagedProof(profile.Name, id, url));
        return await Json(req, HttpStatusCode.OK, new ManagedAvatarClaimResponse(profile with { Avatar = avatar }));
    }

    [Function("CreateRoom")]
    public Task<HttpResponseData> Create(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms")] HttpRequestData req)
            => CreateOrJoin(req, null);

    [Function("ListRooms")]
    public async Task<HttpResponseData> ListRooms(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "rooms")] HttpRequestData req)
    {
        var list = new List<RoomListItemDto>();
        var requestedName = QueryValue(req.Url, "name");
        var closedRooms = 0;
        await foreach (var room in rooms.QueryAsync<TableEntity>(x => x.PartitionKey == "room"))
        {
            if (Lifecycle(room) != "open") continue;
            var roomName = Text(room, "RoomName") ?? $"Raum {room.RowKey}";
            if (requestedName is not null
                && !string.Equals(roomName.Trim(), requestedName.Trim(), StringComparison.OrdinalIgnoreCase))
                continue;
            var counts = await Counts(room.RowKey);
            if (!counts.humanOnline)
            {
                if (closedRooms < MaxRoomsClosedPerRequest && await CloseIfAbandoned(room, counts.lastHumanSeen))
                    closedRooms++;
                continue;
            }
            list.Add(new(
                room.RowKey,
                roomName,
                counts.players,
                PlayerSlots(room),
                counts.spectators,
                Lifecycle(room),
                GameStatus(room)));
            if (requestedName is null && list.Count == 10) break;
        }
        return await Json(req, HttpStatusCode.OK, list);
    }

    [Function("JoinRoom")]
    public Task<HttpResponseData> Join(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/participants")] HttpRequestData req,
        string code) => CreateOrJoin(req, code.ToUpperInvariant());

    [Function("AddComment")]
    public async Task<HttpResponseData> AddComment(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/comments")] HttpRequestData req,
        string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var participant = await Authenticate(req, code);
        if (participant is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        var input = await JsonSerializer.DeserializeAsync<CommentRequest>(req.Body, JsonOptions) ?? new();
        var text = input.Text.Trim();
        if (text.Length is < 1 or > 500) return Error(req, HttpStatusCode.BadRequest, "comment_invalid");
        if (comments is null) return Error(req, HttpStatusCode.ServiceUnavailable, "comments_unavailable");
        var sequence = (room.GetInt64("CommentSequence") ?? 0) + 1;
        room["CommentSequence"] = sequence;
        room["Version"] = Version(room) + 1;
        room["LastActivityAt"] = DateTimeOffset.UtcNow;
        try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
        catch (RequestFailedException ex) when (ex.Status == 412)
        {
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        }
        var comment = new CommentDto(
            sequence,
            Text(participant, "DisplayName") ?? "",
            ProfileColor(participant),
            text,
            DateTimeOffset.UtcNow);
        await comments
            .GetBlobClient($"{code.ToUpperInvariant()}/{sequence}.json")
            .UploadAsync(BinaryData.FromObjectAsJson(comment, JsonOptions), overwrite: false);
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, comment);
    }

    [Function("TransferLeader")]
    public async Task<HttpResponseData> TransferLeader(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/leader")] HttpRequestData req,
        string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var current = await Authenticate(req, code);
        if (current is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(room, "OwnerParticipantId") != current.RowKey)
            return Error(req, HttpStatusCode.Forbidden, "forbidden");
        var input = await JsonSerializer.DeserializeAsync<LeaderTransferRequest>(req.Body, JsonOptions) ?? new();
        if (string.IsNullOrWhiteSpace(input.ParticipantId))
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var target = await participants.GetEntityIfExistsAsync<TableEntity>(code.ToUpperInvariant(), input.ParticipantId);
        if (!target.HasValue || Text(target.Value!, "Role") != "player" || IsNpc(target.Value!))
            return Error(req, HttpStatusCode.BadRequest, "leader_must_be_player");
        room = await SetLeader(code, input.ParticipantId);
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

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

    [Function("StartRound")]
    public Task<HttpResponseData> StartRound(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/start")] HttpRequestData req,
        string code) =>
        StartGame(req, code, rematch: false);

    [Function("Rematch")]
    public Task<HttpResponseData> Rematch(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/rematch")] HttpRequestData req,
        string code) =>
        StartGame(req, code, rematch: true);

    private async Task<HttpResponseData> StartGame(HttpRequestData req, string code, bool rematch)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var current = await Authenticate(req, code);
        if (current is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(room, "OwnerParticipantId") != current.RowKey)
            return Error(req, HttpStatusCode.Forbidden, "forbidden");
        if (rematch)
        {
            var input = await JsonSerializer.DeserializeAsync<RematchRequest>(req.Body, JsonOptions);
            if (GameStatus(room) != "ended") return Error(req, HttpStatusCode.Conflict, "game_not_ended");
            if (string.IsNullOrEmpty(input?.GameId) || input.GameId != Text(room, "GameId"))
                return Error(req, HttpStatusCode.Conflict, "version_conflict");
            if (NextRules(room) is { } nextRules) StoreRules(room, nextRules);
        }
        else if (IsRoundStarted(room)) return Error(req, HttpStatusCode.Conflict, "round_already_started");
        if (history is null) return Error(req, HttpStatusCode.ServiceUnavailable, "history_unavailable");
        var dice = RoomGameKey(room) == "dice";
        var tileSet = ResolveTileSet(room);
        if (dice ? StoredRulesCode(room) != RuleCode.DiceDefault : tileSet is null)
            return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        if (!dice && RuleCode.TryDecode(StoredRulesCode(room), out var startRules))
        {
            var options = RuleCode.Options(startRules);
            if (options.ScoreTargetProfile == 6 && ScoreTargetPoints(room) is null)
                return Error(req, HttpStatusCode.BadRequest, "score_target_required");
            if ((options.TotalTimeProfile == 7 && TotalTimeLimitSeconds(room) is null) ||
                (options.RoundCountProfile == 6 && RoundLimit(room) is null))
                return Error(req, HttpStatusCode.BadRequest, "game_limit_required");
        }
        var players = new List<TableEntity>();
        await foreach (var participant in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()
            && x.GetString("Role") == "player"))
            players.Add(participant);
        var ordered = PlayersInTurnOrder(room, players);
        if (dice && players.Any(IsNpc)) return Error(req, HttpStatusCode.Conflict, "npc_game_unsupported");
        if (dice && ordered.Count * 2 > Dice.Value.Dice.Count)
            return Error(req, HttpStatusCode.Conflict, "dice_too_many_players");
        if (rematch)
        {
            var nextStarter = Text(room, "StarterJson");
            ResetGame(room);
            if (!string.IsNullOrWhiteSpace(nextStarter)) room["StarterJson"] = nextStarter;
        }
        room["CurrentTurnParticipantId"] = ordered.FirstOrDefault()?.RowKey ?? "";
        if (dice)
        {
            DealDiceRound(room, ordered.Select(player => player.RowKey).ToArray());
            room["DiceTurn"] = 1L;
        }
        else if (tileSet is not null)
        {
            room["ScrabbleRound"] = 1;
            var bag = CreateBag(tileSet);
            if (GetInitialHandShortage(tileSet, ordered.Count) is { } shortage)
            {
                room["InitialHandRequiredTiles"] = shortage.RequiredTiles;
                room["InitialHandAvailableTiles"] = shortage.AvailableTiles;
            }
            var hands = ordered.ToDictionary(player => player.RowKey, _ => DrawHand(bag, tileSet.HandSize));
            room["ScrabbleHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
            room["BagJson"] = JsonSerializer.Serialize(bag, JsonOptions);
        }
        var startedAt = DateTimeOffset.UtcNow;
        room["RoundStarted"] = true;
        room["GameStatus"] = "active";
        room["StartedAt"] = startedAt;
        room["LastActivityAt"] = startedAt;
        SetTurnDeadline(room, startedAt);
        var starterJson = Text(room, "StarterJson");
        if (!dice && !string.IsNullOrWhiteSpace(starterJson))
        {
            using var starterDocument = JsonDocument.Parse(starterJson);
            var starterData = JsonSerializer.SerializeToElement(
                new
                {
                    word = starterDocument.RootElement.GetProperty("word").GetString(),
                    points = 0,
                    tiles = starterDocument.RootElement.GetProperty("tiles")
                },
                JsonOptions);
            room["StarterJson"] = "";
            if (await AppendHistory(
                code,
                room,
                "starter",
                Text(room, "GameKey") ?? "scrabble",
                Text(room, "GameId") ?? "temporary",
                current.RowKey,
                Text(current, "DisplayName"),
                starterData) is null)
                return Error(req, HttpStatusCode.Conflict, "version_conflict");
        }
        else
        {
            room["Version"] = Version(room) + 1;
            try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
            catch (RequestFailedException ex) when (ex.Status == 412)
            {
                return Error(req, HttpStatusCode.Conflict, "version_conflict");
            }
            await PublishSignal(code, Version(room));
        }
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    [Function("EndGame")]
    public async Task<HttpResponseData> EndGame(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/end")] HttpRequestData req,
        string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var current = await Authenticate(req, code);
        if (current is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(room, "OwnerParticipantId") != current.RowKey)
            return Error(req, HttpStatusCode.Forbidden, "forbidden");
        if (GameStatus(room) != "active") return Error(req, HttpStatusCode.Conflict, "game_not_active");
        if (RoomGameKey(room) == "dice") return Error(req, HttpStatusCode.Conflict, "dice_must_be_used");
        if (history is null) return Error(req, HttpStatusCode.ServiceUnavailable, "history_unavailable");
        room = await ExpireTurnIfNeeded(code, room);
        if (GameStatus(room) == "ended") return await Json(req, HttpStatusCode.OK, await State(code, room));
        if (TotalTimeExpired(room, DateTimeOffset.UtcNow))
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        room["GameStatus"] = "ended";
        room.Remove("CurrentTurnParticipantId");
        room.Remove("TurnDeadline");
        var data = JsonSerializer.SerializeToElement(new { reason = "manual" }, JsonOptions);
        if (await AppendHistory(
            code,
            room,
            "game_end",
            Text(room, "GameKey") ?? "scrabble",
            Text(room, "GameId") ?? "temporary",
            current.RowKey,
            Text(current, "DisplayName"),
            data) is null)
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    [Function("SetStarter")]
    public async Task<HttpResponseData> SetStarter(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/starter")] HttpRequestData req,
        string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var current = await Authenticate(req, code);
        if (current is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(room, "OwnerParticipantId") != current.RowKey)
            return Error(req, HttpStatusCode.Forbidden, "forbidden");
        if (RoomGameKey(room) == "dice") return Error(req, HttpStatusCode.Conflict, "game_not_ready");
        if (GameStatus(room) == "active" || (GameStatus(room) == "waiting" && IsRoundStarted(room)))
            return Error(req, HttpStatusCode.Conflict, "starter_already_set");
        var input = await JsonSerializer.DeserializeAsync<StarterRequest>(req.Body, JsonOptions) ?? new();
        var word = input.Word.Trim();
        if (word.Length is < 1 or > 200) return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (KlingonDictionary.WordError(word) is { } wordError) return Error(req, HttpStatusCode.BadRequest, wordError);
        var tiles = StarterTiles(word);
        if (tiles is null) return Error(req, HttpStatusCode.BadRequest, "invalid_word_form");
        if (tiles.Value.GetArrayLength() > 11) return Error(req, HttpStatusCode.BadRequest, "starter_word_too_long");
        room["StarterJson"] = JsonSerializer.Serialize(new { word, tiles = tiles.Value }, JsonOptions);
        room["Version"] = Version(room) + 1;
        room["LastActivityAt"] = DateTimeOffset.UtcNow;
        try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
        catch (RequestFailedException ex) when (ex.Status == 412)
        {
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        }
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    [Function("UpdateRules")]
    public async Task<HttpResponseData> UpdateRules(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/rules")] HttpRequestData req,
        string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var current = await Authenticate(req, code);
        if (current is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(room, "OwnerParticipantId") != current.RowKey)
            return Error(req, HttpStatusCode.Forbidden, "forbidden");
        var status = GameStatus(room);
        if (status is not ("waiting" or "ended") || (status == "waiting" && IsRoundStarted(room)))
            return Error(req, HttpStatusCode.Conflict, "round_already_started");
        RulesCodeRequest input;
        try { input = await JsonSerializer.DeserializeAsync<RulesCodeRequest>(req.Body, JsonOptions) ?? new(); }
        catch (JsonException) { return Error(req, HttpStatusCode.BadRequest, "invalid_request"); }
        if (input.TurnTimeLimitMinutes is < 0 or > 60 || input.ScoreTargetPoints is <= 0 ||
            input.TotalTimeLimitMinutes is < 1 or > 1440 || input.RoundLimit is <= 0)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var rulesCode = (input.RulesCode ?? "").Trim();
        if (!RuleCode.TryDecode(rulesCode, out var decodedRules) || RuleCode.GameKey(decodedRules) != RoomGameKey(room))
            return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        var options = RuleCode.Options(decodedRules);
        if ((options.TotalTimeProfile == 7 && input.TotalTimeLimitMinutes is null) ||
            (options.RoundCountProfile == 6 && input.RoundLimit is null))
            return Error(req, HttpStatusCode.BadRequest, "game_limit_required");
        if (options.ScoreTargetProfile == 6 && input.ScoreTargetPoints is null)
            return Error(req, HttpStatusCode.BadRequest, "score_target_required");
        var settings = new RuleSettingsDto(rulesCode, TurnTimeSecondsForRules(decodedRules, input.TurnTimeLimitMinutes),
            RuleCode.ScoreTargetPoints(decodedRules, input.ScoreTargetPoints),
            RuleCode.TotalTimeLimitMinutes(options, input.TotalTimeLimitMinutes) * 60, RuleCode.RoundLimit(options, input.RoundLimit));
        if (status == "ended") room["NextRulesJson"] = JsonSerializer.Serialize(settings, JsonOptions);
        else StoreRules(room, settings);
        room["Version"] = Version(room) + 1;
        room["LastActivityAt"] = DateTimeOffset.UtcNow;
        try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
        catch (RequestFailedException ex) when (ex.Status == 412)
        {
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        }
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    private static RuleSettingsDto? NextRules(TableEntity room) =>
        Text(room, "NextRulesJson") is { } json ? JsonSerializer.Deserialize<RuleSettingsDto>(json, JsonOptions) : null;

    private static void StoreRules(TableEntity room, RuleSettingsDto settings)
    {
        room["RulesCode"] = settings.RulesCode;
        room["TurnTimeLimitSeconds"] = settings.TurnTimeLimitSeconds;
        if (settings.ScoreTargetPoints is int target) room["CustomScoreTargetPoints"] = target;
        else room.Remove("CustomScoreTargetPoints");
        if (settings.TotalTimeLimitSeconds is int time) room["CustomTotalTimeLimitMinutes"] = time / 60;
        else room.Remove("CustomTotalTimeLimitMinutes");
        if (settings.RoundLimit is int rounds) room["CustomRoundLimit"] = rounds;
        else room.Remove("CustomRoundLimit");
    }

    [Function("SelectGame")]
    public async Task<HttpResponseData> SelectGame(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/game")] HttpRequestData req,
        string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var current = await Authenticate(req, code);
        if (current is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(room, "OwnerParticipantId") != current.RowKey)
            return Error(req, HttpStatusCode.Forbidden, "forbidden");
        var input = await JsonSerializer.DeserializeAsync<GameSelectionRequest>(req.Body, JsonOptions) ?? new();
        if (input.GameKey is not ("scrabble" or "dice"))
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (input.GameKey == RoomGameKey(room)) return await Json(req, HttpStatusCode.OK, await State(code, room));
        if (GameStatus(room) == "active" || (IsRoundStarted(room) && GameStatus(room) == "waiting"))
            return Error(req, HttpStatusCode.Conflict, "game_switch_unavailable");
        room["GameKey"] = input.GameKey;
        ResetGame(room);
        room["GameStatus"] = "waiting";
        room["RoundStarted"] = false;
        room["RulesCode"] = input.GameKey == "dice" ? RuleCode.DiceDefault : RuleCode.Default;
        room["TurnTimeLimitSeconds"] = 0;
        room.Remove("CustomScoreTargetPoints");
        room.Remove("CustomTotalTimeLimitMinutes");
        room.Remove("CustomRoundLimit");
        room["Version"] = Version(room) + 1;
        room["LastActivityAt"] = DateTimeOffset.UtcNow;
        try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
        catch (RequestFailedException ex) when (ex.Status == 412)
        {
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        }
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    private static void ResetGame(TableEntity room)
    {
        room["GameId"] = Guid.NewGuid().ToString("N");
        foreach (var field in new[] { "StarterJson", "BagJson", "CurrentTurnParticipantId", "TurnDeadline", "StartedAt",
                     "InitialHandRequiredTiles", "InitialHandAvailableTiles", "StarterDieParticipantId",
                     "DiceHandsJson", "DiceOrderJson", "DiceRound", "DiceTurn", "DiceUsedIdsJson", "ScrabbleHandsJson",
                     "FinalStandingsJson", "DicePassedIdsJson", "DepartedPlayersJson", "ScrabblePassedIdsJson",
                     "ScrabbleRedealSequence", "ScrabbleRound", "NextRulesJson" })
            room.Remove(field);
    }

    [Function("GetHand")]
    public async Task<HttpResponseData> GetHand(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "rooms/{code}/hand")] HttpRequestData req,
        string code)
    {
        var participant = await Authenticate(req, code);
        if (participant is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        if (RoomGameKey(room) == "dice")
        {
            var diceHand = GameStatus(room) == "waiting"
                ? null
                : ReadDiceHands(room).GetValueOrDefault(participant.RowKey);
            return await Json(req, HttpStatusCode.OK, new PrivateHandDto(diceHand ?? [], diceHand is not null));
        }
        var tiles = GameStatus(room) == "waiting" ? null : ScrabbleHand(room, participant, ReadScrabbleHands(room));
        return await Json(req, HttpStatusCode.OK, new PrivateHandDto(tiles ?? [], tiles is not null));
    }

    [Function("SetPlayerOrder")]
    public async Task<HttpResponseData> SetPlayerOrder(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/player-order")] HttpRequestData req,
        string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var participant = await Authenticate(req, code);
        if (participant is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(room, "OwnerParticipantId") != participant.RowKey)
            return Error(req, HttpStatusCode.Forbidden, "forbidden");
        if (GameStatus(room) is not ("waiting" or "ended") || (GameStatus(room) == "waiting" && IsRoundStarted(room)))
            return Error(req, HttpStatusCode.Conflict, "player_order_locked");
        PlayerOrderRequest? input;
        try { input = await JsonSerializer.DeserializeAsync<PlayerOrderRequest>(req.Body, JsonOptions); }
        catch (JsonException) { return Error(req, HttpStatusCode.BadRequest, "invalid_request"); }
        if (input?.GameId != Text(room, "GameId")) return Error(req, HttpStatusCode.Conflict, "version_conflict");
        if (input?.PlayerIds is not { } order || order.Any(string.IsNullOrEmpty))
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var players = new HashSet<string>(StringComparer.Ordinal);
        await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()
            && x.GetString("Role") == "player"))
            players.Add(player.RowKey);
        if (order.Length != players.Count || !players.SetEquals(order))
            return Error(req, HttpStatusCode.Conflict, "player_order_changed");

        room["PlayerOrderJson"] = JsonSerializer.Serialize(order, JsonOptions);
        room["Version"] = Version(room) + 1;
        room["LastActivityAt"] = DateTimeOffset.UtcNow;
        try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
        catch (RequestFailedException ex) when (ex.Status == 412)
        {
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        }
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    private static List<TableEntity> PlayersInTurnOrder(TableEntity room, IEnumerable<TableEntity> players)
    {
        var order = JsonSerializer.Deserialize<string[]>(Text(room, "PlayerOrderJson") ?? "[]", JsonOptions) ?? [];
        var positions = order
            .Select((id, index) => (id, index))
            .ToDictionary(item => item.id, item => item.index, StringComparer.Ordinal);
        return players.OrderBy(player => positions.GetValueOrDefault(player.RowKey, int.MaxValue))
            .ThenBy(player => player.GetDateTimeOffset("JoinedAt") ?? DateTimeOffset.MaxValue)
            .ThenBy(player => player.RowKey, StringComparer.Ordinal).ToList();
    }

    [Function("GameAction")]
    public async Task<HttpResponseData> GameAction(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/actions")] HttpRequestData req,
        string code)
        => await ProcessGameAction(req, code, null);

    [Function("NpcGameAction")]
    public async Task<HttpResponseData> NpcGameAction(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/npcs/{npcId}/actions")] HttpRequestData req,
        string code,
        string npcId)
        => await ProcessGameAction(req, code, npcId);

    private async Task<HttpResponseData> ProcessGameAction(HttpRequestData req, string code, string? npcId)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var caller = await Authenticate(req, code);
        if (caller is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        var participant = caller;
        if (npcId is not null)
        {
            if (Text(room, "OwnerParticipantId") != caller.RowKey)
                return Error(req, HttpStatusCode.Forbidden, "forbidden");
            var npc = await participants.GetEntityIfExistsAsync<TableEntity>(code.ToUpperInvariant(), npcId);
            if (!npc.HasValue || !IsNpc(npc.Value!)) return Error(req, HttpStatusCode.NotFound, "npc_not_found");
            participant = npc.Value!;
        }
        else if (IsNpc(caller)) return Error(req, HttpStatusCode.Forbidden, "forbidden");
        if (Text(participant, "Role") != "player") return Error(req, HttpStatusCode.Forbidden, "forbidden");
        var dice = RoomGameKey(room) == "dice";
        var diceRound = room.GetInt32("DiceRound");
        if (dice && diceRound is null) return Error(req, HttpStatusCode.Conflict, "game_not_ready");
        if (GameStatus(room) != "active") return Error(req, HttpStatusCode.Conflict, "game_not_active");
        room = await ExpireTurnIfNeeded(code, room);
        var input = await JsonSerializer.DeserializeAsync<GameActionRequest>(req.Body, JsonOptions) ?? new();
        if (GameStatus(room) != "active") return Error(req, HttpStatusCode.Conflict, "game_not_active");
        if (TotalTimeExpired(room, DateTimeOffset.UtcNow))
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        if (!string.IsNullOrEmpty(input.GameId) && input.GameId != Text(room, "GameId"))
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        if (dice && input.DiceTurn != room.GetInt64("DiceTurn"))
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        if (dice && input.Type == "reroll_die")
            return await RerollDie(req, code, room, participant.RowKey, input.Payload);
        if (input.Type is not ("end_turn" or "validate_turn") || input.Payload.ValueKind != JsonValueKind.Object)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (history is null) return Error(req, HttpStatusCode.ServiceUnavailable, "history_unavailable");
        var turnPlayers = new List<TableEntity>();
        await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()
            && x.GetString("Role") == "player"))
            turnPlayers.Add(player);
        var ordered = PlayersInTurnOrder(room, turnPlayers);
        var currentIndex = ordered.FindIndex(p => p.RowKey == Text(room, "CurrentTurnParticipantId"));
        if (currentIndex < 0 && ordered.Count == 1) currentIndex = 0;
        if (currentIndex < 0 || ordered[currentIndex].RowKey != participant.RowKey)
            return Error(req, HttpStatusCode.Conflict, "not_your_turn");
        var nextPlayerId = ordered[(currentIndex + 1) % ordered.Count].RowKey;
        if (input.Type == "end_turn"
            && input.Payload.TryGetProperty("emptyTurn", out var emptyTurn)
            && emptyTurn.ValueKind == JsonValueKind.True)
        {
            await AppendNpcEventComment(code, Text(room, "GameId") ?? "temporary", participant, "pass");
            var emptyTurnData = JsonSerializer.SerializeToElement(
                new { reason = "empty_turn", points = 0, tiles = Array.Empty<object>(), round = diceRound },
                JsonOptions);
            (string Type, JsonElement Data)? followUp = null;
            if (dice)
            {
                var passed = ReadPassedDicePlayers(room);
                passed.Add(participant.RowKey);
                room["DicePassedIdsJson"] = JsonSerializer.Serialize(passed, JsonOptions);
                AdvanceDiceTurn(room, participant.RowKey, ordered);
                SetTurnDeadline(room, DateTimeOffset.UtcNow);
            }
            else
            {
                if (!RuleCode.TryDecode(StoredRulesCode(room), out var passRules)
                    || GameRuleCatalog.Resolve(passRules) is not { } tileSet)
                    return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
                followUp = AdvanceScrabbleTurn(room, nextPlayerId, currentIndex == ordered.Count - 1);
                var passed = JsonSerializer.Deserialize<HashSet<string>>(
                    Text(room, "ScrabblePassedIdsJson") ?? "[]",
                    JsonOptions) ?? new();
                passed.Add(participant.RowKey);
                if (followUp is not null) room.Remove("ScrabblePassedIdsJson");
                else if (ordered.All(player => passed.Contains(player.RowKey)))
                {
                    room.Remove("ScrabblePassedIdsJson");
                    var allPassed = JsonSerializer.SerializeToElement(new { reason = "all_passed" }, JsonOptions);
                    if (RuleCode.Options(passRules).AllPassEndsGame)
                    {
                        followUp = EndScrabbleGame(room, "all_passed");
                    }
                    else
                    {
                        RedealScrabbleHands(room, ordered, tileSet.HandSize);
                        room["ScrabbleRedealSequence"] = (room.GetInt64("HistorySequence") ?? 0) + 2;
                        followUp = ("scrabble_redeal", allPassed);
                    }
                }
                else room["ScrabblePassedIdsJson"] = JsonSerializer.Serialize(passed, JsonOptions);
            }
            if (await AppendHistory(
                code,
                room,
                "empty_turn",
                Text(room, "GameKey") ?? "scrabble",
                Text(room, "GameId") ?? "temporary",
                participant.RowKey,
                Text(participant, "DisplayName"),
                emptyTurnData,
                followUp: followUp) is null)
                return Error(req, HttpStatusCode.Conflict, "version_conflict");
            return await Json(req, HttpStatusCode.OK, await State(code, room));
        }
        if (!RuleCode.TryDecode(StoredRulesCode(room), out var activeRules))
            return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        if (!input.Payload.TryGetProperty("tiles", out var submittedTileList)
            || submittedTileList.ValueKind != JsonValueKind.Array)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var tiles = submittedTileList.Clone();
        var gameHistory = await ReadHistory(code, room);
        var board = BuildBoard(gameHistory);
        var placedPositions = new HashSet<(int Row, int Column)>();
        var gameId = Text(room, "GameId");
        var diceHands = dice ? ReadDiceHands(room) : null;
        var scrabbleHands = dice ? null : ReadScrabbleHands(room);
        var handTiles = dice
            ? diceHands!.GetValueOrDefault(participant.RowKey) ?? []
            : ScrabbleHand(room, participant, scrabbleHands) ?? [];
        var tilesById = handTiles.ToDictionary(tile => tile.Id, StringComparer.Ordinal);
        var playedIds = new HashSet<string>(StringComparer.Ordinal);
        var diceTiles = new List<object>();
        foreach (var tile in tiles.EnumerateArray())
        {
            if (!TryGetBoardPosition(tile, out var position)
                || !IsPlayableBoardField(position, dice)
                || board.ContainsKey(position) ||
                !tile.TryGetProperty("consonant", out var consonant) || consonant.ValueKind != JsonValueKind.String ||
                consonant.GetString() is not string letter || !TilePoints.ContainsKey(letter) ||
                !tile.TryGetProperty("face", out var face) || face.ValueKind != JsonValueKind.String ||
                (!dice && face.GetString() != letter && !BoardVowels.Contains(face.GetString())) ||
                !placedPositions.Add(position))
                return Error(req, HttpStatusCode.BadRequest, "invalid_request");
            if (!tile.TryGetProperty("id", out var id) || id.ValueKind != JsonValueKind.String ||
                id.GetString() is not string tileId || !tilesById.TryGetValue(tileId, out var handTile) ||
                handTile.Consonant != letter || !playedIds.Add(tileId))
                return Error(req, HttpStatusCode.BadRequest, "tile_not_in_hand");
            if (dice)
            {
                if (face.GetString() is not string chosenFace ||
                    (chosenFace != letter && chosenFace != handTile.Vowel && chosenFace != handTile.AlternateConsonant))
                    return Error(req, HttpStatusCode.BadRequest, "invalid_request");
                diceTiles.Add(new { id = tileId, row = position.Row, column = position.Column, consonant = letter,
                    face = chosenFace, vowel = handTile.Vowel, dieId = handTile.DieId, alternateConsonant = handTile.AlternateConsonant });
            }
        }
        if (dice) tiles = JsonSerializer.SerializeToElement(diceTiles, JsonOptions);
        if (placedPositions.Count == 0) return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (board.Count != 0 && !PlacementConnectsToBoard(board, placedPositions))
            return Error(req, HttpStatusCode.BadRequest, "word_must_connect");
        foreach (var tile in tiles.EnumerateArray())
            if (TryGetBoardPosition(tile, out var position)) board[position] = new(tile, participant.RowKey, false);

        var formedWords = FormedWords(board, placedPositions);
        if (!placedPositions.IsSubsetOf(formedWords.SelectMany(word => word)))
            return Error(req, HttpStatusCode.BadRequest, "tile_must_form_word");
        var options = RuleCode.Options(activeRules);
        if (!options.AllowMultipleWords && !formedWords.Any(word => placedPositions.IsSubsetOf(word)))
            return Error(req, HttpStatusCode.BadRequest, "multiple_words_not_allowed");
        var words = formedWords.Select(word => new
        {
            word = string.Concat(word.Select(position => board[position].Tile.GetProperty("face").GetString())),
            tiles = word.Select(position => board[position].Tile).ToArray()
        }).ToArray();
        if (words.Any(item => item.word.Length > 200))
            return Error(req, HttpStatusCode.BadRequest, "payload_too_large");
        foreach (var item in words)
            if (KlingonDictionary.WordError(item.word) is { } wordError)
                return Error(req, HttpStatusCode.BadRequest, wordError);
        var dictionaries = words.Select(item => KlingonDictionary.Lookup(item.word)).ToArray();
        var points = formedWords.Sum(word => word
            .Where(position => placedPositions.Contains(position)
                || ScoresExistingTile(board[position], participant.RowKey, options.ScoringScope))
            .Sum(position => ScoreTile(board[position].Tile)));
        var data = JsonSerializer.SerializeToElement(
            new
            {
                word = string.Join(" ", words.Select(item => item.word)),
                words,
                points,
                tiles,
                dictionary = dictionaries.Length == 1 ? dictionaries[0] : null,
                dictionaries,
                round = diceRound
            },
            JsonOptions);
        if (input.Type == "validate_turn")
            return await Json(
                req,
                HttpStatusCode.OK,
                new { valid = true, word = data.GetProperty("word"), words, points, dictionaries });

        if (dice)
        {
            var usedDice = ReadUsedDice(room);
            foreach (var tile in handTiles.Where(tile => playedIds.Contains(tile.Id)))
                usedDice.Add(tile.DieId!);
            handTiles.RemoveAll(tile => playedIds.Contains(tile.Id));
            room["DiceHandsJson"] = JsonSerializer.Serialize(diceHands, JsonOptions);
            room["DiceUsedIdsJson"] = JsonSerializer.Serialize(usedDice, JsonOptions);
            var gameEndEvent = DiceExhausted(usedDice) ? EndDiceGame(room) : ((string Type, JsonElement Data)?)null;
            if (gameEndEvent is null) AdvanceDiceTurn(room, participant.RowKey, ordered);
            if (await AppendHistory(
                code,
                room,
                "word",
                "dice",
                gameId,
                participant.RowKey,
                Text(participant, "DisplayName"),
                data,
                followUp: gameEndEvent) is null)
                return Error(req, HttpStatusCode.Conflict, "version_conflict");
            return await Json(req, HttpStatusCode.OK, await State(code, room));
        }

        handTiles.RemoveAll(tile => playedIds.Contains(tile.Id));
        var tileSetForTurn = GameRuleCatalog.Resolve(activeRules);
        if (tileSetForTurn is null) return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        var bagTiles = JsonSerializer.Deserialize<List<string>>(Text(room, "BagJson") ?? "[]", JsonOptions) ?? new();
        room.Remove("ScrabblePassedIdsJson");
        if (options.RefillHand) handTiles.AddRange(DrawHand(bagTiles, tileSetForTurn.HandSize - handTiles.Count));
        room["BagJson"] = JsonSerializer.Serialize(bagTiles, JsonOptions);
        var scoreTarget = RuleCode.ScoreTargetPoints(activeRules, room.GetInt32("CustomScoreTargetPoints"));
        var reachedTarget = scoreTarget is int target
            && WordScores(gameHistory).GetValueOrDefault(participant.RowKey).Total + points >= target;
        var endReason = reachedTarget ? "score_target_reached" : handTiles.Count == 0 ? "hand_emptied" : null;
        (string Type, JsonElement Data)? gameEnd = endReason is not null
            ? EndScrabbleGame(room, endReason)
            : AdvanceScrabbleTurn(room, nextPlayerId, currentIndex == ordered.Count - 1);
        if (scrabbleHands is not null)
        {
            scrabbleHands[participant.RowKey] = handTiles;
            room["ScrabbleHandsJson"] = JsonSerializer.Serialize(scrabbleHands, JsonOptions);
        }
        if (await AppendHistory(
            code,
            room,
            "word",
            Text(room, "GameKey") ?? "scrabble",
            Text(room, "GameId") ?? "temporary",
            participant.RowKey,
            Text(participant, "DisplayName"),
            data,
            publish: scrabbleHands is not null,
            followUp: gameEnd) is null)
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        if (scrabbleHands is null && await StoreTurnHand(participant, handTiles, gameId))
            await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    [Function("GetState")]
    public async Task<HttpResponseData> GetState(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "rooms/{code}/state")] HttpRequestData req,
        string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var participant = await Authenticate(req, code);
        if (participant is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        room = await ExpireTurnIfNeeded(code, room);
        await Touch(participant);
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    [Function("Heartbeat")]
    public async Task<HttpResponseData> Heartbeat(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/heartbeat")] HttpRequestData req,
        string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var participant = await Authenticate(req, code);
        if (participant is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        room = await ExpireTurnIfNeeded(code, room);
        await Touch(participant);
        return await Json(
            req,
            HttpStatusCode.OK,
            new HeartbeatDto(
                Version(room),
                Lifecycle(room),
                GameStatus(room),
                Text(room, "GameId"),
                RoomGameKey(room),
                ApiVersion,
                BackendVersion,
                room.GetInt64("CommentSequence") ?? 0,
                room.GetInt64("HistorySequence") ?? 0));
    }

    [Function("LeaveRoom")]
    public async Task<HttpResponseData> Leave(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/leave")] HttpRequestData req,
        string code)
    {
        var participant = await Authenticate(req, code, includeLeaving: true);
        if (participant is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");

        // Revoke normal access before changing the room. Keep this row for a retried leave until the room update succeeds.
        if (Text(participant, "Role") != "leaving")
        {
            var beforeLeave = await FindRoom(code);
            if (beforeLeave is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
            beforeLeave = await ExpireTurnIfNeeded(code, beforeLeave);
            var wasPlayer = Text(participant, "Role") == "player";
            var inActiveGame = wasPlayer && GameStatus(beforeLeave) == "active";
            var leaving = new TableEntity(participant.PartitionKey, participant.RowKey)
            {
                ["Role"] = "leaving",
                ["WasPlayer"] = wasPlayer,
                ["LeftGameId"] = inActiveGame ? Text(beforeLeave, "GameId") ?? "" : "",
                ["DisplayName"] = Text(participant, "DisplayName") ?? "",
                ["JoinedAt"] = participant.GetDateTimeOffset("JoinedAt") ?? DateTimeOffset.UtcNow,
                ["SessionTokenHash"] = Text(participant, "SessionTokenHash") ?? ""
            };
            try { await participants.UpdateEntityAsync(leaving, ETag.All, TableUpdateMode.Replace); }
            catch (RequestFailedException ex) when (ex.Status == 404)
            {
                return await Json(req, HttpStatusCode.OK, new { ok = true });
            }
            participant = leaving;
        }

        for (var attempt = 0; attempt < 5; attempt++)
        {
            var room = await FindRoom(code);
            if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
            var playerId = participant.RowKey;
            var displayName = Text(participant, "DisplayName") ?? "";
            var status = GameStatus(room);
            if (participant.GetBoolean("WasPlayer") == true && (status == "active" ||
                (status == "ended" && (Text(participant, "LeftGameId") == Text(room, "GameId") ||
                    ReadFinalStandings(room)?.Any(player => player.ParticipantId == playerId ||
                        (player.ParticipantId is null && player.DisplayName == displayName)) == true))))
            {
                var departed = ReadDepartedPlayers(room);
                departed[playerId] = displayName;
                room["DepartedPlayersJson"] = JsonSerializer.Serialize(departed, JsonOptions);
            }

            var wasLeader = Text(room, "OwnerParticipantId") == playerId;
            var wasTurn = Text(room, "CurrentTurnParticipantId") == playerId;
            var players = new List<TableEntity>();
            if (wasLeader || wasTurn)
            {
                await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()
                    && x.GetString("Role") == "player"))
                    players.Add(player);
                players = players
                    .OrderBy(player => player.GetDateTimeOffset("JoinedAt") ?? DateTimeOffset.MaxValue)
                    .ToList();
            }
            if (wasLeader)
                room["OwnerParticipantId"] = players.FirstOrDefault(player =>
                    !IsNpc(player)
                        && DateTimeOffset.UtcNow - (player.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue) < OnlineWindow)?.RowKey ?? "";

            (string Type, JsonElement Data)? gameEnd = null;
            if (RoomGameKey(room) == "dice")
            {
                var hands = ReadDiceHands(room);
                if (hands.Remove(playerId)) room["DiceHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
                if (status == "active")
                {
                    var usedDice = ReadUsedDice(room);
                    if (Text(room, "StarterDieParticipantId") == playerId && usedDice.Add("00"))
                    {
                        room["DiceUsedIdsJson"] = JsonSerializer.Serialize(usedDice, JsonOptions);
                        if (DiceExhausted(usedDice)) gameEnd = EndDiceGame(room);
                    }
                    if (wasTurn && gameEnd is null) AdvanceDiceTurn(room, playerId, players);
                }
            }
            else
            {
                var hands = ReadScrabbleHands(room);
                if (hands?.Remove(playerId) == true)
                    room["ScrabbleHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
                if (status == "active" && participant.GetBoolean("WasPlayer") == true)
                    room.Remove("ScrabblePassedIdsJson");
                if (wasTurn && status == "active")
                {
                    var order = PlayersInTurnOrder(room, players.Append(participant));
                    var index = order.FindIndex(player => player.RowKey == playerId);
                    var next = players.Count == 0 ? null : order[(index + 1) % order.Count];
                    gameEnd = AdvanceScrabbleTurn(
                        room,
                        next?.RowKey ?? "",
                        next is not null && index == order.Count - 1);
                }
            }

            var hasOnlineHuman = false;
            await foreach (var remaining in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()))
            {
                if (remaining.RowKey == playerId
                    || IsNpc(remaining)
                    || Text(remaining, "Role") is not ("player" or "spectator"))
                    continue;
                if (DateTimeOffset.UtcNow - (remaining.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue) < OnlineWindow)
                {
                    hasOnlineHuman = true;
                    break;
                }
            }
            var closeRoom = !hasOnlineHuman;
            if (closeRoom) MarkRoomExpired(room);

            if (gameEnd is { } end)
            {
                if (await AppendHistory(
                    code,
                    room,
                    end.Type,
                    RoomGameKey(room),
                    Text(room, "GameId"),
                    playerId,
                    displayName,
                    end.Data,
                    publish: false) is null)
                    continue;
            }
            else
            {
                room["Version"] = Version(room) + 1;
                room["LastActivityAt"] = DateTimeOffset.UtcNow;
                try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
                catch (RequestFailedException ex) when (ex.Status == 412) { continue; }
            }

            if (closeRoom) await RemoveAllParticipants(code);
            else
            {
                await ReleaseName(participant);
                try { await participants.DeleteEntityAsync(participant.PartitionKey, playerId, ETag.All); }
                catch (RequestFailedException ex) when (ex.Status == 404) { }
            }
            await PublishSignal(code, Version(room));
            return await Json(req, HttpStatusCode.OK, new { ok = true });
        }
        return Error(req, HttpStatusCode.Conflict, "leave_pending");
    }

    private static void MarkRoomExpired(TableEntity room)
    {
        room["RoomLifecycle"] = "expired";
        room["GameStatus"] = "ended";
        room["OwnerParticipantId"] = "";
        room.Remove("CurrentTurnParticipantId");
        room.Remove("TurnDeadline");
    }

    private async Task RemoveAllParticipants(string code)
    {
        var remainingParticipants = new List<TableEntity>();
        await foreach (var remaining in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()))
            remainingParticipants.Add(remaining);
        foreach (var remaining in remainingParticipants)
        {
            await ReleaseName(remaining);
            try { await participants.DeleteEntityAsync(remaining.PartitionKey, remaining.RowKey, ETag.All); }
            catch (RequestFailedException ex) when (ex.Status == 404) { }
        }
    }

    // LastActivityAt also protects a new room whose first participant is not stored yet.
    private async Task<bool> CloseIfAbandoned(TableEntity room, DateTimeOffset lastHumanSeen)
    {
        var lastActivity = room.GetDateTimeOffset("LastActivityAt") ?? DateTimeOffset.MinValue;
        if (lastHumanSeen > lastActivity) lastActivity = lastHumanSeen;
        if (DateTimeOffset.UtcNow - lastActivity < AbandonedRoomTimeout) return false;
        MarkRoomExpired(room);
        room["Version"] = Version(room) + 1;
        room["LastActivityAt"] = DateTimeOffset.UtcNow;
        try
        {
            // The ETag check keeps the room open if someone joined in the meantime.
            await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace);
            await RemoveAllParticipants(room.RowKey);
            await PublishSignal(room.RowKey, Version(room));
            return true;
        }
        catch (RequestFailedException) { return false; } // Cleanup must not break the room list.
    }

    private async Task<HttpResponseData> CreateOrJoin(HttpRequestData req, string? code)
    {
        var input = await JsonSerializer.DeserializeAsync<CreateRoomRequest>(req.Body, JsonOptions) ?? new();
        var rulesCode = string.IsNullOrWhiteSpace(input.RulesCode) ? RuleCode.Default : input.RulesCode.Trim();
        var gameKey = RuleCode.TryDecode(rulesCode, out var initialRules) ? RuleCode.GameKey(initialRules) : null;
        if (code is null && gameKey is null) return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        var profile = input.Profile ?? new ParticipantProfile(input.DisplayName);
        if (string.IsNullOrWhiteSpace(profile.Name))
            return Error(req, HttpStatusCode.BadRequest, "display_name_required");
        if (profile.Name.Trim().Length > MaxDisplayNameLength)
            return Error(req, HttpStatusCode.BadRequest, "display_name_too_long");
        if (!ValidProfile(profile) || input.Role is not ("player" or "spectator"))
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (code is null)
        {
            if (input.Role != "player")
                return Error(req, HttpStatusCode.BadRequest, "spectator_requires_existing_room");
            code = await NewCode();
            var id = Guid.NewGuid().ToString("N");
            var roomName = string.IsNullOrWhiteSpace(input.RoomName) ? $"Raum {code}" : input.RoomName.Trim();
            if (!ValidRoomName(roomName)) return Error(req, HttpStatusCode.BadRequest, "invalid_request");
            if (await RoomNameInUse(roomName)) return Error(req, HttpStatusCode.Conflict, "room_name_taken");
            if (await IsBlockedName(profile.Name, profile.Avatar?.ManagedId))
                return Error(req, HttpStatusCode.Conflict, "name_blocked");
            if (!await ReserveName(profile, code, id)) return Error(req, HttpStatusCode.Conflict, "name_taken");
            await rooms.AddEntityAsync(new TableEntity("room", code)
            {
                ["Version"] = 1L,
                ["RoomName"] = roomName,
                ["PlayerSlots"] = 6,
                ["RoomLifecycle"] = "open",
                ["GameStatus"] = "waiting",
                ["GameId"] = Guid.NewGuid().ToString("N"),
                ["GameKey"] = gameKey!,
                ["RoundStarted"] = false,
                ["RulesCode"] = rulesCode,
                ["TurnTimeLimitSeconds"] = TurnTimeSecondsForRules(initialRules, 0),
                ["CreatedAt"] = DateTimeOffset.UtcNow,
                ["LastActivityAt"] = DateTimeOffset.UtcNow,
                ["OwnerParticipantId"] = id
            });
            var token = await AddParticipant(code, id, profile, input.Role);
            await PublishSignal(code, 1);
            return await Json(
                req,
                HttpStatusCode.OK,
                new SessionDto(
                    code,
                    id,
                    token,
                    await State(code, (await rooms.GetEntityAsync<TableEntity>("room", code)).Value),
                    ApiVersion,
                    BackendVersion));
        }
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        if (Lifecycle(room) is "expired" or "deleted") return Error(req, HttpStatusCode.Gone, "room_expired");
        var participantId = Guid.NewGuid().ToString("N");
        if (await IsBlockedName(profile.Name, profile.Avatar?.ManagedId))
            return Error(req, HttpStatusCode.Conflict, "name_blocked");
        if (!await ReserveName(profile, code, participantId)) return Error(req, HttpStatusCode.Conflict, "name_taken");
        var role = IsRoundStarted(room) && GameStatus(room) != "ended" ? "spectator" : input.Role;
        if (role == "player" && (await Counts(code)).players >= PlayerSlots(room))
            return Error(req, HttpStatusCode.Conflict, "player_slots_full");
        var sessionToken = await AddParticipant(code, participantId, profile, role);
        room = await BumpRoom(code);
        await PublishSignal(code, Version(room));
        return await Json(
            req,
            HttpStatusCode.OK,
            new SessionDto(code, participantId, sessionToken, await State(code, room), ApiVersion, BackendVersion));
    }

    private async Task<string> AddParticipant(string code, string id, ParticipantProfile profile, string role)
    {
        var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        await participants.AddEntityAsync(new TableEntity(code, id)
        {
            ["DisplayName"] = profile.Name.Trim(),
            ["Role"] = role,
            ["ProfileJson"] = JsonSerializer.Serialize(profile, JsonOptions),
            ["SessionTokenHash"] = Hash(token),
            ["JoinedAt"] = DateTimeOffset.UtcNow,
            ["LastSeen"] = DateTimeOffset.UtcNow
        });
        return token;
    }

    private async Task<TableEntity> SetLeader(string code, string? participantId)
    {
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var room = (await rooms.GetEntityAsync<TableEntity>("room", code.ToUpperInvariant())).Value;
            room["OwnerParticipantId"] = participantId ?? "";
            room["Version"] = Version(room) + 1;
            room["LastActivityAt"] = DateTimeOffset.UtcNow;
            try
            {
                await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace);
                return room;
            }
            catch (RequestFailedException ex) when (ex.Status == 412) { }
        }
        throw new RequestFailedException(409, "Room leader conflict.");
    }

    private async Task<string?> NextLeader(string code)
    {
        var candidates = new List<TableEntity>();
        await foreach (var participant in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()))
        {
            if (Text(participant, "Role") == "player"
                && !IsNpc(participant)
                && DateTimeOffset.UtcNow - (participant.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue) < OnlineWindow)
                candidates.Add(participant);
        }
        return candidates
            .OrderBy(p => p.GetDateTimeOffset("JoinedAt") ?? DateTimeOffset.MaxValue)
            .Select(p => p.RowKey)
            .FirstOrDefault();
    }

    private static List<string> CreateBag(TileSetDefinition tileSet)
        => tileSet.Counts.SelectMany(item => Enumerable.Repeat(item.Key, item.Value)).ToList();

    private static Dictionary<string, List<TileDto>> ReadDiceHands(TableEntity room) =>
        JsonSerializer.Deserialize<Dictionary<string, List<TileDto>>>(
            Text(room, "DiceHandsJson") ?? "{}",
            JsonOptions) ?? new();

    private static HashSet<string> ReadUsedDice(TableEntity room) =>
        JsonSerializer.Deserialize<HashSet<string>>(Text(room, "DiceUsedIdsJson") ?? "[]", JsonOptions) ?? new();

    private static HashSet<string> UnavailableDice(TableEntity room, IEnumerable<List<TileDto>> hands)
    {
        var unavailable = ReadUsedDice(room);
        foreach (var hand in hands)
            foreach (var tile in hand)
                if (tile.DieId is { } dieId) unavailable.Add(dieId);
        return unavailable;
    }

    private static HashSet<string> ReadPassedDicePlayers(TableEntity room) =>
        JsonSerializer.Deserialize<HashSet<string>>(Text(room, "DicePassedIdsJson") ?? "[]", JsonOptions) ?? new();

    private static bool DiceExhausted(HashSet<string> usedDice) =>
        usedDice.Contains("00") && Dice.Value.Dice.Keys.All(usedDice.Contains);

    private static (string Type, JsonElement Data) EndDiceGame(TableEntity room)
    {
        room["GameStatus"] = "ended";
        room.Remove("CurrentTurnParticipantId");
        room.Remove("TurnDeadline");
        room["DiceTurn"] = (room.GetInt64("DiceTurn") ?? 0) + 1;
        return ("game_end", JsonSerializer.SerializeToElement(new { reason = "dice_exhausted" }, JsonOptions));
    }

    private async Task<HttpResponseData> RerollDie(
        HttpRequestData req,
        string code,
        TableEntity room,
        string playerId,
        JsonElement payload)
    {
        if (Text(room, "CurrentTurnParticipantId") != playerId)
            return Error(req, HttpStatusCode.Conflict, "not_your_turn");
        if (payload.ValueKind != JsonValueKind.Object || !payload.TryGetProperty("id", out var id) ||
            id.ValueKind != JsonValueKind.String || string.IsNullOrEmpty(id.GetString()))
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var hands = ReadDiceHands(room);
        var hand = hands.GetValueOrDefault(playerId);
        var index = hand?.FindIndex(tile => tile.Id == id.GetString()) ?? -1;
        if (hand is null || index < 0) return Error(req, HttpStatusCode.BadRequest, "tile_not_in_hand");
        var die = hand[index];
        if (die.Vowel is not null || die.DieId is null || !Dice.Value.Dice.ContainsKey(die.DieId))
            return Error(req, HttpStatusCode.BadRequest, "die_cannot_reroll");

        hand[index] = RollNormalDie(die.DieId);
        room["DiceHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
        room["Version"] = Version(room) + 1;
        room["LastActivityAt"] = DateTimeOffset.UtcNow;
        try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
        catch (RequestFailedException ex) when (ex.Status == 412)
        {
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        }
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, new PrivateHandDto(hand, true));
    }

    private static TileDto RollNormalDie(string dieId)
    {
        var set = Dice.Value;
        var side = Random.Shared.Next(set.Vowels.Length);
        var consonant = set.Dice[dieId][side];
        return new(Guid.NewGuid().ToString("N"), consonant, TilePoints[consonant], set.Vowels[side], dieId);
    }

    private static void DealDiceRound(TableEntity room, IReadOnlyList<string> playerIds)
    {
        var set = Dice.Value;
        var previousHands = ReadDiceHands(room);
        var passed = ReadPassedDicePlayers(room);
        var hands = playerIds.ToDictionary(id => id, id => passed.Contains(id)
            ? previousHands.GetValueOrDefault(id) ?? []
            : new List<TileDto>());
        var unavailable = UnavailableDice(room, hands.Values);

        var recipients = playerIds.Where(id => !passed.Contains(id)).ToArray();
        var diceIds = set.Dice.Keys.Where(id => !unavailable.Contains(id)).ToArray();
        Random.Shared.Shuffle(diceIds);
        for (var i = 0; i < Math.Min(diceIds.Length, recipients.Length * 2); i++)
            hands[recipients[i % recipients.Length]].Add(RollNormalDie(diceIds[i]));

        var round = room.GetInt32("DiceRound") ?? 0;
        if (round == 0 && playerIds.FirstOrDefault() is { } opener)
        {
            var side = set.Starter[Random.Shared.Next(set.Starter.Length)];
            hands[opener].Add(new(
                Guid.NewGuid().ToString("N"),
                side[0],
                TilePoints[side[0]],
                DieId: "00",
                AlternateConsonant: side[1]));
            room["StarterDieParticipantId"] = opener;
        }
        else if (!unavailable.Contains("00") && Text(room, "StarterDieParticipantId") is { } starterId &&
                 hands.TryGetValue(starterId, out var starterHand) &&
                 previousHands.GetValueOrDefault(starterId)?.Find(tile => tile.DieId == "00") is { } starter)
        {
            starterHand.Add(starter);
        }
        room["DiceHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
        room.Remove("DicePassedIdsJson");
        room["DiceOrderJson"] = JsonSerializer.Serialize(playerIds, JsonOptions);
        room["DiceRound"] = round + 1;
        room["CurrentTurnParticipantId"] = playerIds.FirstOrDefault() ?? "";
    }

    private static void AdvanceDiceTurn(TableEntity room, string currentId, IReadOnlyList<TableEntity> players)
    {
        var order = JsonSerializer.Deserialize<string[]>(Text(room, "DiceOrderJson") ?? "[]", JsonOptions) ?? [];
        var present = players.Select(player => player.RowKey).ToHashSet(StringComparer.Ordinal);
        var next = order.Skip(Array.IndexOf(order, currentId) + 1).FirstOrDefault(present.Contains);
        room["DiceTurn"] = (room.GetInt64("DiceTurn") ?? 0) + 1;
        if (next is null) DealDiceRound(room, order.Where(present.Contains).ToArray());
        else room["CurrentTurnParticipantId"] = next;
    }

    private static List<TileDto> ReadHand(TableEntity participant) =>
        JsonSerializer.Deserialize<List<TileDto>>(Text(participant, "HandJson") ?? "[]", JsonOptions) ?? new();

    private static Dictionary<string, List<TileDto>>? ReadScrabbleHands(TableEntity room) =>
        Text(room, "ScrabbleHandsJson") is { } json
            ? JsonSerializer.Deserialize<Dictionary<string, List<TileDto>>>(json, JsonOptions)
            : null;

    private static List<TileDto>? ScrabbleHand(
        TableEntity room,
        TableEntity participant,
        Dictionary<string, List<TileDto>>? hands) =>
        hands is not null ? hands.GetValueOrDefault(participant.RowKey) :
        HasHandForGame(participant, Text(room, "GameId")) ? ReadHand(participant) : null;

    private static void RedealScrabbleHands(TableEntity room, List<TableEntity> ordered, int handSize)
    {
        var oldHands = ReadScrabbleHands(room);
        var bag = JsonSerializer.Deserialize<List<string>>(Text(room, "BagJson") ?? "[]", JsonOptions) ?? new();
        foreach (var player in ordered)
            if (ScrabbleHand(room, player, oldHands) is { } hand)
                bag.AddRange(hand.Select(tile => tile.Consonant));
        var hands = ordered.ToDictionary(player => player.RowKey, _ => DrawHand(bag, handSize));
        room["ScrabbleHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
        room["BagJson"] = JsonSerializer.Serialize(bag, JsonOptions);
    }

    private static bool HasHandForGame(TableEntity participant, string? gameId) =>
        (Text(participant, "HandGameId") ?? "") == (gameId ?? "") && participant.GetBoolean("HandGranted") == true;

    private Task StoreHand(TableEntity participant, IReadOnlyList<TileDto> hand, string? gameId, ETag etag = default) =>
        participants.UpdateEntityAsync(new TableEntity(participant.PartitionKey, participant.RowKey)
        {
            ["HandJson"] = JsonSerializer.Serialize(hand, JsonOptions),
            ["HandGranted"] = true,
            ["HandGameId"] = gameId ?? ""
        }, etag == default ? ETag.All : etag, TableUpdateMode.Merge);

    private async Task<bool> StoreTurnHand(TableEntity participant, IReadOnlyList<TileDto> hand, string? gameId)
    {
        for (var attempt = 0; attempt < 5; attempt++)
        {
            if (!HasHandForGame(participant, gameId)) return false;
            try
            {
                await StoreHand(participant, hand, gameId, participant.ETag);
                return true;
            }
            catch (RequestFailedException ex) when (ex.Status == 404) { return false; }
            catch (RequestFailedException ex) when (ex.Status == 412)
            {
                var latest = await participants.GetEntityIfExistsAsync<TableEntity>(participant.PartitionKey, participant.RowKey);
                if (!latest.HasValue) return false;
                participant = latest.Value!;
            }
        }
        throw new RequestFailedException(409, "Participant hand conflict.");
    }

    private static IReadOnlyList<TileDto> DrawHand(List<string> bag, int count)
    {
        var hand = new List<TileDto>();
        while (hand.Count < count && bag.Count > 0)
        {
            var index = RandomNumberGenerator.GetInt32(bag.Count);
            var consonant = bag[index];
            bag.RemoveAt(index);
            hand.Add(new(Guid.NewGuid().ToString("N"), consonant, TilePoints[consonant]));
        }
        return hand;
    }

    private async Task<TableEntity?> Authenticate(HttpRequestData req, string code, bool includeLeaving = false)
    {
        if (!req.Headers.TryGetValues("Authorization", out var values)) return null;
        var header = values.FirstOrDefault() ?? "";
        if (!header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)) return null;
        var hash = Hash(header[7..].Trim());
        await foreach (var p in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()
            && x.GetString("SessionTokenHash") == hash))
            if (includeLeaving || Text(p, "Role") != "leaving") return p;
        return null;
    }

    private async Task<TableEntity?> FindRoom(string code)
    {
        var response = await rooms.GetEntityIfExistsAsync<TableEntity>("room", code.ToUpperInvariant());
        return response.HasValue ? response.Value : null;
    }

    private async Task<TableEntity> BumpRoom(string code)
    {
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var room = (await rooms.GetEntityAsync<TableEntity>("room", code.ToUpperInvariant())).Value;
            room["Version"] = Version(room) + 1;
            room["LastActivityAt"] = DateTimeOffset.UtcNow;
            try
            {
                await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace);
                return room;
            }
            catch (RequestFailedException ex) when (ex.Status == 412) { }
        }
        throw new RequestFailedException(409, "Room version conflict.");
    }

    private async Task PublishSignal(string code, long version)
    {
        if (signals is null) return;
        var blob = signals.GetBlobClient($"{code.ToUpperInvariant()}.json");
        var content = BinaryData.FromString(version.ToString(System.Globalization.CultureInfo.InvariantCulture));
        for (var attempt = 0; attempt < 5; attempt++)
        {
            try
            {
                var existing = await blob.DownloadContentAsync();
                if (long.TryParse(existing.Value.Content.ToString(), out var current) && current >= version) return;
                await blob.UploadAsync(content, new BlobUploadOptions
                {
                    Conditions = new BlobRequestConditions { IfMatch = existing.Value.Details.ETag },
                    HttpHeaders = new BlobHttpHeaders
                    {
                        ContentType = "text/plain; charset=utf-8",
                        CacheControl = "no-store"
                    }
                });
                return;
            }
            catch (RequestFailedException ex) when (ex.Status == 404)
            {
                try
                {
                    await blob.UploadAsync(content, new BlobUploadOptions
                    {
                        Conditions = new BlobRequestConditions { IfNoneMatch = ETag.All },
                        HttpHeaders = new BlobHttpHeaders
                        {
                            ContentType = "text/plain; charset=utf-8",
                            CacheControl = "no-store"
                        }
                    });
                    return;
                }
                catch (RequestFailedException conflict) when (conflict.Status == 409 || conflict.Status == 412) { }
            }
            catch (RequestFailedException ex) when (ex.Status == 412) { }
        }
        throw new RequestFailedException(409, "Signal version conflict.");
    }

    private async Task Touch(TableEntity participant)
    {
        var lastSeen = participant.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue;
        if (DateTimeOffset.UtcNow - lastSeen < TimeSpan.FromSeconds(5)) return;
        participant["LastSeen"] = DateTimeOffset.UtcNow;
        await participants.UpdateEntityAsync(participant, participant.ETag, TableUpdateMode.Replace);
    }

    private static readonly int[] TurnTimeProfiles = [0, 1, 2, 5, 10, 15, 30];

    private static int TurnTimeSecondsForRules(RuleCodeValue rules, int customMinutes)
    {
        var profile = RuleCode.Options(rules).TurnTimeProfile;
        return (profile == 7 ? Math.Max(1, customMinutes) : TurnTimeProfiles[profile]) * 60;
    }

    private static int TurnTimeLimitSeconds(TableEntity room)
    {
        var customMinutes = room.TryGetValue("TurnTimeLimitSeconds", out var value) && value is int seconds
            ? seconds / 60
            : 0;
        return RuleCode.TryDecode(StoredRulesCode(room), out var rules)
            ? TurnTimeSecondsForRules(rules, customMinutes)
            : 0;
    }

    private static int? ScoreTargetPoints(TableEntity room) =>
        RuleCode.TryDecode(StoredRulesCode(room), out var rules)
            ? RuleCode.ScoreTargetPoints(rules, room.GetInt32("CustomScoreTargetPoints"))
            : null;

    private static void SetTurnDeadline(TableEntity room, DateTimeOffset now)
    {
        var limit = TurnTimeLimitSeconds(room);
        if (limit > 0 && !string.IsNullOrWhiteSpace(Text(room, "CurrentTurnParticipantId")))
            room["TurnDeadline"] = now.AddSeconds(limit);
        else room.Remove("TurnDeadline");
    }

    private static int? TotalTimeLimitSeconds(TableEntity room) =>
        RuleCode.TryDecode(StoredRulesCode(room), out var rules)
            ? RuleCode.TotalTimeLimitMinutes(RuleCode.Options(rules), room.GetInt32("CustomTotalTimeLimitMinutes")) * 60
            : null;

    private static int? RoundLimit(TableEntity room) =>
        RuleCode.TryDecode(StoredRulesCode(room), out var rules)
            ? RuleCode.RoundLimit(RuleCode.Options(rules), room.GetInt32("CustomRoundLimit"))
            : null;

    private static bool TotalTimeExpired(TableEntity room, DateTimeOffset now) =>
        RoomGameKey(room) == "scrabble" && TotalTimeLimitSeconds(room) is int seconds &&
        room.GetDateTimeOffset("StartedAt") is { } start && start.AddSeconds(seconds) <= now;

    private static (string Type, JsonElement Data) EndScrabbleGame(TableEntity room, string reason)
    {
        room["GameStatus"] = "ended";
        room.Remove("CurrentTurnParticipantId");
        room.Remove("TurnDeadline");
        return ("game_end", JsonSerializer.SerializeToElement(new { reason }, JsonOptions));
    }

    private static (string Type, JsonElement Data)? AdvanceScrabbleTurn(TableEntity room, string nextPlayerId, bool completedRound)
    {
        if (completedRound)
        {
            var round = room.GetInt32("ScrabbleRound") ?? 1;
            if (RoundLimit(room) is int limit && round >= limit) return EndScrabbleGame(room, "round_limit_reached");
            room["ScrabbleRound"] = round + 1;
        }
        room["CurrentTurnParticipantId"] = nextPlayerId;
        SetTurnDeadline(room, DateTimeOffset.UtcNow);
        return null;
    }

    private async Task<TableEntity> ExpireTurnIfNeeded(string code, TableEntity room)
    {
        if (GameStatus(room) != "active" || history is null) return room;
        var now = DateTimeOffset.UtcNow;
        if (TotalTimeExpired(room, now))
        {
            var end = EndScrabbleGame(room, "total_time_expired");
            var savedEnd = await AppendHistory(
                code,
                room,
                end.Type,
                "scrabble",
                Text(room, "GameId"),
                null,
                null,
                end.Data);
            return savedEnd is null
                ? (await rooms.GetEntityAsync<TableEntity>("room", code.ToUpperInvariant())).Value
                : room;
        }
        var deadline = room.GetDateTimeOffset("TurnDeadline");
        var currentId = Text(room, "CurrentTurnParticipantId");
        if (TurnTimeLimitSeconds(room) <= 0
            || deadline is null
            || deadline > now
            || string.IsNullOrWhiteSpace(currentId))
            return room;
        var players = new List<TableEntity>();
        await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()
            && x.GetString("Role") == "player"))
            players.Add(player);
        var ordered = PlayersInTurnOrder(room, players);
        var currentIndex = ordered.FindIndex(p => p.RowKey == currentId);
        if (currentIndex < 0 || ordered.Count == 0) return room;
        var next = ordered[(currentIndex + 1) % ordered.Count];
        room.Remove("ScrabblePassedIdsJson");
        var followUp = AdvanceScrabbleTurn(room, next.RowKey, currentIndex == ordered.Count - 1);
        var data = JsonSerializer.SerializeToElement(new
        {
            reason = "time_expired",
            skippedParticipantId = currentId,
            skippedDisplayName = Text(ordered[currentIndex], "DisplayName"),
            timeLimitSeconds = TurnTimeLimitSeconds(room)
        }, JsonOptions);
        var saved = await AppendHistory(
            code,
            room,
            "timeout",
            Text(room, "GameKey") ?? "scrabble",
            Text(room, "GameId") ?? "temporary",
            currentId,
            Text(ordered[currentIndex], "DisplayName"),
            data,
            followUp: followUp);
        return saved is null ? (await rooms.GetEntityAsync<TableEntity>("room", code.ToUpperInvariant())).Value : room;
    }

    private async Task<RoomStateDto> State(string code, TableEntity room)
    {
        var fullHistory = await ReadHistory(code, room);
        var diceRound = room.GetInt32("DiceRound");
        var boardTiles = BuildBoard(fullHistory).Select(entry => new BoardTileDto(
            entry.Key.Row, entry.Key.Column,
            entry.Value.Tile.GetProperty("consonant").GetString() ?? "",
            entry.Value.Tile.GetProperty("face").GetString() ?? "",
            entry.Value.Sequence, entry.Value.IsStarter,
            entry.Value.Tile.TryGetProperty("vowel", out var vowel) && vowel.ValueKind == JsonValueKind.String
                ? vowel.GetString()
                : null,
            entry.Value.Tile.TryGetProperty("dieId", out var dieId) && dieId.ValueKind == JsonValueKind.String
                ? dieId.GetString()
                : null,
            entry.Value.Tile.TryGetProperty("alternateConsonant", out var alternate)
                && alternate.ValueKind == JsonValueKind.String
                ? alternate.GetString()
                : null)).ToArray();
        var scores = WordScores(fullHistory);
        var list = new List<ParticipantDto>();
        var players = new List<TableEntity>();
        var gameKey = RoomGameKey(room);
        var gameStatus = GameStatus(room);
        string? starterDieParticipantId = null;
        await foreach (var p in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()))
        {
            var role = Text(p, "Role");
            if (role == "leaving") continue;
            if (role == "player") players.Add(p);
            var profile = JsonSerializer.Deserialize<ParticipantProfile>(Text(p, "ProfileJson") ?? "{}", JsonOptions);
            var seen = p.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue;
            var score = scores.GetValueOrDefault(p.RowKey);
            var isNpc = IsNpc(p);
            JsonElement? npcPreferences = null;
            if (Text(p, "NpcPreferencesJson") is { } preferencesJson)
            {
                using var parsed = JsonDocument.Parse(preferencesJson);
                npcPreferences = parsed.RootElement.Clone();
            }
            list.Add(new(
                p.RowKey,
                Text(p, "DisplayName") ?? "",
                role ?? "player",
                isNpc || DateTimeOffset.UtcNow - seen < OnlineWindow,
                Text(room, "OwnerParticipantId") == p.RowKey,
                profile,
                score.Total,
                score.LastWord,
                IsNpc: isNpc,
                NpcDifficulty: Text(p, "NpcDifficulty"),
                NpcCatalogId: Text(p, "NpcCatalogId"),
                NpcPreferences: npcPreferences));
        }
        list.Add(SystemParticipant);
        if (gameKey == "dice" && gameStatus != "waiting")
        {
            var starterId = Text(room, "StarterDieParticipantId");
            starterDieParticipantId = list.Any(participant => participant.Id == starterId) ? starterId : null;
        }
        JsonElement? starter = null;
        var starterJson = Text(room, "StarterJson");
        if (!string.IsNullOrWhiteSpace(starterJson))
            using (var document = JsonDocument.Parse(starterJson)) starter = document.RootElement.Clone();
        InitialHandShortageDto? shortage = null;
        if (gameStatus == "waiting" && ResolveTileSet(room) is { } tileSet)
            shortage = GetInitialHandShortage(tileSet, list.Count(participant => participant.Role == "player"));
        else if (room.GetInt32("InitialHandRequiredTiles") is int required &&
                 room.GetInt32("InitialHandAvailableTiles") is int available)
            shortage = new(required, available);
        var departed = ReadDepartedPlayers(room).Select(player =>
        {
            var score = scores.GetValueOrDefault(player.Key);
            return new DepartedPlayerDto(player.Key, player.Value, score.Total, score.LastWord);
        }).ToArray();
        var playerOrder = PlayersInTurnOrder(room, players).Select(player => player.RowKey).ToArray();
        return new(
            code,
            Text(room, "RoomName") ?? $"Raum {code}",
            Version(room),
            list,
            Lifecycle(room),
            gameStatus,
            Text(room, "GameId"),
            gameKey,
            await ReadComments(code),
            fullHistory.TakeLast(200).ToArray(),
            Text(room, "CurrentTurnParticipantId"),
            starter,
            StoredRulesCode(room),
            TurnTimeLimitSeconds(room),
            room.GetDateTimeOffset("TurnDeadline"),
            room.GetDateTimeOffset("StartedAt"),
            RemainingTiles(room, list),
            boardTiles,
            shortage,
            starterDieParticipantId,
            diceRound,
            room.GetInt64("DiceTurn"),
            ReadFinalStandings(room),
            departed,
            playerOrder,
            room.GetInt64("ScrabbleRedealSequence"),
            ScoreTargetPoints(room),
            TotalTimeLimitSeconds(room),
            gameKey == "scrabble" && gameStatus != "waiting" ? room.GetInt32("ScrabbleRound") ?? 1 : null,
            RoundLimit(room),
            NextRules(room));
    }

    private static Dictionary<string, string> ReadDepartedPlayers(TableEntity room) =>
        JsonSerializer.Deserialize<Dictionary<string, string>>(
            Text(room, "DepartedPlayersJson") ?? "{}",
            JsonOptions) ?? new();

    private static GameStandingDto[]? ReadFinalStandings(TableEntity room) =>
        Text(room, "FinalStandingsJson") is { } json
            ? JsonSerializer.Deserialize<GameStandingDto[]>(json, JsonOptions)
            : null;

    private static InitialHandShortageDto? GetInitialHandShortage(TileSetDefinition tileSet, int playerCount)
    {
        var required = playerCount * tileSet.HandSize;
        var available = tileSet.Counts.Values.Sum();
        return required > available ? new(required, available) : null;
    }

    private static int? RemainingTiles(TableEntity room, IReadOnlyList<ParticipantDto> participants)
    {
        if (RoomGameKey(room) == "dice")
        {
            if (room.GetInt32("DiceRound") is null) return null;
            var hands = ReadDiceHands(room);
            var unavailable = UnavailableDice(room, participants.Where(player => player.Role == "player")
                .Select(player => hands.GetValueOrDefault(player.Id) ?? []));
            return Dice.Value.Dice.Keys.Count(id => !unavailable.Contains(id));
        }
        var bagJson = Text(room, "BagJson");
        if (string.IsNullOrWhiteSpace(bagJson)) return null;
        return JsonSerializer.Deserialize<List<string>>(bagJson, JsonOptions)?.Count ?? 0;
    }

    private async Task<IReadOnlyList<CommentDto>> ReadComments(string code)
    {
        if (comments is null) return Array.Empty<CommentDto>();
        var result = new List<CommentDto>();
        await foreach (var blob in comments.GetBlobsAsync(prefix: $"{code.ToUpperInvariant()}/"))
        {
            try
            {
                var response = await comments.GetBlobClient(blob.Name).DownloadContentAsync();
                var comment = response.Value.Content.ToObjectFromJson<CommentDto>(JsonOptions);
                if (comment is not null) result.Add(comment);
            }
            catch (RequestFailedException) { }
        }
        return result.OrderBy(item => item.Sequence).TakeLast(100).ToArray();
    }

    private async Task<IReadOnlyList<HistoryEventDto>> ReadHistory(string code, TableEntity room)
    {
        if (history is null) return Array.Empty<HistoryEventDto>();
        var result = new List<HistoryEventDto>();
        var gameId = Text(room, "GameId");
        var prefix = gameId is null
            ? $"{code.ToUpperInvariant()}/"
            : $"{code.ToUpperInvariant()}/{RoomGameKey(room)}/{gameId}/";
        await foreach (var blob in history.GetBlobsAsync(prefix: prefix))
        {
            try
            {
                var response = await history.GetBlobClient(blob.Name).DownloadContentAsync();
                var entry = response.Value.Content.ToObjectFromJson<HistoryEventDto>(JsonOptions);
                if (entry is not null && entry.GameId == (gameId ?? "temporary")) result.Add(WithSystemAuthor(entry));
            }
            catch (RequestFailedException) { }
        }
        return result.OrderBy(item => item.Sequence).ToArray();
    }


    private static JsonElement? StarterTiles(string word)
    {
        var consonants = new[]
        {
            "tlh", "ng", "gh", "ch", "b", "D", "H", "j", "l", "m", "n", "p", "q", "Q", "r", "S", "t", "v", "w", "y",
            "'"
        };
        var vowels = new[] { "a", "e", "I", "o", "u" };
        var tiles = new List<object>();
        for (var position = 0; position < word.Length;)
        {
            var consonant = consonants.FirstOrDefault(value => word[position..].StartsWith(value, StringComparison.Ordinal));
            if (consonant is not null)
            {
                tiles.Add(new
                {
                    row = 0,
                    column = 11,
                    consonant,
                    face = consonant,
                    points = TilePoints.GetValueOrDefault(consonant)
                });
                position += consonant.Length;
                continue;
            }
            var vowel = vowels.FirstOrDefault(value => word[position..].StartsWith(value, StringComparison.Ordinal));
            if (vowel is null) return null;
            tiles.Add(new { row = 0, column = 11, consonant = "n", face = vowel, points = 0 });
            position += vowel.Length;
        }
        // The middle column starts on the second board row.
        var start = 1 + (11 - tiles.Count) / 2;
        var positioned = tiles.Select((tile, index) =>
        {
            var json = JsonSerializer.SerializeToElement(tile, JsonOptions);
            using var document = JsonDocument.Parse(json.GetRawText());
            var values = document.RootElement
                .EnumerateObject()
                .ToDictionary(property => property.Name, property => property.Value.Clone());
            values["row"] = JsonSerializer.SerializeToElement(start + index);
            return (object)values;
        });
        return JsonSerializer.SerializeToElement(positioned, JsonOptions);
    }

    private sealed record BoardLetter(JsonElement Tile, string? OwnerId, bool IsStarter, long Sequence = 0);

    private static Dictionary<(int Row, int Column), BoardLetter> BuildBoard(IEnumerable<HistoryEventDto> entries)
    {
        var board = new Dictionary<(int Row, int Column), BoardLetter>();
        foreach (var entry in entries)
        {
            if (entry.Type is not ("word" or "starter") ||
                !entry.Data.TryGetProperty("tiles", out var tiles) || tiles.ValueKind != JsonValueKind.Array) continue;
            foreach (var tile in tiles.EnumerateArray())
                if (TryGetBoardPosition(tile, out var position) &&
                    tile.TryGetProperty("consonant", out var consonant) && consonant.ValueKind == JsonValueKind.String &&
                    tile.TryGetProperty("face", out var face) && face.ValueKind == JsonValueKind.String)
                    board[position] = new(tile, entry.ActorId, entry.Type == "starter", entry.Sequence);
        }
        return board;
    }
    private static readonly (int Row, int Column)[] BoardDirections = [(0, 1), (1, 0)];
    private static readonly string[] BoardVowels = ["a", "e", "I", "o", "u"];
    private static readonly int[] BoardHalfWidths = [9, 10, 10, 10, 10, 10, 9, 8, 8, 7, 7, 4];

    private static bool IsPlayableBoardField((int Row, int Column) position, bool dice) =>
        dice ? position.Row < 7 && position.Column <= 13 :
        position.Row == 0
            ? position.Column is <= 9 or >= 13
            : Math.Abs(position.Column - 11) <= BoardHalfWidths[position.Row];

    private static bool PlacementConnectsToBoard(
        Dictionary<(int Row, int Column), BoardLetter> board, HashSet<(int Row, int Column)> placedPositions)
    {
        var remaining = new HashSet<(int Row, int Column)>(placedPositions);
        var connected = new Queue<(int Row, int Column)>(placedPositions.Where(p => Neighbors(p).Any(board.ContainsKey)));
        while (connected.TryDequeue(out var position))
        {
            if (!remaining.Remove(position)) continue;
            foreach (var neighbor in Neighbors(position))
                if (remaining.Contains(neighbor)) connected.Enqueue(neighbor);
        }
        return remaining.Count == 0;
    }

    private static IEnumerable<(int Row, int Column)> Neighbors((int Row, int Column) position)
    {
        foreach (var (row, column) in BoardDirections)
        {
            yield return (position.Row - row, position.Column - column);
            yield return (position.Row + row, position.Column + column);
        }
    }

    private static bool TryGetBoardPosition(JsonElement tile, out (int Row, int Column) position)
    {
        position = default;
        if (tile.ValueKind != JsonValueKind.Object ||
            !tile.TryGetProperty("row", out var row) || row.ValueKind != JsonValueKind.Number || !row.TryGetInt32(out var r) ||
            !tile.TryGetProperty("column", out var column) || column.ValueKind != JsonValueKind.Number || !column.TryGetInt32(out var c) ||
            r is < 0 or > 11 || c is < 1 or > 21) return false;
        position = (r, c);
        return true;
    }

    private static List<List<(int Row, int Column)>> FormedWords(
        Dictionary<(int Row, int Column), BoardLetter> board, HashSet<(int Row, int Column)> placedPositions)
    {
        var words = new List<List<(int Row, int Column)>>();
        var seen = new HashSet<(int Row, int Column, bool Horizontal)>();
        foreach (var position in placedPositions)
        {
            foreach (var direction in BoardDirections)
            {
                var (row, column) = position;
                while (board.ContainsKey((row - direction.Row, column - direction.Column)))
                {
                    row -= direction.Row;
                    column -= direction.Column;
                }
                if (!seen.Add((row, column, direction.Row == 0))) continue;
                var word = new List<(int Row, int Column)>();
                while (board.ContainsKey((row, column)))
                {
                    word.Add((row, column));
                    row += direction.Row;
                    column += direction.Column;
                }
                if (word.Count >= 2) words.Add(word);
            }
        }
        return words;
    }

    private static bool ScoresExistingTile(BoardLetter tile, string playerId, ScoringScope scope)
    {
        if (tile.IsStarter)
            return scope is ScoringScope.NewOwnTilesAndStarter or ScoringScope.NewOwnTilesStarterAndForeign
                or ScoringScope.AllOwnTilesAndStarter or ScoringScope.AllOwnTilesStarterAndForeign;
        return tile.OwnerId == playerId
            ? scope is ScoringScope.AllOwnTiles
                or ScoringScope.AllOwnTilesAndStarter
                or ScoringScope.AllOwnTilesStarterAndForeign
            : scope is ScoringScope.NewOwnTilesStarterAndForeign or ScoringScope.AllOwnTilesStarterAndForeign;
    }

    private static int ScoreTile(JsonElement tile)
    {
        var face = tile.GetProperty("face").GetString();
        return face is not null && TilePoints.TryGetValue(face, out var points) ? points : 0;
    }

    private static Dictionary<string, (long Total, int LastWord)> WordScores(IEnumerable<HistoryEventDto> entries)
    {
        var scores = new Dictionary<string, (long Total, int LastWord)>(StringComparer.Ordinal);
        foreach (var entry in entries)
        {
            if (entry.Type != "word" || entry.ActorId is not string actorId) continue;
            var points = entry.Data.TryGetProperty("points", out var scoreValue)
                && scoreValue.ValueKind == JsonValueKind.Number &&
                scoreValue.TryGetInt32(out var recorded) ? recorded : 0;
            scores[actorId] = (scores.GetValueOrDefault(actorId).Total + points, points);
        }
        return scores;
    }

    private async Task<JsonElement> GameEndData(
        string code,
        TableEntity room,
        JsonElement endData,
        HistoryEventDto? finalWord = null)
    {
        var historyEntries = await ReadHistory(code, room);
        var scores = WordScores(finalWord is null ? historyEntries : historyEntries.Append(finalWord));
        var departed = ReadDepartedPlayers(room);
        var standings = new List<GameStandingDto>();
        await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()))
        {
            var displayName = Text(player, "DisplayName") ?? "";
            if (Text(player, "Role") == "player")
                standings.Add(new(displayName, scores.GetValueOrDefault(player.RowKey).Total, player.RowKey));
            else if (Text(player, "Role") == "leaving" && Text(player, "LeftGameId") == Text(room, "GameId"))
                departed.TryAdd(player.RowKey, displayName);
        }
        standings.AddRange(departed.Select(player =>
            new GameStandingDto(player.Value, scores.GetValueOrDefault(player.Key).Total, player.Key, Departed: true)));
        var sorted = standings.OrderByDescending(player => player.TotalPoints).ToArray();
        room["FinalStandingsJson"] = JsonSerializer.Serialize(sorted, JsonOptions);
        return JsonSerializer.SerializeToElement(new
        {
            reason = endData.GetProperty("reason").GetString(),
            standings = sorted
        }, JsonOptions);
    }

    private static HistoryEventDto WithSystemAuthor(HistoryEventDto entry)
    {
        if (entry.Type is not ("starter" or "timeout" or "scrabble_redeal" or "game_end")) return entry;
        if (entry.Type == "timeout"
            && entry.ActorId != SystemParticipant.Id
            && entry.Data.ValueKind == JsonValueKind.Object &&
            !entry.Data.TryGetProperty("skippedDisplayName", out _))
        {
            var data = JsonNode.Parse(entry.Data.GetRawText())!.AsObject();
            data["skippedParticipantId"] ??= entry.ActorId;
            data["skippedDisplayName"] = entry.DisplayName;
            entry = entry with { Data = JsonSerializer.SerializeToElement(data, JsonOptions) };
        }
        return entry with { ActorId = SystemParticipant.Id, DisplayName = SystemParticipant.DisplayName };
    }

    private async Task<HistoryEventDto?> AppendHistory(
        string code,
        TableEntity room,
        string type,
        string? gameKey,
        string? gameId,
        string? actorId,
        string? displayName,
        JsonElement data,
        bool publish = true,
        (string Type, JsonElement Data)? followUp = null)
    {
        if (history is null) return null;
        var sequence = (room.GetInt64("HistorySequence") ?? 0) + 1;
        if (type == "game_end") data = await GameEndData(code, room, data);
        var entry = WithSystemAuthor(new HistoryEventDto(
            sequence,
            type,
            gameKey,
            gameId,
            actorId,
            displayName,
            DateTimeOffset.UtcNow,
            data));
        if (followUp is { Type: "game_end" } end)
            followUp = (end.Type, await GameEndData(code, room, end.Data, entry));
        room["HistorySequence"] = followUp.HasValue ? sequence + 1 : sequence;
        room["Version"] = Version(room) + 1;
        room["LastActivityAt"] = DateTimeOffset.UtcNow;
        try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
        catch (RequestFailedException ex) when (ex.Status == 412) { return null; }
        var gamePath = $"{gameKey ?? "unknown"}/{gameId ?? "unknown"}";
        var prefix = $"{code.ToUpperInvariant()}/{gamePath}";
        await history
            .GetBlobClient($"{prefix}/{sequence}.json")
            .UploadAsync(BinaryData.FromObjectAsJson(entry, JsonOptions), overwrite: false);
        if (followUp is { } next)
        {
            var nextEntry = WithSystemAuthor(entry with
            {
                Sequence = sequence + 1,
                Type = next.Type,
                Data = next.Data
            });
            await history
                .GetBlobClient($"{prefix}/{nextEntry.Sequence}.json")
                .UploadAsync(BinaryData.FromObjectAsJson(nextEntry, JsonOptions), overwrite: false);
        }
        if (publish) await PublishSignal(code, Version(room));
        if (type == "game_end" || followUp is { Type: "game_end" })
            await AppendNpcWinComments(code, gameId ?? "temporary", ReadFinalStandings(room) ?? []);
        return entry;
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

    private async Task<(int players, int spectators, bool humanOnline, DateTimeOffset lastHumanSeen)> Counts(string code)
    {
        var players = 0;
        var spectators = 0;
        var humanOnline = false;
        var lastHumanSeen = DateTimeOffset.MinValue;
        await foreach (var participant in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()))
        {
            if (!IsNpc(participant))
            {
                var seen = participant.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue;
                if (seen > lastHumanSeen) lastHumanSeen = seen;
                if (DateTimeOffset.UtcNow - seen >= OnlineWindow) continue;
                humanOnline = true;
            }
            if (Text(participant, "Role") == "player") players++; else spectators++;
        }
        return (players, spectators, humanOnline, lastHumanSeen);
    }

    private async Task<bool> ReserveName(ParticipantProfile profile, string code, string participantId)
    {
        var name = profile.Name;
        for (var attempt = 0; attempt < 5; attempt++)
        {
            if (await IsBlockedName(name, profile.Avatar?.ManagedId)) return false;
            await foreach (var participant in participants.QueryAsync<TableEntity>())
            {
                var seen = participant.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue;
                if ((IsNpc(participant) || DateTimeOffset.UtcNow - seen < OnlineWindow)
                    && string.Equals(
                        Text(participant, "DisplayName")?.Trim(),
                        name.Trim(),
                        StringComparison.OrdinalIgnoreCase))
                    return false;
            }
            var key = NameKey(name);
            var existing = await nameClaims.GetEntityIfExistsAsync<TableEntity>("name", key);
            if (existing.HasValue)
            {
                var claim = existing.Value!;
                var owner = await participants.GetEntityIfExistsAsync<TableEntity>(
                    Text(claim, "RoomCode") ?? "",
                    Text(claim, "ParticipantId") ?? "");
                if (owner.HasValue
                    && DateTimeOffset.UtcNow - (owner.Value!.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue) < OnlineWindow)
                    return false;
                try
                {
                    await nameClaims.DeleteEntityAsync(claim.PartitionKey, claim.RowKey, claim.ETag);
                } catch (RequestFailedException ex) when (ex.Status == 404 || ex.Status == 412) { continue; }
            }
            try
            {
                await nameClaims.AddEntityAsync(new TableEntity("name", key)
                {
                    ["DisplayName"] = name.Trim(),
                    ["RoomCode"] = code.ToUpperInvariant(),
                    ["ParticipantId"] = participantId
                });
                return true;
            }
            catch (RequestFailedException ex) when (ex.Status == 409) { }
        }
        return false;
    }

    private async Task<bool> IsBlockedName(string name, string? managedId)
    {
        if (string.Equals(name.Trim(), SystemParticipant.DisplayName, StringComparison.OrdinalIgnoreCase)) return true;
        var blocked = await blockedNames.GetEntityIfExistsAsync<TableEntity>("name", NameKey(name));
        if (blocked.HasValue && Text(blocked.Value!, "Active") != "false") return true;
        await foreach (var managed in managedAvatars.QueryAsync<TableEntity>(x => x.PartitionKey == "managed"))
        {
            if (managedId is not null && managed.RowKey == managedId) continue;
            var profile = JsonSerializer.Deserialize<ParticipantProfile>(
                Text(managed, "ProfileJson") ?? "{}",
                JsonOptions);
            if (profile is not null
                && string.Equals(profile.Name.Trim(), name.Trim(), StringComparison.OrdinalIgnoreCase))
                return true;
        }
        return false;
    }

    private async Task<bool> RoomNameInUse(string name)
    {
        await foreach (var room in rooms.QueryAsync<TableEntity>(x => x.PartitionKey == "room"))
        {
            if (Lifecycle(room) != "open"
                || !string.Equals(Text(room, "RoomName")?.Trim(), name.Trim(), StringComparison.OrdinalIgnoreCase))
                continue;
            if ((await Counts(room.RowKey)).humanOnline) return true;
        }
        return false;
    }

    private async Task ReleaseName(TableEntity participant)
    {
        var key = NameKey(Text(participant, "DisplayName") ?? "");
        var claim = await nameClaims.GetEntityIfExistsAsync<TableEntity>("name", key);
        if (claim.HasValue && Text(claim.Value!, "ParticipantId") == participant.RowKey)
        {
            try
            {
                await nameClaims.DeleteEntityAsync(claim.Value!.PartitionKey, claim.Value!.RowKey, claim.Value!.ETag);
            } catch (RequestFailedException ex) when (ex.Status == 404 || ex.Status == 412) { }
        }
    }

    private static bool ValidProfile(ParticipantProfile profile)
        => profile.Name.Trim().Length is > 0 and <= MaxDisplayNameLength
            && profile.Language.Trim().Length is >= 2 and <= 8
            && ValidAvatar(profile)
            && ValidManagedAvatar(profile);
    private static bool ValidAvatar(ParticipantProfile profile)
    {
        var avatar = profile.Avatar;
        if (avatar is null) return true;
        var types = new[] { "none", "initials", "motif", "gravatar", "managed" };
        var fonts = new[] { "normal", "lexend", "piqad" };
        var motifs = new[] { "trefoil", "bop", "fist", "book", "dice", "batleth" };
        var backgrounds = new[] { "steel", "crimson", "gold", "void" };
        var hex = IsHexColor(avatar.InitialsColor);
        return types.Contains(avatar.Type)
            && fonts.Contains(avatar.Font)
            && (backgrounds.Contains(avatar.Background) || IsHexColor(avatar.Background))
            && hex &&
            (avatar.Type != "initials" || (avatar.Initials?.Length is <= 12 && avatar.Initials is not null)) &&
            (avatar.Type != "motif" || motifs.Contains(avatar.Motif)) &&
            (avatar.Type != "gravatar"
                || (avatar.GravatarHash?.Length == 64 && avatar.GravatarHash.All(Uri.IsHexDigit)));
    }
    private static bool IsHexColor(string? value)
        => value is { Length: 7 } && value[0] == '#' && value.Skip(1).All(Uri.IsHexDigit);
    private static bool ValidManagedAvatar(ParticipantProfile profile)
    {
        var avatar = profile.Avatar;
        if (avatar is null || avatar.Type != "managed") return true;
        return !string.IsNullOrWhiteSpace(avatar.ManagedId)
            && Uri.TryCreate(avatar.Url, UriKind.Absolute, out var url)
            && url.Scheme == Uri.UriSchemeHttps
            && CryptographicEquals(avatar.Proof, ManagedProof(profile.Name, avatar.ManagedId!, avatar.Url!));
    }
    private static string ManagedProof(string name, string id, string url)
        => Convert.ToHexString(HMACSHA256.HashData(
            Encoding.UTF8.GetBytes(Environment.GetEnvironmentVariable("AzureWebJobsStorage") ?? "development-only"),
            Encoding.UTF8.GetBytes($"{name}\n{id}\n{url}")));
    private static bool CryptographicEquals(string? left, string? right)
        => !string.IsNullOrWhiteSpace(left)
            && !string.IsNullOrWhiteSpace(right)
            && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(left), Encoding.UTF8.GetBytes(right));
    private static bool ValidRoomName(string name) => name.Length is > 0 and <= 60;
    private static int PlayerSlots(TableEntity room)
        => room.TryGetValue("PlayerSlots", out var value) && value is int slots ? slots : 6;
    private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
    private static bool IsNpc(TableEntity participant)
        => participant.TryGetValue("IsNpc", out var value) && value is true;
    private static string NameKey(string name)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(name.Trim().ToUpperInvariant())));
    private static string? Text(TableEntity entity, string key)
        => entity.TryGetValue(key, out var value) ? value?.ToString() : null;
    private static string StoredRulesCode(TableEntity room)
        => RuleCode.TryDecode(Text(room, "RulesCode"), out _) ? Text(room, "RulesCode")!.Trim() : RuleCode.Default;
    private static string RoomGameKey(TableEntity room) => Text(room, "GameKey") ?? "scrabble";
    private static TileSetDefinition? ResolveTileSet(TableEntity room)
        => RuleCode.TryDecode(StoredRulesCode(room), out var rules) ? GameRuleCatalog.Resolve(rules) : null;
    private static bool IsRoundStarted(TableEntity entity)
        => entity.TryGetValue("RoundStarted", out var value) && value is bool started && started;
    private static string? ProfileColor(TableEntity participant)
    {
        try
        {
            return JsonSerializer.Deserialize<ParticipantProfile>(
                Text(participant, "ProfileJson") ?? "{}",
                JsonOptions)?.Color;
        }
        catch (JsonException) { return null; }
    }
    private static string? QueryValue(Uri url, string key)
        => url.Query
            .TrimStart('?')
            .Split('&', StringSplitOptions.RemoveEmptyEntries)
            .Select(part => part.Split('=', 2))
            .Where(parts => parts.Length == 2 && string.Equals(parts[0], key, StringComparison.OrdinalIgnoreCase))
            .Select(parts => Uri.UnescapeDataString(parts[1].Replace('+', ' ')))
            .FirstOrDefault();
    private static long Version(TableEntity entity)
        => entity.TryGetValue("Version", out var value) && value is long version ? version : 0;
    private static string Lifecycle(TableEntity entity) => Text(entity, "RoomLifecycle") ?? "open";
    private static string GameStatus(TableEntity entity) => Text(entity, "GameStatus") ?? "waiting";
    private async Task<string> NewCode()
    {
        const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        while (true)
        {
            var c = string.Concat(Enumerable.Range(0, 6).Select(_ => chars[Random.Shared.Next(chars.Length)]));
            if (!(await rooms.GetEntityIfExistsAsync<TableEntity>("room", c)).HasValue) return c;
        }
    }
    private static HttpResponseData Error(HttpRequestData req, HttpStatusCode status, string code)
        => Json(req, status, new { error = code }).Result;
    private static Task<HttpResponseData> Json(HttpRequestData req, HttpStatusCode status, object value)
    {
        var response = req.CreateResponse(status);
        response.Headers.Add("Content-Type", "application/json; charset=utf-8");
        response.WriteString(JsonSerializer.Serialize(value, JsonOptions));
        return Task.FromResult(response);
    }
}
