'use strict';
const assert = require('node:assert/strict');
const { createGameSystem } = require('../server/game');
const { findGridPath, isWalkablePath } = require('../shared/map-geometry.cjs');

const code = 'UNIT01';
const sockets = new Map();
const room = new Map([
  ['p0', { id: 'p0', name: 'Host', color: 1, x: 0, y: -25 }],
  ['p1', { id: 'p1', name: 'VentTest', color: 2, x: -16, y: -20 }],
  ['p2', { id: 'p2', name: 'BodyTest', color: 3, x: -16, y: -20 }],
  ['p3', { id: 'p3', name: 'CrewTest', color: 4, x: 0, y: -22 }],
  ['p4', { id: 'p4', name: 'CrewReserve', color: 5, x: 0, y: -22 }]
]);
room.maxPlayers = 5;

function makeSocket(id) {
  return {
    id, data: { roomCode: code }, handlers: new Map(), outbound: [],
    on(event, handler) {
      const list = this.handlers.get(event) || [];
      list.push(handler);
      this.handlers.set(event, list);
    },
    emit(event, payload) { this.outbound.push({ event, payload }); },
    trigger(event, ...args) {
      for (const handler of this.handlers.get(event) || []) handler(...args);
    },
    to(target) {
      return { emit: (event, payload) => {
        for (const socket of sockets.values()) {
          if (socket.id !== id && target === code) socket.emit(event, payload);
        }
      }};
    }
  };
}
for (const id of room.keys()) sockets.set(id, makeSocket(id));
const io = { to(target) { return { emit(event, payload) {
  const recipients = target === code ? [...sockets.values()] : [sockets.get(target)].filter(Boolean);
  for (const socket of recipients) socket.emit(event, payload);
}}; }};
const rooms = new Map([[code, room]]);
const game = createGameSystem(io, rooms);
for (const socket of sockets.values()) game.attach(socket);

const originalRandom = Math.random;
Math.random = () => 0;
try { sockets.get('p0').trigger('startGame'); }
finally { Math.random = originalRandom; }

assert.ok(findGridPath({ x: 0, y: -22 }, { x: -36, y: 12 }),
  'the map must provide a route from Cafeteria to Electrical');
const offsetStartRoute = findGridPath({ x: 0.3, y: -22 }, { x: -16, y: -17 });
assert.deepEqual(offsetStartRoute?.[0], { x: 0.3, y: -22 },
  'pathfinding must preserve the player actual position instead of snapping through a wall');
assert.equal(isWalkablePath({ x: 0, y: -22 }, { x: 0, y: -23 }), true,
  'movement inside Cafeteria should remain walkable');
assert.equal(isWalkablePath({ x: 0, y: -22 }, { x: -16, y: -17 }), false,
  'a direct segment through a wall must be rejected even when both ends are walkable');
assert.equal(isWalkablePath({ x: 0, y: -25 }, { x: 0, y: -29 }), false,
  'the server must reject movement through the cafeteria serving table');
assert.equal(isWalkablePath({ x: -4.8, y: -30.5 }, { x: -4.8, y: -23.5 }), false,
  'the server must reject movement through cafeteria tables');
assert.equal(isWalkablePath({ x: 0, y: -27 }, { x: 0, y: -23 }), true,
  'the player must still be able to pass through the gap between cafeteria tables');
assert.equal(isWalkablePath({ x: -6, y: 14.4 }, { x: 0, y: 14.4 }), true,
  'the storage central walkway must stay open');
assert.equal(isWalkablePath({ x: -6, y: 9.9 }, { x: -4.1, y: 9.9 }), false,
  'the server must still reject movement through a storage crate');
assert.equal(isWalkablePath({ x: 0, y: 8 }, { x: 0, y: 20 }), true,
  'the storage north-south route must remain fully open');
assert.equal(isWalkablePath({ x: 19, y: -7.2 }, { x: 27, y: -7.2 }), false,
  'the server must reject movement through the navigation console');
assert.ok(findGridPath({ x: 0, y: -25 }, { x: 2, y: -29 }),
  'pathfinding must route around solid furniture instead of making the task area unreachable');
assert.ok(findGridPath({ x: 0, y: -22 }, { x: 19, y: -5.5 }),
  'the vent and task route network must remain reachable with furniture collision enabled');
