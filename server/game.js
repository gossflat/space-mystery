const TASKS = [
  { id: 'wires', name: 'Починить проводку', room: 'Электрика', x: 450, y: 1300 },
  { id: 'reactor', name: 'Запустить реактор', room: 'Реактор', x: 1350, y: 350 },
  { id: 'medbay', name: 'Сканирование', room: 'Медблок', x: 450, y: 900 },
  { id: 'storage', name: 'Разложить припасы', room: 'Склад', x: 1350, y: 900 },
  { id: 'card', name: 'Провести карту', room: 'Администрация', x: 450, y: 1750 },
  { id: 'navigation', name: 'Проложить курс', room: 'Навигация', x: 1350, y: -50 },
  { id: 'weapons', name: 'Настроить оружие', room: 'Оружейная', x: 450, y: -50 },
  { id: 'shields', name: 'Настроить щиты', room: 'Щиты', x: 1350, y: 1750 },
  { id: 'comms', name: 'Настроить связь', room: 'Связь', x: 1350, y: 1300 },
  { id: 'engine1', name: 'Запустить нижний двигатель', room: 'Нижний двигатель', x: 450, y: -500 },
  { id: 'engine2', name: 'Запустить верхний двигатель', room: 'Верхний двигатель', x: 1350, y: -500 },
  { id: 'oxygen', name: 'Очистить кислород', room: 'Кислород', x: 450, y: 350 },
  { id: 'security', name: 'Проверить камеры', room: 'Охрана', x: 450, y: 1100 },
  { id: 'navigation2', name: 'Стабилизировать навигацию', room: 'Навигация', x: 1350, y: -100 }
];

const VENTS = [
  { id: 'vent1', x: 450, y: 1300, next: ['vent2'] },
  { id: 'vent2', x: 900, y: 900, next: ['vent1', 'vent3'] },
  { id: 'vent3', x: 1350, y: 350, next: ['vent2'] },
  { id: 'vent4', x: 450, y: 1750, next: ['vent5'] },
  { id: 'vent5', x: 900, y: 1300, next: ['vent4', 'vent6'] },
  { id: 'vent6', x: 1350, y: 1750, next: ['vent5'] }
];

const SABOTAGES = {
  reactor: { x: 1350, y: 350 },
  lights: { x: 900, y: 900 },
  oxygen: { x: 450, y: 350 },
  communications: { x: 1350, y: 1300 }
};

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const randomItem = array => array[Math.floor(Math.random() * array.length)];

