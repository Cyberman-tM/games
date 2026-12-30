// Tools of the game leader.
// A tool the game does not have is hidden. A tool that cannot be used right now stays visible and is disabled.
// Tools for all games come first. Tools of a single game follow below the line, in the last group.

const maxPlayers = 6;

const leaderToolGroups = [
  {
    className: 'leader-tools-game',
    tools: [
      {
        id: 'startRound',
        label: () => uiText('Partie starten', 'Start game'),
        enabled: state => canConfigureGame(state) && !startPending(state),
        run: () => session?.state.gameStatus === 'ended' ? startRematch() : startRound()
      },
      {
        id: 'endGame',
        label: () => uiText('Partie beenden', 'End game'),
        enabled: state => state.gameStatus === 'active',
        run: () => endGame()
      }
    ]
  },
  {
    className: 'leader-tools-players',
    tools: [
      {
        id: 'editPlayerOrder',
        label: () => uiText('Spieler-Reihenfolge', 'Player order'),
        enabled: state => canConfigureGame(state),
        run: () => openPlayerOrder()
      },
      {
        id: 'addNpc',
        label: () => uiText('NPC hinzufügen', 'Add NPC'),
        offered: game => game.supportsNpcs,
        // NPCs are also removed there, so a full room does not matter if it has one.
        enabled: state => canConfigureGame(state)
          && (state.participants.some(item => item.isNpc)
            || state.participants.filter(item => item.role === 'player').length < maxPlayers),
        run: () => addNpc()
      },
      {
        id: 'roomVisibility',
        label: state => state.isPrivate
          ? uiText('Raum öffentlich machen', 'Make room public')
          : uiText('Raum privat machen', 'Make room private'),
        enabled: () => visibilityRun !== sessionRun,
        run: () => toggleRoomVisibility()
      }
    ]
  },
  {
    className: 'leader-tools-special',
    tools: [
      {
        id: 'setStarter',
        label: state => state.starter
          ? uiText('Starterstein ändern', 'Change starter tile')
          : uiText('Starterstein setzen', 'Set starter tile'),
        offered: game => game.hasStarterTile,
        enabled: state => canConfigureGame(state),
        run: () => setStarter()
      },
      {
        id: 'nextLeg',
        label: () => uiText('Nächster Durchgang', 'Next set'),
        offered: game => game.hasLegs,
        enabled: state => state.diceLegFinished && nextLegRun !== sessionRun,
        run: () => startNextLeg()
      }
    ]
  }
];

function ensureLeaderTools() {
  if ($('leaderActions')) return;
  const players = document.querySelector('.room-players');
  if (!players) return;
  const panel = document.createElement('div');
  panel.id = 'leaderActions';
  panel.className = 'room-leader-actions';
  panel.hidden = true;
  panel.append(document.createElement('h2'));
  for (const {className, tools} of leaderToolGroups) {
    const group = document.createElement('div');
    group.className = `leader-tools ${className}`;
    for (const {id, run} of tools) {
      const button = document.createElement('button');
      button.id = id;
      button.type = 'button';
      button.addEventListener('click', run);
      group.append(button);
    }
    panel.append(group);
  }
  players.append(panel);
}

function updateLeaderTools(state) {
  const panel = $('leaderActions');
  if (!panel) return;
  const game = gameOf(state);
  panel.hidden = !state.participants.some(player => player.id === session?.participantId && player.isLeader);
  panel.querySelector('h2').textContent = uiText('Spielführung', 'Game management');
  for (const {className, tools} of leaderToolGroups) {
    for (const {id, label, enabled, offered} of tools) {
      const button = $(id);
      button.textContent = label(state);
      button.hidden = offered !== undefined && !offered(game);
      button.disabled = !enabled(state);
    }
    panel.querySelector(`.${className}`).hidden = tools.every(({id}) => $(id).hidden);
  }
}

function startPending(state) {
  return startRoundRun === sessionRun || rulesSaveRun === sessionRun || rematchPending(state);
}

// The game can be started here and in the final standings.
function updateStartButtons(state) {
  updateLeaderTools(state);
  updateRematchButton(state);
}
