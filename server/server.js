const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const { createGameSystem } = require('./game');
const { getAvailableSpawn } = require('../shared/player-spawn.cjs');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
const rooms = new Map();
const roomMeta = new Map();
const reconnectSessions = new Map();
const qaUploadAt = new Map();
const RECONNECT_GRACE_MS = 20000;
let game;
const COLORS = [0x21a8e8,0xe84b58,0x50c878,0xe6b83f,0x9b70df,0xf28b42,0x48c9b0,0xe779bd,0xb6c4d2,0x8caa42];

function makeCode() {
  let code;
  do { code = crypto.randomBytes(3).toString('hex').toUpperCase(); } while (rooms.has(code));
  return code;
}
function publicRoomList() {
  return [...rooms.entries()].flatMap(([code, room]) => {
    const meta = roomMeta.get(code) || {};
    if (!meta.isPublic || room.size >= meta.maxPlayers || game.isMatchActive(code)) return [];
    return [{ code, count: room.size, maxPlayers: meta.maxPlayers, hostName: room.values().next().value?.name || 'Хост' }];
  });
}
function broadcastRoomList() { io.emit('roomList', publicRoomList()); }
game = createGameSystem(io, rooms, broadcastRoomList);

function finalizeDisconnect(socket, code) {
  game.removePlayer(socket);
  const room = rooms.get(code);
  if (!room) return;
  room.delete(socket.id);
  io.to(code).emit('playerLeft', socket.id);
  if (room.size === 0) { rooms.delete(code); roomMeta.delete(code); }
  broadcastRoomList();
}

function joinRoom(socket, code, name, requirePublic = false) {
  const room = rooms.get(code);
  const meta = roomMeta.get(code) || { isPublic: false, maxPlayers: 10 };
  if (!room) return socket.emit('roomError', 'Комната не найдена');
  if (requirePublic && !meta.isPublic) return socket.emit('roomError', 'Эта комната не открыта для общего списка');
  if (socket.data.roomCode) {
    if (socket.data.roomCode === code) {
      socket.emit('roomJoined', { code, players: [...room.values()], isPublic: Boolean(meta.isPublic), maxPlayers: meta.maxPlayers });
    } else {
      socket.emit('roomError', 'Ты уже в комнате');
    }
    return;
  }
  if (room.size >= meta.maxPlayers) return socket.emit('roomError', 'Комната заполнена');
  if (game.isMatchActive(code)) return socket.emit('roomError', 'Матч уже начался');
  const spawn = getAvailableSpawn([...room.values()]);
  const player = {
    id: socket.id,
    name: String(name || 'Игрок').trim().slice(0, 16) || 'Игрок',
    color: COLORS[room.size % COLORS.length],
    x: spawn.x, y: spawn.y
  };
  room.set(socket.id, player);
  socket.data.roomCode = code;
  socket.join(code);
  socket.emit('roomJoined', { code, players: [...room.values()], isPublic: Boolean(meta.isPublic), maxPlayers: meta.maxPlayers });
  socket.to(code).emit('playerJoined', player);
  broadcastRoomList();
}

