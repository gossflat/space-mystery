import * as THREE from 'three';
import { io } from 'socket.io-client';

const $ = (tag, style = '', html = '') => {
  const e = document.createElement(tag);
  e.style.cssText = style;
  e.innerHTML = html;
  document.body.appendChild(e);
  return e;
};

document.body.style.cssText = 'margin:0;overflow:hidden;background:#050914;color:white;font-family:Arial,sans-serif;touch-action:none;';
try { screen.orientation?.lock?.('landscape').catch(()=>{}); } catch {}

const css = document.createElement('style');
css.textContent = `
*{box-sizing:border-box}
button,input{font:inherit}
button{border:1px solid #54718c;background:#142b40;color:white;border-radius:10px;padding:10px 14px;font-weight:bold}
button:active{background:#28628b}
.panel{background:#071522ed;border:1px solid #31516c;border-radius:14px;padding:14px;box-shadow:0 8px 30px #0009}
.action{background:#164f70;border-color:#4ba4d5}
.danger{background:#792c38;border-color:#dc6877}
.good{background:#17634f;border-color:#54c9a2}
input{background:#0b1c2b;color:white;border:1px solid #54718c;border-radius:9px;padding:11px;width:100%;margin:5px 0}
#taskList button{display:block;width:100%;margin:5px 0;text-align:left}
`;
document.head.appendChild(css);

const overlay = $('div','position:fixed;inset:0;z-index:20;display:flex;align-items:center;justify-content:center;background:radial-gradient(#16334c,#030811);padding:16px;overflow:auto;');
overlay.innerHTML = `
<div class="panel" style="width:min(440px,96vw);text-align:center">
<h1 style="color:#67d8ff;margin:5px">SPACE MYSTERY</h1>
<div style="color:#9bb8cc;margin-bottom:15px">3D MULTIPLAYER</div>
<input id="playerName" maxlength="16" placeholder="Имя игрока" value="Игрок">
<input id="serverUrl" placeholder="Адрес сервера" value="https://space-mystery-vc57.onrender.com">
<div style="display:flex;gap:8px;margin:8px 0">
<button id="onlineMode" style="flex:1" class="action">Интернет</button>
<button id="lanMode" style="flex:1">Локальный Wi-Fi</button>
</div>
<input id="roomCode" maxlength="8" placeholder="Код комнаты">
<div style="display:flex;gap:8px;margin-top:8px">
<button id="createRoom" style="flex:1" class="good">Создать комнату</button>
<button id="joinRoom" style="flex:1" class="action">Войти</button>
</div>
<div id="connectInfo" style="font-size:13px;color:#9bb8cc;margin-top:12px">Выбери режим подключения</div>
<div style="font-size:12px;color:#829caf;margin-top:12px">Для Wi-Fi: запусти сервер на телефоне-хосте и введи его локальный IP с портом 3000.</div>
</div>`;

const byId = id => document.getElementById(id);
let localMode = false;
byId('onlineMode').onclick = () => {
  localMode = false;
  byId('serverUrl').value = 'https://space-mystery-vc57.onrender.com';
  byId('onlineMode').className = 'action';
  byId('lanMode').className = '';
  byId('connectInfo').textContent = 'Подключение через интернет';
};
byId('lanMode').onclick = () => {
  localMode = true;
  byId('serverUrl').value = 'http://192.168.1.100:3000';
  byId('onlineMode').className = '';
  byId('lanMode').className = 'action';
  byId('connectInfo').textContent = 'Укажи IP телефона, на котором запущен сервер.';
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x030916);
scene.fog = new THREE.Fog(0x030916, 38, 100);

const camera = new THREE.PerspectiveCamera(62, innerWidth/innerHeight, .1, 180);
camera.position.set(0, 23, 24);
camera.lookAt(0,0,0);

const renderer = new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
renderer.domElement.style.position = 'fixed';
renderer.domElement.style.inset = '0';

scene.add(new THREE.HemisphereLight(0x9bcfff,0x18202d,2.1));
const sun = new THREE.DirectionalLight(0xb8dcff,2.2);
sun.position.set(-12,25,10);
sun.castShadow = true;
scene.add(sun);

const mat = (color,roughness=.8,metalness=.1) =>
  new THREE.MeshStandardMaterial({color,roughness,metalness});
const floorMat = mat(0x263849);
const wallMat = mat(0x64798b);
const darkMat = mat(0x101e2b);
const trimMat = mat(0x36a5c7,.35,.6);
const glowMat = new THREE.MeshBasicMaterial({color:0x39cfff});
const roomLabels = [];

