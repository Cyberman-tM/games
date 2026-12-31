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
    // Error codes for the browsers of a room that was closed around them.
    private const string ClosedByAdmin = "room_closed_by_admin";
    private const string ClosedInactive = "room_closed_inactive";

    // Per address, so that nobody can take all the rooms. People who share a connection also share the limit.
    private static readonly RateLimiter NewRoomLimiter = new(maxRequests: 5, windowSeconds: 600);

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
        var cleanedRooms = 0;
        var deletedRows = 0;
        await foreach (var room in rooms.QueryAsync<TableEntity>(x => x.PartitionKey == "room"))
        {
            if (deletedRows < MaxRoomRowsDeletedPerRequest && await DeleteOldRoomRow(room))
            {
                deletedRows++;
                continue;
            }
            if (Lifecycle(room) == "expired"
                && room.GetBoolean("ContentDeleted") != true
                && cleanedRooms < MaxRoomsCleanedPerRequest)
            {
                await DeleteRoomContent(room);
                cleanedRooms++;
            }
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
            if (IsPrivate(room)) continue; // Not found by name either, only by its code.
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
        if (await ReadInput<LeaderTransferRequest>(req) is not { } input || string.IsNullOrWhiteSpace(input.ParticipantId))
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var target = await participants.GetEntityIfExistsAsync<TableEntity>(code.ToUpperInvariant(), input.ParticipantId);
        if (!target.HasValue || Text(target.Value!, "Role") != "player" || IsNpc(target.Value!))
            return Error(req, HttpStatusCode.BadRequest, "leader_must_be_player");
        room = await SetLeader(code, input.ParticipantId);
        await PublishSignal(code, Version(room));
        return await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    // The leader can change this at any time, even during a game.
    [Function("SetRoomVisibility")]
    public async Task<HttpResponseData> SetRoomVisibility(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "rooms/{code}/visibility")] HttpRequestData req,
        string code)
    {
        var room = await FindRoom(code);
        if (room is null) return Error(req, HttpStatusCode.NotFound, "room_not_found");
        var current = await Authenticate(req, code);
        if (current is null) return Error(req, HttpStatusCode.Unauthorized, "invalid_session");
        if (Text(room, "OwnerParticipantId") != current.RowKey)
            return Error(req, HttpStatusCode.Forbidden, "forbidden");
        if (await ReadVisibility(req) is not { } isPrivate)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        room = await SetVisibility(code, isPrivate);
        return room is null
            ? Error(req, HttpStatusCode.Gone, "room_expired")
            : await Json(req, HttpStatusCode.OK, await State(code, room));
    }

    private static async Task<bool?> ReadVisibility(HttpRequestData req)
    {
        try { return (await JsonSerializer.DeserializeAsync<VisibilityRequest>(req.Body, JsonOptions))?.IsPrivate; }
        catch (JsonException) { return null; }
    }

    // Returns the changed room, or null if it is not open anymore.
    private async Task<TableEntity?> SetVisibility(string code, bool isPrivate)
    {
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var room = await FindRoom(code);
            if (room is null || Lifecycle(room) != "open") return null;
            if (IsPrivate(room) == isPrivate) return room;
            room["IsPrivate"] = isPrivate;
            room["Version"] = Version(room) + 1;
            try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
            catch (RequestFailedException ex) when (ex.Status == 412) { continue; }
            await PublishSignal(code, Version(room));
            return room;
        }
        throw new RequestFailedException(409, "Room version conflict.");
    }

    private static bool IsPrivate(TableEntity room) => room.GetBoolean("IsPrivate") == true;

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
            var leaving = LeavingEntry(participant, beforeLeave);
            try { await participants.UpdateEntityAsync(leaving, ETag.All, TableUpdateMode.Replace); }
            catch (RequestFailedException ex) when (ex.Status == 404)
            {
                return await Json(req, HttpStatusCode.OK, new { ok = true });
            }
            participant = leaving;
        }
        return await FinishLeave(code, participant) switch
        {
            null => await Json(req, HttpStatusCode.OK, new { ok = true }),
            "room_not_found" => Error(req, HttpStatusCode.NotFound, "room_not_found"),
            var error => Error(req, HttpStatusCode.Conflict, error)
        };
    }

    private static TableEntity LeavingEntry(TableEntity participant, TableEntity room)
    {
        var wasPlayer = Text(participant, "Role") == "player";
        var inActiveGame = wasPlayer && GameStatus(room) == "active";
        return new TableEntity(participant.PartitionKey, participant.RowKey)
        {
            ["Role"] = "leaving",
            ["WasPlayer"] = wasPlayer,
            ["LeftGameId"] = inActiveGame ? Text(room, "GameId") ?? "" : "",
            ["DisplayName"] = Text(participant, "DisplayName") ?? "",
            ["JoinedAt"] = participant.GetDateTimeOffset("JoinedAt") ?? DateTimeOffset.UtcNow,
            ["SessionTokenHash"] = Text(participant, "SessionTokenHash") ?? "",
            ["DepartureJson"] = JsonSerializer.Serialize(DepartureOf(participant), JsonOptions)
        };
    }

    private static DepartureDto DepartureOf(TableEntity participant)
    {
        var profile = ExportProfile(participant);
        return new(DateTimeOffset.UtcNow, profile?.Color, profile?.Avatar, profile?.Language);
    }

    // Players who have been offline for too long lose their place as if they had left. They can join again.
    private async Task<TableEntity> RemoveOfflinePlayers(string code, TableEntity room)
    {
        if (Lifecycle(room) != "open") return room;
        var expired = new List<TableEntity>();
        await foreach (var participant in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()))
            if (OfflineTooLong(participant)) expired.Add(participant);
        foreach (var participant in expired)
        {
            var leaving = participant;
            if (Text(participant, "Role") != "leaving")
            {
                leaving = LeavingEntry(participant, room);
                // The ETag check keeps the place of a player who comes back at this moment.
                try { await participants.UpdateEntityAsync(leaving, participant.ETag, TableUpdateMode.Replace); }
                catch (RequestFailedException ex) when (ex.Status is 404 or 412) { continue; }
            }
            await FinishLeave(code, leaving); // If it does not succeed, the next heartbeat tries again.
        }
        return expired.Count == 0 ? room : await FindRoom(code) ?? room;
    }

    // Also true for a player whose leaving was interrupted.
    private static bool OfflineTooLong(TableEntity participant)
    {
        var lastContact = Text(participant, "Role") switch
        {
            "player" when !IsNpc(participant) => participant.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue,
            "leaving" => participant.Timestamp,
            _ => null
        };
        return DateTimeOffset.UtcNow - lastContact >= OfflinePlayerTimeout;
    }

    // Takes a participant out of the game and the room, or with staysInRoom only out of the game.
    // The participant is an entry from LeavingEntry. Returns an error code or null.
    private async Task<string?> FinishLeave(string code, TableEntity participant, bool staysInRoom = false)
    {
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var room = await FindRoom(code);
            if (room is null) return "room_not_found";
            var playerId = participant.RowKey;
            var displayName = Text(participant, "DisplayName") ?? "";
            var status = GameStatus(room);
            var wasPlayer = participant.GetBoolean("WasPlayer") == true;
            if (wasPlayer && (status == "active" ||
                (status == "ended" && (Text(participant, "LeftGameId") == Text(room, "GameId") ||
                    ReadFinalStandings(room)?.Any(player => player.ParticipantId == playerId ||
                        (player.ParticipantId is null && player.DisplayName == displayName)) == true))))
            {
                var departed = ReadDepartedPlayers(room);
                departed[playerId] = displayName;
                room["DepartedPlayersJson"] = JsonSerializer.Serialize(departed, JsonOptions);
                if (Text(participant, "DepartureJson") is { } departure)
                {
                    var departures = ReadDepartures(room);
                    departures[playerId] = JsonSerializer.Deserialize<DepartureDto>(departure, JsonOptions)!;
                    room["DeparturesJson"] = JsonSerializer.Serialize(departures, JsonOptions);
                }
            }
            if (participant.GetBoolean("RemovedByLeader") == true) RememberRemoval(room, participant);

            var wasLeader =Text(room, "OwnerParticipantId") == playerId;
            var wasTurn = Text(room, "CurrentTurnParticipantId") == playerId;
            var players = new List<TableEntity>();
            var closeRoom = true;
            await foreach (var remaining in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()))
            {
                var role = Text(remaining, "Role");
                if (remaining.RowKey == playerId || role is not ("player" or "spectator")) continue;
                if (role == "player") players.Add(remaining);
                if (!IsNpc(remaining) && IsOnline(remaining)) closeRoom = false;
            }
            if (wasLeader) room["OwnerParticipantId"] = NextLeader(room, playerId, players.Append(participant))?.RowKey ?? "";
            // Without a human player nobody could continue the game.
            var noPlayersLeft = wasPlayer && status == "active" && players.All(IsNpc);
            var active = ActivePlayers(players);

            // End of the game, or the end of a leg or a redeal in Scrabble Dice.
            (string Type, JsonElement Data)? gameEvent = null;
            if (RoomGameKey(room) == "dice")
            {
                var usedDice = ReadUsedDice(room);
                var legRunning = status == "active" && !noPlayersLeft && !DiceLegFinished(room);
                // Before the first word the starter die goes on, so the turn has to end while the hand still exists.
                var handsStarterOn = legRunning && wasTurn && usedDice.Count == 0;
                if (handsStarterOn) gameEvent = AdvanceDiceTurn(room, playerId, active);
                var hands = ReadDiceHands(room);
                if (hands.Remove(playerId)) room["DiceHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
                if (status == "active")
                {
                    if (Text(room, "StarterDieParticipantId") == playerId && usedDice.Add("00"))
                        room["DiceUsedIdsJson"] = JsonSerializer.Serialize(usedDice, JsonOptions);
                    if (noPlayersLeft) gameEvent = EndDiceGame(room, "no_players");
                    else if (legRunning && !handsStarterOn)
                    {
                        if (DiceExhausted(usedDice)) gameEvent = FinishDiceLeg(room, active, "dice_exhausted");
                        else if (wasTurn) gameEvent = AdvanceDiceTurn(room, playerId, active);
                    }
                }
            }
            else
            {
                var hands = ReadScrabbleHands(room);
                if (hands.Remove(playerId)) room["ScrabbleHandsJson"] = JsonSerializer.Serialize(hands, JsonOptions);
                if (status == "active" && wasPlayer) room.Remove("ScrabblePassedIdsJson");
                if (noPlayersLeft)
                    gameEvent = RoomGameKey(room) == "boggle"
                        ? EndDiceGame(room, "no_players")
                        : EndScrabbleGame(room, "no_players");
                else if (wasTurn && status == "active")
                {
                    var order = PlayersInTurnOrder(room, active.Append(participant));
                    var index = order.FindIndex(player => player.RowKey == playerId);
                    gameEvent = AdvanceScrabbleTurn(
                        room,
                        order[(index + 1) % order.Count].RowKey,
                        index == order.Count - 1);
                }
            }

            if (closeRoom)
            {
                gameEvent = null;
                MarkRoomExpired(room);
            }

            if (gameEvent is { } followUp)
            {
                if (await AppendHistory(
                    code,
                    room,
                    followUp.Type,
                    RoomGameKey(room),
                    Text(room, "GameId"),
                    playerId,
                    displayName,
                    followUp.Data,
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
            else if (!staysInRoom)
            {
                await ReleaseName(participant);
                try { await participants.DeleteEntityAsync(participant.PartitionKey, playerId, ETag.All); }
                catch (RequestFailedException ex) when (ex.Status == 404) { }
            }
            if (!closeRoom) await PublishSignal(code, Version(room));
            return null;
        }
        return "leave_pending";
    }

    // The next human in turn order. Players who are online come first.
    private static TableEntity? NextLeader(TableEntity room, string leaderId, IEnumerable<TableEntity> players)
    {
        var order = PlayersInTurnOrder(room, players);
        var index = order.FindIndex(player => player.RowKey == leaderId);
        var candidates = order.Skip(index + 1).Concat(order.Take(index)).Where(player => !IsNpc(player)).ToList();
        return candidates.Find(IsOnline) ?? candidates.FirstOrDefault();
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
            return true;
        }
        catch (Exception ex) when (IsStorageError(ex)) { return false; } // Cleanup must not break the room list.
    }

    // Closes a room even though people are still in it. Their browsers get the reason as an error code.
    private async Task<bool> CloseRoom(string code, string reason)
    {
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var room = await FindRoom(code);
            if (room is null || Lifecycle(room) != "open") return false;
            if (reason == ClosedInactive && !InactiveTooLong(room)) return false; // Somebody did something just now.
            MarkRoomExpired(room);
            room["ClosedReason"] = reason;
            room["Version"] = Version(room) + 1;
            room["LastActivityAt"] = DateTimeOffset.UtcNow;
            try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
            catch (RequestFailedException ex) when (ex.Status == 412) { continue; }
            await PublishSignal(code, Version(room));
            await RemoveAllParticipants(code);
            return true;
        }
        throw new RequestFailedException(409, "Room version conflict.");
    }

    private static string? ClosedReason(TableEntity room) => Text(room, "ClosedReason");

    private static bool InactiveTooLong(TableEntity room) =>
        Lifecycle(room) == "open"
        && DateTimeOffset.UtcNow - (room.GetDateTimeOffset("LastActivityAt") ?? DateTimeOffset.MinValue)
            >= InactiveRoomTimeout;

    // Deletes history, chat and names of a closed room. The remaining row only marks the room code as expired
    // and keeps the reason for browsers that ask later. False if it did not succeed. Then the next request for the
    // room list or the hourly cleanup tries again.
    private async Task<bool> DeleteRoomContent(TableEntity room)
    {
        if (signals is null || comments is null || history is null) return false;
        var code = room.RowKey;
        try
        {
            await RemoveAllParticipants(code);
            foreach (var container in new[] { history, comments })
                await foreach (var blob in container.GetBlobsAsync(prefix: $"{code}/"))
                    await container.DeleteBlobIfExistsAsync(blob.Name);
            await signals.DeleteBlobIfExistsAsync($"{code}.json");
            var marker = new TableEntity("room", code)
            {
                ["RoomLifecycle"] = "expired",
                ["GameStatus"] = "ended",
                ["Version"] = Version(room) + 1,
                ["ContentDeleted"] = true
            };
            if (ClosedReason(room) is { } reason) marker["ClosedReason"] = reason;
            await rooms.UpdateEntityAsync(marker, room.ETag, TableUpdateMode.Replace);
            return true;
        }
        catch (Exception ex) when (IsStorageError(ex)) { return false; }
    }

    // The timestamp is the last change of the row, so here the time when the content was deleted.
    private async Task<bool> DeleteOldRoomRow(TableEntity room)
    {
        if (Lifecycle(room) != "expired"
            || room.GetBoolean("ContentDeleted") != true
            || !(DateTimeOffset.UtcNow - room.Timestamp >= ExpiredRoomRetention))
            return false;
        try
        {
            await rooms.DeleteEntityAsync(room.PartitionKey, room.RowKey, room.ETag);
            return true;
        }
        catch (Exception ex) when (IsStorageError(ex)) { return false; } // Cleanup must not break the room list.
    }

    private async Task<HttpResponseData> CreateOrJoin(HttpRequestData req, string? code)
    {
        if (await ReadInput<CreateRoomRequest>(req) is not { } input)
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        var rulesCode = string.IsNullOrWhiteSpace(input.RulesCode)
            ? RuleCode.Default
            : RuleCode.WithoutSeparators(input.RulesCode);
        var gameKey = RuleCode.TryDecode(rulesCode, out var initialRules) ? RuleCode.GameKey(initialRules) : null;
        if (code is null && gameKey is null) return Error(req, HttpStatusCode.BadRequest, "invalid_rules_code");
        var profile = input.Profile ?? new ParticipantProfile(input.DisplayName);
        if (string.IsNullOrWhiteSpace(profile.Name))
            return Error(req, HttpStatusCode.BadRequest, "display_name_required");
        if (profile.Name.Trim().Length > MaxDisplayNameLength)
            return Error(req, HttpStatusCode.BadRequest, "display_name_too_long");
        if (!ValidProfile(profile) || input.Role is not ("player" or "spectator"))
            return Error(req, HttpStatusCode.BadRequest, "invalid_request");
        profile = CleanProfile(profile);
        if (!await ManagedAvatarAllowed(profile))
            return Error(req, HttpStatusCode.Conflict, "managed_avatar_disabled");
        if (await WithMotifImage(profile) is not { } completeProfile)
            return Error(req, HttpStatusCode.Conflict, "motif_not_found");
        profile = completeProfile;
        if (code is null)
        {
            if (input.Role != "player")
                return Error(req, HttpStatusCode.BadRequest, "spectator_requires_existing_room");
            var address = RateLimitMiddleware.ClientAddress(req);
            if (address is not null && NewRoomLimiter.IsUsedUp(address, DateTimeOffset.UtcNow))
                return Error(req, HttpStatusCode.TooManyRequests, "too_many_new_rooms");
            code = await NewCode();
            var id = Guid.NewGuid().ToString("N");
            var roomName = string.IsNullOrWhiteSpace(input.RoomName) ? $"Raum {code}" : input.RoomName.Trim();
            if (!ValidRoomName(roomName)) return Error(req, HttpStatusCode.BadRequest, "invalid_request");
            if (await IsBlockedName(profile.Name, ClaimedManagedId(profile)))
                return Error(req, HttpStatusCode.Conflict, "name_blocked");
            if (await RoomLimitReached()) return Error(req, HttpStatusCode.Conflict, "room_limit_reached");
            if (!await ReserveName(profile, code, id)) return Error(req, HttpStatusCode.Conflict, "name_taken");
            // Counts only now, so that a name that is taken does not use up an attempt.
            if (address is not null && !NewRoomLimiter.Allow(address, DateTimeOffset.UtcNow))
            {
                await ReleaseName(profile.Name, id);
                return Error(req, HttpStatusCode.TooManyRequests, "too_many_new_rooms");
            }
            await rooms.AddEntityAsync(new TableEntity("room", code)
            {
                ["Version"] = 1L,
                ["RoomName"] = roomName,
                ["IsPrivate"] = input.IsPrivate,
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
        if (Lifecycle(room) is "expired" or "deleted")
            return Error(req, HttpStatusCode.Gone, ClosedReason(room) ?? "room_expired");
        var participantId = Guid.NewGuid().ToString("N");
        if (await IsBlockedName(profile.Name, ClaimedManagedId(profile)))
            return Error(req, HttpStatusCode.Conflict, "name_blocked");
        var role = IsRoundStarted(room) && GameStatus(room) != "ended" ? "spectator" : input.Role;
        if (role == "spectator" && await SpectatorLimitReached(code, room))
            return Error(req, HttpStatusCode.Conflict, "spectator_slots_full");
        if (role == "player" && (await Counts(code)).players >= PlayerSlots(room))
            return Error(req, HttpStatusCode.Conflict, "player_slots_full");
        // Last, so that nobody who is turned away leaves a reserved name behind.
        if (!await ReserveName(profile, code, participantId)) return Error(req, HttpStatusCode.Conflict, "name_taken");
        var sessionToken = await AddParticipant(code, participantId, profile, role);
        room = await BumpRoom(code, leaderIfNone: role == "player" ? participantId : null);
        await PublishSignal(code, Version(room));
        return await Json(
            req,
            HttpStatusCode.OK,
            new SessionDto(code, participantId, sessionToken, await State(code, room), ApiVersion, BackendVersion));
    }

    private async Task<string> AddParticipant(string code, string id, ParticipantProfile profile, string role)
    {
        var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        // The proof has been checked by now and nobody needs it in the room.
        if (profile.Avatar is { } avatar) profile = profile with { Avatar = avatar with { Proof = null } };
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

    // An offline player keeps the place until RemoveOfflinePlayers takes it away.
    private async Task<(int players, int spectators, bool humanOnline, DateTimeOffset lastHumanSeen)> Counts(string code)
    {
        var players = 0;
        var spectators = 0;
        var humanOnline = false;
        var lastHumanSeen = DateTimeOffset.MinValue;
        await foreach (var participant in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()))
        {
            var online = IsOnline(participant);
            if (!IsNpc(participant))
            {
                var seen = participant.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue;
                if (seen > lastHumanSeen) lastHumanSeen = seen;
                if (online) humanOnline = true;
            }
            if (Text(participant, "Role") == "player")
            {
                if (!OfflineTooLong(participant)) players++;
            }
            else if (online) spectators++;
        }
        return (players, spectators, humanOnline, lastHumanSeen);
    }

    // Abandoned rooms do not count. They are closed here if they would block a new room.
    private async Task<bool> RoomLimitReached()
    {
        var openRooms = new List<TableEntity>();
        await foreach (var room in rooms.QueryAsync<TableEntity>(x => x.PartitionKey == "room"))
            if (Lifecycle(room) == "open") openRooms.Add(room);
        var count = openRooms.Count;
        foreach (var room in openRooms)
        {
            if (count < MaxOpenRooms) break;
            var counts = await Counts(room.RowKey);
            if (!counts.humanOnline && await CloseIfAbandoned(room, counts.lastHumanSeen)) count--;
        }
        return count >= MaxOpenRooms;
    }

    private static int MaxSpectators(TableEntity room) => room.GetInt32("MaxSpectators") ?? DefaultMaxSpectators;

    // Spectators who are offline keep their place for a while, like players. After that they are removed here
    // if they would block a new spectator.
    private async Task<bool> SpectatorLimitReached(string code, TableEntity room)
    {
        var present = 0;
        var gone = new List<TableEntity>();
        await foreach (var spectator in participants.QueryAsync<TableEntity>(x => x.PartitionKey == code.ToUpperInvariant()
            && x.GetString("Role") == "spectator"))
        {
            var seen = spectator.GetDateTimeOffset("LastSeen") ?? DateTimeOffset.MinValue;
            if (DateTimeOffset.UtcNow - seen < OfflinePlayerTimeout) present++;
            else gone.Add(spectator);
        }
        var limit = MaxSpectators(room);
        if (present + gone.Count < limit) return false;
        foreach (var spectator in gone)
        {
            // The ETag check keeps the place of a spectator who comes back at this moment.
            try { await participants.DeleteEntityAsync(spectator.PartitionKey, spectator.RowKey, spectator.ETag); }
            catch (RequestFailedException ex) when (ex.Status is 404 or 412) { continue; }
            await ReleaseName(spectator);
        }
        return present >= limit;
    }

    // Lowering the limit removes nobody. Returns false if the room is not open anymore.
    private async Task<bool> SetMaxSpectators(string code, int limit)
    {
        for (var attempt = 0; attempt < 5; attempt++)
        {
            var room = await FindRoom(code);
            if (room is null || Lifecycle(room) != "open") return false;
            room["MaxSpectators"] = limit;
            try { await rooms.UpdateEntityAsync(room, room.ETag, TableUpdateMode.Replace); }
            catch (RequestFailedException ex) when (ex.Status == 412) { continue; }
            return true;
        }
        throw new RequestFailedException(409, "Room version conflict.");
    }

    private static bool ValidRoomName(string name) => name.Length is > 0 and <= 60;

    private static int PlayerSlots(TableEntity room)
        => room.TryGetValue("PlayerSlots", out var value) && value is int slots ? slots : 6;

    private async Task<string> NewCode()
    {
        const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        while (true)
        {
            // Not predictable, because the code is all that protects a private room.
            var c = RandomNumberGenerator.GetString(chars, 6);
            if (!(await rooms.GetEntityIfExistsAsync<TableEntity>("room", c)).HasValue) return c;
        }
    }
}
