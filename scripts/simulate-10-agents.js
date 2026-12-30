#!/usr/bin/env node
'use strict';

// 10-client multiplayer stress simulation for Space Mystery.
// Run against a dedicated test server: npm run test:agents
const { io } = require('socket.io-client');
const { findGridPath, isWalkablePath } = require('../shared/map-geometry.cjs');

const URL = process.env.GAME_URL || process.env.SERVER_URL || 'http://127.0.0.1:3000';
const AGENT_COUNT = 10;
const ROUNDS = Math.max(1, Number(process.env.ROUNDS) || 3);
const DURATION_MS = Math.max(8000, Number(process.env.DURATION_MS) || 25000);
const CONNECT_TIMEOUT_MS = 10000;

const TASKS = [
  { id: 'wires', x: -36, y: 12 }, { id: 'reactor', x: -36, y: -4 },
  { id: 'engine_lower', x: -27, y: 25 }, { id: 'engine_upper', x: -27, y: -24.5 },
  { id: 'medbay', x: -16, y: -17 }, { id: 'card', x: -7.5, y: 1 },
  { id: 'cargo', x: 0, y: 14 }, { id: 'navigation', x: 23, y: -4 },
  { id: 'weapons', x: 16, y: -24 }, { id: 'shields', x: 17, y: 23 },
  { id: 'comms', x: 22, y: 10 }, { id: 'cafeteria', x: 0, y: -29 }
];
const VENTS = [
  { id: 'medbay', x: -16, y: -20 }, { id: 'electrical', x: -34, y: 15 },
  { id: 'security', x: -22.5, y: 0.5 }, { id: 'reactor', x: -33.5, y: -9 },
  { id: 'admin', x: -11, y: 3.5 }, { id: 'nav', x: 20, y: -8 },
  { id: 'shields', x: 14, y: 26 }
];
const TASK_APPROACH = {
  reactor: { x: -32, y: -4 },
  card: { x: -7.5, y: -1.5 },
  cafeteria: { x: 0, y: -26.5 }
};
const SABOTAGE_APPROACH = {
  reactor: { x: -32, y: -4 },
  lights: { x: -36, y: 12 },
  oxygen: { x: -16, y: -17 },
  communications: { x: 22, y: 10 }
};
const VENT_APPROACH = {
  reactor: { x: -32.5, y: -11.5 },
  nav: { x: 19, y: -5.5 }
};
const SABOTAGES = ['reactor', 'lights', 'oxygen', 'communications'];
const PATROL = [
  [0, -27], [0, -19], [-16, -19], [-29, -19], [0, -6], [0, 2],
  [-12, 2], [0, 12], [-29, 15], [-39, 5.5], [-39, -6],
  [-19, -8], [25, -4], [20, 8], [18, 23], [27, 14]
];

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const random = max => Math.floor(Math.random() * max);
const pick = arr => arr[random(arr.length)];

function waitFor(socket, event, timeout = 10000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error('Timeout waiting for ' + event));
    }, timeout);
    const handler = (...args) => {
      clearTimeout(timer);
      resolve(args);
    };
    socket.once(event, handler);
  });
}

function connectAgent(index, round) {
  return new Promise((resolve, reject) => {
    const socket = io(URL, {
      transports: ['websocket', 'polling'],
      reconnection: false,
      timeout: CONNECT_TIMEOUT_MS,
      forceNew: true
    });
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error('Agent ' + index + ' connection timeout'));
    }, CONNECT_TIMEOUT_MS);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve({
        index, name: 'QA-' + round + '-' + String(index + 1).padStart(2, '0'),
        socket, role: null, tasks: [], state: null, errors: [],
        actions: {}, completed: new Set(), meetingVoted: false,
        sabotageSent: false, killSent: false, ventSent: false,
        reportSent: new Set(), meetingCalled: false, lastMove: 0,
        connected: true, movementPending: false, simPosition: { x: 0, y: -22 }, moveTarget: null, moveRoute: [], moveRouteIndex: 0, lastStepAt: 0
      });
    });
    socket.once('connect_error', err => {
      clearTimeout(timer);
      reject(new Error('Agent ' + index + ' connection failed: ' + err.message));
    });
  });
}

