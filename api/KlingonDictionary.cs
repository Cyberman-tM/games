using Microsoft.Data.Sqlite;
using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace KlingonGames.Api;

public sealed record KlingonMeaning(string? PartOfSpeech, string? English, string? German);

// A stem or an affix. Affixes are written with a hyphen, for example "qa-" or "-pu'".
public sealed record KlingonWordPart(string Text, IReadOnlyList<KlingonMeaning> Meanings);

// Analyses: the ways to read the word, each as its parts in order. A dictionary entry has one part.
// The wiki pages belong to the word or, for derived words, to the stem of the first analysis.
public sealed record KlingonWordMatch(
    bool Known,
    IReadOnlyList<IReadOnlyList<KlingonWordPart>> Analyses,
    string? WikiUrlEn,
    string? WikiUrlDe);

// The words for the search of the NPCs.
// Kinds: every entry with the ways it can be used: n = noun, t = transitive verb, i = intransitive verb.
// Homographs combine their letters, other parts of speech have none.
// Tags: the words of each topic, see WordTags.
internal sealed record KlingonWordList(
    IReadOnlyDictionary<string, string> Kinds,
    IReadOnlyDictionary<string, SortedSet<string>> Tags);

internal static class KlingonDictionary
{
    private const string EntryCondition = "entry_name <> ''";
    private const string NounCondition = "entry_name <> '' AND "
        + "(part_of_speech = 'n' OR part_of_speech LIKE 'n:%' OR part_of_speech LIKE 'n,%')";
    private const string VerbCondition = "entry_name <> '' AND "
        + "(part_of_speech = 'v' OR part_of_speech LIKE 'v:%' OR part_of_speech LIKE 'v,%')";
    private const string PronounCondition = "part_of_speech LIKE 'n:%pro%'";
    private const string NumberCondition = "part_of_speech LIKE 'n:%num%'";
    private const string NounSuffixCondition = "part_of_speech LIKE 'n:%suff%'";
    private const string VerbPrefixCondition = "part_of_speech LIKE 'v:pref%'";
    private const string VerbSuffixCondition = "part_of_speech LIKE 'v:suff%'";
    // The marks in part_of_speech that NPC profiles can use. klcp1 is the basic vocabulary of the first
    // level of the Klingon Language Certification Program.
    private static readonly string[] WordTags =
        ["klcp1", "anim", "food", "weap", "body", "being", "place", "terran", "slang", "archaic", "reg"];
    private const int MaxAnalyses = 3;
    private const int MaxMeanings = 3;
    // Example: "their (noun type 4)". The suffix type is of no use to players.
    private static readonly Regex SuffixType = new(@" \((?:noun|verb|Nomen|Verb) (?:type|Typ) [^)]*\)\z");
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
    // A stem with an optional prefix and the match of everything after it.
    private sealed record Derivation(string? Prefix, string Stem, string StemCondition, Match Ending)
    {
        // Every suffix is captured as "noun" or "verb". Their order in the word is the order of the parts.
        public IEnumerable<(string Text, string Condition)> Suffixes =>
            Ending.Groups["noun"].Captures
                .Select(suffix => (Suffix: suffix, Condition: NounSuffixCondition))
                .Concat(Ending.Groups["verb"].Captures
                    .Select(suffix => (Suffix: suffix, Condition: VerbSuffixCondition)))
                .OrderBy(item => item.Suffix.Index)
                .Select(item => (item.Suffix.Value, item.Condition));
    }
    private static readonly Lazy<WordEndings> Endings = new(LoadEndings);
    private static readonly ConcurrentDictionary<string, HashSet<string>> StemCache = new();

