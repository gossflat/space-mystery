import * as THREE from 'three';
import { io } from 'socket.io-client';

let socket = null;
let myId = null;
let connected = false;
let lastSent = 0;
const remotePlayers = new Map();

document.body.innerHTML = '';

document.body.style.cssText = `
  margin:0;overflow:hidden;background:#050b18;
  width:100%;height:100%;touch-action:none;
`;

const renderer = new THREE.WebGLRenderer({ antialias:true, powerPreference:'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.75));
renderer.setSize(window.innerWidth,window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050b18);
scene.fog = new THREE.Fog(0x050b18,35,75);

const camera = new THREE.PerspectiveCamera(
  48,window.innerWidth/window.innerHeight,0.1,150
);

scene.add(new THREE.HemisphereLight(0x9bcfff,0x182338,2));

const mainLight = new THREE.DirectionalLight(0xffffff,3);
mainLight.position.set(-10,25,12);
mainLight.castShadow = true;
mainLight.shadow.mapSize.set(1024,1024);
mainLight.shadow.bias = -0.0002;
mainLight.shadow.normalBias = 0.04;
mainLight.shadow.radius = 4;
mainLight.shadow.camera.left = -22;
mainLight.shadow.camera.right = 22;
mainLight.shadow.camera.top = 18;
mainLight.shadow.camera.bottom = -18;
mainLight.shadow.camera.near = 0.1;
mainLight.shadow.camera.far = 60;
mainLight.shadow.camera.updateProjectionMatrix();
scene.add(mainLight);

const blueLight = new THREE.PointLight(0x168cff,18,25);
blueLight.position.set(0,5,0);
scene.add(blueLight);

const materials = {
  floor: new THREE.MeshStandardMaterial({color:0x26384c,metalness:0.65,roughness:0.55}),
  wall: new THREE.MeshStandardMaterial({color:0x526b83,metalness:0.7,roughness:0.35}),
  dark: new THREE.MeshStandardMaterial({color:0x101d30,metalness:0.7,roughness:0.4}),
  blue: new THREE.MeshStandardMaterial({color:0x159bd0,metalness:0.6,roughness:0.25,emissive:0x06334c}),
  white: new THREE.MeshStandardMaterial({color:0xc9e5f5,metalness:0.5,roughness:0.3}),
  red: new THREE.MeshStandardMaterial({color:0xd9233e,metalness:0.35,roughness:0.3}),
  visor: new THREE.MeshStandardMaterial({color:0x55dfff,metalness:0.8,roughness:0.12,emissive:0x087ca5}),
  black: new THREE.MeshStandardMaterial({color:0x101722,metalness:0.3,roughness:0.7})
};

const wallColliders = [];

function box(w,h,d,x,y,z,material,cast=true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
  if(material === materials.wall) wallColliders.push({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2});
  mesh.position.set(x,y,z);
  mesh.castShadow = cast;
  mesh.receiveShadow = false;
  scene.add(mesh);
  return mesh;
}

function makeLabel(text,x,z) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#d7f4ff';
  ctx.font = 'bold 52px Arial';
  ctx.textAlign = 'center';
  ctx.fillText(text,256,78);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true}));
  sprite.position.set(x,2.7,z);
  sprite.scale.set(5,1.25,1);
  scene.add(sprite);
}

