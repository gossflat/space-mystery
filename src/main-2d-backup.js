import Phaser from 'phaser';
import { io } from 'socket.io-client';

let socket = null;
let gameScene = null;
let myId = null;
let connected = false;

const menu = document.createElement('div');
menu.id = 'online-menu';
menu.style.cssText = `
position:fixed;inset:0;z-index:1000;
display:flex;flex-direction:column;justify-content:center;
align-items:center;gap:12px;padding:20px;
background:rgba(5,12,30,.96);color:white;
font-family:Arial;text-align:center;
`;
menu.innerHTML = `
<h1 style="color:#62dfff">SPACE MYSTERY</h1>
<p>ОНЛАЙН</p>
<input id="playerName" placeholder="Твоё имя" value="Игрок"
style="padding:14px;width:230px;border-radius:10px;border:0">
<input id="serverUrl" placeholder="Адрес сервера"
value="http://127.0.0.1:3000"
style="padding:14px;width:230px;border-radius:10px;border:0">
<input id="roomCode" placeholder="Код комнаты"
style="padding:14px;width:230px;border-radius:10px;border:0;text-transform:uppercase">
<button id="createRoom" style="padding:14px;width:260px;background:#1689c9;color:white;border:0;border-radius:10px">СОЗДАТЬ КОМНАТУ</button>
<button id="joinRoom" style="padding:14px;width:260px;background:#1689c9;color:white;border:0;border-radius:10px">ВОЙТИ В КОМНАТУ</button>
<p id="status" style="color:#62dfff">Введи данные для подключения</p>
`;
document.body.appendChild(menu);

function connect(action) {
  const name = document.getElementById('playerName').value.trim() || 'Игрок';
  const url = document.getElementById('serverUrl').value.trim();
  const code = document.getElementById('roomCode').value.trim().toUpperCase();
  const status = document.getElementById('status');

  if (!url) {
    status.textContent = 'Введи адрес сервера';
    return;
  }

  if (action === 'join' && !code) {
    status.textContent = 'Введи код комнаты';
    return;
  }

  status.textContent = 'Подключение...';

  if (socket) socket.disconnect();

  socket = io(url, { transports: ['websocket', 'polling'] });

  socket.once('connect', () => {
    if (action === 'create') {
      socket.emit('createRoom', { name });
    } else {
      socket.emit('joinRoom', { code, name });
    }
  });

  socket.on('connect_error', () => {
    status.textContent = 'Не удалось подключиться к серверу';
  });

  socket.on('roomError', message => {
    status.textContent = message;
  });

  socket.on('roomJoined', data => {
    myId = socket.id;
    connected = true;
    status.textContent = 'Комната: ' + data.code;
    document.getElementById('roomCode').value = data.code;

    if (gameScene) {
      gameScene.startOnline(data.players);
      menu.style.display = 'none';
    }
  });
}

document.getElementById('createRoom').onclick = () => connect('create');
document.getElementById('joinRoom').onclick = () => connect('join');