assert.ok(findGridPath({ x: -16, y: -20 }, { x: -8.5, y: -22 }),
  'the impostor must be able to reach a valid far-kill test position from Medbay');
assert.ok(findGridPath({ x: -8.5, y: -22 }, { x: 0, y: -22 }),
  'the impostor must be able to return from the far-kill test position to the spawn area');
const missionTargets = [
  [-36,12],[-32,-4],[-27,25],[-27,-24.5],[-16,-17],[-7.5,-1.5],
  [0,14],[23,-4],[16,-24],[17,23],[22,10],[0,-26.5],
  [-16,-20],[-34,15],[-22.5,0.5],[-32.5,-11.5],[-11,3.5],[19,-5.5],[14,26]
];
for (const [x, y] of missionTargets) {
  assert.ok(findGridPath({ x: 0, y: -22 }, { x, y }),
    'the shared map must keep mission/vent destination reachable: ' + x + ',' + y);
}
const medbayToCafeteria = findGridPath({ x: -16, y: -20 }, { x: -8.5, y: -22 });
assert.ok(medbayToCafeteria, 'A* must find a route from Medbay through the Cafeteria doorway');
for (let i = 1; i < medbayToCafeteria.length; i++) {
  assert.equal(isWalkablePath(medbayToCafeteria[i - 1], medbayToCafeteria[i], 0.1), true,
    'every A* route segment must obey the shared collision geometry');
}
const taskApproachCases = [
  ['wires', { x: -36, y: 12 }, { x: -36, y: 12 }],
  ['reactor', { x: -36, y: -4 }, { x: -32, y: -4 }],
  ['engine_lower', { x: -27, y: 25 }, { x: -27, y: 25 }],
  ['engine_upper', { x: -27, y: -24.5 }, { x: -27, y: -24.5 }],
  ['medbay', { x: -16, y: -17 }, { x: -16, y: -17 }],
  ['card', { x: -7.5, y: 1 }, { x: -7.5, y: -1.5 }],
  ['cargo', { x: 0, y: 14 }, { x: 0, y: 14 }],
  ['navigation', { x: 23, y: -4 }, { x: 23, y: -4 }],
  ['weapons', { x: 16, y: -24 }, { x: 16, y: -24 }],
  ['shields', { x: 17, y: 23 }, { x: 17, y: 23 }],
  ['comms', { x: 22, y: 10 }, { x: 22, y: 10 }],
  ['cafeteria', { x: 0, y: -29 }, { x: 0, y: -26.5 }]
];
for (const [id, terminal, approach] of taskApproachCases) {
  assert.ok(findGridPath({ x: 0, y: -22 }, approach),
    'every task must have a reachable approach point: ' + id);
  assert.ok(isWalkablePath(approach, approach),
    'every task approach must be on walkable floor: ' + id);
  assert.ok(Math.hypot(terminal.x - approach.x, terminal.y - approach.y) <= 8,
    'every task approach must remain inside the server completion radius: ' + id);
}

const host = sockets.get('p0');
const impostor = sockets.get('p1');
const firstStart = host.outbound.find(x => x.event === 'gameStarted')?.payload;
const firstSpawns = firstStart?.players || [];
assert.equal(firstSpawns.length, 5, 'all room players must receive their spawn state');
assert.equal(new Set(firstSpawns.map(p => p.x + ',' + p.y)).size, firstSpawns.length,
  'players must not overlap at the start of a multiplayer match');
assert.ok(firstSpawns.every(p => isWalkablePath({ x: p.x, y: p.y }, { x: p.x, y: p.y })),
  'every multiplayer spawn must be on walkable floor');
assert.ok(firstSpawns.every((p, i) => firstSpawns.slice(i + 1).every(q =>
  Math.hypot(p.x - q.x, p.y - q.y) >= 1.0)),
  'spawn points must keep enough space between character models');
assert.deepEqual({ x: firstSpawns[0].x, y: firstSpawns[0].y }, { x: 0, y: -22 },
  'the host must keep the central Cafeteria spawn');
const bodyOwner = sockets.get('p2');
assert.equal(impostor.outbound.find(x => x.event === 'roleAssigned')?.payload?.role, 'impostor');

