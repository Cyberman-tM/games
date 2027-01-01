using System.Net;
using System.Text.Json;
using Azure;
using Azure.Data.Tables;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

// Boggle: everyone looks for words in the same nine dice at the same time.
// The words are stored with the player and not in the room. So players do not block each other when they send words
// at the same time, and nothing that shows the room can give away what the others have found.
public sealed partial class GameFunctions
{
    private const int BoggleDiceCount = 9;
    private const int BoggleColumns = 3;
    private const int MaxBoggleWords = 300;
    // Longer than any real word. It keeps the search for the dice short.
    private const int MaxBoggleLetters = 40;
    private const int MaxMissedWords = 10;
    // The browsers send their last words when the time is up. The server waits a little longer than it accepts them,
    // so that a request that is still running does not miss the evaluation.
    private static readonly TimeSpan BoggleLastWords = TimeSpan.FromSeconds(2);
    private static readonly TimeSpan BoggleEvaluation = TimeSpan.FromSeconds(3);
    // When everyone wants to end the leg, the browsers need a moment to notice it and to send their last words.
    private static readonly TimeSpan BoggleEarlyEnd = TimeSpan.FromSeconds(2);

    private sealed record BogglePlayer(string Id, string Name, IReadOnlyList<string> Words);

    // Players: positions in the list of scores, because the ids would make the event too long.
    private sealed record BoggleWord(string Word, int Points, bool Valid, int[] Players);

    private sealed record BoggleScore(string ParticipantId, string DisplayName, int Points, int Words);

    private sealed record MissedWord(string Word, int Points);

    private static List<TileDto> ReadBoggleDice(TableEntity room) =>
        JsonSerializer.Deserialize<List<TileDto>>(Text(room, "BoggleDiceJson") ?? "[]", JsonOptions) ?? [];

    private static void StartBoggleLeg(TableEntity room)
    {
        var diceIds = Dice.Value.Dice.Keys.ToArray();
        Random.Shared.Shuffle(diceIds);
        room["BoggleDiceJson"] = JsonSerializer.Serialize(
            diceIds.Take(BoggleDiceCount).Select(RollNormalDie),
            JsonOptions);
        room["DiceLeg"] = (room.GetInt32("DiceLeg") ?? 0) + 1;
        room.Remove("CurrentTurnParticipantId");
        room.Remove("BoggleEndIdsJson");
        room.Remove("BoggleEndedEarly");
        SetTurnDeadline(room, DateTimeOffset.UtcNow);
    }

    private static (string Type, JsonElement Data) StartNextBoggleLeg(TableEntity room)
    {
        EndDicePause(room);
        StartBoggleLeg(room);
        return ("leg_start", JsonSerializer.SerializeToElement(new { leg = room.GetInt32("DiceLeg") }, JsonOptions));
    }

    // GET returns the own words, for example after reloading the page. POST replaces them.
    [Function("BoggleWords")]
    public async Task<HttpResponseData> BoggleWords(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", "post", Route = "rooms/{code}/boggle-words")]
        HttpRequestData req,
        string code)
        => await ProcessBoggleWords(req, code, null);

    // The browser of the leader looks for the words of the NPCs.
    [Function("NpcBoggleWords")]
    public async Task<HttpResponseData> NpcBoggleWords(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/npcs/{npcId}/boggle-words")]
        HttpRequestData req,
        string code,
        string npcId)
        => await ProcessBoggleWords(req, code, npcId);

