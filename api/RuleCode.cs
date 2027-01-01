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
    Random = 5,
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
    AllPassRule AllPassRule,
    WordHintRule WordHintRule,
    bool HintHalvesPoints,
    EnclosedVowelRule EnclosedVowelRule,
    bool MinimumTwoDice,
    bool FirstWordAllDice,
    int FullHandBonusPerTile,
    LeftoverTileRule LeftoverTileRule,
    bool AdjacentDice,
    bool EachDieOnce,
    bool AllowDerivedWords,
    bool SharedWordsScoreNothing,
    WrongWordRule WrongWordRule);

// What happens when every player has passed. In Dice this ends the leg, not the whole game.
public enum AllPassRule
{
    Redeal = 0,
    EndGame = 1,
    EndGameOnSecondInARow = 2,
    EndGameOnSecondInTotal = 3
}

// Whether players may ask for words that fit their hand, and which of their letters they see at first.
// The chat reports it in any case. Dice does not have Consonants and Vowels, because its hands are too small for them.
// Higher values are reserved.
public enum WordHintRule
{
    Forbidden = 0,
    FullWord = 1,
    Consonants = 2,
    Vowels = 3,
    Translation = 4
}

// Dice only: a player puts new dice on both sides of a vowel that is already on the board.
public enum EnclosedVowelRule
{
    Allowed = 0,
    TwoPointsOff = 1,
    FourPointsOff = 2,
    Forbidden = 3
}

// Scrabble only: what the tiles left in the hands cost at the end of the game.
public enum LeftoverTileRule
{
    Free = 0,
    Deducted = 1,
    DeductedAndAwarded = 2,
    Reserved = 3
}

// Boggle only: what a word costs that does not exist.
public enum WrongWordRule
{
    Free = 0,
    OnePointOff = 1,
    TwoPointsOff = 2,
    Reserved = 3
}

public static class RuleCode
{
    // Not Base64: "~" replaces "-", so that a hyphen always separates the groups of a code.
    private const string Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789~_";
    private const int CodeLength = 12;
    private const int GroupLength = 4;
    private const int PayloadBits = 60;
    private const int ChecksumBits = 8;
    private const long MaxPayload = (1L << PayloadBits) - 1;

    // Position of each rule in the payload. The first group has the same place in every game,
    // bits 23-31 are kept free for it. Each game uses the bits from 32 on for its own rules.
    private const int TurnTimeShift = 4;
    private const int TotalTimeShift = 7;
    private const int ScoreTargetShift = 10;
    private const int RoundCountShift = 13;
    private const int AllPassShift = 16;
    private const int RefillHandShift = 18;
    private const int WordHintShift = 19;
    private const int HintHalvesPointsShift = 22;
    private const long UnusedSharedBits = ((1L << 9) - 1) << 23;
    private const int HandSizeShift = 32;
    private const int MultipleWordsShift = 36;
    private const int ScoringScopeShift = 37;
    private const int BoardMultiplierShift = 40;
    private const int FullHandBonusShift = 43;
    private const int LeftoverTilesShift = 46;
    private const long UnusedScrabbleBits = UnusedSharedBits | (MaxPayload & ~((1L << 48) - 1));
    private const int EnclosedVowelShift = 32;
    private const int MinimumTwoDiceShift = 34;
    private const int FirstWordAllDiceShift = 35;
    private const long UnusedDiceBits = UnusedSharedBits | (MaxPayload & ~((1L << 36) - 1));
    private const int AdjacentDiceShift = 32;
    private const int EachDieOnceShift = 33;
    private const int DerivedWordsShift = 34;
    private const int SharedWordsShift = 35;
    private const int WrongWordShift = 36;
    // Boggle has no turns, no hands and no word help, and its legs already limit the total time.
    private const long UnusedBoggleBits = UnusedSharedBits
        | (7L << TotalTimeShift)
        | (3L << AllPassShift)
        | (1L << RefillHandShift)
        | (7L << WordHintShift)
        | (1L << HintHalvesPointsShift)
        | (MaxPayload & ~((1L << 38) - 1));

