namespace KlingonGames.Api;
public record CreateRoomRequest(string DisplayName, string Role = "player");
public record ParticipantDto(string Id, string DisplayName, string Role, bool Online);
public record RoomStateDto(string RoomCode, long Version, int? LastRoll, string? LastRoller, IReadOnlyList<ParticipantDto> Participants);
public record SessionDto(string RoomCode, string ParticipantId, RoomStateDto State);
