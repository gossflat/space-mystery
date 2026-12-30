'use strict';

const assert = require('node:assert/strict');
const { SPAWN_POINTS, getAvailableSpawn, getPlayerSpawn } = require('../shared/player-spawn.cjs');
const { isWalkablePath } = require('../shared/map-geometry.cjs');

const players = [
  { id: 'host', x: 0, y: -22 },
  { id: 'player-2', x: -2.2, y: -19.8 },
  { id: 'player-3', x: 2.2, y: -19.8 }
];

assert.deepEqual(getPlayerSpawn(players, 'player-2'), { x: -2.2, y: -19.8 },
  'the local client must use its own server-assigned spawn, not the host spawn');
assert.deepEqual(getPlayerSpawn(players, 'host'), { x: 0, y: -22 },
  'the host must retain the central spawn');
assert.deepEqual(getPlayerSpawn(players, 'missing'), { x: 0, y: -22 },
  'older or incomplete room payloads must retain the safe legacy fallback');
assert.deepEqual(getPlayerSpawn([{ id: 'bad', x: 'NaN', y: 1 }], 'bad'), { x: 0, y: -22 },
  'invalid server coordinates must not poison the local player transform');

assert.equal(SPAWN_POINTS.length, 10, 'the room must provide one lobby/match spawn for each player');
assert.ok(SPAWN_POINTS.every(point => isWalkablePath(point, point)),
  'every predefined lobby/match spawn must be on walkable floor');
const allocated = [];
for (let i = 0; i < 10; i++) {
  const point = getAvailableSpawn(allocated);
  assert.ok(allocated.every(other => Math.hypot(point.x - other.x, point.y - other.y) >= 1.0),
    'lobby players must receive separated spawn points');
  allocated.push(point);
}
assert.equal(new Set(allocated.map(p => p.x + ',' + p.y)).size, 10,
  'all ten players must receive distinct lobby spawn points');
assert.deepEqual(allocated[0], { x: 0, y: -22 },
  'the host must retain the familiar central Cafeteria spawn');

console.log('PASS: authoritative lobby and match spawn selection');