function box(x,y,z,w,h,d,m,collide=false) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);
  mesh.position.set(x,y,z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  if (collide) colliders.push({x,z,w,d});
  return mesh;
}
const colliders = [];

function room(x,z,w,d,name,color=0x263849) {
  box(x,-.25,z,w,.5,d,mat(color));
  const t=.38;
  box(x-w/2,1.5,z,w,t,.35,wallMat,true);
  box(x+w/2,1.5,z,w,t,.35,wallMat,true);
  box(x,1.5,z-d/2,.35,t,d,wallMat,true);
  box(x,1.5,z+d/2,.35,t,d,wallMat,true);
  // Door frames
  for (const side of [-1,1]) {
    box(x+side*w/2,1.5,z-d/2,.65,3,.6,trimMat);
  }
  const label = makeText(name,0x9eeaff);
  label.position.set(x,2.1,z);
  scene.add(label);
  roomLabels.push(label);
}

function makeText(text,color=0xffffff) {
  const c=document.createElement('canvas');
  c.width=512;c.height=128;
  const ctx=c.getContext('2d');
  ctx.fillStyle='#061522dd';
  ctx.fillRect(0,0,512,128);
  ctx.fillStyle='#'+color.toString(16).padStart(6,'0');
  ctx.font='bold 54px Arial';
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillText(text,256,64);
  const tex=new THREE.CanvasTexture(c);
  const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true}));
  sprite.scale.set(5,1.25,1);
  return sprite;
}

function terminal(x,z,color=0x39d9ff) {
  box(x,.65,z,.85,1.3,.55,darkMat);
  box(x,.95,z-.3,.65,.42,.08,new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:1.5}));
  box(x,.08,z,.95,.16,.7,wallMat);
}
function crate(x,z) {
  box(x,.55,z,1.25,1.1,1.1,mat(0x806344));
  box(x,.57,z,.12,1.12,1.13,mat(0xb08a58));
  box(x,.57,z,1.27,1.12,.12,mat(0xb08a58));
}
function buildShip() {
  // Main floor and central corridor
  box(0,-.55,0,35,.25,59,mat(0x0d1b28));
  box(0,-.2,0,3.8,.35,57,floorMat);
  for(let z=-27;z<=27;z+=3) {
    box(0,.01,z,3.7,.025,.045,mat(0x4c7188));
  }

  const rooms=[
    [-9,-22,14,9,'НИЖНИЙ ДВИГАТЕЛЬ'],
    [9,-22,14,9,'ВЕРХНИЙ ДВИГАТЕЛЬ'],
    [-9,-13,14,9,'ОРУЖЕЙНАЯ'],
    [9,-13,14,9,'НАВИГАЦИЯ'],
    [-9,-5,14,9,'КАФЕТЕРИЙ'],
    [9,-5,14,9,'РЕАКТОР'],
    [-9,6,14,12,'МЕДБЛОК'],
    [9,6,14,12,'СКЛАД'],
    [-9,14,14,8,'ЭЛЕКТРИКА'],
    [9,14,14,8,'СВЯЗЬ'],
    [-9,23,14,8,'АДМИНИСТРАЦИЯ'],
    [9,23,14,8,'ЩИТЫ']
  ];
  for(const r of rooms) room(...r);

  // Connectors between central hall and room doors
  for(const z of [-22,-13,-5,6,14,23]) {
    box(-2.6,-.22,z,2,.32,2.2,floorMat);
    box(2.6,-.22,z,2,.32,2.2,floorMat);
  }

  // Reactor machinery
  for(let i=0;i<4;i++) {
    const a=i*Math.PI/2;
    const m=box(9+Math.cos(a)*2,.9,-5+Math.sin(a)*2,.65,2,.65,mat(0x6a8294,.35,.7));
    m.rotation.y=a;
  }
  // Cafeteria tables and chairs
  for(const x of [-12,-6]) for(const z of [-7,-3]) {
    box(x,.8,z,2,.25,1.5,mat(0x7895a9));
    for(const dx of [-1,1]) box(x+dx,.35,z, .35,.6,.35,trimMat);
  }
  // Storage crates
  for(let x=6;x<=12;x+=2) for(let z=4;z<=8;z+=2) crate(x,z);
  // Engines
  for(const z of [-22,-21]) {
    box(-9,.65,z,3,1.2,2,mat(0x455b70));
    box(9,.65,z,3,1.2,2,mat(0x455b70));
  }
  // Medical beds
  for(const x of [-11,-7]) {
    box(x,.45,6,1.5,.4,3,mat(0xc7dce5));
    box(x,.7,4.7,1.3,.2,.6,mat(0x5ca7bf));
  }
  // Electrical panels and admin consoles
  for(const x of [-12,-9,-6]) terminal(x,14,0xffc65c);
  for(const x of [-11,-7]) terminal(x,23,0x50e4b2);
  // Weapons
  for(let x=-13;x<=-5;x+=2) {
    box(x,.55,-13,1.1,1.1,.7,mat(0x465b6b));
  }
  // Shields
  for(let x=6;x<=12;x+=2) terminal(x,23,0x5bcaff);
  // Communications
  terminal(9,14,0x52e6bb);
  // Navigation
  terminal(9,-13,0x65d9ff);
  terminal(11,-12,0xffc65c);
  // Security
  terminal(-12,10,0x67d9ff);
  // Oxygen
  terminal(-11,-5,0x7affb0);
  // Lights along corridors
  for(let z=-25;z<=25;z+=5) {
    box(0,2.5,z,1.1,.08,.25,new THREE.MeshBasicMaterial({color:0x6fcfff}));
  }
  // Outer hull edges
  for(const x of [-17,17]) box(x,1,0,.4,2,58,wallMat,true);
  for(const z of [-29,29]) box(0,1,z,34,2,.4,wallMat,true);
}
buildShip();