function room(x,z,w,d,name) {
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w,0.25,d),materials.floor);
  floor.position.set(x,0,z);
  floor.receiveShadow = false;
  scene.add(floor);
  const roomColors = {"КАФЕТЕРИЙ":0xffa64d,"РЕАКТОР":0xff334d,"МЕДБЛОК":0x42ff9b,"СКЛАД":0xb56bff};
  const roomLight = new THREE.PointLight(roomColors[name] || 0x168cff,8,10);
  roomLight.position.set(x,2.5,z);
  scene.add(roomLight);

  const h = 2.8;
  const t = 0.35;
  const doorWidth = 2.8;
  const sideX = x < 0 ? x+w/2 : x-w/2;

  // Верхняя и нижняя стены комнаты
  box(w,h,t,x,h/2,z-d/2,materials.wall);
  box(w,h,t,x,h/2,z+d/2,materials.wall);

  // Наружная боковая стена
  box(t,h,d,x < 0 ? x-w/2 : x+w/2,h/2,z,materials.wall);

  // Внутренняя стена с широким дверным проёмом
  const segment = (d-doorWidth)/2;
  box(t,h,segment,sideX,h/2,z-(doorWidth+segment)/2,materials.wall);
  box(t,h,segment,sideX,h/2,z+(doorWidth+segment)/2,materials.wall);

  // Светящаяся дверная рама
  const frameX = sideX;
  box(0.18,h,0.16,frameX,h/2,z-doorWidth/2,materials.blue,false);
  box(0.18,h,0.16,frameX,h/2,z+doorWidth/2,materials.blue,false);
  box(0.2,0.16,doorWidth,frameX,h-0.08,z,materials.blue,false);

  // Контрастная внутренняя площадка
  box(w-0.8,0.12,d-0.8,x,0.2,z,materials.dark,false);
  makeLabel(name,x,z);
}
function buildShip() {
  // Увеличенное основание корабля
  box(34,0.6,56,0,-0.45,0,materials.dark);
  box(33,0.15,55,0,-0.08,0,materials.floor,false);

  // Двенадцать отсеков корабля
  room(-9,-22,8,7,'ДВИГАТЕЛЬ 1');
  room(9,-22,8,7,'ДВИГАТЕЛЬ 2');

  room(-9,-13,8,7,'ОРУЖЕЙНАЯ');
  room(9,-13,8,7,'НАВИГАЦИЯ');

  // Существующие комнаты сохраняют координаты
  room(-9,-5,8,7,'КАФЕТЕРИЙ');
  room(9,-5,8,7,'РЕАКТОР');

  room(-9,6,8,7,'МЕДБЛОК');
  room(9,6,8,7,'СКЛАД');

  room(-9,14,8,7,'ЭЛЕКТРИКА');
  room(9,14,8,7,'СВЯЗЬ');

  room(-9,23,8,7,'АДМИНИСТРАЦИЯ');
  room(9,23,8,7,'ЩИТЫ');

  // Главный продольный коридор
  box(3,0.18,54,0,0.08,0,materials.blue,false);

  // Поперечные проходы к дверям всех отсеков
  for(const z of [-22,-13,-5,6,14,23]) {
    box(10,0.18,3,0,0.08,z,materials.blue,false);
  }

  // Световые направляющие центрального коридора
  for(let z=-25;z<=25;z+=2) {
    box(0.08,0.08,0.5,-1.25,0.16,z,materials.blue,false);
    box(0.08,0.08,0.5,1.25,0.16,z,materials.blue,false);
  }

  // Наружный корпус
  const h=3.5;
  box(34,h,0.55,0,h/2,-28.5,materials.wall);
  box(34,h,0.55,0,h/2,28.5,materials.wall);
  box(0.55,h,57,-17,h/2,0,materials.wall);
  box(0.55,h,57,17,h/2,0,materials.wall);

  // Светящиеся полосы по периметру
  for(let x=-15;x<=15;x+=2) {
    box(0.12,0.06,0.12,x,0.05,-27.9,materials.blue,false);
    box(0.12,0.06,0.12,x,0.05,27.9,materials.blue,false);
  }

  // Навигационные панели и оборудование в коридоре
  for(const z of [-22,-13,-5,6,14,23]) {
    for(const x of [-2.15,2.15]) {
      box(0.35,1.5,0.7,x,0.85,z,materials.dark);
      box(0.38,0.8,0.08,x,1.05,z,materials.blue,false);

      const lamp = new THREE.PointLight(0x159bd0,2,3);
      lamp.position.set(x,1.8,z);
      scene.add(lamp);
    }
  }

  // Декоративные технические блоки у корпуса
  for(const z of [-24,-16,-8,0,8,16,24]) {
    box(0.5,0.65,1.1,-15.8,0.35,z,materials.dark);
    box(0.5,0.65,1.1,15.8,0.35,z,materials.dark);
    box(0.12,0.25,0.45,-15.5,0.55,z,materials.blue,false);
    box(0.12,0.25,0.45,15.5,0.55,z,materials.blue,false);
  }

  // Звёздное пространство вокруг корабля
  const starGeo = new THREE.BufferGeometry();
  const positions=[];
  for(let i=0;i<800;i++) {
    positions.push(
      (Math.random()-0.5)*130,
      Math.random()*45+5,
      (Math.random()-0.5)*120
    );
  }
  starGeo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({color:0xffffff,size:0.16})
  );
  scene.add(stars);
}
buildShip();