function shuffled(array) {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function createGameSystem(io, rooms) {
  const matches = new Map();

  function emitError(socket, message) {
    socket.emit('gameError', message);
  }

  function getContext(socket) {
    const code = socket.data.roomCode;
    const match = matches.get(code);
    const room = rooms.get(code);
    if (!match || !room || !match.started) return null;

    const player = match.players.get(socket.id);
    if (!player) return null;

    return { code, match, room, player };
  }

  function publicState(match) {
    return {
      started: match.started,
      phase: match.phase,
      players: [...match.players.values()].map(p => ({
        id: p.id,
        name: p.name,
        alive: p.alive,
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
        id,
        x: body.x,
        y: body.y
      })),
      meeting: match.meeting ? {
        votes: match.meeting.votes.size,
        total: [...match.players.values()].filter(p => p.alive).length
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

    io.to(code).emit('gameEnded', { winner, reason });
    broadcast(code, match);
  }

  function checkWin(code, match) {
    if (match.phase === 'ended') return;

    const alive = [...match.players.values()].filter(p => p.alive);
    const impostors = alive.filter(p => p.role === 'impostor').length;
    const crew = alive.length - impostors;

    if (impostors === 0) {
      endGame(code, match, 'crew', 'Все предатели обнаружены');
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

  function startMatch(socket) {
    const code = socket.data.roomCode;
    const room = rooms.get(code);

    if (!code || !room) return emitError(socket, 'Ты не находишься в комнате');

    const oldMatch = matches.get(code);
    if (oldMatch && oldMatch.phase !== 'ended') {
      return emitError(socket, 'Матч уже запущен');
    }

    if (room.size < 2) return emitError(socket, 'Нужно минимум 2 игрока');
    if (room.size > 10) return emitError(socket, 'Максимум 10 игроков');

    const roomPlayers = [...room.values()];
    if (roomPlayers[0]?.id !== socket.id) {
      return emitError(socket, 'Запустить матч может только создатель комнаты');
    }

    const impostorCount = roomPlayers.length >= 7 ? 2 : 1;
    const impostorIds = new Set(
      shuffled(roomPlayers).slice(0, impostorCount).map(p => p.id)
    );

    const match = {
      started: true,
      phase: 'playing',
      hostId: roomPlayers[0].id,
      players: new Map(),
      completedTasks: 0,
      totalTasks: 0,
      sabotage: null,
      meeting: null,
      bodies: new Map(),
      lastSabotage: 0,
      lastMeeting: 0
    };

    for (const p of roomPlayers) {
      const role = impostorIds.has(p.id) ? 'impostor' : 'crew';
      const assignedTasks = role === 'crew' ? shuffled(TASKS).slice(0, 5) : [];

      const gamePlayer = {
        id: p.id,
        name: p.name,
        role,
        alive: true,
        inVent: false,
        tasks: assignedTasks.map(t => t.id),
        completed: new Set(),
        x: Number(p.x) || 900,
        y: Number(p.y) || 600,
        lastKill: 0
      };

      match.players.set(p.id, gamePlayer);
      match.totalTasks += assignedTasks.length;

      io.to(p.id).emit('roleAssigned', {
        role,
        tasks: assignedTasks.map(t => ({
          id: t.id,
          name: t.name,
          room: t.room,
          x: t.x,
          y: t.y
        }))
      });
    }

    matches.set(code, match);
    io.to(code).emit('gameStarted', publicState(match));
    broadcast(code, match);
  }

  function completeTask(socket, taskId) {
    const ctx = getContext(socket);
    if (!ctx) return emitError(socket, 'Матч не активен');

    const { code, match, player } = ctx;

    if (match.phase !== 'playing' || !player.alive || player.role !== 'crew') {
      return emitError(socket, 'Это действие доступно только живому экипажу');
    }

    const task = TASKS.find(t => t.id === taskId);
    if (!task || !player.tasks.includes(taskId)) {
      return emitError(socket, 'Это задание тебе не назначено');
    }

    if (player.completed.has(taskId)) {
      return emitError(socket, 'Задание уже выполнено');
    }

    if (distance(player, task) > 145) {
      return emitError(socket, 'Подойди ближе к терминалу задания');
    }

    player.completed.add(taskId);
    match.completedTasks++;

    socket.emit('taskCompleted', {
      taskId,
      completed: player.completed.size,
      total: player.tasks.length
    });

    io.to(code).emit('taskProgress', {
      completed: match.completedTasks,
      total: match.totalTasks
    });

    checkWin(code, match);
    broadcast(code, match);
  }

  function useVent(socket, ventId) {
    const ctx = getContext(socket);
    if (!ctx) return emitError(socket, 'Матч не активен');

    const { code, match, player } = ctx;

    if (match.phase !== 'playing' || !player.alive || player.role !== 'impostor') {
      return emitError(socket, 'Люки доступны только предателю');
    }

    const vent = VENTS.find(v => v.id === ventId);
    if (!vent) return emitError(socket, 'Люк не найден');

    if (!player.inVent && distance(player, vent) > 115) {
      return emitError(socket, 'Подойди к люку');
    }

    if (player.inVent) {
      const current = VENTS.find(v => v.id === player.inVent);
      if (!current || !current.next.includes(ventId)) {
        return emitError(socket, 'Этот люк недоступен');
      }
    }

    player.inVent = ventId;
    player.x = vent.x;
    player.y = vent.y;

    io.to(code).emit('ventMoved', {
      id: player.id,
      ventId,
      inVent: true
    });

    broadcast(code, match);
  }

  function leaveVent(socket) {
    const ctx = getContext(socket);
    if (!ctx) return;

    const { code, match, player } = ctx;
    if (!player.inVent) return;

    const vent = VENTS.find(v => v.id === player.inVent);
    player.inVent = false;

    if (vent) {
      player.x = vent.x;
      player.y = vent.y;
    }

    io.to(code).emit('ventMoved', {
      id: player.id,
      ventId: null,
      inVent: false
    });

    broadcast(code, match);
  }

  function startSabotage(socket, type) {
    const ctx = getContext(socket);
    if (!ctx) return emitError(socket, 'Матч не активен');

    const { code, match, player } = ctx;

    if (match.phase !== 'playing' || !player.alive || player.role !== 'impostor') {
      return emitError(socket, 'Саботаж доступен только предателю');
    }

    if (!SABOTAGES[type]) return emitError(socket, 'Неизвестный саботаж');
    if (match.sabotage) return emitError(socket, 'Саботаж уже активен');

    if (Date.now() - match.lastSabotage < 20000) {
      return emitError(socket, 'Саботаж пока недоступен');
    }

    match.sabotage = {
      type,
      startedAt: Date.now(),
      deadline: Date.now() + 45000
    };

    match.lastSabotage = Date.now();

    io.to(code).emit('sabotageStarted', {
      type,
      deadline: match.sabotage.deadline
    });

    broadcast(code, match);
  }

  function fixSabotage(socket, type) {
    const ctx = getContext(socket);
    if (!ctx) return emitError(socket, 'Матч не активен');

    const { code, match, player } = ctx;

    if (match.phase !== 'playing' || !player.alive || player.role !== 'crew' ||
        !match.sabotage || match.sabotage.type !== type) {
      return emitError(socket, 'Этот саботаж нельзя устранить');
    }

    const location = SABOTAGES[type];
    if (distance(player, location) > 160) {
      return emitError(socket, 'Подойди к месту саботажа');
    }

    match.sabotage = null;

    io.to(code).emit('sabotageFixed', { type });
    broadcast(code, match);
  }

  function reportBody(socket, targetId) {
    const ctx = getContext(socket);
    if (!ctx) return emitError(socket, 'Матч не активен');

    const { code, match, player } = ctx;
    const body = match.bodies.get(targetId);

    if (match.phase !== 'playing' || !player.alive || !body) {
      return emitError(socket, 'Нельзя сообщить об этом');
    }

    if (distance(player, body) > 145) {
      return emitError(socket, 'Подойди к телу');
    }

    beginMeeting(code, match, player.id, targetId);
  }

  function beginMeeting(code, match, callerId, bodyId = null) {
    if (match.phase !== 'playing') return;

    match.phase = 'meeting';
    match.sabotage = null;

    for (const p of match.players.values()) {
      p.inVent = false;
    }

    match.meeting = {
      callerId,
      bodyId,
      votes: new Map()
    };

    io.to(code).emit('meetingStarted', {
      callerId,
      bodyId,
      players: [...match.players.values()]
        .filter(p => p.alive)
        .map(p => ({ id: p.id, name: p.name }))
    });

    broadcast(code, match);
  }

  function callMeeting(socket) {
    const ctx = getContext(socket);
    if (!ctx) return emitError(socket, 'Матч не активен');

    const { code, match, player } = ctx;

    if (match.phase !== 'playing' || !player.alive) {
      return emitError(socket, 'Собрание недоступно');
    }

    if (Date.now() - match.lastMeeting < 30000) {
      return emitError(socket, 'Собрание пока недоступно');
    }

    match.lastMeeting = Date.now();
    beginMeeting(code, match, player.id);
  }

  function castVote(socket, targetId) {
    const ctx = getContext(socket);
    if (!ctx) return emitError(socket, 'Матч не активен');

    const { code, match, player } = ctx;

    if (match.phase !== 'meeting' || !match.meeting || !player.alive) {
      return emitError(socket, 'Сейчас нельзя голосовать');
    }

    if (match.meeting.votes.has(player.id)) {
      return emitError(socket, 'Ты уже проголосовал');
    }

    const alive = [...match.players.values()].filter(p => p.alive);

    if (targetId !== 'skip' && !alive.some(p => p.id === targetId)) {
      return emitError(socket, 'Игрок не найден');
    }

    match.meeting.votes.set(player.id, targetId);

    io.to(code).emit('voteUpdated', {
      votes: match.meeting.votes.size,
      total: alive.length
    });

    if (match.meeting.votes.size < alive.length) return;

    const counts = new Map();

    for (const vote of match.meeting.votes.values()) {
      counts.set(vote, (counts.get(vote) || 0) + 1);
    }

    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const tied = sorted.length > 1 && sorted[0][1] === sorted[1][1];

    const eliminatedId = !tied && sorted[0][0] !== 'skip'
      ? sorted[0][0]
      : null;

    if (eliminatedId) {
      const eliminated = match.players.get(eliminatedId);

      if (eliminated) {
        eliminated.alive = false;
        eliminated.inVent = false;
        match.bodies.set(eliminatedId, {
          x: eliminated.x,
          y: eliminated.y
        });
      }
    }

    match.meeting = null;
    match.phase = 'playing';

    io.to(code).emit('meetingEnded', {
      eliminatedId,
      tied,
      eliminatedRole: eliminatedId
        ? match.players.get(eliminatedId)?.role
        : null
    });

    checkWin(code, match);
    broadcast(code, match);
  }

  function eliminatePlayer(socket, targetId) {
    const ctx = getContext(socket);
    if (!ctx) return emitError(socket, 'Матч не активен');

    const { code, match, player } = ctx;
    const target = match.players.get(targetId);

    if (match.phase !== 'playing' || !player.alive ||
        player.role !== 'impostor' || !target ||
        !target.alive || target.role !== 'crew' ||
        targetId === player.id) {
      return emitError(socket, 'Нельзя устранить этого игрока');
    }

    if (distance(player, target) > 110) {
      return emitError(socket, 'Подойди ближе к игроку');
    }

    if (Date.now() - player.lastKill < 25000) {
      return emitError(socket, 'Устранение пока недоступно');
    }

    player.lastKill = Date.now();
    target.alive = false;
    target.inVent = false;

    match.bodies.set(targetId, {
      x: target.x,
      y: target.y
    });

    io.to(code).emit('playerEliminated', {
      id: targetId,
      x: target.x,
      y: target.y
    });

    checkWin(code, match);
    broadcast(code, match);
  }

  function attach(socket) {
    socket.on('startGame', () => startMatch(socket));
    socket.on('completeTask', id => completeTask(socket, id));
    socket.on('useVent', id => useVent(socket, id));
    socket.on('leaveVent', () => leaveVent(socket));
    socket.on('sabotage', type => startSabotage(socket, type));
    socket.on('fixSabotage', type => fixSabotage(socket, type));
    socket.on('reportBody', id => reportBody(socket, id));
    socket.on('callMeeting', () => callMeeting(socket));
    socket.on('castVote', id => castVote(socket, id));
    socket.on('eliminatePlayer', id => eliminatePlayer(socket, id));
  }

  function updatePosition(socket, position) {
    const code = socket.data.roomCode;
    const match = matches.get(code);
    const player = match?.players.get(socket.id);

    if (!player || !player.alive || player.inVent || match.phase !== 'playing') {
      return;
    }

    const x = Number(position?.x);
    const y = Number(position?.y);

    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    player.x = Math.max(100, Math.min(1700, x));
    player.y = Math.max(-800, Math.min(1950, y));
  }

  function removePlayer(socket) {
    const code = socket.data.roomCode;
    const match = matches.get(code);
    if (!match) return;

    match.players.delete(socket.id);

    if (match.meeting) {
      match.meeting.votes.delete(socket.id);
    }

    if (match.players.size === 0) {
      matches.delete(code);
      return;
    }

    checkWin(code, match);
    broadcast(code, match);
  }

  return {
    attach,
    removePlayer,
    updatePosition
  };
}

module.exports = { createGameSystem };
