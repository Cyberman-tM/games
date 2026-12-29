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
        if (dice && room.GetInt32("DiceRound") is null) return Error(req, HttpStatusCode.Conflict, "game_not_ready");
        if (GameStatus(room) != "active") return Error(req, HttpStatusCode.Conflict, "game_not_active");
        room = await ExpireTurnIfNeeded(code, room);
        var input = await JsonSerializer.DeserializeAsync<GameActionRequest>(req.Body, JsonOptions) ?? new();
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
        // A turn that ran out of time above may have started a new round.
        var round = dice ? room.GetInt32("DiceRound") : ScrabbleRound(room);
        var leg = room.GetInt32("DiceLeg");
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
        var nextPlayerId = ordered[(currentIndex + 1) % ordered.Count].RowKey;
        if (input.Type == "end_turn"
            && input.Payload.TryGetProperty("emptyTurn", out var emptyTurn)
            && emptyTurn.ValueKind == JsonValueKind.True)
        {
            var emptyTurnData = JsonSerializer.SerializeToElement(
                new { reason = "empty_turn", points = 0, tiles = Array.Empty<object>(), round, leg },
                JsonOptions);
            if (!RuleCode.TryDecode(StoredRulesCode(room), out var passRules))
                return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
            var passedHand = PrivateHand(room, participant).Tiles;
            (string Type, JsonElement Data)? followUp;
            if (dice) followUp = PassDiceTurn(room, participant.RowKey, ordered);
            else if (GameRuleCatalog.Resolve(passRules) is { } tileSet)
                followUp = PassScrabbleTurn(
                    room,
                    participant.RowKey,
                    ordered,
                    RuleCode.Options(passRules).AllPassRule,
                    tileSet.HandSize);
            else return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
            if (await AppendHistory(
                code,
                room,
                "empty_turn",
                Text(room, "GameKey") ?? "scrabble",
                Text(room, "GameId") ?? "temporary",
                participant.RowKey,
                Text(participant, "DisplayName"),
                emptyTurnData,
                followUp: followUp,
                hand: passedHand) is null)
                return Error(req, HttpStatusCode.Conflict, "version_conflict");
            // The comment changes the room, so it has to follow the saved turn.
            if (GameStatus(room) == "active")
                await AppendNpcEventComment(code, participant, "pass");
            return await Json(req, HttpStatusCode.OK, await State(code, room));
        }
        if (!RuleCode.TryDecode(StoredRulesCode(room), out var activeRules))
            return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        if (!input.Payload.TryGetProperty("tiles", out var submittedTileList)
            || submittedTileList.ValueKind != JsonValueKind.Array)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var tileSetForTurn = dice ? null : GameRuleCatalog.Resolve(activeRules);
        if (!dice && tileSetForTurn is null) return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        var options = RuleCode.Options(activeRules);
        var gameHistory = await ReadHistory(code, room);
        var gameId = Text(room, "GameId");
        var hands = dice ? ReadDiceHands(room) : ReadScrabbleHands(room);
        var handTiles = hands.GetValueOrDefault(participant.RowKey) ?? [];
        // The client also checks the words it is about to suggest, before the player has seen them.
        var withHint = HintUsed(room, participant.RowKey)
            || (input.Type == "validate_turn"
                && input.Payload.TryGetProperty("hint", out var hint)
                && hint.ValueKind == JsonValueKind.True);
        var (move, moveError) = EvaluateMove(
            submittedTileList,
            BuildBoard(gameHistory),
            handTiles,
            options,
            tileSetForTurn?.HandSize ?? 0,
            dice,
            participant.RowKey,
            withHint);
        if (move is null) return Error(req, HttpStatusCode.BadRequest, moveError!);
        if (input.Type == "validate_turn")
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
                round,
                leg
            },
            JsonOptions);
        var playedIds = move.PlayedIds;
        var handBefore = handTiles.ToArray();
        var reachedTarget = ScoreTargetPoints(room) is int target
            && WordScores(gameHistory).GetValueOrDefault(participant.RowKey).Total + move.Points >= target;
        if (options.AllPassRule == AllPassRule.EndGameOnSecondInARow) room.Remove("AllPassCount");
        if (dice)
        {
            var usedDice = ReadUsedDice(room);
            foreach (var tile in handTiles.Where(tile => playedIds.Contains(tile.Id)))
                usedDice.Add(tile.DieId!);
            handTiles.RemoveAll(tile => playedIds.Contains(tile.Id));
            room["DiceHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
            room["DiceUsedIdsJson"] = JsonSerializer.Serialize(usedDice, JsonOptions);
            // The current leg is played to its end first.
            if (reachedTarget) room["ScoreTargetReached"] = true;
            var diceFollowUp = DiceExhausted(usedDice)
                ? FinishDiceLeg(room, ordered, "dice_exhausted")
                : AdvanceDiceTurn(room, participant.RowKey, ordered);
            if (await AppendHistory(
                code,
                room,
                "word",
                "dice",
                gameId,
                participant.RowKey,
                Text(participant, "DisplayName"),
                data,
                followUp: diceFollowUp,
                hand: handBefore) is null)
                return Error(req, HttpStatusCode.Conflict, "version_conflict");
            return await Json(req, HttpStatusCode.OK, await State(code, room));
        }

        handTiles.RemoveAll(tile => playedIds.Contains(tile.Id));
        var bagTiles = JsonSerializer.Deserialize<List<string>>(Text(room, "BagJson") ?? "[]", JsonOptions) ?? new();
        room.Remove("ScrabblePassedIdsJson");
        if (options.RefillHand) handTiles.AddRange(DrawHand(bagTiles, tileSetForTurn!.HandSize - handTiles.Count));
        room["BagJson"] = JsonSerializer.Serialize(bagTiles, JsonOptions);
        room["ScrabbleHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
        var endReason = reachedTarget ? "score_target_reached" : handTiles.Count == 0 ? "hand_emptied" : null;
        // The next turn may deal a hand, so the hand and the bag have to be stored before.
        (string Type, JsonElement Data)? gameEnd = endReason is not null
            ? EndScrabbleGame(room, endReason)
            : AdvanceScrabbleTurn(room, nextPlayerId, currentIndex == ordered.Count - 1);
        if (await AppendHistory(
            code,
            room,
            "word",
            Text(room, "GameKey") ?? "scrabble",
            Text(room, "GameId") ?? "temporary",
            participant.RowKey,
            Text(participant, "DisplayName"),
            data,
            followUp: gameEnd,
            hand: handBefore) is null)
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    // The browser searches for the words itself. Before it shows them, it reports here that the player used the help.
    // Asking again in the same turn changes nothing.
    private async Task<HttpResponseData> UseHint(HttpRequestData req, string code, TableEntity room, TableEntity player)
    {
        var rule = RuleCode.TryDecode(StoredRulesCode(room), out var rules)
            ? RuleCode.Options(rules).WordHintRule
            : WordHintRule.Forbidden;
        if (rule == WordHintRule.Forbidden) return Error(req, HttpStatusCode.Conflict, "hint_not_allowed");
        if (HintUsed(room, player.RowKey)) return await Json(req, HttpStatusCode.OK, await State(code, room));
        room["HintTurn"] = HintTurn(room, player.RowKey);
        var comment = GameEventComment(room, new HistoryEventDto(
            0,
            "hint_used",
            RoomGameKey(room),
            Text(room, "GameId"),
            SystemParticipant.Id,
            SystemParticipant.DisplayName,
            DateTimeOffset.UtcNow,
            JsonSerializer.SerializeToElement(
                new { player = Text(player, "DisplayName"), halfPoints = rule == WordHintRule.HalfPoints },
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
