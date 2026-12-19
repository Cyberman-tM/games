using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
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
    private readonly TableClient participants = new(Environment.GetEnvironmentVariable("AzureWebJobsStorage"), "Participants");
    private readonly TableClient nameClaims = new(Environment.GetEnvironmentVariable("AzureWebJobsStorage"), "NameClaims");
    private readonly TableClient blockedNames = new(Environment.GetEnvironmentVariable("AzureWebJobsStorage"), "BlockedNames");
    private readonly TableClient managedAvatars = new(Environment.GetEnvironmentVariable("AzureWebJobsStorage"), "ManagedProfiles");
    private readonly BlobContainerClient? signals;
    private readonly BlobContainerClient? comments;
    private readonly BlobContainerClient? history;
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private static readonly TimeSpan OnlineWindow = TimeSpan.FromSeconds(15);
    private const string ApiVersion = "1.0";
    private const string BackendVersion = "2026.12.15-dev";
    private static readonly IReadOnlyDictionary<string, int> TilePoints = new Dictionary<string, int>(StringComparer.Ordinal) { ["n"] = 1, ["H"] = 1, ["'"] = 1, ["r"] = 2, ["q"] = 2, ["m"] = 2, ["p"] = 2, ["j"] = 2, ["S"] = 2, ["D"] = 2, ["l"] = 2, ["gh"] = 2, ["b"] = 3, ["tlh"] = 3, ["ch"] = 3, ["Q"] = 3, ["v"] = 3, ["ng"] = 3, ["y"] = 3, ["w"] = 3, ["t"] = 3 };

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
    public async Task<HttpResponseData> ClaimManagedAvatar([HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "managed/{id}/claim")] HttpRequestData req, string id)
    {
        var input = await JsonSerializer.DeserializeAsync<ManagedAvatarClaimRequest>(req.Body, JsonOptions) ?? new();
        if (string.IsNullOrWhiteSpace(input.ClaimCode)) return Error(req, HttpStatusCode.BadRequest, "managed_claim_invalid");
        var row = await managedAvatars.GetEntityIfExistsAsync<TableEntity>("managed", id);
        if (!row.HasValue) return Error(req, HttpStatusCode.NotFound, "managed_claim_invalid");
        var entity = row.Value!;
        if (Text(entity, "Status") == "disabled" || !CryptographicEquals(Text(entity, "ClaimCodeHash"), Hash(input.ClaimCode.Trim())))
            return Error(req, HttpStatusCode.NotFound, "managed_claim_invalid");
        var profile = JsonSerializer.Deserialize<ParticipantProfile>(Text(entity, "ProfileJson") ?? "{}", JsonOptions);
        if (profile is null || string.IsNullOrWhiteSpace(profile.Name)) return Error(req, HttpStatusCode.InternalServerError, "managed_profile_invalid");
        var url = Text(entity, "AvatarUrl");
        if (!Uri.TryCreate(url, UriKind.Absolute, out var avatarUrl) || avatarUrl.Scheme != Uri.UriSchemeHttps)
            return Error(req, HttpStatusCode.InternalServerError, "managed_profile_invalid");
        var avatar = new AvatarConfig("managed", ManagedId: id, Url: url, Proof: ManagedProof(profile.Name, id, url));
        return await Json(req, HttpStatusCode.OK, new ManagedAvatarClaimResponse(profile with { Avatar = avatar }));
    }

    [Function("CreateRoom")]
    public Task<HttpResponseData> Create([HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms")] HttpRequestData req) => CreateOrJoin(req, null);

    [Function("ListRooms")]
    public async Task<HttpResponseData> ListRooms([HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "rooms")] HttpRequestData req)
    {
        var list = new List<RoomListItemDto>();
        var requestedName = QueryValue(req.Url, "name");
        await foreach (var room in rooms.QueryAsync<TableEntity>(x => x.PartitionKey == "room"))
        {
            if (Lifecycle(room) != "open") continue;
            var roomName = Text(room, "RoomName") ?? $"Raum {room.RowKey}";
            if (requestedName is not null && !string.Equals(roomName.Trim(), requestedName.Trim(), StringComparison.OrdinalIgnoreCase)) continue;
            var counts = await Counts(room.RowKey);
            if (counts.players + counts.spectators == 0) continue;
            list.Add(new(room.RowKey, roomName, counts.players, PlayerSlots(room), counts.spectators, Lifecycle(room), GameStatus(room)));
            if (requestedName is null && list.Count == 10) break;
        }
        return await Json(req, HttpStatusCode.OK, list);
    }

    [Function("JoinRoom")]
    public Task<HttpResponseData> Join([HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/participants")] HttpRequestData req, string code) => CreateOrJoin(req, code.ToUpperInvariant());

    [Function("AddComment")]
    public async Task<HttpResponseData> AddComment([HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/comments")] HttpRequestData req, string code)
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
        catch (RequestFailedException ex) when (ex.Status == 412) { return Error(req, HttpStatusCode.Conflict, "version_conflict"); }
        var comment = new CommentDto(sequence, Text(participant, "DisplayName") ?? "", ProfileColor(participant), text, DateTimeOffset.UtcNow);
        await comments.GetBlobClient($"{code.ToUpperInvariant()}/{sequence}.json").UploadAsync(BinaryData.FromObjectAsJson(comment, JsonOptions), overwrite: false);
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, comment);
    }

    [Function("TransferLeader")]
    public async Task<HttpResponseData> TransferLeader([HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/leader")] HttpRequestData req, string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var current = await Authenticate(req, code);
        if (current is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(room, "OwnerParticipantId") != current.RowKey) return Error(req, HttpStatusCode.Forbidden, "forbidden");
        var input = await JsonSerializer.DeserializeAsync<LeaderTransferRequest>(req.Body, JsonOptions) ?? new();
        if (string.IsNullOrWhiteSpace(input.ParticipantId)) return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var target = await participants.GetEntityIfExistsAsync<TableEntity>(code.ToUpperInvariant(), input.ParticipantId);
        if (!target.HasValue || Text(target.Value!, "Role") != "player") return Error(req, HttpStatusCode.BadRequest, "leader_must_be_player");
        room = await SetLeader(code, input.ParticipantId);
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    [Function("StartRound")]
    public async Task<HttpResponseData> StartRound([HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/start")] HttpRequestData req, string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var current = await Authenticate(req, code);
        if (current is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(room, "OwnerParticipantId") != current.RowKey) return Error(req, HttpStatusCode.Forbidden, "forbidden");
        if (IsRoundStarted(room)) return Error(req, HttpStatusCode.Conflict, "round_already_started");
        var tileSet = ResolveTileSet(room);
        if (tileSet is null) return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        room["RoundStarted"] = true;
        room["GameStatus"] = "active";
        room["Version"] = Version(room) + 1;
        room["LastActivityAt"] = DateTimeOffset.UtcNow;
        try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
        catch (RequestFailedException ex) when (ex.Status == 412) { return Error(req, HttpStatusCode.Conflict, "version_conflict"); }
        var players = new List<TableEntity>();
        await foreach (var participant in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant() && x.GetString("Role") == "player")) players.Add(participant);
        // The first room update above changed the ETag. Reload before applying
        // the turn owner so the no-starter path does not write with a stale ETag.
        room = (await rooms.GetEntityAsync<TableEntity>("room", code.ToUpperInvariant())).Value;
        room["CurrentTurnParticipantId"] = players.OrderBy(p => p.GetDateTimeOffset("JoinedAt") ?? DateTimeOffset.MaxValue).FirstOrDefault()?.RowKey ?? "";
        room["StartedAt"] = DateTimeOffset.UtcNow;
        SetTurnDeadline(room, DateTimeOffset.UtcNow);
        var bag = CreateBag(tileSet);
        foreach (var participant in players)
        {
            participant["HandJson"] = JsonSerializer.Serialize(DrawHand(bag, tileSet.HandSize), JsonOptions);
            participant["HandGranted"] = true;
            await participants.UpdateEntityAsync(participant, participant.ETag, TableUpdateMode.Replace);
        }
        room["BagJson"] = JsonSerializer.Serialize(bag, JsonOptions);
        var starterJson = Text(room, "StarterJson");
        if (!string.IsNullOrWhiteSpace(starterJson))
        {
            using var starterDocument = JsonDocument.Parse(starterJson);
            var starterData = JsonSerializer.SerializeToElement(new { word = starterDocument.RootElement.GetProperty("word").GetString(), points = 0, tiles = starterDocument.RootElement.GetProperty("tiles") }, JsonOptions);
            room["StarterJson"] = "";
            await AppendHistory(code, room, "starter", Text(room, "GameKey") ?? "scrabble", Text(room, "GameId") ?? "temporary", current.RowKey, Text(current, "DisplayName"), starterData);
            room = (await rooms.GetEntityAsync<TableEntity>("room", code.ToUpperInvariant())).Value;
        }
        await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace);
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    [Function("SetStarter")]
    public async Task<HttpResponseData> SetStarter([HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/starter")] HttpRequestData req, string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var current = await Authenticate(req, code);
        if (current is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(room, "OwnerParticipantId") != current.RowKey) return Error(req, HttpStatusCode.Forbidden, "forbidden");
        if (Text(room, "GameKey") == "dice") return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (IsRoundStarted(room)) return Error(req, HttpStatusCode.Conflict, "starter_already_set");
        var input = await JsonSerializer.DeserializeAsync<StarterRequest>(req.Body, JsonOptions) ?? new();
        var word = input.Word.Trim();
        if (word.Length is < 1 or > 200) return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (!ValidKlingonWordForm(word)) return Error(req, HttpStatusCode.BadRequest, "invalid_word_form");
        var tiles = StarterTiles(word);
        if (tiles is null) return Error(req, HttpStatusCode.BadRequest, "invalid_word_form");
        if (tiles.Value.GetArrayLength() > 12) return Error(req, HttpStatusCode.BadRequest, "starter_word_too_long");
        room["StarterJson"] = JsonSerializer.Serialize(new { word, tiles = tiles.Value }, JsonOptions);
        room["Version"] = Version(room) + 1;
        room["LastActivityAt"] = DateTimeOffset.UtcNow;
        await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace);
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    [Function("UpdateRules")]
    public async Task<HttpResponseData> UpdateRules([HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/rules")] HttpRequestData req, string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var current = await Authenticate(req, code);
        if (current is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(room, "OwnerParticipantId") != current.RowKey) return Error(req, HttpStatusCode.Forbidden, "forbidden");
        if (IsRoundStarted(room)) return Error(req, HttpStatusCode.Conflict, "round_already_started");
        var input = await JsonSerializer.DeserializeAsync<RulesCodeRequest>(req.Body, JsonOptions) ?? new();
        if (input.TurnTimeLimitMinutes is < 0 or > 60) return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var rulesCode = input.RulesCode.Trim();
        if (!RuleCode.TryDecode(rulesCode, out var decodedRules) || GameRuleCatalog.Resolve(decodedRules) is null) return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        room["RulesCode"] = rulesCode;
        room["TurnTimeLimitSeconds"] = RuleCode.Options(decodedRules).TurnTimeLimitEnabled ? Math.Max(1, input.TurnTimeLimitMinutes) * 60 : 0;
        room["Version"] = Version(room) + 1;
        room["LastActivityAt"] = DateTimeOffset.UtcNow;
        await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace);
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    [Function("GetHand")]
    public async Task<HttpResponseData> GetHand([HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "rooms/{code}/hand")] HttpRequestData req, string code)
    {
        var participant = await Authenticate(req, code);
        if (participant is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        var tiles = JsonSerializer.Deserialize<IReadOnlyList<TileDto>>(Text(participant, "HandJson") ?? "[]", JsonOptions) ?? Array.Empty<TileDto>();
        return await Json(req, HttpStatusCode.OK, new PrivateHandDto(tiles, participant.GetBoolean("HandGranted") == true));
    }

    [Function("GameAction")]
    public async Task<HttpResponseData> GameAction([HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/actions")] HttpRequestData req, string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var participant = await Authenticate(req, code);
        if (participant is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(participant, "Role") != "player") return Error(req, HttpStatusCode.Forbidden, "forbidden");
        room = await ExpireTurnIfNeeded(code, room);
        var input = await JsonSerializer.DeserializeAsync<GameActionRequest>(req.Body, JsonOptions) ?? new();
        if (input.Type is not ("end_turn" or "validate_turn") || input.Payload.ValueKind != JsonValueKind.Object) return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (input.Type == "end_turn" && input.Payload.TryGetProperty("emptyTurn", out var emptyTurn) && emptyTurn.ValueKind == JsonValueKind.True)
        {
            var emptyTurnCurrentId = Text(room, "CurrentTurnParticipantId");
            var emptyTurnPlayers = new List<TableEntity>();
            await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant() && x.GetString("Role") == "player")) emptyTurnPlayers.Add(player);
            if (string.IsNullOrWhiteSpace(emptyTurnCurrentId) && emptyTurnPlayers.Count == 1) emptyTurnCurrentId = emptyTurnPlayers[0].RowKey;
            if (emptyTurnCurrentId != participant.RowKey) return Error(req, HttpStatusCode.Conflict, "not_your_turn");
            var emptyTurnData = JsonSerializer.SerializeToElement(new { reason = "empty_turn", points = 0, tiles = Array.Empty<object>() }, JsonOptions);
            await AppendHistory(code, room, "empty_turn", Text(room, "GameKey") ?? "scrabble", Text(room, "GameId") ?? "temporary", participant.RowKey, Text(participant, "DisplayName"), emptyTurnData);
            room = (await rooms.GetEntityAsync<TableEntity>("room", code.ToUpperInvariant())).Value;
            var nextPlayers = emptyTurnPlayers.OrderBy(p => p.GetDateTimeOffset("JoinedAt") ?? DateTimeOffset.MaxValue).ToList();
            var emptyTurnIndex = nextPlayers.FindIndex(p => p.RowKey == participant.RowKey);
            room["CurrentTurnParticipantId"] = nextPlayers.Count == 0 ? "" : nextPlayers[(emptyTurnIndex + 1 + nextPlayers.Count) % nextPlayers.Count].RowKey;
            SetTurnDeadline(room, DateTimeOffset.UtcNow);
            room["Version"] = Version(room) + 1;
            room["LastActivityAt"] = DateTimeOffset.UtcNow;
            await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace);
            await PublishSignal(code, Version(room));
            return await Json(req, HttpStatusCode.OK, await State(code, room));
        }
        var submittedWords = new List<(string Word, JsonElement Tiles)>();
        if (!input.Payload.TryGetProperty("words", out var wordsValue) || wordsValue.ValueKind != JsonValueKind.Array)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        foreach (var wordValue in wordsValue.EnumerateArray())
        {
            if (wordValue.ValueKind != JsonValueKind.Object || !wordValue.TryGetProperty("word", out var nestedWord) || string.IsNullOrWhiteSpace(nestedWord.GetString()) || !wordValue.TryGetProperty("tiles", out var nestedTilesValue) || nestedTilesValue.ValueKind != JsonValueKind.Array) return Error(req, HttpStatusCode.BadRequest, "invalid_request");
            submittedWords.Add((nestedWord.GetString()!.Trim(), nestedTilesValue.Clone()));
        }
        if (submittedWords.Count == 0) return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (submittedWords.Any(item => item.Word.Length > 200)) return Error(req, HttpStatusCode.BadRequest, "payload_too_large");
        if (submittedWords.Any(item => !ValidKlingonWordForm(item.Word))) return Error(req, HttpStatusCode.BadRequest, "invalid_word_form");
        if (!RuleCode.TryDecode(StoredRulesCode(room), out var activeRules)) return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        if (!input.Payload.TryGetProperty("tiles", out var submittedTileList) || submittedTileList.ValueKind != JsonValueKind.Array) return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var tiles = submittedTileList.Clone();
        var turnHistory = await ReadHistory(code);
        if (submittedWords.Count > 1 && !RuleCode.Options(activeRules).AllowMultipleWords) return Error(req, HttpStatusCode.BadRequest, "multiple_words_not_allowed");
        if (!TilesConnectToHistory(tiles, turnHistory, Text(room, "StarterJson"))) return Error(req, HttpStatusCode.BadRequest, "word_must_connect");
        var dictionaries = submittedWords.Select(item => KlingonDictionary.Lookup(item.Word)).ToArray();
        var refillHand = RuleCode.Options(activeRules).RefillHand;
        var tileSetForTurn = GameRuleCatalog.Resolve(activeRules);
        if (tileSetForTurn is null) return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        var points = input.Payload.TryGetProperty("points", out var suppliedPoints) && suppliedPoints.TryGetInt32(out var suppliedValue) ? suppliedValue : CalculateMovePoints(tiles);
        var data = JsonSerializer.SerializeToElement(new { word = string.Join(" ", submittedWords.Select(item => item.Word)), words = submittedWords.Select(item => new { word = item.Word, tiles = item.Tiles }), points, tiles, dictionary = dictionaries.Length == 1 ? dictionaries[0] : null, dictionaries }, JsonOptions);
        var currentTurnId = Text(room, "CurrentTurnParticipantId");
        if (input.Type == "validate_turn")
        {
            var validationPlayers = new List<TableEntity>();
            await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant() && x.GetString("Role") == "player")) validationPlayers.Add(player);
            if (string.IsNullOrWhiteSpace(currentTurnId) && validationPlayers.Count == 1) currentTurnId = validationPlayers[0].RowKey;
            else if (!string.IsNullOrWhiteSpace(currentTurnId) && validationPlayers.Count == 1 && validationPlayers[0].RowKey != currentTurnId) currentTurnId = validationPlayers[0].RowKey;
            if (currentTurnId != participant.RowKey) return Error(req, HttpStatusCode.Conflict, "not_your_turn");
            return await Json(req, HttpStatusCode.OK, new { valid = true, word = data.GetProperty("word"), words = data.GetProperty("words"), points = data.GetProperty("points"), dictionaries });
        }
        if (string.IsNullOrWhiteSpace(currentTurnId))
        {
            var onlyPlayers = new List<TableEntity>();
            await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant() && x.GetString("Role") == "player")) onlyPlayers.Add(player);
            if (onlyPlayers.Count == 1) room["CurrentTurnParticipantId"] = onlyPlayers[0].RowKey;
        }
        else
        {
            var currentPlayers = new List<TableEntity>();
            await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant() && x.GetString("Role") == "player")) currentPlayers.Add(player);
            if (currentPlayers.Count == 1 && currentPlayers[0].RowKey != currentTurnId) room["CurrentTurnParticipantId"] = currentPlayers[0].RowKey;
        }
        if (Text(room, "CurrentTurnParticipantId") != participant.RowKey) return Error(req, HttpStatusCode.Conflict, "not_your_turn");
        var history = await AppendHistory(code, room, "word", Text(room, "GameKey") ?? "scrabble", Text(room, "GameId") ?? "temporary", participant.RowKey, Text(participant, "DisplayName"), data);
        room = (await rooms.GetEntityAsync<TableEntity>("room", code.ToUpperInvariant())).Value;
        var handTiles = JsonSerializer.Deserialize<List<TileDto>>(Text(participant, "HandJson") ?? "[]", JsonOptions) ?? new();
        var consumedConsonants = tiles.EnumerateArray().Select(tile => tile.TryGetProperty("consonant", out var consonant) ? consonant.GetString() : null).Where(value => !string.IsNullOrWhiteSpace(value)).ToList();
        foreach (var consonant in consumedConsonants)
        {
            var handIndex = handTiles.FindIndex(tile => tile.Consonant == consonant);
            if (handIndex >= 0) handTiles.RemoveAt(handIndex);
        }
        var bagTiles = JsonSerializer.Deserialize<List<string>>(Text(room, "BagJson") ?? "[]", JsonOptions) ?? new();
        if (refillHand) handTiles.AddRange(DrawHand(bagTiles, tileSetForTurn.HandSize - handTiles.Count));
        participant["HandJson"] = JsonSerializer.Serialize(handTiles, JsonOptions);
        await participants.UpdateEntityAsync(participant, participant.ETag, TableUpdateMode.Replace);
        room["BagJson"] = JsonSerializer.Serialize(bagTiles, JsonOptions);
        var turnPlayers = new List<TableEntity>();
        await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant() && x.GetString("Role") == "player")) turnPlayers.Add(player);
        var ordered = turnPlayers.OrderBy(p => p.GetDateTimeOffset("JoinedAt") ?? DateTimeOffset.MaxValue).ToList();
        var currentIndex = ordered.FindIndex(p => p.RowKey == participant.RowKey);
        room["CurrentTurnParticipantId"] = ordered.Count == 0 ? "" : ordered[(currentIndex + 1 + ordered.Count) % ordered.Count].RowKey;
        SetTurnDeadline(room, DateTimeOffset.UtcNow);
        room["Version"] = Version(room) + 1;
        room["LastActivityAt"] = DateTimeOffset.UtcNow;
        await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace);
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    [Function("GetState")]
    public async Task<HttpResponseData> GetState([HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "rooms/{code}/state")] HttpRequestData req, string code)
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
    public async Task<HttpResponseData> Heartbeat([HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/heartbeat")] HttpRequestData req, string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var participant = await Authenticate(req, code);
        if (participant is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        room = await ExpireTurnIfNeeded(code, room);
        await Touch(participant);
        return await Json(req, HttpStatusCode.OK, new HeartbeatDto(Version(room), Lifecycle(room), GameStatus(room), Text(room, "GameId"), Text(room, "GameKey"), ApiVersion, BackendVersion, room.GetInt64("CommentSequence") ?? 0, room.GetInt64("HistorySequence") ?? 0));
    }

    [Function("LeaveRoom")]
    public async Task<HttpResponseData> Leave([HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/leave")] HttpRequestData req, string code)
    {
        var participant = await Authenticate(req, code);
        if (participant is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        var existingRoom = await FindRoom(code);
        if (existingRoom is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var wasLeader = Text(existingRoom, "OwnerParticipantId") == participant.RowKey;
        var wasTurn = Text(existingRoom, "CurrentTurnParticipantId") == participant.RowKey;
        await ReleaseName(participant);
        try
        {
            await participants.DeleteEntityAsync(participant.PartitionKey, participant.RowKey, participant.ETag);
        }
        catch (RequestFailedException ex) when (ex.Status is 404 or 412)
        {
            // A concurrent heartbeat or leave may have changed/deleted the entity already.
        }
        var room = wasLeader ? await SetLeader(code, await NextLeader(code)) : await BumpRoom(code);
        if (wasTurn)
        {
            var nextPlayers = new List<TableEntity>();
            await foreach (var candidate in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant() && x.GetString("Role") == "player")) nextPlayers.Add(candidate);
            room["CurrentTurnParticipantId"] = nextPlayers.OrderBy(p => p.GetDateTimeOffset("JoinedAt") ?? DateTimeOffset.MaxValue).FirstOrDefault()?.RowKey ?? "";
            SetTurnDeadline(room, DateTimeOffset.UtcNow);
            room["Version"] = Version(room) + 1;
            await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace);
        }
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, new { ok = true });
    }

    [Function("Roll")]
    public async Task<HttpResponseData> Roll([HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/roll")] HttpRequestData req, string code)
    {
        var roomCheck = await FindRoom(code);
        if (roomCheck is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var participant = await Authenticate(req, code);
        if (participant is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(participant, "Role") != "player") return Error(req, HttpStatusCode.Forbidden, "forbidden");
        if (Lifecycle(roomCheck) is "expired" or "deleted") return Error(req, HttpStatusCode.Gone, "room_expired");
        await Touch(participant);
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var room = (await rooms.GetEntityAsync<TableEntity>("room", code.ToUpperInvariant())).Value;
            room["Version"] = Version(room) + 1;
            var roll = Random.Shared.Next(1, 7);
            room["LastRoll"] = roll;
            room["LastRoller"] = Text(participant, "DisplayName");
            room["LastActivityAt"] = DateTimeOffset.UtcNow;
            try
            {
                await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace);
                room = (await rooms.GetEntityAsync<TableEntity>("room", code.ToUpperInvariant())).Value;
                var history = await AppendHistory(code, room, "roll", Text(room, "GameKey") ?? "temporary", Text(room, "GameId") ?? "temporary", participant.RowKey, Text(participant, "DisplayName"), JsonSerializer.SerializeToElement(new { move = (room.GetInt64("HistorySequence") ?? 0) + 1, value = roll }));
                room = (await rooms.GetEntityAsync<TableEntity>("room", code.ToUpperInvariant())).Value;
                if (history is null) await PublishSignal(code, Version(room));
                return await Json(req, HttpStatusCode.OK, await State(code, room));
            }
            catch (RequestFailedException ex) when (ex.Status == 412) { }
        }
        return Error(req, HttpStatusCode.Conflict, "version_conflict");
    }

    private async Task<HttpResponseData> CreateOrJoin(HttpRequestData req, string? code)
    {
        var input = await JsonSerializer.DeserializeAsync<CreateRoomRequest>(req.Body, JsonOptions) ?? new();
        var rulesCode = string.IsNullOrWhiteSpace(input.RulesCode) ? RuleCode.Default : input.RulesCode.Trim();
        if (code is null && (!RuleCode.TryDecode(rulesCode, out var decodedRules) || GameRuleCatalog.Resolve(decodedRules) is null)) return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        var initialTurnTimeLimitMinutes = code is null && RuleCode.TryDecode(rulesCode, out var initialRules) && RuleCode.Options(initialRules).TurnTimeLimitEnabled ? 1 : 0;
        var profile = input.Profile ?? new ParticipantProfile(input.DisplayName);
        if (string.IsNullOrWhiteSpace(profile.Name)) return Error(req, HttpStatusCode.BadRequest, "display_name_required");
        if (profile.Name.Trim().Length > 30) return Error(req, HttpStatusCode.BadRequest, "display_name_too_long");
        if (!ValidProfile(profile) || input.Role is not ("player" or "spectator")) return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (code is null)
        {
            if (input.Role != "player") return Error(req, HttpStatusCode.BadRequest, "spectator_requires_existing_room");
            code = await NewCode();
            var id = Guid.NewGuid().ToString("N");
            var roomName = string.IsNullOrWhiteSpace(input.RoomName) ? $"Raum {code}" : input.RoomName.Trim();
            if (!ValidRoomName(roomName)) return Error(req, HttpStatusCode.BadRequest, "invalid_request");
            if (await RoomNameInUse(roomName)) return Error(req, HttpStatusCode.Conflict, "room_name_taken");
            if (await IsBlockedName(profile.Name, profile.Avatar?.ManagedId)) return Error(req, HttpStatusCode.Conflict, "name_blocked");
            if (!await ReserveName(profile, code, id)) return Error(req, HttpStatusCode.Conflict, "name_taken");
            await rooms.AddEntityAsync(new TableEntity("room", code) { ["Version"] = 1L, ["RoomName"] = roomName, ["PlayerSlots"] = 6, ["RoomLifecycle"] = "open", ["GameStatus"] = "waiting", ["RoundStarted"] = false, ["RulesCode"] = rulesCode, ["TurnTimeLimitSeconds"] = initialTurnTimeLimitMinutes * 60, ["CreatedAt"] = DateTimeOffset.UtcNow, ["LastActivityAt"] = DateTimeOffset.UtcNow, ["OwnerParticipantId"] = id });
            var token = await AddParticipant(code, id, profile, input.Role);
            await PublishSignal(code, 1);
            return await Json(req, HttpStatusCode.OK, new SessionDto(code, id, token, await State(code, (await rooms.GetEntityAsync<TableEntity>("room", code)).Value), ApiVersion, BackendVersion));
        }
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        if (Lifecycle(room) is "expired" or "deleted") return Error(req, HttpStatusCode.Gone, "room_expired");
        var participantId = Guid.NewGuid().ToString("N");
        if (await IsBlockedName(profile.Name, profile.Avatar?.ManagedId)) return Error(req, HttpStatusCode.Conflict, "name_blocked");
        if (!await ReserveName(profile, code, participantId)) return Error(req, HttpStatusCode.Conflict, "name_taken");
        if (input.Role == "player" && (await Counts(code)).players >= PlayerSlots(room)) return Error(req, HttpStatusCode.Conflict, "player_slots_full");
        var sessionToken = await AddParticipant(code, participantId, profile, input.Role);
        room = await BumpRoom(code);
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, new SessionDto(code, participantId, sessionToken, await State(code, room), ApiVersion, BackendVersion));
    }

    private async Task<string> AddParticipant(string code, string id, ParticipantProfile profile, string role)
    {
        var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        await participants.AddEntityAsync(new TableEntity(code, id) { ["DisplayName"] = profile.Name.Trim(), ["Role"] = role, ["ProfileJson"] = JsonSerializer.Serialize(profile, JsonOptions), ["SessionTokenHash"] = Hash(token), ["JoinedAt"] = DateTimeOffset.UtcNow, ["LastSeen"] = DateTimeOffset.UtcNow });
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
            if (Text(participant, "Role") == "player" && DateTimeOffset.UtcNow - (participant.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue) < OnlineWindow)
                candidates.Add(participant);
        }
        return candidates.OrderBy(p => p.GetDateTimeOffset("JoinedAt") ?? DateTimeOffset.MaxValue).Select(p => p.RowKey).FirstOrDefault();
    }

    private static List<string> CreateBag(TileSetDefinition tileSet) => tileSet.Counts.SelectMany(item => Enumerable.Repeat(item.Key, item.Value)).ToList();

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

    private async Task<TableEntity?> Authenticate(HttpRequestData req, string code)
    {
        if (!req.Headers.TryGetValues("Authorization", out var values)) return null;
        var header = values.FirstOrDefault() ?? "";
        if (!header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)) return null;
        var hash = Hash(header[7..].Trim());
        await foreach (var p in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant() && x.GetString("SessionTokenHash") == hash)) return p;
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
                    HttpHeaders = new BlobHttpHeaders { ContentType = "text/plain; charset=utf-8", CacheControl = "no-store" }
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
                        HttpHeaders = new BlobHttpHeaders { ContentType = "text/plain; charset=utf-8", CacheControl = "no-store" }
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

    private static int TurnTimeLimitSeconds(TableEntity room) => room.TryGetValue("TurnTimeLimitSeconds", out var value) && value is int seconds ? Math.Max(0, seconds) : 0;

    private static void SetTurnDeadline(TableEntity room, DateTimeOffset now)
    {
        var limit = TurnTimeLimitSeconds(room);
        if (limit > 0 && !string.IsNullOrWhiteSpace(Text(room, "CurrentTurnParticipantId"))) room["TurnDeadline"] = now.AddSeconds(limit);
        else room.Remove("TurnDeadline");
    }

    private async Task<TableEntity> ExpireTurnIfNeeded(string code, TableEntity room)
    {
        var deadline = room.GetDateTimeOffset("TurnDeadline");
        var currentId = Text(room, "CurrentTurnParticipantId");
        if (TurnTimeLimitSeconds(room) <= 0 || deadline is null || deadline > DateTimeOffset.UtcNow || string.IsNullOrWhiteSpace(currentId)) return room;
        var players = new List<TableEntity>();
        await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant() && x.GetString("Role") == "player")) players.Add(player);
        var ordered = players.OrderBy(p => p.GetDateTimeOffset("JoinedAt") ?? DateTimeOffset.MaxValue).ToList();
        var currentIndex = ordered.FindIndex(p => p.RowKey == currentId);
        if (currentIndex < 0 || ordered.Count == 0) return room;
        var next = ordered[(currentIndex + 1) % ordered.Count];
        room["CurrentTurnParticipantId"] = next.RowKey;
        SetTurnDeadline(room, DateTimeOffset.UtcNow);
        var data = JsonSerializer.SerializeToElement(new { reason = "time_expired", skippedParticipantId = currentId, timeLimitSeconds = TurnTimeLimitSeconds(room) }, JsonOptions);
        await AppendHistory(code, room, "timeout", Text(room, "GameKey") ?? "scrabble", Text(room, "GameId") ?? "temporary", currentId, Text(ordered[currentIndex], "DisplayName"), data);
        return room;
    }

    private async Task<RoomStateDto> State(string code, TableEntity room)
    {
        var list = new List<ParticipantDto>();
        await foreach (var p in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()))
        {
            var profile = JsonSerializer.Deserialize<ParticipantProfile>(Text(p, "ProfileJson") ?? "{}", JsonOptions);
            var seen = p.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue;
            list.Add(new(p.RowKey, Text(p, "DisplayName") ?? "", Text(p, "Role") ?? "player", DateTimeOffset.UtcNow - seen < OnlineWindow, Text(room, "OwnerParticipantId") == p.RowKey, profile));
        }
        var lastRoll = room.TryGetValue("LastRoll", out var value) ? value switch { int i => i, long l => (int)l, _ => (int?)null } : null;
        JsonElement? starter = null;
        var starterJson = Text(room, "StarterJson");
        if (!string.IsNullOrWhiteSpace(starterJson)) using (var document = JsonDocument.Parse(starterJson)) starter = document.RootElement.Clone();
        return new(code, Text(room, "RoomName") ?? $"Raum {code}", Version(room), lastRoll, Text(room, "LastRoller"), list, Lifecycle(room), GameStatus(room), Text(room, "GameId"), Text(room, "GameKey"), await ReadComments(code), await ReadHistory(code), Text(room, "CurrentTurnParticipantId"), starter, StoredRulesCode(room), TurnTimeLimitSeconds(room), room.GetDateTimeOffset("TurnDeadline"), room.GetDateTimeOffset("StartedAt"), RemainingTiles(room));
    }

    private static int? RemainingTiles(TableEntity room)
    {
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

    private async Task<IReadOnlyList<HistoryEventDto>> ReadHistory(string code)
    {
        if (history is null) return Array.Empty<HistoryEventDto>();
        var result = new List<HistoryEventDto>();
        await foreach (var blob in history.GetBlobsAsync(prefix: $"{code.ToUpperInvariant()}/"))
        {
            try
            {
                var response = await history.GetBlobClient(blob.Name).DownloadContentAsync();
                var entry = response.Value.Content.ToObjectFromJson<HistoryEventDto>(JsonOptions);
                if (entry is not null) result.Add(entry);
            }
            catch (RequestFailedException) { }
        }
        return result.OrderBy(item => item.Sequence).TakeLast(200).ToArray();
    }

    private static bool TilesConnectToHistory(JsonElement tiles, IReadOnlyList<HistoryEventDto> history, string? starterJson = null)
    {
        if (tiles.ValueKind != JsonValueKind.Array) return true;
        var existing = new HashSet<string>(history.SelectMany(entry => entry.Data.TryGetProperty("tiles", out var entryTiles) && entryTiles.ValueKind == JsonValueKind.Array ? entryTiles.EnumerateArray().Select(tile => $"{tile.GetProperty("row").GetInt32()}:{tile.GetProperty("column").GetInt32()}") : Array.Empty<string>()));
        if (!string.IsNullOrWhiteSpace(starterJson))
        {
            using var starterDocument = JsonDocument.Parse(starterJson);
            if (starterDocument.RootElement.TryGetProperty("tiles", out var starterTiles) && starterTiles.ValueKind == JsonValueKind.Array)
                foreach (var tile in starterTiles.EnumerateArray()) existing.Add($"{tile.GetProperty("row").GetInt32()}:{tile.GetProperty("column").GetInt32()}");
        }
        if (existing.Count == 0) return true;
        return tiles.EnumerateArray().Any(tile =>
        {
            var row = tile.GetProperty("row").GetInt32();
            var column = tile.GetProperty("column").GetInt32();
            return existing.Contains($"{row - 1}:{column}") || existing.Contains($"{row + 1}:{column}") || existing.Contains($"{row}:{column - 1}") || existing.Contains($"{row}:{column + 1}");
        });
    }

    private static bool ValidKlingonWordForm(string word)
    {
        if (string.IsNullOrWhiteSpace(word)) return false;
        if (word.Length == 2) return KlingonDictionary.Lookup(word).Known;
        if (word is "qIrq" or "pIqarD") return true;
        if (word.Length < 3 || Regex.IsMatch(word, "[ou]w", RegexOptions.CultureInvariant)) return false;
        const string consonant = "(?:tlh|ng|gh|ch|b|D|H|j|l|m|n|p|q|Q|r|S|t|v|w|y|')";
        return Regex.IsMatch(word, $"^(?:{consonant}(?:a|e|I|o|u)(?:(?:rgh|w'|y')|{consonant})?)+$", RegexOptions.CultureInvariant);
    }

    private static JsonElement? StarterTiles(string word)
    {
        var consonants = new[] { "tlh", "ng", "gh", "ch", "b", "D", "H", "j", "l", "m", "n", "p", "q", "Q", "r", "S", "t", "v", "w", "y", "'" };
        var vowels = new[] { "a", "e", "I", "o", "u" };
        var tiles = new List<object>();
        for (var position = 0; position < word.Length;)
        {
            var consonant = consonants.FirstOrDefault(value => word[position..].StartsWith(value, StringComparison.Ordinal));
            if (consonant is not null)
            {
                tiles.Add(new { row = 0, column = 11, consonant, face = consonant, points = TilePoints.GetValueOrDefault(consonant) });
                position += consonant.Length;
                continue;
            }
            var vowel = vowels.FirstOrDefault(value => word[position..].StartsWith(value, StringComparison.Ordinal));
            if (vowel is null) return null;
            tiles.Add(new { row = 0, column = 11, consonant = "n", face = vowel, points = 0 });
            position += vowel.Length;
        }
        var start = (12 - tiles.Count) / 2;
        var positioned = tiles.Select((tile, index) =>
        {
            var json = JsonSerializer.SerializeToElement(tile, JsonOptions);
            using var document = JsonDocument.Parse(json.GetRawText());
            var values = document.RootElement.EnumerateObject().ToDictionary(property => property.Name, property => property.Value.Clone());
            values["row"] = JsonSerializer.SerializeToElement(start + index);
            return (object)values;
        });
        return JsonSerializer.SerializeToElement(positioned, JsonOptions);
    }

    private static int CalculateMovePoints(JsonElement tiles, bool countExistingTiles = false, IReadOnlyDictionary<string, int>? boardMultipliers = null)
    {
        if (tiles.ValueKind != JsonValueKind.Array) return 0;
        var vowels = new[] { "a", "e", "I", "o", "u" };
        var total = 0;
        foreach (var tile in tiles.EnumerateArray())
        {
            var consonant = tile.TryGetProperty("consonant", out var consonantValue) ? consonantValue.GetString() : null;
            var face = tile.TryGetProperty("face", out var faceValue) ? faceValue.GetString() : null;
            if (string.IsNullOrWhiteSpace(consonant) || vowels.Contains(face, StringComparer.Ordinal)) continue;
            var value = TilePoints.TryGetValue(consonant, out var points) ? points : 0;
            var position = tile.TryGetProperty("row", out var row) && tile.TryGetProperty("column", out var column) ? $"{row}:{column}" : "";
            var multiplier = boardMultipliers?.TryGetValue(position, out var configured) == true ? configured : 1;
            total += value * multiplier;
        }
        return total;
    }

    private async Task<HistoryEventDto?> AppendHistory(string code, TableEntity room, string type, string? gameKey, string? gameId, string? actorId, string? displayName, JsonElement data)
    {
        if (history is null) return null;
        var sequence = (room.GetInt64("HistorySequence") ?? 0) + 1;
        room["HistorySequence"] = sequence;
        room["Version"] = Version(room) + 1;
        room["LastActivityAt"] = DateTimeOffset.UtcNow;
        try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
        catch (RequestFailedException ex) when (ex.Status == 412) { return null; }
        var entry = new HistoryEventDto(sequence, type, gameKey, gameId, actorId, displayName, DateTimeOffset.UtcNow, data);
        var gamePath = $"{gameKey ?? "unknown"}/{gameId ?? "unknown"}";
        await history.GetBlobClient($"{code.ToUpperInvariant()}/{gamePath}/{sequence}.json").UploadAsync(BinaryData.FromObjectAsJson(entry, JsonOptions), overwrite: false);
        await PublishSignal(code, Version(room));
        return entry;
    }

    private async Task<(int players, int spectators)> Counts(string code)
    {
        var players = 0;
        var spectators = 0;
        await foreach (var participant in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()))
        {
            var seen = participant.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue;
            if (DateTimeOffset.UtcNow - seen >= OnlineWindow) continue;
            if (Text(participant, "Role") == "player") players++; else spectators++;
        }
        return (players, spectators);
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
                if (DateTimeOffset.UtcNow - seen < OnlineWindow && string.Equals(Text(participant, "DisplayName")?.Trim(), name.Trim(), StringComparison.OrdinalIgnoreCase)) return false;
            }
            var key = NameKey(name);
            var existing = await nameClaims.GetEntityIfExistsAsync<TableEntity>("name", key);
            if (existing.HasValue)
            {
                var claim = existing.Value!;
                var owner = await participants.GetEntityIfExistsAsync<TableEntity>(Text(claim, "RoomCode") ?? "", Text(claim, "ParticipantId") ?? "");
                if (owner.HasValue && DateTimeOffset.UtcNow - (owner.Value!.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue) < OnlineWindow) return false;
                try { await nameClaims.DeleteEntityAsync(claim.PartitionKey, claim.RowKey, claim.ETag); } catch (RequestFailedException ex) when (ex.Status == 404 || ex.Status == 412) { continue; }
            }
            try
            {
                await nameClaims.AddEntityAsync(new TableEntity("name", key) { ["DisplayName"] = name.Trim(), ["RoomCode"] = code.ToUpperInvariant(), ["ParticipantId"] = participantId });
                return true;
            }
            catch (RequestFailedException ex) when (ex.Status == 409) { }
        }
        return false;
    }

    private async Task<bool> IsBlockedName(string name, string? managedId)
    {
        var blocked = await blockedNames.GetEntityIfExistsAsync<TableEntity>("name", NameKey(name));
        if (blocked.HasValue && Text(blocked.Value!, "Active") != "false") return true;
        await foreach (var managed in managedAvatars.QueryAsync<TableEntity>(x => x.PartitionKey == "managed"))
        {
            if (managedId is not null && managed.RowKey == managedId) continue;
            var profile = JsonSerializer.Deserialize<ParticipantProfile>(Text(managed, "ProfileJson") ?? "{}", JsonOptions);
            if (profile is not null && string.Equals(profile.Name.Trim(), name.Trim(), StringComparison.OrdinalIgnoreCase)) return true;
        }
        return false;
    }

    private async Task<bool> RoomNameInUse(string name)
    {
        await foreach (var room in rooms.QueryAsync<TableEntity>(x => x.PartitionKey == "room"))
        {
            if (Lifecycle(room) != "open" || !string.Equals(Text(room, "RoomName")?.Trim(), name.Trim(), StringComparison.OrdinalIgnoreCase)) continue;
            var counts = await Counts(room.RowKey);
            if (counts.players + counts.spectators > 0) return true;
        }
        return false;
    }

    private async Task ReleaseName(TableEntity participant)
    {
        var key = NameKey(Text(participant, "DisplayName") ?? "");
        var claim = await nameClaims.GetEntityIfExistsAsync<TableEntity>("name", key);
        if (claim.HasValue && Text(claim.Value!, "ParticipantId") == participant.RowKey)
        {
            try { await nameClaims.DeleteEntityAsync(claim.Value!.PartitionKey, claim.Value!.RowKey, claim.Value!.ETag); } catch (RequestFailedException ex) when (ex.Status == 404 || ex.Status == 412) { }
        }
    }

    private static bool ValidProfile(ParticipantProfile profile) => profile.Name.Trim().Length is > 0 and <= 30 && profile.Language.Trim().Length is >= 2 and <= 8 && ValidAvatar(profile) && ValidManagedAvatar(profile);
    private static bool ValidAvatar(ParticipantProfile profile)
    {
        var avatar = profile.Avatar;
        if (avatar is null) return true;
        var types = new[] { "none", "initials", "motif", "gravatar", "managed" };
        var fonts = new[] { "normal", "lexend", "piqad" };
        var motifs = new[] { "trefoil", "bop", "fist", "book", "dice", "batleth" };
        var backgrounds = new[] { "steel", "crimson", "gold", "void" };
        var hex = IsHexColor(avatar.InitialsColor);
        return types.Contains(avatar.Type) && fonts.Contains(avatar.Font) && (backgrounds.Contains(avatar.Background) || IsHexColor(avatar.Background)) && hex &&
            (avatar.Type != "initials" || (avatar.Initials?.Length is <= 12 && avatar.Initials is not null)) &&
            (avatar.Type != "motif" || motifs.Contains(avatar.Motif)) &&
            (avatar.Type != "gravatar" || (avatar.GravatarHash?.Length == 64 && avatar.GravatarHash.All(Uri.IsHexDigit)));
    }
    private static bool IsHexColor(string? value) => value is { Length: 7 } && value[0] == '#' && value.Skip(1).All(Uri.IsHexDigit);
    private static bool ValidManagedAvatar(ParticipantProfile profile)
    {
        var avatar = profile.Avatar;
        if (avatar is null || avatar.Type != "managed") return true;
        return !string.IsNullOrWhiteSpace(avatar.ManagedId) && Uri.TryCreate(avatar.Url, UriKind.Absolute, out var url) && url.Scheme == Uri.UriSchemeHttps && CryptographicEquals(avatar.Proof, ManagedProof(profile.Name, avatar.ManagedId!, avatar.Url!));
    }
    private static string ManagedProof(string name, string id, string url) => Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(Environment.GetEnvironmentVariable("AzureWebJobsStorage") ?? "development-only"), Encoding.UTF8.GetBytes($"{name}\n{id}\n{url}")));
    private static bool CryptographicEquals(string? left, string? right) => !string.IsNullOrWhiteSpace(left) && !string.IsNullOrWhiteSpace(right) && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(left), Encoding.UTF8.GetBytes(right));
    private static bool ValidRoomName(string name) => name.Length is > 0 and <= 60;
    private static int PlayerSlots(TableEntity room) => room.TryGetValue("PlayerSlots", out var value) && value is int slots ? slots : 6;
    private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
    private static string NameKey(string name) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(name.Trim().ToUpperInvariant())));
    private static string? Text(TableEntity entity, string key) => entity.TryGetValue(key, out var value) ? value?.ToString() : null;
    private static string StoredRulesCode(TableEntity room) => RuleCode.TryDecode(Text(room, "RulesCode"), out _) ? Text(room, "RulesCode")!.Trim() : RuleCode.Default;
    private static TileSetDefinition? ResolveTileSet(TableEntity room) => RuleCode.TryDecode(StoredRulesCode(room), out var rules) ? GameRuleCatalog.Resolve(rules) : null;
    private static bool IsRoundStarted(TableEntity entity) => entity.TryGetValue("RoundStarted", out var value) && value is bool started && started;
    private static string? ProfileColor(TableEntity participant)
    {
        try { return JsonSerializer.Deserialize<ParticipantProfile>(Text(participant, "ProfileJson") ?? "{}", JsonOptions)?.Color; }
        catch (JsonException) { return null; }
    }
    private static string? QueryValue(Uri url, string key) => url.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries).Select(part => part.Split('=', 2)).Where(parts => parts.Length == 2 && string.Equals(parts[0], key, StringComparison.OrdinalIgnoreCase)).Select(parts => Uri.UnescapeDataString(parts[1].Replace('+', ' '))).FirstOrDefault();
    private static long Version(TableEntity entity) => entity.TryGetValue("Version", out var value) && value is long version ? version : 0;
    private static string Lifecycle(TableEntity entity) => Text(entity, "RoomLifecycle") ?? "open";
    private static string GameStatus(TableEntity entity) => Text(entity, "GameStatus") ?? "waiting";
    private async Task<string> NewCode() { const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; while (true) { var c = string.Concat(Enumerable.Range(0, 6).Select(_ => chars[Random.Shared.Next(chars.Length)])); if (!(await rooms.GetEntityIfExistsAsync<TableEntity>("room", c)).HasValue) return c; } }
    private static HttpResponseData Error(HttpRequestData req, HttpStatusCode status, string code) => Json(req, status, new { error = code }).Result;
    private static Task<HttpResponseData> Json(HttpRequestData req, HttpStatusCode status, object value) { var response = req.CreateResponse(status); response.Headers.Add("Content-Type", "application/json; charset=utf-8"); response.WriteString(JsonSerializer.Serialize(value, JsonOptions)); return Task.FromResult(response); }
}
