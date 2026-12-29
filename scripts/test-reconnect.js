'use strict';

const assert = require('node:assert/strict');
const { io } = require('socket.io-client');
const crypto = require('node:crypto');

const url = process.env.GAME_URL || 'http://127.0.0.1:3000';
const agents = Array.from({ length: 4 }, (_, i) => ({
  name: 'ReconnectQA' + i,
  socket: io(url, {
    auth: { sessionToken: crypto.randomBytes(24).toString('hex') },
    transports: ['websocket'],
    reconnection: true,
    reconnectionAttempts: 8,
    reconnectionDelay: 200,
    reconnectionDelayMax: 500
  })
}));

function waitFor(socket, event, timeout = 7000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error('Timeout waiting for ' + event));
    }, timeout);
    const handler = (...args) => {
      clearTimeout(timer);
      resolve(args.length <= 1 ? args[0] : args);
    };
    socket.once(event, handler);
  });
}

async function main() {
  try {
    await Promise.all(agents.map(a => waitFor(a.socket, 'connect')));
    const host = agents[0];
    const roomPromise = waitFor(host.socket, 'roomJoined');
    host.socket.emit('createRoom', { name: host.name, maxPlayers: 4, isPublic: true });
    const room = await roomPromise;
    const code = room.code;

    const duplicateRoomError = waitFor(host.socket, 'roomError');
    host.socket.emit('createRoom', { name: host.name, maxPlayers: 4, isPublic: true });
    assert.equal(await duplicateRoomError, 'Ты уже в комнате',
      'a player already in a room must not create another room');
    const roomListPromise = waitFor(host.socket, 'roomList');
    host.socket.emit('requestRoomList');
    const visibleRooms = await roomListPromise;
    assert.equal(visibleRooms.length, 1,
      'a rejected duplicate room creation must not leak an orphan public room');

    // The host reconnects while still in the lobby; it must remain first in room order.
    const originalHostId = host.socket.id;
    const hostDisconnected = waitFor(host.socket, 'disconnect', 5000);
    const hostRoomJoined = waitFor(host.socket, 'roomJoined', 12000);
    host.socket.on('connect', () => {
      if (host.socket.id !== originalHostId) {
        host.socket.emit('joinRoom', { code, name: host.name });
      }
    });
    host.socket.io.engine.transport.close();
    await hostDisconnected;
    const hostRoomAfterReconnect = await hostRoomJoined;
    assert.notEqual(host.socket.id, originalHostId,
      'host reconnect must receive a fresh socket identity');
    assert.equal(hostRoomAfterReconnect.players[0]?.id, host.socket.id,
      'reconnecting host must retain the first room slot and host privileges');

    for (const agent of agents.slice(1)) {
      const joined = waitFor(agent.socket, 'roomJoined');
      agent.socket.emit('joinRoom', { code, name: agent.name });
      await joined;
    }

    const rolePromises = agents.map(a => waitFor(a.socket, 'roleAssigned'));
    const started = waitFor(host.socket, 'gameStarted');
    host.socket.emit('startGame');
    await started;
    const roles = await Promise.all(rolePromises);

    const crewIndex = roles.findIndex(r => r.role === 'crew');
    assert.notEqual(crewIndex, -1, 'at least one crew member must be assigned');
    const returning = agents[crewIndex].socket;
    const originalRole = roles[crewIndex].role;
    const originalTasks = roles[crewIndex].tasks.map(t => t.id);
    const oldId = returning.id;

    const disconnected = waitFor(returning, 'disconnect', 5000);
    const resumedPromise = waitFor(returning, 'matchResumed', 12000);
    const roomJoinedPromise = waitFor(returning, 'roomJoined', 12000);
    returning.on('connect', () => {
      if (returning.id !== oldId) returning.emit('joinRoom', { code, name: agents[crewIndex].name });
    });

    returning.io.engine.transport.close();
    await disconnected;
    const resumed = await resumedPromise;
    const roomAfterReconnect = await roomJoinedPromise;

    assert.notEqual(returning.id, oldId, 'reconnect must create a new socket identity');
    assert.equal(roomAfterReconnect.code, code, 'player must return to the same room');
    assert.equal(resumed.code, code, 'resumed match must retain the same room');
    assert.equal(resumed.player.id, returning.id, 'authoritative player id must be rebound');
    assert.equal(resumed.roleData.role, originalRole, 'player role must be preserved');
    assert.deepEqual(resumed.roleData.tasks.map(t => t.id), originalTasks,
      'assigned tasks must be preserved');
    assert.ok(resumed.state.players.some(p => p.id === returning.id),
      'resumed game state must contain the new player id');
    assert.ok(!resumed.state.players.some(p => p.id === oldId),
      'old socket id must not remain in the match');
    assert.equal(resumed.state.phase, 'playing', 'the same active match must continue');

    console.log('PASS: reconnect grace restores room, role, tasks and active match state');
  } finally {
    for (const agent of agents) agent.socket.disconnect();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
