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

const VENTS = [{"id":"medbay","x":-16,"y":-20,"to":"electrical"},{"id":"electrical","x":-34,"y":15,"to":"security"},{"id":"security","x":-22.5,"y":0.5,"to":"medbay"},{"id":"reactor","x":-33.5,"y":-9,"to":"admin"},{"id":"admin","x":-11,"y":3.5,"to":"reactor"},{"id":"nav","x":20,"y":-8,"to":"shields"},{"id":"shields","x":14,"y":26,"to":"nav"}];
const SABOTAGE = { reactor:{x:-36,y:-4}, lights:{x:-36,y:12}, oxygen:{x:-16,y:-17}, communications:{x:22,y:10} };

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

function createGameSystem(io, rooms) {
  const matches = new Map();

  function error(socket, message) {
    socket.emit('gameError', message);
  }

  function publicState(match) {
    return {
      started: match.started,
      phase: match.phase,
      players: [...match.players.values()].map(p => ({
        id: p.id,
        name: p.name,
        color: p.color,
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
        id, x: body.x, y: body.y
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
    clearTimeout(match.sabotageTimer);
    if (match.botTimer) { clearInterval(match.botTimer); match.botTimer = null; }
    io.to(code).emit('gameEnded', { winner, reason });
    broadcast(code, match);
  }

  function checkWin(code, match) {
    if (match.phase === 'ended') return;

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

  function context(socket) {
    const code = socket.data.roomCode;
    const match = matches.get(code);
    const player = match?.players.get(socket.id);
    if (!match || !player || !match.started) return null;
    return { code, match, player };
  }

  function startMatch(socket, opts = {}) {
  const code = socket.data.roomCode;
  const room = rooms.get(code);
  if (!room) return error(socket, 'Ты не находишься в комнате');
  const old = matches.get(code);
  if (old && old.phase !== 'ended') return error(socket, 'Матч уже запущен');
  const roomPlayersArr = [...room.values()];
  if (!roomPlayersArr.length) return error(socket, 'Ты не находишься в комнате');
  if (roomPlayersArr[0].id !== socket.id) return error(socket, 'Запустить матч может только создатель комнаты');

  const solo = roomPlayersArr.length === 1;
  const players = roomPlayersArr.slice();
  if (solo) {
    const usedColors = new Set(players.map(p => Number(p.color)));
    const palette = [0xff6b6b, 0x4ecdc4, 0xffe66d, 0xa29bfe, 0xfd79a8, 0x55efc4, 0x74b9ff, 0xffa502];
    const spawns = [[-6,-25],[6,-25],[-16,-17],[16,-24]];
    let bi = 0;
    while (players.length < 5) {
      const col = palette.find(c => !usedColors.has(c)) || 0xcccccc;
      usedColors.add(col);
      bi++;
      const sp = spawns[bi - 1] || [0, -25];
      players.push({ id: 'bot_' + bi, name: 'Бот ' + bi, color: col, x: sp[0], y: sp[1] });
    }
  }
  const human = players.find(p => !String(p.id).startsWith('bot_')) || players[0];
  let impostorIds;
  if (solo) {
    if (opts && opts.soloRole === 'impostor') impostorIds = new Set([human.id]);
    else {
      const botImp = players.find(p => String(p.id).startsWith('bot_'));
      impostorIds = new Set([botImp ? botImp.id : human.id]);
    }
  } else {
    const cnt = players.length >= 7 ? 2 : 1;
    impostorIds = new Set(shuffled(players).slice(0, cnt).map(p => p.id));
  }

  const match = {
    started: true, phase: 'playing', players: new Map(),
    completedTasks: 0, totalTasks: 0,
    sabotage: null, sabotageTimer: null, meeting: null,
    bodies: new Map(), lastSabotage: 0, lastMeeting: 0, botTimer: null
  };

  for (const p of players) {
    const role = impostorIds.has(p.id) ? 'impostor' : 'crew';
    const isBot = String(p.id).startsWith('bot_');
    const tasks = role === 'crew' ? shuffled(TASKS).slice(0, 5) : [];
    let sx = Number(p.x), sy = Number(p.y);
    if (p.id === human.id) { sx = 0; sy = -22; }
    if (isBot) { sx = Number.isFinite(sx) ? sx : 0; sy = Number.isFinite(sy) ? sy : -25; }
    const player = {
      id: p.id, name: p.name, color: p.color, role, alive: true, inVent: false,
      tasks: tasks.map(t => t.id), completed: new Set(),
      x: sx, y: sy, lastKill: 0, botTarget: null, ventId: null
    };
    match.players.set(p.id, player);
    match.totalTasks += tasks.length;
    if (!isBot) {
      io.to(p.id).emit('roleAssigned', { role, tasks: tasks.map(t => ({ ...t })) });
    }
  }

  matches.set(code, match);

  if (solo) {
    const WP = [[0,-25],[-16,-17],[-27,-24.5],[16,-24],[23,-4],[-36,-4],[-20,-2],[-7.5,1],[0,14],[-36,12],[-27,25],[17,23],[22,10],[0,-5],[16,0],[-27,0],[-17,14],[0,-12],[16,12],[-27,12],[-32.5,-11],[-32.5,3]];
    const pickTarget = () => WP[Math.floor(Math.random() * WP.length)];
    let tick = 0;
    match.botTimer = setInterval(() => {
      if (match.phase !== 'playing') return;
      tick++;
      let moved = false;
      for (const p of match.players.values()) {
        if (!String(p.id).startsWith('bot_') || !p.alive) continue;
        if (!p.botTarget) p.botTarget = pickTarget();
        const tx = p.botTarget[0], ty = p.botTarget[1];
        const dx = tx - p.x, dy = ty - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 0.8) p.botTarget = pickTarget();
        else { const step = 0.4; p.x += (dx / dist) * step; p.y += (dy / dist) * step; }
        moved = true;
      }
      if (tick % 64 === 0) {
        const crewBots = [...match.players.values()].filter(p => String(p.id).startsWith('bot_') && p.alive && p.role === 'crew' && p.completed.size < p.tasks.length);
        if (crewBots.length) {
          const bot = crewBots[Math.floor(Math.random() * crewBots.length)];
          const nextId = bot.tasks.find(t => !bot.completed.has(t));
          if (nextId) {
            bot.completed.add(nextId);
            match.completedTasks++;
            io.to(code).emit('taskProgress', { completed: match.completedTasks, total: match.totalTasks });
          }
        }
      }
      if (moved) {
        io.to(code).emit('gameState', publicState(match));
        checkWin(code, match);
      }
    }, 250);
  }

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
    if (distance(player, task) > 155) return error(socket, 'Подойди ближе к терминалу');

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
  if (match.phase !== 'playing' || !player.alive || player.role !== 'impostor') {
    return error(socket, 'Только предатель может убивать');
  }
  const target = match.players.get(targetId);
  if (!target || !target.alive || target.id === player.id || target.role === 'impostor') {
    return error(socket, 'Нельзя устранить этого игрока');
  }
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
    const target = VENTS.find(v => v.id === vent.to) || vent;
    player.x = target.x;
    player.y = target.y;
    player.ventId = target.id;
    io.to(code).emit('ventMoved', { id: player.id, ventId: target.id, inVent: true });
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
  io.to(code).emit('ventMoved', { id: player.id, ventId: vent.id, inVent: true });
  broadcast(code, match);
}

  function leaveVent(socket) {
  const ctx = context(socket);
  if (!ctx) return;
  const { code, match, player } = ctx;
  if (!player.inVent) return;
  const vent = VENTS.find(v => v.id === (player.ventId || 'medbay'));
  if (vent) { player.x = vent.x; player.y = vent.y; }
  player.inVent = false;
  player.ventId = null;
  io.to(code).emit('ventMoved', { id: player.id, ventId: null, inVent: false });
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
  clearTimeout(match.sabotageTimer);
  match.sabotage = null;
  io.to(code).emit('sabotageFixed', { type });
  broadcast(code, match);
}

  function beginMeeting(code, match, callerId, bodyId = null) {
    if (match.phase !== 'playing') return;

    clearTimeout(match.sabotageTimer);
    match.sabotage = null;
    for (const p of match.players.values()) p.inVent = false;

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

    if (match.phase !== 'playing' || !player.alive || !body) {
      return error(socket, 'Нельзя сообщить об этом теле');
    }
    if (distance(player, body) > 150) return error(socket, 'Подойди к телу');

    beginMeeting(code, match, player.id, targetId);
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
    if (targetId !== 'skip' && !alive.some(p => p.id === targetId)) {
      return error(socket, 'Игрок не найден');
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
    const eliminatedId = !tied && sorted[0][0] !== 'skip' ? sorted[0][0] : null;
    let eliminatedRole = null;

    if (eliminatedId) {
      const eliminated = match.players.get(eliminatedId);
      if (eliminated) {
        eliminated.alive = false;
        eliminated.inVent = false;
        eliminatedRole = eliminated.role;
        match.bodies.set(eliminatedId, { x: eliminated.x, y: eliminated.y });
      }
    }

    match.meeting = null;
    match.phase = 'playing';

    match.phase = 'playing';
    match.meeting = null;
    io.to(code).emit('meetingEnded', {
      eliminatedId,
      eliminatedRole,
      tied
    });

    checkWin(code, match);
    broadcast(code, match);
  }

  function attach(socket) {
    socket.on('startGame', data => startMatch(socket, data || {}));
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
      io.to(code).emit('meetingMessage', { id: player.id, name: player.name, color: player.color, text: t });
    });
  }

  function updatePosition(socket, position) {
    const match = matches.get(socket.data.roomCode);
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
    if (match.meeting) match.meeting.votes.delete(socket.id);

    if (match.players.size === 0) {
      clearTimeout(match.sabotageTimer);
      matches.delete(code);
      return;
    }

    checkWin(code, match);
    broadcast(code, match);
  }

  return { attach, updatePosition, removePlayer };
}

module.exports = { createGameSystem };
