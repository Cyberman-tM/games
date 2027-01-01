using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Azure;
using Azure.Data.Tables;
using Azure.Storage.Blobs;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

// Storage access, shared settings and small helpers. The other GameFunctions.*.cs files hold the topics.
public sealed partial class GameFunctions
{
    private readonly TableClient rooms = new(Environment.GetEnvironmentVariable("AzureWebJobsStorage"), "Rooms");

    private readonly TableClient participants = new(
        Environment.GetEnvironmentVariable("AzureWebJobsStorage"),
        "Participants");

    private readonly TableClient nameClaims = new(
        Environment.GetEnvironmentVariable("AzureWebJobsStorage"),
        "NameClaims");

    private readonly TableClient blockedNames = new(
        Environment.GetEnvironmentVariable("AzureWebJobsStorage"),
        "BlockedNames");

    private readonly TableClient managedAvatars = new(
        Environment.GetEnvironmentVariable("AzureWebJobsStorage"),
        "ManagedProfiles");

    private readonly BlobContainerClient? signals;
    private readonly BlobContainerClient? comments;
    private readonly BlobContainerClient? history;
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    // For requests: null in a field that needs a value is an error.
    private static readonly JsonSerializerOptions InputOptions = new(JsonOptions) { RespectNullableAnnotations = true };
    private static readonly TimeSpan OnlineWindow = TimeSpan.FromSeconds(15);
    private static readonly TimeSpan OfflinePlayerTimeout = TimeSpan.FromMinutes(1);
    private static readonly TimeSpan AbandonedRoomTimeout = TimeSpan.FromMinutes(1);
    private static readonly TimeSpan InactiveRoomTimeout = TimeSpan.FromHours(2);
    private const int MaxOpenRooms = 50;
    private const int DefaultMaxSpectators = 20; // An admin can set another limit for a single room.
    private const int HighestMaxSpectators = 100;
    private const int MaxRoomsClosedPerRequest = 5;
    private const int MaxRoomsCleanedPerRequest = 1;
    private static readonly TimeSpan ExpiredRoomRetention = TimeSpan.FromDays(1);
    private const int MaxRoomRowsDeletedPerRequest = 5;
    private const string ApiVersion = "1.0";
    // The build adds the Git commit to this version by itself.
    private static readonly string BackendVersion = typeof(GameFunctions).Assembly
        .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "unknown";
    private const int MaxDisplayNameLength = 20;

    private static readonly ParticipantDto SystemParticipant = new("system-beq", "beq", "spectator", true, false,
        new ParticipantProfile(
            "beq",
            Language: "",
            Avatar: new AvatarConfig(Type: "system", Url: "assets/avatar-beq.png")),
        IsSystem: true);

    private static readonly IReadOnlyDictionary<string, int> TilePoints = new Dictionary<string, int>(
        StringComparer.Ordinal)
    {
        ["n"] = 1, ["H"] = 1, ["'"] = 1, ["r"] = 2, ["q"] = 2, ["m"] = 2, ["p"] = 2, ["j"] = 2, ["S"] = 2, ["D"] = 2,
        ["l"] = 2, ["gh"] = 2, ["b"] = 3, ["tlh"] = 3, ["ch"] = 3, ["Q"] = 3, ["v"] = 3, ["ng"] = 3, ["y"] = 3,
        ["w"] = 3, ["t"] = 3
    };

    private sealed record DiceSet(string?[] Vowels, Dictionary<string, string[]> Dice, string[][] Starter);

