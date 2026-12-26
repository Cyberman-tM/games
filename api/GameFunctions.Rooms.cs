using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using Azure;
using Azure.Data.Tables;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;

namespace KlingonGames.Api;

// Creating, listing, joining and leaving rooms.
public sealed partial class GameFunctions
{
    [Function("CreateRoom")]
    public Task<HttpResponseData> Create(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms")] HttpRequestData req)
            => CreateOrJoin(req, null);

    [Function("ListRooms")]
    public async Task<HttpResponseData> ListRooms(
        [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "rooms")] HttpRequestData req)
    {
        var list = new List<RoomListItemDto>();
        var requestedName = QueryValue(req.Url, "name");
        var closedRooms = 0;
        await foreach (var room in rooms.QueryAsync<TableEntity>(x => x.PartitionKey == "room"))
        {
            if (Lifecycle(room) != "open") continue;
            var roomName = Text(room, "RoomName") ?? $"Raum {room.RowKey}";
            if (requestedName is not null
                && !string.Equals(roomName.Trim(), requestedName.Trim(), StringComparison.OrdinalIgnoreCase))
                continue;
            var counts = await Counts(room.RowKey);
            if (!counts.humanOnline)
            {
                if (closedRooms < MaxRoomsClosedPerRequest && await CloseIfAbandoned(room, counts.lastHumanSeen))
                    closedRooms++;
                continue;
            }
            list.Add(new(
                room.RowKey,
                roomName,
                counts.players,
                PlayerSlots(room),
                counts.spectators,
                Lifecycle(room),
                GameStatus(room)));
            if (requestedName is null && list.Count == 10) break;
        }
        return await Json(req, HttpStatusCode.OK, list);
    }

    [Function("JoinRoom")]
    public Task<HttpResponseData> Join(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/participants")] HttpRequestData req,
        string code) => CreateOrJoin(req, code.ToUpperInvariant());

