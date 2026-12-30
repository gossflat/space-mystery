'use strict';

// Resolve the local player's authoritative match-start position from server state.
function getPlayerSpawn(players, playerId, fallback = { x: 0, y: -22 }) {
  const player = Array.isArray(players)
    ? players.find(candidate => candidate && candidate.id === playerId)
    : null;
  if (!player) return { x: fallback.x, y: fallback.y };
  const x = Number(player.x), y = Number(player.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { x: fallback.x, y: fallback.y };
  return { x, y };
}

module.exports = { getPlayerSpawn };
