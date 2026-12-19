namespace KlingonGames.Api;

public sealed record TileSetDefinition(string Id, IReadOnlyDictionary<string, int> Counts, int HandSize = 7);

public static class GameRuleCatalog
{
    public static readonly TileSetDefinition StandardScrabble = new(
        "standard-scrabble",
        new Dictionary<string, int>(StringComparer.Ordinal)
        {
            ["n"] = 6, ["H"] = 6, ["'"] = 6, ["r"] = 5, ["q"] = 5, ["m"] = 5,
            ["p"] = 5, ["j"] = 4, ["S"] = 4, ["D"] = 4, ["l"] = 4, ["gh"] = 4,
            ["b"] = 3, ["tlh"] = 3, ["ch"] = 3, ["Q"] = 3, ["v"] = 3, ["ng"] = 3,
            ["y"] = 3, ["w"] = 3, ["t"] = 3
        });

    public static TileSetDefinition? Resolve(RuleCodeValue rules)
    {
        var baseSet = rules.GameId switch
        {
            0 => StandardScrabble,
            _ => null
        };
        if (baseSet is null) return null;
        var handSize = RuleCode.Options(rules).HandSizeOverride;
        return handSize == 0 ? baseSet : baseSet with {HandSize = handSize};
    }
}