io.on('connection', socket => {
  socket.data.sessionToken = String(socket.handshake.auth?.sessionToken || '').slice(0, 128);
  game.attach(socket);
  socket.on('requestRoomList', () => socket.emit('roomList', publicRoomList()));
  socket.on('checkSession', () => {
    if (socket.data.roomCode) socket.emit('sessionRestored', { code: socket.data.roomCode });
    else socket.emit('sessionMissing');
  });
  socket.on('createRoom', data => {
    if (socket.data.roomCode) return socket.emit('roomError', 'Ты уже в комнате');
    const maxPlayers = Math.max(4, Math.min(10, Math.round(Number(data?.maxPlayers) || 10)));
    const isPublic = Boolean(data?.isPublic);
    const code = makeCode();
    const room = new Map();
    room.maxPlayers = maxPlayers;
    rooms.set(code, room);
    roomMeta.set(code, { isPublic, maxPlayers });
    joinRoom(socket, code, data?.name);
  });
  socket.on('joinRoom', data => {
    const code = String(data?.code || '').trim().toUpperCase();
    joinRoom(socket, code, data?.name, false);
  });
  socket.on('joinPublicRoom', data => {
    const code = String(data?.code || '').trim().toUpperCase();
    joinRoom(socket, code, data?.name, true);
  });
  socket.on('move', position => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    const player = room?.get(socket.id);
    if (!player || !position) return;
    const x = Number(position.x), y = Number(position.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const nextX = Math.max(-41, Math.min(30, x));
    const nextY = Math.max(-31, Math.min(30, y));
    if (!game.updatePosition(socket, { x: nextX, y: nextY, path: position.path })) {
      const authoritative = game.getPosition(socket);
      if (authoritative) socket.emit('movementRejected', authoritative);
      return;
    }
    player.x = nextX;
    player.y = nextY;
    socket.emit('positionAccepted', { x: player.x, y: player.y });
    socket.to(code).emit('playerMoved', { id: player.id, x: player.x, y: player.y, color: player.color });
  });
  socket.on('startGame', () => setTimeout(broadcastRoomList, 50));

  socket.on('disconnect', reason => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    const player = room?.get(socket.id);
    const token = socket.data.sessionToken;
    const intentional = reason === 'client namespace disconnect' || reason === 'server namespace disconnect';

    if (!intentional && token && player) {
      game.suspendPlayer(socket);
      const previous = reconnectSessions.get(token);
      if (previous?.timer) clearTimeout(previous.timer);
      const pending = {
        code,
        oldId: socket.id,
        expiresAt: Date.now() + RECONNECT_GRACE_MS,
        timer: null
      };
      pending.timer = setTimeout(() => {
        if (reconnectSessions.get(token) !== pending) return;
        reconnectSessions.delete(token);
        finalizeDisconnect(socket, code);
      }, RECONNECT_GRACE_MS);
      reconnectSessions.set(token, pending);
      io.to(code).emit('playerDisconnected', { id: socket.id, graceMs: RECONNECT_GRACE_MS });
      return;
    }

    finalizeDisconnect(socket, code);
  });

  // Restore a disconnected player before the client re-joins its saved room.
  const token = socket.data.sessionToken;
  const pending = token ? reconnectSessions.get(token) : null;
  if (pending && pending.expiresAt > Date.now()) {
    clearTimeout(pending.timer);
    reconnectSessions.delete(token);
    const room = rooms.get(pending.code);
    const oldPlayer = room?.get(pending.oldId);
    if (room && oldPlayer) {
      const restoredPlayer = { ...oldPlayer, id: socket.id };
      // Replace the map key in-place so a reconnecting host keeps room ownership/order.
      const roomEntries = [...room.entries()];
      room.clear();
      for (const [id, player] of roomEntries) {
        room.set(id === pending.oldId ? socket.id : id,
          id === pending.oldId ? restoredPlayer : player);
      }
      socket.data.roomCode = pending.code;
      socket.join(pending.code);
      const resume = game.rebindPlayer(pending.code, pending.oldId, socket);
      io.to(pending.code).emit('playerLeft', pending.oldId);
      socket.to(pending.code).emit('playerJoined', restoredPlayer);
      if (resume?.matchActive) {
        socket.emit('matchResumed', { ...resume, code: pending.code });
        io.to(pending.code).emit('gameState', resume.state);
      } else if (resume?.result) {
        socket.emit('gameState', resume.state);
        socket.emit('gameEnded', resume.result);
      }
      broadcastRoomList();
    }
  }
});

app.use(express.json({ limit: '1mb' }));

app.options('/qa-report', (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type');
  res.sendStatus(204);
});

app.post('/qa-report', async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const lastUpload = qaUploadAt.get(clientIp) || 0;
  if (Date.now() - lastUpload < 10000) return res.status(429).json({ error: 'Подожди 10 секунд перед следующей отправкой отчёта' });
  qaUploadAt.set(clientIp, Date.now());
  if (qaUploadAt.size > 1000) qaUploadAt.clear();
  const token = process.env.GITHUB_TOKEN;
  if (!token) return res.status(503).json({ error: 'На сервере не настроен GITHUB_TOKEN для QA-отчётов' });
  const report = req.body;
  if (!report || typeof report !== 'object' || Array.isArray(report) || report.game !== 'Space Mystery') {
    return res.status(400).json({ error: 'Некорректный QA-отчёт Space Mystery' });
  }
  try {
    const ownerRepo = process.env.GITHUB_REPOSITORY || 'gossflat/space-mystery';
    const branch = process.env.QA_REPORT_BRANCH || 'main';
    const filePath = 'reports/qa/latest.json';
    const apiUrl = 'https://api.github.com/repos/' + ownerRepo + '/contents/' + filePath;
    const headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    const current = await fetch(apiUrl + '?ref=' + encodeURIComponent(branch), { headers });
    let sha;
    if (current.ok) sha = (await current.json()).sha;
    else if (current.status !== 404) throw new Error('GitHub read failed (' + current.status + '): ' + (await current.text()).slice(0, 240));
    const content = Buffer.from(JSON.stringify(report, null, 2), 'utf8').toString('base64');
    const saved = await fetch(apiUrl, {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Upload Android QA report', content, branch, ...(sha ? { sha } : {}) })
    });
    if (!saved.ok) throw new Error('GitHub write failed (' + saved.status + '): ' + (await saved.text()).slice(0, 240));
    const result = await saved.json();
    res.json({ ok: true, path: filePath, commit: result.commit?.sha || null });
  } catch (error) {
    console.error('QA report upload failed:', error);
    res.status(502).json({ error: 'GitHub не принял отчёт: ' + String(error.message || error).slice(0, 300) });
  }
});

app.use(express.static(path.join(__dirname, '..', 'dist')));
app.get('/health', (req, res) => res.send('SPACE MYSTERY SERVER ONLINE'));
app.get('/rooms', (req, res) => res.json(publicRoomList()));
server.listen(process.env.PORT || 3000, '0.0.0.0', () => console.log('SPACE MYSTERY SERVER READY'));