    // Null if the dictionary cannot be read.
    public static KlingonWordList? WordList()
    {
        if (!File.Exists(DatabasePath)) return null;
        var kinds = new SortedDictionary<string, string>(StringComparer.Ordinal);
        var tags = WordTags.ToDictionary(tag => tag, _ => new SortedSet<string>(StringComparer.Ordinal));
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
                var flags = reader.IsDBNull(1) ? [] : reader.GetString(1).Split(':', ',');
                var letters = kinds.GetValueOrDefault(word, "") + Kinds(flags);
                kinds[word] = string.Concat("nti".Where(letter => letters.Contains(letter)));
                if (IsAffix(flags)) continue;
                foreach (var tag in WordTags.Intersect(flags)) tags[tag].Add(word);
            }
            return kinds.Count > 0 ? new(kinds, tags) : null;
        }
        catch (Exception)
        {
            return null;
        }
    }

    private static bool IsAffix(string[] flags) => flags.Contains("pref") || flags.Contains("suff");

    // flags: part_of_speech in its parts. Examples: "n:klcp1", "v:2,t_c,slang", "v:is".
    // The suffix _c marks confirmed transitivity.
    private static string Kinds(string[] flags)
    {
        if (flags.Length == 0 || IsAffix(flags)) return "";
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
            command.CommandText = $"SELECT DISTINCT entry_name FROM mem WHERE {condition} "
                + "ORDER BY entry_name COLLATE BINARY";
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
        static string Noun(string[] suffixes) => $"(?<noun>{string.Join('|', suffixes)})";
        static string Verb(params string[] suffixes) => $"(?<verb>{string.Join('|', suffixes)})";
        static Regex Ending(string pattern) => new($@"\A(?:{pattern})\z", RegexOptions.CultureInvariant);
        var rover = $"(?:{Verb("be'")}{Verb("qu'")}?|{Verb("qu'")}{Verb("be'")}?)?";
        var noun = string.Concat(affixes.NounSuffixes.Select(group => Noun(group) + "?"));
        var verbClasses = string.Concat(affixes.VerbSuffixes.Select(group => $"(?:{Verb(group)}{rover})?"));
        var verb = $"{Verb("Ha'")}?{rover}{verbClasses}{Verb("Qo'")}?" +
            $"(?:{Verb(affixes.VerbFinalSuffixes)}|{Verb(affixes.Nominalizers)}{noun})?";
        // A verb used as an adjective can carry the last noun suffix.
        var adjective = $"{Verb("Ha'")}?{rover}{Noun(affixes.NounSuffixes[^1])}";
        return new(
            affixes.VerbPrefixes,
            Ending(noun),
            Ending($"{verb}|{adjective}"),
            Ending(Noun(affixes.NumberSuffixes)));
    }

    // Longer stems come first.
    private static IEnumerable<Derivation> StemsWithEnding(
        string word, string stemCondition, Regex ending, string? prefix = null)
    {
        var stems = Stems(stemCondition);
        for (var length = word.Length; length >= 2; length--)
        {
            if (!stems.Contains(word[..length])) continue;
            var match = ending.Match(word[length..]);
            if (match.Success) yield return new(prefix, word[..length], stemCondition, match);
        }
    }

    private static IEnumerable<Derivation> Derivations(string word)
    {
        var endings = Endings.Value;
        return StemsWithEnding(word, NounCondition, endings.Noun)
            .Concat(StemsWithEnding(word, NumberCondition, endings.Number))
            .Concat(StemsWithEnding(word, VerbCondition, endings.Verb))
            .Concat(StemsWithEnding(word, PronounCondition, endings.Verb))
            .Concat(endings.VerbPrefixes
                .Where(prefix => word.StartsWith(prefix, StringComparison.Ordinal))
                .SelectMany(prefix => StemsWithEnding(word[prefix.Length..], VerbCondition, endings.Verb, prefix)));
    }

    public static string? WordError(string word)
    {
        if (string.IsNullOrWhiteSpace(word)) return "invalid_word_form";
        var xifanHol = ToXifanHol(word);
        if (xifanHol.Length < 2) return "invalid_word_form";
        if (WordExceptions.Value.Contains(word)) return null;
        var entries = Stems(EntryCondition);
        if (entries.Count == 0) return "dictionary_unavailable";
        if (entries.Contains(word) || Derivations(word).Any()) return null;
        // The syllable check only selects the error message.

        const string consonant = "(?:b|c|d|f|g|h|j|k|l|m|n|p|q|r|s|t|v|w|x|y|z)";
        const string syllableStart = consonant + "[aeiou]";
        // In this notation g stands for gh and z for the apostrophe.
        const string coda = "(?:rg|yz|(?<![ou])wz?|(?!w)" + consonant + ")";
        if (Regex.IsMatch(xifanHol, $@"\A(?:{syllableStart}{coda}?)+\z", RegexOptions.CultureInvariant))
            return "unknown_word";

        const string unrestrictedCoda = "(?:rg|wz|yz|" + consonant + ")";
        return Regex.IsMatch(xifanHol, "[ou]w", RegexOptions.CultureInvariant) &&
            Regex.IsMatch(xifanHol, $@"\A(?:{syllableStart}{unrestrictedCoda}?)+\z", RegexOptions.CultureInvariant)
            ? "invalid_w_coda" : "invalid_word_form";
    }

    public static bool IsAvailable => Stems(EntryCondition).Count > 0;

    // Also contains phrases and affixes, which are written with spaces and hyphens.
    public static IReadOnlySet<string> AllEntries => Stems(EntryCondition);

    // Without derived words, unlike WordError.
    public static bool IsEntry(string word) =>
        WordExceptions.Value.Contains(word) || Stems(EntryCondition).Contains(word);

    private static string ToXifanHol(string word)
    {
        var converted = word.Replace("tlh", "x", StringComparison.Ordinal)
            .Replace("ch", "c", StringComparison.Ordinal);
        // "ngh" is n and gh, because there is no letter h.
        converted = Regex.Replace(converted, "ng(?!h)", "f", RegexOptions.CultureInvariant)
            .Replace("gh", "g", StringComparison.Ordinal);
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
        var unknown = new KlingonWordMatch(false, [], null, null);
        if (!File.Exists(DatabasePath)) return unknown;

        try
        {
            using var connection = new SqliteConnection($"Data Source={DatabasePath};Mode=ReadOnly");
            connection.Open();
            var entry = WordPart(connection, word, EntryCondition);
            var known = entry.Meanings.Count > 0;
            // The simplest readings come first.
            var derivations = known
                ? []
                : Derivations(word)
                    .OrderBy(item => (item.Prefix is null ? 0 : 1) + item.Suffixes.Count())
                    .Take(MaxAnalyses)
                    .ToArray();
            if (!known && derivations.Length == 0) return unknown;
            IReadOnlyList<KlingonWordPart>[] analyses = known
                ? [[entry]]
                : derivations.Select(item => WordParts(connection, item)).ToArray();
            var pageName = WikiPageName(known ? word : derivations[0].Stem);
            return new(known, analyses, WikiUrl("Word", pageName), WikiUrl("Wort", pageName));
        }
        catch (Exception)
        {
            return unknown;
        }
    }

    private static IReadOnlyList<KlingonWordPart> WordParts(SqliteConnection connection, Derivation derivation)
    {
        var parts = new List<KlingonWordPart>();
        if (derivation.Prefix is { } prefix) parts.Add(WordPart(connection, $"{prefix}-", VerbPrefixCondition));
        parts.Add(WordPart(connection, derivation.Stem, derivation.StemCondition));
        foreach (var (text, condition) in derivation.Suffixes)
            parts.Add(WordPart(connection, $"-{text}", condition));
        return parts;
    }

    // Homographs are separate entries, so a part can have several meanings.
    private static KlingonWordPart WordPart(SqliteConnection connection, string entryName, string condition)
    {
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT part_of_speech, definition, definition_de FROM mem "
            + $"WHERE entry_name = $name AND {condition} ORDER BY _id LIMIT {MaxMeanings}";
        command.Parameters.AddWithValue("$name", entryName);
        using var reader = command.ExecuteReader();
        var meanings = new List<KlingonMeaning>();
        string? Column(int index) => reader.IsDBNull(index) ? null : SuffixType.Replace(reader.GetString(index), "");
        while (reader.Read()) meanings.Add(new(Column(0), Column(1), Column(2)));
        return new(entryName, meanings);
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
