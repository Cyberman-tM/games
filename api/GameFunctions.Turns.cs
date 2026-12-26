using System.Text.Json;
using Azure.Data.Tables;

namespace KlingonGames.Api;

// Turn order, time limits and the end of a Scrabble game.
public sealed partial class GameFunctions
{
    private static readonly int[] TurnTimeProfiles = [0, 1, 2, 5, 10, 15, 30];

    private static int TurnTimeSecondsForRules(RuleCodeValue rules, int customMinutes)
    {
        var profile = RuleCode.Options(rules).TurnTimeProfile;
        return (profile == 7 ? Math.Max(1, customMinutes) : TurnTimeProfiles[profile]) * 60;
    }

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

    private static void SetTurnDeadline(TableEntity room, DateTimeOffset now)
    {
        var limit = TurnTimeLimitSeconds(room);
        if (limit > 0 && !string.IsNullOrWhiteSpace(Text(room, "CurrentTurnParticipantId")))
            room["TurnDeadline"] = now.AddSeconds(limit);
        else room.Remove("TurnDeadline");
    }

    private static int? TotalTimeLimitSeconds(TableEntity room) =>
        RuleCode.TryDecode(StoredRulesCode(room), out var rules)
            ? RuleCode.TotalTimeLimitMinutes(RuleCode.Options(rules), room.GetInt32("CustomTotalTimeLimitMinutes")) * 60
            : null;

    private static int? RoundLimit(TableEntity room) =>
        RuleCode.TryDecode(StoredRulesCode(room), out var rules)
            ? RuleCode.RoundLimit(RuleCode.Options(rules), room.GetInt32("CustomRoundLimit"))
            : null;

    private static int ScrabbleRound(TableEntity room) => room.GetInt32("ScrabbleRound") ?? 1;

    private static bool TotalTimeExpired(TableEntity room, DateTimeOffset now) =>
        RoomGameKey(room) == "scrabble" && TotalTimeLimitSeconds(room) is int seconds &&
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
        SetTurnDeadline(room, DateTimeOffset.UtcNow);
        return null;
    }

    private async Task<TableEntity> ExpireTurnIfNeeded(string code, TableEntity room)
    {
        if (GameStatus(room) != "active" || history is null) return room;
        var now = DateTimeOffset.UtcNow;
        if (TotalTimeExpired(room, now))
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
        var deadline = room.GetDateTimeOffset("TurnDeadline");
        var currentId = Text(room, "CurrentTurnParticipantId");
        if (TurnTimeLimitSeconds(room) <= 0
            || deadline is null
            || deadline > now
            || string.IsNullOrWhiteSpace(currentId))
            return room;
        var players = new List<TableEntity>();
        await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()
            && x.GetString("Role") == "player"))
            players.Add(player);
        var ordered = PlayersInTurnOrder(room, players);
        var currentIndex = ordered.FindIndex(p => p.RowKey == currentId);
        if (currentIndex < 0 || ordered.Count == 0) return room;
        var next = ordered[(currentIndex + 1) % ordered.Count];
        var round = ScrabbleRound(room);
        room.Remove("ScrabblePassedIdsJson");
        var followUp = AdvanceScrabbleTurn(room, next.RowKey, currentIndex == ordered.Count - 1);
        var data = JsonSerializer.SerializeToElement(new
        {
            reason = "time_expired",
            skippedParticipantId = currentId,
            skippedDisplayName = Text(ordered[currentIndex], "DisplayName"),
            timeLimitSeconds = TurnTimeLimitSeconds(room),
            round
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
            followUp: followUp);
        return saved is null ? (await rooms.GetEntityAsync<TableEntity>("room", code.ToUpperInvariant())).Value : room;
    }
}