function expectEvent(socket, event, trigger, timeout = 2500) {
  const pending = waitFor(socket, event, timeout);
  trigger();
  return pending;
}

function expectError(agent, event, payload, expected, timeout = 2500) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      agent.socket.off('gameError', handler);
      reject(new Error(agent.name + ' expected server rejection: ' + expected));
    }, timeout);
    const handler = message => {
      if (message !== expected) return;
      clearTimeout(timer);
      agent.socket.off('gameError', handler);
      resolve(message);
    };
    agent.socket.on('gameError', handler);
    agent.socket.emit(event, payload);
  });
}

function count(agent, action) {
  agent.actions[action] = (agent.actions[action] || 0) + 1;
}

function bindEvents(agent, shared) {
  const s = agent.socket;
  s.on('roleAssigned', data => {
    agent.role = data.role;
    agent.tasks = Array.isArray(data.tasks) ? data.tasks : [];
  });
  s.on('gameState', state => {
    agent.state = state;
    const self = state.players?.find(p => p.id === agent.socket.id);
    if (self && !agent.moveTarget) agent.simPosition = { x: self.x, y: self.y };
    shared.lastState = state;
    shared.stateUpdates++;
  });
  // Track accepted movement broadcasts as the authoritative live coordinates.
  s.on('playerMoved', data => {
    if (data?.id && Number.isFinite(Number(data.x)) && Number.isFinite(Number(data.y))) {
      shared.lastAcceptedPositions[data.id] = { x: Number(data.x), y: Number(data.y) };
    }
  });
  s.on('positionAccepted', position => {
    if (Number.isFinite(Number(position?.x)) && Number.isFinite(Number(position?.y))) {
      agent.simPosition = { x: Number(position.x), y: Number(position.y) };
      agent.movementPending = false;
    }
  });
  s.on('movementRejected', position => {
    if (Number.isFinite(Number(position?.x)) && Number.isFinite(Number(position?.y))) {
      agent.simPosition = { x: Number(position.x), y: Number(position.y) };
      agent.moveTarget = null;
      agent.moveRoute = [];
      agent.movementPending = false;
    }
    shared.rejectedMovementRequests++;
    count(agent, 'movementRejected');
  });
  s.on('gameError', message => {
    agent.errors.push(String(message));
    shared.rejectedActions++;
    if (message === 'Подойди ближе к терминалу') shared.proximityChecks.task = true;
    if (message === 'Подойди ближе к игроку') shared.proximityChecks.kill = true;
    if (message === 'Подойди к месту саботажа') shared.proximityChecks.sabotageFix = true;
    if (message === 'Подойди к телу') shared.proximityChecks.bodyReport = true;
  });
  s.on('ventMoved', data => {
    agent.isInVent = Boolean(data?.inVent);
    const vent = VENTS.find(v => v.id === data?.ventId);
    if (vent) agent.simPosition = { x: vent.x, y: vent.y };
  });
  s.on('taskCompleted', () => count(agent, 'taskCompleted'));
  s.on('playerEliminated', () => count(agent, 'sawElimination'));
  s.on('sabotageStarted', () => count(agent, 'sawSabotage'));
  s.on('sabotageFixed', () => count(agent, 'sawSabotageFixed'));
  s.on('meetingStarted', () => {
    if (agent.index === 0) shared.meetingCycles++;
    count(agent, 'sawMeeting');
    agent.meetingVoted = false;
  });
  s.on('meetingEnded', () => count(agent, 'sawMeetingEnd'));
  s.on('gameEnded', result => {
    shared.gameEnded = result;
    shared.endings++;
  });
  s.on('disconnect', reason => {
    agent.connected = false;
    shared.disconnects.push({ agent: agent.name, reason });
  });
}

