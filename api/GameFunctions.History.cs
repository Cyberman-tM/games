using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using Azure;
using Azure.Data.Tables;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

// Chat, game history and the scores derived from it.
public sealed partial class GameFunctions
{
    // Per person in the room, in addition to the limit for all requests of an address in RateLimit.cs.
    private static readonly RateLimiter CommentLimiter = new(maxRequests: 5, windowSeconds: 10);
    private static readonly RateLimiter ReactionLimiter = new(maxRequests: 10, windowSeconds: 5);
    private const int MaxShownComments = 100;
    // A field of a table holds 32,768 characters.
    private const int MaxLastEventsLength = 32_000;

    [Function("AddComment")]
    public async Task<HttpResponseData> AddComment(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/comments")] HttpRequestData req,
        string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var participant = await Authenticate(req, code);
        if (participant is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (!CommentLimiter.Allow(participant.RowKey, DateTimeOffset.UtcNow))
            return Error(req, HttpStatusCode.TooManyRequests, "too_many_comments");
        if (await ReadInput<CommentRequest>(req) is not { } input)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var text = input.Text.Trim();
        if (text.Length is < 1 or > 500) return Error(req, HttpStatusCode.BadRequest, "comment_invalid");
        if (comments is null) return Error(req, HttpStatusCode.ServiceUnavailable, "comments_unavailable");
        var comment = await AppendComment(code, sequence => new(
            sequence,
            Text(participant, "DisplayName") ?? "",
            ProfileColor(participant),
            text,
            DateTimeOffset.UtcNow), isActivity: true);
        return comment is null
            ? Error(req, HttpStatusCode.Conflict, "version_conflict")
            : await Json(req, HttpStatusCode.OK, comment);
    }

    private async Task SaveComment(string code, CommentDto? comment)
    {
        if (comments is null || comment is null) return;
        await comments
            .GetBlobClient($"{code.ToUpperInvariant()}/{comment.Sequence}.json")
            .UploadAsync(BinaryData.FromObjectAsJson(comment, JsonOptions), overwrite: false);
    }

    // Writes to the chat. create: gets the number of the comment.
    // isActivity: only for people in the room. Messages of NPCs and admins do not keep it open.
    // Null if the room is closed or changed too often in the meantime.
    private async Task<CommentDto?> AppendComment(string code, Func<long, CommentDto> create, bool isActivity = false)
    {
        if (comments is null) return null;
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var room = await FindRoom(code);
            if (room is null || Lifecycle(room) != "open") return null;
            var sequence = (room.GetInt64("CommentSequence") ?? 0) + 1;
            room["CommentSequence"] = sequence;
            room["Version"] = Version(room) + 1;
            if (isActivity) room["LastActivityAt"] = DateTimeOffset.UtcNow;
            try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
            catch (RequestFailedException ex) when (ex.Status == 412) { continue; }
            var comment = create(sequence);
            await SaveComment(code, comment);
            await PublishSignal(code, Version(room));
            return comment;
        }
        return null;
    }

    // The chat keeps the course of the games, because the history only shows the current one.
    // Takes the next number of the chat in the room, so the comment has to be saved after the room.
    private CommentDto? GameEventComment(TableEntity room, HistoryEventDto entry)
    {
        if (comments is null || entry.Type is not ("game_start" or "hint_used" or "leg_end" or "game_end")) return null;
        var sequence = (room.GetInt64("CommentSequence") ?? 0) + 1;
        room["CommentSequence"] = sequence;
        return new(sequence, SystemParticipant.DisplayName, null, "", entry.CreatedAt, entry);
    }

    private static readonly string[] ReactionNames =
        ["like", "clap", "laugh", "wow", "think", "klingon", "qapla", "batleth"];

