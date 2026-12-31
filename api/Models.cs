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
    string InitialsColor = "#ffffff",
    bool? Tinted = null);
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
    string RulesCode = "",
    bool IsPrivate = false);
public record VisibilityRequest(bool? IsPrivate = null);
public record SpectatorLimitRequest(int? MaxSpectators = null);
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
    JsonElement? NpcPreferences = null,
    string? NpcLanguage = null);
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
    bool DiceLegFinished = false,
    bool IsPrivate = false,
    IReadOnlyList<TileDto>? BoggleDice = null,
    IReadOnlyList<string>? BoggleEndIds = null);
public record BoggleEndRequest(string GameId = "", int Leg = 0, bool WantsEnd = true);
// The words a player has found in the current leg. The whole list is sent every time.
public record BoggleWordsDto(string GameId = "", int Leg = 0, IReadOnlyList<string>? Words = null);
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
// Hand: what the player held before the turn. Only the export of a finished game shows it.
// ReactionTimes: participant id and the time of the reaction. HintUsedAt: when the player used the word help in
// this turn. Only the export shows these two.
public record HistoryEventDto(
    long Sequence,
    string Type,
    string? GameKey,
    string? GameId,
    string? ActorId,
    string? DisplayName,
    DateTimeOffset CreatedAt,
    JsonElement Data,
    IReadOnlyDictionary<string, string>? Reactions = null,
    IReadOnlyList<TileDto>? Hand = null,
    IReadOnlyDictionary<string, string>? ReactionTimes = null,
    DateTimeOffset? HintUsedAt = null);
// The whole game as a file. The fields are described in BACKEND_CONTRACT.md.
public record GameExportDto(
    int FormatVersion,
    DateTimeOffset ExportedAt,
    string? RoomName,
    string GameKey,
    string? GameId,
    string GameStatus,
    DateTimeOffset? StartedAt,
    ExportRulesDto Rules,
    IReadOnlyDictionary<string, int> TilePoints,
    IReadOnlyList<ExportParticipantDto> Participants,
    IReadOnlyList<string> PlayerOrder,
    IReadOnlyList<HistoryEventDto> Events,
    IReadOnlyList<GameStandingDto>? FinalStandings,
    IReadOnlyDictionary<string, List<TileDto>>? RemainingHands);
public record ExportRulesDto(
    string RulesCode,
    JsonElement? Options,
    int TurnTimeLimitSeconds,
    int? TotalTimeLimitSeconds,
    int? ScoreTargetPoints,
    int? RoundLimit);
public record ExportParticipantDto(
    string Id,
    string DisplayName,
    string Role,
    bool Departed,
    string? Color = null,
    AvatarConfig? Avatar = null,
    ExportNpcDto? Npc = null,
    string? Language = null,
    DateTimeOffset? DepartedAt = null);
// When a player left the running game and what the export shows of them afterwards.
public record DepartureDto(
    DateTimeOffset At,
    string? Color = null,
    AvatarConfig? Avatar = null,
    string? Language = null);
public record ExportNpcDto(string? CatalogId, string? Difficulty, string? Species, string? Gender, string? Notes);
public record ReactionRequest(string? GameId = null, string? Reaction = null);
public record SessionDto(
    string RoomCode,
    string ParticipantId,
    string SessionToken,
    RoomStateDto State,
    string ApiVersion,
    string BackendVersion);
// BoggleWordCounts: participant id and number of words that have not been checked yet. Only spectators get it.
public record HeartbeatDto(
    long RoomVersion,
    string RoomLifecycle,
    string GameStatus,
    string? GameId,
    string? GameKey,
    string ApiVersion,
    string BackendVersion,
    long CommentSequence = 0,
    long HistorySequence = 0,
    IReadOnlyDictionary<string, int>? BoggleWordCounts = null);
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
    IReadOnlyList<AdminParticipantDto> Participants,
    bool IsPrivate,
    int MaxSpectators);
// NewClaim: only set right after creating a link, because the code in it is not stored.
public record AdminOverviewDto(
    AdminDto Me,
    string MainAdminId,
    IReadOnlyList<AdminRoomDto> Rooms,
    IReadOnlyList<AdminDto> Admins,
    IReadOnlyList<AdminAvatarDto> Avatars,
    IReadOnlyList<MotifDto> Motifs,
    int InactiveRoomMinutes,
    AdminClaimDto? NewClaim = null);
public record AdminAvatarDto(
    string Id,
    string Name,
    string Language,
    string? Url,
    bool Disabled,
    string? AddedBy);
public record AdminClaimDto(string Id, string Link, bool Complete);
// Image: a PNG file in Base64. When changing an avatar, no image means keeping the old one.
public record ManagedAvatarRequest(string? Name = null, string? Language = null, string? Image = null);
public record ManagedStatusRequest(bool? Disabled = null);
// Tinted: the motif takes on the foreground color of the player instead of showing its own colors.
public record MotifDto(string Id, string NameDe, string NameEn, string Url, bool Tinted, bool Hidden);
public record MotifRequest(string? NameDe = null, string? NameEn = null, bool Tinted = false, string? Image = null);
public record MotifStatusRequest(bool? Hidden = null);
public record StarterRequest(string Word = "");
public record RulesCodeRequest(string RulesCode = "", int TurnTimeLimitMinutes = 0,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int? ScoreTargetPoints = null,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int? TotalTimeLimitMinutes = null,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int? RoundLimit = null);
public record GameSelectionRequest(string GameKey = "");
public record RematchRequest(string? GameId = null);
public record PlayerOrderRequest(string? GameId = null, string[]? PlayerIds = null);
public record NpcRequest(string CatalogId = "", string? Language = null);
public record GameStandingDto(
    string DisplayName,
    long TotalPoints,
    string? ParticipantId = null,
    bool Departed = false,
    int LeftoverPoints = 0);
public record DepartedPlayerDto(string Id, string DisplayName, long TotalPoints, int LastWordPoints);