const hostAssignment = host.outbound.find(x => x.event === 'roleAssigned')?.payload;
assert.equal(hostAssignment?.role, 'crew');
assert.equal(hostAssignment?.tasks?.length, 5,
  'a living crew member must receive five assigned tasks');

const realDateNow = Date.now;
let fakeNow = realDateNow();
Date.now = () => (fakeNow += 100);
function walk(socket, targetX, targetY) {
  let pos = game.getPosition(socket);
  const route = findGridPath(pos, { x: targetX, y: targetY });
  assert.ok(route, 'a walkable route must exist to the test destination');
  for (const waypoint of route.slice(1)) {
    while (Math.hypot(waypoint.x - pos.x, waypoint.y - pos.y) > 0.01) {
      const dx = waypoint.x - pos.x, dy = waypoint.y - pos.y;
      const distance = Math.hypot(dx, dy);
      const step = Math.min(0.5, distance);
      pos = { x: pos.x + dx / distance * step, y: pos.y + dy / distance * step };
      assert.equal(game.updatePosition(socket, pos), true, 'legitimate corridor movement must be accepted at ' + JSON.stringify(pos));
    }
  }
}

const assignedTask = hostAssignment.tasks[0];
const taskApproaches = {
  wires: { x: -36, y: 12 }, reactor: { x: -32, y: -4 },
  engine_lower: { x: -27, y: 25 }, engine_upper: { x: -27, y: -24.5 },
  medbay: { x: -16, y: -17 }, card: { x: -7.5, y: -1.5 },
  cargo: { x: 0, y: 14 }, navigation: { x: 23, y: -4 },
  weapons: { x: 16, y: -24 }, shields: { x: 17, y: 23 },
  comms: { x: 22, y: 10 }, cafeteria: { x: 0, y: -26.5 }
};
const taskApproach = taskApproaches[assignedTask.id];
assert.ok(taskApproach, 'the assigned task must have a known approach point');
assert.ok(Math.hypot(taskApproach.x - assignedTask.x, taskApproach.y - assignedTask.y) <= 8,
  'the task approach point must be within server interaction range');
walk(host, taskApproach.x, taskApproach.y);
host.trigger('completeTask', assignedTask.id);
assert.ok(host.outbound.some(x => x.event === 'taskCompleted' && x.payload?.taskId === assignedTask.id),
  'a living crew member must be able to complete an assigned task at its terminal');
assert.ok(host.outbound.some(x => x.event === 'taskProgress' && x.payload?.completed === 1),
  'task completion must update shared task progress');
host.trigger('completeTask', assignedTask.id);
assert.ok(host.outbound.some(x => x.event === 'gameError' && x.payload === 'Задание уже выполнено'),
  'the server must reject duplicate task completion');
impostor.trigger('completeTask', assignedTask.id);
assert.ok(impostor.outbound.some(x => x.event === 'gameError' && x.payload === 'Задания доступны только живому экипажу'),
  'an impostor must not complete crew tasks');
walk(host, 0, -22);
walk(impostor, -16, -20);
walk(bodyOwner, -16, -20);

assert.equal(game.updatePosition(host, { x: 0, y: -18.5 }), false,
  'a teleport within the walkable cafeteria must still be rejected by the speed limit');
assert.equal(game.updatePosition(host, { x: 9999, y: 9999 }), false,
  'movement through non-walkable map space must be rejected');
assert.deepEqual(game.getPosition(host), { x: 0, y: -22 });
assert.equal(game.updatePosition(host, { x: 0.3, y: -22 }), true);
// A delayed mobile movement packet should be accepted within the bounded jitter window.
fakeNow += 150;
assert.equal(game.updatePosition(host, { x: 1.6, y: -22 }), true,
  'normal movement must tolerate a delayed packet without snapping the player backward');

// A client that slides along a table edge may have a legal axis-resolved
// path even though the straight chord between its endpoints crosses the table.
const furnitureAttacker = sockets.get('p4');
walk(furnitureAttacker, 2.4, -27.5);
const cornerStart = game.getPosition(furnitureAttacker);
const cornerTarget = { x: 4.0, y: -28 };
assert.equal(isWalkablePath(cornerStart, cornerTarget), false,
  'the direct chord around the cafeteria table corner should be blocked');
