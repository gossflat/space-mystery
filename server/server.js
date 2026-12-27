const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const crypto = require('crypto');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

const rooms = new Map();
const { createGameSystem } = require('./game');
const gameSystem = createGameSystem(io, rooms);

function makeCode() {
  let code;
  do {
    code = crypto.randomBytes(3).toString('hex').toUpperCase();
  } while (rooms.has(code));
  return code;
}

io.on('connection', socket => {
  gameSystem.attach(socket);

  socket.on('createRoom', ({ name }) => {
    const code = makeCode();
    rooms.set(code, new Map());
    joinRoom(socket, code, name);
  });

  socket.on('joinRoom', ({ code, name }) => {
    code = String(code || '').toUpperCase().trim();
    if (!rooms.has(code)) {
      socket.emit('roomError', 'Комната не найдена');
      return;
    }
    joinRoom(socket, code, name);
  });

  function joinRoom(client, code, name) {
    const room = rooms.get(code);

    if (room.size >= 10) {
      client.emit('roomError', 'Комната заполнена');
      return;
    }

    if (client.data.roomCode) return;

    const player = {
      id: client.id,
      name: String(name || 'Игрок').slice(0, 16),
      x: 850,
      y: 600
    };

    room.set(client.id, player);
    client.data.roomCode = code;
    client.join(code);

    client.emit('roomJoined', {
      code,
      players: [...room.values()]
    });

    client.to(code).emit('playerJoined', player);
  }

  socket.on('move', position => {
    const code = socket.data.roomCode;
    if (!code || !rooms.has(code)) return;

    const player = rooms.get(code).get(socket.id);
    if (!player) return;

    player.x = Math.max(100, Math.min(1700, Number(position.x) || player.x));
    player.y = Math.max(-800, Math.min(1950, Number(position.y) || player.y));

    gameSystem.updatePosition(socket, player);
    socket.to(code).emit('playerMoved', {
      id: socket.id,
      x: player.x,
      y: player.y
    });
  });

  socket.on('disconnect', () => {
    gameSystem.removePlayer(socket);
    const code = socket.data.roomCode;
    if (!code || !rooms.has(code)) return;

    const room = rooms.get(code);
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