// Space background
const starGeo=new THREE.BufferGeometry();
const starPositions=[];
for(let i=0;i<900;i++) starPositions.push((Math.random()-.5)*180,Math.random()*75-8,(Math.random()-.5)*180);
starGeo.setAttribute('position',new THREE.Float32BufferAttribute(starPositions,3));
scene.add(new THREE.Points(starGeo,new THREE.PointsMaterial({color:0xb8dfff,size:.16})));

function createCharacter(color=0x22a9e8) {
  const g=new THREE.Group();
  const body=new THREE.Mesh(new THREE.CapsuleGeometry(.48,.95,5,10),mat(color,.45,.2));
  body.position.y=.9;body.castShadow=true;g.add(body);
  const visor=new THREE.Mesh(new THREE.SphereGeometry(.34,16,12),new THREE.MeshStandardMaterial({color:0xbcefff,metalness:.45,roughness:.18}));
  visor.scale.set(1,.65,.35);visor.position.set(0,1.25,.39);g.add(visor);
  const pack=box(0,0,0,.42,.7,.25,mat(0x233d50));
  pack.position.set(0,.85,-.42);g.add(pack);
  return g;
}

const player=createCharacter(0x21a8e8);
scene.add(player);
player.position.set(0,0,0);
const remotePlayers=new Map();
const bodyMeshes=new Map();
let socket=null, myId=null, myRole='crew', matchStarted=false;
let roomPlayers=[], isRoomHost=false, currentRoomCode='';
let assignedTasks=[], completedTasks=0,totalTasks=0;
let gameState=null, currentTask=null, ventId=null, lastMove=0;
let playerColor=0x21a8e8;

const hud=$('div','position:fixed;inset:0;z-index:5;pointer-events:none;');
hud.innerHTML=`
<div id="topInfo" class="panel" style="position:absolute;top:8px;left:8px;font-size:13px;max-width:65vw">Ожидание подключения</div>
<div id="taskInfo" class="panel" style="position:absolute;top:8px;right:8px;font-size:13px;text-align:right;max-width:38vw">Задания: 0/0</div>
<div id="message" style="position:absolute;top:75px;left:50%;transform:translateX(-50%);background:#071522dd;padding:8px 14px;border-radius:10px;display:none;text-align:center"></div>
<div id="controls" style="position:absolute;bottom:12px;left:12px;display:flex;gap:8px;pointer-events:auto;flex-wrap:wrap;max-width:75vw"></div>
<div id="stick" style="position:absolute;bottom:18px;right:18px;width:116px;height:116px;border:2px solid #9edaff77;border-radius:50%;background:#10283b99;pointer-events:auto;touch-action:none">
<div id="knob" style="position:absolute;width:44px;height:44px;left:34px;top:34px;border-radius:50%;background:#6dcfffaa;border:2px solid #d5f5ff"></div></div>
<div id="taskPanel" class="panel" style="display:none;pointer-events:auto;position:absolute;inset:10%;max-width:440px;margin:auto;overflow:auto;text-align:center"></div>
<div id="meetingPanel" class="panel" style="display:none;pointer-events:auto;position:absolute;inset:5%;max-width:500px;margin:auto;overflow:auto;text-align:center"></div>
`;
const topInfo=byId('topInfo'),taskInfo=byId('taskInfo'),message=byId('message');
const controls=byId('controls'),stick=byId('stick'),knob=byId('knob');
const taskPanel=byId('taskPanel'),meetingPanel=byId('meetingPanel');

