const TASKS = [
  { id: 'wires', name: 'Починить проводку', room: 'Электрика', x: -36, y: 12 },
  { id: 'reactor', name: 'Запустить реактор', room: 'Реактор', x: -36, y: -4 },
  { id: 'engine_lower', name: 'Запустить нижний двигатель', room: 'Нижний двигатель', x: -27, y: 25 },
  { id: 'engine_upper', name: 'Запустить верхний двигатель', room: 'Верхний двигатель', x: -27, y: -24.5 },
  { id: 'medbay', name: 'Пройти сканирование', room: 'Медблок', x: -16, y: -17 },
  { id: 'card', name: 'Провести карту', room: 'Администрация', x: -7.5, y: 1 },
  { id: 'cargo', name: 'Разложить припасы', room: 'Склад', x: 0, y: 14 },
  { id: 'navigation', name: 'Настроить навигацию', room: 'Навигация', x: 23, y: -4 },
  { id: 'weapons', name: 'Проверить оружейную', room: 'Оружейная', x: 16, y: -24 },
  { id: 'shields', name: 'Включить щиты', room: 'Щиты', x: 17, y: 23 },
  { id: 'comms', name: 'Настроить связь', room: 'Связь', x: 22, y: 10 },
  { id: 'cafeteria', name: 'Пополнить запасы еды', room: 'Кафетерий', x: 0, y: -29 }
];

const SPAWN_POINTS = [
  { x: 0, y: -22 },
  { x: -2.2, y: -19.8 },
  { x: 2.2, y: -19.8 },
  { x: -5.6, y: -19.8 },
  { x: 5.6, y: -19.8 },
  { x: -7.2, y: -23.5 },
  { x: 7.2, y: -23.5 },
  { x: -7.2, y: -28.5 },
  { x: 7.2, y: -28.5 },
  { x: 0, y: -19.2 }
];

const { isWalkablePath } = require('../shared/map-geometry.cjs');

const VENTS = [{"id":"medbay","x":-16,"y":-20,"to":"electrical"},{"id":"electrical","x":-34,"y":15,"to":"security"},{"id":"security","x":-22.5,"y":0.5,"to":"medbay"},{"id":"reactor","x":-33.5,"y":-9,"to":"admin"},{"id":"admin","x":-11,"y":3.5,"to":"reactor"},{"id":"nav","x":20,"y":-8,"to":"shields"},{"id":"shields","x":14,"y":26,"to":"nav"}];
const SABOTAGE = {
  reactor: { x: -36, y: -4 },
  lights: { x: -36, y: 12 },
  oxygen: { x: -16, y: -17 },
  communications: { x: 22, y: 10 }
};

