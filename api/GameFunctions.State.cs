using System.Net;
using System.Text.Json;
using Azure;
using Azure.Data.Tables;
using Azure.Storage.Blobs.Models;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

// Room state for the clients, heartbeat and change signal.
public sealed partial class GameFunctions
{
    [Function("GetState")]
    public async Task<HttpResponseData> GetState(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "rooms/{code}/state")] HttpRequestData req,
        string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        if (ClosedReason(room) is { } reason) return Error(req, HttpStatusCode.Gone, reason);
        var participant = await Authenticate(req, code);
        if (participant is null) return await SessionError(req, code);
        room = await RemoveOfflinePlayers(code, room);
        room = await ExpireTurnIfNeeded(code, room);
        room = await ReplaceOfflineLeader(code, room, participant);
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    [Function("Heartbeat")]
    public async Task<HttpResponseData> Heartbeat(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/heartbeat")] HttpRequestData req,
        string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        if (ClosedReason(room) is { } reason) return Error(req, HttpStatusCode.Gone, reason);
        var participant = await Authenticate(req, code);
        if (participant is null) return await SessionError(req, code);
        // An open tab reports forever, so its own heartbeat has to close the forgotten room.
        if (InactiveTooLong(room) && await CloseRoom(code, ClosedInactive))
            return Error(req, HttpStatusCode.Gone, ClosedInactive);
        room = await RemoveOfflinePlayers(code, room);
        room = await ExpireTurnIfNeeded(code, room);
        room = await ReplaceOfflineLeader(code, room, participant);
        var boggleWordCounts = Text(participant, "Role") == "spectator" ? await BoggleWordCounts(code, room) : null;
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
                room.GetInt64("HistorySequence") ?? 0,
                boggleWordCounts));
    }

    // An offline leader loses the role as if they had left. It stays with them while no other human player is online.
    private async Task<TableEntity> ReplaceOfflineLeader(string code, TableEntity room, TableEntity caller)
    {
        var leaderId = Text(room, "OwnerParticipantId") ?? "";
        if (leaderId == caller.RowKey || Lifecycle(room) != "open") return room;
        var key = code.ToUpperInvariant();
        if (leaderId.Length > 0)
        {
            var leader = await participants.GetEntityIfExistsAsync<TableEntity>(key, leaderId);
            if (leader.HasValue && IsOnline(leader.Value!)) return room;
        }
        var players = new List<TableEntity>();
        await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == key
            && x.GetString("Role") == "player"))
            players.Add(player);
        if (NextLeader(room, leaderId, players) is not { } next || !IsOnline(next)) return room;

        var current = (await rooms.GetEntityAsync<TableEntity>("room", key)).Value;
        if ((Text(current, "OwnerParticipantId") ?? "") != leaderId || Lifecycle(current) != "open") return current;
        current["OwnerParticipantId"] = next.RowKey;
        current["Version"] = Version(current) + 1;
        try
        {
            await rooms.UpdateEntityAsync(current, current.ETag, TableUpdateMode.Replace);
        }
        catch (RequestFailedException ex) when (ex.Status == 412)
        {
            return room; // The next heartbeat tries again.
        }
        await PublishSignal(code, Version(current));
        return (await rooms.GetEntityAsync<TableEntity>("room", key)).Value;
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
            // With the proof, others in the room could use the managed avatar themselves.
            if (profile?.Avatar is { } avatar) profile = profile with { Avatar = avatar with { Proof = null } };
            // Nothing uses the Discord link yet, so it is no business of the others in the room.
            if (profile is not null) profile = profile with { Discord = null };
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
                NpcDifficulty: NpcDifficulty(p, gameKey),
                NpcCatalogId: Text(p, "NpcCatalogId"),
                NpcPreferences: npcPreferences,
                NpcLanguage: isNpc ? NpcLanguage(p) : null));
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
            shortage = GetInitialHandShortage(tileSet, ActivePlayers(players).Count);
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
            WithoutExportData(fullHistory.TakeLast(200)),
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
            room.GetInt64("RedealSequence"),
            ScoreTargetPoints(room),
            TotalTimeLimitSeconds(room),
            gameKey == "scrabble" && gameStatus != "waiting" ? ScrabbleRound(room) : null,
            RoundLimit(room),
            NextRules(room),
            gameKey == "scrabble" ? null : room.GetInt32("DiceLeg"),
            DiceLegFinished(room),
            IsPrivate(room),
            gameKey == "boggle" && gameStatus != "waiting" ? ReadBoggleDice(room) : null,
            gameKey == "boggle" && gameStatus == "active" && !DiceLegFinished(room)
                ? ReadBoggleEndIds(room).ToArray()
                : null);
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
}