function createCharacter(color=0xd9233e) {
  const group = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({
    color,metalness:0.3,roughness:0.3
  });

  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.62,0.8,5,12),suit
  );
  body.position.y=1.15;
  body.castShadow=true;
  group.add(body);

  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.43,24,16,0,Math.PI*2,0,Math.PI/2),
    materials.visor
  );
  visor.scale.set(1.2,0.65,0.55);
  visor.position.set(0,1.55,0.48);
  group.add(visor);

  const backpack = new THREE.Mesh(
    new THREE.BoxGeometry(0.55,0.85,0.38),materials.dark
  );
  backpack.position.set(0,1.05,-0.55);
  group.add(backpack);

  for(const side of [-1,1]) {
    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19,0.23,0.48,12),suit
    );
    leg.position.set(side*0.3,0.25,0);
    leg.castShadow=true;
    group.add(leg);
  }

  group.traverse(o=>{if(o.isMesh)o.castShadow=true;});
  group.scale.setScalar(1.25);
  scene.add(group);
  return group;
}

const player = createCharacter();
player.position.set(0,0,0);

const menu = document.createElement('div');
menu.style.cssText = `
  position:fixed;inset:0;z-index:10;
  display:flex;flex-direction:column;justify-content:center;
  align-items:center;gap:9px;padding:12px;
  background:linear-gradient(135deg,#061326ee,#101e38ee);
  color:white;font-family:Arial;text-align:center;
`;
menu.innerHTML = `
  <h1 style="color:#62dfff;margin:0;font-size:clamp(25px,5vw,42px)">SPACE MYSTERY</h1>
  <div style="color:#8cb9d8">3D ONLINE</div>
  <input id="playerName" placeholder="Твоё имя" value="Игрок"
    style="padding:11px;width:210px;border-radius:8px;border:1px solid #47708f;background:#142b45;color:white">
  <input id="serverUrl" placeholder="Адрес сервера" value="http://127.0.0.1:3000"
    style="padding:11px;width:210px;border-radius:8px;border:1px solid #47708f;background:#142b45;color:white">
  <input id="roomCode" placeholder="Код комнаты"
    style="padding:11px;width:210px;border-radius:8px;border:1px solid #47708f;background:#142b45;color:white;text-transform:uppercase">
  <button id="createRoom" style="padding:12px;width:235px;border:0;border-radius:8px;background:#087eae;color:white;font-weight:bold">СОЗДАТЬ КОМНАТУ</button>
  <button id="joinRoom" style="padding:12px;width:235px;border:0;border-radius:8px;background:#087eae;color:white;font-weight:bold">ВОЙТИ В КОМНАТУ</button>
  <p id="status" style="color:#62dfff;margin:4px">Введи данные для подключения</p>
`;
document.body.appendChild(menu);

const hud=document.createElement('div');
hud.style.cssText='position:fixed;inset:0;pointer-events:none;display:none;z-index:5;font-family:Arial;color:white;';
hud.innerHTML=`
  <div id="roomInfo" style="position:absolute;top:calc(env(safe-area-inset-top, 0px) + 12px);left:calc(env(safe-area-inset-left, 0px) + 15px);color:#62dfff;font-weight:bold">SPACE MYSTERY 3D</div>
  <div id="gameInfo" style="position:absolute;top:42px;left:15px;color:#ffffff;font-size:13px;font-weight:bold">ОЖИДАНИЕ ИГРЫ</div>
  <button id="startGameButton" style="position:absolute;top:12px;right:15px;padding:12px 18px;border:1px solid #62dfff;border-radius:10px;background:#087eae;color:white;font-weight:bold;pointer-events:auto;display:none">НАЧАТЬ ИГРУ</button>
  <div id="joyBase" style="position:absolute;bottom:calc(env(safe-area-inset-bottom, 0px) + 22px);left:calc(env(safe-area-inset-left, 0px) + 24px);width:110px;height:110px;border-radius:50%;background:#ffffff30;border:2px solid #8bdfff80;pointer-events:auto;touch-action:none">
    <div id="joyKnob" style="position:absolute;left:31px;top:31px;width:48px;height:48px;border-radius:50%;background:#62dfff;box-shadow:0 0 15px #62dfff"></div>
  </div>
  <button id="cameraReset" style="position:absolute;top:calc(env(safe-area-inset-top, 0px) + 52px);right:15px;padding:9px 13px;border:1px solid #62dfff;border-radius:9px;background:#102b46;color:white;font-weight:bold;pointer-events:auto">КАМЕРА ↺</button>
  <button id="actionButton" style="position:absolute;bottom:calc(env(safe-area-inset-bottom, 0px) + 28px);right:calc(env(safe-area-inset-right, 0px) + 28px);width:82px;height:82px;border-radius:50%;background:#147eae;border:2px solid #62dfff;color:white;font-size:12px;font-weight:bold;pointer-events:auto;touch-action:manipulation;box-shadow:0 0 18px #168cff80">⚡<br>ДЕЙСТВИЕ</button>
`;
document.body.appendChild(hud);



