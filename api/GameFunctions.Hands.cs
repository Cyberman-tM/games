using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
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
        return await Json(req, HttpStatusCode.OK, PrivateHand(room, participant));
    }

    private static PrivateHandDto PrivateHand(TableEntity room, TableEntity participant)
    {
        if (GameStatus(room) == "waiting") return new([], false);
        var hands = RoomGameKey(room) == "dice" ? ReadDiceHands(room) : ReadScrabbleHands(room);
        var tiles = hands.GetValueOrDefault(participant.RowKey);
        return new(tiles ?? [], tiles is not null);
    }

    private static List<string> CreateBag(TileSetDefinition tileSet)
        => tileSet.Counts.SelectMany(item => Enumerable.Repeat(item.Key, item.Value)).ToList();

    private static Dictionary<string, List<TileDto>> ReadScrabbleHands(TableEntity room) =>
        JsonSerializer.Deserialize<Dictionary<string, List<TileDto>>>(
            Text(room, "ScrabbleHandsJson") ?? "{}",
            JsonOptions) ?? new();

    // A player who was offline when the hands were dealt gets one with the first turn after coming back.
    private static void DealMissingHand(TableEntity room, string playerId)
    {
        var hands = ReadScrabbleHands(room);
        if (hands.ContainsKey(playerId) || ResolveTileSet(room) is not { } tileSet) return;
        var bag = JsonSerializer.Deserialize<List<string>>(Text(room, "BagJson") ?? "[]", JsonOptions) ?? new();
        hands[playerId] = [.. DrawHand(bag, tileSet.HandSize)];
        room["ScrabbleHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
        room["BagJson"] = JsonSerializer.Serialize(bag, JsonOptions);
    }

    // All hands go back into the bag, also those of offline players. Only the given players get new ones.
    private static void RedealScrabbleHands(TableEntity room, List<TableEntity> ordered, int handSize)
    {
        var bag = JsonSerializer.Deserialize<List<string>>(Text(room, "BagJson") ?? "[]", JsonOptions) ?? new();
        foreach (var hand in ReadScrabbleHands(room).Values) bag.AddRange(hand.Select(tile => tile.Consonant));
        var hands = ordered.ToDictionary(player => player.RowKey, _ => DrawHand(bag, handSize));
        room["ScrabbleHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
        room["BagJson"] = JsonSerializer.Serialize(bag, JsonOptions);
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