async function setupRound(round) {
  const shared = {
    stateUpdates: 0, rejectedActions: 0, rejectedMovementRequests: 0, endings: 0,
    disconnects: [], gameEnded: null, lastState: null, meetingCycles: 0,
    proximityChecks: { task: false, kill: false, sabotageFix: false, bodyReport: false },
    regressionChecks: {
      roomCapacity: false, nonHostStartBlocked: false, testLaunchRequiresSolo: false,
      crewCannotSabotage: false, crewCannotVent: false, crewCannotKill: false,
      impostorCannotTask: false, duplicateTaskBlocked: false, duplicateVoteBlocked: false,
      deadPlayerCannotVote: false, duplicateBodyReportBlocked: false,
      farVentBlocked: false, validVentWorks: false, validSabotageRepairWorks: false,
      movementRateLimited: false,
      spawnPositionsUnique: false, spawnPositionsWalkable: false,
      spawnPositionsSeparated: false, hostSpawnPreserved: false
    },
    securityFindings: { teleportPossible: false },
    lastAcceptedPositions: {}
  };
  const agents = await Promise.all(
    Array.from({ length: AGENT_COUNT }, (_, i) => connectAgent(i, round))
  );
  shared.agents = agents;
  agents.forEach(agent => bindEvents(agent, shared));

  const host = agents[0];
  const joined = waitFor(host.socket, 'roomJoined');
  host.socket.emit('createRoom', { name: host.name, isPublic: false, maxPlayers: 10 });
  const [roomData] = await joined;
  const code = roomData.code;

  for (const agent of agents.slice(1)) {
    const joinedAgent = waitFor(agent.socket, 'roomJoined');
    agent.socket.emit('joinRoom', { code, name: agent.name });
    await joinedAgent;
  }

  if (roomData.players?.length > 10) throw new Error('Room exceeded 10 players');

  const probe = await connectAgent(10, round);
  const fullRoomError = waitFor(probe.socket, 'roomError');
  probe.socket.emit('joinRoom', { code, name: 'QA-OVERFLOW' });
  const [fullRoomMessage] = await fullRoomError;
  shared.regressionChecks.roomCapacity = fullRoomMessage === 'Комната заполнена';
  probe.socket.disconnect();

  const nonHostStart = await expectError(agents[1], 'startGame', undefined,
    'Запустить матч может только создатель комнаты');
  shared.regressionChecks.nonHostStartBlocked = nonHostStart === 'Запустить матч может только создатель комнаты';

  const soloOnly = await expectError(host, 'startTestGame', undefined,
    'Тестовый запуск доступен только одному игроку');
  shared.regressionChecks.testLaunchRequiresSolo = soloOnly === 'Тестовый запуск доступен только одному игроку';

  const started = waitFor(host.socket, 'gameStarted');
  host.socket.emit('startGame');
  const [initialState] = await started;
  await sleep(400);
  const assignedRoles = agents.filter(agent => agent.role === 'crew' || agent.role === 'impostor').length;
  if (initialState?.players?.length !== AGENT_COUNT || assignedRoles !== AGENT_COUNT) {
    agents.forEach(agent => agent.socket.disconnect());
    throw new Error('Expected 10 joined players and 10 assigned roles; players=' +
      (initialState?.players?.length || 0) + ', roles=' + assignedRoles);
  }
  const spawnPlayers = initialState.players;
  shared.regressionChecks.spawnPositionsUnique =
    new Set(spawnPlayers.map(p => p.x + ',' + p.y)).size === AGENT_COUNT;
  shared.regressionChecks.spawnPositionsWalkable =
    spawnPlayers.every(p => isWalkablePath({ x: p.x, y: p.y }, { x: p.x, y: p.y }));
  shared.regressionChecks.spawnPositionsSeparated =
    spawnPlayers.every((p, i) => spawnPlayers.slice(i + 1).every(q =>
      Math.hypot(p.x - q.x, p.y - q.y) >= 1.0));
  const hostSpawn = spawnPlayers.find(p => p.id === host.socket.id);
  shared.regressionChecks.hostSpawnPreserved =
    Boolean(hostSpawn) && Math.abs(hostSpawn.x) < 0.001 && Math.abs(hostSpawn.y + 22) < 0.001;
  if (!shared.regressionChecks.spawnPositionsUnique ||
      !shared.regressionChecks.spawnPositionsWalkable ||
      !shared.regressionChecks.spawnPositionsSeparated ||
      !shared.regressionChecks.hostSpawnPreserved) {
    agents.forEach(agent => agent.socket.disconnect());
    throw new Error('Invalid 10-player spawn layout: ' + JSON.stringify(
      spawnPlayers.map(p => ({ id: p.id, x: p.x, y: p.y }))
    ));
  }
  return { agents, shared, code, initialState };
}

