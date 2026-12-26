using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using Azure;
using Azure.Data.Tables;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

// Tile bag and the players' hands.
public sealed partial class GameFunctions
{
    [Function("GetHand")]
    public async Task<HttpResponseData> GetHand(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "rooms/{code}/hand")] HttpRequestData req,
        string code)
    {
        var participant = await Authenticate(req, code);
        if (participant is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        if (RoomGameKey(room) == "dice")
        {
            var diceHand = GameStatus(room) == "waiting"
                ? null
                : ReadDiceHands(room).GetValueOrDefault(participant.RowKey);
            return await Json(req, HttpStatusCode.OK, new PrivateHandDto(diceHand ?? [], diceHand is not null));
        }
        var tiles = GameStatus(room) == "waiting" ? null : ScrabbleHand(room, participant, ReadScrabbleHands(room));
        return await Json(req, HttpStatusCode.OK, new PrivateHandDto(tiles ?? [], tiles is not null));
    }

    private static List<string> CreateBag(TileSetDefinition tileSet)
        => tileSet.Counts.SelectMany(item => Enumerable.Repeat(item.Key, item.Value)).ToList();

    private static List<TileDto> ReadHand(TableEntity participant) =>
        JsonSerializer.Deserialize<List<TileDto>>(Text(participant, "HandJson") ?? "[]", JsonOptions) ?? new();

    private static Dictionary<string, List<TileDto>>? ReadScrabbleHands(TableEntity room) =>
        Text(room, "ScrabbleHandsJson") is { } json
            ? JsonSerializer.Deserialize<Dictionary<string, List<TileDto>>>(json, JsonOptions)
            : null;

    private static List<TileDto>? ScrabbleHand(
        TableEntity room,
        TableEntity participant,
        Dictionary<string, List<TileDto>>? hands) =>
        hands is not null ? hands.GetValueOrDefault(participant.RowKey) :
        HasHandForGame(participant, Text(room, "GameId")) ? ReadHand(participant) : null;

    private static void RedealScrabbleHands(TableEntity room, List<TableEntity> ordered, int handSize)
    {
        var oldHands = ReadScrabbleHands(room);
        var bag = JsonSerializer.Deserialize<List<string>>(Text(room, "BagJson") ?? "[]", JsonOptions) ?? new();
        foreach (var player in ordered)
            if (ScrabbleHand(room, player, oldHands) is { } hand)
                bag.AddRange(hand.Select(tile => tile.Consonant));
        var hands = ordered.ToDictionary(player => player.RowKey, _ => DrawHand(bag, handSize));
        room["ScrabbleHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
        room["BagJson"] = JsonSerializer.Serialize(bag, JsonOptions);
    }

    private static bool HasHandForGame(TableEntity participant, string? gameId) =>
        (Text(participant, "HandGameId") ?? "") == (gameId ?? "") && participant.GetBoolean("HandGranted") == true;

    private Task StoreHand(TableEntity participant, IReadOnlyList<TileDto> hand, string? gameId, ETag etag = default) =>
        participants.UpdateEntityAsync(new TableEntity(participant.PartitionKey, participant.RowKey)
        {
            ["HandJson"] = JsonSerializer.Serialize(hand, JsonOptions),
            ["HandGranted"] = true,
            ["HandGameId"] = gameId ?? ""
        }, etag == default ? ETag.All : etag, TableUpdateMode.Merge);

    private async Task<bool> StoreTurnHand(TableEntity participant, IReadOnlyList<TileDto> hand, string? gameId)
    {
        for (var attempt = 0; attempt < 5; attempt++)
        {
            if (!HasHandForGame(participant, gameId)) return false;
            try
            {
                await StoreHand(participant, hand, gameId, participant.ETag);
                return true;
            }
            catch (RequestFailedException ex) when (ex.Status == 404) { return false; }
            catch (RequestFailedException ex) when (ex.Status == 412)
            {
                var latest = await participants.GetEntityIfExistsAsync<TableEntity>(participant.PartitionKey, participant.RowKey);
                if (!latest.HasValue) return false;
                participant = latest.Value!;
            }
        }
        throw new RequestFailedException(409, "Participant hand conflict.");
    }

    private static IReadOnlyList<TileDto> DrawHand(List<string> bag, int count)
    {
        var hand = new List<TileDto>();
        while (hand.Count < count && bag.Count > 0)
        {
            var index = RandomNumberGenerator.GetInt32(bag.Count);
            var consonant = bag[index];
            bag.RemoveAt(index);
            hand.Add(new(Guid.NewGuid().ToString("N"), consonant, TilePoints[consonant]));
        }
        return hand;
    }
}
