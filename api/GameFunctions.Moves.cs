using System.Net;
using System.Text.Json;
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
            // The comment changes the room, so it has to follow the saved turn.
            if (GameStatus(room) == "active")
                await AppendNpcEventComment(code, Text(room, "GameId") ?? "temporary", participant, "pass");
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
}