const completedTasks = new Set();
let assignedRole = null;
let matchStarted = false;
let taskPending = false;
const taskIds = ['wires', 'reactor', 'medbay', 'storage'];
let currentTask = -1;
let wireStep = 0;

const taskPanel = document.createElement('div');
taskPanel.style.cssText = 'position:fixed;inset:0;z-index:1000;display:none;align-items:center;justify-content:center;background:#000b;padding:20px;box-sizing:border-box;';
taskPanel.innerHTML = `
 <div style="width:min(340px,100%);background:#10263b;border:2px solid #35caff;border-radius:18px;padding:22px;text-align:center;color:white;box-shadow:0 0 30px #168cff66">
  <div style="font-size:20px;font-weight:bold;margin-bottom:12px">РЕМОНТ ЭЛЕКТРИЧЕСТВА</div>
  <div id="taskStatus" style="margin-bottom:20px;color:#9eeaff">Нажимай контакты по порядку</div>
  <div style="display:flex;justify-content:center;gap:14px">
   <button data-wire="0" style="width:65px;height:65px;border:0;border-radius:14px;background:#ed4545;color:white;font-size:25px">●</button>
   <button data-wire="1" style="width:65px;height:65px;border:0;border-radius:14px;background:#258bff;color:white;font-size:25px">●</button>
   <button data-wire="2" style="width:65px;height:65px;border:0;border-radius:14px;background:#f2d52e;color:#222;font-size:25px">●</button>
  </div>
  <button id="closeTaskPanel" style="margin-top:20px;padding:10px 24px;border:1px solid #62dfff;border-radius:10px;background:#173c58;color:white">ЗАКРЫТЬ</button>
 </div>
`;
document.body.appendChild(taskPanel);

const taskStatus = taskPanel.querySelector('#taskStatus');

function closeTaskPanel() {
 taskPanel.style.display = 'none';
 currentTask = -1;
}

taskPanel.querySelector('#closeTaskPanel').addEventListener('click', closeTaskPanel);

taskPanel.querySelectorAll('[data-wire]').forEach(button => {
 button.addEventListener('click', () => {
  if(currentTask < 0) return;
  if(Number(button.dataset.wire) !== wireStep) {
   wireStep = 0;
   taskStatus.textContent = 'Ошибка! Начни сначала.';
   return;
  }
  wireStep++;
  if(wireStep === 3) {
   if(!socket?.connected || !matchStarted || assignedRole !== 'crew') {
    taskStatus.textContent = 'НЕТ ПОДКЛЮЧЕНИЯ К МАТЧУ';
    return;
   }
   taskPending = true;
   taskStatus.textContent = 'ПРОВЕРКА СЕРВЕРОМ...';
   taskPanel.querySelectorAll('[data-wire]').forEach(b=>b.disabled=true);
   socket.emit('completeTask', taskIds[currentTask]);
  } else {
   taskStatus.textContent = 'Верно! Осталось: ' + (3 - wireStep);
  }
 });
});

const actionButton = document.getElementById('actionButton');
const terminals = [[-11,-7.2],[11,-7.2],[-11,3.8],[11,3.8]];

