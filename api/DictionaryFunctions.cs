using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

public sealed class DictionaryFunctions
{
    [Function("GetNpcCatalog")]
    public async Task<HttpResponseData> GetNpcCatalog(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "npc-catalog")] HttpRequestData req)
    {
        var catalogBytes = await File.ReadAllBytesAsync(Path.Combine(
            AppContext.BaseDirectory,
            "data",
            "npc-catalog.json"));
        using var source = JsonDocument.Parse(catalogBytes);
        var profiles = source.RootElement.GetProperty("profiles").EnumerateArray()
            .Where(profile => profile.TryGetProperty("isPublic", out var isPublic)
                && isPublic.ValueKind == JsonValueKind.True)
            .Select(profile => profile.Clone()).ToArray();
        var catalog = JsonSerializer.Serialize(new { profiles });
        var etag = $"\"{Convert.ToHexString(SHA256.HashData(catalogBytes)).ToLowerInvariant()}\"";
        var response = req.CreateResponse(System.Net.HttpStatusCode.OK);
        response.Headers.Add("Content-Type", "application/json; charset=utf-8");
        response.Headers.Add("Cache-Control", "public, max-age=0, must-revalidate");
        response.Headers.Add("ETag", etag);
        response.Headers.Add("Access-Control-Allow-Origin", "*");
        if (req.Headers.TryGetValues("If-None-Match", out var values) && values.Contains(etag, StringComparer.Ordinal))
        {
            response.StatusCode = System.Net.HttpStatusCode.NotModified;
            return response;
        }
        await response.WriteStringAsync(catalog);
        return response;
    }

    private const int MaxMeanings = 50;
    private static readonly JsonSerializerOptions WebOptions = new(JsonSerializerDefaults.Web);

    // Translations of several words at once, separated by commas. Boggle shows them after a leg.
    [Function("GetMeanings")]
    public async Task<HttpResponseData> GetMeanings(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "dictionary/meanings")] HttpRequestData req)
    {
        var words = (GameFunctions.QueryValue(req.Url, "words") ?? "")
            .Split(',', StringSplitOptions.RemoveEmptyEntries)
            .Distinct(StringComparer.Ordinal)
            .Take(MaxMeanings);
        var response = req.CreateResponse(System.Net.HttpStatusCode.OK);
        response.Headers.Add("Content-Type", "application/json; charset=utf-8");
        response.Headers.Add("Cache-Control", "public, max-age=3600");
        response.Headers.Add("Access-Control-Allow-Origin", "*");
        await response.WriteStringAsync(JsonSerializer.Serialize(
            words.ToDictionary(word => word, KlingonDictionary.Lookup, StringComparer.Ordinal),
            WebOptions));
        return response;
    }

    private sealed record WordList(KlingonWordList Words, string Version);

    private static volatile WordList? cachedWordList;

    // Null if the dictionary cannot be read. Only a successful read is kept, so the next request tries it again.
    private static WordList? ReadWordList()
    {
        if (cachedWordList is { } cached) return cached;
        if (KlingonDictionary.WordList() is not { } words) return null;
        var material = string.Join("\n", words.Kinds.Select(entry => $"{entry.Key}\t{entry.Value}")
            .Concat(words.Tags.Select(entry => $"{entry.Key}\t{string.Join('\t', entry.Value)}")));
        var version = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(material))).ToLowerInvariant();
        return cachedWordList = new(words, version);
    }

    [Function("GetWordList")]
    public async Task<HttpResponseData> GetWordList(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "dictionary/words")] HttpRequestData req)
    {
        if (ReadWordList() is not var (words, version))
        {
            var unavailable = req.CreateResponse(System.Net.HttpStatusCode.ServiceUnavailable);
            unavailable.Headers.Add("Content-Type", "application/json; charset=utf-8");
            await unavailable.WriteStringAsync("{\"error\":\"dictionary_unavailable\"}");
            return unavailable;
        }
        var etag = $"\"{version}\"";
        var response = req.CreateResponse(System.Net.HttpStatusCode.OK);
        response.Headers.Add("ETag", etag);
        response.Headers.Add("Cache-Control", "public, max-age=0, must-revalidate");
        response.Headers.Add("Access-Control-Allow-Origin", "*");
        if (req.Headers.TryGetValues("If-None-Match", out var values) && values.Contains(etag, StringComparer.Ordinal))
        {
            response.StatusCode = System.Net.HttpStatusCode.NotModified;
            return response;
        }
        response.Headers.Add("Content-Type", "application/json; charset=utf-8");
        var content = JsonSerializer.Serialize(new { version, words = words.Kinds, tags = words.Tags });
        await response.WriteStringAsync(content);
        return response;
    }
}
