'use strict';

const assert = require('node:assert/strict');
const { getPlayerSpawn } = require('../shared/player-spawn.cjs');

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
  'older or incomplete game-start payloads must retain the safe legacy fallback');
assert.deepEqual(getPlayerSpawn([{ id: 'bad', x: 'NaN', y: 1 }], 'bad'), { x: 0, y: -22 },
  'invalid server coordinates must not poison the local player transform');

console.log('PASS: authoritative local player spawn selection');