function moveStep(agent, x, y) {
  if (!agent.connected || agent.movementPending) return;
  agent.movementPending = true;
  agent.socket.emit('move', { x, y });
  count(agent, 'move');
}

async function moveTo(agent, x, y, endAt = Infinity) {
  if (!agent.connected || agent.isInVent) return;
  agent.moveTarget = null;
  agent.moveRoute = [];
  let pos = agent.simPosition || { x: 0, y: -22 };
  const target = { x: Number(x), y: Number(y) };
  const route = findGridPath(pos, target);
  if (!route) {
    agent.errors.push('No walkable route to ' + x + ',' + y);
    return;
  }
  for (const waypoint of route.slice(1)) {
    while (Date.now() < endAt && agent.connected && !agent.isInVent && (!agent.state || agent.state.phase === 'playing')) {
      const dx = waypoint.x - pos.x, dy = waypoint.y - pos.y;
      const distance = Math.hypot(dx, dy);
      if (distance <= 0.04) break;
      const step = Math.min(0.5, distance);
      const requested = { x: pos.x + dx / distance * step, y: pos.y + dy / distance * step };
      moveStep(agent, requested.x, requested.y);
      const ackDeadline = Date.now() + 1200;
      while (agent.movementPending && Date.now() < ackDeadline) await sleep(10);
      if (agent.movementPending) {
        agent.errors.push('Movement acknowledgement timeout');
        agent.movementPending = false;
        break;
      }
      pos = { x: agent.simPosition.x, y: agent.simPosition.y };
      if (Math.hypot(pos.x - requested.x, pos.y - requested.y) > 0.12) break;
      // Respect the server's 7.2 units/sec token bucket instead of flooding it.
      await sleep(100);
    }
    if (!agent.connected || agent.isInVent || (agent.state && agent.state.phase !== 'playing')) break;
    while (agent.movementPending && Date.now() < endAt) await sleep(20);
  }
  if (!agent.isInVent) agent.simPosition = pos;
}

function advanceMovement(agent) {
  if (!agent.connected || !agent.moveTarget || agent.movementPending || Date.now() - agent.lastStepAt < 100) return;
  const pos = agent.simPosition || { x: 0, y: -22 };
  const dx = agent.moveTarget.x - pos.x, dy = agent.moveTarget.y - pos.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= 0.08) {
    agent.moveRouteIndex++;
    agent.moveTarget = agent.moveRoute[agent.moveRouteIndex] || null;
    return;
  }
  const step = Math.min(0.5, distance);
  moveStep(agent, pos.x + dx / distance * step, pos.y + dy / distance * step);
  agent.lastStepAt = Date.now();
}

