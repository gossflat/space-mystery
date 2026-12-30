'use strict';

const SPAWN_POINTS = Object.freeze([
  { x: 0, y: -22 },
  { x: -2.2, y: -19.8 },
  { x: 2.2, y: -19.8 },
  { x: -5.6, y: -19.8 },
  { x: 5.6, y: -19.8 },
  { x: -7.2, y: -23.5 },
  { x: 7.2, y: -23.5 },
  { x: -7.2, y: -20.2 },
  { x: 7.2, y: -20.2 },
  { x: 0, y: -20.5 }
].map(point => Object.freeze(point)));

// Resolve the local player's authoritative position from server state.
function getAvailableSpawn(occupiedPlayers = []) {
  const occupied = Array.isArray(occupiedPlayers) ? occupiedPlayers : [];
  const isSeparated = point => occupied.every(player => {
    const x = Number(player?.x), y = Number(player?.y);
    return !Number.isFinite(x) || !Number.isFinite(y) ||
      Math.hypot(point.x - x, point.y - y) >= 1.0;
  });
  const point = SPAWN_POINTS.find(isSeparated) || SPAWN_POINTS[0];
  return { x: point.x, y: point.y };
}

function getPlayerSpawn(players, playerId, fallback = { x: 0, y: -22 }) {
  const player = Array.isArray(players)
    ? players.find(candidate => candidate && candidate.id === playerId)
    : null;
  if (!player) return { x: fallback.x, y: fallback.y };
  const x = Number(player.x), y = Number(player.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { x: fallback.x, y: fallback.y };
  return { x, y };
}

module.exports = { SPAWN_POINTS, getAvailableSpawn, getPlayerSpawn };