let simulated = { ...cornerStart };
const cornerSteps = Math.max(1, Math.ceil(Math.hypot(cornerTarget.x - simulated.x, cornerTarget.y - simulated.y) / 0.12));
const cornerPath = [];
for (let i = 0; i < cornerSteps; i++) {
  const nextX = simulated.x + (cornerTarget.x - cornerStart.x) / cornerSteps;
  if (isWalkablePath(simulated, { x: nextX, y: simulated.y }, 0.12)) {
    simulated.x = nextX;
    cornerPath.push({ ...simulated });
  }
  const nextY = simulated.y + (cornerTarget.y - cornerStart.y) / cornerSteps;
  if (isWalkablePath(simulated, { x: simulated.x, y: nextY }, 0.12)) {
    simulated.y = nextY;
    cornerPath.push({ ...simulated });
  }
}
assert.ok(cornerPath.length > 0,
  'the axis-resolved movement must make progress around the table corner');
assert.equal(isWalkablePath(cornerStart, simulated), false,
  'the resulting endpoint chord should still cross the table collision box');
assert.equal(game.updatePosition(furnitureAttacker, { ...simulated, path: cornerPath }), true,
  'the server must accept the client collision-sliding path around furniture');
walk(furnitureAttacker, 0, -22);

// A modified client can send legal-speed coordinates straight through furniture.
// The server must reject the first step entering the serving table's collision box.
let furniturePosition = game.getPosition(furnitureAttacker);
for (let y = -22.5; y >= -27.5; y -= 0.5) {
  assert.equal(game.updatePosition(furnitureAttacker, { x: 0, y }), true,
    'movement toward the serving table should be accepted before reaching its hitbox');
  furniturePosition = game.getPosition(furnitureAttacker);
}
assert.equal(game.updatePosition(furnitureAttacker, { x: 0, y: -28 }), false,
  'server must reject a legal-speed move into the serving table');
assert.deepEqual(game.getPosition(furnitureAttacker), furniturePosition,
  'rejected furniture collision must preserve authoritative coordinates');

impostor.trigger('eliminatePlayer', 'p2');
assert.ok(bodyOwner.outbound.some(x => x.event === 'playerEliminated'));
impostor.trigger('useVent', 'medbay');
assert.ok(impostor.outbound.some(x => x.event === 'ventMoved' && x.payload?.inVent === true));
const ventBeforeSpoof = impostor.outbound.filter(x => x.event === 'ventMoved').at(-1)?.payload;
impostor.trigger('useVent', 'nav');
assert.ok(impostor.outbound.some(x => x.event === 'gameError' && x.payload === 'Нельзя перейти в этот люк'),
  'an impostor must not choose an unrelated vent while hidden');
assert.deepEqual({ x: room.get('p1').x, y: room.get('p1').y },
  { x: ventBeforeSpoof.x, y: ventBeforeSpoof.y },
  'a rejected vent network spoof must not change the authoritative position');
impostor.trigger('useVent', 'medbay');
assert.deepEqual({ x: room.get('p1').x, y: room.get('p1').y }, { x: -34, y: 15 },
  'vent travel must synchronize room coordinates for the next match');

impostor.trigger('eliminatePlayer', 'p3');
assert.ok(impostor.outbound.some(x => x.event === 'gameError' && x.payload === 'Нельзя убивать из вентиляции'));
impostor.trigger('reportBody', 'p2');
assert.ok(impostor.outbound.some(x => x.event === 'gameError' && x.payload === 'Нельзя сообщить об этом теле'));

host.trigger('callMeeting');
assert.ok(impostor.outbound.some(x => x.event === 'ventMoved' && x.payload?.inVent === false && x.payload?.ventId === null));
assert.ok(host.outbound.some(x => x.event === 'meetingStarted'));
host.trigger('meetingMessage', 'первое сообщение');
host.trigger('meetingMessage', 'спам');
assert.equal(host.outbound.filter(x => x.event === 'meetingMessage').length, 1,
  'meeting chat must enforce a server-side anti-spam cooldown');
host.trigger('castVote', 'skip');
impostor.trigger('castVote', 'skip');
sockets.get('p3').trigger('castVote', 'skip');
assert.equal(game.suspendPlayer(sockets.get('p4')), true,
  'the live crew member should enter reconnect grace');