async function runAgent(agent, shared, endAt) {
  let patrolIndex = (agent.index * 3) % PATROL.length;
  let nextActionAt = Date.now() + 300 + random(900);
  let nextMoveAt = 0;

  while (Date.now() < endAt && agent.connected) {
    const state = agent.state || shared.lastState;
    const me = state?.players?.find(p => p.id === agent.socket.id);
    if (!state || !me || state.phase === 'ended' || !me.alive) {
      await sleep(180);
      continue;
    }

    const now = Date.now();
    if (now >= nextMoveAt && state.phase === 'playing' && !agent.moveTarget && !agent.isInVent) {
      const [x, y] = PATROL[patrolIndex++ % PATROL.length];
      const target = { x: x + (Math.random() - .5) * 0.8, y: y + (Math.random() - .5) * 0.8 };
      agent.moveRoute = findGridPath(agent.simPosition || { x: 0, y: -22 }, target) || [];
      agent.moveRouteIndex = 1;
      agent.moveTarget = agent.moveRoute[agent.moveRouteIndex] || null;
      nextMoveAt = now + 350 + random(450);
    }
    if (state.phase === 'playing' && !agent.isInVent) advanceMovement(agent);

    if (now >= nextActionAt && state.phase === 'playing') {
      nextActionAt = now + 900 + random(1300);

      if (agent.role === 'crew') {
        const task = agent.tasks.find(t => !agent.completed.has(t.id));
        if (task) {
          const target = TASKS.find(t => t.id === task.id);
          if (target) {
            const approach = TASK_APPROACH[task.id] || target;
            await moveTo(agent, approach.x, approach.y, endAt);
            agent.completed.add(task.id);
            agent.socket.emit('completeTask', task.id);
            count(agent, 'taskAttempt');
          }
        }
        if (state.sabotage) {
          const type = state.sabotage.type;
          const spot = SABOTAGE_APPROACH[type];
          if (spot) {
            await moveTo(agent, spot.x, spot.y, endAt);
            agent.socket.emit('fixSabotage', type);
            count(agent, 'sabotageFixAttempt');
          }
        }
      } else if (agent.role === 'impostor') {
        if (!agent.sabotageSent) {
          agent.sabotageSent = true;
          agent.socket.emit('sabotage', pick(SABOTAGES));
          count(agent, 'sabotageAttempt');
        }
        if (!agent.ventSent) {
          agent.ventSent = true;
          const vent = pick(VENTS);
          const approach = VENT_APPROACH[vent.id] || vent;
          await moveTo(agent, approach.x, approach.y, endAt);
          agent.socket.emit('useVent', vent.id);
          count(agent, 'ventAttempt');
          setTimeout(() => {
            if (agent.connected) {
              agent.socket.emit('leaveVent');
              count(agent, 'leaveVentAttempt');
            }
          }, 700);
        }
        if (!agent.killSent && !agent.isInVent) {
          const target = state.players?.find(p => p.alive && p.id !== agent.socket.id && shared.agents.some(a => a.socket.id === p.id && a.role === 'crew'));
          if (target) {
            await moveTo(agent, target.x, target.y, endAt);
            agent.socket.emit('eliminatePlayer', target.id);
            agent.killSent = true;
            count(agent, 'killAttempt');
          }
        }
      }

      if (!agent.meetingCalled && agent.index === 0) {
        agent.meetingCalled = true;
        await moveTo(agent, 0, -25, endAt);
        agent.socket.emit('callMeeting');
        count(agent, 'meetingCallAttempt');
      }

      const body = state.bodies?.find(b => !agent.reportSent.has(b.id));
      if (body && agent.role === 'crew') {
        agent.reportSent.add(body.id);
        await moveTo(agent, body.x, body.y, endAt);
        agent.socket.emit('reportBody', body.id);
        count(agent, 'bodyReportAttempt');
      }
    }

    if (state.phase === 'meeting' && !agent.meetingVoted && me.alive) {
      const candidates = state.players.filter(p => p.alive && p.id !== agent.socket.id);
      const target = candidates.length ? pick(candidates).id : 'skip';
      agent.socket.emit('castVote', target);
      agent.meetingVoted = true;
      count(agent, 'voteAttempt');
      if (Math.random() < 0.35) {
        agent.socket.emit('meetingMessage', pick([
          'Я проверял задания.',
          'Кто-нибудь видел подозрительное движение?',
          'Пропустим голосование.',
          'Я был в другом конце карты.'
        ]));
        count(agent, 'chatMessage');
      }
    }

    await sleep(120);
  }
}

