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
const game = createGameSystem(io, rooms);

const COLORS = [
  0x21a8e8, 0xe84b58, 0x50c878, 0xe6b83f, 0x9b70df,
  0xf28b42, 0x48c9b0, 0xe779bd, 0xb6c4d2, 0x8caa42
];

function makeCode() {
  let code;
  do {
    code = crypto.randomBytes(3).toString('hex').toUpperCase();
  } while (rooms.has(code));
  return code;
}

function joinRoom(socket, code, name) {
  const room = rooms.get(code);
  if (!room) return socket.emit('roomError', 'Комната не найдена');
  if (socket.data.roomCode) return socket.emit('roomError', 'Ты уже в комнате');
  if (room.size >= 10) return socket.emit('roomError', 'Комната заполнена');

  const player = {
    id: socket.id,
    name: String(name || 'Игрок').trim().slice(0, 16) || 'Игрок',
    color: COLORS[room.size % COLORS.length],
    x: 900,
    y: 600
  };

  room.set(socket.id, player);
  socket.data.roomCode = code;
  socket.join(code);

  socket.emit('roomJoined', {
    code,
    players: [...room.values()]
  });

  socket.to(code).emit('playerJoined', player);
}

io.on('connection', socket => {
  game.attach(socket);

  socket.on('createRoom', data => {
    const code = makeCode();
    rooms.set(code, new Map());
    joinRoom(socket, code, data?.name);
  });

  socket.on('joinRoom', data => {
    const code = String(data?.code || '').trim().toUpperCase();
    joinRoom(socket, code, data?.name);
  });

  socket.on('move', position => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    const player = room?.get(socket.id);
    if (!player || !position) return;

    const x = Number(position.x);
    const y = Number(position.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    const accepted = game.updatePosition(socket, { x, y });
    if (accepted === false) return;

    if (accepted) {
      player.x = accepted.x;
      player.y = accepted.y;
      if (accepted.corrected) socket.emit('positionCorrected', { x: player.x, y: player.y });
    } else {
      player.x = Math.max(-50, Math.min(40, x));
      player.y = Math.max(-35, Math.min(32, y));
    }

    socket.to(code).emit('playerMoved', {
      id: player.id,
      x: player.x,
      y: player.y,
      color: player.color
    });
  });

  socket.on('disconnect', () => {
    game.removePlayer(socket);

    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room) return;

    room.delete(socket.id);
    socket.to(code).emit('playerLeft', socket.id);

    if (room.size === 0) rooms.delete(code);
  });
});

app.use(express.static(path.join(__dirname, '..', 'dist')));

app.get('/health', (req, res) => {
  res.send('SPACE MYSTERY SERVER ONLINE');
});

server.listen(process.env.PORT || 3000, '0.0.0.0', () => {
  console.log('SPACE MYSTERY SERVER READY');
});
