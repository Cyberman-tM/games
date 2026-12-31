using System.Net;
using System.Text.Json;
using Azure;
using Azure.Data.Tables;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

// Checking and submitting moves of players and NPCs.
public sealed partial class GameFunctions
{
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

    // Checks whether the player may act now, and hands over to the method for the action.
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
        // Boggle has no turns. Its words come in through BoggleWords.
        if (RoomGameKey(room) == "boggle") return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var dice = RoomGameKey(room) == "dice";
        if (dice && room.GetInt32("DiceRound") is null) return Error(req, HttpStatusCode.Conflict, "game_not_ready");
        if (GameStatus(room) != "active") return Error(req, HttpStatusCode.Conflict, "game_not_active");
        room = await ExpireTurnIfNeeded(code, room);
        if (await ReadInput<GameActionRequest>(req) is not { } input)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (GameStatus(room) != "active") return Error(req, HttpStatusCode.Conflict, "game_not_active");
        if (ScrabbleTimeExpired(room, DateTimeOffset.UtcNow))
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        if (!string.IsNullOrEmpty(input.GameId) && input.GameId != Text(room, "GameId"))
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        if (DiceLegFinished(room)) return Error(req, HttpStatusCode.Conflict, "leg_finished");
        if (dice && input.DiceTurn != room.GetInt64("DiceTurn"))
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        if (dice && input.Type == "reroll_die")
            return await RerollDie(req, code, room, participant.RowKey, input.Payload);
        var usesHint = input.Type == "use_hint" && npcId is null;
        if (!usesHint
            && (input.Type is not ("end_turn" or "validate_turn") || input.Payload.ValueKind != JsonValueKind.Object))
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (history is null) return Error(req, HttpStatusCode.ServiceUnavailable, "history_unavailable");
        var turnPlayers = new List<TableEntity>();
        await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()
            && x.GetString("Role") == "player"))
            turnPlayers.Add(player);
        var ordered = PlayersInTurnOrder(room, ActivePlayers(turnPlayers));
        var currentIndex = ordered.FindIndex(p => p.RowKey == Text(room, "CurrentTurnParticipantId"));
        if (currentIndex < 0 && turnPlayers.Count == 1) currentIndex = 0;
        if (currentIndex < 0 || ordered[currentIndex].RowKey != participant.RowKey)
            return Error(req, HttpStatusCode.Conflict, "not_your_turn");
        if (usesHint) return await UseHint(req, code, room, participant);
        var checkOnly = input.Type == "validate_turn";
        return !checkOnly && IsTrue(input.Payload, "emptyTurn")
            ? await PassTurn(req, code, room, participant, ordered)
            : await PlayWord(req, code, room, participant, ordered, input.Payload, checkOnly);
    }

    private static bool IsTrue(JsonElement payload, string name) =>
        payload.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;

    private async Task<HttpResponseData> PassTurn(
        HttpRequestData req,
        string code,
        TableEntity room,
        TableEntity participant,
        List<TableEntity> ordered)
    {
        if (!RuleCode.TryDecode(StoredRulesCode(room), out var rules))
            return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        // Round, leg and hand belong to this turn, so they are read before the room moves on.
        var data = JsonSerializer.SerializeToElement(
            new
            {
                reason = "empty_turn",
                points = 0,
                tiles = Array.Empty<object>(),
                round = CurrentRound(room),
                leg = room.GetInt32("DiceLeg")
            },
            JsonOptions);
        var hand = PrivateHand(room, participant).Tiles;
        (string Type, JsonElement Data)? followUp;
        if (RoomGameKey(room) == "dice") followUp = PassDiceTurn(room, participant.RowKey, ordered);
        else if (GameRuleCatalog.Resolve(rules) is { } tileSet)
            followUp = PassScrabbleTurn(
                room,
                participant.RowKey,
                ordered,
                RuleCode.Options(rules).AllPassRule,
                tileSet.HandSize);
        else return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        if (!await SaveTurn(code, room, participant, "empty_turn", data, followUp, hand))
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        // The comment changes the room, so it has to follow the saved turn.
        if (GameStatus(room) == "active")
            await AppendNpcEventComment(code, participant, "pass");
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    // checkOnly: reports the word and its points without playing it.
    private async Task<HttpResponseData> PlayWord(
        HttpRequestData req,
        string code,
        TableEntity room,
        TableEntity participant,
        List<TableEntity> ordered,
        JsonElement payload,
        bool checkOnly)
    {
        var playerId = participant.RowKey;
        var dice = RoomGameKey(room) == "dice";
        if (!RuleCode.TryDecode(StoredRulesCode(room), out var rules))
            return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        if (!payload.TryGetProperty("tiles", out var submittedTiles) || submittedTiles.ValueKind != JsonValueKind.Array)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var tileSet = dice ? null : GameRuleCatalog.Resolve(rules);
        if (!dice && tileSet is null) return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        var handSize = tileSet?.HandSize ?? 0;
        var options = RuleCode.Options(rules);
        var gameHistory = await ReadHistory(code, room);
        var hand = PrivateHand(room, participant).Tiles;
        // The client also checks the words it is about to suggest, before the player has seen them.
        var withHint = HintUsed(room, playerId) || (checkOnly && IsTrue(payload, "hint"));
        var (move, moveError) = EvaluateMove(
            submittedTiles,
            BuildBoard(gameHistory),
            hand,
            options,
            handSize,
            dice,
            playerId,
            withHint);
        if (move is null) return Error(req, HttpStatusCode.BadRequest, moveError!);
        if (checkOnly)
            return await Json(
                req,
                HttpStatusCode.OK,
                new
                {
                    valid = true,
                    move.Word,
                    move.Words,
                    move.Points,
                    move.Penalty,
                    move.Bonus,
                    move.HintPenalty,
                    move.Dictionaries
                });

        // Round and leg belong to this turn, so they are read before the room moves on.
        var data = JsonSerializer.SerializeToElement(
            new
            {
                move.Word,
                move.Words,
                move.Points,
                move.Penalty,
                move.Bonus,
                move.HintPenalty,
                move.Tiles,
                move.Dictionaries,
                round = CurrentRound(room),
                leg = room.GetInt32("DiceLeg")
            },
            JsonOptions);
        var reachedTarget = ScoreTargetPoints(room) is int target
            && WordScores(gameHistory).GetValueOrDefault(playerId).Total + move.Points >= target;
        if (options.AllPassRule == AllPassRule.EndGameOnSecondInARow) room.Remove("AllPassCount");
        var followUp = dice
            ? PlayDiceTurn(room, playerId, ordered, move.PlayedIds, reachedTarget)
            : PlayScrabbleTurn(room, playerId, ordered, move.PlayedIds, reachedTarget, options.RefillHand, handSize);
        if (!await SaveTurn(code, room, participant, "word", data, followUp, hand))
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    // Saves the changed room together with the turn. False if the room has changed in the meantime.
    // hand: what the player held before the turn.
    private async Task<bool> SaveTurn(
        string code,
        TableEntity room,
        TableEntity participant,
        string type,
        JsonElement data,
        (string Type, JsonElement Data)? followUp,
        IReadOnlyList<TileDto> hand) =>
        await AppendHistory(
            code,
            room,
            type,
            RoomGameKey(room),
            Text(room, "GameId") ?? "temporary",
            participant.RowKey,
            Text(participant, "DisplayName"),
            data,
            followUp: followUp,
            hand: hand) is not null;

    // The browser searches for the words itself. Before it shows them, it reports here that the player used the help.
    // Asking again in the same turn changes nothing.
    private async Task<HttpResponseData> UseHint(HttpRequestData req, string code, TableEntity room, TableEntity player)
    {
        var options = RuleCode.TryDecode(StoredRulesCode(room), out var rules) ? RuleCode.Options(rules) : default;
        if (options.WordHintRule == WordHintRule.Forbidden) return Error(req, HttpStatusCode.Conflict, "hint_not_allowed");
        if (HintUsed(room, player.RowKey)) return await Json(req, HttpStatusCode.OK, await State(code, room));
        var usedAt = DateTimeOffset.UtcNow;
        room["HintTurn"] = HintTurn(room, player.RowKey);
        room["HintUsedAt"] = usedAt;
        var comment = GameEventComment(room, new HistoryEventDto(
            0,
            "hint_used",
            RoomGameKey(room),
            Text(room, "GameId"),
            SystemParticipant.Id,
            SystemParticipant.DisplayName,
            usedAt,
            JsonSerializer.SerializeToElement(
                new { player = Text(player, "DisplayName"), halfPoints = options.HintHalvesPoints },
                JsonOptions)));
        room["Version"] = Version(room) + 1;
        room["LastActivityAt"] = DateTimeOffset.UtcNow;
        try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
        catch (RequestFailedException ex) when (ex.Status == 412)
        {
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        }
        await SaveComment(code, comment);
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    // Every turn ends with an event in the history, so its number stays the same during a turn.
    private static string HintTurn(TableEntity room, string playerId) =>
        $"{Text(room, "GameId")}:{room.GetInt64("HistorySequence") ?? 0}:{playerId}";

    private static bool HintUsed(TableEntity room, string playerId) =>
        Text(room, "HintTurn") == HintTurn(room, playerId);
}
