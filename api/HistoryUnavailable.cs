using System.Net;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;
using Microsoft.Azure.Functions.Worker.Middleware;
using Microsoft.Extensions.Logging;

namespace KlingonGames.Api;

// An event of the game exists but could not be read. Usually that works again with the next request.
public sealed class HistoryUnavailableException(Exception cause)
    : Exception("The history could not be read completely.", cause);

// Many functions read the history, so the answer for this error is given here for all of them.
public sealed class HistoryUnavailableMiddleware : IFunctionsWorkerMiddleware
{
    public async Task Invoke(FunctionContext context, FunctionExecutionDelegate next)
    {
        try { await next(context); }
        catch (Exception ex)
            when (ex is HistoryUnavailableException || ex.InnerException is HistoryUnavailableException)
        {
            if (await context.GetHttpRequestDataAsync() is not { } req) throw;
            context.GetLogger<HistoryUnavailableMiddleware>().LogError(ex, "The history could not be read completely.");
            var response = req.CreateResponse(HttpStatusCode.ServiceUnavailable);
            response.Headers.Add("Content-Type", "application/json; charset=utf-8");
            response.Headers.Add("Cache-Control", "no-store");
            response.WriteString("""{"error":"history_unavailable"}""");
            context.GetInvocationResult().Value = response;
        }
    }
}