    private static readonly Lazy<DiceSet> Dice = new(() =>
        JsonSerializer.Deserialize<DiceSet>(
            File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "data", "scrabble-dice.json")),
            JsonOptions)
        ?? throw new InvalidDataException("Scrabble Dice set is missing."));

    private static readonly Lock StorageLock = new();
    private static volatile bool storageReady;

    public GameFunctions()
    {
        var connection = Environment.GetEnvironmentVariable("SignalStorageConnection");
        if (!string.IsNullOrWhiteSpace(connection))
        {
            signals = new BlobContainerClient(connection, "signals");
            comments = new BlobContainerClient(connection, "comments");
            history = new BlobContainerClient(connection, "history");
        }
        CreateStorageOnce();
    }

    // Azure creates this class for every request, but the tables and containers only have to be created once.
    // After an error the next request tries it again.
    private void CreateStorageOnce()
    {
        if (storageReady) return;
        lock (StorageLock)
        {
            if (storageReady) return;
            foreach (var table in new[] { rooms, participants, nameClaims, blockedNames, managedAvatars, motifs })
                table.CreateIfNotExists();
            foreach (var container in new[] { signals, comments, history })
                container?.CreateIfNotExists();
            storageReady = true;
        }
    }

    private async Task<TableEntity?> Authenticate(HttpRequestData req, string code, bool includeLeaving = false)
    {
        if (SessionTokenHash(req) is not { } hash) return null;
        await foreach (var p in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()
            && x.GetString("SessionTokenHash") == hash))
        {
            var leaving = Text(p, "Role") == "leaving";
            if (leaving && !includeLeaving) continue;
            // Every request shows that the participant is online, before anything checks whose turn it is.
            if (!leaving) await Touch(p);
            return p;
        }
        return null;
    }

    private static string? SessionTokenHash(HttpRequestData req)
    {
        if (!req.Headers.TryGetValues("Authorization", out var values)) return null;
        var header = values.FirstOrDefault() ?? "";
        return header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase) ? Hash(header[7..].Trim()) : null;
    }

    private async Task<TableEntity?> FindRoom(string code)
    {
        var response = await rooms.GetEntityIfExistsAsync<TableEntity>("room", code.ToUpperInvariant());
        return response.HasValue ? response.Value : null;
    }

    // returningPlayer: plays again, no longer belongs to the departed players of the last game
    // and loses the old place in the saved turn order.
    private async Task<TableEntity> BumpRoom(string code, string? leaderIfNone = null, string? returningPlayer = null)
    {
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var room = (await rooms.GetEntityAsync<TableEntity>("room", code.ToUpperInvariant())).Value;
            if (leaderIfNone is not null && string.IsNullOrEmpty(Text(room, "OwnerParticipantId")))
                room["OwnerParticipantId"] = leaderIfNone;
            var departed = ReadDepartedPlayers(room);
            if (returningPlayer is not null && departed.Remove(returningPlayer))
                room["DepartedPlayersJson"] = JsonSerializer.Serialize(departed, JsonOptions);
            if (returningPlayer is not null) RemoveFromPlayerOrder(room, returningPlayer);
            room["Version"] = Version(room) + 1;
            room["LastActivityAt"] = DateTimeOffset.UtcNow;
            try
            {
                await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace);
                return room;
            }
            catch (RequestFailedException ex) when (ex.Status == 412) { }
        }
        throw new RequestFailedException(409, "Room version conflict.");
    }

    private async Task Touch(TableEntity participant)
    {
        var lastSeen = participant.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue;
        if (DateTimeOffset.UtcNow - lastSeen < TimeSpan.FromSeconds(5)) return;
        participant["LastSeen"] = DateTimeOffset.UtcNow;
        try { await participants.UpdateEntityAsync(participant, participant.ETag, TableUpdateMode.Replace); }
        catch (RequestFailedException ex) when (ex.Status is 404 or 412) { } // Another request was faster.
    }

    private static bool IsOnline(TableEntity participant)
        => IsNpc(participant)
            || DateTimeOffset.UtcNow - (participant.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue)
                < OnlineWindow;

    private static bool HumanOnline(IEnumerable<TableEntity> players) =>
        players.Any(player => !IsNpc(player) && IsOnline(player));

    // Only these players get turns and tiles. Without a human online the game waits for all of them.
    private static List<TableEntity> ActivePlayers(List<TableEntity> players) =>
        HumanOnline(players) ? players.FindAll(IsOnline) : players;

    private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));

    private static string? Text(TableEntity entity, string key)
        => entity.TryGetValue(key, out var value) ? value?.ToString() : null;

    private static long Version(TableEntity entity)
        => entity.TryGetValue("Version", out var value) && value is long version ? version : 0;

    private static string Lifecycle(TableEntity entity) => Text(entity, "RoomLifecycle") ?? "open";

    // After several attempts, the library reports all errors together as an AggregateException.
    private static bool IsStorageError(Exception error) =>
        error is RequestFailedException or AggregateException or OperationCanceledException;

    // Null if the content of the request is missing or does not fit.
    private static async Task<T?> ReadInput<T>(HttpRequestData req) where T : class
    {
        try { return await JsonSerializer.DeserializeAsync<T>(req.Body, InputOptions); }
        catch (JsonException) { return null; }
    }

    private static HttpResponseData Error(HttpRequestData req, HttpStatusCode status, string code)
        => Json(req, status, new { error = code }).Result;

    private static Task<HttpResponseData> Json(HttpRequestData req, HttpStatusCode status, object value)
    {
        var response = req.CreateResponse(status);
        response.Headers.Add("Content-Type", "application/json; charset=utf-8");
        response.Headers.Add("Cache-Control", "no-store");
        response.WriteString(JsonSerializer.Serialize(value, JsonOptions));
        return Task.FromResult(response);
    }
}