class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
    this.remotePlayers = new Map();
    this.lastSent = 0;
  }

  create() {
    gameScene = this;

    const g = this.make.graphics({ x: 0, y: 0, add: false });

    g.fillStyle(0xb51f38);
    g.fillRoundedRect(20, 70, 27, 38, 12);
    g.fillRoundedRect(53, 70, 27, 38, 12);
    g.fillStyle(0xe52e4b);
    g.fillRoundedRect(12, 25, 76, 65, 24);
    g.fillRoundedRect(0, 38, 22, 45, 10);
    g.fillRoundedRect(78, 38, 22, 45, 10);
    g.fillStyle(0xf0445c);
    g.fillRoundedRect(20, 0, 60, 42, 20);
    g.fillStyle(0x65dfff);
    g.fillRoundedRect(36, 8, 45, 23, 11);
    g.fillStyle(0xc9f7ff);
    g.fillRoundedRect(43, 10, 15, 5, 3);
    g.generateTexture('player', 100, 115);
    g.destroy();

    const W = 1800;
    const H = 1200;
    this.physics.world.setBounds(0, 0, W, H);
    this.add.rectangle(0, 0, W, H, 0x101a30).setOrigin(0);

    for (let i = 0; i < 250; i++) {
      this.add.circle(
        Phaser.Math.Between(0, W),
        Phaser.Math.Between(0, H),
        Phaser.Math.Between(1, 3),
        0xffffff, 0.6
      );
    }

    const floor = this.add.graphics();
    floor.fillStyle(0x263750);
    floor.fillRect(100, 100, 1600, 1000);
    floor.lineStyle(2, 0x405675, 0.5);

    for (let x = 100; x <= 1700; x += 80) {
      floor.lineBetween(x, 100, x, 1100);
    }
    for (let y = 100; y <= 1100; y += 80) {
      floor.lineBetween(100, y, 1700, y);
    }

    this.makeRoom(450, 390, 400, 280, 'КАФЕТЕРИЙ');
    this.makeRoom(1175, 390, 450, 280, 'РЕАКТОР');
    this.makeRoom(450, 875, 400, 250, 'МЕДБЛОК');
    this.makeRoom(1175, 875, 450, 250, 'СКЛАД');

    const corridors = this.add.graphics();
    corridors.fillStyle(0x344c68);
    corridors.fillRect(650, 330, 300, 120);
    corridors.fillRect(950, 330, 120, 600);
    corridors.fillRect(650, 815, 300, 120);
    corridors.fillRect(650, 570, 600, 120);

    this.player = this.physics.add.sprite(850, 600, 'player');
    this.player.setCollideWorldBounds(true);
    this.player.body.setSize(55, 85);
    this.player.setDepth(10);

    this.cameras.main.setBounds(0, 0, W, H);
    this.cameras.main.startFollow(this.player);
    this.cameras.main.setZoom(0.9);

    this.cursors = this.input.keyboard.createCursorKeys();
    this.keys = this.input.keyboard.addKeys('W,A,S,D');

    this.joyX = 0;
    this.joyY = 0;
    this.joyActive = false;
    this.createJoystick();

    this.add.text(18, 18, 'SPACE MYSTERY 2D', {
      fontSize: '22px', color: '#62dfff', fontStyle: 'bold'
    }).setScrollFactor(0).setDepth(100);

    this.add.text(18, 48, 'ОНЛАЙН РЕЖИМ', {
      fontSize: '14px', color: '#ffffff'
    }).setScrollFactor(0).setDepth(100);

    socket?.on('playerJoined', player => this.addRemotePlayer(player));
    socket?.on('playerMoved', data => {
      const remote = this.remotePlayers.get(data.id);
      if (remote) remote.setPosition(data.x, data.y);
    });
    socket?.on('playerLeft', id => {
      const remote = this.remotePlayers.get(id);
      if (remote) remote.destroy();
      this.remotePlayers.delete(id);
    });
  }

  startOnline(players) {
    players.forEach(player => {
      if (player.id !== myId) this.addRemotePlayer(player);
    });
  }

  addRemotePlayer(player) {
    if (this.remotePlayers.has(player.id)) return;
    const sprite = this.add.sprite(player.x, player.y, 'player')
      .setTint(0x62dfff).setDepth(9);
    this.remotePlayers.set(player.id, sprite);
  }

  makeRoom(x, y, w, h, name) {
    this.add.rectangle(x, y, w, h, 0x344c68)
      .setStrokeStyle(8, 0x7895b5);
    this.add.text(x, y - h / 2 + 35, name, {
      fontSize: '23px', color: '#ffffff', fontStyle: 'bold'
    }).setOrigin(0.5);
  }

  createJoystick() {
    const base = this.add.circle(0, 0, 55, 0xffffff, 0.2)
      .setScrollFactor(0).setDepth(200);
    const knob = this.add.circle(0, 0, 25, 0x62dfff, 0.8)
      .setScrollFactor(0).setDepth(201);

    this.joyBase = base;
    this.joyKnob = knob;

    const place = () => {
      base.setPosition(85, this.scale.height - 90);
      if (!this.joyActive) knob.setPosition(base.x, base.y);
    };

    place();
    this.scale.on('resize', place);

    this.input.on('pointerdown', pointer => {
      if (pointer.x < this.scale.width * 0.5) {
        this.joyActive = true;
        this.moveJoystick(pointer);
      }
    });

    this.input.on('pointermove', pointer => {
      if (this.joyActive && pointer.isDown) this.moveJoystick(pointer);
    });

    this.input.on('pointerup', () => {
      this.joyActive = false;
      this.joyX = 0;
      this.joyY = 0;
      knob.setPosition(base.x, base.y);
    });
  }

  moveJoystick(pointer) {
    const dx = pointer.x - this.joyBase.x;
    const dy = pointer.y - this.joyBase.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const max = 45;
    const scale = distance > max ? max / distance : 1;

    this.joyKnob.setPosition(
      this.joyBase.x + dx * scale,
      this.joyBase.y + dy * scale
    );

    this.joyX = dx / Math.max(distance, 1);
    this.joyY = dy / Math.max(distance, 1);
  }

  update(time) {
    if (!this.player) return;

    let x = 0;
    let y = 0;

    if (this.cursors.left.isDown || this.keys.A.isDown) x = -1;
    if (this.cursors.right.isDown || this.keys.D.isDown) x = 1;
    if (this.cursors.up.isDown || this.keys.W.isDown) y = -1;
    if (this.cursors.down.isDown || this.keys.S.isDown) y = 1;

    if (this.joyActive) {
      x = this.joyX;
      y = this.joyY;
    }

    const length = Math.sqrt(x * x + y * y);
    if (length > 1) {
      x /= length;
      y /= length;
    }

    this.player.setVelocity(x * 230, y * 230);
    if (x < 0) this.player.setFlipX(true);
    if (x > 0) this.player.setFlipX(false);

    if (connected && socket?.connected && time - this.lastSent > 50) {
      this.lastSent = time;
      socket.emit('move', {
        x: this.player.x,
        y: this.player.y
      });
    }
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: document.body,
  backgroundColor: '#080d20',
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: window.innerWidth,
    height: window.innerHeight
  },
  physics: {
    default: 'arcade',
    arcade: { debug: false }
  },
  scene: [GameScene]
});
