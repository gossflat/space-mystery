const TASKS = [
  { id: 'wires', x: 350, y: 240 },
  { id: 'reactor', x: 1450, y: 240 },
  { id: 'medbay', x: 350, y: 790 },
  { id: 'storage', x: 1450, y: 790 }
];

const VENTS = [
  { id: 'vent1', x: 350, y: 350, next: ['vent2'] },
  { id: 'vent2', x: 850, y: 350, next: ['vent1', 'vent3'] },
  { id: 'vent3', x: 1450, y: 350, next: ['vent2'] },
  { id: 'vent4', x: 350, y: 850, next: ['vent5'] },
  { id: 'vent5', x: 850, y: 850, next: ['vent4', 'vent6'] },
  { id: 'vent6', x: 1450, y: 850, next: ['vent5'] }
];

const SABOTAGES = {
  reactor: { x: 1450, y: 240 },
  lights: { x: 850, y: 350 },
  oxygen: { x: 1450, y: 790 },
  communications: { x: 350, y: 790 }
};

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const randomItem = array => array[Math.floor(Math.random() * array.length)];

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
        inVent: p.inVent
      })),
      completedTasks: match.completedTasks,
      totalTasks: match.totalTasks,
      sabotage: match.sabotage,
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

    if (match.totalTasks > 0 &&
        match.completedTasks >= match.totalTasks) {
      endGame(code, match, 'crew', 'Все задания выполнены');
    }
  }

  function startMatch(socket) {
    const code = socket.data.roomCode;
    const room = rooms.get(code);

    if (!code || !room) return emitError(socket, 'Ты не находишься в комнате');
    if (matches.has(code) && matches.get(code).phase !== 'ended') {
      return emitError(socket, 'Матч уже запущен');
    }
    if (room.size < 2) return emitError(socket, 'Нужно минимум 2 игрока');
    if (room.size > 10) return emitError(socket, 'Максимум 10 игроков');

    const players = [...room.values()];
    if (players[0]?.id !== socket.id) {
      return emitError(socket, 'Запустить матч может только создатель комнаты');
    }
    const shuffled = [...players].sort(() => Math.random() - 0.5);
    const impostorCount = players.length >= 7 ? 2 : 1;
    const impostorIds = new Set(shuffled.slice(0, impostorCount).map(p => p.id));

    const match = {
      started: true,
      phase: 'playing',
      hostId: players[0].id,
      players: new Map(),
      completedTasks: 0,
      totalTasks: players.length * 4,
      sabotage: null,
      meeting: null,
      bodies: new Map(),
      lastSabotage: 0
    };

    for (const p of players) {
      const assigned = [...TASKS].sort(() => Math.random() - 0.5);
      const role = impostorIds.has(p.id) ? 'impostor' : 'crew';

      match.players.set(p.id, {
        id: p.id,
        name: p.name,
        role,
        alive: true,
        inVent: false,
        tasks: role === 'crew' ? assigned.map(t => t.id) : [],
        completed: new Set(),
        x: p.x,
        y: p.y
      });

      io.to(p.id).emit('roleAssigned', {
        role,
        tasks: role === 'crew' ? assigned : []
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
      return emitError(socket, 'Нельзя выполнить это задание');
    }

    const task = TASKS.find(t => t.id === taskId);
    if (!task || !player.tasks.includes(taskId)) {
      return emitError(socket, 'Такого задания нет');
    }
    if (player.completed.has(taskId)) return;
    if (distance(player, task) > 125) {
      return emitError(socket, 'Подойди ближе к заданию');
    }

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

  function useVent(socket, ventId) {
    const ctx = getContext(socket);
    if (!ctx) return emitError(socket, 'Матч не активен');

    const { code, match, player } = ctx;
    if (match.phase !== 'playing' || !player.alive ||
        player.role !== 'impostor') {
      return emitError(socket, 'Ты не можешь использовать люки');
    }

    const vent = VENTS.find(v => v.id === ventId);
    if (!vent) return emitError(socket, 'Люк не найден');
    if (!player.inVent && distance(player, vent) > 110) {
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
    if (match.phase !== 'playing' || !player.alive ||
        player.role !== 'impostor') {
      return emitError(socket, 'Нельзя начать саботаж');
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
    if (!player.alive || player.role !== 'crew' ||
        !match.sabotage || match.sabotage.type !== type) {
      return emitError(socket, 'Этот саботаж нельзя устранить');
    }

    const location = SABOTAGES[type];
    if (distance(player, location) > 150) {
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
    if (distance(player, body) > 140) {
      return emitError(socket, 'Подойди к телу');
    }

    beginMeeting(code, match, player.id, targetId);
  }

  function beginMeeting(code, match, callerId, bodyId = null) {
    if (match.phase !== 'playing') return;

    match.phase = 'meeting';
    match.sabotage = null;
    for (const p of match.players.values()) p.inVent = false;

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
    if (Date.now() - (match.lastMeeting || 0) < 30000) {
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
    if (targetId !== 'skip' &&
        !alive.some(p => p.id === targetId)) {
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
      ? sorted[0][0] : null;

    if (eliminatedId) {
      const eliminated = match.players.get(eliminatedId);
      if (eliminated) {
        eliminated.alive = false;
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
      tied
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

    if (distance(player, target) > 100) {
      return emitError(socket, 'Подойди ближе к игроку');
    }

    if (Date.now() - (player.lastKill || 0) < 25000) {
      return emitError(socket, 'Устранение пока недоступно');
    }

    player.lastKill = Date.now();
    target.alive = false;
    match.bodies.set(targetId, { x: target.x, y: target.y });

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
    if (!player || !player.alive || player.inVent || match.phase !== 'playing') return;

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
    if (match.players.size === 0) {
      matches.delete(code);
      return;
    }

    if (match.meeting) {
      match.meeting.votes.delete(socket.id);
    }

    checkWin(code, match);
    broadcast(code, match);
  }

  return { attach, removePlayer, updatePosition };
}

module.exports = { createGameSystem };