const lobbyPanel=document.createElement('div');
lobbyPanel.style.cssText='display:none;position:fixed;inset:0;z-index:30;background:#030b13dd;align-items:center;justify-content:center;padding:18px;overflow:auto;';
lobbyPanel.innerHTML=
  '<div class="panel" style="width:min(420px,96vw);text-align:center;padding:22px">' +
  '<h2 style="color:#67d8ff">ЛОББИ КОМНАТЫ</h2>' +
  '<p style="color:#9bb8cc;margin-bottom:5px">Код для подключения друзей</p>' +
  '<div id="lobbyCode" style="font-size:30px;font-weight:bold;letter-spacing:5px;color:#fff;margin:8px"></div>' +
  '<div id="lobbyCount" style="color:#9bb8cc;margin:12px"></div>' +
  '<div id="lobbyPlayers" style="text-align:left;background:#10283b;padding:12px;border-radius:10px;min-height:55px"></div>' +
  '<p id="lobbyHint" style="color:#9bb8cc;font-size:13px">Ожидание игроков...</p>' +
  '<button id="lobbyStart" class="good" style="width:100%;margin-top:8px">НАЧАТЬ МАТЧ</button>' +
  '</div>';
document.body.appendChild(lobbyPanel);

function renderLobby() {
  const list=byId('lobbyPlayers');
  list.innerHTML='';
  roomPlayers.forEach((p,i)=>{
    const item=document.createElement('div');
    item.style.cssText='padding:8px;border-bottom:1px solid #29465b;color:#e5f5ff';
    item.textContent=(i===0?'★ ':'')+(p.name||'Игрок')+(p.id===myId?' (ты)':'');
    list.appendChild(item);
  });
  byId('lobbyCode').textContent=currentRoomCode||'—';
  byId('lobbyCount').textContent='Игроков: '+roomPlayers.length+'/10';
  byId('lobbyHint').textContent=isRoomHost
    ? (roomPlayers.length<2?'Пригласи хотя бы одного игрока':'Ты создатель комнаты. Можно начинать!')
    : 'Ожидание запуска матча создателем комнаты';
  const start=byId('lobbyStart');
  start.style.display=isRoomHost?'block':'none';
  start.disabled=roomPlayers.length<2;
  start.textContent=roomPlayers.length<2?'ОЖИДАНИЕ ИГРОКОВ':'НАЧАТЬ МАТЧ';
  start.onclick=()=>{
    if(!isRoomHost){say('Запустить матч может только создатель');return;}
    if(roomPlayers.length<2){say('Нужно минимум 2 игрока');return;}
    start.disabled=true;
    start.textContent='ЗАПУСК...';
    socket.emit('startGame');
  };
}

function openLobby(d) {
  currentRoomCode=d?.code||'';
  roomPlayers=Array.isArray(d?.players)?d.players:[];
  isRoomHost=roomPlayers.length>0&&roomPlayers[0].id===myId;
  overlay.style.display='none';
  lobbyPanel.style.display='flex';
  renderLobby();
}

function say(t) {
  message.textContent=t;message.style.display='block';
  clearTimeout(say.timer);say.timer=setTimeout(()=>message.style.display='none',2800);
}
function button(text,fn,cls='') {
  const b=document.createElement('button');b.textContent=text;
  if(cls)b.className=cls;b.onclick=fn;controls.appendChild(b);return b;
}
function worldPosition(x,y) { return {x:(x-900)/50,z:(y-600)/50}; }
function serverPosition() { return {x:900+player.position.x*50,y:600+player.position.z*50}; }
function distance(a,b) { return Math.hypot(a.x-b.x,a.z-b.z); }

