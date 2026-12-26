namespace KlingonGames.Api;

public readonly record struct RuleCodeValue(int GameId, int SchemaVersion, long Payload);
public enum ScoringScope
{
    NewOwnTiles = 0,
    NewOwnTilesAndStarter = 1,
    NewOwnTilesStarterAndForeign = 2,
    AllOwnTiles = 3,
    AllOwnTilesAndStarter = 4,
    AllOwnTilesStarterAndForeign = 5,
    Reserved6 = 6,
    Reserved7 = 7
}

public enum BoardMultiplierSet
{
    None = 0,
    Preset1 = 1,
    Preset2 = 2,
    Preset3 = 3,
    Preset4 = 4,
    Preset5 = 5,
    LeaderDefined = 6,
    Reserved = 7
}

public readonly record struct RuleOptions(
    int HandSizeOverride,
    bool AllowMultipleWords,
    ScoringScope ScoringScope,
    bool RefillHand,
    int TurnTimeProfile,
    BoardMultiplierSet BoardMultiplierSet,
    int TotalTimeProfile,
    int ScoreTargetProfile,
    int RoundCountProfile,
    bool AllPassEndsGame);

public static class RuleCode
{
    private const string Base64Url = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    private const long MaxPayload = (1L << 42) - 1;

    public const int ExtendedGameId = 0xF;
    public const int CurrentSchemaVersion = 0;
    public static string Default => Encode(0, CurrentSchemaVersion, 1L << 12);
    public static string DiceDefault => Encode(1, CurrentSchemaVersion, 1);

    public static string? GameKey(RuleCodeValue rules) => rules.GameId switch
    {
        0 => "scrabble",
        1 when rules.Payload == 1 => "dice",
        _ => null
    };

    public static string Encode(int gameId, int schemaVersion, long payload)
    {
        if (gameId is < 0 or > 14) throw new ArgumentOutOfRangeException(nameof(gameId));
        if (schemaVersion is < 0 or > 15) throw new ArgumentOutOfRangeException(nameof(schemaVersion));
        if (payload is < 0 or > MaxPayload) throw new ArgumentOutOfRangeException(nameof(payload));
        var checksum = Checksum(gameId, schemaVersion, payload);
        ulong body = ((ulong)schemaVersion << 50) | ((ulong)payload << 8) | (uint)checksum;
        return string.Concat(Enumerable.Range(0, 9).Select(index => Base64Url[(int)((body >> (48 - index * 6)) & 63)]));
    }

    public static bool TryDecode(string? code, out RuleCodeValue value)
    {
        value = default;
        if (string.IsNullOrWhiteSpace(code) || code.Trim().Length != 9) return false;
        code = code.Trim();
        ulong body = 0;
        foreach (var character in code)
        {
            var digit = Base64Url.IndexOf(character);
            if (digit < 0) return false;
            body = (body << 6) | (uint)digit;
        }
        var schemaVersion = (int)((body >> 50) & 15);
        var payload = (long)((body >> 8) & (ulong)MaxPayload);
        var gameId = (int)(payload & 15);
        if (gameId == ExtendedGameId || schemaVersion != CurrentSchemaVersion) return false;
        if ((body & 255) != (ulong)Checksum(gameId, schemaVersion, payload)) return false;
        value = new RuleCodeValue(gameId, schemaVersion, payload);
        return true;
    }

    public static RuleOptions Options(RuleCodeValue rules)
    {
        var additionalTiles = (int)((rules.Payload >> 4) & 15);
        return new(
            additionalTiles == 0 ? 0 : additionalTiles + 1,
            (rules.Payload & (1L << 8)) != 0,
            (ScoringScope)((rules.Payload >> 9) & 7),
            (rules.Payload & (1L << 12)) != 0,
            (int)((rules.Payload >> 13) & 7),
            (BoardMultiplierSet)((rules.Payload >> 16) & 7),
            (int)((rules.Payload >> 19) & 7),
            (int)((rules.Payload >> 22) & 7),
            (int)((rules.Payload >> 25) & 7),
            (rules.Payload & (1L << 28)) != 0);
    }

    public static int? ScoreTargetPoints(RuleCodeValue rules, int? customPoints)
        => Options(rules).ScoreTargetProfile switch
    {
        1 => 50,
        2 => 100,
        3 => 150,
        4 => 250,
        5 => 500,
        6 when customPoints > 0 => customPoints,
        _ => null
    };

    public static int? TotalTimeLimitMinutes(RuleOptions options, int? customMinutes) => options.TotalTimeProfile switch
    {
        1 => 15, 2 => 30, 3 => 60, 4 => 90, 5 => 120, 6 => 180,
        7 => customMinutes,
        _ => null
    };

    public static int? RoundLimit(RuleOptions options, int? customRounds) => options.RoundCountProfile switch
    {
        1 => 5, 2 => 10, 3 => 15, 4 => 20, 5 => 30,
        6 => customRounds,
        _ => null
    };

    private static int Checksum(int gameId, int schemaVersion, long payload)
    {
        var value = payload ^ (payload >> 8) ^ (payload >> 16) ^ (payload >> 24) ^ (payload >> 32) ^ (gameId * 0x5D) ^ (schemaVersion * 0xA7);
        return (int)(value & 255);
    }
}