async function runInvalidChecks(agents, shared, initialState) {
  const host = agents[0];
  const crew = agents.filter(a => a.role === 'crew');
  const impostors = agents.filter(a => a.role === 'impostor');
  const impostor = impostors[0];
  if (!crew.length || !impostor) throw new Error('Role assignment did not produce crew and impostor');

  // Reject malformed IDs and role-forbidden actions.
  host.socket.emit('completeTask', '__invalid_task__');
  host.socket.emit('sabotage', '__invalid_sabotage__');
  host.socket.emit('useVent', '__invalid_vent__');
  host.socket.emit('reportBody', '__missing_body__');
  count(host, 'invalidInputBatch');

  const crewSabotage = await expectError(crew[0], 'sabotage', 'lights', 'Саботаж доступен только предателю');
  shared.regressionChecks.crewCannotSabotage = crewSabotage === 'Саботаж доступен только предателю';
  const crewVent = await expectError(crew[0], 'useVent', 'medbay', 'Только предатель может использовать вентиляцию');
  shared.regressionChecks.crewCannotVent = crewVent === 'Только предатель может использовать вентиляцию';
  const crewKill = await expectError(crew[0], 'eliminatePlayer', impostor.socket.id, 'Только предатель может убивать');
  shared.regressionChecks.crewCannotKill = crewKill === 'Только предатель может убивать';
  const impostorTask = await expectError(impostor, 'completeTask', 'wires', 'Задания доступны только живому экипажу');
  shared.regressionChecks.impostorCannotTask = impostorTask === 'Задания доступны только живому экипажу';

  // Complete one assigned task correctly, then ensure it cannot be completed twice.
  const taskOwner = crew[0];
  const assignedTask = taskOwner.tasks.map(t => TASKS.find(x => x.id === t.id))
    .filter(Boolean)
    .sort((a, b) => Math.hypot(b.x, b.y + 22) - Math.hypot(a.x, a.y + 22))[0];
  if (!assignedTask) throw new Error('Crew agent has no known assigned task');
  await moveTo(taskOwner, 0, -22);
  await sleep(100);
  const farTask = await expectError(taskOwner, 'completeTask', assignedTask.id, 'Подойди ближе к терминалу');
  shared.proximityChecks.task = farTask === 'Подойди ближе к терминалу';
  const taskApproach = TASK_APPROACH[assignedTask.id] || assignedTask;
  await moveTo(taskOwner, taskApproach.x, taskApproach.y);
  await sleep(100);
  await expectEvent(taskOwner.socket, 'taskCompleted',
    () => taskOwner.socket.emit('completeTask', assignedTask.id));
  const duplicateTask = await expectError(taskOwner, 'completeTask', assignedTask.id, 'Задание уже выполнено');
  shared.regressionChecks.duplicateTaskBlocked = duplicateTask === 'Задание уже выполнено';
  taskOwner.completed.add(assignedTask.id);

  // A far-away vent request must fail; a nearby request must work.
  await moveTo(impostor, 0, -22);
  const farVent = await expectError(impostor, 'useVent', 'medbay', 'Подойди ближе к люку');
  shared.regressionChecks.farVentBlocked = farVent === 'Подойди ближе к люку';
  const vent = VENTS[0];
  await moveTo(impostor, vent.x, vent.y);
  await expectEvent(impostor.socket, 'ventMoved',
    () => impostor.socket.emit('useVent', vent.id));
  shared.regressionChecks.validVentWorks = true;
  impostor.socket.emit('leaveVent');
  await sleep(100);

  // A distant kill must fail; then eliminate one crew player at contact distance.
  const target = crew.find(a => a !== taskOwner) || taskOwner;
  const targetState = initialState.players.find(p => p.id === target.socket.id);
  // Stay inside the Cafeteria floor while remaining safely outside kill range.
  // x=10 is a void strip beside the 2-unit corridor, so pathfinding correctly rejects it.
  await moveTo(impostor, -8.5, -22);
  const farKill = await expectError(impostor, 'eliminatePlayer', target.socket.id, 'Подойди ближе к игроку');
  shared.proximityChecks.kill = farKill === 'Подойди ближе к игроку';
  await moveTo(impostor, targetState?.x ?? 0, targetState?.y ?? -22);
  await expectEvent(impostor.socket, 'playerEliminated',
    () => impostor.socket.emit('eliminatePlayer', target.socket.id));
  impostor.killSent = true;
  count(impostor, 'killAttempt');

  // Dead players cannot vote, even after a meeting is opened.
  await moveTo(host, 0, -25);
  await expectEvent(host.socket, 'meetingStarted',
    () => host.socket.emit('callMeeting'));
  const deadVote = await expectError(target, 'castVote', 'skip', 'Сейчас нельзя голосовать');
  shared.regressionChecks.deadPlayerCannotVote = deadVote === 'Сейчас нельзя голосовать';

  // Duplicate votes must be rejected; then finish the vote with all living clients.
  const voters = agents.filter(a => a !== target);
  const firstVoter = voters[0];
  firstVoter.socket.emit('castVote', 'skip');
  await sleep(100);
  const duplicateVote = await expectError(firstVoter, 'castVote', 'skip', 'Ты уже проголосовал');
  shared.regressionChecks.duplicateVoteBlocked = duplicateVote === 'Ты уже проголосовал';
  const meetingEnded = waitFor(host.socket, 'meetingEnded');
  for (const voter of voters.slice(1)) voter.socket.emit('castVote', 'skip');
  await meetingEnded;
  await sleep(100);

  // Start sabotage, reject a distant repair, then confirm a nearby repair succeeds.
  const sabotageStarted = waitFor(host.socket, 'sabotageStarted');
  impostor.socket.emit('sabotage', 'reactor');
  await sabotageStarted;
  const reporter = crew.find(a => a !== target) || taskOwner;
  await moveTo(reporter, 8, -22);
  const farFix = await expectError(reporter, 'fixSabotage', 'reactor', 'Подойди к месту саботажа');
  shared.proximityChecks.sabotageFix = farFix === 'Подойди к месту саботажа';
  await moveTo(reporter, -32, -4);
  await expectEvent(host.socket, 'sabotageFixed',
    () => reporter.socket.emit('fixSabotage', 'reactor'));
  shared.regressionChecks.validSabotageRepairWorks = true;

  // Body reporting must be local and one-time only. Stay at the valid reactor
  // repair position for the distant-report check; the old (5, -22) point is
  // inside a cafeteria table's collision footprint.
  const farReport = await expectError(reporter, 'reportBody', target.socket.id, 'Подойди к телу');
  shared.proximityChecks.bodyReport = farReport === 'Подойди к телу';

  await moveTo(reporter, targetState?.x ?? 0, targetState?.y ?? -22);
  await expectEvent(reporter.socket, 'meetingStarted',
    () => reporter.socket.emit('reportBody', target.socket.id));
  const reportVoters = agents.filter(a => a !== target);
  const reportMeetingEnded = waitFor(host.socket, 'meetingEnded');
  for (const voter of reportVoters) {
    voter.socket.emit('castVote', 'skip');
    voter.meetingVoted = true;
  }
  await reportMeetingEnded;
  const duplicateReport = await expectError(reporter, 'reportBody', target.socket.id, 'Об этом теле уже сообщили');
  shared.regressionChecks.duplicateBodyReportBlocked = duplicateReport === 'Об этом теле уже сообщили';

  // A teleport-sized request must be rejected and never broadcast.
  const observer = agents.find(a => a !== host && a !== target);
  const beforeMove = shared.lastAcceptedPositions[host.socket.id] ||
    shared.lastState?.players?.find(p => p.id === host.socket.id);
  if (!beforeMove) throw new Error('Missing authoritative host position before teleport test');
  const expectedPosition = { x: Number(beforeMove.x), y: Number(beforeMove.y) };
  let teleportBroadcast = false;
  const onMoved = data => {
    if (data.id === host.socket.id) teleportBroadcast = true;
  };
  observer.socket.on('playerMoved', onMoved);
  const rejectedMove = waitFor(host.socket, 'movementRejected', 2500);
  host.socket.emit('move', { x: 8, y: -25 });
  const [serverPosition] = await rejectedMove;
  await sleep(100);
  observer.socket.off('playerMoved', onMoved);
  const validServerPosition = Number.isFinite(Number(serverPosition?.x)) &&
    Number.isFinite(Number(serverPosition?.y));
  shared.regressionChecks.movementRateLimited = !teleportBroadcast && validServerPosition;
  shared.regressionChecks.movementStatePreserved = validServerPosition &&
    Math.abs(Number(serverPosition.x) - expectedPosition.x) < 0.001 &&
    Math.abs(Number(serverPosition.y) - expectedPosition.y) < 0.001;
  shared.movementAudit = {
    expectedPosition,
    serverPosition: validServerPosition ? { x: Number(serverPosition.x), y: Number(serverPosition.y) } : null,
    teleportBroadcast
  };
  shared.securityFindings.teleportPossible =
    teleportBroadcast || !shared.regressionChecks.movementRateLimited ||
    !shared.regressionChecks.movementStatePreserved;
}