actionButton.addEventListener('click', () => {
 if(taskPanel.style.display === 'flex') return;

 let nearest = -1;
 let distance = Infinity;

 terminals.forEach(([x,z],i) => {
  const d = Math.hypot(player.position.x-x, player.position.z-z);
  if(d < distance) {
   distance = d;
   nearest = i;
  }
 });

 const info = document.getElementById('roomInfo');

 if(distance >= 2.5) {
  info.textContent = 'ПОДОЙДИ К ТЕРМИНАЛУ';
  return;
 }

 if(!matchStarted) {
  info.textContent = 'СНАЧАЛА НАЧНИ МАТЧ';
  return;
 }
 if(assignedRole !== 'crew') {
  info.textContent = 'ЗАДАНИЯ ДОСТУПНЫ ТОЛЬКО ЭКИПАЖУ';
  return;
 }
 if(completedTasks.has(nearest)) {
  info.textContent = 'ЗАДАНИЕ УЖЕ ВЫПОЛНЕНО';
  return;
 }

 currentTask = nearest;
 wireStep = 0;
 taskPending = false;
 taskPanel.querySelectorAll('[data-wire]').forEach(b=>b.disabled=false);
 taskStatus.textContent = 'Нажимай контакты по порядку';
 taskPanel.style.display = 'flex';
});

let joyX=0,joyY=0,joyActive=false;
const base=document.getElementById('joyBase');
const knob=document.getElementById('joyKnob');

function moveJoy(e) {
  const r=base.getBoundingClientRect();
  const dx=e.clientX-(r.left+r.width/2);
  const dy=e.clientY-(r.top+r.height/2);
  const len=Math.hypot(dx,dy);
  const scale=len>38?38/len:1;
  joyX=dx/Math.max(len,1);
  joyY=dy/Math.max(len,1);
  knob.style.left=(31+dx*scale)+'px';
  knob.style.top=(31+dy*scale)+'px';
}

base.addEventListener('pointerdown',e=>{
  joyActive=true;
  base.setPointerCapture(e.pointerId);
  moveJoy(e);
});
base.addEventListener('pointermove',e=>{
  if(joyActive)moveJoy(e);
});
function stopJoy(){
  joyActive=false;joyX=0;joyY=0;
  knob.style.left='31px';knob.style.top='31px';
}
base.addEventListener('pointerup',stopJoy);
base.addEventListener('pointercancel',stopJoy);

const keys={};
const PLAYER_RADIUS = 0.55;
function collidesAt(x,z) {
  for(const wall of wallColliders) {
    const nearestX = THREE.MathUtils.clamp(x,wall.minX,wall.maxX);
    const nearestZ = THREE.MathUtils.clamp(z,wall.minZ,wall.maxZ);
    const dx=x-nearestX, dz=z-nearestZ;
    if(dx*dx+dz*dz < PLAYER_RADIUS*PLAYER_RADIUS) return true;
  }
  return false;
}
window.addEventListener('keydown',e=>keys[e.key.toLowerCase()]=true);
window.addEventListener('keyup',e=>keys[e.key.toLowerCase()]=false);

function worldPosition(x,y) {
  return {x:(x-900)/50,z:(y-600)/50};
}

function addRemote(p) {
  if(p.id===myId||remotePlayers.has(p.id))return;
  const remote=createCharacter(0x20bde8);
  const pos=worldPosition(p.x,p.y);
  remote.position.set(pos.x,0,pos.z);
  remotePlayers.set(p.id,remote);
}

