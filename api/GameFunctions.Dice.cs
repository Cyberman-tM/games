using System.Net;
using System.Text.Json;
using Azure;
using Azure.Data.Tables;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

// Rounds and dice of Scrabble Dice.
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

    private static (string Type, JsonElement Data) EndDiceGame(
        TableEntity room,
        string reason = "dice_exhausted")
    {
        room["GameStatus"] = "ended";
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
            TilePoints[side[0]],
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
        }
        else if (!unavailable.Contains("00") && Text(room, "StarterDieParticipantId") is { } starterId &&
                 hands.TryGetValue(starterId, out var starterHand) &&
                 previousHands.GetValueOrDefault(starterId)?.Find(tile => tile.DieId == "00") is { } starter)
        {
            starterHand.Add(redeal ? RollStarterDie() : starter);
        }
        room["DiceHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
        room.Remove("DicePassedIdsJson");
        room["DiceOrderJson"] = JsonSerializer.Serialize(playerIds, JsonOptions);
        room["DiceRound"] = round + 1;
        room["CurrentTurnParticipantId"] = playerIds.FirstOrDefault() ?? "";
    }

    // Saves a pass and returns the event that follows it, if any.
    private static (string Type, JsonElement Data)? PassDiceTurn(
        TableEntity room,
        string playerId,
        IReadOnlyList<TableEntity> ordered,
        AllPassRule rule)
    {
        var passed = ReadPassedDicePlayers(room);
        passed.Add(playerId);
        room["DicePassedIdsJson"] = JsonSerializer.Serialize(passed, JsonOptions);
        var allPassed = ordered.All(player => passed.Contains(player.RowKey));
        if (allPassed && AllPassEndsGame(room, rule)) return EndDiceGame(room, "all_passed");
        AdvanceDiceTurn(room, playerId, ordered, redeal: allPassed);
        SetTurnDeadline(room, DateTimeOffset.UtcNow);
        return allPassed ? RedealEvent(room) : null;
    }

    private static void AdvanceDiceTurn(
        TableEntity room,
        string currentId,
        IReadOnlyList<TableEntity> players,
        bool redeal = false)
    {
        var order = JsonSerializer.Deserialize<string[]>(Text(room, "DiceOrderJson") ?? "[]", JsonOptions) ?? [];
        var present = players.Select(player => player.RowKey).ToHashSet(StringComparer.Ordinal);
        var next = order.Skip(Array.IndexOf(order, currentId) + 1).FirstOrDefault(present.Contains);
        room["DiceTurn"] = (room.GetInt64("DiceTurn") ?? 0) + 1;
        if (next is null) DealDiceRound(room, order.Where(present.Contains).ToArray(), redeal);
        else room["CurrentTurnParticipantId"] = next;
    }
}
