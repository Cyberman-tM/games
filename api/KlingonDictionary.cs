using Microsoft.Data.Sqlite;
using System.Text.Json;

namespace KlingonGames.Api;

public sealed record KlingonWordMatch(bool Known, string? PartOfSpeech, string? English, string? German, string? WikiUrlEn, string? WikiUrlDe);

internal static class KlingonDictionary
{
    private static readonly string[] AllowedNounSuffixes = ["'a'", "Hom", "qoq", "Hey", "na'", "vam", "vetlh", "Daq", "mo'", "vaD", "vo'", "'e'"];
    private static readonly string DatabasePath = Path.Combine(AppContext.BaseDirectory, "data", "qawHaq.db");
    private static readonly Lazy<HashSet<string>> WordExceptions = new(() =>
        JsonSerializer.Deserialize<HashSet<string>>(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "data", "word-exceptions.json")))
        ?? throw new InvalidDataException("Klingon word exceptions are missing."));

    public static bool IsException(string word) => WordExceptions.Value.Contains(word);

    public static bool IsKnownNounWithAllowedSuffix(string word) =>
        NounForms().Any(stem => word.StartsWith(stem, StringComparison.Ordinal) &&
            AllowedNounSuffixes.Contains(word[stem.Length..], StringComparer.Ordinal));

    public static IReadOnlyList<string> WordForms()
    {
        if (!File.Exists(DatabasePath)) return [];
        try
        {
            using var connection = new SqliteConnection($"Data Source={DatabasePath};Mode=ReadOnly");
            connection.Open();
            using var command = connection.CreateCommand();
            command.CommandText = "SELECT DISTINCT entry_name FROM mem WHERE entry_name IS NOT NULL AND entry_name <> '' ORDER BY entry_name COLLATE BINARY";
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

    public static IReadOnlyList<string> NounForms()
    {
        if (!File.Exists(DatabasePath)) return [];
        try
        {
            using var connection = new SqliteConnection($"Data Source={DatabasePath};Mode=ReadOnly");
            connection.Open();
            using var command = connection.CreateCommand();
            command.CommandText = "SELECT DISTINCT entry_name FROM mem WHERE entry_name IS NOT NULL AND entry_name <> '' AND (part_of_speech = 'n' OR part_of_speech LIKE 'n:%' OR part_of_speech LIKE 'n,%') ORDER BY entry_name COLLATE BINARY";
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

    public static IReadOnlyList<string> VerbForms()
    {
        if (!File.Exists(DatabasePath)) return [];
        try
        {
            using var connection = new SqliteConnection($"Data Source={DatabasePath};Mode=ReadOnly");
            connection.Open();
            using var command = connection.CreateCommand();
            command.CommandText = "SELECT DISTINCT entry_name FROM mem WHERE entry_name IS NOT NULL AND entry_name <> '' AND (part_of_speech = 'v' OR part_of_speech LIKE 'v:%' OR part_of_speech LIKE 'v,%') ORDER BY entry_name COLLATE BINARY";
            using var reader = command.ExecuteReader();
            var words = new List<string>();
            while (reader.Read()) words.Add(reader.GetString(0));
            return words;
        }
        catch (Exception) { return []; }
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
            return new(true, reader.IsDBNull(0) ? null : reader.GetString(0), reader.IsDBNull(1) ? null : reader.GetString(1), reader.IsDBNull(2) ? null : reader.GetString(2), WikiUrl("Word", pageName), WikiUrl("Wort", pageName));
        }
        catch (Exception)
        {
            return new(false, null, null, null, null, null);
        }
    }

    private static string WikiPageName(string word)
    {
        var pageName = word.Replace("q", "k", StringComparison.Ordinal).Replace("Q", "q", StringComparison.Ordinal).Replace("'", "-", StringComparison.Ordinal).Replace(' ', '_');
        for (var index = 0; index < pageName.Length; index++)
        {
            if (!char.IsLetter(pageName[index])) continue;
            pageName = string.Concat(pageName[..index], char.ToUpperInvariant(pageName[index]), pageName[(index + 1)..]);
            break;
        }
        return pageName;
    }

    private static string WikiUrl(string section, string pageName) => $"https://klingon.wiki/{section}/{Uri.EscapeDataString(pageName)}";
}