function connect(action) {
  const name=document.getElementById('playerName').value.trim()||'Игрок';
  const url=document.getElementById('serverUrl').value.trim();
  const code=document.getElementById('roomCode').value.trim().toUpperCase();
  const status=document.getElementById('status');

  if(!url){status.textContent='Введи адрес сервера';return;}
  if(action==='join'&&!code){status.textContent='Введи код комнаты';return;}

  status.textContent='Подключение...';
  if(socket)socket.disconnect();
  socket=io(url,{transports:['websocket','polling']});

  socket.once('connect',()=>{
    if(action==='create')socket.emit('createRoom',{name});
    else socket.emit('joinRoom',{code,name});
  });

  socket.on('connect_error',()=>{
    status.textContent='Не удалось подключиться к серверу';
  });
  socket.on('roomError',message=>status.textContent=message);

  socket.on('roomJoined',data=>{
    myId=socket.id;
    connected=true;
    document.getElementById('roomCode').value=data.code;
    document.getElementById('roomInfo').textContent='КОМНАТА: '+data.code;
    status.textContent='Комната: '+data.code;
    data.players.forEach(addRemote);
    document.getElementById('startGameButton').style.display =
      data.players[0]?.id === myId ? 'block' : 'none';
    document.getElementById('gameInfo').textContent =
      'ИГРОКОВ: ' + data.players.length + ' • ОЖИДАНИЕ';
    menu.style.display='none';
    hud.style.display='block';
  });

  socket.on('roleAssigned',data=>{
    assignedRole = data.role;
    const role = data.role === 'impostor' ? 'ПРЕДАТЕЛЬ' : 'ЧЛЕН ЭКИПАЖА';
    const tasks = data.tasks?.length || 0;
    document.getElementById('gameInfo').textContent =
      role + (data.role === 'crew' ? ' • ЗАДАНИЙ: ' + tasks : ' • УСТРАНЯЙ И САБОТИРУЙ');
    document.getElementById('startGameButton').style.display='none';
  });

  socket.on('gameStarted',data=>{
    matchStarted = true;
    document.getElementById('gameInfo').textContent =
      'МАТЧ НАЧАЛСЯ • ЗАДАНИЯ: ' + data.completedTasks + '/' + data.totalTasks;
    document.getElementById('startGameButton').style.display='none';
  });

  socket.on('taskCompleted',data=>{
    const index = taskIds.indexOf(data.taskId);
    if(index !== -1) completedTasks.add(index);
    taskPending = false;
    taskPanel.querySelectorAll('[data-wire]').forEach(b=>b.disabled=false);
    taskStatus.textContent = 'ЦЕПЬ ВОССТАНОВЛЕНА! ЗАДАНИЕ ЗАСЧИТАНО';
    document.getElementById('roomInfo').textContent = 'ЗАДАНИЯ: ' + completedTasks.size + '/4';
    setTimeout(closeTaskPanel, 900);
  });

  socket.on('taskProgress',data=>{
    document.getElementById('gameInfo').textContent =
      'ПРОГРЕСС ЗАДАНИЙ: ' + data.completed + '/' + data.total;
  });

  socket.on('gameError',message=>{
    document.getElementById('gameInfo').textContent=message;
    if(taskPending) {
      taskPending = false;
      taskPanel.querySelectorAll('[data-wire]').forEach(b=>b.disabled=false);
      taskStatus.textContent = message;
    }
  });

  socket.on('gameEnded',data=>{
    matchStarted = false;
    document.getElementById('gameInfo').textContent =
      (data.winner === 'crew' ? 'ПОБЕДА ЭКИПАЖА' : 'ПОБЕДА ПРЕДАТЕЛЕЙ') +
      ' • ' + data.reason;
  });

  socket.on('playerJoined',p=>{
    addRemote(p);
    if(document.getElementById('startGameButton').style.display !== 'none') {
      document.getElementById('gameInfo').textContent =
        'ИГРОКОВ В КОМНАТЕ: ' + remotePlayers.size + 1;
    }
  });
  socket.on('playerMoved',data=>{
    const remote=remotePlayers.get(data.id);
    if(remote){
      const pos=worldPosition(data.x,data.y);
      remote.position.x=pos.x;
      remote.position.z=pos.z;
    }
  });
  socket.on('playerLeft',id=>{
    const remote=remotePlayers.get(id);
    if(remote)scene.remove(remote);
    remotePlayers.delete(id);
  });
}

document.getElementById('createRoom').onclick=()=>connect('create');
document.getElementById('joinRoom').onclick=()=>connect('join');

document.getElementById('startGameButton').addEventListener('click',()=>{
  if(socket?.connected) socket.emit('startGame');
});

const clock=new THREE.Clock();
const cameraTarget=new THREE.Vector3();
const cameraGoal=new THREE.Vector3();

let cameraYaw=0;
let cameraPitch=0.72;
let cameraDistance=22.5;
const cameraPointers=new Map();
let pinchDistance=0;

renderer.domElement.style.touchAction='none';