async function runRound(round) {
  const { agents, shared, code, initialState } = await setupRound(round);
  try {
    const startedAt = Date.now();
    const endAt = startedAt + DURATION_MS;

    await runInvalidChecks(agents, shared, initialState);
    const runners = agents.map(agent => runAgent(agent, shared, endAt));
    await Promise.all(runners);
    await sleep(500);

    const finalState = shared.lastState || initialState;
    return {
      round,
      room: code,
      connectedAgents: agents.filter(a => a.connected).length,
      joinedAgents: agents.length,
      roles: agents.reduce((acc, a) => {
        const role = a.role || 'unknown';
        acc[role] = (acc[role] || 0) + 1;
        return acc;
      }, {}),
      phaseAtEnd: finalState?.phase || 'unknown',
      playersAtEnd: finalState?.players?.length || 0,
      aliveAtEnd: finalState?.players?.filter(p => p.alive).length || 0,
      stateUpdates: shared.stateUpdates,
      rejectedActions: shared.rejectedActions,
      rejectedMovementRequests: shared.rejectedMovementRequests,
      gameEndEvents: shared.endings,
      meetingCycles: shared.meetingCycles,
      proximityChecks: shared.proximityChecks,
      proximityChecksPassed: Object.values(shared.proximityChecks).every(Boolean),
      regressionChecks: shared.regressionChecks,
      securityFindings: shared.securityFindings,
      movementAudit: shared.movementAudit || null,
      regressionChecksPassed: Object.values(shared.regressionChecks).every(Boolean),
      gameEnd: shared.gameEnded,
      disconnects: shared.disconnects,
      agentActions: agents.map(a => ({
        name: a.name, role: a.role || 'unknown',
        actions: a.actions, serverRejections: a.errors.slice(0, 12)
      }))
    };
  } finally {
    agents.forEach(agent => agent.socket.disconnect());
    await sleep(250);
  }
}

