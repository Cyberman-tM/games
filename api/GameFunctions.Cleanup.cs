using Azure.Data.Tables;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Extensions.Logging;

namespace KlingonGames.Api;

// Deletes the data of closed rooms every hour, even if nobody opens the room list.
public sealed partial class GameFunctions
{
    // Joining reserves the name shortly before the participant is stored, so a new claim may still get its owner.
    private static readonly TimeSpan UnusedNameAge = TimeSpan.FromMinutes(5);

    [Function("CleanUp")]
    public async Task CleanUp([TimerTrigger("0 0 * * * *")] TimerInfo timer, FunctionContext context)
    {
        var (deleted, failed) = await CleanUpRooms();
        var names = await DeleteUnusedNames();
        var logger = context.GetLogger("CleanUp");
        logger.LogInformation("Deleted the content of {Rooms} rooms and {Names} unused names.", deleted, names);
        if (failed > 0) logger.LogError("The content of {Rooms} closed rooms could not be deleted.", failed);
    }

    private async Task<(int Deleted, int Failed)> CleanUpRooms()
    {
        await foreach (var room in rooms.QueryAsync<TableEntity>(x => x.PartitionKey == "room"))
        {
            if (Lifecycle(room) != "open") continue;
            var counts = await Counts(room.RowKey);
            if (!counts.humanOnline) await CloseIfAbandoned(room, counts.lastHumanSeen);
        }

        // Reads the rooms again, because closing a room changes its ETag.
        var deleted = 0;
        var failed = 0;
        await foreach (var room in rooms.QueryAsync<TableEntity>(x => x.PartitionKey == "room"))
        {
            if (Lifecycle(room) != "expired") continue;
            if (room.GetBoolean("ContentDeleted") == true) await DeleteOldRoomRow(room);
            else if (await DeleteRoomContent(room)) deleted++;
            else failed++;
        }
        return (deleted, failed);
    }

    // Names stay behind if joining was interrupted after the name had been reserved.
    private async Task<int> DeleteUnusedNames()
    {
        var deleted = 0;
        await foreach (var claim in nameClaims.QueryAsync<TableEntity>(x => x.PartitionKey == "name"))
        {
            if (DateTimeOffset.UtcNow - claim.Timestamp < UnusedNameAge) continue;
            var owner = await participants.GetEntityIfExistsAsync<TableEntity>(
                Text(claim, "RoomCode") ?? "",
                Text(claim, "ParticipantId") ?? "");
            if (owner.HasValue) continue;
            try
            {
                // The ETag check keeps the name if somebody reserves it at this moment.
                await nameClaims.DeleteEntityAsync(claim.PartitionKey, claim.RowKey, claim.ETag);
                deleted++;
            }
            catch (Exception ex) when (IsStorageError(ex)) { } // The next run tries again.
        }
        return deleted;
    }
}
