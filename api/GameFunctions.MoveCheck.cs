using System.Text.Json;

namespace KlingonGames.Api;

// Checks the tiles of a move against the rules and counts the points.
// Nothing here reads or changes stored data, so a move can be checked without playing it.
public sealed partial class GameFunctions
{
    private sealed record MoveWord(string Word, JsonElement[] Tiles);

    // Points: what the player gets, with penalty, bonus and hint penalty already included.
    private sealed record CheckedMove(
        JsonElement Tiles,
        HashSet<string> PlayedIds,
        MoveWord[] Words,
        KlingonWordMatch[] Dictionaries,
        int Points,
        int Penalty,
        int Bonus,
        int HintPenalty)
    {
        public string Word => string.Join(" ", Words.Select(item => item.Word));
    }

    private sealed record PlacedTiles(
        JsonElement Tiles,
        HashSet<(int Row, int Column)> Positions,
        HashSet<string> Ids);

    // Returns either the move or the error code for the client.
    // The new tiles are added to the board. handSize: size of a full hand, only used by Scrabble.
    private static (CheckedMove? Move, string? Error) EvaluateMove(
        JsonElement submittedTiles,
        Dictionary<(int Row, int Column), BoardLetter> board,
        IReadOnlyCollection<TileDto> hand,
        RuleOptions options,
        int handSize,
        bool dice,
        string playerId,
        bool withHint)
    {
        var (placed, tileError) = ReadPlacedTiles(submittedTiles, board, hand, dice);
        if (placed is null) return (null, tileError);
        var positions = placed.Positions;
        if (PlacementError(board, positions, hand.Count, options) is { } placementError) return (null, placementError);
        var enclosesVowel = dice && EnclosesVowel(board, positions);
        if (enclosesVowel && options.EnclosedVowelRule == EnclosedVowelRule.Forbidden) return (null, "vowel_enclosed");

        foreach (var tile in placed.Tiles.EnumerateArray())
            if (TryGetBoardPosition(tile, out var position)) board[position] = new(tile, playerId, false);
        var formedWords = FormedWords(board, positions);
        if (!positions.IsSubsetOf(formedWords.SelectMany(word => word))) return (null, "tile_must_form_word");
        if (!options.AllowMultipleWords && !formedWords.Any(word => positions.IsSubsetOf(word)))
            return (null, "multiple_words_not_allowed");
        var words = formedWords
            .Select(word => word.Select(position => board[position].Tile).ToArray())
            .Select(tiles => new MoveWord(
                string.Concat(tiles.Select(tile => tile.GetProperty("face").GetString())),
                tiles))
            .ToArray();
        if (words.Any(item => item.Word.Length > 200)) return (null, "payload_too_large");
        foreach (var item in words)
            if (KlingonDictionary.WordError(item.Word) is { } wordError) return (null, wordError);

        var wordPoints = formedWords.Sum(word => word
            .Where(position => positions.Contains(position)
                || ScoresExistingTile(board[position], playerId, options.ScoringScope))
            .Sum(position => ScoreTile(board[position].Tile)));
        // A penalty never takes away points of earlier turns.
        var penalty = enclosesVowel ? Math.Min(wordPoints, EnclosedVowelPenalty(options.EnclosedVowelRule)) : 0;
        var bonus = FullHandBonus(options, positions.Count, hand.Count, handSize);
        var fullPoints = wordPoints - penalty + bonus;
        var hintPenalty = withHint ? HintPenalty(options, fullPoints) : 0;
        return (new(
            placed.Tiles,
            placed.Ids,
            words,
            words.Select(item => KlingonDictionary.Lookup(item.Word)).ToArray(),
            fullPoints - hintPenalty,
            penalty,
            bonus,
            hintPenalty), null);
    }

    // Every tile needs a free field and has to be in the hand of the player.
    private static (PlacedTiles? Placed, string? Error) ReadPlacedTiles(
        JsonElement submittedTiles,
        Dictionary<(int Row, int Column), BoardLetter> board,
        IReadOnlyCollection<TileDto> hand,
        bool dice)
    {
        var positions = new HashSet<(int Row, int Column)>();
        var ids = new HashSet<string>(StringComparer.Ordinal);
        var handById = hand.ToDictionary(tile => tile.Id, StringComparer.Ordinal);
        // Only checked values go on, so nothing else from the request gets stored.
        var tiles = new List<object>();
        foreach (var tile in submittedTiles.EnumerateArray())
        {
            if (!TryGetBoardPosition(tile, out var position)
                || !IsPlayableBoardField(position, dice)
                || board.ContainsKey(position)
                || TileText(tile, "consonant") is not { } letter
                || !TilePoints.ContainsKey(letter)
                || TileText(tile, "face") is not { } face
                || (!dice && face != letter && !BoardVowels.Contains(face))
                || !positions.Add(position))
                return (null, "invalid_request");
            if (TileText(tile, "id") is not { } id
                || !handById.TryGetValue(id, out var handTile)
                || handTile.Consonant != letter
                || !ids.Add(id))
                return (null, "tile_not_in_hand");
            if (!dice)
            {
                tiles.Add(new { id, row = position.Row, column = position.Column, consonant = letter, face });
                continue;
            }
            if (face != letter && face != handTile.Vowel && face != handTile.AlternateConsonant)
                return (null, "invalid_request");
            // The sides of a die come from the stored hand, not from the client.
            tiles.Add(new
            {
                id,
                row = position.Row,
                column = position.Column,
                consonant = letter,
                face,
                vowel = handTile.Vowel,
                dieId = handTile.DieId,
                alternateConsonant = handTile.AlternateConsonant
            });
        }
        if (positions.Count == 0) return (null, "invalid_request");
        return (new(JsonSerializer.SerializeToElement(tiles, JsonOptions), positions, ids), null);
    }

    private static string? TileText(JsonElement tile, string name) =>
        tile.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    // The rules for the position and number of the tiles, before looking at words.
    private static string? PlacementError(
        Dictionary<(int Row, int Column), BoardLetter> board,
        HashSet<(int Row, int Column)> positions,
        int handTiles,
        RuleOptions options)
    {
        if (board.Count != 0 && !PlacementConnectsToBoard(board, positions)) return "word_must_connect";
        if (options.MinimumTwoDice && positions.Count < 2 && handTiles >= 2) return "two_dice_required";
        if (options.FirstWordAllDice && board.Count == 0 && positions.Count < handTiles) return "all_dice_required";
        return null;
    }

    // Half of the points of the turn. With an odd number, the player keeps the larger half.
    private static int HintPenalty(RuleOptions options, int points) =>
        options.HintHalvesPoints && options.WordHintRule != WordHintRule.Forbidden ? points / 2 : 0;

    // Only a hand that was full before the turn counts, not the last few tiles at the end of a game.
    private static int FullHandBonus(RuleOptions options, int placedTiles, int handTiles, int handSize) =>
        placedTiles == handTiles && handTiles == handSize ? options.FullHandBonusPerTile * placedTiles : 0;
}