    [Function("TransferLeader")]
    public async Task<HttpResponseData> TransferLeader(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/leader")] HttpRequestData req,
        string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var current = await Authenticate(req, code);
        if (current is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(room, "OwnerParticipantId") != current.RowKey)
            return Error(req, HttpStatusCode.Forbidden, "forbidden");
        var input = await JsonSerializer.DeserializeAsync<LeaderTransferRequest>(req.Body, JsonOptions) ?? new();
        if (string.IsNullOrWhiteSpace(input.ParticipantId))
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var target = await participants.GetEntityIfExistsAsync<TableEntity>(code.ToUpperInvariant(), input.ParticipantId);
        if (!target.HasValue || Text(target.Value!, "Role") != "player" || IsNpc(target.Value!))
            return Error(req, HttpStatusCode.BadRequest, "leader_must_be_player");
        room = await SetLeader(code, input.ParticipantId);
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    [Function("LeaveRoom")]
    public async Task<HttpResponseData> Leave(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/leave")] HttpRequestData req,
        string code)
    {
        var participant = await Authenticate(req, code, includeLeaving: true);
        if (participant is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");

        // Revoke normal access before changing the room. Keep this row for a retried leave until the room update succeeds.
        if (Text(participant, "Role") != "leaving")
        {
            var beforeLeave = await FindRoom(code);
            if (beforeLeave is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
            beforeLeave = await ExpireTurnIfNeeded(code, beforeLeave);
            var wasPlayer = Text(participant, "Role") == "player";
            var inActiveGame = wasPlayer && GameStatus(beforeLeave) == "active";
            var leaving = new TableEntity(participant.PartitionKey, participant.RowKey)
            {
                ["Role"] = "leaving",
                ["WasPlayer"] = wasPlayer,
                ["LeftGameId"] = inActiveGame ? Text(beforeLeave, "GameId") ?? "" : "",
                ["DisplayName"] = Text(participant, "DisplayName") ?? "",
                ["JoinedAt"] = participant.GetDateTimeOffset("JoinedAt") ?? DateTimeOffset.UtcNow,
                ["SessionTokenHash"] = Text(participant, "SessionTokenHash") ?? ""
            };
            try { await participants.UpdateEntityAsync(leaving, ETag.All, TableUpdateMode.Replace); }
            catch (RequestFailedException ex) when (ex.Status == 404)
            {
                return await Json(req, HttpStatusCode.OK, new { ok = true });
            }
            participant = leaving;
        }

        for (var attempt = 0; attempt < 5; attempt++)
        {
            var room = await FindRoom(code);
            if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
            var playerId = participant.RowKey;
            var displayName = Text(participant, "DisplayName") ?? "";
            var status = GameStatus(room);
            if (participant.GetBoolean("WasPlayer") == true && (status == "active" ||
                (status == "ended" && (Text(participant, "LeftGameId") == Text(room, "GameId") ||
                    ReadFinalStandings(room)?.Any(player => player.ParticipantId == playerId ||
                        (player.ParticipantId is null && player.DisplayName == displayName)) == true))))
            {
                var departed = ReadDepartedPlayers(room);
                departed[playerId] = displayName;
                room["DepartedPlayersJson"] = JsonSerializer.Serialize(departed, JsonOptions);
            }

            var wasLeader = Text(room, "OwnerParticipantId") == playerId;
            var wasTurn = Text(room, "CurrentTurnParticipantId") == playerId;
            var players = new List<TableEntity>();
            if (wasLeader || wasTurn)
            {
                await foreach (var player in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()
                    && x.GetString("Role") == "player"))
                    players.Add(player);
                players = players
                    .OrderBy(player => player.GetDateTimeOffset("JoinedAt") ?? DateTimeOffset.MaxValue)
                    .ToList();
            }
            if (wasLeader)
                room["OwnerParticipantId"] = players.FirstOrDefault(player =>
                    !IsNpc(player)
                        && DateTimeOffset.UtcNow - (player.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue) < OnlineWindow)?.RowKey ?? "";

            (string Type, JsonElement Data)? gameEnd = null;
            if (RoomGameKey(room) == "dice")
            {
                var hands = ReadDiceHands(room);
                if (hands.Remove(playerId)) room["DiceHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
                if (status == "active")
                {
                    var usedDice = ReadUsedDice(room);
                    if (Text(room, "StarterDieParticipantId") == playerId && usedDice.Add("00"))
                    {
                        room["DiceUsedIdsJson"] = JsonSerializer.Serialize(usedDice, JsonOptions);
                        if (DiceExhausted(usedDice)) gameEnd = EndDiceGame(room);
                    }
                    if (wasTurn && gameEnd is null) AdvanceDiceTurn(room, playerId, players);
                }
            }
            else
            {
                var hands = ReadScrabbleHands(room);
                if (hands?.Remove(playerId) == true)
                    room["ScrabbleHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
                if (status == "active" && participant.GetBoolean("WasPlayer") == true)
                    room.Remove("ScrabblePassedIdsJson");
                if (wasTurn && status == "active")
                {
                    var order = PlayersInTurnOrder(room, players.Append(participant));
                    var index = order.FindIndex(player => player.RowKey == playerId);
                    var next = players.Count == 0 ? null : order[(index + 1) % order.Count];
                    gameEnd = AdvanceScrabbleTurn(
                        room,
                        next?.RowKey ?? "",
                        next is not null && index == order.Count - 1);
                }
            }

            var hasOnlineHuman = false;
            await foreach (var remaining in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()))
            {
                if (remaining.RowKey == playerId
                    || IsNpc(remaining)
                    || Text(remaining, "Role") is not ("player" or "spectator"))
                    continue;
                if (DateTimeOffset.UtcNow - (remaining.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue) < OnlineWindow)
                {
                    hasOnlineHuman = true;
                    break;
                }
            }
            var closeRoom = !hasOnlineHuman;
            if (closeRoom) MarkRoomExpired(room);

            if (gameEnd is { } end)
            {
                if (await AppendHistory(
                    code,
                    room,
                    end.Type,
                    RoomGameKey(room),
                    Text(room, "GameId"),
                    playerId,
                    displayName,
                    end.Data,
                    publish: false) is null)
                    continue;
            }
            else
            {
                room["Version"] = Version(room) + 1;
                room["LastActivityAt"] = DateTimeOffset.UtcNow;
                try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
                catch (RequestFailedException ex) when (ex.Status == 412) { continue; }
            }

            if (closeRoom) await RemoveAllParticipants(code);
            else
            {
                await ReleaseName(participant);
                try { await participants.DeleteEntityAsync(participant.PartitionKey, playerId, ETag.All); }
                catch (RequestFailedException ex) when (ex.Status == 404) { }
            }
            await PublishSignal(code, Version(room));
            return await Json(req, HttpStatusCode.OK, new { ok = true });
        }
        return Error(req, HttpStatusCode.Conflict, "leave_pending");
    }

    private static void MarkRoomExpired(TableEntity room)
    {
        room["RoomLifecycle"] = "expired";
        room["GameStatus"] = "ended";
        room["OwnerParticipantId"] = "";
        room.Remove("CurrentTurnParticipantId");
        room.Remove("TurnDeadline");
    }

    private async Task RemoveAllParticipants(string code)
    {
        var remainingParticipants = new List<TableEntity>();
        await foreach (var remaining in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()))
            remainingParticipants.Add(remaining);
        foreach (var remaining in remainingParticipants)
        {
            await ReleaseName(remaining);
            try { await participants.DeleteEntityAsync(remaining.PartitionKey, remaining.RowKey, ETag.All); }
            catch (RequestFailedException ex) when (ex.Status == 404) { }
        }
    }

    // LastActivityAt also protects a new room whose first participant is not stored yet.
    private async Task<bool> CloseIfAbandoned(TableEntity room, DateTimeOffset lastHumanSeen)
    {
        var lastActivity = room.GetDateTimeOffset("LastActivityAt") ?? DateTimeOffset.MinValue;
        if (lastHumanSeen > lastActivity) lastActivity = lastHumanSeen;
        if (DateTimeOffset.UtcNow - lastActivity < AbandonedRoomTimeout) return false;
        MarkRoomExpired(room);
        room["Version"] = Version(room) + 1;
        room["LastActivityAt"] = DateTimeOffset.UtcNow;
        try
        {
            // The ETag check keeps the room open if someone joined in the meantime.
            await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace);
            await RemoveAllParticipants(room.RowKey);
            await PublishSignal(room.RowKey, Version(room));
            return true;
        }
        catch (RequestFailedException) { return false; } // Cleanup must not break the room list.
    }

    private async Task<HttpResponseData> CreateOrJoin(HttpRequestData req, string? code)
    {
        var input = await JsonSerializer.DeserializeAsync<CreateRoomRequest>(req.Body, JsonOptions) ?? new();
        var rulesCode = string.IsNullOrWhiteSpace(input.RulesCode) ? RuleCode.Default : input.RulesCode.Trim();
        var gameKey = RuleCode.TryDecode(rulesCode, out var initialRules) ? RuleCode.GameKey(initialRules) : null;
        if (code is null && gameKey is null) return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        var profile = input.Profile ?? new ParticipantProfile(input.DisplayName);
        if (string.IsNullOrWhiteSpace(profile.Name))
            return Error(req, HttpStatusCode.BadRequest, "display_name_required");
        if (profile.Name.Trim().Length > MaxDisplayNameLength)
            return Error(req, HttpStatusCode.BadRequest, "display_name_too_long");
        if (!ValidProfile(profile) || input.Role is not ("player" or "spectator"))
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        if (code is null)
        {
            if (input.Role != "player")
                return Error(req, HttpStatusCode.BadRequest, "spectator_requires_existing_room");
            code = await NewCode();
            var id = Guid.NewGuid().ToString("N");
            var roomName = string.IsNullOrWhiteSpace(input.RoomName) ? $"Raum {code}" : input.RoomName.Trim();
            if (!ValidRoomName(roomName)) return Error(req, HttpStatusCode.BadRequest, "invalid_request");
            if (await RoomNameInUse(roomName)) return Error(req, HttpStatusCode.Conflict, "room_name_taken");
            if (await IsBlockedName(profile.Name, profile.Avatar?.ManagedId))
                return Error(req, HttpStatusCode.Conflict, "name_blocked");
            if (!await ReserveName(profile, code, id)) return Error(req, HttpStatusCode.Conflict, "name_taken");
            await rooms.AddEntityAsync(new TableEntity("room", code)
            {
                ["Version"] = 1L,
                ["RoomName"] = roomName,
                ["PlayerSlots"] = 6,
                ["RoomLifecycle"] = "open",
                ["GameStatus"] = "waiting",
                ["GameId"] = Guid.NewGuid().ToString("N"),
                ["GameKey"] = gameKey!,
                ["RoundStarted"] = false,
                ["RulesCode"] = rulesCode,
                ["TurnTimeLimitSeconds"] = TurnTimeSecondsForRules(initialRules, 0),
                ["CreatedAt"] = DateTimeOffset.UtcNow,
                ["LastActivityAt"] = DateTimeOffset.UtcNow,
                ["OwnerParticipantId"] = id
            });
            var token = await AddParticipant(code, id, profile, input.Role);
            await PublishSignal(code, 1);
            return await Json(
                req,
                HttpStatusCode.OK,
                new SessionDto(
                    code,
                    id,
                    token,
                    await State(code, (await rooms.GetEntityAsync<TableEntity>("room", code)).Value),
                    ApiVersion,
                    BackendVersion));
        }
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        if (Lifecycle(room) is "expired" or "deleted") return Error(req, HttpStatusCode.Gone, "room_expired");
        var participantId = Guid.NewGuid().ToString("N");
        if (await IsBlockedName(profile.Name, profile.Avatar?.ManagedId))
            return Error(req, HttpStatusCode.Conflict, "name_blocked");
        if (!await ReserveName(profile, code, participantId)) return Error(req, HttpStatusCode.Conflict, "name_taken");
        var role = IsRoundStarted(room) && GameStatus(room) != "ended" ? "spectator" : input.Role;
        if (role == "player" && (await Counts(code)).players >= PlayerSlots(room))
            return Error(req, HttpStatusCode.Conflict, "player_slots_full");
        var sessionToken = await AddParticipant(code, participantId, profile, role);
        room = await BumpRoom(code);
        await PublishSignal(code, Version(room));
        return await Json(
            req,
            HttpStatusCode.OK,
            new SessionDto(code, participantId, sessionToken, await State(code, room), ApiVersion, BackendVersion));
    }

    private async Task<string> AddParticipant(string code, string id, ParticipantProfile profile, string role)
    {
        var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        await participants.AddEntityAsync(new TableEntity(code, id)
        {
            ["DisplayName"] = profile.Name.Trim(),
            ["Role"] = role,
            ["ProfileJson"] = JsonSerializer.Serialize(profile, JsonOptions),
            ["SessionTokenHash"] = Hash(token),
            ["JoinedAt"] = DateTimeOffset.UtcNow,
            ["LastSeen"] = DateTimeOffset.UtcNow
        });
        return token;
    }

    private async Task<TableEntity> SetLeader(string code, string? participantId)
    {
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var room = (await rooms.GetEntityAsync<TableEntity>("room", code.ToUpperInvariant())).Value;
            room["OwnerParticipantId"] = participantId ?? "";
            room["Version"] = Version(room) + 1;
            room["LastActivityAt"] = DateTimeOffset.UtcNow;
            try
            {
                await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace);
                return room;
            }
            catch (RequestFailedException ex) when (ex.Status == 412) { }
        }
        throw new RequestFailedException(409, "Room leader conflict.");
    }

    private async Task<string?> NextLeader(string code)
    {
        var candidates = new List<TableEntity>();
        await foreach (var participant in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()))
        {
            if (Text(participant, "Role") == "player"
                && !IsNpc(participant)
                && DateTimeOffset.UtcNow - (participant.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue) < OnlineWindow)
                candidates.Add(participant);
        }
        return candidates
            .OrderBy(p => p.GetDateTimeOffset("JoinedAt") ?? DateTimeOffset.MaxValue)
            .Select(p => p.RowKey)
            .FirstOrDefault();
    }

    private async Task<(int players, int spectators, bool humanOnline, DateTimeOffset lastHumanSeen)> Counts(string code)
    {
        var players = 0;
        var spectators = 0;
        var humanOnline = false;
        var lastHumanSeen = DateTimeOffset.MinValue;
        await foreach (var participant in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()))
        {
            if (!IsNpc(participant))
            {
                var seen = participant.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue;
                if (seen > lastHumanSeen) lastHumanSeen = seen;
                if (DateTimeOffset.UtcNow - seen >= OnlineWindow) continue;
                humanOnline = true;
            }
            if (Text(participant, "Role") == "player") players++; else spectators++;
        }
        return (players, spectators, humanOnline, lastHumanSeen);
    }

    private async Task<bool> RoomNameInUse(string name)
    {
        await foreach (var room in rooms.QueryAsync<TableEntity>(x => x.PartitionKey == "room"))
        {
            if (Lifecycle(room) != "open"
                || !string.Equals(Text(room, "RoomName")?.Trim(), name.Trim(), StringComparison.OrdinalIgnoreCase))
                continue;
            if ((await Counts(room.RowKey)).humanOnline) return true;
        }
        return false;
    }

    private static bool ValidRoomName(string name) => name.Length is > 0 and <= 60;

    private static int PlayerSlots(TableEntity room)
        => room.TryGetValue("PlayerSlots", out var value) && value is int slots ? slots : 6;

    private async Task<string> NewCode()
    {
        const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        while (true)
        {
            var c = string.Concat(Enumerable.Range(0, 6).Select(_ => chars[Random.Shared.Next(chars.Length)]));
            if (!(await rooms.GetEntityIfExistsAsync<TableEntity>("room", c)).HasValue) return c;
        }
    }
}
