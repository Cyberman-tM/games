using System.Buffers.Binary;
using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Azure;
using Azure.Data.Tables;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

// Managed avatars and avatar motifs, both created on the admin page.
public sealed partial class GameFunctions
{
    private const int MaxImageSide = 256;
    private const int MaxImageBytes = 300 * 1024;
    private const int MaxMotifNameLength = 40;
    private static readonly string[] BuiltInMotifs = ["trefoil", "bop", "fist", "book", "dice", "batleth"];

    private readonly TableClient motifs = new(Environment.GetEnvironmentVariable("AzureWebJobsStorage"), "AvatarMotifs");

    // Browsers load the pictures directly from this container. It is created with the first upload.
    private readonly BlobContainerClient? images =
        Environment.GetEnvironmentVariable("SignalStorageConnection") is { Length: > 0 } connection
            ? new BlobContainerClient(connection, "avatars")
            : null;

    // Hidden motifs are part of the list, because players who already use one still need its picture.
    [Function("ListMotifs")]
    public async Task<HttpResponseData> ListMotifs(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "avatar-motifs")] HttpRequestData req)
        => await Json(req, HttpStatusCode.OK, new { motifs = await ReadMotifs() });

    [Function("AdminAddAvatar")]
    public async Task<HttpResponseData> AdminAddAvatar(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "manage/avatars")] HttpRequestData req)
    {
        var admin = await AuthenticateAdmin(req);
        if (admin is null) return AdminLoginRequired(req);
        var input = await ReadInput<ManagedAvatarRequest>(req);
        if (input is null) return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var id = Guid.NewGuid().ToString("N");
        if (await ManagedInputError(input, id) is { } inputError)
            return Error(req, HttpStatusCode.BadRequest, inputError);
        var picture = ReadPng(input.Image);
        if (picture is null) return Error(req, HttpStatusCode.BadRequest, "image_invalid");
        var url = await UploadImage($"managed/{id}", picture);
        if (url is null) return Error(req, HttpStatusCode.ServiceUnavailable, "images_unavailable");

        var claimCode = NewClaimCode();
        await managedAvatars.AddEntityAsync(new TableEntity("managed", id)
        {
            ["ProfileJson"] = ManagedProfileJson(new ParticipantProfile(""), input),
            ["AvatarUrl"] = url,
            ["ClaimCodeHash"] = Hash(claimCode),
            ["Status"] = "active",
            ["AddedBy"] = admin.Login,
            ["AddedAt"] = DateTimeOffset.UtcNow
        });
        return await AdminOverviewResult(req, admin, NewClaim(id, claimCode));
    }

    // Whoever has already claimed the avatar keeps the old name and picture until the link is opened again.
    [Function("AdminChangeAvatar")]
    public async Task<HttpResponseData> AdminChangeAvatar(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "manage/avatars/{id}")] HttpRequestData req,
        string id)
    {
        var admin = await AuthenticateAdmin(req);
        if (admin is null) return AdminLoginRequired(req);
        var input = await ReadInput<ManagedAvatarRequest>(req);
        if (input is null) return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var row = await managedAvatars.GetEntityIfExistsAsync<TableEntity>("managed", id);
        if (!row.HasValue) return Error(req, HttpStatusCode.NotFound, "managed_avatar_not_found");
        if (await ManagedInputError(input, id) is { } inputError)
            return Error(req, HttpStatusCode.BadRequest, inputError);

        var changes = new TableEntity("managed", id)
        {
            ["ProfileJson"] = ManagedProfileJson(ReadManagedProfile(row.Value!) ?? new ParticipantProfile(""), input)
        };
        if (!string.IsNullOrEmpty(input.Image))
        {
            var picture = ReadPng(input.Image);
            if (picture is null) return Error(req, HttpStatusCode.BadRequest, "image_invalid");
            var url = await UploadImage($"managed/{id}", picture);
            if (url is null) return Error(req, HttpStatusCode.ServiceUnavailable, "images_unavailable");
            changes["AvatarUrl"] = url;
        }
        return await ChangeRow(managedAvatars, changes)
            ? await AdminOverviewResult(req, admin)
            : Error(req, HttpStatusCode.NotFound, "managed_avatar_not_found");
    }

    // Only the hash of the code is stored, so a lost link has to be replaced. The old link stops working.
    [Function("AdminRenewAvatarLink")]
    public async Task<HttpResponseData> AdminRenewAvatarLink(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "manage/avatars/{id}/link")] HttpRequestData req,
        string id)
    {
        var admin = await AuthenticateAdmin(req);
        if (admin is null) return AdminLoginRequired(req);
        var claimCode = NewClaimCode();
        return await ChangeRow(managedAvatars, new("managed", id) { ["ClaimCodeHash"] = Hash(claimCode) })
            ? await AdminOverviewResult(req, admin, NewClaim(id, claimCode))
            : Error(req, HttpStatusCode.NotFound, "managed_avatar_not_found");
    }

    [Function("AdminAvatarStatus")]
    public async Task<HttpResponseData> AdminAvatarStatus(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "manage/avatars/{id}/status")] HttpRequestData req,
        string id)
    {
        var admin = await AuthenticateAdmin(req);
        if (admin is null) return AdminLoginRequired(req);
        if (await ReadInput<ManagedStatusRequest>(req) is not { Disabled: { } disabled })
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        return await ChangeRow(managedAvatars, new("managed", id) { ["Status"] = disabled ? "disabled" : "active" })
            ? await AdminOverviewResult(req, admin)
            : Error(req, HttpStatusCode.NotFound, "managed_avatar_not_found");
    }

    [Function("AdminDeleteAvatar")]
    public async Task<HttpResponseData> AdminDeleteAvatar(
        [HttpTrigger(AuthorizationLevel.Anonymous, "delete", Route = "manage/avatars/{id}")] HttpRequestData req,
        string id)
    {
        var admin = await AuthenticateAdmin(req);
        if (admin is null) return AdminLoginRequired(req);
        // An avatar that is already gone is no error. Looking it up also keeps other text out of the blob prefix.
        if ((await managedAvatars.GetEntityIfExistsAsync<TableEntity>("managed", id)).HasValue)
        {
            // The pictures go first. If that fails, the avatar is still in the list and can be deleted again.
            if (!await DeleteImages($"managed/{id}/"))
                return Error(req, HttpStatusCode.ServiceUnavailable, "images_unavailable");
            try { await managedAvatars.DeleteEntityAsync("managed", id, ETag.All); }
            catch (RequestFailedException ex) when (ex.Status == 404) { }
        }
        return await AdminOverviewResult(req, admin);
    }

    [Function("AdminAddMotif")]
    public async Task<HttpResponseData> AdminAddMotif(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "manage/motifs")] HttpRequestData req)
    {
        var admin = await AuthenticateAdmin(req);
        if (admin is null) return AdminLoginRequired(req);
        var input = await ReadInput<MotifRequest>(req);
        if (input is null) return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var nameDe = (input.NameDe ?? "").Trim();
        var nameEn = (input.NameEn ?? "").Trim();
        if (nameDe.Length is < 1 or > MaxMotifNameLength || nameEn.Length is < 1 or > MaxMotifNameLength)
            return Error(req, HttpStatusCode.BadRequest, "motif_name_invalid");
        var picture = ReadPng(input.Image);
        if (picture is null) return Error(req, HttpStatusCode.BadRequest, "image_invalid");
        var id = Guid.NewGuid().ToString("N");
        var url = await UploadImage($"motifs/{id}", picture);
        if (url is null) return Error(req, HttpStatusCode.ServiceUnavailable, "images_unavailable");

        await motifs.AddEntityAsync(new TableEntity("motif", id)
        {
            ["NameDe"] = nameDe,
            ["NameEn"] = nameEn,
            ["Url"] = url,
            ["Tinted"] = input.Tinted,
            ["Hidden"] = false,
            ["AddedBy"] = admin.Login,
            ["AddedAt"] = DateTimeOffset.UtcNow
        });
        return await AdminOverviewResult(req, admin);
    }

    [Function("AdminMotifStatus")]
    public async Task<HttpResponseData> AdminMotifStatus(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "manage/motifs/{id}/status")] HttpRequestData req,
        string id)
    {
        var admin = await AuthenticateAdmin(req);
        if (admin is null) return AdminLoginRequired(req);
        if (await ReadInput<MotifStatusRequest>(req) is not { Hidden: { } hidden })
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        return await ChangeRow(motifs, new("motif", id) { ["Hidden"] = hidden })
            ? await AdminOverviewResult(req, admin)
            : Error(req, HttpStatusCode.NotFound, "motif_not_found");
    }

    private async Task<MotifDto[]> ReadMotifs()
    {
        var list = new List<MotifDto>();
        await foreach (var row in motifs.QueryAsync<TableEntity>(x => x.PartitionKey == "motif"))
            list.Add(new(
                row.RowKey,
                Text(row, "NameDe") ?? "",
                Text(row, "NameEn") ?? "",
                Text(row, "Url") ?? "",
                row.GetBoolean("Tinted") == true,
                row.GetBoolean("Hidden") == true));
        return list.OrderBy(motif => motif.NameDe, StringComparer.OrdinalIgnoreCase).ToArray();
    }

    private async Task<AdminAvatarDto[]> ReadManagedAvatars()
    {
        var list = new List<AdminAvatarDto>();
        await foreach (var row in managedAvatars.QueryAsync<TableEntity>(x => x.PartitionKey == "managed"))
        {
            var profile = ReadManagedProfile(row);
            list.Add(new(
                row.RowKey,
                profile?.Name ?? "",
                profile?.Language ?? "de",
                Text(row, "AvatarUrl"),
                Text(row, "Status") == "disabled",
                Text(row, "AddedBy")));
        }
        return list.OrderBy(avatar => avatar.Name, StringComparer.OrdinalIgnoreCase).ToArray();
    }

    // The address of the picture always comes from the table and never from the browser of the player.
    // Null if the motif does not exist.
    private async Task<ParticipantProfile?> WithMotifImage(ParticipantProfile profile)
    {
        if (profile.Avatar is not { Type: "motif" } avatar) return profile;
        if (BuiltInMotifs.Contains(avatar.Motif)) return profile with { Avatar = avatar with { Url = null, Tinted = null } };
        var row = await motifs.GetEntityIfExistsAsync<TableEntity>("motif", avatar.Motif!);
        return row.HasValue
            ? profile with
            {
                Avatar = avatar with { Url = Text(row.Value!, "Url"), Tinted = row.Value!.GetBoolean("Tinted") == true }
            }
            : null;
    }

    private static bool ValidMotif(string? motif) =>
        motif is not null && (BuiltInMotifs.Contains(motif) || UploadedMotifId().IsMatch(motif));

    [GeneratedRegex(@"\A[0-9a-f]{32}\z")]
    private static partial Regex UploadedMotifId();

    private async Task<string?> ManagedInputError(ManagedAvatarRequest input, string id)
    {
        var name = (input.Name ?? "").Trim();
        if (name.Length is < 1 or > MaxDisplayNameLength) return "managed_name_invalid";
        if ((input.Language ?? "").Trim().Length is < 2 or > 8) return "invalid_request";
        return await IsBlockedName(name, id) ? "name_blocked" : null;
    }

    private static string ManagedProfileJson(ParticipantProfile profile, ManagedAvatarRequest input) =>
        JsonSerializer.Serialize(
            profile with { Name = input.Name!.Trim(), Language = input.Language!.Trim() },
            JsonOptions);

    private static ParticipantProfile? ReadManagedProfile(TableEntity row)
    {
        try { return JsonSerializer.Deserialize<ParticipantProfile>(Text(row, "ProfileJson") ?? "{}", JsonOptions); }
        catch (JsonException) { return null; }
    }

    private static string NewClaimCode() => Convert.ToHexString(RandomNumberGenerator.GetBytes(24));

    // GAME_URL is the address of the landing page. Without it the admin page shows only the end of the link.
    private static AdminClaimDto NewClaim(string id, string claimCode) => new(
        id,
        $"{Environment.GetEnvironmentVariable("GAME_URL")?.Trim()}#managed={Uri.EscapeDataString(id)}&claim={claimCode}",
        !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("GAME_URL")));

    private static async Task<T?> ReadInput<T>(HttpRequestData req) where T : class
    {
        try { return await JsonSerializer.DeserializeAsync<T>(req.Body, JsonOptions); }
        catch (JsonException) { return null; }
    }

    // Changes only the given columns. False if the row does not exist.
    private static async Task<bool> ChangeRow(TableClient table, TableEntity changes)
    {
        try
        {
            await table.UpdateEntityAsync(changes, ETag.All, TableUpdateMode.Merge);
            return true;
        }
        catch (RequestFailedException ex) when (ex.Status == 404) { return false; }
    }

    // The admin page converts every picture to a small PNG. Anything else is rejected, SVG as well, as it may hold scripts.
    private static byte[]? ReadPng(string? base64)
    {
        if (string.IsNullOrEmpty(base64) || base64.Length > MaxImageBytes * 4 / 3 + 4) return null;
        byte[] bytes;
        try { bytes = Convert.FromBase64String(base64); }
        catch (FormatException) { return null; }
        ReadOnlySpan<byte> start = [0x89, (byte)'P', (byte)'N', (byte)'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13];
        // The header with width and height comes first in every PNG.
        if (bytes.Length is < 33 or > MaxImageBytes
            || !bytes.AsSpan().StartsWith(start)
            || !bytes.AsSpan(12, 4).SequenceEqual("IHDR"u8))
            return null;
        var width = BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(16));
        var height = BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(20));
        return width is >= 1 and <= MaxImageSide && height is >= 1 and <= MaxImageSide ? bytes : null;
    }

    // Every picture gets a new address, so browsers can keep it forever. Null if the storage does not accept it.
    private async Task<string?> UploadImage(string folder, byte[] picture)
    {
        if (images is null) return null;
        try
        {
            await images.CreateIfNotExistsAsync(PublicAccessType.Blob);
            var blob = images.GetBlobClient($"{folder}/{Guid.NewGuid():N}.png");
            await blob.UploadAsync(new BinaryData(picture), new BlobUploadOptions
            {
                HttpHeaders = new BlobHttpHeaders
                {
                    ContentType = "image/png",
                    CacheControl = "public, max-age=31536000, immutable"
                }
            });
            return blob.Uri.AbsoluteUri;
        }
        catch (RequestFailedException) { return null; }
    }

    private async Task<bool> DeleteImages(string prefix)
    {
        if (images is null) return true;
        try
        {
            await foreach (var blob in images.GetBlobsAsync(prefix: prefix))
                await images.DeleteBlobIfExistsAsync(blob.Name);
            return true;
        }
        catch (RequestFailedException ex) when (ex.Status == 404) { return true; } // Nothing was ever uploaded.
        catch (RequestFailedException) { return false; }
    }
}
