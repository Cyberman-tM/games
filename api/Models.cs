namespace KlingonGames.Api;

public record AvatarConfig(string Type = "none", string? GravatarHash = null, string? Initials = null, string Font = "normal", string Background = "steel", string? Decoration = null, string DecorationPosition = "top-right", string DecorationSize = "large", string? ManagedId = null, string? Url = null, string? Proof = null, string? Motif = null, string InitialsColor = "#ffffff");
public record ParticipantProfile(string Name, AvatarConfig? Avatar = null, string? Discord = null, string? Color = null, string Language = "de", string? Country = null);
public record CreateRoomRequest(string DisplayName = "", string Role = "player", ParticipantProfile? Profile = null, string RoomName = "");
public record ManagedAvatarClaimRequest(string ClaimCode = "");
public record ManagedAvatarClaimResponse(ParticipantProfile Profile);
public record ParticipantDto(string Id, string DisplayName, string Role, bool Online, ParticipantProfile? Profile = null);
public record RoomStateDto(string RoomCode, string RoomName, long Version, int? LastRoll, string? LastRoller, IReadOnlyList<ParticipantDto> Participants, string RoomLifecycle, string GameStatus, string? GameId, string? GameKey);
public record SessionDto(string RoomCode, string ParticipantId, string SessionToken, RoomStateDto State, string ApiVersion, string BackendVersion);
public record HeartbeatDto(long RoomVersion, string RoomLifecycle, string GameStatus, string? GameId, string? GameKey, string ApiVersion, string BackendVersion);
public record RoomListItemDto(string RoomCode, string RoomName, int Players, int PlayerSlots, int Spectators, string RoomLifecycle, string GameStatus);