    public const int ExtendedGameId = 0xF;
    public const int CurrentSchemaVersion = 2;
    // The defaults are the rules for beginners in frontend/js/rule-presets.js.
    public static string Default => Encode(
        0,
        CurrentSchemaVersion,
        (1L << RefillHandShift) | ((long)WordHintRule.FullWord << WordHintShift));
    public static string DiceDefault => Encode(
        1,
        CurrentSchemaVersion,
        1
            | (2L << RoundCountShift)
            | ((long)AllPassRule.EndGameOnSecondInARow << AllPassShift)
            | ((long)WordHintRule.FullWord << WordHintShift)
            | (1L << FirstWordAllDiceShift));
    // Three legs of three minutes, and consecutive letters need neighboring dice.
    public static string BoggleDefault => Encode(
        BoggleGameId,
        CurrentSchemaVersion,
        BoggleGameId | (2L << TurnTimeShift) | (3L << RoundCountShift) | (1L << AdjacentDiceShift));

    private const int BoggleGameId = 2;

    public static string? GameKey(RuleCodeValue rules) => rules.GameId switch
    {
        0 => "scrabble",
        1 => "dice",
        BoggleGameId => "boggle",
        _ => null
    };

    public static string Encode(int gameId, int schemaVersion, long payload)
    {
        if (gameId is < 0 or > 14) throw new ArgumentOutOfRangeException(nameof(gameId));
        if (schemaVersion is < 0 or > 15) throw new ArgumentOutOfRangeException(nameof(schemaVersion));
        if (payload is < 0 or > MaxPayload) throw new ArgumentOutOfRangeException(nameof(payload));
        var checksum = Checksum(schemaVersion, payload);
        // The whole code has 72 bits, too many for a ulong.
        var body = ((UInt128)schemaVersion << (PayloadBits + ChecksumBits))
            | ((UInt128)payload << ChecksumBits)
            | (uint)checksum;
        return string.Concat(Enumerable.Range(1, CodeLength)
            .Select(position => Alphabet[(int)((body >> ((CodeLength - position) * 6)) & 63)]));
    }

    // The code without separators, as rooms store it. Null if the length or the separators are wrong.
    // Codes may be written in one piece or as three groups of four: XXXX-XXXX-XXXX.
    public static string? WithoutSeparators(string? code)
    {
        code = code?.Trim() ?? "";
        if (code.Length == CodeLength) return code;
        if (code.Length != CodeLength + 2) return null;
        const int second = GroupLength + 1, third = second * 2;
        if (code[second - 1] is not ('-' or ' ') || code[third - 1] is not ('-' or ' ')) return null;
        return code[..GroupLength] + code.Substring(second, GroupLength) + code[third..];
    }

    public static bool TryDecode(string? code, out RuleCodeValue value)
    {
        value = default;
        if (WithoutSeparators(code) is not { } characters) return false;
        UInt128 body = 0;
        foreach (var character in characters)
        {
            var digit = Alphabet.IndexOf(character);
            if (digit < 0) return false;
            body = (body << 6) | (uint)digit;
        }
        var schemaVersion = (int)(body >> (PayloadBits + ChecksumBits));
        var payload = (long)((body >> ChecksumBits) & (UInt128)MaxPayload);
        var gameId = (int)(payload & 15);
        if (gameId == ExtendedGameId || schemaVersion != CurrentSchemaVersion) return false;
        if ((int)(body & 255) != Checksum(schemaVersion, payload)) return false;
        var decoded = new RuleCodeValue(gameId, schemaVersion, payload);
        if (GameKey(decoded) is not null && HasReservedValue(decoded)) return false;
        value = decoded;
        return true;
    }

    // Unknown rules are refused, so that nobody plays with different rules than expected.
    private static bool HasReservedValue(RuleCodeValue rules)
    {
        var options = Options(rules);
        if (options.ScoreTargetProfile == 7
            || options.RoundCountProfile == 7
            || options.WordHintRule > WordHintRule.Translation)
            return true;
        if (rules.GameId == 1)
            return (rules.Payload & UnusedDiceBits) != 0
                || options.WordHintRule is WordHintRule.Consonants or WordHintRule.Vowels;
        if (rules.GameId == BoggleGameId)
            return (rules.Payload & UnusedBoggleBits) != 0
                || options.TurnTimeProfile is 0 or 4 or 5 or 6
                || options.WrongWordRule == WrongWordRule.Reserved;
        return (rules.Payload & UnusedScrabbleBits) != 0
            || options.ScoringScope > ScoringScope.AllOwnTilesStarterAndForeign
            || options.BoardMultiplierSet == BoardMultiplierSet.Reserved
            || options.LeftoverTileRule == LeftoverTileRule.Reserved;
    }

