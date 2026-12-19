namespace KlingonGames.Api;

public readonly record struct RuleCodeValue(int GameId, int SchemaVersion, int Payload);
public enum WordValidationScope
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

public readonly record struct RuleOptions(int HandSizeOverride, bool AllowMultipleWords, WordValidationScope WordValidationScope, bool RefillHand, bool TurnTimeLimitEnabled, BoardMultiplierSet BoardMultiplierSet);

public static class RuleCode
{
    private const string Base64Url = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    private const string GameHex = "0123456789ABCDEF";
    private const int MaxPayload = (1 << 18) - 1;

    public const int ExtendedGameId = 0xF;
    public const int CurrentSchemaVersion = 0;
    public static string Default => Encode(0, CurrentSchemaVersion, 1 << 9);

    public static string Encode(int gameId, int schemaVersion, int payload)
    {
        if (gameId is < 0 or > 14) throw new ArgumentOutOfRangeException(nameof(gameId));
        if (schemaVersion is < 0 or > 3) throw new ArgumentOutOfRangeException(nameof(schemaVersion));
        if (payload is < 0 or > MaxPayload) throw new ArgumentOutOfRangeException(nameof(payload));
        var checksum = Checksum(gameId, schemaVersion, payload);
        var body = (schemaVersion << 22) | (payload << 4) | checksum;
        return $"{GameHex[gameId]}{Base64Url[(body >> 18) & 63]}{Base64Url[(body >> 12) & 63]}{Base64Url[(body >> 6) & 63]}{Base64Url[body & 63]}";
    }

    public static bool TryDecode(string? code, out RuleCodeValue value)
    {
        value = default;
        if (string.IsNullOrWhiteSpace(code) || code.Trim().Length != 5) return false;
        code = code.Trim();
        var gameId = GameHex.IndexOf(char.ToUpperInvariant(code[0]));
        if (gameId < 0 || gameId == ExtendedGameId) return false;
        var body = 0;
        for (var index = 1; index < code.Length; index++)
        {
            var digit = Base64Url.IndexOf(code[index]);
            if (digit < 0) return false;
            body = (body << 6) | digit;
        }
        var schemaVersion = (body >> 22) & 3;
        var payload = (body >> 4) & MaxPayload;
        if ((body & 15) != Checksum(gameId, schemaVersion, payload)) return false;
        value = new RuleCodeValue(gameId, schemaVersion, payload);
        return true;
    }

    // Vorläufige Kategorie: Ressourcen/Steine. Bit 9 aktiviert das Auffüllen der Hand aus dem gemeinsamen Pool.
    // Bit 10 markiert, dass ein Zugzeitlimit aktiv ist; die konkrete Dauer steht separat im Raumstatus.
    // Kommt später: Bits 11-13 wählen den Brett-/Punkte-Multiplikatorsatz:
    // 0 keine Spezialbereiche, 1-5 vordefinierte Sätze, 6 Spielführer definiert
    // Bereiche und Nutzungsart, 7 reserviert. Die Nutzungsart ist Bestandteil
    // des jeweiligen Satzes und wird nicht separat codiert.
    public static RuleOptions Options(RuleCodeValue rules)
    {
        var additionalTiles = rules.Payload & 15;
        return new(additionalTiles == 0 ? 0 : additionalTiles + 1, (rules.Payload & 16) != 0, (WordValidationScope)((rules.Payload >> 5) & 7), (rules.Payload & (1 << 9)) != 0, (rules.Payload & (1 << 10)) != 0, (BoardMultiplierSet)((rules.Payload >> 11) & 7));
    }

    private static int Checksum(int gameId, int schemaVersion, int payload)
    {
        var value = (payload ^ (payload >> 7) ^ (payload >> 13) ^ (gameId * 5) ^ (schemaVersion * 11)) & 15;
        return value;
    }
}
