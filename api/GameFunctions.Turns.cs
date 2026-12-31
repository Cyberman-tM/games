using System.Text.Json;
using Azure.Data.Tables;

namespace KlingonGames.Api;

// Turn order, time limits and the end of a Scrabble game.
public sealed partial class GameFunctions
{
    private static int TurnTimeSecondsForRules(RuleCodeValue rules, int customMinutes) =>
        RuleCode.TurnTimeMinutes(rules, customMinutes) * 60;

    private static int TurnTimeLimitSeconds(TableEntity room)
    {
        var customMinutes = room.TryGetValue("TurnTimeLimitSeconds", out var value) && value is int seconds
            ? seconds / 60
            : 0;
        return RuleCode.TryDecode(StoredRulesCode(room), out var rules)
            ? TurnTimeSecondsForRules(rules, customMinutes)
            : 0;
    }

    private static int? ScoreTargetPoints(TableEntity room) =>
        RuleCode.TryDecode(StoredRulesCode(room), out var rules)
            ? RuleCode.ScoreTargetPoints(rules, room.GetInt32("CustomScoreTargetPoints"))
            : null;

    // In Boggle nobody is on turn. The deadline is the end of the leg for everyone.
    private static void SetTurnDeadline(TableEntity room, DateTimeOffset now)
    {
        var limit = TurnTimeLimitSeconds(room);
        var isRunning = RoomGameKey(room) == "boggle"
            || !string.IsNullOrWhiteSpace(Text(room, "CurrentTurnParticipantId"));
        if (limit > 0 && isRunning)
            room["TurnDeadline"] = now.AddSeconds(limit);
        else room.Remove("TurnDeadline");
    }

    private static int? TotalTimeLimitSeconds(TableEntity room) =>
        RuleCode.TryDecode(StoredRulesCode(room), out var rules)
            ? RuleCode.TotalTimeLimitMinutes(rules, room.GetInt32("CustomTotalTimeLimitMinutes")) * 60
            : null;

    private static int? RoundLimit(TableEntity room) =>
        RuleCode.TryDecode(StoredRulesCode(room), out var rules)
            ? RuleCode.RoundLimit(rules, room.GetInt32("CustomRoundLimit"))
            : null;

    private static int ScrabbleRound(TableEntity room) => room.GetInt32("ScrabbleRound") ?? 1;

    private static int? CurrentRound(TableEntity room) =>
        RoomGameKey(room) == "dice" ? room.GetInt32("DiceRound") : ScrabbleRound(room);

    // Scrabble ends as soon as the time is up. Dice finishes the current leg first, see FinishDiceLeg.
    private static bool ScrabbleTimeExpired(TableEntity room, DateTimeOffset now) =>
        RoomGameKey(room) == "scrabble" && TotalTimeExpired(room, now);

    private static bool TotalTimeExpired(TableEntity room, DateTimeOffset now) =>
        TotalTimeLimitSeconds(room) is int seconds &&
        room.GetDateTimeOffset("StartedAt") is { } start && start.AddSeconds(seconds) <= now;

    private static (string Type, JsonElement Data) EndScrabbleGame(TableEntity room, string reason)
    {
        room["GameStatus"] = "ended";
        room.Remove("CurrentTurnParticipantId");
        room.Remove("TurnDeadline");
        return ("game_end", JsonSerializer.SerializeToElement(new { reason }, JsonOptions));
    }

    private static (string Type, JsonElement Data)? AdvanceScrabbleTurn(TableEntity room, string nextPlayerId, bool completedRound)
    {
        if (completedRound)
        {
            var round = ScrabbleRound(room);
            if (RoundLimit(room) is int limit && round >= limit) return EndScrabbleGame(room, "round_limit_reached");
            room["ScrabbleRound"] = round + 1;
        }
        room["CurrentTurnParticipantId"] = nextPlayerId;
        DealMissingHand(room, nextPlayerId);
        SetTurnDeadline(room, DateTimeOffset.UtcNow);
        return null;
    }