    public static RuleOptions Options(RuleCodeValue rules)
    {
        int Profile(int shift) => (int)((rules.Payload >> shift) & 7);
        bool IsSet(int shift) => (rules.Payload & (1L << shift)) != 0;
        int TwoBits(int shift) => (int)((rules.Payload >> shift) & 3);
        var scrabble = rules.GameId == 0;
        var dice = rules.GameId == 1;
        var boggle = rules.GameId == BoggleGameId;
        var additionalTiles = scrabble ? (int)((rules.Payload >> HandSizeShift) & 15) : 0;
        return new(
            additionalTiles == 0 ? 0 : additionalTiles + 1,
            scrabble && IsSet(MultipleWordsShift),
            scrabble ? (ScoringScope)Profile(ScoringScopeShift) : ScoringScope.NewOwnTiles,
            IsSet(RefillHandShift),
            Profile(TurnTimeShift),
            scrabble ? (BoardMultiplierSet)Profile(BoardMultiplierShift) : BoardMultiplierSet.None,
            Profile(TotalTimeShift),
            Profile(ScoreTargetShift),
            Profile(RoundCountShift),
            (AllPassRule)TwoBits(AllPassShift),
            (WordHintRule)Profile(WordHintShift),
            IsSet(HintHalvesPointsShift),
            dice ? (EnclosedVowelRule)TwoBits(EnclosedVowelShift) : EnclosedVowelRule.Allowed,
            dice && IsSet(MinimumTwoDiceShift),
            dice && IsSet(FirstWordAllDiceShift),
            scrabble ? Profile(FullHandBonusShift) : 0,
            scrabble ? (LeftoverTileRule)TwoBits(LeftoverTilesShift) : LeftoverTileRule.Free,
            boggle && IsSet(AdjacentDiceShift),
            boggle && IsSet(EachDieOnceShift),
            boggle && IsSet(DerivedWordsShift),
            boggle && IsSet(SharedWordsShift),
            boggle ? (WrongWordRule)TwoBits(WrongWordShift) : WrongWordRule.Free);
    }

    // Minutes of a turn, in Boggle of a leg. 0 means no limit. Profile 7 uses the custom value of the room.
    private static readonly int[] TurnTimes = [0, 1, 2, 5, 10, 15, 30];
    private static readonly int[] BoggleTimes = [0, 2, 3, 5];

    public static int TurnTimeMinutes(RuleCodeValue rules, int customMinutes)
    {
        var profile = Options(rules).TurnTimeProfile;
        if (profile == 7) return Math.Max(1, customMinutes);
        return rules.GameId == BoggleGameId ? BoggleTimes[profile] : TurnTimes[profile];
    }

    // Values of the limit profiles by game number, starting with profile 1. The same lists are in frontend/js/games.js.
    private static readonly int[][] ScoreTargets =
        [[50, 100, 150, 250, 500], [25, 50, 75, 100, 150], [50, 100, 150, 250, 500]];
    private static readonly int[][] TotalTimeMinutes = [[15, 30, 60, 90, 120, 180], [5, 10, 15, 20, 30, 45]];
    private static readonly int[][] RoundCounts = [[5, 10, 15, 20, 30], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5]];

    public static int? ScoreTargetPoints(RuleCodeValue rules, int? customPoints) =>
        LimitValue(ScoreTargets, rules, Options(rules).ScoreTargetProfile, customPoints);

    public static int? TotalTimeLimitMinutes(RuleCodeValue rules, int? customMinutes) =>
        LimitValue(TotalTimeMinutes, rules, Options(rules).TotalTimeProfile, customMinutes);

    // Scrabble: number of rounds. Dice: how often each player starts a leg. Boggle: number of legs.
    public static int? RoundLimit(RuleCodeValue rules, int? customRounds) =>
        LimitValue(RoundCounts, rules, Options(rules).RoundCountProfile, customRounds);

    // The profile after the last listed value uses the custom value of the room.
    private static int? LimitValue(int[][] valuesByGame, RuleCodeValue rules, int profile, int? custom)
    {
        if (profile == 0 || rules.GameId >= valuesByGame.Length) return null;
        var values = valuesByGame[rules.GameId];
        if (profile <= values.Length) return values[profile - 1];
        return custom > 0 ? custom : null;
    }

    private static int Checksum(int schemaVersion, long payload)
    {
        long value = schemaVersion * 0xA7;
        for (var shift = 0; shift < PayloadBits; shift += 8) value ^= payload >> shift;
        return (int)(value & 255);
    }
}