function nearestPlayer() {
  let best=null,bd=Infinity;
  for(const [id,p] of remotePlayers) {
    if(p.data?.alive===false) continue;
    const d=distance(player.position,p.mesh.position);
    if(d<bd){bd=d;best={id,d};}
  }
  return best;
}
function refreshControls() {
  controls.innerHTML='';
  if(!matchStarted)return;
  button('Задания',showTaskList);
  button('Собрание',()=>socket?.emit('callMeeting'),'action');
  if(myRole==='impostor'||myRole==='imposter') {
    button('Устранить',()=>{
      const n=nearestPlayer();
      if(n&&n.d<2.2) socket.emit('eliminatePlayer',n.id);
      else say('Подойди ближе к игроку');
    },'danger');
    button('Саботаж',showSabotage,'danger');
    button(ventId?'Выйти из вентиляции':'Вентиляция',()=>{
      if(ventId){socket.emit('leaveVent');ventId=null;}
      else {
        const v=nearestVent();
        if(v)socket.emit('useVent',v.id);
        else say('Рядом нет вентиляции');
      }
    });
  }
  button('Сообщить о теле',()=>{
    const b=nearestBody();
    if(b)socket.emit('reportBody',b.id);
    else say('Рядом нет тела');
  },'action');
  button('Действие',nearbyAction);
}
function showSabotage() {
  const types=[['Реактор','reactor'],['Свет','lights'],['Кислород','oxygen'],['Связь','communications']];
  taskPanel.style.display='block';
  taskPanel.innerHTML='<h2>САБОТАЖ</h2><p>Выбери систему для саботажа</p>';
  for(const [label,id] of types) {
    const b=document.createElement('button');b.textContent=label;b.style.margin='5px';
    b.onclick=()=>{socket.emit('sabotage',id);taskPanel.style.display='none';};
    taskPanel.appendChild(b);
  }
  const close=document.createElement('button');close.textContent='Закрыть';close.onclick=()=>taskPanel.style.display='none';taskPanel.appendChild(close);
}
function nearestVent() {
  const vents=[
    ['vent1',-9,14],['vent2',0,6],['vent3',9,-5],
    ['vent4',-9,23],['vent5',0,14],['vent6',9,23]
  ];
  let best=null,bd=Infinity;
  for(const [id,x,z] of vents){const d=distance(player.position,{x,z});if(d<bd){bd=d;best={id,d};}}
  return bd<2.2?best:null;
}
function nearestBody() {
  let best=null,bd=Infinity;
  for(const [id,m] of bodyMeshes){const d=distance(player.position,m.position);if(d<bd){bd=d;best={id,d};}}
  return bd<2.5?best:null;
}
function nearbyAction() {
  if(myRole==='impostor'||myRole==='imposter'){say('Используй кнопки предателя');return;}
  const task=assignedTasks.find(t=>!t.done && distance(player.position,worldPosition(t.x,t.y))<2.8);
  if(task){openTask(task);return;}
  if(gameState?.sabotage) {
    const s=gameState.sabotage;
    const loc={reactor:{x:9,z:-5},lights:{x:0,z:6},oxygen:{x:-9,z:-5},communications:{x:9,z:14}}[s.type||s];
    if(loc&&distance(player.position,loc)<3){socket.emit('fixSabotage',s.type||s);return;}
  }
  say('Нет доступного действия рядом');
}
function showTaskList() {
  taskPanel.style.display='block';
  taskPanel.innerHTML='<h2>ЗАДАНИЯ ЭКИПАЖА</h2><div id="taskList"></div>';
  const list=taskPanel.querySelector('#taskList');
  if(!assignedTasks.length)list.innerHTML='<p>Задания ещё не получены. Возможно, ты предатель.</p>';
  for(const t of assignedTasks) {
    const b=document.createElement('button');
    b.textContent=(t.done?'✓ ':'□ ')+t.name+' — '+t.room;
    b.disabled=!!t.done;b.onclick=()=>openTask(t);
    list.appendChild(b);
  }
  const close=document.createElement('button');close.textContent='Закрыть';close.onclick=()=>taskPanel.style.display='none';taskPanel.appendChild(close);
}
function openTask(task) {
  if(myRole==='impostor'||myRole==='imposter'){say('Предатель не выполняет задания');return;}
  currentTask=task;
  taskPanel.style.display='block';
  taskPanel.innerHTML=`<h2>${task.name||'ЗАДАНИЕ'}</h2><p>${task.room||''}</p><div id="mini"></div><button id="taskClose">Отмена</button>`;
  byId('taskClose').onclick=()=>taskPanel.style.display='none';
  const mini=taskPanel.querySelector('#mini');
  const finish=()=>{
    socket.emit('completeTask',task.id);
    taskPanel.style.display='none';
  };
  const id=task.id;
  if(id==='wires') {
    mini.innerHTML='<p>Соедини провода в правильном порядке</p>';
    let seq=[],target=[0,1,2,3];
    for(let i=0;i<4;i++){
      const b=document.createElement('button');b.textContent=['Красный','Синий','Жёлтый','Зелёный'][i];
      b.style.margin='5px';b.style.background=['#9c3540','#245e9a','#9b8428','#277c54'][i];
      b.onclick=()=>{seq.push(i);b.disabled=true;if(seq.length===4){if(seq.every((v,j)=>v===target[j]))finish();else say('Попробуй ещё раз');}};
      mini.appendChild(b);
    }
  } else if(id==='reactor'||id==='oxygen') {
    mini.innerHTML='<p>Нажми кнопки в последовательности 1 → 2 → 3 → 4</p>';
    let n=1;
    for(let i=1;i<=4;i++){const b=document.createElement('button');b.textContent=i;b.style.margin='8px';b.onclick=()=>{if(i===n){b.className='good';n++;if(n===5)finish();}else{n=1;say('Неверная последовательность');}};mini.appendChild(b);}
  } else if(id==='medbay') {
    mini.innerHTML='<p>Дождись завершения сканирования</p><div id="scan" style="height:16px;background:#16364b;border-radius:10px;overflow:hidden"><div id="bar" style="height:100%;width:0;background:#4fe0b0"></div></div>';
    let n=0;const timer=setInterval(()=>{n+=4;const bar=mini.querySelector('#bar');if(!bar){clearInterval(timer);return;}bar.style.width=n+'%';if(n>=100){clearInterval(timer);finish();}},100);
  } else if(id==='card') {
    mini.innerHTML='<p>Проведи карту через считыватель</p><input id="cardInput" placeholder="Нажми и удерживай кнопку ниже">';
    const b=document.createElement('button');b.textContent='ПРОВЕСТИ КАРТУ';mini.appendChild(b);
    let timer;b.onpointerdown=()=>{timer=setTimeout(finish,900);};b.onpointerup=()=>clearTimeout(timer);
  } else if(id==='storage') {
    mini.innerHTML='<p>Распредели 3 ящика</p>';
    let n=0;for(let i=0;i<3;i++){const b=document.createElement('button');b.textContent='Переместить ящик '+(i+1);b.style.margin='5px';b.onclick=()=>{b.disabled=true;n++;if(n===3)finish();};mini.appendChild(b);}
  } else {
    mini.innerHTML='<p>Выполни калибровку системы</p>';
    let n=0;for(let i=0;i<5;i++){const b=document.createElement('button');b.textContent='●';b.style.margin='8px';b.onclick=()=>{b.disabled=true;n++;if(n===5)finish();};mini.appendChild(b);}
  }
}

