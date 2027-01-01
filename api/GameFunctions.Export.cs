using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using Azure.Data.Tables;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

// The current or last game as a file, for replays, statistics and the like.
public sealed partial class GameFunctions
{
    // scripts/replay.mjs and frontend/replay/check-game.mjs read this format as well.
    private const int ExportFormatVersion = 2;

    // Writes the rules as names instead of numbers, so that the file explains itself.
    private static readonly JsonSerializerOptions ExportRuleOptions = new(JsonOptions)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) }
    };

    [Function("ExportGame")]
    public async Task<HttpResponseData> ExportGame(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "rooms/{code}/export")] HttpRequestData req,
        string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        if (await Authenticate(req, code) is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (history is null) return Error(req, HttpStatusCode.ServiceUnavailable, "history_unavailable");

        var people = new List<TableEntity>();
        await foreach (var person in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()))
            if (Text(person, "Role") is "player" or "spectator") people.Add(person);

        // During the game, the hands would tell the players what the others hold.
        var ended = GameStatus(room) == "ended";
        var events = await ReadHistory(code, room);
        var hands = RoomGameKey(room) == "dice" ? ReadDiceHands(room) : ReadScrabbleHands(room);
        return await Json(req, HttpStatusCode.OK, new GameExportDto(
            ExportFormatVersion,
            DateTimeOffset.UtcNow,
            ExportRoomName(room),
            RoomGameKey(room),
            Text(room, "GameId"),
            GameStatus(room),
            room.GetDateTimeOffset("GameBeganAt"),
            ExportRules(room),
            TilePoints,
            await ExportParticipants(room, people),
            PlayersInTurnOrder(room, people.Where(person => Text(person, "Role") == "player"))
                .Select(player => player.RowKey)
                .ToArray(),
            ended ? events : WithoutHands(events),
            ReadFinalStandings(room),
            ended ? hands : null));
    }

    // Null for a room without a name of its own. The name it gets instead contains the room code, and whoever
    // receives the file could use that to enter the room.
    private static string? ExportRoomName(TableEntity room) =>
        Text(room, "RoomName") is { } name && !name.Contains(room.RowKey, StringComparison.OrdinalIgnoreCase)
            ? name
            : null;

    // What the room state shows of the events.
    private static HistoryEventDto[] WithoutExportData(IEnumerable<HistoryEventDto> events) =>
        WithoutHands(events).Select(entry => entry with { ReactionTimes = null, HintUsedAt = null }).ToArray();

    private static HistoryEventDto[] WithoutHands(IEnumerable<HistoryEventDto> events) =>
        events.Select(entry => entry with { Hand = null }).ToArray();

    private static ExportRulesDto ExportRules(TableEntity room) => new(
        StoredRulesCode(room),
        RuleCode.TryDecode(StoredRulesCode(room), out var rules)
            ? JsonSerializer.SerializeToElement(RuleCode.Options(rules), ExportRuleOptions)
            : null,
        TurnTimeLimitSeconds(room),
        TotalTimeLimitSeconds(room),
        ScoreTargetPoints(room),
        RoundLimit(room));

    // Everyone in the room, because spectators react as well, and the players who left during the game.
    private static async Task<IReadOnlyList<ExportParticipantDto>> ExportParticipants(
        TableEntity room,
        List<TableEntity> people)
    {
        var departed = ReadDepartedPlayers(room);
        var departures = ReadDepartures(room);
        using var catalog = people.Exists(IsNpc)
            ? await ReadNpcCatalog()
            : null;
        var result = people.Select(person =>
        {
            var profile = ExportProfile(person);
            var hasDeparted = departed.ContainsKey(person.RowKey);
            return new ExportParticipantDto(
                person.RowKey,
                Text(person, "DisplayName") ?? "",
                Text(person, "Role")!,
                hasDeparted,
                profile?.Color,
                profile?.Avatar,
                IsNpc(person) ? ExportNpc(room, person, catalog!.RootElement) : null,
                profile?.Language,
                hasDeparted ? departures.GetValueOrDefault(person.RowKey)?.At : null);
        }).ToList();
        result.AddRange(departed
            .Where(player => !people.Exists(person => person.RowKey == player.Key))
            .Select(player =>
            {
                var departure = departures.GetValueOrDefault(player.Key);
                return new ExportParticipantDto(
                    player.Key,
                    player.Value,
                    "player",
                    Departed: true,
                    departure?.Color,
                    departure?.Avatar,
                    Language: departure?.Language,
                    DepartedAt: departure?.At);
            }));
        return result;
    }

    // The file may be passed on, so it leaves out what identifies a person outside of the game.
    private static ParticipantProfile? ExportProfile(TableEntity person)
    {
        var profile = JsonSerializer.Deserialize<ParticipantProfile>(Text(person, "ProfileJson") ?? "{}", JsonOptions);
        return profile is null
            ? null
            : profile with
            {
                Discord = null,
                Country = null,
                Avatar = profile.Avatar is { } avatar ? avatar with { Proof = null, GravatarHash = null } : null
            };
    }

    private static Dictionary<string, DepartureDto> ReadDepartures(TableEntity room) =>
        JsonSerializer.Deserialize<Dictionary<string, DepartureDto>>(
            Text(room, "DeparturesJson") ?? "{}",
            JsonOptions) ?? new();

    private static ExportNpcDto ExportNpc(TableEntity room, TableEntity npc, JsonElement catalog)
    {
        var catalogId = Text(npc, "NpcCatalogId");
        var profile = FindNpcProfile(catalog, catalogId);
        string? Field(string name) =>
            profile.ValueKind == JsonValueKind.Object
            && profile.TryGetProperty(name, out var value)
            && value.ValueKind == JsonValueKind.String
                ? value.GetString()
                : null;
        return new(catalogId, NpcDifficulty(npc, RoomGameKey(room)), Field("species"), Field("gender"), Field("notes"));
    }
}
