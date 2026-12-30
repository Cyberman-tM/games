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
    // No text of the game is longer than a comment.
    public const int MaxTextLength = 500;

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
        var isPictureUpload = IsPictureUpload(req.Url);
        if (length > (isPictureUpload ? MaxPictureBytes : MaxBytes))
            return (HttpStatusCode.RequestEntityTooLarge, "request_too_large");
        if (length < MinBytes) return (HttpStatusCode.BadRequest, "invalid_request");
        return await ContentError(req.Body, isPictureUpload) is { } error ? (HttpStatusCode.BadRequest, error) : null;
    }

    private static bool IsPictureUpload(Uri url) =>
        url.AbsolutePath.StartsWith("/api/manage/avatars", StringComparison.OrdinalIgnoreCase)
        || url.AbsolutePath.StartsWith("/api/manage/motifs", StringComparison.OrdinalIgnoreCase);

    // A JSON object in which every text is real text. What the fields mean is up to the functions.
    private static async Task<string?> ContentError(Stream body, bool isPictureUpload)
    {
        try
        {
            using var document = await JsonDocument.ParseAsync(body);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return "invalid_request";
            var texts = root.EnumerateObject()
                .Where(field => !isPictureUpload || field.Name != "image")
                .SelectMany(field => Texts(field.Value).Prepend(field.Name))
                .ToArray();
            if (!texts.All(IsText)) return "invalid_request";
            return texts.Any(HasHtml) ? "html_not_allowed" : null;
        }
        catch (JsonException) { return "invalid_request"; }
        catch (InvalidOperationException) { return "invalid_request"; } // Bytes or escapes that are no valid Unicode.
        finally { body.Position = 0; } // The function reads the content again.
    }

    // All texts of a value, including the names of its fields.
    private static IEnumerable<string> Texts(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.String => [value.GetString()!],
        JsonValueKind.Array => value.EnumerateArray().SelectMany(Texts),
        JsonValueKind.Object => value.EnumerateObject().SelectMany(field => Texts(field.Value).Prepend(field.Name)),
        _ => []
    };

    // A browser only sees an element if one of these follows directly, so "<3" and "5 < 7" are fine.
    // The pages escape every text they show. This is a second net in case one place forgets it.
    private static bool HasHtml(string text) =>
        text.Zip(text.Skip(1)).Any(pair =>
            pair.First == '<' && (char.IsAsciiLetter(pair.Second) || pair.Second is '/' or '!' or '?'));

    private static bool IsText(string text) => text.Length <= MaxTextLength && !text.Any(IsForbidden);

    // Control characters show up in binary data. The others reverse the direction of the text around them,
    // which can make a name or a message look like something else. The letters of pIqaD are allowed.
    private static bool IsForbidden(char character) =>
        (char.IsControl(character) && character is not ('\t' or '\n' or '\r'))
        || character is >= '\u202A' and <= '\u202E' or >= '\u2066' and <= '\u2069';
}