function showMeeting(data) {
  meetingPanel.style.display='block';
  meetingPanel.innerHTML='<h2>СОБРАНИЕ</h2><p>Обсудите, кто может быть предателем</p>';
  const players=data?.players||gameState?.players||[];
  for(const p of players) {
    if(p.alive===false)continue;
    const b=document.createElement('button');b.textContent='Голос за '+p.name;
    b.style.display='block';b.style.width='100%';b.style.margin='5px 0';
    b.onclick=()=>{socket.emit('castVote',p.id);meetingPanel.style.display='none';};
    meetingPanel.appendChild(b);
  }
  const skip=document.createElement('button');skip.textContent='Пропустить голосование';
  skip.onclick=()=>{socket.emit('castVote','skip');meetingPanel.style.display='none';};
  meetingPanel.appendChild(skip);
}
function updateBodies(bodies=[]) {
  const ids=new Set();
  for(const b of bodies) {
    const id=b.id||b.playerId;if(!id)continue;ids.add(id);
    if(!bodyMeshes.has(id)){
      const m=new THREE.Group();
      const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.38,.45,4,8),mat(0xb13c4a));
      torso.rotation.z=Math.PI/2;torso.position.y=.3;m.add(torso);
      const visor=new THREE.Mesh(new THREE.SphereGeometry(.2,12,8),mat(0x8edcff));
      visor.position.set(.35,.38,0);m.add(visor);
      scene.add(m);bodyMeshes.set(id,m);
    }
    const pos=worldPosition(b.x??0,b.y??0);
    bodyMeshes.get(id).position.set(pos.x,0,pos.z);
  }
  for(const [id,m] of bodyMeshes)if(!ids.has(id)){scene.remove(m);bodyMeshes.delete(id);}
}