renderer.domElement.addEventListener('pointerdown',e=>{
  if(e.clientX < window.innerWidth*0.42) return;

  cameraPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  renderer.domElement.setPointerCapture(e.pointerId);

  if(cameraPointers.size===2){
    const points=[...cameraPointers.values()];
    pinchDistance=Math.hypot(points[0].x-points[1].x,points[0].y-points[1].y);
  }
});

renderer.domElement.addEventListener('pointermove',e=>{
  const previous=cameraPointers.get(e.pointerId);
  if(!previous) return;

  const dx=e.clientX-previous.x;
  const dy=e.clientY-previous.y;

  cameraPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});

  if(cameraPointers.size>=2){
    const points=[...cameraPointers.values()];
    const distance=Math.hypot(
      points[0].x-points[1].x,
      points[0].y-points[1].y
    );

    if(pinchDistance>0 && distance>0){
      cameraDistance=THREE.MathUtils.clamp(
        cameraDistance*pinchDistance/distance,7,34
      );
    }
    pinchDistance=distance;
  }else{
    cameraYaw-=dx*0.006;
    cameraPitch=THREE.MathUtils.clamp(
      cameraPitch+dy*0.004,0.18,1.3
    );
  }
});

function stopCameraPointer(e){
  cameraPointers.delete(e.pointerId);
  if(cameraPointers.size<2) pinchDistance=0;
}

renderer.domElement.addEventListener('pointerup',stopCameraPointer);
renderer.domElement.addEventListener('pointercancel',stopCameraPointer);

document.getElementById('cameraReset').addEventListener('click',()=>{
  cameraYaw=0;
  cameraPitch=0.72;
  cameraDistance=22.5;
});


function animate() {
  requestAnimationFrame(animate);
  const dt=Math.min(clock.getDelta(),0.05);

  let x=0,z=0;
  if(keys.a||keys.arrowleft)x=-1;
  if(keys.d||keys.arrowright)x=1;
  if(keys.w||keys.arrowup)z=-1;
  if(keys.s||keys.arrowdown)z=1;

  if(joyActive){x=joyX;z=joyY;}

  const length=Math.hypot(x,z);
  if(length>1){x/=length;z/=length;}

  // Движение относительно направления камеры
  const cameraMoveX=x*Math.cos(cameraYaw)-z*Math.sin(cameraYaw);
  const cameraMoveZ=x*Math.sin(cameraYaw)+z*Math.cos(cameraYaw);

  const nextX=THREE.MathUtils.clamp(player.position.x+cameraMoveX*7*dt,-15.5,15.5);
  const nextZ=THREE.MathUtils.clamp(player.position.z+cameraMoveZ*7*dt,-27,27);
  if(!collidesAt(nextX,player.position.z)) player.position.x=nextX;
  if(!collidesAt(player.position.x,nextZ)) player.position.z=nextZ;

  if(cameraMoveX||cameraMoveZ){
    player.rotation.y=Math.atan2(cameraMoveX,cameraMoveZ);
  }

  // Анимация ног
  const t=clock.elapsedTime;
  player.children[3].rotation.x=Math.sin(t*12)*0.35*(Math.abs(x)+Math.abs(z));
  player.children[4].rotation.x=-Math.sin(t*12)*0.35*(Math.abs(x)+Math.abs(z));

  cameraGoal.set(
    player.position.x,
    1.2,
    player.position.z
  );
  cameraTarget.lerp(cameraGoal,0.12);

  const horizontalDistance=cameraDistance*Math.cos(cameraPitch);
  const desiredCameraPosition=new THREE.Vector3(
    cameraTarget.x+Math.sin(cameraYaw)*horizontalDistance,
    cameraTarget.y+Math.sin(cameraPitch)*cameraDistance,
    cameraTarget.z+Math.cos(cameraYaw)*horizontalDistance
  );

  camera.position.lerp(desiredCameraPosition,0.12);
  camera.lookAt(cameraTarget);

  if(connected&&socket?.connected&&performance.now()-lastSent>50){
    lastSent=performance.now();
    socket.emit('move',{
      x:900+player.position.x*50,
      y:600+player.position.z*50
    });
  }

  renderer.render(scene,camera);
}
animate();

window.addEventListener('resize',()=>{
  camera.aspect=window.innerWidth/window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth,window.innerHeight);
});
