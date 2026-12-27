// Browsers slow down the timers of a page in the background, but not those of its workers.
// Without this, a player who looks at another tab would count as offline and lose the turn.
self.onmessage = ({data: intervalMs}) => setInterval(() => self.postMessage(null), intervalMs);
