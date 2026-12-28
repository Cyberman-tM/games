using Microsoft.Data.Sqlite;
using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace KlingonGames.Api;

public sealed record KlingonWordMatch(
    bool Known,
    string? PartOfSpeech,
    string? English,
    string? German,
    string? WikiUrlEn,
    string? WikiUrlDe);

internal static class KlingonDictionary
{
    private const string EntryCondition = "entry_name <> ''";
    private const string NounCondition = "entry_name <> '' AND (part_of_speech = 'n' OR part_of_speech LIKE 'n:%' OR part_of_speech LIKE 'n,%')";
    private const string VerbCondition = "entry_name <> '' AND (part_of_speech = 'v' OR part_of_speech LIKE 'v:%' OR part_of_speech LIKE 'v,%')";
    private const string PronounCondition = "part_of_speech LIKE 'n:%pro%'";
    private const string NumberCondition = "part_of_speech LIKE 'n:%num%'";
    private static readonly string DatabasePath = Path.Combine(AppContext.BaseDirectory, "data", "qawHaq.db");
    private static readonly Lazy<HashSet<string>> WordExceptions = new(() =>
        JsonSerializer.Deserialize<HashSet<string>>(File.ReadAllText(Path.Combine(
            AppContext.BaseDirectory,
            "data",
            "word-exceptions.json")))
        ?? throw new InvalidDataException("Klingon word exceptions are missing."));

    private sealed record WordAffixes(
        string[][] NounSuffixes,
        string[] VerbPrefixes,
        string[][] VerbSuffixes,
        string[] VerbFinalSuffixes,
        string[] Nominalizers,
        string[] NumberSuffixes);
    private sealed record WordEndings(string[] VerbPrefixes, Regex Noun, Regex Verb, Regex Number);
    private static readonly Lazy<WordEndings> Endings = new(LoadEndings);
    private static readonly ConcurrentDictionary<string, HashSet<string>> StemCache = new();

    // Every entry with the ways it can be used: n = noun, t = transitive verb, i = intransitive verb.
    // Homographs combine their letters, other parts of speech have none.
    public static IReadOnlyDictionary<string, string> WordKinds()
    {
        var kinds = new SortedDictionary<string, string>(StringComparer.Ordinal);
        if (!File.Exists(DatabasePath)) return kinds;
        try
        {
            using var connection = new SqliteConnection($"Data Source={DatabasePath};Mode=ReadOnly");
            connection.Open();
            using var command = connection.CreateCommand();
            command.CommandText = $"SELECT entry_name, part_of_speech FROM mem WHERE {EntryCondition}";
            using var reader = command.ExecuteReader();
            while (reader.Read())
            {
                var word = reader.GetString(0);
                var added = reader.IsDBNull(1) ? "" : Kinds(reader.GetString(1));
                var letters = kinds.GetValueOrDefault(word, "") + added;
                kinds[word] = string.Concat("nti".Where(letter => letters.Contains(letter)));
            }
            return kinds;
        }
        catch (Exception)
        {
            return new Dictionary<string, string>();
        }
    }

    // Examples: "n:klcp1", "v:2,t_c,slang", "v:is". The suffix _c marks confirmed transitivity.
    private static string Kinds(string partOfSpeech)
    {
        var flags = partOfSpeech.Split(':', ',');
        if (flags.Contains("pref") || flags.Contains("suff")) return "";
        if (flags[0] == "n") return "n";
        if (flags[0] != "v") return "";
        if (flags.Contains("ambi")) return "ti";
        return flags.Contains("t") || flags.Contains("t_c") ? "t" : "i";
    }

    private static List<string> Entries(string condition)
    {
        if (!File.Exists(DatabasePath)) return [];
        try
        {
            using var connection = new SqliteConnection($"Data Source={DatabasePath};Mode=ReadOnly");
            connection.Open();
            using var command = connection.CreateCommand();
            command.CommandText = $"SELECT DISTINCT entry_name FROM mem WHERE {condition} ORDER BY entry_name COLLATE BINARY";
            using var reader = command.ExecuteReader();
            var words = new List<string>();
            while (reader.Read()) words.Add(reader.GetString(0));
            return words;
        }
        catch (Exception)
        {
            return [];
        }
    }

    // Failed reads are not cached, so a temporary error does not disable the dictionary.
    private static HashSet<string> Stems(string condition)
    {
        if (StemCache.TryGetValue(condition, out var cached)) return cached;
        var stems = new HashSet<string>(Entries(condition), StringComparer.Ordinal);
        if (stems.Count > 0) StemCache[condition] = stems;
        return stems;
    }

