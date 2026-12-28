using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace KlingonGames.Api;

public sealed record AdminUser(long Id, string Login);

// The signed content of the admin cookie. Nothing is stored for it, so whether the user
// is still an admin has to be checked with every request.
public static class AdminSession
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromHours(8);

    // GitHub names only consist of letters, digits and hyphens, so the dot is free as a separator.
    public static string Create(AdminUser user, string secret, DateTimeOffset now)
    {
        var expires = now.Add(Lifetime).ToUnixTimeSeconds();
        var content = string.Create(CultureInfo.InvariantCulture, $"{user.Id}.{user.Login}.{expires}");
        return $"{content}.{Sign(content, secret)}";
    }

    public static AdminUser? Read(string? value, string? secret, DateTimeOffset now)
    {
        if (string.IsNullOrWhiteSpace(value) || string.IsNullOrWhiteSpace(secret)) return null;
        var parts = value.Split('.');
        if (parts.Length != 4) return null;
        if (!SameText(parts[3], Sign(string.Join('.', parts[..3]), secret))) return null;
        return long.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out var id)
            && long.TryParse(parts[2], NumberStyles.None, CultureInfo.InvariantCulture, out var expires)
            && now.ToUnixTimeSeconds() < expires
            ? new(id, parts[1])
            : null;
    }

    // Takes the same time for every wrong value.
    public static bool SameText(string left, string right) =>
        CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(left), Encoding.UTF8.GetBytes(right));

    private static string Sign(string content, string secret) =>
        Convert.ToHexString(HMACSHA256.HashData(
            Encoding.UTF8.GetBytes($"klingon-admin-session:{secret}"),
            Encoding.UTF8.GetBytes(content)));
}