    private async Task<HttpResponseData> ProcessBoggleWords(HttpRequestData req, string code, string? npcId)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var player = await Authenticate(req, code);
        if (player is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (npcId is not null)
        {
            if (Text(room, "OwnerParticipantId") != player.RowKey)
                return Error(req, HttpStatusCode.Forbidden, "forbidden");
            var npc = await participants.GetEntityIfExistsAsync<TableEntity>(code.ToUpperInvariant(), npcId);
            if (!npc.HasValue || !IsNpc(npc.Value!)) return Error(req, HttpStatusCode.NotFound, "npc_not_found");
            player = npc.Value!;
        }
        if (Text(player, "Role") != "player") return Error(req, HttpStatusCode.Forbidden, "forbidden");
        if (RoomGameKey(room) != "boggle" || room.GetInt32("DiceLeg") is not int leg)
            return Error(req, HttpStatusCode.Conflict, "game_not_ready");
        var gameId = Text(room, "GameId") ?? "";
        if (req.Method == "GET")
            return await Json(req, HttpStatusCode.OK, new BoggleWordsDto(gameId, leg, ReadBoggleWords(room, player)));

        if (await ReadInput<BoggleWordsDto>(req) is not { Words: { } submitted } input)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (GameStatus(room) != "active") return Error(req, HttpStatusCode.Conflict, "game_not_active");
        if (input.GameId != gameId || input.Leg != leg)
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        if (DiceLegFinished(room) || room.GetDateTimeOffset("TurnDeadline") + BoggleLastWords < DateTimeOffset.UtcNow)
            return Error(req, HttpStatusCode.Conflict, "leg_finished");
        var words = submitted.Distinct(StringComparer.Ordinal).ToArray();
        if (words.Length > MaxBoggleWords) return Error(req, HttpStatusCode.BadRequest, "too_many_words");
        var dice = ReadBoggleDice(room);
        var rules = BoggleRules(room);
        // The deserializer lets null through as an entry of a list.
        if (!words.All(word => word is not null && FitsBoggleDice(word, dice, rules)))
            return Error(req, HttpStatusCode.BadRequest, "word_not_on_dice");

        var change = new TableEntity(player.PartitionKey, player.RowKey)
        {
            ["BoggleLeg"] = BoggleLegKey(room),
            ["BoggleWordsJson"] = JsonSerializer.Serialize(words, JsonOptions)
        };
        try { await participants.UpdateEntityAsync(change, ETag.All, TableUpdateMode.Merge); }
        catch (RequestFailedException ex) when (ex.Status == 404)
        {
            return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        }
        return await Json(req, HttpStatusCode.OK, new BoggleWordsDto(gameId, leg, words));
    }

