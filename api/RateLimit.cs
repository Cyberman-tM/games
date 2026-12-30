using System.Net;
using System.Net.Sockets;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;
using Microsoft.Azure.Functions.Worker.Middleware;

namespace KlingonGames.Api;

// Rejects an address that sends too many requests, before the request reaches the storage.
// Every instance of the API counts for itself, and only in memory.
public sealed class RateLimitMiddleware : IFunctionsWorkerMiddleware
{
    private static readonly RateLimiter Limiter = new(maxRequests: 100, windowSeconds: 10);

    public async Task Invoke(FunctionContext context, FunctionExecutionDelegate next)
    {
        var req = await context.GetHttpRequestDataAsync();
        if (req is not null
            && ClientAddress(req) is { } address
            && !Limiter.Allow(address, DateTimeOffset.UtcNow))
        {
            var response = req.CreateResponse(HttpStatusCode.TooManyRequests);
            response.Headers.Add("Content-Type", "application/json; charset=utf-8");
            response.WriteString("""{"error":"too_many_requests"}""");
            context.GetInvocationResult().Value = response;
            return;
        }
        await next(context);
    }

    public static string? ClientAddress(HttpRequestData req) =>
        req.Headers.TryGetValues("X-Forwarded-For", out var values) ? ClientAddress(string.Join(',', values)) : null;

    // Azure appends the address of the caller. Entries before it come from the caller and may be made up.
    // Without a public address, for example in a local run, there is no limit.
    public static string? ClientAddress(string forwardedFor)
    {
        foreach (var entry in forwardedFor.Split(',', StringSplitOptions.TrimEntries).Reverse())
        {
            if (!IPEndPoint.TryParse(entry, out var endPoint)) continue;
            var address = endPoint.Address.IsIPv4MappedToIPv6 ? endPoint.Address.MapToIPv4() : endPoint.Address;
            if (IsPrivate(address)) continue;
            // An IPv6 connection has a whole /64 network of addresses.
            return address.AddressFamily == AddressFamily.InterNetworkV6
                ? Convert.ToHexString(address.GetAddressBytes(), 0, 8)
                : address.ToString();
        }
        return null;
    }

    private static bool IsPrivate(IPAddress address)
    {
        if (IPAddress.IsLoopback(address) || address.IsIPv6LinkLocal || address.IsIPv6UniqueLocal) return true;
        var bytes = address.GetAddressBytes();
        return bytes.Length == 4 && bytes switch
        {
            [10, ..] or [192, 168, ..] or [169, 254, ..] => true,
            [172, >= 16 and <= 31, ..] => true,
            [100, >= 64 and <= 127, ..] => true,
            _ => false
        };
    }
}

// Counts the requests per sender (an address or a person in a room) in fixed windows of time.
public sealed class RateLimiter(int maxRequests, int windowSeconds)
{
    private readonly Dictionary<string, int> counts = [];
    private long currentWindow;

    public bool Allow(string sender, DateTimeOffset now)
    {
        lock (counts)
        {
            StartWindow(now);
            var count = counts.GetValueOrDefault(sender) + 1;
            counts[sender] = count;
            return count <= maxRequests;
        }
    }

    // Only looks, for requests that count later or not at all.
    public bool IsUsedUp(string sender, DateTimeOffset now)
    {
        lock (counts)
        {
            StartWindow(now);
            return counts.GetValueOrDefault(sender) >= maxRequests;
        }
    }

    private void StartWindow(DateTimeOffset now)
    {
        var window = now.ToUnixTimeSeconds() / windowSeconds;
        if (window == currentWindow) return;
        counts.Clear();
        currentWindow = window;
    }
}