    // Takes the tiles of a checked word out of the hand, refills it if the rules say so, and moves on.
    // Returns the event that follows the word, if any.
    private static (string Type, JsonElement Data)? PlayScrabbleTurn(
        TableEntity room,
        string playerId,
        List<TableEntity> ordered,
        HashSet<string> playedIds,
        bool reachedTarget,
        bool refillHand,
        int handSize)
    {
        var hands = ReadScrabbleHands(room);
        var hand = hands[playerId];
        hand.RemoveAll(tile => playedIds.Contains(tile.Id));
        var bag = JsonSerializer.Deserialize<List<string>>(Text(room, "BagJson") ?? "[]", JsonOptions) ?? new();
        if (refillHand) hand.AddRange(DrawHand(bag, handSize - hand.Count));
        // The next turn may deal a hand, so the hand and the bag have to be stored before.
        room["BagJson"] = JsonSerializer.Serialize(bag, JsonOptions);
        room["ScrabbleHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
        room.Remove("ScrabblePassedIdsJson");
        if (reachedTarget) return EndScrabbleGame(room, "score_target_reached");
        if (hand.Count == 0) return EndScrabbleGame(room, "hand_emptied");
        var index = ordered.FindIndex(player => player.RowKey == playerId);
        var nextPlayerId = ordered[(index + 1) % ordered.Count].RowKey;
        return AdvanceScrabbleTurn(room, nextPlayerId, index == ordered.Count - 1);
    }

    // Saves a pass and returns the event that follows it, if any.
    private static (string Type, JsonElement Data)? PassScrabbleTurn(
        TableEntity room,
        string playerId,
        List<TableEntity> ordered,
        AllPassRule rule,
        int handSize)
    {
        var index = ordered.FindIndex(player => player.RowKey == playerId);
        var nextPlayerId = ordered[(index + 1) % ordered.Count].RowKey;
        var roundLimitEnd = AdvanceScrabbleTurn(room, nextPlayerId, index == ordered.Count - 1);
        var passed = JsonSerializer.Deserialize<HashSet<string>>(
            Text(room, "ScrabblePassedIdsJson") ?? "[]",
            JsonOptions) ?? new();
        passed.Add(playerId);
        room.Remove("ScrabblePassedIdsJson");
        if (roundLimitEnd is not null) return roundLimitEnd;
        if (!ordered.All(player => passed.Contains(player.RowKey)))
        {
            room["ScrabblePassedIdsJson"] = JsonSerializer.Serialize(passed, JsonOptions);
            return null;
        }
        if (AllPassEndsGame(room, rule)) return EndScrabbleGame(room, "all_passed");
        RedealScrabbleHands(room, ordered, handSize);
        return RedealEvent(room);
    }

    // Counts how often everyone has passed. A word resets the count if only passes in a row matter.
    private static bool AllPassEndsGame(TableEntity room, AllPassRule rule)
    {
        var count = (room.GetInt32("AllPassCount") ?? 0) + 1;
        room["AllPassCount"] = count;
        return rule == AllPassRule.EndGame || (rule != AllPassRule.Redeal && count >= 2);
    }

    // The event follows the pass in the history, so its sequence is two after the current one.
    private static (string Type, JsonElement Data) RedealEvent(TableEntity room)
    {
        room["RedealSequence"] = (room.GetInt64("HistorySequence") ?? 0) + 2;
        return ("redeal", JsonSerializer.SerializeToElement(new { reason = "all_passed" }, JsonOptions));
    }

    private async Task<TableEntity> ExpireTurnIfNeeded(string code, TableEntity room)
    {
        if (GameStatus(room) != "active" || history is null) return room;
        var now = DateTimeOffset.UtcNow;
        if (RoomGameKey(room) == "boggle") return await FinishBoggleLegIfDue(code, room, now);
        if (ScrabbleTimeExpired(room, now))
        {
            var end = EndScrabbleGame(room, "total_time_expired");
            var savedEnd = await AppendHistory(
                code,
                room,
                end.Type,
                "scrabble",
                Text(room, "GameId"),
                null,
                null,
                end.Data);
            return savedEnd is null
                ? (await rooms.GetEntityAsync<TableEntity>("room", code.ToUpperInvariant())).Value
                : room;
        }
        var currentId = Text(room, "CurrentTurnParticipantId");
        if (string.IsNullOrWhiteSpace(currentId)) return room;
        var timeExpired = TurnTimeLimitSeconds(room) > 0 && room.GetDateTimeOffset("TurnDeadline") <= now;
        var current = await participants.GetEntityIfExistsAsync<TableEntity>(code.ToUpperInvariant(), currentId);
        var offline = current.HasValue && !IsOnline(current.Value!);
        if (!timeExpired && !offline) return room;
        var players = new List<TableEntity>();
        await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()
            && x.GetString("Role") == "player"))
            players.Add(player);
        if (!HumanOnline(players)) return room;
        var active = ActivePlayers(players);
        var ordered = PlayersInTurnOrder(room, players.Where(p => p.RowKey == currentId || active.Contains(p)));
        var currentIndex = ordered.FindIndex(p => p.RowKey == currentId);
        if (currentIndex < 0) return room;
        var dice = RoomGameKey(room) == "dice";
        var round = CurrentRound(room);
        var leg = room.GetInt32("DiceLeg");
        var hand = PrivateHand(room, ordered[currentIndex]).Tiles;
        (string Type, JsonElement Data)? followUp;
        // Being offline is no pass, so it neither completes nor breaks a round of passes.
        if (dice)
            followUp = offline ? AdvanceDiceTurn(room, currentId, active) : PassDiceTurn(room, currentId, active);
        else
        {
            var next = ordered[(currentIndex + 1) % ordered.Count];
            if (!offline) room.Remove("ScrabblePassedIdsJson");
            followUp = AdvanceScrabbleTurn(room, next.RowKey, currentIndex == ordered.Count - 1);
        }
        var data = JsonSerializer.SerializeToElement(new
        {
            reason = offline ? "player_offline" : "time_expired",
            skippedParticipantId = currentId,
            skippedDisplayName = Text(ordered[currentIndex], "DisplayName"),
            timeLimitSeconds = TurnTimeLimitSeconds(room),
            round,
            leg
        }, JsonOptions);
        var saved = await AppendHistory(
            code,
            room,
            "timeout",
            Text(room, "GameKey") ?? "scrabble",
            Text(room, "GameId") ?? "temporary",
            currentId,
            Text(ordered[currentIndex], "DisplayName"),
            data,
            followUp: followUp,
            hand: hand);
        return saved is null ? (await rooms.GetEntityAsync<TableEntity>("room", code.ToUpperInvariant())).Value : room;
    }
}