    // Everyone in the room has one reaction per event. An empty reaction takes it back.
    [Function("ReactToEvent")]
    public async Task<HttpResponseData> ReactToEvent(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/history/{sequence:long}/reaction")]
        HttpRequestData req,
        string code,
        long sequence)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var participant = await Authenticate(req, code);
        if (participant is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (!ReactionLimiter.Allow(participant.RowKey, DateTimeOffset.UtcNow))
            return Error(req, HttpStatusCode.TooManyRequests, "too_many_reactions");
        ReactionRequest input;
        try { input = await JsonSerializer.DeserializeAsync<ReactionRequest>(req.Body, JsonOptions) ?? new(); }
        catch (JsonException) { return Error(req, HttpStatusCode.BadRequest, "invalid_request"); }
        var reaction = string.IsNullOrEmpty(input.Reaction) ? null : input.Reaction;
        if (reaction is not null && !ReactionNames.Contains(reaction))
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (history is null) return Error(req, HttpStatusCode.ServiceUnavailable, "history_unavailable");
        var gameId = Text(room, "GameId");
        if (gameId is null || input.GameId != gameId) return Error(req, HttpStatusCode.Conflict, "version_conflict");
        var blob = history.GetBlobClient($"{code.ToUpperInvariant()}/{RoomGameKey(room)}/{gameId}/{sequence}.json");
        var error = await StoreReaction(blob, participant.RowKey, reaction);
        if (error == "event_not_found"
            && LastEvents(room).Any(entry => entry.Sequence == sequence && entry.GameId == gameId)
            && await SaveHistory(code, LastEvents(room)))
            error = await StoreReaction(blob, participant.RowKey, reaction);
        if (error is not null)
            return Error(req, error == "event_not_found" ? HttpStatusCode.NotFound : HttpStatusCode.Conflict, error);
        room = await BumpRoom(code);
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    // Returns an error code or null. The ETag keeps reactions that others send at the same time.
    private static async Task<string?> StoreReaction(BlobClient blob, string participantId, string? reaction)
    {
        for (var attempt = 0; attempt < 5; attempt++)
        {
            try
            {
                var stored = (await blob.DownloadContentAsync()).Value;
                if (stored.Content.ToObjectFromJson<HistoryEventDto>(JsonOptions) is not { } entry)
                    return "event_not_found";
                var updated = entry with
                {
                    Reactions = WithEntry(entry.Reactions, participantId, reaction),
                    ReactionTimes = WithEntry(
                        entry.ReactionTimes,
                        participantId,
                        reaction is null ? null : DateTimeOffset.UtcNow.ToString("O"))
                };
                await blob.UploadAsync(BinaryData.FromObjectAsJson(updated, JsonOptions), new BlobUploadOptions
                {
                    Conditions = new BlobRequestConditions { IfMatch = stored.Details.ETag }
                });
                return null;
            }
            catch (RequestFailedException ex) when (ex.Status == 404) { return "event_not_found"; }
            catch (RequestFailedException ex) when (ex.Status == 412) { }
        }
        return "version_conflict";
    }

    // Copies the entries with a new value for one participant. Without a value, the entry goes away.
    private static Dictionary<string, string>? WithEntry(
        IReadOnlyDictionary<string, string>? entries,
        string participantId,
        string? value)
    {
        var result = new Dictionary<string, string>(entries ?? new Dictionary<string, string>());
        if (value is null) result.Remove(participantId);
        else result[participantId] = value;
        return result.Count > 0 ? result : null;
    }

    private async Task<IReadOnlyList<CommentDto>> ReadComments(string code)
    {
        if (comments is null) return Array.Empty<CommentDto>();
        // The names contain the numbers of the comments, so older ones do not have to be downloaded.
        var names = new List<(long Sequence, string Name)>();
        await foreach (var blob in comments.GetBlobsAsync(prefix: $"{code.ToUpperInvariant()}/"))
            if (long.TryParse(Path.GetFileNameWithoutExtension(blob.Name), out var sequence))
                names.Add((sequence, blob.Name));

        var result = new List<CommentDto>();
        foreach (var (_, name) in names.OrderBy(item => item.Sequence).TakeLast(MaxShownComments))
        {
            try
            {
                var response = await comments.GetBlobClient(name).DownloadContentAsync();
                var comment = response.Value.Content.ToObjectFromJson<CommentDto>(JsonOptions);
                if (comment is not null) result.Add(comment);
            }
            catch (RequestFailedException) { }
        }
        return result;
    }

    // Board, points and the check of a move need every event. If one cannot be read, the request therefore ends with
    // a HistoryUnavailableException instead of going on with gaps.
    private async Task<IReadOnlyList<HistoryEventDto>> ReadHistory(string code, TableEntity room)
    {
        if (history is null) return Array.Empty<HistoryEventDto>();
        var result = new List<HistoryEventDto>();
        var gameId = Text(room, "GameId");
        var prefix = gameId is null
            ? $"{code.ToUpperInvariant()}/"
            : $"{code.ToUpperInvariant()}/{RoomGameKey(room)}/{gameId}/";
        try
        {
            await foreach (var blob in history.GetBlobsAsync(prefix: prefix))
            {
                var response = await history.GetBlobClient(blob.Name).DownloadContentAsync();
                var entry = response.Value.Content.ToObjectFromJson<HistoryEventDto>(JsonOptions);
                if (entry is not null && entry.GameId == (gameId ?? "temporary")) result.Add(WithSystemAuthor(entry));
            }
        }
        catch (Exception ex) when (IsStorageError(ex)) { throw new HistoryUnavailableException(ex); }
        // The last events can be missing because saving them failed or has not finished yet.
        var stored = result.Select(entry => entry.Sequence).ToHashSet();
        result.AddRange(LastEvents(room)
            .Where(entry => entry.GameId == (gameId ?? "temporary") && !stored.Contains(entry.Sequence)));
        return result.OrderBy(item => item.Sequence).ToArray();
    }

    private static Dictionary<string, (long Total, int LastWord)> WordScores(IEnumerable<HistoryEventDto> entries)
    {
        var scores = new Dictionary<string, (long Total, int LastWord)>(StringComparer.Ordinal);
        foreach (var entry in entries)
        {
            if (entry.Type == "game_end")
            {
                foreach (var (playerId, leftover) in RecordedLeftoverPoints(entry))
                {
                    var score = scores.GetValueOrDefault(playerId);
                    scores[playerId] = (score.Total + leftover, score.LastWord);
                }
                continue;
            }
            if (entry.Type == "leg_result")
            {
                foreach (var player in entry.Data.GetProperty("scores").Deserialize<BoggleScore[]>(JsonOptions) ?? [])
                    scores[player.ParticipantId] =
                        (scores.GetValueOrDefault(player.ParticipantId).Total + player.Points, player.Points);
                continue;
            }
            if (entry.Type != "word" || entry.ActorId is not string actorId) continue;
            var points = entry.Data.TryGetProperty("points", out var scoreValue)
                && scoreValue.ValueKind == JsonValueKind.Number &&
                scoreValue.TryGetInt32(out var recorded) ? recorded : 0;
            scores[actorId] = (scores.GetValueOrDefault(actorId).Total + points, points);
        }
        return scores;
    }

    private static IEnumerable<(string PlayerId, int Points)> RecordedLeftoverPoints(HistoryEventDto gameEnd)
    {
        if (!gameEnd.Data.TryGetProperty("standings", out var standings)) return [];
        return (standings.Deserialize<GameStandingDto[]>(JsonOptions) ?? [])
            .Where(player => player.ParticipantId is not null && player.LeftoverPoints != 0)
            .Select(player => (player.ParticipantId!, player.LeftoverPoints));
    }

    // What the tiles left in the hands change at the end of the game. Players who left have no hand anymore.
    private static Dictionary<string, int> LeftoverPoints(TableEntity room, string? lastWordPlayerId)
    {
        if (!RuleCode.TryDecode(StoredRulesCode(room), out var rules)) return new();
        var rule = RuleCode.Options(rules).LeftoverTileRule;
        if (rule == LeftoverTileRule.Free) return new();
        var hands = ReadScrabbleHands(room);
        var points = hands.ToDictionary(
            hand => hand.Key,
            hand => -hand.Value.Sum(tile => TilePoints.GetValueOrDefault(tile.Consonant)));
        // A hand can also be empty because the bag was, so only the player of the last word can have emptied it.
        if (rule == LeftoverTileRule.DeductedAndAwarded
            && lastWordPlayerId is not null
            && hands.TryGetValue(lastWordPlayerId, out var lastHand)
            && lastHand.Count == 0)
            points[lastWordPlayerId] = -points.Values.Sum();
        return points;
    }

    private async Task<JsonElement> GameEndData(
        string code,
        TableEntity room,
        JsonElement endData,
        HistoryEventDto? lastTurn = null)
    {
        var historyEntries = await ReadHistory(code, room);
        var scores = WordScores(lastTurn is null ? historyEntries : historyEntries.Append(lastTurn));
        var leftovers = LeftoverPoints(room, lastTurn?.Type == "word" ? lastTurn.ActorId : null);
        var departed = ReadDepartedPlayers(room);
        var standings = new List<GameStandingDto>();
        await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()))
        {
            var displayName = Text(player, "DisplayName") ?? "";
            if (Text(player, "Role") == "player")
            {
                var leftover = leftovers.GetValueOrDefault(player.RowKey);
                var total = scores.GetValueOrDefault(player.RowKey).Total + leftover;
                standings.Add(new(displayName, total, player.RowKey, LeftoverPoints: leftover));
            }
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
        if (entry.Type is not ("starter" or "timeout" or "redeal"
            or "leg_start" or "leg_result" or "leg_end" or "game_end"))
            return entry;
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

    // The room and the history are stored separately. The room therefore also keeps the last events, so that hands,
    // bag and move are saved in one step. If the history then fails, ReadHistory and the next event make up for it.
    // False if the events are too long for a field of the table.
    private static bool RememberHistory(TableEntity room, HistoryEventDto[] entries)
    {
        var json = JsonSerializer.Serialize(entries, JsonOptions);
        var fits = json.Length <= MaxLastEventsLength;
        room["LastEventsJson"] = fits ? json : "[]";
        return fits;
    }

    private static HistoryEventDto[] LastEvents(TableEntity room) =>
        JsonSerializer.Deserialize<HistoryEventDto[]>(Text(room, "LastEventsJson") ?? "[]", JsonOptions) ?? [];

    // Leaves events alone that are already there, because they may have reactions. False if the storage fails.
    private async Task<bool> SaveHistory(string code, HistoryEventDto[] entries)
    {
        foreach (var entry in entries)
        {
            var name = $"{code.ToUpperInvariant()}/{entry.GameKey ?? "unknown"}/{entry.GameId ?? "unknown"}/{entry.Sequence}.json";
            try
            {
                await history!
                    .GetBlobClient(name)
                    .UploadAsync(BinaryData.FromObjectAsJson(entry, JsonOptions), overwrite: false);
            }
            catch (RequestFailedException ex) when (ex.Status == 409) { }
            catch (Exception ex) when (IsStorageError(ex)) { return false; }
        }
        return true;
    }

    // comment: reports the event in the chat. Without it, the end of a leg or game is reported by itself.
    // hand: what the player held before the turn. It has to be read before the turn changes the hands.
    // Null if nothing was saved, because the room has changed or the storage does not take the event before.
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
        (string Type, JsonElement Data)? followUp = null,
        CommentDto? comment = null,
        IReadOnlyList<TileDto>? hand = null)
    {
        if (history is null) return null;
        // The new events take the place of the last ones in the room, so those have to be in the history by now.
        if (!await SaveHistory(code, LastEvents(room))) return null;
        var sequence = (room.GetInt64("HistorySequence") ?? 0) + 1;
        if (type == "game_end") data = await GameEndData(code, room, data);
        // Has to be read before the number of the last event changes.
        var hintUsedAt = type is "word" or "empty_turn" or "timeout" && actorId is not null && HintUsed(room, actorId)
            ? room.GetDateTimeOffset("HintUsedAt")
            : null;
        var entry = WithSystemAuthor(new HistoryEventDto(
            sequence,
            type,
            gameKey,
            gameId,
            actorId,
            displayName,
            DateTimeOffset.UtcNow,
            data,
            Hand: hand,
            HintUsedAt: hintUsedAt));
        if (followUp is { Type: "game_end" } end)
            followUp = (end.Type, await GameEndData(code, room, end.Data, entry));
        var nextEntry = followUp is { } next
            ? WithSystemAuthor(entry with
            {
                Sequence = sequence + 1,
                Type = next.Type,
                Data = next.Data,
                Hand = null,
                HintUsedAt = null
            })
            : null;
        comment ??= GameEventComment(room, nextEntry ?? entry);
        room["HistorySequence"] = followUp.HasValue ? sequence + 1 : sequence;
        room["Version"] = Version(room) + 1;
        // Timeouts and NPC turns go on by themselves next to a forgotten tab, so they do not keep the room open.
        if (type != "timeout" && actorId?.StartsWith("npc-", StringComparison.Ordinal) != true)
            room["LastActivityAt"] = DateTimeOffset.UtcNow;
        HistoryEventDto[] entries = nextEntry is null ? [entry] : [entry, nextEntry];
        var isRemembered = RememberHistory(room, entries);
        try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
        catch (RequestFailedException ex) when (ex.Status == 412) { return null; }
        if (!await SaveHistory(code, entries) && !isRemembered)
            throw new InvalidOperationException("The history could not be saved.");
        await SaveComment(code, comment);
        if (publish) await PublishSignal(code, Version(room));
        if (type == "game_end" || followUp is { Type: "game_end" })
            await AppendNpcResultComments(code, ReadFinalStandings(room) ?? []);
        return entry;
    }
}