assert.ok(host.outbound.some(x => x.event === 'meetingEnded'),
  'a meeting must finish immediately when a disconnected player was the only missing voter');
const returnedDuringMeeting = game.rebindPlayer(code, 'p4', { id: 'p4-returned' });
assert.equal(returnedDuringMeeting.state.players.find(p => p.id === 'p4-returned')?.connected, true,
  'a reconnecting player must become connected again without losing match state');
game.removePlayer(sockets.get('p3'));

const beforeReenter = impostor.outbound.filter(x => x.event === 'ventMoved').length;
impostor.trigger('useVent', 'electrical');
const afterReenter = impostor.outbound.filter(x => x.event === 'ventMoved');
assert.ok(afterReenter.length > beforeReenter && afterReenter.at(-1).payload?.inVent === true,
  'impostor should be able to re-enter the electrical vent after the meeting');
const beforeEnd = impostor.outbound.filter(x => x.event === 'ventMoved').length;
game.removePlayer(host);
assert.ok(impostor.outbound.some(x => x.event === 'gameEnded'),
  'removing enough crew should end the match');
const endedRebind = game.rebindPlayer(code, 'p1', { id: 'p1-returned' });
assert.equal(endedRebind.matchActive, false);
assert.ok(endedRebind.result?.winner && endedRebind.result?.reason,
  'a reconnect after match end must retain the final result');
const afterEndEvents = impostor.outbound.filter(x => x.event === 'ventMoved');
assert.ok(afterEndEvents.length > beforeEnd && afterEndEvents.at(-1).payload?.inVent === false,
  'match end must eject the vent occupant');

host.trigger('startGame');
const restarted = host.outbound.filter(x => x.event === 'gameStarted').at(-1)?.payload;
const rematchPlayers = restarted?.players || [];
assert.equal(new Set(rematchPlayers.map(p => p.x + ',' + p.y)).size, rematchPlayers.length,
  'a rematch must restore distinct player spawn points');
assert.ok(rematchPlayers.every(p => isWalkablePath({ x: p.x, y: p.y }, { x: p.x, y: p.y })),
  'all rematch spawn points must remain walkable');
assert.deepEqual({ x: rematchPlayers[0].x, y: rematchPlayers[0].y }, { x: 0, y: -22 },
  'the host must retain the central spawn on rematch');
const rematchP1 = rematchPlayers.find(p => p.id === 'p1');
assert.deepEqual({ x: room.get('p1').x, y: room.get('p1').y },
  { x: rematchP1.x, y: rematchP1.y },
  'room positions must be reset to the correct distinct spawn before the next match');

// Solo QA mode must retain the meeting flow so the host can test it alone.
const soloCode = 'SOLO01';
const soloSocket = {
  id: 'solo', data: { roomCode: soloCode }, handlers: new Map(), outbound: [],
  on(event, handler) {
    const list = this.handlers.get(event) || [];
    list.push(handler);
    this.handlers.set(event, list);
  },
  emit(event, payload) { this.outbound.push({ event, payload }); },
  trigger(event, ...args) {
    for (const handler of this.handlers.get(event) || []) handler(...args);
  }
};
const soloRoom = new Map([['solo', { id: 'solo', name: 'SoloQA', color: 1, x: 0, y: -22 }]]);
soloRoom.maxPlayers = 1;
const soloIo = { to(target) { return { emit(event, payload) {
  if (target === soloCode || target === 'solo') soloSocket.emit(event, payload);
}}; }};
const soloGame = createGameSystem(soloIo, new Map([[soloCode, soloRoom]]));
soloGame.attach(soloSocket);
soloSocket.trigger('startTestGame');
assert.ok(soloSocket.outbound.some(x => x.event === 'gameStarted' && x.payload?.testMode),
  'the host must be able to start a one-player QA match');
soloSocket.trigger('callMeeting');
assert.ok(soloSocket.outbound.some(x => x.event === 'meetingStarted'),
  'meeting control must work in the one-player QA match');
soloSocket.trigger('castVote', 'skip');
assert.ok(soloSocket.outbound.some(x => x.event === 'meetingEnded'),
  'a one-player QA meeting must finish after the only player votes');

console.log('PASS: anti-teleport, movement, vent restrictions/ejection, room sync, rematch spawn reset, solo QA meeting');
