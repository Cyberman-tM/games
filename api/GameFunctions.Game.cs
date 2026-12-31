using System.Net;
using System.Text.Json;
using Azure;
using Azure.Data.Tables;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

// Starting, ending and configuring a game.
public sealed partial class GameFunctions
{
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
            if (await ReadInput<RematchRequest>(req) is not { } input)
                return Error(req, HttpStatusCode.BadRequest, "invalid_request");
            if (GameStatus(room) != "ended") return Error(req, HttpStatusCode.Conflict, "game_not_ended");
            if (string.IsNullOrEmpty(input.GameId) || input.GameId != Text(room, "GameId"))
                return Error(req, HttpStatusCode.Conflict, "version_conflict");
            if (NextRules(room) is { } nextRules) StoreRules(room, nextRules);
        }
        else if (IsRoundStarted(room)) return Error(req, HttpStatusCode.Conflict, "round_already_started");
        if (history is null) return Error(req, HttpStatusCode.ServiceUnavailable, "history_unavailable");
        var dice = RoomGameKey(room) == "dice";
        var tileSet = ResolveTileSet(room);
        if (!RuleCode.TryDecode(StoredRulesCode(room), out var startRules)
            || RuleCode.GameKey(startRules) != RoomGameKey(room))
            return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        var options = RuleCode.Options(startRules);
        if (options.ScoreTargetProfile == 6 && ScoreTargetPoints(room) is null)
            return Error(req, HttpStatusCode.BadRequest, "score_target_required");
        if ((options.TotalTimeProfile == 7 && TotalTimeLimitSeconds(room) is null) ||
            (options.RoundCountProfile == 6 && RoundLimit(room) is null))
            return Error(req, HttpStatusCode.BadRequest, "game_limit_required");
        var players = new List<TableEntity>();
        await foreach (var participant in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()
            && x.GetString("Role") == "player"))
            players.Add(participant);
        var ordered = PlayersInTurnOrder(room, ActivePlayers(players));
        if (players.Any(player => IsNpc(player) && !CanNpcPlay(room, player)))
            return Error(req, HttpStatusCode.Conflict, "npc_game_unsupported");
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
            StartDiceLeg(
                room,
                PlayersInTurnOrder(room, players).Select(player => player.RowKey).ToArray(),
                ordered.Select(player => player.RowKey).ToArray());
        else if (RoomGameKey(room) == "boggle") StartBoggleLeg(room);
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
        room["GameBeganAt"] = startedAt; // Unlike StartedAt, it does not move with the pauses between two legs.
        room["LastActivityAt"] = startedAt;
        SetTurnDeadline(room, startedAt);
        var startComment = GameEventComment(room, new HistoryEventDto(
            0,
            "game_start",
            RoomGameKey(room),
            Text(room, "GameId"),
            SystemParticipant.Id,
            SystemParticipant.DisplayName,
            startedAt,
            JsonSerializer.SerializeToElement(new { }, JsonOptions)));
        var starterJson = Text(room, "StarterJson");
        if (RoomGame(room).HasStarterTile && !string.IsNullOrWhiteSpace(starterJson))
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
                starterData,
                comment: startComment) is null)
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
            await SaveComment(code, startComment);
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
        if (history is null) return Error(req, HttpStatusCode.ServiceUnavailable, "history_unavailable");
        room = await ExpireTurnIfNeeded(code, room);
        if (GameStatus(room) == "ended") return await Json(req, HttpStatusCode.OK, await State(code, room));
        if (ScrabbleTimeExpired(room, DateTimeOffset.UtcNow))
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        if (RoomGameKey(room) == "boggle" && !DiceLegFinished(room))
        {
            if (!KlingonDictionary.IsAvailable)
                return Error(req, HttpStatusCode.ServiceUnavailable, "dictionary_unavailable");
            return await FinishBoggleLeg(code, room, current)
                ? await Json(req, HttpStatusCode.OK, await State(code, room))
                : Error(req, HttpStatusCode.Conflict, "version_conflict");
        }
        var end = RoomGameKey(room) == "scrabble" ? EndScrabbleGame(room, "manual") : EndDiceGame(room, "manual");
        if (await AppendHistory(
            code,
            room,
            end.Type,
            RoomGameKey(room),
            Text(room, "GameId") ?? "temporary",
            current.RowKey,
            Text(current, "DisplayName"),
            end.Data) is null)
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
        if (!RoomGame(room).HasStarterTile) return Error(req, HttpStatusCode.Conflict, "game_not_ready");
        if (GameStatus(room) == "active" || (GameStatus(room) == "waiting" && IsRoundStarted(room)))
            return Error(req, HttpStatusCode.Conflict, "starter_already_set");
        if (await ReadInput<StarterRequest>(req) is not { } input)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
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
        if (await ReadInput<RulesCodeRequest>(req) is not { } input)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (input.TurnTimeLimitMinutes is < 0 or > 60 || input.ScoreTargetPoints is <= 0 ||
            input.TotalTimeLimitMinutes is < 1 or > 1440 || input.RoundLimit is <= 0)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var rulesCode = RuleCode.WithoutSeparators(input.RulesCode) ?? "";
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
            RuleCode.TotalTimeLimitMinutes(decodedRules, input.TotalTimeLimitMinutes) * 60,
            RuleCode.RoundLimit(decodedRules, input.RoundLimit));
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
        if (await ReadInput<GameSelectionRequest>(req) is not { } input)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (GameCatalog.Find(input.GameKey) is not { } game)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (game.Key == RoomGameKey(room)) return await Json(req, HttpStatusCode.OK, await State(code, room));
        if (GameStatus(room) == "active" || (IsRoundStarted(room) && GameStatus(room) == "waiting"))
            return Error(req, HttpStatusCode.Conflict, "game_switch_unavailable");
        room["GameKey"] = game.Key;
        ResetGame(room);
        room["GameStatus"] = "waiting";
        room["RoundStarted"] = false;
        room["RulesCode"] = game.DefaultRulesCode;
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
                     "DiceLeg", "DiceLegOpenerId", "DiceLegFinishedAt", "ScoreTargetReached", "AllPassCount",
                     "RedealSequence", "ScrabbleRound", "NextRulesJson", "LastEventsJson", "BoggleDiceJson",
                     "BoggleEndIdsJson", "BoggleEndedEarly", "GameBeganAt", "DeparturesJson", "HintTurn", "HintUsedAt" })
            room.Remove(field);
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
        var positions = ReadPlayerOrder(room)
            .Select((id, index) => (id, index))
            .ToDictionary(item => item.id, item => item.index, StringComparer.Ordinal);
        return players.OrderBy(player => positions.GetValueOrDefault(player.RowKey, int.MaxValue))
            .ThenBy(player => player.GetDateTimeOffset("JoinedAt") ?? DateTimeOffset.MaxValue)
            .ThenBy(player => player.RowKey, StringComparer.Ordinal).ToList();
    }

    private static string[] ReadPlayerOrder(TableEntity room) =>
        JsonSerializer.Deserialize<string[]>(Text(room, "PlayerOrderJson") ?? "[]", JsonOptions) ?? [];

    private static void RemoveFromPlayerOrder(TableEntity room, string playerId)
    {
        var order = ReadPlayerOrder(room);
        if (order.Contains(playerId))
            room["PlayerOrderJson"] = JsonSerializer.Serialize(order.Where(id => id != playerId), JsonOptions);
    }

    private static readonly string[] Consonants =
    [
        "tlh", "ng", "gh", "ch", "b", "D", "H", "j", "l", "m", "n", "p", "q", "Q", "r", "S", "t", "v", "w", "y", "'"
    ];
    private static readonly string[] Vowels = ["a", "e", "I", "o", "u"];

    // The letters of a word, for example tlh, I, ng, a, n. Null if it contains anything else.
    private static List<string>? SplitLetters(string word)
    {
        var letters = new List<string>();
        for (var position = 0; position < word.Length;)
        {
            // "ngh" is n and gh, because there is no letter h.
            var letter = word[position..].StartsWith("ngh", StringComparison.Ordinal)
                ? "n"
                : Consonants.Concat(Vowels)
                    .FirstOrDefault(value => word[position..].StartsWith(value, StringComparison.Ordinal));
            if (letter is null) return null;
            letters.Add(letter);
            position += letter.Length;
        }
        return letters;
    }

    private static JsonElement? StarterTiles(string word)
    {
        if (SplitLetters(word) is not { } letters) return null;
        var tiles = letters.Select(letter => new
        {
            row = 0,
            column = 11,
            consonant = Vowels.Contains(letter) ? "n" : letter,
            face = letter,
            points = TilePoints.GetValueOrDefault(letter)
        }).ToList();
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

    private static string StoredRulesCode(TableEntity room)
        => RuleCode.TryDecode(Text(room, "RulesCode"), out _) ? Text(room, "RulesCode")!.Trim() : RuleCode.Default;

    private static string RoomGameKey(TableEntity room) => Text(room, "GameKey") ?? "scrabble";

    private static GameDefinition RoomGame(TableEntity room) =>
        GameCatalog.Find(RoomGameKey(room)) ?? GameCatalog.Scrabble;

    private static TileSetDefinition? ResolveTileSet(TableEntity room)
        => RuleCode.TryDecode(StoredRulesCode(room), out var rules) ? GameRuleCatalog.Resolve(rules) : null;

    private static bool IsRoundStarted(TableEntity entity)
        => entity.TryGetValue("RoundStarted", out var value) && value is bool started && started;

    private static string GameStatus(TableEntity entity) => Text(entity, "GameStatus") ?? "waiting";
}
