namespace KlingonGames.Api;

public sealed record GameDefinition(string Key, string DefaultRulesCode, bool HasStarterTile, bool SupportsNpcs);

// What each game offers. A new game gets its entry here and in frontend/js/games.js.
public static class GameCatalog
{
    public static readonly GameDefinition Scrabble =
        new("scrabble", RuleCode.Default, HasStarterTile: true, SupportsNpcs: true);

    public static readonly GameDefinition Dice =
        new("dice", RuleCode.DiceDefault, HasStarterTile: false, SupportsNpcs: true);

    public static readonly GameDefinition Boggle =
        new("boggle", RuleCode.BoggleDefault, HasStarterTile: false, SupportsNpcs: false);

    private static readonly GameDefinition[] Games = [Scrabble, Dice, Boggle];

    public static GameDefinition? Find(string? key) => Games.FirstOrDefault(game => game.Key == key);
}