const SABOTAGES = {
  reactor: { x: 1350, y: 350 },
  lights: { x: 900, y: 900 },
  oxygen: { x: 450, y: 350 },
  communications: { x: 1350, y: 1300 }
};

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function shuffled(array) {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function createGameSystem(io, rooms, onRoomStateChange = () => {}) {
  const matches = new Map();

  function error(socket, message) {
    socket.emit('gameError', message);
  }

  function publicState(match) {
    return {
      started: match.started,
      phase: match.phase,
      testMode: Boolean(match.testMode),
      players: [...match.players.values()].map(p => ({
        id: p.id,
        name: p.name,
        color: p.color,
        alive: p.alive,
        connected: p.connected !== false,
        inVent: Boolean(p.inVent),
        x: p.x,
        y: p.y
      })),
      completedTasks: match.completedTasks,
      totalTasks: match.totalTasks,
      sabotage: match.sabotage ? {
        type: match.sabotage.type,
        deadline: match.sabotage.deadline
      } : null,
      bodies: [...match.bodies.entries()].map(([id, body]) => ({
        id, x: body.x, y: body.y
      })),
      meeting: match.meeting ? {
        callerId: match.meeting.callerId,
        bodyId: match.meeting.bodyId,
        votes: match.meeting.votes.size,
        total: [...match.players.values()].filter(p => p.alive && p.connected !== false).length
      } : null
    };
  }

  function broadcast(code, match) {
    io.to(code).emit('gameState', publicState(match));
  }

  function endGame(code, match, winner, reason) {
    if (match.phase === 'ended') return;
    match.phase = 'ended';
    match.started = false;
    match.result = { winner, reason };
    for (const p of match.players.values()) {
      if (p.inVent) {
        p.inVent = false;
        p.ventId = null;
        syncRoomPosition(code, p);
        io.to(code).emit('ventMoved', { id: p.id, ventId: null, inVent: false, x: p.x, y: p.y });
      }
    }
    clearTimeout(match.sabotageTimer);
    if (match.botTimer) { clearInterval(match.botTimer); match.botTimer = null; }
    io.to(code).emit('gameEnded', { winner, reason });
    broadcast(code, match);
    try { onRoomStateChange(); } catch {}
  }

  function checkWin(code, match) {
    if (match.phase === 'ended' || match.testMode) return;

    const alive = [...match.players.values()].filter(p => p.alive);
    const impostors = alive.filter(p => p.role === 'impostor').length;
    const crew = alive.length - impostors;

    if (impostors === 0) {
      endGame(code, match, 'crew', 'Все предатели устранены');
      return;
    }

    if (impostors >= crew) {
      endGame(code, match, 'impostor', 'Предатели получили преимущество');
      return;
    }

    if (match.totalTasks > 0 && match.completedTasks >= match.totalTasks) {
      endGame(code, match, 'crew', 'Все задания выполнены');
    }
  }

  function syncRoomPosition(code, player) {
    const roomPlayer = rooms.get(code)?.get(player.id);
    if (roomPlayer) {
      roomPlayer.x = player.x;
      roomPlayer.y = player.y;
    }
  }

  function context(socket) {
    const code = socket.data.roomCode;
    const match = matches.get(code);
    const player = match?.players.get(socket.id);
    if (!match || !player || !match.started) return null;
    return { code, match, player };
  }

  function startMatch(socket, testMode = false) {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room) return error(socket, 'Ты не находишься в комнате');
    const old = matches.get(code);
    if (old && old.phase !== 'ended') return error(socket, 'Матч уже запущен');
    const players = [...room.values()];
    const maxPlayers = Number(room.maxPlayers) || 10;
    if (testMode ? players.length !== 1 : players.length < 4) return error(socket, testMode ? 'Тестовый запуск доступен только одному игроку' : 'Для начала матча нужно минимум 4 игрока');
    if (players.length > maxPlayers) return error(socket, 'Превышен лимит игроков');
    if (players[0].id !== socket.id) return error(socket, 'Запустить матч может только создатель комнаты');

    const impostorCount = players.length >= 7 ? 2 : 1;
    const impostorIds = new Set(testMode ? [] : shuffled(players).slice(0, impostorCount).map(p => p.id));
    const match = {
      started: true, phase: 'playing', testMode, players: new Map(),
      completedTasks: 0, totalTasks: 0,
      sabotage: null, sabotageTimer: null, meeting: null,
      bodies: new Map(), reportedBodies: new Set(), lastSabotage: 0, lastMeeting: 0, botTimer: null
    };
    for (const [index, p] of players.entries()) {
      const role = impostorIds.has(p.id) ? 'impostor' : 'crew';
      const tasks = role === 'crew' ? shuffled(TASKS).slice(0, 5) : [];
      // Give each player a clear, walkable Cafeteria spawn instead of stacking
      // all 4–10 character models at the same coordinates on match start.
      // The first room member (host) keeps the familiar central spawn.
      const spawn = SPAWN_POINTS[index % SPAWN_POINTS.length];
      const sx = spawn.x;
      const sy = spawn.y;
      p.x = sx;
      p.y = sy;
      const player = {
        id: p.id, name: p.name, color: p.color, role, alive: true, connected: true, inVent: false,
        tasks: tasks.map(t => t.id), completed: new Set(),
        x: sx, y: sy, lastKill: 0, botTarget: null, ventId: null,
        moveBudget: 1.1, lastMoveAt: Date.now()
      };
      match.players.set(p.id, player);
      match.totalTasks += tasks.length;
      io.to(p.id).emit('roleAssigned', { role, tasks: tasks.map(t => ({ ...t })) });
    }
    matches.set(code, match);
    io.to(code).emit('gameStarted', publicState(match));
    broadcast(code, match);
  }

function completeTask(socket, taskId) {
    const ctx = context(socket);
    if (!ctx) return error(socket, 'Матч не активен');

    const { code, match, player } = ctx;
    if (match.phase !== 'playing' || !player.alive || player.role !== 'crew') {
      return error(socket, 'Задания доступны только живому экипажу');
    }

    const task = TASKS.find(t => t.id === taskId);
    if (!task || !player.tasks.includes(taskId)) return error(socket, 'Это задание тебе не назначено');
    if (player.completed.has(taskId)) return error(socket, 'Задание уже выполнено');
    if (distance(player, task) > 8.0) return error(socket, 'Подойди ближе к терминалу');

    player.completed.add(taskId);
    match.completedTasks++;

    socket.emit('taskCompleted', { taskId });
    io.to(code).emit('taskProgress', {
      completed: match.completedTasks,
      total: match.totalTasks
    });

    checkWin(code, match);
    broadcast(code, match);
  }

  function eliminatePlayer(socket, targetId) {
  const ctx = context(socket);
  if (!ctx) return error(socket, 'Матч не активен');
  const { code, match, player } = ctx;
  if (match.phase !== 'playing' || !player.alive || player.role !== 'impostor' || player.inVent) {
    return error(socket, player.inVent ? 'Нельзя убивать из вентиляции' : 'Только предатель может убивать');
  }
  const target = match.players.get(targetId);
  if (!target || !target.alive || target.inVent || target.id === player.id || target.role === 'impostor') {
    return error(socket, 'Нельзя устранить этого игрока');
  }
  if (distance(player, target) > 3.0) return error(socket, 'Подойди ближе к игроку');
  if (Date.now() - player.lastKill < 25000) return error(socket, 'Перезарядка ножа');
  player.lastKill = Date.now();
  target.alive = false;
  target.inVent = false;
  match.bodies.set(target.id, { id: target.id, x: target.x, y: target.y });
  io.to(code).emit('playerEliminated', { id: target.id, x: target.x, y: target.y, by: player.id });
  broadcast(code, match);
  checkWin(code, match);
}

  function useVent(socket, ventId) {
  const ctx = context(socket);
  if (!ctx) return error(socket, 'Матч не активен');
  const { code, match, player } = ctx;
  if (match.phase !== 'playing' || !player.alive) return error(socket, 'Сейчас нельзя использовать вентиляцию');
  if (player.role !== 'impostor') return error(socket, 'Только предатель может использовать вентиляцию');
  const vent = VENTS.find(v => v.id === ventId);
  if (!vent) return error(socket, 'Люк не найден');

  if (player.inVent) {
    const currentVent = VENTS.find(v => v.id === player.ventId);
    if (!currentVent || vent.id !== currentVent.id) {
      return error(socket, 'Нельзя перейти в этот люк');
    }
    const target = VENTS.find(v => v.id === currentVent.to) || currentVent;
    player.x = target.x;
    player.y = target.y;
    player.moveBudget = 1.1;
    player.lastMoveAt = Date.now();
    player.ventId = target.id;
    syncRoomPosition(code, player);
    io.to(code).emit('ventMoved', { id: player.id, ventId: target.id, inVent: true, x: target.x, y: target.y });
    broadcast(code, match);
    return;
  }

  if (Math.hypot(player.x - vent.x, player.y - vent.y) > 3.2) {
    return error(socket, 'Подойди ближе к люку');
  }
  player.inVent = true;
  player.ventId = vent.id;
  player.x = vent.x;
  player.y = vent.y;
  syncRoomPosition(code, player);
  player.moveBudget = 1.1;
  player.lastMoveAt = Date.now();
  io.to(code).emit('ventMoved', { id: player.id, ventId: vent.id, inVent: true, x: vent.x, y: vent.y });
  broadcast(code, match);
}

  function leaveVent(socket) {
  const ctx = context(socket);
  if (!ctx) return;
  const { code, match, player } = ctx;
  if (!player.inVent) return;
  const vent = VENTS.find(v => v.id === (player.ventId || 'medbay'));
  if (vent) {
    player.x = vent.x; player.y = vent.y;
    player.moveBudget = 1.1;
    player.lastMoveAt = Date.now();
  }
  player.inVent = false;
  player.ventId = null;
  syncRoomPosition(code, player);
  io.to(code).emit('ventMoved', { id: player.id, ventId: null, inVent: false, x: player.x, y: player.y });
  broadcast(code, match);
}

  function startSabotage(socket, type) {
  const ctx = context(socket);
  if (!ctx) return error(socket, 'Матч не активен');
  const { code, match, player } = ctx;
  if (match.phase !== 'playing' || !player.alive || player.role !== 'impostor') {
    return error(socket, 'Саботаж доступен только предателю');
  }
  if (!SABOTAGE[type]) return error(socket, 'Неизвестный саботаж');
  if (match.sabotage) return error(socket, 'Саботаж уже активен');
  if (Date.now() - match.lastSabotage < 8000) return error(socket, 'Саботаж пока недоступен');
  match.lastSabotage = Date.now();
  match.sabotage = { type, deadline: Date.now() + 60000 };
  io.to(code).emit('sabotageStarted', match.sabotage);
  broadcast(code, match);
  match.sabotageTimer = setTimeout(() => {
    if (match.phase === 'playing' && match.sabotage && match.sabotage.type === type) {
      endGame(code, match, 'impostor', 'Экипаж не успел устранить саботаж');
    }
  }, 60000);
}

  function fixSabotage(socket, type) {
  const ctx = context(socket);
  if (!ctx) return error(socket, 'Матч не активен');
  const { code, match, player } = ctx;
  if (match.phase !== 'playing' || !player.alive || player.role !== 'crew' || !match.sabotage) {
    return error(socket, 'Сейчас нельзя устранить саботаж');
  }
  if (match.sabotage.type !== type) return error(socket, 'Другой саботаж');
  const spot = SABOTAGE[type];
  if (!spot || distance(player, spot) > 4.5) return error(socket, 'Подойди к месту саботажа');
  clearTimeout(match.sabotageTimer);
  match.sabotage = null;
  io.to(code).emit('sabotageFixed', { type });
  broadcast(code, match);
}

  function beginMeeting(code, match, callerId, bodyId = null) {
    if (match.phase !== 'playing') return;

    clearTimeout(match.sabotageTimer);
    match.sabotage = null;
    for (const p of match.players.values()) {
      if (p.inVent) {
        p.inVent = false;
        p.ventId = null;
        syncRoomPosition(code, p);
        io.to(code).emit('ventMoved', { id: p.id, ventId: null, inVent: false, x: p.x, y: p.y });
      }
    }

    match.phase = 'meeting';
    match.meeting = { callerId, bodyId, votes: new Map() };

    io.to(code).emit('meetingStarted', {
      callerId,
      bodyId,
      players: [...match.players.values()]
        .filter(p => p.alive)
        .map(p => ({ id: p.id, name: p.name, color: p.color }))
    });

    broadcast(code, match);
  }

  function callMeeting(socket) {
  const ctx = context(socket);
  if (!ctx) return error(socket, 'Матч не активен');
  const { code, match, player } = ctx;
  if (match.phase !== 'playing' || !player.alive) return error(socket, 'Собрание сейчас недоступно');
  if (Math.hypot(player.x - 0, player.y + 25) > 4.5) {
    return error(socket, 'Собрание можно созвать только за столом в Кафетерии');
  }
  if (Date.now() - match.lastMeeting < 15000) return error(socket, 'Слишком часто');
  match.lastMeeting = Date.now();
  beginMeeting(code, match, player.id);
}

  function reportBody(socket, targetId) {
    const ctx = context(socket);
    if (!ctx) return error(socket, 'Матч не активен');

    const { code, match, player } = ctx;
    const body = match.bodies.get(targetId);

    if (match.phase !== 'playing' || !player.alive || player.inVent || !body) {
      return error(socket, 'Нельзя сообщить об этом теле');
    }
    if (match.reportedBodies.has(targetId)) {
      return error(socket, 'Об этом теле уже сообщили');
    }
    if (distance(player, body) > 2.8) return error(socket, 'Подойди к телу');

    match.reportedBodies.add(targetId);
    beginMeeting(code, match, player.id, targetId);
  }

  function finishMeetingIfReady(code, match) {
    if (match.phase !== 'meeting' || !match.meeting) return false;
    const alive = [...match.players.values()].filter(p => p.alive && p.connected !== false);
    if (match.meeting.votes.size < alive.length) return false;

    const counts = new Map();
    for (const vote of match.meeting.votes.values()) {
      counts.set(vote, (counts.get(vote) || 0) + 1);
    }
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const tied = sorted.length > 1 && sorted[0][1] === sorted[1][1];
    const eliminatedId = !tied && sorted[0]?.[0] !== 'skip' ? sorted[0]?.[0] : null;
    let eliminatedRole = null;

    if (eliminatedId) {
      const eliminated = match.players.get(eliminatedId);
      if (eliminated?.alive) {
        eliminated.alive = false;
        eliminated.inVent = false;
        eliminated.ventId = null;
        eliminatedRole = eliminated.role;
        match.bodies.set(eliminatedId, { id: eliminatedId, x: eliminated.x, y: eliminated.y });
      }
    }

    match.meeting = null;
    match.phase = 'playing';
    io.to(code).emit('meetingEnded', { eliminatedId, eliminatedRole, tied });
    checkWin(code, match);
    broadcast(code, match);
    return true;
  }

  function castVote(socket, targetId) {
    const ctx = context(socket);
    if (!ctx) return error(socket, 'Матч не активен');

    const { code, match, player } = ctx;
    if (match.phase !== 'meeting' || !match.meeting || !player.alive) {
      return error(socket, 'Сейчас нельзя голосовать');
    }
    if (match.meeting.votes.has(player.id)) return error(socket, 'Ты уже проголосовал');

    const alive = [...match.players.values()].filter(p => p.alive);
    const eligibleVoters = alive.filter(p => p.connected !== false);
    if (targetId !== 'skip' && !alive.some(p => p.id === targetId)) {
      return error(socket, 'Игрок не найден');
    }

    match.meeting.votes.set(player.id, targetId);
    io.to(code).emit('voteUpdated', {
      votes: match.meeting.votes.size,
      total: eligibleVoters.length
    });
    finishMeetingIfReady(code, match);
  }

  function rebindPlayer(code, oldId, newSocket) {
    const match = matches.get(code);
    if (!match) return { matchActive: false, state: null, player: null, roleData: null };
    const player = match.players.get(oldId);
    if (!player) return null;
    player.connected = true;

    // Keep player ordering stable across reconnects; the first room player is the host.
    const playerEntries = [...match.players.entries()];
    match.players.clear();
    player.id = newSocket.id;
    for (const [id, existingPlayer] of playerEntries) {
      match.players.set(id === oldId ? newSocket.id : id,
        id === oldId ? player : existingPlayer);
    }

    if (match.meeting) {
      if (match.meeting.votes.has(oldId)) {
        const vote = match.meeting.votes.get(oldId);
        match.meeting.votes.delete(oldId);
        match.meeting.votes.set(newSocket.id, vote);
      }
      for (const [voterId, targetId] of match.meeting.votes) {
        if (targetId === oldId) match.meeting.votes.set(voterId, newSocket.id);
      }
      if (match.meeting.callerId === oldId) match.meeting.callerId = newSocket.id;
      if (match.meeting.bodyId === oldId) match.meeting.bodyId = newSocket.id;
    }

    if (match.bodies.has(oldId)) {
      const body = match.bodies.get(oldId);
      match.bodies.delete(oldId);
      body.id = newSocket.id;
      match.bodies.set(newSocket.id, body);
    }
    if (match.reportedBodies.has(oldId)) {
      match.reportedBodies.delete(oldId);
      match.reportedBodies.add(newSocket.id);
    }

    return {
      matchActive: match.started && match.phase !== 'ended',
      result: match.result || null,
      state: publicState(match),
      player: {
        id: player.id, x: player.x, y: player.y,
        alive: player.alive, inVent: Boolean(player.inVent), ventId: player.ventId || null
      },
      roleData: {
        role: player.role,
        tasks: player.tasks.map(id => TASKS.find(task => task.id === id)).filter(Boolean).map(task => ({ ...task })),
        completed: [...player.completed]
      }
    };
  }

  function isMatchActive(code) { const m = matches.get(code); return Boolean(m && m.phase !== "ended"); }

  function attach(socket) {
    socket.on('startGame', () => startMatch(socket));
    socket.on('startTestGame', () => startMatch(socket, true));
    socket.on('completeTask', id => completeTask(socket, id));
    socket.on('eliminatePlayer', id => eliminatePlayer(socket, id));
    socket.on('useVent', id => useVent(socket, id));
    socket.on('leaveVent', () => leaveVent(socket));
    socket.on('sabotage', type => startSabotage(socket, type));
    socket.on('fixSabotage', type => fixSabotage(socket, type));
    socket.on('callMeeting', () => callMeeting(socket));
    socket.on('reportBody', id => reportBody(socket, id));
    socket.on('castVote', id => castVote(socket, id));
    socket.on('meetingMessage', text => {
      const ctx = context(socket);
      if (!ctx) return;
      const { code, match, player } = ctx;
      if (!match.meeting || match.phase !== 'meeting' || !player.alive) return;
      const t = String(text || '').trim().slice(0, 140);
      if (!t) return;
      const now = Date.now();
      if (now - (player.lastMeetingMessageAt || 0) < 700) return;
      player.lastMeetingMessageAt = now;
      io.to(code).emit('meetingMessage', { id: player.id, name: player.name, color: player.color, text: t });
    });
  }

  function updatePosition(socket, position) {
    const match = matches.get(socket.data.roomCode);
    if (!match || match.phase === 'ended') return true; // Lobby movement is not rate-limited.
    const player = match.players.get(socket.id);
    if (!player || !player.alive || player.inVent || match.phase !== 'playing') return false;

    const rawX = Number(position?.x);
    const rawY = Number(position?.y);
    if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return false;

    const x = Math.max(-41, Math.min(30, rawX));
    const y = Math.max(-31, Math.min(30, rawY));
    // Validate the exact axis-resolved path supplied by the client. A single
    // straight chord can cross a wall even when collision sliding went around it.
    const suppliedPath = Array.isArray(position?.path) ? position.path : [];
    if (suppliedPath.length > 64) return false;
    const waypoints = suppliedPath.length ? suppliedPath : [{ x, y }];
    let cursor = { x: player.x, y: player.y };
    let travelled = 0;
    for (const waypoint of waypoints) {
      const px = Number(waypoint?.x), py = Number(waypoint?.y);
      if (!Number.isFinite(px) || !Number.isFinite(py)) return false;
      const next = {
        x: Math.max(-41, Math.min(30, px)),
        y: Math.max(-31, Math.min(30, py))
      };
      if (!isWalkablePath(cursor, next)) return false;
      travelled += Math.hypot(next.x - cursor.x, next.y - cursor.y);
      cursor = next;
    }
    if (Math.hypot(cursor.x - x, cursor.y - y) > 0.02) {
      if (!isWalkablePath(cursor, { x, y })) return false;
      travelled += Math.hypot(x - cursor.x, y - cursor.y);
    }

    const now = Date.now();
    const elapsed = Math.max(0, Math.min(1, (now - player.lastMoveAt) / 1000));
    // Token bucket: normal speed is 7.2 world units/sec. A 1.8-unit cap
    // tolerates roughly 250 ms of mobile-network jitter without allowing idle
    // time to accumulate into a large teleport allowance.
    player.moveBudget = Math.min(1.8, player.moveBudget + elapsed * 7.2);
    if (travelled > player.moveBudget + 0.12) return false;

    player.moveBudget = Math.max(0, player.moveBudget - travelled);
    player.lastMoveAt = now;
    player.x = x;
    player.y = y;
    return true;
  }

  function suspendPlayer(socket) {
    const match = matches.get(socket.data.roomCode);
    const player = match?.players.get(socket.id);
    if (!player || player.connected === false) return false;
    player.connected = false;
    if (match.phase === 'meeting') {
      const eligibleVoters = [...match.players.values()].filter(p => p.alive && p.connected !== false);
      io.to(socket.data.roomCode).emit('voteUpdated', {
        votes: match.meeting.votes.size,
        total: eligibleVoters.length
      });
      if (!finishMeetingIfReady(socket.data.roomCode, match)) broadcast(socket.data.roomCode, match);
    } else {
      broadcast(socket.data.roomCode, match);
    }
    return true;
  }

  function removePlayer(socket) {
    const code = socket.data.roomCode;
    const match = matches.get(code);
    if (!match) return;

    match.players.delete(socket.id);

    if (match.players.size === 0) {
      clearTimeout(match.sabotageTimer);
      matches.delete(code);
      return;
    }

    let meetingFinished = false;
    if (match.meeting) {
      match.meeting.votes.delete(socket.id);
      // Votes targeting a player who left are converted to skip.
      for (const [voterId, votedFor] of match.meeting.votes) {
        if (votedFor === socket.id) match.meeting.votes.set(voterId, 'skip');
      }
      meetingFinished = finishMeetingIfReady(code, match);
    }

    if (!meetingFinished) {
      checkWin(code, match);
      broadcast(code, match);
    }
  }

  function getPosition(socket) {
    const player = matches.get(socket.data.roomCode)?.players.get(socket.id);
    return player ? { x: player.x, y: player.y } : null;
  }

  return { attach, updatePosition, getPosition, removePlayer, suspendPlayer, isMatchActive, rebindPlayer };
}

module.exports = { createGameSystem };