    private static WordEndings LoadEndings()
    {
        var affixes = JsonSerializer.Deserialize<WordAffixes>(
            File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "data", "word-affixes.json")),
            new JsonSerializerOptions(JsonSerializerDefaults.Web))
            ?? throw new InvalidDataException("Klingon word affixes are missing.");
        static string Any(string[] values) => $"(?:{string.Join('|', values)})";
        static Regex Ending(string pattern) => new($@"\A(?:{pattern})\z", RegexOptions.CultureInvariant);
        const string rover = "(?:be'(?:qu')?|qu'(?:be')?)?";
        var noun = string.Concat(affixes.NounSuffixes.Select(group => Any(group) + "?"));
        var verb = $"(?:Ha')?{rover}{string.Concat(affixes.VerbSuffixes.Select(group => $"(?:{Any(group)}{rover})?"))}(?:Qo')?" +
            $"(?:{Any(affixes.VerbFinalSuffixes)}|{Any(affixes.Nominalizers)}{noun})?";
        // A verb used as an adjective can carry the last noun suffix.
        var adjective = $"(?:Ha')?{rover}{Any(affixes.NounSuffixes[^1])}";
        return new(
            affixes.VerbPrefixes,
            Ending(noun),
            Ending($"{verb}|{adjective}"),
            Ending(Any(affixes.NumberSuffixes)));
    }

    private static bool HasStemWithEnding(string word, string stemCondition, Regex ending)
    {
        var stems = Stems(stemCondition);
        for (var length = 2; length <= word.Length; length++)
            if (stems.Contains(word[..length]) && ending.IsMatch(word[length..])) return true;
        return false;
    }

    private static bool IsDerivedWord(string word)
    {
        var endings = Endings.Value;
        return HasStemWithEnding(word, NounCondition, endings.Noun)
            || HasStemWithEnding(word, NumberCondition, endings.Number) ||
            HasStemWithEnding(word, VerbCondition, endings.Verb) || HasStemWithEnding(word, PronounCondition, endings.Verb) ||
            endings.VerbPrefixes.Any(prefix => word.StartsWith(prefix, StringComparison.Ordinal) &&
                HasStemWithEnding(word[prefix.Length..], VerbCondition, endings.Verb));
    }

    public static string? WordError(string word)
    {
        if (string.IsNullOrWhiteSpace(word)) return "invalid_word_form";
        var xifanHol = ToXifanHol(word);
        if (xifanHol.Length < 2) return "invalid_word_form";
        if (WordExceptions.Value.Contains(word)) return null;
        if (Stems(EntryCondition).Count == 0) return "dictionary_unavailable";
        if (Lookup(word).Known || IsDerivedWord(word)) return null;
        // The syllable check only selects the error message.

        const string consonant = "(?:b|c|d|f|g|h|j|k|l|m|n|p|q|r|s|t|v|w|x|y|z)";
        const string syllableStart = consonant + "[aeiou]";
        const string coda = "(?:rgh|yz|(?<![ou])wz?|(?!w)" + consonant + ")";
        if (Regex.IsMatch(xifanHol, $@"\A(?:{syllableStart}{coda}?)+\z", RegexOptions.CultureInvariant))
            return "unknown_word";

        const string unrestrictedCoda = "(?:rgh|wz|yz|" + consonant + ")";
        return Regex.IsMatch(xifanHol, "[ou]w", RegexOptions.CultureInvariant) &&
            Regex.IsMatch(xifanHol, $@"\A(?:{syllableStart}{unrestrictedCoda}?)+\z", RegexOptions.CultureInvariant)
            ? "invalid_w_coda" : "invalid_word_form";
    }

    private static string ToXifanHol(string word)
    {
        var converted = word.Replace("tlh", "x", StringComparison.Ordinal)
            .Replace("ch", "c", StringComparison.Ordinal)
            .Replace("gh", "g", StringComparison.Ordinal)
            .Replace("ng", "f", StringComparison.Ordinal);
        var singles = new Dictionary<char, char>
        {
            ['q'] = 'k', ['Q'] = 'q', ['D'] = 'd', ['H'] = 'h', ['I'] = 'i',
            ['S'] = 's', ['\''] = 'z'
        };
        return string.Concat(converted.Select(character => singles.TryGetValue(character, out var replacement)
            ? replacement
            : character));
    }

    public static KlingonWordMatch Lookup(string word)
    {
        if (!File.Exists(DatabasePath)) return new(false, null, null, null, null, null);

        try
        {
            using var connection = new SqliteConnection($"Data Source={DatabasePath};Mode=ReadOnly");
            connection.Open();
            using var command = connection.CreateCommand();
            command.CommandText = "SELECT part_of_speech, definition, definition_de FROM mem WHERE entry_name = $word LIMIT 1";
            command.Parameters.AddWithValue("$word", word);
            using var reader = command.ExecuteReader();
            if (!reader.Read()) return new(false, null, null, null, null, null);
            var pageName = WikiPageName(word);
            return new(
                true,
                reader.IsDBNull(0) ? null : reader.GetString(0),
                reader.IsDBNull(1) ? null : reader.GetString(1),
                reader.IsDBNull(2) ? null : reader.GetString(2),
                WikiUrl("Word", pageName),
                WikiUrl("Wort", pageName));
        }
        catch (Exception)
        {
            return new(false, null, null, null, null, null);
        }
    }

    private static string WikiPageName(string word)
    {
        var pageName = word
            .Replace("q", "k", StringComparison.Ordinal)
            .Replace("Q", "q", StringComparison.Ordinal)
            .Replace("'", "-", StringComparison.Ordinal)
            .Replace(' ', '_');
        for (var index = 0; index < pageName.Length; index++)
        {
            if (!char.IsLetter(pageName[index])) continue;
            pageName = string.Concat(
                pageName[..index],
                char.ToUpperInvariant(pageName[index]),
                pageName[(index + 1)..]);
            break;
        }
        return pageName;
    }

    private static string WikiUrl(string section, string pageName)
        => $"https://klingon.wiki/{section}/{Uri.EscapeDataString(pageName)}";
}
