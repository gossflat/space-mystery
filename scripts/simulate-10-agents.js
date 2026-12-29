#!/usr/bin/env node
'use strict';

// 10-client multiplayer stress simulation for Space Mystery.
// Run against a dedicated test server: npm run test:agents
const { io } = require('socket.io-client');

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
        connected: true
      });
    });
    socket.once('connect_error', err => {
      clearTimeout(timer);
      reject(new Error('Agent ' + index + ' connection failed: ' + err.message));
    });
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
    shared.lastState = state;
    shared.stateUpdates++;
  });
  s.on('gameError', message => {
    agent.errors.push(String(message));
    shared.rejectedActions++;
    if (message === 'Подойди ближе к терминалу') shared.proximityChecks.task = true;
    if (message === 'Подойди ближе к игроку') shared.proximityChecks.kill = true;
    if (message === 'Подойди к месту саботажа') shared.proximityChecks.sabotageFix = true;
    if (message === 'Подойди к телу') shared.proximityChecks.bodyReport = true;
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
    stateUpdates: 0, rejectedActions: 0, endings: 0,
    disconnects: [], gameEnded: null, lastState: null, meetingCycles: 0,
    proximityChecks: { task: false, kill: false, sabotageFix: false, bodyReport: false }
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
  return { agents, shared, code, initialState };
}

function move(agent, x, y) {
  if (!agent.connected) return;
  agent.socket.emit('move', { x, y });
  count(agent, 'move');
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
    if (now >= nextMoveAt && state.phase === 'playing') {
      const [x, y] = PATROL[patrolIndex++ % PATROL.length];
      move(agent, x + (Math.random() - .5) * 0.8, y + (Math.random() - .5) * 0.8);
      nextMoveAt = now + 350 + random(450);
    }

    if (now >= nextActionAt && state.phase === 'playing') {
      nextActionAt = now + 900 + random(1300);

      if (agent.role === 'crew') {
        const task = agent.tasks.find(t => !agent.completed.has(t.id));
        if (task) {
          const target = TASKS.find(t => t.id === task.id);
          if (target) {
            move(agent, target.x, target.y);
            agent.completed.add(task.id);
            agent.socket.emit('completeTask', task.id);
            count(agent, 'taskAttempt');
          }
        }
        if (state.sabotage) {
          const type = state.sabotage.type;
          const spot = {
            reactor: [-36, -4], lights: [-36, 12],
            oxygen: [-16, -17], communications: [22, 10]
          }[type];
          if (spot) {
            move(agent, spot[0], spot[1]);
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
          move(agent, vent.x, vent.y);
          agent.socket.emit('useVent', vent.id);
          count(agent, 'ventAttempt');
          setTimeout(() => {
            if (agent.connected) {
              agent.socket.emit('leaveVent');
              count(agent, 'leaveVentAttempt');
            }
          }, 700);
        }
        if (!agent.killSent) {
          const target = state.players?.find(p => p.alive && p.id !== agent.socket.id && shared.agents.some(a => a.socket.id === p.id && a.role === 'crew'));
          if (target) {
            move(agent, target.x, target.y);
            agent.socket.emit('eliminatePlayer', target.id);
            agent.killSent = true;
            count(agent, 'killAttempt');
          }
        }
      }

      if (!agent.meetingCalled && agent.index === 0) {
        agent.meetingCalled = true;
        move(agent, 0, -25);
        agent.socket.emit('callMeeting');
        count(agent, 'meetingCallAttempt');
      }

      const body = state.bodies?.find(b => !agent.reportSent.has(b.id));
      if (body && agent.role === 'crew') {
        agent.reportSent.add(body.id);
        move(agent, body.x, body.y);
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
  // Malformed IDs must be rejected.
  const host = agents[0];
  host.socket.emit('completeTask', '__invalid_task__');
  host.socket.emit('sabotage', '__invalid_sabotage__');
  host.socket.emit('useVent', '__invalid_vent__');
  host.socket.emit('reportBody', '__missing_body__');
  count(host, 'invalidInputBatch');

  const crew = agents.filter(a => a.role === 'crew');
  const impostor = agents.find(a => a.role === 'impostor');
  if (!crew.length || !impostor) throw new Error('Role assignment did not produce crew and impostor');

  // A task must not be completable from the cafeteria spawn point.
  const taskOwner = crew[0];
  const farTask = taskOwner.tasks
    .map(t => TASKS.find(x => x.id === t.id))
    .filter(Boolean)
    .sort((a, b) => Math.hypot(b.x, b.y + 22) - Math.hypot(a.x, a.y + 22))[0];
  if (farTask) {
    taskOwner.socket.emit('completeTask', farTask.id);
    count(taskOwner, 'farTaskAttempt');
    await sleep(120);
  }

  // A distant kill must fail; the same kill at contact distance should create a body.
  const target = crew.find(a => a !== taskOwner) || taskOwner;
  const targetState = initialState.players.find(p => p.id === target.socket.id);
  move(impostor, 30, 30);
  impostor.socket.emit('eliminatePlayer', target.socket.id);
  count(impostor, 'farKillAttempt');
  await sleep(120);
  move(impostor, targetState?.x ?? 0, targetState?.y ?? -22);
  impostor.socket.emit('eliminatePlayer', target.socket.id);
  impostor.killSent = true;
  count(impostor, 'nearKillSetupAttempt');
  await sleep(160);

  // Sabotage repair must require proximity to the actual repair point.
  impostor.socket.emit('sabotage', 'reactor');
  impostor.sabotageSent = true;
  count(impostor, 'sabotageSetupAttempt');
  await sleep(160);
  const reporter = crew.find(a => a !== target) || taskOwner;
  move(reporter, 30, 30);
  reporter.socket.emit('fixSabotage', 'reactor');
  count(reporter, 'farSabotageFixAttempt');
  await sleep(120);

  // A distant body report must fail before the valid nearby report.
  reporter.socket.emit('reportBody', target.socket.id);
  count(reporter, 'farBodyReportAttempt');
  await sleep(120);

  // Body reporting must also require proximity; then report it from beside the body.
  move(reporter, targetState?.x ?? 0, targetState?.y ?? -22);
  reporter.socket.emit('reportBody', target.socket.id);
  reporter.reportSent.add(target.socket.id);
  count(reporter, 'nearBodyReportSetupAttempt');
  await sleep(160);
}

async function runRound(round) {
  const { agents, shared, code, initialState } = await setupRound(round);
  const startedAt = Date.now();
  const endAt = startedAt + DURATION_MS;

  await runInvalidChecks(agents, shared, initialState);
  const runners = agents.map(agent => runAgent(agent, shared, endAt));
  await Promise.all(runners);
  await sleep(500);

  const finalState = shared.lastState || initialState;
  const summary = {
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
    gameEndEvents: shared.endings,
    meetingCycles: shared.meetingCycles,
    proximityChecks: shared.proximityChecks,
    proximityChecksPassed: Object.values(shared.proximityChecks).every(Boolean),
    gameEnd: shared.gameEnded,
    disconnects: shared.disconnects,
    agentActions: agents.map(a => ({
      name: a.name, role: a.role || 'unknown',
      actions: a.actions, serverRejections: a.errors.slice(0, 12)
    }))
  };

  agents.forEach(a => a.socket.disconnect());
  await sleep(250);
  return summary;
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
      failedProximityChecks: reports.reduce((n, r) => n + (r.proximityChecksPassed === false ? 1 : 0), 0)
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
  if (output.totals.failedRounds > 0 || output.totals.failedProximityChecks > 0) process.exitCode = 1;
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
