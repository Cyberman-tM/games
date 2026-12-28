using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using Azure;
using Azure.Data.Tables;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

// Chat, game history and the scores derived from it.
public sealed partial class GameFunctions
{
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
        if (entry.Type is not ("starter" or "timeout" or "redeal" or "leg_start" or "leg_end" or "game_end")) return entry;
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
            await AppendNpcWinComments(code, ReadFinalStandings(room) ?? []);
        return entry;
    }
}
