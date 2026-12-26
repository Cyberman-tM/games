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

    private static readonly Lazy<(IReadOnlyList<string> Words, IReadOnlyList<string> NounStems, IReadOnlyList<string> VerbStems, string Version)> WordList = new(() =>
    {
        var words = KlingonDictionary.WordForms();
        var nounStems = KlingonDictionary.NounForms();
        var verbStems = KlingonDictionary.VerbForms();
        var material = string.Join("\n", words) + "\n--NOUN-STEMS--\n" + string.Join("\n", nounStems) + "\n--VERB-STEMS--\n" + string.Join("\n", verbStems);
        var version = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(material))).ToLowerInvariant();
        return (words, nounStems, verbStems, version);
    });

    [Function("GetWordList")]
    public async Task<HttpResponseData> GetWordList(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "dictionary/words")] HttpRequestData req)
    {
        var (words, nounStems, verbStems, version) = WordList.Value;
        if (words.Count == 0)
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
        await response.WriteStringAsync(JsonSerializer.Serialize(new { version, words, nounStems, verbStems }));
        return response;
    }
}