(async () => {
  const reports = [];
  console.log('SPACE MYSTERY — 10-AGENT SIMULATION');
  console.log('Server:', URL, '| rounds:', ROUNDS, '| duration:', DURATION_MS + 'ms');
  for (let round = 1; round <= ROUNDS; round++) {
    console.log('Starting round', round + '/' + ROUNDS);
    try {
      const report = await runRound(round);
      reports.push(report);
      console.log('Round', round, 'finished:', report.connectedAgents + '/10 connected,',
        report.stateUpdates, 'state updates,', report.rejectedActions, 'server rejections.');
    } catch (error) {
      reports.push({ round, fatalError: error.message });
      console.error('Round', round, 'failed:', error.message);
    }
  }

  const output = {
    game: 'Space Mystery',
    test: '10 autonomous Socket.IO clients',
    server: URL,
    timestamp: new Date().toISOString(),
    configuration: { agentsPerRound: AGENT_COUNT, rounds: ROUNDS, durationMs: DURATION_MS },
    rounds: reports,
    totals: {
      completedRounds: reports.filter(r => !r.fatalError).length,
      failedRounds: reports.filter(r => r.fatalError).length,
      stateUpdates: reports.reduce((n, r) => n + (r.stateUpdates || 0), 0),
      rejectedActions: reports.reduce((n, r) => n + (r.rejectedActions || 0), 0),
      failedProximityChecks: reports.reduce((n, r) => n + (r.proximityChecksPassed === false ? 1 : 0), 0),
      failedRegressionRounds: reports.reduce((n, r) => n + (r.regressionChecksPassed === false ? 1 : 0), 0),
      teleportVulnerabilityRounds: reports.reduce((n, r) => n + (r.securityFindings?.teleportPossible ? 1 : 0), 0)
    }
  };
  const fs = require('fs');
  const path = require('path');
  const outDir = path.join(process.cwd(), 'test-results');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, '10-agent-report-' + Date.now() + '.json');
  fs.writeFileSync(outFile, JSON.stringify(output, null, 2));
  console.log('Report saved:', outFile);
  console.log(JSON.stringify(output, null, 2));
  if (output.totals.failedRounds > 0 || output.totals.failedProximityChecks > 0 ||
      output.totals.failedRegressionRounds > 0) process.exitCode = 1;
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
