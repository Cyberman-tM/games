using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Azure;
using Azure.Data.Tables;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

// Player names, profiles and managed avatars.
public sealed partial class GameFunctions
{
    [Function("ClaimManagedAvatar")]
    public async Task<HttpResponseData> ClaimManagedAvatar(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "managed/{id}/claim")] HttpRequestData req,
        string id)
    {
        if (await ReadInput<ManagedAvatarClaimRequest>(req) is not { } input)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (string.IsNullOrWhiteSpace(input.ClaimCode))
            return Error(req, HttpStatusCode.BadRequest, "managed_claim_invalid");
        var row = await managedAvatars.GetEntityIfExistsAsync<TableEntity>("managed", id);
        if (!row.HasValue) return Error(req, HttpStatusCode.NotFound, "managed_claim_invalid");
        var entity = row.Value!;
        if (Text(entity, "Status") == "disabled"
            || !CryptographicEquals(Text(entity, "ClaimCodeHash"), Hash(input.ClaimCode.Trim())))
            return Error(req, HttpStatusCode.NotFound, "managed_claim_invalid");
        var profile = JsonSerializer.Deserialize<ParticipantProfile>(Text(entity, "ProfileJson") ?? "{}", JsonOptions);
        if (profile is null || string.IsNullOrWhiteSpace(profile.Name))
            return Error(req, HttpStatusCode.InternalServerError, "managed_profile_invalid");
        var url = Text(entity, "AvatarUrl");
        if (!Uri.TryCreate(url, UriKind.Absolute, out var avatarUrl) || avatarUrl.Scheme != Uri.UriSchemeHttps)
            return Error(req, HttpStatusCode.InternalServerError, "managed_profile_invalid");
        var avatar = new AvatarConfig("managed", ManagedId: id, Url: url, Proof: ManagedProof(profile.Name, id, url));
        return await Json(req, HttpStatusCode.OK, new ManagedAvatarClaimResponse(profile with { Avatar = avatar }));
    }

    private async Task<bool> ReserveName(ParticipantProfile profile, string code, string participantId)
    {
        var name = profile.Name;
        for (var attempt = 0; attempt < 5; attempt++)
        {
            if (await IsBlockedName(name, ClaimedManagedId(profile))) return false;
            await foreach (var participant in participants.QueryAsync<TableEntity>())
            {
                var seen = participant.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue;
                if ((IsNpc(participant) || DateTimeOffset.UtcNow - seen < OnlineWindow)
                    && string.Equals(
                        Text(participant, "DisplayName")?.Trim(),
                        name.Trim(),
                        StringComparison.OrdinalIgnoreCase))
                    return false;
            }
            var key = NameKey(name);
            var existing = await nameClaims.GetEntityIfExistsAsync<TableEntity>("name", key);
            if (existing.HasValue)
            {
                var claim = existing.Value!;
                var owner = await participants.GetEntityIfExistsAsync<TableEntity>(
                    Text(claim, "RoomCode") ?? "",
                    Text(claim, "ParticipantId") ?? "");
                if (owner.HasValue
                    && DateTimeOffset.UtcNow - (owner.Value!.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue)
                        < OnlineWindow)
                    return false;
                try
                {
                    await nameClaims.DeleteEntityAsync(claim.PartitionKey, claim.RowKey, claim.ETag);
                } catch (RequestFailedException ex) when (ex.Status == 404 || ex.Status == 412) { continue; }
            }
            try
            {
                await nameClaims.AddEntityAsync(new TableEntity("name", key)
                {
                    ["DisplayName"] = name.Trim(),
                    ["RoomCode"] = code.ToUpperInvariant(),
                    ["ParticipantId"] = participantId
                });
                return true;
            }
            catch (RequestFailedException ex) when (ex.Status == 409) { }
        }
        return false;
    }

    private async Task<bool> IsBlockedName(string name, string? managedId)
    {
        if (string.Equals(name.Trim(), SystemParticipant.DisplayName, StringComparison.OrdinalIgnoreCase)) return true;
        var blocked = await blockedNames.GetEntityIfExistsAsync<TableEntity>("name", NameKey(name));
        if (blocked.HasValue && Text(blocked.Value!, "Active") != "false") return true;
        await foreach (var managed in managedAvatars.QueryAsync<TableEntity>(x => x.PartitionKey == "managed"))
        {
            if (managedId is not null && managed.RowKey == managedId) continue;
            var profile = JsonSerializer.Deserialize<ParticipantProfile>(
                Text(managed, "ProfileJson") ?? "{}",
                JsonOptions);
            if (profile is not null
                && string.Equals(profile.Name.Trim(), name.Trim(), StringComparison.OrdinalIgnoreCase))
                return true;
        }
        return false;
    }

    private Task ReleaseName(TableEntity participant) =>
        ReleaseName(Text(participant, "DisplayName") ?? "", participant.RowKey);

    private async Task ReleaseName(string name, string participantId)
    {
        var claim = await nameClaims.GetEntityIfExistsAsync<TableEntity>("name", NameKey(name));
        if (claim.HasValue && Text(claim.Value!, "ParticipantId") == participantId)
        {
            try
            {
                await nameClaims.DeleteEntityAsync(claim.Value!.PartitionKey, claim.Value!.RowKey, claim.Value!.ETag);
            } catch (RequestFailedException ex) when (ex.Status == 404 || ex.Status == 412) { }
        }
    }

    private static bool ValidProfile(ParticipantProfile profile)
        => profile.Name.Trim().Length is > 0 and <= MaxDisplayNameLength
            && profile.Language.Trim().Length is >= 2 and <= 8
            && (string.IsNullOrEmpty(profile.Color) || IsHexColor(profile.Color))
            && (string.IsNullOrEmpty(profile.Country) || IsCountryCode(profile.Country))
            && ValidAvatar(profile)
            && ValidManagedAvatar(profile);

    // Puts a checked profile together again from the values that belong to it. ValidAvatar checks a field only for
    // the type that uses it, so everything else is left out. The Discord link is not used yet.
    private static ParticipantProfile CleanProfile(ParticipantProfile profile) => new(
        profile.Name.Trim(),
        profile.Avatar is { } avatar ? CleanAvatar(avatar) : null,
        Color: profile.Color,
        Language: profile.Language.Trim(),
        Country: profile.Country);

    private static AvatarConfig CleanAvatar(AvatarConfig avatar)
    {
        var look = new AvatarConfig(
            avatar.Type,
            Font: avatar.Font,
            Background: avatar.Background,
            InitialsColor: avatar.InitialsColor);
        return avatar.Type switch
        {
            "initials" => look with { Initials = avatar.Initials },
            "motif" => look with { Motif = avatar.Motif }, // WithMotifImage adds the picture.
            "gravatar" => look with { GravatarHash = avatar.GravatarHash },
            "managed" => look with { ManagedId = avatar.ManagedId, Url = avatar.Url, Proof = avatar.Proof },
            _ => look
        };
    }

    private static bool IsCountryCode(string value) => value.Length == 2 && value.All(char.IsAsciiLetter);

    private static bool ValidAvatar(ParticipantProfile profile)
    {
        var avatar = profile.Avatar;
        if (avatar is null) return true;
        var types = new[] { "none", "initials", "motif", "gravatar", "managed" };
        var fonts = new[] { "normal", "lexend", "piqad" };
        var backgrounds = new[] { "steel", "crimson", "gold", "void", "military" };
        var hex = IsHexColor(avatar.InitialsColor);
        return types.Contains(avatar.Type)
            && fonts.Contains(avatar.Font)
            && (backgrounds.Contains(avatar.Background) || IsHexColor(avatar.Background))
            && hex &&
            (avatar.Type != "initials" || (avatar.Initials?.Length is <= 12 && avatar.Initials is not null)) &&
            (avatar.Type != "motif" || ValidMotif(avatar.Motif)) &&
            (avatar.Type != "gravatar"
                || (avatar.GravatarHash?.Length == 64 && avatar.GravatarHash.All(Uri.IsHexDigit)));
    }

    private static bool IsHexColor(string? value)
        => value is { Length: 7 } && value[0] == '#' && value.Skip(1).All(Uri.IsHexDigit);

    private static bool ValidManagedAvatar(ParticipantProfile profile)
    {
        var avatar = profile.Avatar;
        if (avatar is null || avatar.Type != "managed") return true;
        return !string.IsNullOrWhiteSpace(avatar.ManagedId)
            && Uri.TryCreate(avatar.Url, UriKind.Absolute, out var url)
            && url.Scheme == Uri.UriSchemeHttps
            && CryptographicEquals(avatar.Proof, ManagedProof(profile.Name, avatar.ManagedId!, avatar.Url!));
    }

    // Only a managed avatar with a valid proof may use the reserved name. For other types the ID proves nothing.
    private static string? ClaimedManagedId(ParticipantProfile profile)
        => profile.Avatar is { Type: "managed" } avatar ? avatar.ManagedId : null;

    // False if an admin has blocked or deleted the managed avatar since it was claimed.
    private async Task<bool> ManagedAvatarAllowed(ParticipantProfile profile)
    {
        if (ClaimedManagedId(profile) is not { } id) return true;
        var row = await managedAvatars.GetEntityIfExistsAsync<TableEntity>("managed", id);
        return row.HasValue && Text(row.Value!, "Status") != "disabled";
    }

    private static string ManagedProof(string name, string id, string url)
        => Convert.ToHexString(HMACSHA256.HashData(
            Encoding.UTF8.GetBytes(Environment.GetEnvironmentVariable("AzureWebJobsStorage") ?? "development-only"),
            Encoding.UTF8.GetBytes($"{name}\n{id}\n{url}")));

    private static bool CryptographicEquals(string? left, string? right)
        => !string.IsNullOrWhiteSpace(left)
            && !string.IsNullOrWhiteSpace(right)
            && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(left), Encoding.UTF8.GetBytes(right));

    private static string NameKey(string name)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(name.Trim().ToUpperInvariant())));

    private static string? ProfileColor(TableEntity participant)
    {
        try
        {
            return JsonSerializer.Deserialize<ParticipantProfile>(
                Text(participant, "ProfileJson") ?? "{}",
                JsonOptions)?.Color;
        }
        catch (JsonException) { return null; }
    }

    internal static string? QueryValue(Uri url, string key)
        => url.Query
            .TrimStart('?')
            .Split('&', StringSplitOptions.RemoveEmptyEntries)
            .Select(part => part.Split('=', 2))
            .Where(parts => parts.Length == 2 && string.Equals(parts[0], key, StringComparison.OrdinalIgnoreCase))
            .Select(parts => Uri.UnescapeDataString(parts[1].Replace('+', ' ')))
            .FirstOrDefault();
}
