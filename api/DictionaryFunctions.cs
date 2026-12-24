using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

public sealed class DictionaryFunctions
{
    private static readonly Lazy<(IReadOnlyList<string> Words, string Version)> WordList = new(() =>
    {
        var words = KlingonDictionary.WordForms();
        var version = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join("\n", words)))).ToLowerInvariant();
        return (words, version);
    });

    [Function("GetWordList")]
    public async Task<HttpResponseData> GetWordList(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "dictionary/words")] HttpRequestData req)
    {
        var (words, version) = WordList.Value;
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
        await response.WriteStringAsync(JsonSerializer.Serialize(new { version, words }));
        return response;
    }
}
