const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const { createGameSystem } = require('./game');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
const rooms = new Map();
const roomMeta = new Map();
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

function joinRoom(socket, code, name, requirePublic = false) {
  const room = rooms.get(code);
  const meta = roomMeta.get(code) || { isPublic: false, maxPlayers: 10 };
  if (!room) return socket.emit('roomError', 'Комната не найдена');
  if (requirePublic && !meta.isPublic) return socket.emit('roomError', 'Эта комната не открыта для общего списка');
  if (socket.data.roomCode) return socket.emit('roomError', 'Ты уже в комнате');
  if (room.size >= meta.maxPlayers) return socket.emit('roomError', 'Комната заполнена');
  if (game.isMatchActive(code)) return socket.emit('roomError', 'Матч уже начался');
  const player = {
    id: socket.id,
    name: String(name || 'Игрок').trim().slice(0, 16) || 'Игрок',
    color: COLORS[room.size % COLORS.length],
    x: 0, y: -22
  };
  room.set(socket.id, player);
  socket.data.roomCode = code;
  socket.join(code);
  socket.emit('roomJoined', { code, players: [...room.values()], isPublic: Boolean(meta.isPublic), maxPlayers: meta.maxPlayers });
  socket.to(code).emit('playerJoined', player);
  broadcastRoomList();
}

io.on('connection', socket => {
  game.attach(socket);
  socket.on('requestRoomList', () => socket.emit('roomList', publicRoomList()));
  socket.on('createRoom', data => {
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
    if (!game.updatePosition(socket, { x: nextX, y: nextY })) {
      const authoritative = game.getPosition(socket);
      if (authoritative) socket.emit('movementRejected', authoritative);
      return;
    }
    player.x = nextX;
    player.y = nextY;
    socket.to(code).emit('playerMoved', { id: player.id, x: player.x, y: player.y, color: player.color });
  });
  socket.on('startGame', () => setTimeout(broadcastRoomList, 50));

  socket.on('disconnect', () => {
    game.removePlayer(socket);
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room) return;
    room.delete(socket.id);
    socket.to(code).emit('playerLeft', socket.id);
    if (room.size === 0) { rooms.delete(code); roomMeta.delete(code); }
    broadcastRoomList();
  });
});

app.use(express.static(path.join(__dirname, '..', 'dist')));
app.get('/health', (req, res) => res.send('SPACE MYSTERY SERVER ONLINE'));
app.get('/rooms', (req, res) => res.json(publicRoomList()));
server.listen(process.env.PORT || 3000, '0.0.0.0', () => console.log('SPACE MYSTERY SERVER READY'));