function connect(mode,code) {
  const name=byId('playerName').value.trim()||'Игрок';
  const url=byId('serverUrl').value.trim().replace(/\/$/,'');
  if(!url){say('Укажи адрес сервера');return;}
  byId('connectInfo').textContent='Подключение...';
  if(socket)socket.disconnect();
  socket=io(url,{transports:['websocket','polling'],timeout:20000,reconnection:true});
  socket.on('connect',()=>{
    myId=socket.id;
    socket.emit(mode,{name,code});
    byId('connectInfo').textContent='Соединение установлено';
  });
  socket.on('connect_error',e=>{
    byId('connectInfo').textContent='Ошибка подключения: '+e.message;
  });
  socket.on('gameError',e=>say(typeof e==='string'?e:(e.message||'Ошибка игры')));

  socket.on('roomJoined',d=>{
    if(d?.code)byId('roomCode').value=d.code;
    if(d?.players)syncPlayers(d.players);
    openLobby(d);
    say('Ты в комнате! Код: '+(d?.code||'не получен'));
  });
  socket.on('roomError',e=>say(typeof e==='string'?e:(e.message||'Ошибка комнаты')));
  socket.on('playerJoined',p=>{
    say((p.name||'Игрок')+' подключился');
    addRemote(p);
    if(!roomPlayers.some(x=>x.id===p.id))roomPlayers.push(p);
    if(lobbyPanel.style.display==='flex')renderLobby();
  });
  socket.on('playerMoved',p=>updateRemote(p));
  socket.on('playerLeft',id=>{
    const r=remotePlayers.get(id);if(r)scene.remove(r.mesh);
    remotePlayers.delete(id);
    roomPlayers=roomPlayers.filter(p=>p.id!==id);
    updateTop();
    if(lobbyPanel.style.display==='flex')renderLobby();
  });
  socket.on('roleAssigned',d=>{
    myRole=d.role||'crew';
    assignedTasks=(d.tasks||[]).map(t=>({...t,done:false}));
    say(myRole==='impostor'||myRole==='imposter'?'ТЫ ПРЕДАТЕЛЬ':'ТЫ ЧЛЕН ЭКИПАЖА');
    refreshControls();updateTaskInfo();
  });
  socket.on('gameStarted',d=>{
    matchStarted=true;
    lobbyPanel.style.display='none';
    if(d?.players)syncPlayers(d.players);
    refreshControls();say('Матч начался!');
  });
  socket.on('gameState',s=>{
    gameState=s;
    if(s.players)syncPlayers(s.players);
    if(typeof s.completedTasks==='number')completedTasks=s.completedTasks;
    if(typeof s.totalTasks==='number')totalTasks=s.totalTasks;
    if(s.bodies)updateBodies(s.bodies);
    updateTaskInfo();updateTop();
    if(s.meeting)showMeeting(s.meeting);
  });
  socket.on('taskCompleted',d=>{
    const id=d?.taskId||d?.id;
    const t=assignedTasks.find(x=>x.id===id);if(t)t.done=true;
    say('Задание выполнено');updateTaskInfo();
  });
  socket.on('taskProgress',d=>{
    if(typeof d?.completedTasks==='number')completedTasks=d.completedTasks;
    if(typeof d?.totalTasks==='number')totalTasks=d.totalTasks;
    updateTaskInfo();
  });
  socket.on('sabotageStarted',d=>say('САБОТАЖ: '+(d.type||'система')));
  socket.on('sabotageFixed',()=>say('Саботаж устранён'));
  socket.on('ventMoved',d=>{if(d?.ventId)ventId=d.ventId;});
  socket.on('meetingStarted',showMeeting);
  socket.on('voteUpdated',d=>say('Голоса обновлены'));
  socket.on('meetingEnded',d=>{meetingPanel.style.display='none';say(d?.message||'Голосование завершено');});
  socket.on('playerEliminated',d=>{
    say('Игрок устранён');
    if(d?.playerId===myId){player.visible=false;}
  });
  socket.on('gameEnded',d=>{
    matchStarted=false;refreshControls();
    say(d?.winner==='crew'?'Победа экипажа!':'Победа предателей!');
  });
}

