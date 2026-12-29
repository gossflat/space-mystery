'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createGameSystem } = require('./game');

function harness(players) {
  const events = [];
  const rooms = new Map([['ROOM', new Map(players.map(p => [p.id, { ...p }]))]]);
  const io = {
    to(room) {
      return {
        emit(event, data) { events.push({ room, event, data }); }
      };
    }
  };
  const sockets = new Map();
  for (const p of players) {
    const handlers = {};
    const socket = {
      id: p.id,
      data: { roomCode: 'ROOM' },
      handlers,
      on(event, handler) { handlers[event] = handler; },
      emit(event, data) { events.push({ room: p.id, event, data }); }
    };
    sockets.set(p.id, socket);
  }
  const game = createGameSystem(io, rooms);
  for (const socket of sockets.values()) game.attach(socket);
  return { game, rooms, sockets, events };
}

const player = (id, x = 0, y = -24) => ({
  id, name: id, color: 0x21a8e8, x, y
});

test('only room host can start a multiplayer match', () => {
  const h = harness([player('host'), player('guest')]);
  h.sockets.get('guest').handlers.startGame({});
  assert.ok(h.events.some(e => e.room === 'guest' && e.event === 'gameError'));
  h.sockets.get('host').handlers.startGame({});
  assert.ok(h.events.some(e => e.room === 'ROOM' && e.event === 'gameStarted'));
});

test('server clamps excessive multiplayer movement', () => {
  const h = harness([player('host'), player('guest')]);
  h.sockets.get('host').handlers.startGame({});
  const result = h.game.updatePosition(h.sockets.get('host'), { x: 30, y: 25 });
  assert.equal(result.corrected, true);
  assert.ok(Math.hypot(result.x, result.y + 24) <= 0.31);
});

test('solo bots automatically vote so meetings can finish', async () => {
  const h = harness([player('solo')]);
  h.sockets.get('solo').handlers.startGame({ soloRole: 'crew' });
  h.sockets.get('solo').handlers.callMeeting();
  h.sockets.get('solo').handlers.castVote('skip');
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.ok(h.events.some(e => e.room === 'ROOM' && e.event === 'meetingEnded'));
  h.game.removePlayer(h.sockets.get('solo'));
});

test('disconnecting the only human clears a solo match bot loop', async () => {
  const h = harness([player('solo')]);
  h.sockets.get('solo').handlers.startGame({ soloRole: 'crew' });
  const before = h.events.filter(e => e.room === 'ROOM' && e.event === 'gameState').length;
  h.game.removePlayer(h.sockets.get('solo'));
  await new Promise(resolve => setTimeout(resolve, 350));
  const after = h.events.filter(e => e.room === 'ROOM' && e.event === 'gameState').length;
  assert.equal(after, before);
});

test('meeting resolves when a remaining voter disconnects', () => {
  const h = harness([player('host'), player('guest')]);
  h.sockets.get('host').handlers.startGame({});
  h.sockets.get('host').handlers.callMeeting();
  h.sockets.get('host').handlers.castVote('skip');
  h.game.removePlayer(h.sockets.get('guest'));
  assert.ok(h.events.some(e => e.room === 'ROOM' && e.event === 'meetingEnded'));
});