    // A player wants to end the leg before the time is up, or takes that back.
    [Function("BoggleEnd")]
    public async Task<HttpResponseData> BoggleEnd(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/boggle-end")] HttpRequestData req,
        string code)
    {
        var player = await Authenticate(req, code);
        if (player is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(player, "Role") != "player") return Error(req, HttpStatusCode.Forbidden, "forbidden");
        if (await ReadInput<BoggleEndRequest>(req) is not { } input)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        // Several players may click at the same time, so a conflict only means to try it again.
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var room = await FindRoom(code);
            if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
            if (RoomGameKey(room) != "boggle") return Error(req, HttpStatusCode.Conflict, "game_not_ready");
            if (GameStatus(room) != "active") return Error(req, HttpStatusCode.Conflict, "game_not_active");
            if (input.GameId != Text(room, "GameId") || input.Leg != room.GetInt32("DiceLeg"))
                return Error(req, HttpStatusCode.Conflict, "version_conflict");
            var now = DateTimeOffset.UtcNow;
            if (DiceLegFinished(room) || BoggleEndedEarly(room) || room.GetDateTimeOffset("TurnDeadline") <= now)
                return Error(req, HttpStatusCode.Conflict, "leg_finished");
            var ids = ReadBoggleEndIds(room);
            var changed = input.WantsEnd ? ids.Add(player.RowKey) : ids.Remove(player.RowKey);
            if (!changed) return await Json(req, HttpStatusCode.OK, await State(code, room));
            room["BoggleEndIdsJson"] = JsonSerializer.Serialize(ids, JsonOptions);
            room["LastActivityAt"] = now;
            EndBoggleLegIfAgreed(room, await ReadPlayers(code), now);
            if (await SaveBoggleRoom(code, room)) return await Json(req, HttpStatusCode.OK, await State(code, room));
        }
        return Error(req, HttpStatusCode.Conflict, "version_conflict");
    }

    private static HashSet<string> ReadBoggleEndIds(TableEntity room) =>
        JsonSerializer.Deserialize<HashSet<string>>(Text(room, "BoggleEndIdsJson") ?? "[]", JsonOptions) ?? [];

    private static bool BoggleEndedEarly(TableEntity room) => room.GetBoolean("BoggleEndedEarly") == true;

    private async Task<List<TableEntity>> ReadPlayers(string code)
    {
        var players = new List<TableEntity>();
        await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()
            && x.GetString("Role") == "player"))
            players.Add(player);
        return players;
    }

    // Moves the end of the leg forward if all players want it.
    // Everything after that is the same as when the time is up.
    // Players who are offline do not hold up the others, and NPCs are not asked.
    private static bool EndBoggleLegIfAgreed(TableEntity room, List<TableEntity> players, DateTimeOffset now)
    {
        var ids = ReadBoggleEndIds(room);
        var active = ActivePlayers(players).FindAll(player => !IsNpc(player));
        if (active.Count == 0 || !active.TrueForAll(player => ids.Contains(player.RowKey))) return false;
        room["BoggleEndedEarly"] = true;
        if (room.GetDateTimeOffset("TurnDeadline") > now + BoggleEarlyEnd) room["TurnDeadline"] = now + BoggleEarlyEnd;
        return true;
    }

    // False if the room has changed in the meantime.
    private async Task<bool> SaveBoggleRoom(string code, TableEntity room)
    {
        room["Version"] = Version(room) + 1;
        try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
        catch (RequestFailedException ex) when (ex.Status == 412)
        {
            return false;
        }
        await PublishSignal(code, Version(room));
        return true;
    }

    private static string BoggleLegKey(TableEntity room) => $"{Text(room, "GameId")}:{room.GetInt32("DiceLeg")}";

    // Words of an earlier leg do not count anymore.
    private static string[] ReadBoggleWords(TableEntity room, TableEntity player) =>
        Text(player, "BoggleLeg") == BoggleLegKey(room)
            ? JsonSerializer.Deserialize<string[]>(Text(player, "BoggleWordsJson") ?? "[]", JsonOptions) ?? []
            : [];

    // How many words each player has so far, for the spectators. It goes with the heartbeat, because a new version
    // of the room for every word would make all browsers load the whole room again.
    private async Task<Dictionary<string, int>?> BoggleWordCounts(string code, TableEntity room)
    {
        if (RoomGameKey(room) != "boggle" || GameStatus(room) != "active" || DiceLegFinished(room)) return null;
        return (await ReadPlayers(code)).ToDictionary(
            player => player.RowKey,
            player => ReadBoggleWords(room, player).Length);
    }

    private static RuleOptions BoggleRules(TableEntity room) =>
        RuleCode.TryDecode(StoredRulesCode(room), out var rules) ? RuleCode.Options(rules) : default;

    // Whether the word can be formed. Each die shows only one of its two sides within a word,
    // and there is always another die between two uses of the same one.
    // frontend/js/boggle.js and frontend/npc/boggle-npc.mjs search in the same way.
    private static bool FitsBoggleDice(string word, IReadOnlyList<TileDto> dice, RuleOptions rules)
    {
        if (SplitLetters(word) is not { Count: >= 2 and <= MaxBoggleLetters } letters) return false;
        var tried = new HashSet<(int Index, int Previous, int Shown)>();

        // shown: two bits for each die. 0 = not used yet, 1 = consonant, 2 = vowel.
        bool Place(int index, int previous, int shown)
        {
            if (index == letters.Count) return true;
            if (!tried.Add((index, previous, shown))) return false;
            for (var die = 0; die < dice.Count; die++)
            {
                if (die == previous) continue;
                var side = dice[die].Consonant == letters[index] ? 1 : dice[die].Vowel == letters[index] ? 2 : 0;
                if (side == 0) continue;
                var shownSide = (shown >> (die * 2)) & 3;
                if (shownSide != 0 && (rules.EachDieOnce || shownSide != side)) continue;
                if (rules.AdjacentDice && previous >= 0 && !AreNeighbors(previous, die)) continue;
                if (Place(index + 1, die, shown | (side << (die * 2)))) return true;
            }
            return false;
        }
        return Place(0, -1, 0);
    }

    private static bool AreNeighbors(int first, int second) =>
        first != second
        && Math.Abs(first / BoggleColumns - second / BoggleColumns) <= 1
        && Math.Abs(first % BoggleColumns - second % BoggleColumns) <= 1;

    private static int BogglePoints(string word) =>
        SplitLetters(word)!.Sum(letter => TilePoints.GetValueOrDefault(letter));

    private static bool IsBoggleWord(string word, RuleOptions rules) =>
        rules.AllowDerivedWords ? KlingonDictionary.WordError(word) is null : KlingonDictionary.IsEntry(word);

    // All words of the leg with their points, the points of each player and some words that nobody has found.
    private static JsonElement BoggleResult(TableEntity room, IReadOnlyList<BogglePlayer> players)
    {
        var rules = BoggleRules(room);
        var dice = ReadBoggleDice(room);
        var words = players
            .SelectMany((player, position) => player.Words.Select(word => (word, position)))
            .GroupBy(item => item.word, item => item.position, StringComparer.Ordinal)
            .Select(group =>
            {
                var finders = group.ToArray();
                if (!IsBoggleWord(group.Key, rules))
                    return new BoggleWord(group.Key, -(int)rules.WrongWordRule, false, finders);
                var scoresNothing = rules.SharedWordsScoreNothing && finders.Length > 1;
                return new BoggleWord(group.Key, scoresNothing ? 0 : BogglePoints(group.Key), true, finders);
            })
            .OrderByDescending(word => word.Valid)
            .ThenByDescending(word => word.Points)
            .ThenBy(word => word.Word, StringComparer.Ordinal)
            .ToArray();
        var scores = players.Select((player, position) =>
        {
            var own = words.Where(word => word.Players.Contains(position)).ToArray();
            return new BoggleScore(player.Id, player.Name, own.Sum(word => word.Points), own.Count(word => word.Valid));
        }).ToArray();
        var possible = KlingonDictionary.AllEntries.Where(word => FitsBoggleDice(word, dice, rules)).ToArray();
        var missed = possible
            .Except(words.Select(word => word.Word), StringComparer.Ordinal)
            .Select(word => new MissedWord(word, BogglePoints(word)))
            .OrderByDescending(word => word.Points)
            .ThenBy(word => word.Word, StringComparer.Ordinal)
            .Take(MaxMissedWords)
            .ToArray();
        return JsonSerializer.SerializeToElement(
            new { leg = room.GetInt32("DiceLeg"), dice, scores, words, missed, possible = possible.Length },
            JsonOptions);
    }

    // Without the dictionary all words would be wrong, so the evaluation waits until it can be read again.
    private async Task<TableEntity> FinishBoggleLegIfDue(string code, TableEntity room, DateTimeOffset now)
    {
        if (DiceLegFinished(room)) return room;
        bool saved;
        if (room.GetDateTimeOffset("TurnDeadline") + BoggleEvaluation <= now)
        {
            if (!KlingonDictionary.IsAvailable) return room;
            saved = await FinishBoggleLeg(code, room);
        }
        else
        {
            // The last player who did not agree may have left or gone offline.
            var isWaiting = !BoggleEndedEarly(room) && ReadBoggleEndIds(room).Count > 0;
            if (!isWaiting || !EndBoggleLegIfAgreed(room, await ReadPlayers(code), now)) return room;
            saved = await SaveBoggleRoom(code, room);
        }
        return saved ? room : (await rooms.GetEntityAsync<TableEntity>("room", code.ToUpperInvariant())).Value;
    }

    // Evaluates the leg. After that the leader goes on, or the game is over.
    // endedBy: the leader, if they end the whole game now. False if the room has changed in the meantime.
    private async Task<bool> FinishBoggleLeg(string code, TableEntity room, TableEntity? endedBy = null)
    {
        var ordered = PlayersInTurnOrder(room, await ReadPlayers(code));
        var result = BoggleResult(
            room,
            ordered.Select(player => new BogglePlayer(
                player.RowKey,
                Text(player, "DisplayName") ?? "",
                ReadBoggleWords(room, player))).ToArray());
        if (ScoreTargetPoints(room) is int target)
        {
            var before = WordScores(await ReadHistory(code, room));
            var earned = result.GetProperty("scores").Deserialize<BoggleScore[]>(JsonOptions)!;
            if (earned.Any(player => before.GetValueOrDefault(player.ParticipantId).Total + player.Points >= target))
                room["ScoreTargetReached"] = true;
        }
        var followUp = endedBy is null
            ? FinishDiceLeg(room, ordered, BoggleEndedEarly(room) ? "all_agreed" : "time_expired")
            : EndDiceGame(room, "manual");
        return await AppendHistory(
            code,
            room,
            "leg_result",
            "boggle",
            Text(room, "GameId"),
            endedBy?.RowKey,
            endedBy is null ? null : Text(endedBy, "DisplayName"),
            result,
            followUp: followUp) is not null;
    }
}