function addRemote(p) {
  if(!p?.id||p.id===myId)return;
  if(remotePlayers.has(p.id)){updateRemote(p);return;}
  const colors=[0xe85a66,0xe9a64a,0x8c72e8,0x47c79a,0xd66ac7,0xd8d65b];
  const mesh=createCharacter(colors[remotePlayers.size%colors.length]);
  scene.add(mesh);
  remotePlayers.set(p.id,{mesh,data:p});
  updateRemote(p);updateTop();
}
function updateRemote(p) {
  if(!p?.id||p.id===myId)return;
  if(!remotePlayers.has(p.id))addRemote(p);
  const r=remotePlayers.get(p.id);r.data=p;
  const pos=worldPosition(p.x??900,p.y??600);
  r.mesh.position.set(pos.x,0,pos.z);
  r.mesh.visible=p.alive!==false;
}
function syncPlayers(players) {
  for(const p of players)if(p.id!==myId)addRemote(p);
  const ids=new Set(players.map(p=>p.id));
  for(const [id,r] of remotePlayers)if(!ids.has(id)){scene.remove(r.mesh);remotePlayers.delete(id);}
  updateTop();
}
function updateTop() {
  const count=remotePlayers.size+1;
  topInfo.textContent='Игроков: '+count+' | Роль: '+(myRole==='impostor'?'ПРЕДАТЕЛЬ':'ЭКИПАЖ');
}
function updateTaskInfo() {
  const done=assignedTasks.filter(t=>t.done).length;
  taskInfo.textContent='Задания: '+done+'/'+assignedTasks.length+' | Командный прогресс: '+completedTasks+'/'+totalTasks;
}

byId('createRoom').onclick=()=>connect('createRoom','');
byId('joinRoom').onclick=()=>{
  const code=byId('roomCode').value.trim();
  if(!code){say('Введи код комнаты');return;}
  connect('joinRoom',code);
};

// Touch joystick
let joy={x:0,y:0},joyActive=false;
function setJoy(e) {
  const r=stick.getBoundingClientRect();
  const dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2);
  const len=Math.hypot(dx,dy),max=39;
  const k=Math.min(1,max/(len||1));
  joy.x=dx*k/max;joy.y=dy*k/max;
  knob.style.transform=`translate(${joy.x*39}px,${joy.y*39}px)`;
}
stick.addEventListener('pointerdown',e=>{joyActive=true;stick.setPointerCapture(e.pointerId);setJoy(e);});
stick.addEventListener('pointermove',e=>{if(joyActive)setJoy(e);});
function stopJoy(){joyActive=false;joy={x:0,y:0};knob.style.transform='translate(0,0)';}
stick.addEventListener('pointerup',stopJoy);
stick.addEventListener('pointercancel',stopJoy);

const keys={};
addEventListener('keydown',e=>keys[e.key.toLowerCase()]=true);
addEventListener('keyup',e=>keys[e.key.toLowerCase()]=false);

let cameraYaw=0,cameraDistance=24,drag=null;
renderer.domElement.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse')drag={x:e.clientX,y:e.clientY};});
renderer.domElement.addEventListener('pointermove',e=>{
  if(drag){cameraYaw-=(e.clientX-drag.x)*.006;drag={x:e.clientX,y:e.clientY};}
});
renderer.domElement.addEventListener('pointerup',()=>drag=null);
renderer.domElement.addEventListener('wheel',e=>{cameraDistance=Math.max(12,Math.min(38,cameraDistance+e.deltaY*.025));});

function blocked(x,z) {
  for(const c of colliders) {
    if(Math.abs(x-c.x)<c.w/2+.48 && Math.abs(z-c.z)<c.d/2+.48)return true;
  }
  return false;
}
function animate() {
  requestAnimationFrame(animate);
  const forward=(keys.w||keys.arrowup?1:0)-(keys.s||keys.arrowdown?1:0)-joy.y;
  const side=(keys.d||keys.arrowright?1:0)-(keys.a||keys.arrowleft?1:0)+joy.x;
  if(matchStarted&&player.visible&&(forward||side)) {
    const len=Math.hypot(forward,side)||1;
    const dx=(side/len*Math.cos(cameraYaw)+forward/len*Math.sin(cameraYaw))*.105;
    const dz=(-side/len*Math.sin(cameraYaw)+forward/len*Math.cos(cameraYaw))*.105;
    const nx=player.position.x+dx,nz=player.position.z+dz;
    if(!blocked(nx,player.position.z))player.position.x=nx;
    if(!blocked(player.position.x,nz))player.position.z=nz;
    player.rotation.y=Math.atan2(dx,dz);
  }
  if(socket?.connected&&matchStarted&&Date.now()-lastMove>70) {
    lastMove=Date.now();
    const p=serverPosition();socket.emit('move',{x:p.x,y:p.y});
  }
  const target=new THREE.Vector3(player.position.x,0,player.position.z);
  const cx=target.x+Math.sin(cameraYaw)*cameraDistance;
  const cz=target.z+Math.cos(cameraYaw)*cameraDistance;
  camera.position.lerp(new THREE.Vector3(cx, cameraDistance*.78, cz),.08);
  camera.lookAt(target.x,0,target.z);
  renderer.render(scene,camera);
}
animate();

addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
});
updateTop();
updateTaskInfo();
