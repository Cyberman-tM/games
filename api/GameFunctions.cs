using System.Net;
using System.Text.Json;
using Azure;
using Azure.Data.Tables;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

public sealed class GameFunctions
{
    private readonly TableClient rooms = new(Environment.GetEnvironmentVariable("AzureWebJobsStorage"), "Rooms");
    private readonly TableClient participants = new(Environment.GetEnvironmentVariable("AzureWebJobsStorage"), "Participants");
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private static readonly TimeSpan OnlineWindow = TimeSpan.FromSeconds(10);

    public GameFunctions() { rooms.CreateIfNotExists(); participants.CreateIfNotExists(); }

    [Function("CreateRoom")]
    public Task<HttpResponseData> Create([HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms")] HttpRequestData req) => CreateOrJoin(req, null);

    [Function("JoinRoom")]
    public Task<HttpResponseData> Join([HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/participants")] HttpRequestData req, string code) => CreateOrJoin(req, code.ToUpperInvariant());

    private async Task<HttpResponseData> CreateOrJoin(HttpRequestData req, string? code)
    {
        var input = await JsonSerializer.DeserializeAsync<CreateRoomRequest>(req.Body, JsonOptions) ?? new("", "player");
        if (string.IsNullOrWhiteSpace(input.DisplayName) || input.Role is not ("player" or "spectator")) return Error(req, HttpStatusCode.BadRequest, "Name und Rolle sind erforderlich.");
        if (code is null) { code = await NewCode(); await rooms.AddEntityAsync(new TableEntity("room", code) { ["Version"] = 0L }); }
        else if (!(await rooms.GetEntityIfExistsAsync<TableEntity>("room", code)).HasValue) return Error(req, HttpStatusCode.NotFound, "Raum nicht gefunden.");
        var id = Guid.NewGuid().ToString("N");
        await participants.AddEntityAsync(new TableEntity(code, id) { ["DisplayName"] = input.DisplayName.Trim(), ["Role"] = input.Role, ["LastSeen"] = DateTimeOffset.UtcNow });
        return await Json(req, HttpStatusCode.OK, new SessionDto(code, id, await State(code)));
    }

    [Function("GetState")]
    public async Task<HttpResponseData> Get([HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "rooms/{code}/state")] HttpRequestData req, string code) { var id = Query(req, "participantId"); await Touch(code, id); return await Json(req, HttpStatusCode.OK, await State(code)); }

    [Function("Roll")]
    public async Task<HttpResponseData> Roll([HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/roll")] HttpRequestData req, string code)
    {
        var id = Query(req, "participantId"); var p = await participants.GetEntityIfExistsAsync<TableEntity>(code, id);
        if (!p.HasValue) return Error(req, HttpStatusCode.Forbidden, "Unbekannter Teilnehmer.");
        if ((string?)Get(p.Value!, "Role") != "player") return Error(req, HttpStatusCode.Forbidden, "Zuschauer dürfen nicht würfeln.");
        await Touch(code, id);
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var room = await rooms.GetEntityAsync<TableEntity>("room", code); var entity = room.Value;
            entity["Version"] = Version(entity) + 1; entity["LastRoll"] = Random.Shared.Next(1, 7); entity["LastRoller"] = (string?)Get(p.Value!, "DisplayName");
            try { await rooms.UpdateEntityAsync(entity, room.Value.ETag, TableUpdateMode.Replace); return await Json(req, HttpStatusCode.OK, await State(code)); }
            catch (RequestFailedException ex) when (ex.Status == 412) { }
        }
        return Error(req, HttpStatusCode.Conflict, "Wurf konnte wegen paralleler Änderungen nicht gespeichert werden.");
    }

    private static string Query(HttpRequestData req, string name) => req.Url.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries).Select(x => x.Split('=', 2)).Where(x => x.Length == 2 && x[0] == name).Select(x => Uri.UnescapeDataString(x[1])).FirstOrDefault() ?? "";
    private async Task<string> NewCode() { const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; while (true) { var c = string.Concat(Enumerable.Range(0, 6).Select(_ => chars[Random.Shared.Next(chars.Length)])); if (!(await rooms.GetEntityIfExistsAsync<TableEntity>("room", c)).HasValue) return c; } }
    private async Task Touch(string code, string id)
    {
        if (string.IsNullOrWhiteSpace(id)) return;
        var r = await participants.GetEntityIfExistsAsync<TableEntity>(code, id);
        if (!r.HasValue) return;
        var entity = r.Value!;
        var lastSeen = Get(entity, "LastSeen") is DateTimeOffset timestamp ? timestamp : DateTimeOffset.MinValue;
        if (DateTimeOffset.UtcNow - lastSeen < TimeSpan.FromSeconds(10)) return;
        entity["LastSeen"] = DateTimeOffset.UtcNow;
        await participants.UpdateEntityAsync(entity, entity.ETag, TableUpdateMode.Replace);
    }
    private async Task<RoomStateDto> State(string code) { var r = (await rooms.GetEntityAsync<TableEntity>("room", code)).Value; var ps = new List<ParticipantDto>(); await foreach (var p in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code)) { var seen = Get(p, "LastSeen") is DateTimeOffset d ? d : DateTimeOffset.MinValue; ps.Add(new(p.RowKey, (string?)Get(p, "DisplayName") ?? "", (string?)Get(p, "Role") ?? "player", DateTimeOffset.UtcNow - seen < OnlineWindow)); } return new(code, Version(r), Get(r, "LastRoll") is int roll ? roll : Get(r, "LastRoll") is long longRoll ? (int)longRoll : null, (string?)Get(r, "LastRoller"), ps); }
    private static object? Get(TableEntity entity, string key) => entity.TryGetValue(key, out var value) ? value : null;
    private static long Version(TableEntity entity) => Get(entity, "Version") is long value ? value : 0;
    private static HttpResponseData Error(HttpRequestData req, HttpStatusCode status, string message) { var r = req.CreateResponse(status); r.WriteString(JsonSerializer.Serialize(new { error = message })); return r; }
    private static Task<HttpResponseData> Json(HttpRequestData req, HttpStatusCode status, object value)
    {
        var r = req.CreateResponse(status);
        r.Headers.Add("Content-Type", "application/json; charset=utf-8");
        r.WriteString(JsonSerializer.Serialize(value, JsonOptions));
        return Task.FromResult(r);
    }
}
