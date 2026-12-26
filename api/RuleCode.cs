namespace KlingonGames.Api;

public readonly record struct RuleCodeValue(int GameId, int SchemaVersion, long Payload);
public enum ScoringScope
{
    NewOwnTiles = 0,
    NewOwnTilesAndStarter = 1,
    NewOwnTilesStarterAndForeign = 2,
    AllOwnTiles = 3,
    AllOwnTilesAndStarter = 4,
    AllOwnTilesStarterAndForeign = 5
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
    AllPassRule AllPassRule);

// What happens when every player has passed.
public enum AllPassRule
{
    Redeal = 0,
    EndGame = 1,
    EndGameOnSecondInARow = 2,
    EndGameOnSecondInTotal = 3
}

public static class RuleCode
{
    private const string Base64Url = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    private const long MaxPayload = (1L << 42) - 1;

    // Position of each rule in the payload. The first group has the same place in every game,
    // bits 19-20 are kept free for it. Each game uses the bits from 21 on for its own rules.
    private const int TurnTimeShift = 4;
    private const int TotalTimeShift = 7;
    private const int ScoreTargetShift = 10;
    private const int RoundCountShift = 13;
    private const int AllPassShift = 16;
    private const int RefillHandShift = 18;
    private const int HandSizeShift = 21;
    private const int MultipleWordsShift = 25;
    private const int ScoringScopeShift = 26;
    private const int BoardMultiplierShift = 29;
    private const long UnusedScrabbleBits = (3L << 19) | (MaxPayload & ~((1L << 32) - 1));

    public const int ExtendedGameId = 0xF;
    public const int CurrentSchemaVersion = 1;
    public static string Default => Encode(0, CurrentSchemaVersion, 1L << RefillHandShift);
    public static string DiceDefault => Encode(
        1,
        CurrentSchemaVersion,
        DiceBasePayload | ((long)AllPassRule.EndGameOnSecondInARow << AllPassShift));

    // Dice only supports the rule for passing so far. All other bits have to match this payload.
    private const long DiceBasePayload = 1 | (1L << RefillHandShift);

    public static string? GameKey(RuleCodeValue rules) => rules.GameId switch
    {
        0 => "scrabble",
        1 when (rules.Payload & ~(3L << AllPassShift)) == DiceBasePayload => "dice",
        _ => null
    };

    public static string Encode(int gameId, int schemaVersion, long payload)
    {
        if (gameId is < 0 or > 14) throw new ArgumentOutOfRangeException(nameof(gameId));
        if (schemaVersion is < 0 or > 15) throw new ArgumentOutOfRangeException(nameof(schemaVersion));
        if (payload is < 0 or > MaxPayload) throw new ArgumentOutOfRangeException(nameof(payload));
        var checksum = Checksum(schemaVersion, payload);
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
        if ((body & 255) != (ulong)Checksum(schemaVersion, payload)) return false;
        var decoded = new RuleCodeValue(gameId, schemaVersion, payload);
        if (gameId == 0 && HasReservedValue(decoded)) return false;
        value = decoded;
        return true;
    }

    // Unknown rules are refused, so that nobody plays with different rules than expected.
    private static bool HasReservedValue(RuleCodeValue rules)
    {
        var options = Options(rules);
        return (rules.Payload & UnusedScrabbleBits) != 0
            || options.ScoringScope > ScoringScope.AllOwnTilesStarterAndForeign
            || options.BoardMultiplierSet == BoardMultiplierSet.Reserved
            || options.ScoreTargetProfile == 7
            || options.RoundCountProfile == 7;
    }

    public static RuleOptions Options(RuleCodeValue rules)
    {
        int Profile(int shift) => (int)((rules.Payload >> shift) & 7);
        bool IsSet(int shift) => (rules.Payload & (1L << shift)) != 0;
        var additionalTiles = (int)((rules.Payload >> HandSizeShift) & 15);
        return new(
            additionalTiles == 0 ? 0 : additionalTiles + 1,
            IsSet(MultipleWordsShift),
            (ScoringScope)Profile(ScoringScopeShift),
            IsSet(RefillHandShift),
            Profile(TurnTimeShift),
            (BoardMultiplierSet)Profile(BoardMultiplierShift),
            Profile(TotalTimeShift),
            Profile(ScoreTargetShift),
            Profile(RoundCountShift),
            (AllPassRule)((rules.Payload >> AllPassShift) & 3));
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

    private static int Checksum(int schemaVersion, long payload)
    {
        var value = payload ^ (payload >> 8) ^ (payload >> 16) ^ (payload >> 24) ^ (payload >> 32) ^ (payload >> 40)
            ^ (schemaVersion * 0xA7);
        return (int)(value & 255);
    }
}
