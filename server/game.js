const TASKS = [
  { id:'wires', name:'Починить проводку', room:'Электрика', x:-39.5, y:15 },
  { id:'reactor', name:'Запустить реактор', room:'Реактор', x:-39, y:-6 },
  { id:'engine_lower', name:'Запустить нижний двигатель', room:'Нижний двигатель', x:-29, y:15 },
  { id:'engine_upper', name:'Запустить верхний двигатель', room:'Верхний двигатель', x:-29, y:-26 },
  { id:'medbay', name:'Пройти сканирование', room:'Медблок', x:-16, y:-25.5 },
  { id:'card', name:'Провести карту', room:'Администрация', x:-12, y:2 },
  { id:'cargo', name:'Разложить припасы', room:'Склад', x:0, y:12 },
  { id:'navigation', name:'Настроить навигацию', room:'Навигация', x:25, y:-4 },
  { id:'weapons', name:'Проверить оружейную', room:'Оружейная', x:16, y:-25.5 },
  { id:'shields', name:'Включить щиты', room:'Щиты', x:18, y:23 },
  { id:'comms', name:'Настроить связь', room:'Связь', x:27, y:14 },
  { id:'cafeteria', name:'Пополнить запасы еды', room:'Кафетерий', x:0, y:-27 }
];

