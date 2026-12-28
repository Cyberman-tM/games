using System.Text.Json;
using System.Text.Json.Serialization;

namespace KlingonGames.Api;

public record AvatarConfig(
    string Type = "none",
    string? GravatarHash = null,
    string? Initials = null,
    string Font = "normal",
    string Background = "steel",
    string? ManagedId = null,
    string? Url = null,
    string? Proof = null,
    string? Motif = null,
    string InitialsColor = "#ffffff");
public record ParticipantProfile(
    string Name,
    AvatarConfig? Avatar = null,
    string? Discord = null,
    string? Color = null,
    string Language = "de",
    string? Country = null);
public record CreateRoomRequest(
    string DisplayName = "",
    string Role = "player",
    ParticipantProfile? Profile = null,
    string RoomName = "",
    string RulesCode = "");
public record ManagedAvatarClaimRequest(string ClaimCode = "");
public record ManagedAvatarClaimResponse(ParticipantProfile Profile);
public record LeaderTransferRequest(string ParticipantId = "");
public record RoleRequest(string Role = "");
public record TileDto(
    string Id,
    string Consonant,
    int Points,
    string? Vowel = null,
    string? DieId = null,
    string? AlternateConsonant = null);
public record PrivateHandDto(IReadOnlyList<TileDto> Tiles, bool Granted);
public record BoardTileDto(
    int Row,
    int Column,
    string Consonant,
    string Face,
    long Sequence,
    bool IsStarter,
    string? Vowel = null,
    string? DieId = null,
    string? AlternateConsonant = null);
public record InitialHandShortageDto(int RequiredTiles, int AvailableTiles);
public record GameActionRequest(
    string GameId = "",
    string Type = "",
    JsonElement Payload = default,
    long? DiceTurn = null);
public record ParticipantDto(
    string Id,
    string DisplayName,
    string Role,
    bool Online,
    bool IsLeader,
    ParticipantProfile? Profile = null,
    long TotalPoints = 0,
    int LastWordPoints = 0,
    bool IsSystem = false,
    bool IsNpc = false,
    string? NpcDifficulty = null,
    string? NpcCatalogId = null,
    JsonElement? NpcPreferences = null);
public record RuleSettingsDto(
    string RulesCode,
    int TurnTimeLimitSeconds,
    int? ScoreTargetPoints,
    int? TotalTimeLimitSeconds,
    int? RoundLimit);
public record RoomStateDto(
    string RoomCode,
    string RoomName,
    long Version,
    IReadOnlyList<ParticipantDto> Participants,
    string RoomLifecycle,
    string GameStatus,
    string? GameId,
    string? GameKey,
    IReadOnlyList<CommentDto>? Comments = null,
    IReadOnlyList<HistoryEventDto>? History = null,
    string? CurrentTurnParticipantId = null,
    JsonElement? Starter = null,
    string? RulesCode = null,
    int TurnTimeLimitSeconds = 0,
    DateTimeOffset? TurnDeadline = null,
    DateTimeOffset? StartedAt = null,
    int? RemainingTiles = null,
    IReadOnlyList<BoardTileDto>? BoardTiles = null,
    InitialHandShortageDto? InitialHandShortage = null,
    string? StarterDieParticipantId = null,
    int? DiceRound = null,
    long? DiceTurn = null,
    IReadOnlyList<GameStandingDto>? FinalStandings = null,
    IReadOnlyList<DepartedPlayerDto>? DepartedPlayers = null,
    IReadOnlyList<string>? PlayerOrder = null,
    long? RedealSequence = null,
    int? ScoreTargetPoints = null,
    int? TotalTimeLimitSeconds = null,
    int? ScrabbleRound = null,
    int? RoundLimit = null,
    RuleSettingsDto? NextRules = null,
    int? DiceLeg = null,
    bool DiceLegFinished = false);
public record CommentRequest(string Text = "");
// Event: set instead of a text if the comment reports something about the game. The client words it in its language.
// IsAdmin: sent on the admin page. The name alone proves nothing, because players choose theirs freely.
public record CommentDto(
    long Sequence,
    string DisplayName,
    string? Color,
    string Text,
    DateTimeOffset CreatedAt,
    HistoryEventDto? Event = null,
    bool IsAdmin = false);
// Reactions: participant id and the name of the reaction.
public record HistoryEventDto(
    long Sequence,
    string Type,
    string? GameKey,
    string? GameId,
    string? ActorId,
    string? DisplayName,
    DateTimeOffset CreatedAt,
    JsonElement Data,
    IReadOnlyDictionary<string, string>? Reactions = null);
public record ReactionRequest(string? GameId = null, string? Reaction = null);
public record SessionDto(
    string RoomCode,
    string ParticipantId,
    string SessionToken,
    RoomStateDto State,
    string ApiVersion,
    string BackendVersion);
public record HeartbeatDto(
    long RoomVersion,
    string RoomLifecycle,
    string GameStatus,
    string? GameId,
    string? GameKey,
    string ApiVersion,
    string BackendVersion,
    long CommentSequence = 0,
    long HistorySequence = 0);
public record RoomListItemDto(
    string RoomCode,
    string RoomName,
    int Players,
    int PlayerSlots,
    int Spectators,
    string RoomLifecycle,
    string GameStatus);
public record AdminRequest(string? Login = null);
public record AdminDto(string Id, string Login, string? AddedBy = null);
public record AdminParticipantDto(
    string DisplayName,
    string Role,
    bool IsNpc,
    bool IsLeader,
    bool Online,
    DateTimeOffset? LastSeen);
public record AdminRoomDto(
    string RoomCode,
    string RoomName,
    string? GameKey,
    string GameStatus,
    DateTimeOffset? CreatedAt,
    DateTimeOffset? LastActivityAt,
    IReadOnlyList<AdminParticipantDto> Participants);
public record AdminOverviewDto(
    AdminDto Me,
    string MainAdminId,
    IReadOnlyList<AdminRoomDto> Rooms,
    IReadOnlyList<AdminDto> Admins,
    int InactiveRoomMinutes);
public record StarterRequest(string Word = "");
public record RulesCodeRequest(string RulesCode = "", int TurnTimeLimitMinutes = 0,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int? ScoreTargetPoints = null,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int? TotalTimeLimitMinutes = null,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int? RoundLimit = null);
public record GameSelectionRequest(string GameKey = "");
public record RematchRequest(string? GameId = null);
public record PlayerOrderRequest(string? GameId = null, string[]? PlayerIds = null);
public record NpcRequest(string CatalogId = "");
public record GameStandingDto(
    string DisplayName,
    long TotalPoints,
    string? ParticipantId = null,
    bool Departed = false,
    int LeftoverPoints = 0);
public record DepartedPlayerDto(string Id, string DisplayName, long TotalPoints, int LastWordPoints);
