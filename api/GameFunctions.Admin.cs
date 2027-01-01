using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Azure;
using Azure.Data.Tables;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

// Admin page: login with GitHub, list of admins, closing rooms and sending messages to them.
// Managed avatars and motifs are in GameFunctions.Images.cs.
// The routes start with "manage", because Azure Functions uses "admin" itself.
public sealed partial class GameFunctions
{
    private const string AdminPath = "/api/manage";
    private const string AdminCookie = "klingon-admin";
    private const string AdminStateCookie = "klingon-admin-state";
    private static readonly HttpClient SharedGitHubClient = new() { Timeout = TimeSpan.FromSeconds(10) };

    private readonly TableClient admins = new(Environment.GetEnvironmentVariable("AzureWebJobsStorage"), "Admins");
    private readonly HttpClient gitHub = SharedGitHubClient;

    private static string? GitHubClientId => Environment.GetEnvironmentVariable("GITHUB_CLIENT_ID");
    private static string? GitHubClientSecret => Environment.GetEnvironmentVariable("GITHUB_CLIENT_SECRET");

    // Set in Azure, so this admin cannot be removed on the page.
    private static long? MainAdminId =>
        long.TryParse(
            Environment.GetEnvironmentVariable("ADMIN_GITHUB_ID"),
            NumberStyles.None,
            CultureInfo.InvariantCulture,
            out var id)
            ? id
            : null;

    private static bool AdminLoginConfigured =>
        !string.IsNullOrWhiteSpace(GitHubClientId)
        && !string.IsNullOrWhiteSpace(GitHubClientSecret)
        && MainAdminId is not null;

