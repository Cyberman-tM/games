using System.Net;
using System.Text.Json;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;
using Microsoft.Azure.Functions.Worker.Middleware;

namespace KlingonGames.Api;

// Rejects a request whose content cannot come from the game, before anything reads it or the storage is used.
public sealed class RequestBodyMiddleware : IFunctionsWorkerMiddleware
{
    // The shortest content of the game is {"text":"a"}. The longest are a move with 15 tiles
    // and a comment with 500 pIqaD letters, both about 1.5 KB.
    public const int MinBytes = 12;
    public const int MaxBytes = 4 * 1024;
    // Pictures on the admin page: up to 300 KB, which Base64 turns into 400 KB, and the names.
    public const int MaxPictureBytes = 450 * 1024;

    public async Task Invoke(FunctionContext context, FunctionExecutionDelegate next)
    {
        var req = await context.GetHttpRequestDataAsync();
        if (req is not null && await Check(req) is { } rejected)
        {
            var response = req.CreateResponse(rejected.Status);
            response.Headers.Add("Content-Type", "application/json; charset=utf-8");
            response.WriteString($$"""{"error":"{{rejected.Error}}"}""");
            context.GetInvocationResult().Value = response;
            return;
        }
        await next(context);
    }

    // Null if the request is fine. Many requests have no content at all, for example the heartbeat.
    public static async Task<(HttpStatusCode Status, string Error)?> Check(HttpRequestData req)
    {
        var length = req.Body.Length;
        if (length == 0) return null;
        if (length > (IsPictureUpload(req.Url) ? MaxPictureBytes : MaxBytes))
            return (HttpStatusCode.RequestEntityTooLarge, "request_too_large");
        if (length < MinBytes || !await IsJsonObject(req.Body))
            return (HttpStatusCode.BadRequest, "invalid_request");
        return null;
    }

    private static bool IsPictureUpload(Uri url) =>
        url.AbsolutePath.StartsWith("/api/manage/avatars", StringComparison.OrdinalIgnoreCase)
        || url.AbsolutePath.StartsWith("/api/manage/motifs", StringComparison.OrdinalIgnoreCase);

    private static async Task<bool> IsJsonObject(Stream body)
    {
        try
        {
            using var document = await JsonDocument.ParseAsync(body);
            return document.RootElement.ValueKind == JsonValueKind.Object;
        }
        catch (JsonException) { return false; }
        finally { body.Position = 0; } // The function reads the content again.
    }
}