const VENTS = [
  { id:'medbay', x:-16, y:-28, to:'electrical' },
  { id:'electrical', x:-36.5, y:17.2, to:'security' },
  { id:'security', x:-22, y:-10.5, to:'medbay' },
  { id:'reactor', x:-42, y:-10, to:'admin' },
  { id:'admin', x:-15.5, y:4.5, to:'reactor' },
  { id:'nav', x:28, y:-7, to:'shields' },
  { id:'shields', x:13.8, y:26.8, to:'nav' }
];
const SABOTAGE = { reactor:{x:-39,y:-6}, lights:{x:-39.5,y:15}, oxygen:{x:-16,y:-25.5}, communications:{x:27,y:14} };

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
    clearTimeout(match.meetingTimer);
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
  const arr = [...room.values()];
  if (!arr.length) return error(socket, 'Ты не находишься в комнате');
  if (arr[0].id !== socket.id) return error(socket, 'Запустить матч может только создатель комнаты');
  const solo = arr.length === 1;
  const players = arr.slice();
  if (solo) {
    const used = new Set(players.map(p => Number(p.color)));
    const pal = [0xff6b6b,0x4ecdc4,0xffe66d,0xa29bfe,0xfd79a8,0x55efc4,0x74b9ff,0xffa502];
    const sp = [[-16,-24.5],[16,-24.5],[0,11],[-29,14]];
    let bi = 0;
    while (players.length < 5) {
      const col = pal.find(c => !used.has(c)) || 0xcccccc;
      used.add(col);
      const s = sp[bi] || [0,-24];
      bi++;
      players.push({ id: 'bot_' + bi, name: 'Бот ' + bi, color: col, x: s[0], y: s[1] });
    }
  }
  const human = players.find(p => !String(p.id).startsWith('bot_')) || players[0];
  let imps;
  if (solo) imps = new Set([ (opts && opts.soloRole === 'impostor') ? human.id : (players.find(p => String(p.id).startsWith('bot_')) || human).id ]);
  else { const cnt = players.length >= 7 ? 2 : 1; imps = new Set(shuffled(players).slice(0, cnt).map(p => p.id)); }

  const match = { started: true, phase: 'playing', players: new Map(), completedTasks: 0, totalTasks: 0, sabotage: null, sabotageTimer: null, meeting: null, bodies: new Map(), lastSabotage: 0, lastMeeting: 0, botTimer: null };

  const humanSpawnPoints = [
    [0, -24], [-2, -24], [2, -24], [0, -26], [-2, -26],
    [2, -26], [-4, -24], [4, -24], [-4, -26], [4, -26]
  ];
  let humanSpawnIndex = 0;

  for (const p of players) {
    const role = imps.has(p.id) ? 'impostor' : 'crew';
    const isBot = String(p.id).startsWith('bot_');
    const tasks = role === 'crew' ? shuffled(TASKS).slice(0, 5) : [];
    let sx = Number(p.x), sy = Number(p.y);

    if (!isBot) {
      const spawn = humanSpawnPoints[humanSpawnIndex] || humanSpawnPoints[0];
      sx = spawn[0];
      sy = spawn[1];
      humanSpawnIndex++;
    } else {
      if (!Number.isFinite(sx)) sx = 0;
      if (!Number.isFinite(sy)) sy = -24;
    }

    const pl = { id: p.id, name: p.name, color: p.color, role, alive: true, inVent: false, tasks: tasks.map(t => t.id), completed: new Set(), x: sx, y: sy, lastKill: 0, lastMoveAt: Date.now(), ventId: null, botPath: [] };
    match.players.set(p.id, pl);
    if (room.has(p.id)) {
      room.get(p.id).x = sx;
      room.get(p.id).y = sy;
    }
    match.totalTasks += tasks.length;
    if (!isBot) io.to(p.id).emit('roleAssigned', { role, tasks: tasks.map(t => ({ ...t })) });
  }
  matches.set(code, match);

  if (solo) {
    const NODES = {
      caf: [0,-27], h1caf: [0,-19], med_door: [-16,-19], med: [-16,-25.5], up_door: [-29,-19], up: [-29,-26],
      wea_door: [16,-19], wea: [16,-25.5], h2_mid: [0,-6], j_adm: [0,2], adm_door: [-4.75,2], adm: [-12,2],
      sto: [0,12], h8mid: [-15,12], low: [-29,15], elec: [-39.5,15], h6mid: [-39,5.5], reactor: [-39,-6],
      h7mid: [-28.5,-8], sec: [-19,-8], h4mid: [-19,-14.25], h1sec: [-19,-19], h12mid: [11,-4], nav: [25,-4],
      h11mid: [22,2.75], o2: [20,8], h10mid: [20,14.75], shields: [18,23], h13mid: [26,8], comms: [27,14]
    };
    const EDGES = [['caf','h1caf'],['h1caf','med_door'],['med_door','med'],['h1caf','up_door'],['up_door','up'],['h1caf','wea_door'],['wea_door','wea'],['h1caf','h2_mid'],['h2_mid','j_adm'],['j_adm','adm_door'],['adm_door','adm'],['h2_mid','sto'],['sto','h8mid'],['h8mid','low'],['low','elec'],['elec','h6mid'],['h6mid','reactor'],['reactor','h7mid'],['h7mid','sec'],['sec','h4mid'],['h4mid','h1sec'],['h1sec','h1caf'],['h2_mid','h12mid'],['h12mid','nav'],['nav','h11mid'],['h11mid','o2'],['o2','h10mid'],['h10mid','shields'],['o2','h13mid'],['h13mid','comms']];
    const adj = {}; for (const k in NODES) adj[k] = [];
    for (const [a,b] of EDGES) { adj[a].push(b); adj[b].push(a); }
    function bfs(from, to) {
      const prev = {}; const q = [from]; prev[from] = null;
      while (q.length) {
        const cur = q.shift(); if (cur === to) break;
        for (const nb of adj[cur]) if (!(nb in prev)) { prev[nb] = cur; q.push(nb); }
      }
      const path = []; let c = to;
      while (c) { path.unshift(c); c = prev[c]; }
      return path;
    }
    function nearestNode(x, y) {
      let best = 'caf', bd = 1e9;
      for (const k in NODES) { const d = Math.hypot(NODES[k][0]-x, NODES[k][1]-y); if (d < bd) { bd = d; best = k; } }
      return best;
    }
    let tick = 0;
    match.botTimer = setInterval(() => {
      if (match.phase !== 'playing') return;
      tick++;
      let moved = false;
      for (const p of match.players.values()) {
        if (!String(p.id).startsWith('bot_') || !p.alive) continue;
        if (!p.botPath || !p.botPath.length) {
          const names = Object.keys(NODES);
          const from = nearestNode(p.x, p.y);
          const to = names[Math.floor(Math.random() * names.length)];
          p.botPath = bfs(from, to).slice(1).map(k => NODES[k]);
        }
        const tgt = p.botPath[0];
        const dx = tgt[0] - p.x, dy = tgt[1] - p.y;
        const d = Math.hypot(dx, dy);
        if (d < 0.6) p.botPath.shift();
        else { const st = Math.min(0.8, d); p.x += dx / d * st; p.y += dy / d * st; }
        moved = true;
      }
      if (tick % 60 === 0) {
        const bots = [...match.players.values()].filter(p => String(p.id).startsWith('bot_') && p.alive && p.role === 'crew' && p.completed.size < p.tasks.length);
        if (bots.length) {
          const bot = bots[Math.floor(Math.random() * bots.length)];
          const nextId = bot.tasks.find(t => !bot.completed.has(t));
          if (nextId) { bot.completed.add(nextId); match.completedTasks++; io.to(code).emit('taskProgress', { completed: match.completedTasks, total: match.totalTasks }); }
        }
      }
      if (moved) { io.to(code).emit('gameState', publicState(match)); checkWin(code, match); }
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
  if (match.phase !== 'playing' || !player.alive || player.role !== 'impostor') {
    return error(socket, 'Только предатель может убивать');
  }
  const target = match.players.get(targetId);
  if (!target || !target.alive || target.id === player.id || target.role === 'impostor') {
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
  const spot = SABOTAGE[type];
  if (!spot || distance(player, spot) > 4.5) return error(socket, 'Подойди к месту саботажа');
  clearTimeout(match.sabotageTimer);
  match.sabotage = null;
  io.to(code).emit('sabotageFixed', { type });
  broadcast(code, match);
}

  function resolveMeeting(code, match) {
    if (match.phase !== 'meeting' || !match.meeting) return;
    const alive = [...match.players.values()].filter(p => p.alive);
    if (!alive.length || match.meeting.votes.size < alive.length) return;

    const counts = new Map();
    for (const vote of match.meeting.votes.values()) {
      counts.set(vote, (counts.get(vote) || 0) + 1);
    }
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const tied = sorted.length > 1 && sorted[0][1] === sorted[1][1];
    const eliminatedId = !tied && sorted.length && sorted[0][0] !== 'skip' ? sorted[0][0] : null;
    let eliminatedRole = null;

    if (eliminatedId) {
      const eliminated = match.players.get(eliminatedId);
      if (eliminated && eliminated.alive) {
        eliminated.alive = false;
        eliminated.inVent = false;
        eliminated.ventId = null;
        eliminatedRole = eliminated.role;
        match.bodies.set(eliminatedId, { id: eliminatedId, x: eliminated.x, y: eliminated.y });
      }
    }

    clearTimeout(match.meetingTimer);
    match.meetingTimer = null;
    match.meeting = null;
    match.phase = 'playing';
    io.to(code).emit('meetingEnded', { eliminatedId, eliminatedRole, tied });
    checkWin(code, match);
    broadcast(code, match);
  }

  function beginMeeting(code, match, callerId, bodyId = null) {
    if (match.phase !== 'playing') return;

    clearTimeout(match.sabotageTimer);
    match.sabotage = null;
    for (const p of match.players.values()) {
      if (p.inVent) io.to(code).emit('ventMoved', { id: p.id, ventId: null, inVent: false });
      p.inVent = false;
      p.ventId = null;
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

    // In solo mode, bots cast their votes automatically so the meeting cannot stall.
    const bots = [...match.players.values()].filter(p => p.alive && String(p.id).startsWith('bot_'));
    if (bots.length) {
      match.meetingTimer = setTimeout(() => {
        if (match.phase !== 'meeting' || !match.meeting) return;
        const candidates = [...match.players.values()].filter(p => p.alive && !String(p.id).startsWith('bot_'));
        for (const bot of bots) {
          if (!match.players.has(bot.id) || !bot.alive || match.meeting.votes.has(bot.id)) continue;
          const target = candidates.length && Math.random() > .55
            ? candidates[Math.floor(Math.random() * candidates.length)].id
            : 'skip';
          match.meeting.votes.set(bot.id, target);
        }
        const alive = [...match.players.values()].filter(p => p.alive);
        io.to(code).emit('voteUpdated', { votes: match.meeting.votes.size, total: alive.length });
        resolveMeeting(code, match);
      }, 900);
    }
  }

  function callMeeting(socket) {
  const ctx = context(socket);
  if (!ctx) return error(socket, 'Матч не активен');
  const { code, match, player } = ctx;
  if (match.phase !== 'playing' || !player.alive) return error(socket, 'Собрание сейчас недоступно');
  if (Math.hypot(player.x - 0, player.y + 27) > 4.5) {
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
    if (distance(player, body) > 2.8) return error(socket, 'Подойди к телу');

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
    resolveMeeting(code, match);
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
    if (!match) return null;

    const player = match.players.get(socket.id);
    if (!player || !player.alive || player.inVent || match.phase !== 'playing') return false;

    const x = Number(position?.x);
    const y = Number(position?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;

    const nextX = Math.max(-50, Math.min(40, x));
    const nextY = Math.max(-35, Math.min(32, y));
    const now = Date.now();
    const elapsed = Math.max(0, Math.min((now - player.lastMoveAt) / 1000, 0.25));
    const dx = nextX - player.x;
    const dy = nextY - player.y;
    const distance = Math.hypot(dx, dy);
    const maxDistance = 18 * elapsed + 0.3;
    const corrected = distance > maxDistance;

    if (corrected && distance > 0) {
      const scale = maxDistance / distance;
      player.x += dx * scale;
      player.y += dy * scale;
    } else {
      player.x = nextX;
      player.y = nextY;
    }

    player.lastMoveAt = now;
    return { x: player.x, y: player.y, corrected };
  }

  function removePlayer(socket) {
    const code = socket.data.roomCode;
    const match = matches.get(code);
    if (!match) return;

    match.players.delete(socket.id);
    if (match.meeting) {
      match.meeting.votes.delete(socket.id);
      resolveMeeting(code, match);
    }

    // A solo match must not leave its bot interval running after its only human leaves.
    const humansRemaining = [...match.players.keys()].some(id => !String(id).startsWith('bot_'));
    if (!humansRemaining || match.players.size === 0) {
      clearTimeout(match.sabotageTimer);
      clearTimeout(match.meetingTimer);
      if (match.botTimer) clearInterval(match.botTimer);
      match.botTimer = null;
      matches.delete(code);
      return;
    }

    checkWin(code, match);
    broadcast(code, match);
  }

  return { attach, updatePosition, removePlayer };
}

module.exports = { createGameSystem };