    // The page itself is public and contains nothing secret. All data comes from the protected requests below.
    [Function("AdminPage")]
    public Task<HttpResponseData> AdminPage(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "manage")] HttpRequestData req)
        => AdminFile(req, "admin.html", "text/html; charset=utf-8");

    [Function("AdminAsset")]
    public Task<HttpResponseData> AdminAsset(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "manage/assets/{name}")] HttpRequestData req,
        string name) => name switch
        {
            "admin.js" or "images.js" => AdminFile(req, name, "text/javascript; charset=utf-8"),
            "admin.css" => AdminFile(req, name, "text/css; charset=utf-8"),
            "atkinson-latin.woff2" or "atkinson-latin-ext.woff2" =>
                AdminFile(req, name, "font/woff2", "public, max-age=604800"),
            _ => Task.FromResult(Error(req, HttpStatusCode.NotFound, "not_found"))
        };

    [Function("AdminLogin")]
    public HttpResponseData AdminLogin(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "manage/login")] HttpRequestData req)
    {
        if (!AdminLoginConfigured) return AdminRedirect(req, "login_not_configured");
        // GitHub sends the state back. The cookie proves that this browser started the login.
        var state = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var response = Redirect(req, "https://github.com/login/oauth/authorize"
            + $"?client_id={Uri.EscapeDataString(GitHubClientId!)}&state={state}&allow_signup=false");
        SetAdminCookie(response, AdminStateCookie, state, TimeSpan.FromMinutes(10), SameSite.Lax);
        return response;
    }

    [Function("AdminCallback")]
    public async Task<HttpResponseData> AdminCallback(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "manage/callback")] HttpRequestData req)
    {
        if (!AdminLoginConfigured) return AdminRedirect(req, "login_not_configured");
        var code = QueryValue(req.Url, "code");
        var state = QueryValue(req.Url, "state");
        var expectedState = CookieValue(req, AdminStateCookie);
        if (string.IsNullOrEmpty(code)
            || string.IsNullOrEmpty(state)
            || string.IsNullOrEmpty(expectedState)
            || !AdminSession.SameText(state, expectedState))
            return AdminRedirect(req, "login_failed");

        var user = await GitHubUserForCode(code);
        if (user is null) return AdminRedirect(req, "login_failed");
        if (!await IsAdmin(user.Id)) return AdminRedirect(req, "not_admin");
        var response = AdminRedirect(req);
        var session = AdminSession.Create(user, GitHubClientSecret!, DateTimeOffset.UtcNow);
        SetAdminCookie(response, AdminCookie, session, AdminSession.Lifetime, SameSite.Strict);
        return response;
    }

    [Function("AdminLogout")]
    public async Task<HttpResponseData> AdminLogout(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "manage/logout")] HttpRequestData req)
    {
        var response = await Json(req, HttpStatusCode.OK, new { ok = true });
        SetAdminCookie(response, AdminCookie, "", TimeSpan.Zero, SameSite.Strict);
        return response;
    }

    [Function("AdminOverview")]
    public async Task<HttpResponseData> AdminOverview(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "manage/overview")] HttpRequestData req)
    {
        var admin = await AuthenticateAdmin(req);
        return admin is null ? AdminLoginRequired(req) : await AdminOverviewResult(req, admin);
    }

    [Function("AdminCloseRoom")]
    public async Task<HttpResponseData> AdminCloseRoom(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "manage/rooms/{code}/close")] HttpRequestData req,
        string code)
    {
        var admin = await AuthenticateAdmin(req);
        if (admin is null) return AdminLoginRequired(req);
        // A room that is already closed is no error, the new list just does not contain it anymore.
        await CloseRoom(code, ClosedByAdmin);
        return await AdminOverviewResult(req, admin);
    }

    [Function("AdminRoomVisibility")]
    public async Task<HttpResponseData> AdminRoomVisibility(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "manage/rooms/{code}/visibility")]
        HttpRequestData req,
        string code)
    {
        var admin = await AuthenticateAdmin(req);
        if (admin is null) return AdminLoginRequired(req);
        if (await ReadVisibility(req) is not { } isPrivate)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        return await SetVisibility(code, isPrivate) is null
            ? Error(req, HttpStatusCode.NotFound, "room_not_found")
            : await AdminOverviewResult(req, admin);
    }

    [Function("AdminSpectatorLimit")]
    public async Task<HttpResponseData> AdminSpectatorLimit(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "manage/rooms/{code}/spectators")]
        HttpRequestData req,
        string code)
    {
        var admin = await AuthenticateAdmin(req);
        if (admin is null) return AdminLoginRequired(req);
        SpectatorLimitRequest? input;
        try { input = await JsonSerializer.DeserializeAsync<SpectatorLimitRequest>(req.Body, JsonOptions); }
        catch (JsonException) { return Error(req, HttpStatusCode.BadRequest, "invalid_request"); }
        if (input?.MaxSpectators is not (>= 0 and <= HighestMaxSpectators and var limit))
            return Error(req, HttpStatusCode.BadRequest, "spectator_limit_invalid");
        return await SetMaxSpectators(code, limit)
            ? await AdminOverviewResult(req, admin)
            : Error(req, HttpStatusCode.NotFound, "room_not_found");
    }

    [Function("AdminMessage")]
    public async Task<HttpResponseData> AdminMessage(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "manage/rooms/{code}/message")] HttpRequestData req,
        string code)
    {
        if (await AuthenticateAdmin(req) is null) return AdminLoginRequired(req);
        CommentRequest input;
        try { input = await JsonSerializer.DeserializeAsync<CommentRequest>(req.Body, JsonOptions) ?? new(); }
        catch (JsonException) { return Error(req, HttpStatusCode.BadRequest, "invalid_request"); }
        var text = (input.Text ?? "").Trim();
        if (text.Length is < 1 or > 500) return Error(req, HttpStatusCode.BadRequest, "comment_invalid");
        if (comments is null) return Error(req, HttpStatusCode.ServiceUnavailable, "comments_unavailable");
        var room = await FindRoom(code);
        if (room is null || Lifecycle(room) != "open")
            return Error(req, HttpStatusCode.NotFound, "room_not_found");
        // The players do not see which admin wrote the message.
        var sent = await AppendComment(code, sequence => new(
            sequence,
            "Administrator",
            null,
            text,
            DateTimeOffset.UtcNow,
            IsAdmin: true));
        return sent is not null
            ? await Json(req, HttpStatusCode.OK, new { ok = true })
            : Error(req, HttpStatusCode.Conflict, "version_conflict");
    }

    [Function("AdminAdd")]
    public async Task<HttpResponseData> AdminAdd(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "manage/admins")] HttpRequestData req)
    {
        var admin = await AuthenticateAdmin(req);
        if (admin is null) return AdminLoginRequired(req);
        AdminRequest input;
        try { input = await JsonSerializer.DeserializeAsync<AdminRequest>(req.Body, JsonOptions) ?? new(); }
        catch (JsonException) { return Error(req, HttpStatusCode.BadRequest, "invalid_request"); }
        var login = (input.Login ?? "").Trim().TrimStart('@');
        if (!GitHubLogin().IsMatch(login)) return Error(req, HttpStatusCode.BadRequest, "github_user_invalid");

        AdminUser? user;
        try { user = await FindGitHubUser(login); }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        {
            return Error(req, HttpStatusCode.BadGateway, "github_unavailable");
        }
        if (user is null) return Error(req, HttpStatusCode.NotFound, "github_user_not_found");
        if (user.Id != MainAdminId)
        {
            await admins.CreateIfNotExistsAsync();
            await admins.UpsertEntityAsync(new TableEntity("github", AdminKey(user.Id))
            {
                ["Login"] = user.Login,
                ["AddedBy"] = admin.Login,
                ["AddedAt"] = DateTimeOffset.UtcNow
            }, TableUpdateMode.Replace);
        }
        return await AdminOverviewResult(req, admin);
    }

    [Function("AdminRemove")]
    public async Task<HttpResponseData> AdminRemove(
        [HttpTrigger(AuthorizationLevel.Anonymous, "delete", Route = "manage/admins/{id:long}")] HttpRequestData req,
        long id)
    {
        var admin = await AuthenticateAdmin(req);
        if (admin is null) return AdminLoginRequired(req);
        if (id == MainAdminId) return Error(req, HttpStatusCode.Conflict, "main_admin_fixed");
        try { await admins.DeleteEntityAsync("github", AdminKey(id), ETag.All); }
        catch (RequestFailedException ex) when (ex.Status == 404) { }
        // Whoever removes themselves is logged out with this request.
        return id == admin.Id ? AdminLoginRequired(req) : await AdminOverviewResult(req, admin);
    }

    // Checks the list with every request, so a removed admin has no access anymore right away.
    private async Task<AdminUser?> AuthenticateAdmin(HttpRequestData req)
    {
        if (!AdminLoginConfigured) return null;
        var user = AdminSession.Read(CookieValue(req, AdminCookie), GitHubClientSecret, DateTimeOffset.UtcNow);
        return user is not null && await IsAdmin(user.Id) ? user : null;
    }

    private async Task<bool> IsAdmin(long id) =>
        id == MainAdminId || (await admins.GetEntityIfExistsAsync<TableEntity>("github", AdminKey(id))).HasValue;

    private static string AdminKey(long id) => id.ToString(CultureInfo.InvariantCulture);

    private async Task<HttpResponseData> AdminOverviewResult(
        HttpRequestData req,
        AdminUser me,
        AdminClaimDto? newClaim = null)
    {
        var openRooms = new List<AdminRoomDto>();
        await foreach (var room in rooms.QueryAsync<TableEntity>(x => x.PartitionKey == "room"))
            if (Lifecycle(room) == "open") openRooms.Add(await AdminRoom(room));

        await admins.CreateIfNotExistsAsync();
        var list = new List<AdminDto>();
        await foreach (var entry in admins.QueryAsync<TableEntity>(x => x.PartitionKey == "github"))
            if (entry.RowKey != AdminKey(MainAdminId!.Value))
                list.Add(new(entry.RowKey, Text(entry, "Login") ?? "", Text(entry, "AddedBy")));

        return await Json(req, HttpStatusCode.OK, new AdminOverviewDto(
            new(AdminKey(me.Id), me.Login),
            AdminKey(MainAdminId!.Value),
            openRooms.OrderBy(room => room.LastActivityAt).ToArray(),
            list.OrderBy(entry => entry.Login, StringComparer.OrdinalIgnoreCase).ToArray(),
            await ReadManagedAvatars(),
            await ReadMotifs(),
            (int)InactiveRoomTimeout.TotalMinutes,
            newClaim));
    }

    private async Task<AdminRoomDto> AdminRoom(TableEntity room)
    {
        var people = new List<AdminParticipantDto>();
        await foreach (var participant in participants.QueryAsync<TableEntity>(x => x.PartitionKey == room.RowKey))
        {
            var role = Text(participant, "Role");
            if (role is not ("player" or "spectator")) continue;
            people.Add(new(
                Text(participant, "DisplayName") ?? "",
                role,
                IsNpc(participant),
                Text(room, "OwnerParticipantId") == participant.RowKey,
                IsOnline(participant),
                IsNpc(participant) ? null : participant.GetDateTimeOffset("LastSeen")));
        }
        return new(
            room.RowKey,
            Text(room, "RoomName") ?? $"Raum {room.RowKey}",
            RoomGameKey(room),
            GameStatus(room),
            room.GetDateTimeOffset("CreatedAt"),
            room.GetDateTimeOffset("LastActivityAt"),
            people,
            IsPrivate(room),
            MaxSpectators(room));
    }

    // Exchanges the code of the login for the GitHub user. The access token is not kept.
    private async Task<AdminUser?> GitHubUserForCode(string code)
    {
        try
        {
            using var tokenRequest = new HttpRequestMessage(
                HttpMethod.Post,
                "https://github.com/login/oauth/access_token")
            {
                Content = new FormUrlEncodedContent(new Dictionary<string, string>
                {
                    ["client_id"] = GitHubClientId!,
                    ["client_secret"] = GitHubClientSecret!,
                    ["code"] = code
                })
            };
            var token = await SendToGitHub(tokenRequest);
            if (token is null
                || !token.Value.TryGetProperty("access_token", out var accessToken)
                || accessToken.GetString() is not { Length: > 0 } value)
                return null;

            using var userRequest = new HttpRequestMessage(HttpMethod.Get, "https://api.github.com/user");
            userRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", value);
            return GitHubUser(await SendToGitHub(userRequest));
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        {
            return null;
        }
    }

    // With the data of the app, GitHub does not count the request for the shared address of Azure.
    private async Task<AdminUser?> FindGitHubUser(string login)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, $"https://api.github.com/users/{login}");
        var credentials = Encoding.UTF8.GetBytes($"{GitHubClientId}:{GitHubClientSecret}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(credentials));
        return GitHubUser(await SendToGitHub(request));
    }

    // Null if GitHub does not know what was asked for.
    private async Task<JsonElement?> SendToGitHub(HttpRequestMessage request)
    {
        request.Headers.Accept.ParseAdd("application/json");
        request.Headers.UserAgent.ParseAdd("klingon-games");
        using var response = await gitHub.SendAsync(request);
        if (response.StatusCode == HttpStatusCode.NotFound) return null;
        response.EnsureSuccessStatusCode();
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return document.RootElement.Clone();
    }

    // Organizations have names as well, but cannot log in.
    private static AdminUser? GitHubUser(JsonElement? user) =>
        user is { } data
        && data.TryGetProperty("id", out var id)
        && data.TryGetProperty("login", out var login)
        && data.TryGetProperty("type", out var type)
        && type.GetString() == "User"
            ? new(id.GetInt64(), login.GetString()!)
            : null;

    [GeneratedRegex("^[A-Za-z0-9][A-Za-z0-9-]{0,38}$")]
    private static partial Regex GitHubLogin();

    private static HttpResponseData AdminLoginRequired(HttpRequestData req) =>
        Error(req, HttpStatusCode.Unauthorized, "admin_login_required");

    private static HttpResponseData AdminRedirect(HttpRequestData req, string? error = null)
    {
        var response = Redirect(req, error is null ? AdminPath : $"{AdminPath}?error={error}");
        SetAdminCookie(response, AdminStateCookie, "", TimeSpan.Zero, SameSite.Lax);
        return response;
    }

    private static HttpResponseData Redirect(HttpRequestData req, string location)
    {
        var response = req.CreateResponse(HttpStatusCode.Redirect);
        response.Headers.Add("Location", location);
        response.Headers.Add("Cache-Control", "no-store");
        return response;
    }

    private static string? CookieValue(HttpRequestData req, string name) =>
        req.Cookies.FirstOrDefault(cookie => cookie.Name == name)?.Value;

    // SameSite keeps other websites from sending requests in the name of the admin.
    private static void SetAdminCookie(
        HttpResponseData response,
        string name,
        string value,
        TimeSpan lifetime,
        SameSite sameSite) =>
        response.Cookies.Append(new HttpCookie(name, value)
        {
            Path = AdminPath,
            HttpOnly = true,
            Secure = true,
            SameSite = sameSite,
            Expires = lifetime == TimeSpan.Zero ? DateTimeOffset.UnixEpoch : DateTimeOffset.UtcNow.Add(lifetime)
        });

    private static async Task<HttpResponseData> AdminFile(
        HttpRequestData req,
        string name,
        string contentType,
        string cacheControl = "no-cache")
    {
        var content = await File.ReadAllBytesAsync(Path.Combine(AppContext.BaseDirectory, "admin", name));
        var response = req.CreateResponse(HttpStatusCode.OK);
        response.Headers.Add("Content-Type", contentType);
        response.Headers.Add("Cache-Control", cacheControl);
        response.Headers.Add("X-Content-Type-Options", "nosniff");
        // Pictures come from the blob storage. "blob:" is a file the admin has just chosen.
        response.Headers.Add(
            "Content-Security-Policy",
            "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src https: blob:; "
                + "font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
        await response.Body.WriteAsync(content);
        return response;
    }
}
