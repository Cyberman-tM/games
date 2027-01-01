using System.Text.Json;

namespace KlingonGames.Api;

// Board geometry, formed words and tile scores.
public sealed partial class GameFunctions
{
    private sealed record BoardLetter(JsonElement Tile, string? OwnerId, bool IsStarter, long Sequence = 0);

    private static Dictionary<(int Row, int Column), BoardLetter> BuildBoard(IEnumerable<HistoryEventDto> entries)
    {
        var board = new Dictionary<(int Row, int Column), BoardLetter>();
        foreach (var entry in entries)
        {
            // Each leg of Scrabble Dice starts with an empty board.
            if (entry.Type == "leg_start") board.Clear();
            if (entry.Type is not ("word" or "starter") ||
                !entry.Data.TryGetProperty("tiles", out var tiles) || tiles.ValueKind != JsonValueKind.Array) continue;
            foreach (var tile in tiles.EnumerateArray())
                if (TryGetBoardPosition(tile, out var position) &&
                    tile.TryGetProperty("consonant", out var consonant) &&
                    consonant.ValueKind == JsonValueKind.String &&
                    tile.TryGetProperty("face", out var face) &&
                    face.ValueKind == JsonValueKind.String)
                    board[position] = new(tile, entry.ActorId, entry.Type == "starter", entry.Sequence);
        }
        return board;
    }

    private static readonly (int Row, int Column)[] BoardDirections = [(0, 1), (1, 0)];
    private static readonly string[] BoardVowels = ["a", "e", "I", "o", "u"];
    private static readonly int[] BoardHalfWidths = [9, 10, 10, 10, 10, 10, 9, 8, 8, 7, 7, 4];

    private static bool IsPlayableBoardField((int Row, int Column) position, bool dice) =>
        dice ? position.Row < 7 && position.Column <= 13 :
        position.Row == 0
            ? position.Column is <= 9 or >= 13
            : Math.Abs(position.Column - 11) <= BoardHalfWidths[position.Row];

    private static bool PlacementConnectsToBoard(
        Dictionary<(int Row, int Column), BoardLetter> board, HashSet<(int Row, int Column)> placedPositions)
    {
        var remaining = new HashSet<(int Row, int Column)>(placedPositions);
        var connected = new Queue<(int Row, int Column)>(
            placedPositions.Where(position => Neighbors(position).Any(board.ContainsKey)));
        while (connected.TryDequeue(out var position))
        {
            if (!remaining.Remove(position)) continue;
            foreach (var neighbor in Neighbors(position))
                if (remaining.Contains(neighbor)) connected.Enqueue(neighbor);
        }
        return remaining.Count == 0;
    }

    private static IEnumerable<(int Row, int Column)> Neighbors((int Row, int Column) position)
    {
        foreach (var (row, column) in BoardDirections)
        {
            yield return (position.Row - row, position.Column - column);
            yield return (position.Row + row, position.Column + column);
        }
    }

    private static bool TryGetBoardPosition(JsonElement tile, out (int Row, int Column) position)
    {
        position = default;
        if (tile.ValueKind != JsonValueKind.Object ||
            !TryGetNumber(tile, "row", out var row) ||
            !TryGetNumber(tile, "column", out var column) ||
            row is < 0 or > 11 ||
            column is < 1 or > 21)
            return false;
        position = (row, column);
        return true;
    }

    private static bool TryGetNumber(JsonElement tile, string name, out int number)
    {
        number = 0;
        return tile.TryGetProperty(name, out var value)
            && value.ValueKind == JsonValueKind.Number
            && value.TryGetInt32(out number);
    }

    private static List<List<(int Row, int Column)>> FormedWords(
        Dictionary<(int Row, int Column), BoardLetter> board, HashSet<(int Row, int Column)> placedPositions)
    {
        var words = new List<List<(int Row, int Column)>>();
        var seen = new HashSet<(int Row, int Column, bool Horizontal)>();
        foreach (var position in placedPositions)
        {
            foreach (var direction in BoardDirections)
            {
                var (row, column) = position;
                while (board.ContainsKey((row - direction.Row, column - direction.Column)))
                {
                    row -= direction.Row;
                    column -= direction.Column;
                }
                if (!seen.Add((row, column, direction.Row == 0))) continue;
                var word = new List<(int Row, int Column)>();
                while (board.ContainsKey((row, column)))
                {
                    word.Add((row, column));
                    row += direction.Row;
                    column += direction.Column;
                }
                if (word.Count >= 2) words.Add(word);
            }
        }
        return words;
    }

    private static bool ScoresExistingTile(BoardLetter tile, string playerId, ScoringScope scope)
    {
        if (tile.IsStarter)
            return scope is ScoringScope.NewOwnTilesAndStarter or ScoringScope.NewOwnTilesStarterAndForeign
                or ScoringScope.AllOwnTilesAndStarter or ScoringScope.AllOwnTilesStarterAndForeign;
        return tile.OwnerId == playerId
            ? scope is ScoringScope.AllOwnTiles
                or ScoringScope.AllOwnTilesAndStarter
                or ScoringScope.AllOwnTilesStarterAndForeign
            : scope is ScoringScope.NewOwnTilesStarterAndForeign or ScoringScope.AllOwnTilesStarterAndForeign;
    }

    // The starter die never scores, it only helps to form the first word.
    private static int ScoreTile(JsonElement tile)
    {
        if (tile.TryGetProperty("dieId", out var dieId) && dieId.GetString() == "00") return 0;
        var face = tile.GetProperty("face").GetString();
        return face is not null && TilePoints.TryGetValue(face, out var points) ? points : 0;
    }
}
