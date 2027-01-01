// Error codes of the API and their texts.

const errorTexts = {
  all_dice_required: {
    de: 'Nach den eingestellten Regeln musst du für das erste Wort alle deine Würfel verwenden oder passen.',
    en: 'With the current rules, you have to use all your dice for the first word or pass.'
  },
  comment_invalid: {
    de: 'Die Nachricht muss zwischen 1 und 500 Zeichen lang sein.',
    en: 'The comment must be between 1 and 500 characters.'
  },
  comments_unavailable: {
    de: 'Der Chat ist momentan nicht verfügbar.',
    en: 'Chat is currently unavailable.'
  },
  dice_too_many_players: {
    de: 'Scrabble Dice hat Würfel für bis zu sechs Spieler.',
    en: 'Scrabble Dice has dice for up to six players.'
  },
  dictionary_unavailable: {
    de: 'Das Wörterbuch ist gerade nicht verfügbar.',
    en: 'The dictionary is currently unavailable.'
  },
  die_cannot_reroll: {
    de: 'Nur Würfel mit Trefoil können neu gewürfelt werden.',
    en: 'Only dice showing a Trefoil can be rerolled.'
  },
  display_name_required: {
    de: 'Bitte gib einen Namen ein.',
    en: 'Please enter a player name.'
  },
  display_name_too_long: {
    de: 'Der Name darf höchstens 20 Zeichen haben.',
    en: 'The name can be up to 20 characters.'
  },
  event_not_found: {
    de: 'Dieser Eintrag ist nicht mehr vorhanden.',
    en: 'This entry no longer exists.'
  },
  forbidden: {
    de: 'Diese Aktion ist nicht erlaubt.',
    en: 'This action is not allowed.'
  },
  game_limit_required: {
    de: 'Gib im Regelpanel den freien Wert für Gesamtzeit, Runden oder Durchgänge ein und übernimm die Regeln.',
    en: 'Enter the custom total time, round limit or number of sets in the rules panel and apply the rules.'
  },
  game_not_active: {
    de: 'Die Partie ist bereits beendet.',
    en: 'The game has already ended.'
  },
  game_not_ended: {
    de: 'Eine Revanche ist nach Partieende möglich.',
    en: 'A rematch is available after the game ends.'
  },
  game_not_ready: {
    de: 'Das ist in diesem Spiel oder zu diesem Zeitpunkt nicht möglich.',
    en: 'This is not possible in this game or at this time.'
  },
  game_switch_unavailable: {
    de: 'Beende zuerst die laufende Partie.',
    en: 'End the current game before switching.'
  },
  gravatar_email_required: {
    de: 'Gib für Gravatar deine E-Mail-Adresse ein oder wähle einen anderen Avatar.',
    en: 'Enter your email address for Gravatar or choose another avatar.'
  },
  hint_not_allowed: {
    de: 'Die Worthilfe ist nach den eingestellten Regeln nicht erlaubt.',
    en: 'The current rules do not allow the word help.'
  },
  history_unavailable: {
    de: 'Der Spielverlauf ist gerade nicht verfügbar. Versuche es gleich noch einmal.',
    en: 'The game history is unavailable right now. Try again in a moment.'
  },
  initials_invalid: {
    de: 'pIqaD-Initialen dürfen höchstens drei gültige klingonische Zeichen enthalten.',
    en: 'pIqaD initials must contain up to three valid Klingon letters.'
  },
  html_not_allowed: {
    de: 'Text darf kein HTML enthalten, also kein „<“ direkt vor einem Buchstaben.',
    en: 'Text must not contain HTML, so no “<” right before a letter.'
  },
  invalid_request: {
    de: 'Bitte prüfe deine Eingaben.',
    en: 'Please check your input.'
  },
  invalid_rules_code: {
    de: 'Der Regelcode ist ungültig.',
    en: 'The rules code is invalid.'
  },
  invalid_session: {
    de: 'Die Session ist nicht mehr gültig.',
    en: 'This session is no longer valid.'
  },
  invalid_w_coda: {
    de: "Nach o oder u darf w (auch w') keine klingonische Silbe abschließen. Es kann am Anfang der nächsten Silbe stehen.",
    en: "After o or u, w (or w') cannot end a Klingon syllable. It can start the next syllable."
  },
  invalid_word_form: {
    de: 'Das gelegte Wort entspricht keinem gültigen klingonischen Silbenmuster.',
    en: 'The word does not match a valid Klingon syllable pattern.'
  },
  leader_must_be_player: {
    de: 'Der Anführer muss ein Spieler sein.',
    en: 'The leader must be a player.'
  },
  leave_pending: {
    de: 'Der Austritt wird noch verarbeitet. Bitte klicke erneut auf „Raum verlassen“.',
    en: 'Your departure is still being processed. Please select “Leave room” again.'
  },
  managed_avatar_disabled: {
    de: 'Dieser Managed Avatar ist gesperrt oder gelöscht. Bitte wähle einen anderen Avatar und Namen.',
    en: 'This managed avatar has been blocked or deleted. Please choose another avatar and name.'
  },
  managed_claim_invalid: {
    de: 'Der Managed-Avatar-Link ist ungültig.',
    en: 'The managed-avatar link is invalid.'
  },
  managed_profile_invalid: {
    de: 'Das Managed-Profil ist momentan nicht verfügbar.',
    en: 'The managed profile is currently unavailable.'
  },
  motif_not_found: {
    de: 'Dieses Motiv gibt es nicht mehr. Bitte wähle ein anderes.',
    en: 'This motif no longer exists. Please choose another one.'
  },
  multiple_words_not_allowed: {
    de: 'In diesem Regelset müssen alle neu gelegten Steine zu einem Wort gehören.',
    en: 'In this ruleset, all newly placed tiles must belong to one word.'
  },
  name_blocked: {
    de: 'Dieser Name ist nicht verfügbar.',
    en: 'This name is not available.'
  },
  name_taken: {
    de: 'Dieser Name ist bereits aktiv.',
    en: 'This player name is already active.'
  },
  leg_finished: {
    de: 'Der Durchgang ist beendet. Der Spielführer startet den nächsten.',
    en: 'This set has ended. The leader starts the next one.'
  },
  leg_not_finished: {
    de: 'Der Durchgang läuft noch oder wurde bereits fortgesetzt.',
    en: 'The set is still running or the next one has already started.'
  },
  not_your_turn: {
    de: 'Du bist noch nicht an der Reihe.',
    en: 'It is not your turn yet.'
  },
  npc_already_added: {
    de: 'Dieser NPC ist bereits im Raum.',
    en: 'This NPC is already in the room.'
  },
  npc_configuration_locked: {
    de: 'NPCs können nur vor dem Start oder nach Spielende geändert werden.',
    en: 'NPCs can only be changed before a game starts or after it ends.'
  },
  npc_game_unsupported: {
    de: 'Mindestens ein NPC kann dieses Spiel nicht. Entferne ihn vor dem Start.',
    en: 'At least one NPC cannot play this game. Remove it before starting.'
  },
  npc_not_found: {
    de: 'Dieser NPC ist nicht mehr im Raum.',
    en: 'This NPC is no longer in the room.'
  },
  participant_not_found: {
    de: 'Diese Person ist nicht mehr im Raum.',
    en: 'This person is no longer in the room.'
  },
  payload_too_large: {
    de: 'Die Eingabe ist zu groß.',
    en: 'The input is too large.'
  },
  player_order_changed: {
    de: 'Die Spielerliste hat sich geändert. Prüfe die Reihenfolge und speichere erneut.',
    en: 'The player list changed. Check the order and save again.'
  },
  player_order_locked: {
    de: 'Die Spielerreihenfolge kann vor dem Start oder nach Partieende geändert werden.',
    en: 'Player order can be changed before or after a game.'
  },
  player_slots_full: {
    de: 'In diesem Raum sind bereits sechs Spieler.',
    en: 'This room already has six players.'
  },
  removed_by_leader: {
    de: 'Der Spielführer hat dich aus dem Raum entfernt.',
    en: 'The leader removed you from the room.'
  },
  replay_invalid_game: {
    de: 'Diese Datei ist beschädigt oder wurde verändert und wird deshalb nicht abgespielt.',
    en: 'This file is damaged or has been changed, so it will not be played.'
  },
  replay_not_json: {
    de: 'Das ist keine heruntergeladene Partie.',
    en: 'This is not a downloaded game.'
  },
  replay_too_large: {
    de: 'Diese Datei ist zu groß für eine gespeicherte Partie.',
    en: 'This file is too large for a saved game.'
  },
  replay_unknown_format: {
    de: 'Diese Partie hat ein unbekanntes Format. Vielleicht hilft es, die Seite neu zu laden.',
    en: 'This game has an unknown format. Reloading the page may help.'
  },
  role_change_locked: {
    de: 'Zuschauer können erst nach Partieende zu Spielern werden.',
    en: 'Spectators can only become players after the game ends.'
  },
  room_closed_by_admin: {
    de: 'Der Raum wurde von einem Administrator geschlossen.',
    en: 'An administrator closed the room.'
  },
  room_closed_inactive: {
    de: 'Der Raum wurde geschlossen, weil zwei Stunden lang nichts passiert ist.',
    en: 'The room was closed because nothing happened for two hours.'
  },
  room_expired: {
    de: 'Dieser Raum ist nicht mehr verfügbar.',
    en: 'This room is no longer available.'
  },
  room_limit_reached: {
    de: 'Es sind gerade zu viele Räume offen. Bitte versuche es später noch einmal.',
    en: 'Too many rooms are open right now. Please try again later.'
  },
  room_name_ambiguous: {
    de: 'Es gibt mehrere Räume mit diesem Namen, bitte wähle in der Liste oder gib den Raumcode ein.',
    en: 'There are several rooms with this name. Please choose one from the list or enter the room code.'
  },
  room_not_found: {
    de: 'Dieser Raumcode wurde nicht gefunden.',
    en: 'This room code was not found.'
  },
  room_required: {
    de: 'Bitte gib einen Raumnamen oder Code ein.',
    en: 'Please enter a room name or code.'
  },
  round_already_started: {
    de: 'Die Runde wurde bereits gestartet.',
    en: 'The round has already started.'
  },
  score_target_required: {
    de: 'Gib im Regelpanel ein Punkteziel ein und übernimm die Regeln.',
    en: 'Enter a score target in the rules panel and apply the rules.'
  },
  signal_unavailable: {
    de: 'Der Raumstatus ist momentan nicht erreichbar.',
    en: 'The room status is currently unavailable.'
  },
  spectator_requires_existing_room: {
    de: 'Als Zuschauer musst du einen bestehenden Raum angeben.',
    en: 'Spectators must select an existing room.'
  },
  spectator_slots_full: {
    de: 'In diesem Raum ist kein Platz mehr für weitere Zuschauer.',
    en: 'This room has no space left for more spectators.'
  },
  starter_already_set: {
    de: 'Der Starterstein wurde bereits gesetzt.',
    en: 'The starter tile has already been set.'
  },
  starter_word_too_long: {
    de: 'Das Starterwort passt nicht in die mittlere Spalte.',
    en: 'The starter word does not fit the center column.'
  },
  tile_must_form_word: {
    de: 'Jeder neu gelegte Stein muss ein Wort bilden.',
    en: 'Each newly placed tile must form a word.'
  },
  tile_not_in_hand: {
    de: 'Mindestens ein gelegter Stein gehört nicht zu deiner aktuellen Hand.',
    en: 'At least one placed tile is not in your current hand.'
  },
  too_many_comments: {
    de: 'Du schreibst zu schnell. Bitte warte ein paar Sekunden.',
    en: 'You are writing too fast. Please wait a few seconds.'
  },
  too_many_reactions: {
    de: 'Du reagierst zu schnell. Bitte warte ein paar Sekunden.',
    en: 'You are reacting too fast. Please wait a few seconds.'
  },
  too_many_new_rooms: {
    de: 'Von deinem Anschluss kamen gerade viele neue Räume. Bitte warte bis zu 10 Minuten.',
    en: 'Many new rooms were just created from your connection. Please wait up to 10 minutes.'
  },
  request_too_large: {
    de: 'Die Anfrage ist zu groß.',
    en: 'The request is too large.'
  },
  too_many_requests: {
    de: 'Zu viele Anfragen. Bitte warte ein paar Sekunden.',
    en: 'Too many requests. Please wait a few seconds.'
  },
  too_many_words: {
    de: 'Deine Liste ist voll. Streiche ein Wort, um ein anderes hinzuzufügen.',
    en: 'Your list is full. Remove a word to add another one.'
  },
  two_dice_required: {
    de: 'Nach den eingestellten Regeln musst du mindestens zwei Würfel legen oder passen.',
    en: 'With the current rules, you have to place at least two dice or pass.'
  },
  unknown_word: {
    de: 'Dieses Wort steht nicht im Wörterbuch und ist keine erlaubte Ableitung eines bekannten Worts.',
    en: 'This word is not in the dictionary and is not a valid derivation of a known word.'
  },
  version_conflict: {
    de: 'Der Raumzustand hat sich geändert. Bitte versuche es erneut.',
    en: 'The room state changed. Please try again.'
  },
  vowel_enclosed: {
    de: 'Nach den eingestellten Regeln darfst du einen liegenden Vokal nicht auf beiden Seiten einschließen.',
    en: 'With the current rules, you may not enclose a vowel on the board on both sides.'
  },
  word_not_on_dice: {
    de: 'Mindestens ein Wort geht mit diesen Würfeln nicht.',
    en: 'At least one word is not possible with these dice.'
  },
  word_must_connect: {
    de: 'Jede neu gelegte Wortgruppe muss waagerecht oder senkrecht an bereits liegende Steine anschließen.',
    en: 'Each newly placed group must connect horizontally or vertically to existing tiles.'
  }
};

function errorText(error) {
  const text = Object.hasOwn(errorTexts, error?.message) ? errorTexts[error.message] : null;
  if (text) return uiText(text.de, text.en);
  if (error?.retrying) return uiText(
    'Der Server ist nicht erreichbar. Es wird automatisch neu versucht.',
    'The server cannot be reached. Trying again automatically.'
  );
  if (error?.unreachable) return uiText(
    'Der Server ist nicht erreichbar. Versuche es gleich noch einmal.',
    'The server cannot be reached. Try again in a moment.'
  );
  return uiText('Die Anfrage konnte nicht verarbeitet werden.', 'The request could not be processed.');
}
