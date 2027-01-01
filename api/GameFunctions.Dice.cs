using System.Net;
using System.Text.Json;
using Azure;
using Azure.Data.Tables;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

// Legs, rounds and dice of Scrabble Dice.
// A game has several legs. Each leg starts with an empty board and the next player, the scores continue.
// Within a leg, a round is one turn of every player.
// Boggle uses the same legs with the pause between them, see GameFunctions.Boggle.cs.
public sealed partial class GameFunctions
{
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

    private static (string Type, JsonElement Data) EndDiceGame(TableEntity room, string reason)
    {
        room["GameStatus"] = "ended";
        EndDicePause(room);
        room.Remove("CurrentTurnParticipantId");
        room.Remove("TurnDeadline");
        room["DiceTurn"] = (room.GetInt64("DiceTurn") ?? 0) + 1;
        return ("game_end", JsonSerializer.SerializeToElement(new { reason }, JsonOptions));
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

    private static TileDto RollStarterDie()
    {
        var starter = Dice.Value.Starter;
        var side = starter[Random.Shared.Next(starter.Length)];
        return new(
            Guid.NewGuid().ToString("N"),
            side[0],
            Points: 0,
            DieId: "00",
            AlternateConsonant: side[1]);
    }

    // Players who passed keep their dice. A redeal rolls all dice in the hands again.
    private static void DealDiceRound(TableEntity room, IReadOnlyList<string> playerIds, bool redeal = false)
    {
        var set = Dice.Value;
        var previousHands = ReadDiceHands(room);
        var passed = redeal ? [] : ReadPassedDicePlayers(room);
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
            hands[opener].Add(RollStarterDie());
            room["StarterDieParticipantId"] = opener;
            room["DiceLegOpenerId"] = opener;
        }
        else if (!unavailable.Contains("00") && Text(room, "StarterDieParticipantId") is { } starterId)
        {
            if (!hands.TryGetValue(starterId, out var starterHand))
            {
                // Its owner is offline. Nobody else gets the die, so it must not keep the leg open.
                var used = ReadUsedDice(room);
                used.Add("00");
                room["DiceUsedIdsJson"] = JsonSerializer.Serialize(used, JsonOptions);
            }
            else if (previousHands.GetValueOrDefault(starterId)?.Find(tile => tile.DieId == "00") is { } starter)
                starterHand.Add(redeal ? RollStarterDie() : starter);
        }
        room["DiceHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
        room.Remove("DicePassedIdsJson");
        room["DiceRound"] = round + 1;
        room["CurrentTurnParticipantId"] = playerIds.FirstOrDefault() ?? "";
    }

    // Whoever places the first word needs three dice. Until then, the starter die goes on with the turn.
    private static void PassStarterDie(TableEntity room, string fromId, string? toId)
    {
        if (toId is null || toId == fromId || ReadUsedDice(room).Count > 0) return;
        var hands = ReadDiceHands(room);
        if (hands.GetValueOrDefault(fromId)?.Find(tile => tile.DieId == "00") is not { } starter) return;
        hands[fromId].Remove(starter);
        if (!hands.TryGetValue(toId, out var hand)) hands[toId] = hand = [];
        hand.Add(starter);
        room["DiceHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
        room["StarterDieParticipantId"] = toId;
    }

    // The first active player opens the leg and receives the starter die.
    // The order also keeps the offline players, so that they have their place when they come back.
    private static void StartDiceLeg(TableEntity room, IReadOnlyList<string> order, IReadOnlyList<string> activeIds)
    {
        room["DiceOrderJson"] = JsonSerializer.Serialize(order, JsonOptions);
        string[] legFields = ["DiceHandsJson", "DiceUsedIdsJson", "DicePassedIdsJson", "DiceRound", "AllPassCount"];
        foreach (var field in legFields) room.Remove(field);
        room["DiceLeg"] = (room.GetInt32("DiceLeg") ?? 0) + 1;
        room["DiceTurn"] = (room.GetInt64("DiceTurn") ?? 0) + 1;
        DealDiceRound(room, activeIds);
        SetTurnDeadline(room, DateTimeOffset.UtcNow);
    }

    private static bool DiceLegFinished(TableEntity room) => room.GetDateTimeOffset("DiceLegFinishedAt") is not null;

    // The total time stands still between two legs, so the start of the game moves by the length of the pause.
    private static void EndDicePause(TableEntity room)
    {
        if (room.GetDateTimeOffset("DiceLegFinishedAt") is not { } finishedAt) return;
        if (room.GetDateTimeOffset("StartedAt") is { } startedAt)
            room["StartedAt"] = startedAt + (DateTimeOffset.UtcNow - finishedAt);
        room.Remove("DiceLegFinishedAt");
    }

    // The limit that ends the game after the current leg, if one has been reached.
    private static string? DiceGameEndReason(TableEntity room, int playerCount)
    {
        if (room.GetBoolean("ScoreTargetReached") == true) return "score_target_reached";
        if (TotalTimeExpired(room, DateTimeOffset.UtcNow)) return "total_time_expired";
        var leg = room.GetInt32("DiceLeg") ?? 1;
        // Nobody starts a leg of Boggle, so its limit counts the legs themselves.
        var legsPerLimit = RoomGameKey(room) == "boggle" ? 1 : playerCount;
        return RoundLimit(room) is int limit && leg >= (long)limit * legsPerLimit
            ? "leg_limit_reached"
            : null;
    }

    // Ends the leg or the whole game. The board stays visible and nobody is on turn until the leader goes on.
    private static (string Type, JsonElement Data) FinishDiceLeg(
        TableEntity room,
        IReadOnlyList<TableEntity> players,
        string reason)
    {
        if (DiceGameEndReason(room, players.Count) is { } endReason) return EndDiceGame(room, endReason);
        room["DiceLegFinishedAt"] = DateTimeOffset.UtcNow;
        room["DiceTurn"] = (room.GetInt64("DiceTurn") ?? 0) + 1;
        room.Remove("CurrentTurnParticipantId");
        room.Remove("TurnDeadline");
        return ("leg_end", JsonSerializer.SerializeToElement(
            new { reason, leg = room.GetInt32("DiceLeg") ?? 1, round = room.GetInt32("DiceRound") ?? 1 },
            JsonOptions));
    }

    [Function("StartNextLeg")]
    public async Task<HttpResponseData> StartNextLeg(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/next-leg")] HttpRequestData req,
        string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var leader = await Authenticate(req, code);
        if (leader is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(room, "OwnerParticipantId") != leader.RowKey) return Error(req, HttpStatusCode.Forbidden, "forbidden");
        if (GameStatus(room) != "active") return Error(req, HttpStatusCode.Conflict, "game_not_active");
        if (!DiceLegFinished(room)) return Error(req, HttpStatusCode.Conflict, "leg_not_finished");
        if (history is null) return Error(req, HttpStatusCode.ServiceUnavailable, "history_unavailable");
        var players = new List<TableEntity>();
        await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()
            && x.GetString("Role") == "player"))
            players.Add(player);
        var next = RoomGameKey(room) == "boggle" ? StartNextBoggleLeg(room) : StartNextDiceLeg(room, players);
        if (await AppendHistory(
            code,
            room,
            next.Type,
            RoomGameKey(room),
            Text(room, "GameId"),
            leader.RowKey,
            Text(leader, "DisplayName"),
            next.Data) is null)
            return Error(req, HttpStatusCode.Conflict, "version_conflict");
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    // Starts the next leg with the next player. Returns the event for it.
    private static (string Type, JsonElement Data) StartNextDiceLeg(TableEntity room, List<TableEntity> players)
    {
        EndDicePause(room);
        var active = ActivePlayers(players);
        // If a player has left since the last leg ended, the leg limit may be reached now.
        if (DiceGameEndReason(room, active.Count) is { } endReason) return EndDiceGame(room, endReason);
        // The order goes on after the player who opened the last leg.
        var order = ReadDiceOrder(room);
        var next = Array.IndexOf(order, Text(room, "DiceLegOpenerId")) + 1;
        var nextOrder = order.Skip(next).Concat(order.Take(next))
            .Where(id => players.Exists(player => player.RowKey == id)).ToArray();
        var activeIds = nextOrder.Where(id => active.Exists(player => player.RowKey == id)).ToArray();
        StartDiceLeg(room, nextOrder, activeIds);
        var opener = active.Find(player => player.RowKey == activeIds[0])!;
        return ("leg_start", JsonSerializer.SerializeToElement(
            new { leg = room.GetInt32("DiceLeg"), round = 1, starter = Text(opener, "DisplayName") },
            JsonOptions));
    }

    private static string[] ReadDiceOrder(TableEntity room) =>
        JsonSerializer.Deserialize<string[]>(Text(room, "DiceOrderJson") ?? "[]", JsonOptions) ?? [];

    private static (string Type, JsonElement Data)? PassDiceTurn(
        TableEntity room,
        string playerId,
        IReadOnlyList<TableEntity> players)
    {
        var passed = ReadPassedDicePlayers(room);
        passed.Add(playerId);
        room["DicePassedIdsJson"] = JsonSerializer.Serialize(passed, JsonOptions);
        return AdvanceDiceTurn(room, playerId, players);
    }

    // Takes the dice of a checked word out of the hand and moves on. Returns the event that follows the word, if any.
    private static (string Type, JsonElement Data)? PlayDiceTurn(
        TableEntity room,
        string playerId,
        IReadOnlyList<TableEntity> players,
        HashSet<string> playedIds,
        bool reachedTarget)
    {
        var hands = ReadDiceHands(room);
        var usedDice = ReadUsedDice(room);
        foreach (var tile in hands[playerId].Where(tile => playedIds.Contains(tile.Id)))
            usedDice.Add(tile.DieId!);
        hands[playerId].RemoveAll(tile => playedIds.Contains(tile.Id));
        room["DiceHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
        room["DiceUsedIdsJson"] = JsonSerializer.Serialize(usedDice, JsonOptions);
        // The current leg is played to its end first.
        if (reachedTarget) room["ScoreTargetReached"] = true;
        return DiceExhausted(usedDice)
            ? FinishDiceLeg(room, players, "dice_exhausted")
            : AdvanceDiceTurn(room, playerId, players);
    }

    // Moves on to the next player, round or leg. Returns the event that follows the turn, if any.
    // players: the active ones. Who was offline when the dice were dealt waits for the next deal.
    private static (string Type, JsonElement Data)? AdvanceDiceTurn(
        TableEntity room,
        string currentId,
        IReadOnlyList<TableEntity> players)
    {
        var order = ReadDiceOrder(room);
        var hands = ReadDiceHands(room);
        var active = order.Where(id => players.Any(player => player.RowKey == id)).ToArray();
        var withDice = active.Where(hands.ContainsKey).ToHashSet(StringComparer.Ordinal);
        var next = order.Skip(Array.IndexOf(order, currentId) + 1).FirstOrDefault(withDice.Contains);
        PassStarterDie(room, currentId, next ?? active.FirstOrDefault());
        if (next is not null)
        {
            room["DiceTurn"] = (room.GetInt64("DiceTurn") ?? 0) + 1;
            room["CurrentTurnParticipantId"] = next;
            SetTurnDeadline(room, DateTimeOffset.UtcNow);
            return null;
        }

        var options = RuleCode.TryDecode(StoredRulesCode(room), out var rules) ? RuleCode.Options(rules) : default;
        var allPassed = withDice.Count > 0 && withDice.IsSubsetOf(ReadPassedDicePlayers(room));
        if (allPassed && AllPassEndsGame(room, options.AllPassRule)) return FinishDiceLeg(room, players, "all_passed");
        if (!allPassed && !options.RefillHand) return FinishDiceLeg(room, players, "round_played");
        room["DiceTurn"] = (room.GetInt64("DiceTurn") ?? 0) + 1;
        DealDiceRound(room, active, redeal: allPassed);
        SetTurnDeadline(room, DateTimeOffset.UtcNow);
        return allPassed ? RedealEvent(room) : null;
    }

    // True if new dice lie directly on both sides of a vowel that was on the board before.
    private static bool EnclosesVowel(
        Dictionary<(int Row, int Column), BoardLetter> boardBefore,
        HashSet<(int Row, int Column)> placed) =>
        boardBefore.Any(entry =>
            BoardVowels.Contains(entry.Value.Tile.GetProperty("face").GetString())
            && BoardDirections.Any(direction =>
                placed.Contains((entry.Key.Row - direction.Row, entry.Key.Column - direction.Column))
                && placed.Contains((entry.Key.Row + direction.Row, entry.Key.Column + direction.Column))));

    private static int EnclosedVowelPenalty(EnclosedVowelRule rule) => rule switch
    {
        EnclosedVowelRule.TwoPointsOff => 2,
        EnclosedVowelRule.FourPointsOff => 4,
        _ => 0
    };
}
