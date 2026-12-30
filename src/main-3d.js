import * as THREE from 'three';
import { io } from 'socket.io-client';
import mapData from '../shared/map-data.json';
import mapGeometry from '../shared/map-geometry.cjs';
import { getPlayerSpawn } from '../shared/player-spawn.cjs';
const { isWalkablePath } = mapGeometry;
const ROOM_DEFS = mapData.rooms;
const HALL_DEFS = mapData.halls;

document.body.style.cssText =
  'margin:0;overflow:hidden;background:#030916;color:white;font-family:Arial,sans-serif;touch-action:none';

try { screen.orientation?.lock?.('landscape').catch(() => {}); } catch {}

const style = document.createElement('style');
style.textContent = `
*{box-sizing:border-box}
button,input{font:inherit}
button,input,.panel{touch-action:manipulation}
button{border:1px solid #54718c;background:#142b40;color:white;border-radius:10px;padding:11px 14px;font-weight:bold}
button:active{background:#28628b}
button:disabled{opacity:.4}
input{background:#0b1c2b;color:white;border:1px solid #54718c;border-radius:9px;padding:12px;width:100%;margin:5px 0}
.panel{background:#071522ed;border:1px solid #31516c;border-radius:14px;padding:14px;box-shadow:0 8px 30px #0009}
.action{background:#164f70;border-color:#4ba4d5}
.danger{background:#792c38;border-color:#dc6877}
.good{background:#17634f;border-color:#54c9a2}
#controls button{padding:8px 10px;min-height:34px;font-size:clamp(11px,1.4vw,13px);border-radius:8px;white-space:nowrap;flex:0 0 auto}
`;
document.head.appendChild(style);

const $ = (tag, css = '', html = '') => {
  const el = document.createElement(tag);
  el.style.cssText = css;
  el.innerHTML = html;
  document.body.appendChild(el);
  return el;
};
const byId = id => document.getElementById(id);

const overlay = $('div',
  'position:fixed;inset:0;z-index:30;display:flex;background:radial-gradient(#16334c,#030811);padding:6px 10px;overflow:auto'
);
overlay.innerHTML = '<div class="panel" style="width:min(560px,96vw);margin:auto;padding:10px 14px;text-align:center">' +
  '<h1 style="color:#67d8ff;margin:0 0 2px;font-size:21px;line-height:1.1">SPACE MYSTERY</h1>' +
  '<div style="color:#9bb8cc;margin-bottom:6px;font-size:12px">3D MULTIPLAYER</div>' +
  '<input id="playerName" maxlength="16" placeholder="Имя игрока" value="Игрок" style="margin:3px 0;padding:8px 10px;font-size:14px">' +
  '<input id="serverUrl" placeholder="Адрес сервера" value="https://space-mystery-vc57.onrender.com" style="margin:3px 0;padding:8px 10px;font-size:14px">' +
  '<div style="display:flex;gap:8px;margin:6px 0">' +
    '<button id="onlineMode" class="action" style="flex:1;padding:8px 10px;font-size:14px">Интернет</button>' +
    '<button id="lanMode" style="flex:1;padding:8px 10px;font-size:14px">Локальный Wi-Fi</button>' +
  '</div>' +
  '<input id="roomCode" maxlength="8" placeholder="Код приватной комнаты" style="margin:3px 0;padding:8px 10px;font-size:14px">' +
  '<div style="display:flex;gap:8px;margin:5px 0">' +
    '<select id="roomVisibility" style="flex:1;min-width:0;background:#0b1c2b;color:white;border:1px solid #54718c;border-radius:9px;padding:8px"><option value="private">Приватная · по коду</option><option value="public">Открытая · общий список</option></select>' +
    '<select id="roomMaxPlayers" style="width:112px;background:#0b1c2b;color:white;border:1px solid #54718c;border-radius:9px;padding:8px">' + [4,5,6,7,8,9,10].map(n=>'<option value="'+n+'"'+(n===10?' selected':'')+'>'+n+' игроков</option>').join('') + '</select>' +
  '</div>' +
  '<div style="display:flex;gap:8px;margin-top:6px">' +
    '<button id="createRoom" class="good" style="flex:1;padding:9px 10px;font-size:14px">Создать комнату</button>' +
    '<button id="joinRoom" class="action" style="flex:1;padding:9px 10px;font-size:14px">Войти по коду</button>' +
  '</div>' +
  '<div style="display:flex;gap:8px;margin-top:6px"><button id="refreshRooms" style="flex:1;padding:8px">Обновить открытые комнаты</button><button id="openSettings" style="padding:8px">⚙ Настройки</button></div>' +
  '<div id="publicRooms" style="text-align:left;background:#10283b;border-radius:10px;padding:8px;margin-top:6px;max-height:105px;overflow:auto;font-size:12px;color:#c5d8e6">Нажми «Обновить открытые комнаты»</div>' +
  '<div id="connectInfo" style="font-size:12px;color:#9bb8cc;margin-top:6px">Выбери режим подключения</div>' +
  '<div style="font-size:11px;color:#829caf;margin-top:5px">Для игры нужно минимум 4 реальных игрока. Приватные комнаты доступны по коду.</div>' +
'</div>';

let localMode = false;
const LAN_DEFAULT = 'http://127.0.0.1:3000';
const ONLINE_DEFAULT = 'https://space-mystery-vc57.onrender.com';
const savedName = localStorage.getItem('sm_name');
const savedUrl = localStorage.getItem('sm_url');
const sessionToken = (() => {
  let token = localStorage.getItem('sm_session_token');
  if (!token) {
    const bytes = new Uint8Array(24);
    if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    token = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('sm_session_token', token);
  }
  return token;
})();
const savedLan = localStorage.getItem('sm_lan_url') || LAN_DEFAULT;
if (savedName) byId('playerName').value = savedName;
if (savedUrl) byId('serverUrl').value = savedUrl;

byId('playerName').oninput = () => localStorage.setItem('sm_name', byId('playerName').value);
byId('serverUrl').oninput = () => {
  const v = byId('serverUrl').value.trim();
  localStorage.setItem('sm_url', v);
  if (v.startsWith('http://127.0.0.1') || v.startsWith('http://192.168.') || v.startsWith('http://10.')) {
    localStorage.setItem('sm_lan_url', v);
  }
};

byId('onlineMode').onclick = () => {
  localMode = false;
  byId('serverUrl').value = ONLINE_DEFAULT;
  byId('onlineMode').className = 'action';
  byId('lanMode').className = '';
  byId('connectInfo').textContent = 'Подключение через интернет';
};
byId('lanMode').onclick = () => {
  localMode = true;
  byId('serverUrl').value = savedLan || LAN_DEFAULT;
  byId('onlineMode').className = '';
  byId('lanMode').className = 'action';
  byId('connectInfo').textContent = 'Локальный сервер (127.0.0.1:3000 или IP хоста Wi-Fi)';
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x071018);
scene.fog = new THREE.Fog(0x071018, 62, 130);

const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, .1, 200);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false, depth: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.35));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;touch-action:none';
document.body.appendChild(renderer.domElement);

const savedSettings = (() => { try { return JSON.parse(localStorage.getItem('sm_settings') || '{}'); } catch { return {}; } })();
const gameSettings = {
  quality: ['low','medium','high'].includes(savedSettings.quality) ? savedSettings.quality : 'medium',
  resolution: Math.max(0.5, Math.min(1, Number(savedSettings.resolution) || 0.85)),
  sound: savedSettings.sound !== false,
  volume: Math.max(0, Math.min(1, Number(savedSettings.volume ?? 0.55)))
};
let audioContext = null;
function saveSettings() { localStorage.setItem('sm_settings', JSON.stringify(gameSettings)); }
function applyGraphicsSettings() {
  const qualityScale = gameSettings.quality === 'low' ? 0.65 : gameSettings.quality === 'high' ? 1 : 0.85;
  const scale = Math.min(1, gameSettings.resolution) * qualityScale;
  renderer.setPixelRatio(Math.max(0.5, Math.min(Math.min(devicePixelRatio, 2) * scale, 2)));
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.shadowMap.enabled = gameSettings.quality === 'high';
  renderer.shadowMap.needsUpdate = true;
  if (typeof qualitySelect !== 'undefined' && qualitySelect) qualitySelect.value = gameSettings.quality;
  if (typeof resolutionSlider !== 'undefined' && resolutionSlider) resolutionSlider.value = String(gameSettings.resolution);
}
function playSound(kind = 'tap') {
  if (!gameSettings.sound || gameSettings.volume <= 0) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioContext) audioContext = new AC();
    if (audioContext.state === 'suspended') audioContext.resume();
    const now = audioContext.currentTime;
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const tones = { tap:520, success:760, alert:260, join:640, error:180 };
    osc.type = kind === 'alert' ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(tones[kind] || 520, now);
    if (kind === 'success') osc.frequency.exponentialRampToValueAtTime(980, now + 0.12);
    gain.gain.setValueAtTime(Math.max(0.001, gameSettings.volume * 0.08), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain); gain.connect(audioContext.destination);
    osc.start(now); osc.stop(now + 0.17);
  } catch {}
}
const settingsPanel = $('div', 'display:none;position:fixed;inset:0;z-index:60;background:#020914eF;align-items:center;justify-content:center;padding:16px');
settingsPanel.innerHTML = '<div class="panel" style="width:min(380px,94vw);max-height:90vh;overflow:auto"><h2 style="margin:0 0 14px;color:#67d8ff">НАСТРОЙКИ</h2><label>Качество графики<select id="qualitySelect" style="width:100%;padding:10px;margin:6px 0;background:#0b1c2b;color:white;border:1px solid #54718c;border-radius:8px"><option value="low">Низкое · FPS</option><option value="medium">Среднее · баланс</option><option value="high">Высокое · тени</option></select></label><label>Разрешение рендеринга: <b id="resolutionValue"></b><input id="resolutionSlider" type="range" min="0.5" max="1" step="0.05" style="width:100%"></label><label style="display:flex;align-items:center;gap:10px;margin:12px 0"><input id="soundToggle" type="checkbox" style="width:auto"> Звуковые эффекты</label><label>Громкость<input id="volumeSlider" type="range" min="0" max="1" step="0.05" style="width:100%"></label><button id="settingsClose" class="good" style="width:100%;margin-top:12px">ГОТОВО</button></div>';
const qualitySelect = settingsPanel.querySelector('#qualitySelect');
const resolutionSlider = settingsPanel.querySelector('#resolutionSlider');
const resolutionValue = settingsPanel.querySelector('#resolutionValue');
const soundToggle = settingsPanel.querySelector('#soundToggle');
const volumeSlider = settingsPanel.querySelector('#volumeSlider');
function syncSettingsUI() {
  qualitySelect.value = gameSettings.quality;
  resolutionSlider.value = String(gameSettings.resolution);
  resolutionValue.textContent = Math.round(gameSettings.resolution * 100) + '%';
  soundToggle.checked = gameSettings.sound;
  volumeSlider.value = String(gameSettings.volume);
}
function openSettings() {
  syncSettingsUI();
  settingsPanel.style.display = 'flex';
  const panel = settingsPanel.firstElementChild;
  if (panel) panel.scrollTop = 0;
}
function closeSettings() { settingsPanel.style.display = 'none'; saveSettings(); }
qualitySelect.onchange = () => { gameSettings.quality = qualitySelect.value; applyGraphicsSettings(); saveSettings(); playSound('tap'); };
resolutionSlider.oninput = () => { gameSettings.resolution = Number(resolutionSlider.value); resolutionValue.textContent = Math.round(gameSettings.resolution * 100) + '%'; applyGraphicsSettings(); saveSettings(); };
soundToggle.onchange = () => { gameSettings.sound = soundToggle.checked; saveSettings(); playSound('success'); };
volumeSlider.oninput = () => { gameSettings.volume = Number(volumeSlider.value); saveSettings(); };
settingsPanel.querySelector('#settingsClose').onclick = closeSettings;
byId('openSettings').onclick = openSettings;
applyGraphicsSettings();

scene.add(new THREE.HemisphereLight(0xb9d4e6, 0x1b2731, 2.35));
scene.add(new THREE.AmbientLight(0xa9c9dc, 0.22));
const sun = new THREE.DirectionalLight(0xc8e2ff, 1.8);
sun.position.set(-12, 26, 12);
sun.castShadow = true;
scene.add(sun);

const material = (color, roughness = .8, metalness = .1) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

function makePanelTexture(base = '#253847', accent = '#4d7185', floor = false) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = base; ctx.fillRect(0, 0, 512, 512);
  if (floor) {
    const cell = 64;
    for (let y = 0; y < 512; y += cell) for (let x = 0; x < 512; x += cell) {
      ctx.fillStyle = ((x / cell + y / cell) % 2) ? '#172936' : '#203543';
      ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);
      ctx.strokeStyle = accent; ctx.lineWidth = 2;
      ctx.strokeRect(x + 3, y + 3, cell - 6, cell - 6);
      ctx.fillStyle = '#9ac1d0'; ctx.globalAlpha = .45;
      for (const [dx,dy] of [[8,8],[cell-8,8],[8,cell-8],[cell-8,cell-8]]) {
        ctx.beginPath(); ctx.arc(x+dx,y+dy,2,0,Math.PI*2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = accent; ctx.globalAlpha = .24; ctx.lineWidth = 5;
    for (let i=0;i<8;i++){ctx.beginPath();ctx.moveTo(i*72,0);ctx.lineTo(i*72,512);ctx.stroke();}
  } else {
    for (let y=0;y<512;y+=96) {
      ctx.fillStyle = '#344b5a'; ctx.fillRect(0,y,512,3);
      for (let x=0;x<512;x+=128) {
        ctx.strokeStyle=accent;ctx.lineWidth=2;ctx.strokeRect(x+5,y+7,118,80);
        ctx.fillStyle='#9bb7c5';ctx.globalAlpha=.5;
        ctx.beginPath();ctx.arc(x+13,y+15,2.5,0,Math.PI*2);ctx.fill();
        ctx.globalAlpha=1;
      }
    }
    const grad=ctx.createLinearGradient(0,0,512,512);
    grad.addColorStop(0,'#ffffff12');grad.addColorStop(1,'#00000030');
    ctx.fillStyle=grad;ctx.fillRect(0,0,512,512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(floor ? 2 : 1, floor ? 2 : 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
}
const floorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: makePanelTexture('#263b49','#62a5bb',true), roughness: .78, metalness: .18 });
const wallMat = new THREE.MeshStandardMaterial({ color: 0xe0eaf0, map: makePanelTexture('#405867','#79a6b8',false), roughness: .72, metalness: .22 });
const trimMat = material(0x3aa6c9, .4, .5);
function deckMaterial(accent) {
  const tint = new THREE.Color(accent).lerp(new THREE.Color(0xffffff), 0.32);
  return new THREE.MeshStandardMaterial({ color: tint, map: makePanelTexture('#243a48', '#' + new THREE.Color(accent).getHexString(), true), roughness: .72, metalness: .2 });
}
const darkMat = material(0x16232e);
const colliders = [];
const cameraOccluders = [];
const cameraRaycaster = new THREE.Raycaster();
const cameraRayDirection = new THREE.Vector3();
const cameraRayOrigin = new THREE.Vector3();
const labels = [];

function box(x, y, z, w, h, d, mat, collide = false, cw = w, cd = d) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  // Camera collision must include low furniture and props as well as walls.
  // Floor slabs and floor decals sit below the camera target and are excluded.
  if (y + h / 2 > .38 && y < 5.5) cameraOccluders.push(mesh);
  if (collide) colliders.push({ x, z, w: cw, d: cd });
  return mesh;
}

function makeText(text, color = 0x9eeaff) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#061522dd';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#' + color.toString(16).padStart(6, '0');
  ctx.font = 'bold 48px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 64);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
  sprite.scale.set(6, 1.4, 1);
  return sprite;
}

function roomAccent(name) {
  const n = (name || '').toLowerCase();
  if (n.includes('реактор')) return 0x7a2a2a;
  if (n.includes('мед')) return 0x1f5a4a;
  if (n.includes('электр')) return 0x5a5320;
  if (n.includes('склад')) return 0x4a3a28;
  if (n.includes('оруж')) return 0x4a2a30;
  if (n.includes('навигац')) return 0x1f4058;
  if (n.includes('связ')) return 0x1f355a;
  if (n.includes('щит')) return 0x3a2a5a;
  if (n.includes('админ')) return 0x1f4a55;
  if (n.includes('двигател')) return 0x4a3320;
  return 0x263849;
}
function room(x, z, w, d, name) {
  const accent = roomAccent(name);
  box(x, -.28, z, w, .5, d, material(accent));
  box(x, -.25, z, w - 1.4, .03, d - 1.4, material(0x122636, .95, .05));
  for (let i = -2; i <= 2; i++) {
    box(x, -.22, z + i * (d / 6), w - 2.2, .02, .12, new THREE.MeshBasicMaterial({ color: 0x2d667a }));
  }

  const side = x < 0 ? 1 : -1;
  const innerX = x + side * w / 2;
  const outerX = x - side * w / 2;
  const door = 1.8;
  const segment = (d - door) / 2;

  box(outerX, 1.5, z, .38, 3, d, wallMat, true);
  box(innerX, 1.5, z - (door + segment) / 2, .38, 3, segment, wallMat, true);
  box(innerX, 1.5, z + (door + segment) / 2, .38, 3, segment, wallMat, true);
  box(x, 1.5, z - d / 2, w, 3, .38, wallMat, true);
  box(x, 1.5, z + d / 2, w, 3, .38, wallMat, true);

  box(x, .14, z - d / 2 + .18, w - .5, .26, .2, trimMat);
  box(x, .14, z + d / 2 - .18, w - .5, .26, .2, trimMat);
  box(outerX + side * .26, .14, z, .2, .26, d - .6, trimMat);
  box(innerX - side * .26, .14, z - (door / 2 + segment / 2), .2, .26, segment - .2, trimMat);
  box(innerX - side * .26, .14, z + (door / 2 + segment / 2), .2, .26, segment - .2, trimMat);

  for (const dz of [-door / 2, door / 2]) {
    box(innerX, 1.45, z + dz, .55, 2.9, .55, trimMat);
  }
  box(innerX, 2.98, z, .95, .08, door, new THREE.MeshBasicMaterial({ color: 0x63d7ff }));
  box(innerX - side * .42, .07, z, .8, .07, door * .9, new THREE.MeshBasicMaterial({ color: 0x2f9dc4 }));

  box(outerX + side * .22, 1.85, z, .06, .85, d * .55, new THREE.MeshBasicMaterial({ color: 0x1a4f7a }));
  for (let dz = -d / 2 + 1; dz <= d / 2 - 1; dz += 2.2) {
    box(outerX + side * .18, 1.4, z + dz, .12, 2.4, .2, material(0x3c5a70));
    box(innerX - side * .18, 1.4, z + dz, .12, 2.4, .2, material(0x3c5a70));
  }

  const ceilingMat = new THREE.MeshBasicMaterial({ color: 0x9fe8ff });
  box(x, 2.86, z, w * .55, .07, .5, ceilingMat);
  box(x, 2.86, z - d * .28, w * .4, .07, .3, ceilingMat);
  box(x, 2.86, z + d * .28, w * .4, .07, .3, ceilingMat);

  const label = makeText(name);
  label.position.set(x, 3.2, z);
  label.scale.set(8.5, 2, 1);
  scene.add(label);
  labels.push(label);
}

function terminal(x, z, color = 0x39d9ff) {
  box(x, .65, z, .85, 1.3, .55, darkMat);
  box(x, .95, z - .3, .65, .42, .08,
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.3 }));
  box(x, .08, z, .95, .16, .7, wallMat);
}

function crate(x, z) {
  box(x, .55, z, 1.25, 1.1, 1.1, material(0x806344), true);
  box(x, .57, z, .12, 1.12, 1.13, material(0xb08a58));
  box(x, .57, z, 1.27, 1.12, .12, material(0xb08a58));
}


const VENTS = [{"id":"medbay","x":-16,"y":-20,"to":"electrical"},{"id":"electrical","x":-34,"y":15,"to":"security"},{"id":"security","x":-22.5,"y":0.5,"to":"medbay"},{"id":"reactor","x":-33.5,"y":-9,"to":"admin"},{"id":"admin","x":-11,"y":3.5,"to":"reactor"},{"id":"nav","x":20,"y":-8,"to":"shields"},{"id":"shields","x":14,"y":26,"to":"nav"}];

const WALL_H = 3.45;
const CEIL_Y = 3.55;

function wallSeg(x, z, w, d, h = WALL_H) {
  box(x, h / 2, z, w, h, d, wallMat, true);
}

function overlaps1d(a0, a1, b0, b1) { return Math.min(a1, b1) - Math.max(a0, b0) > .1; }

function addWallLine(horizontal, fixed, start, end, gaps) {
  gaps = gaps.filter(g => g[1] > start && g[0] < end)
    .map(g => [Math.max(start, g[0]), Math.min(end, g[1])])
    .sort((a, b) => a[0] - b[0]);
  let cur = start;
  const addSeg = (a, b) => {
    if (b - a < .15) return;
    const mid = (a + b) / 2, len = b - a;
    if (horizontal) wallSeg(mid, fixed, len, .34);
    else wallSeg(fixed, mid, .34, len);
  };
  for (const [g0, g1] of gaps) {
    if (g0 > cur) addSeg(cur, g0);
    cur = Math.max(cur, g1);
  }
  if (cur < end) addSeg(cur, end);
}

function hallWalls(h) {
  const x0 = h.x - h.w / 2, x1 = h.x + h.w / 2;
  const z0 = h.z - h.d / 2, z1 = h.z + h.d / 2;
  const horizontal = h.w >= h.d;
  if (horizontal) {
    for (const wallZ of [z0, z1]) {
      const gaps = [];
      for (const r of ROOM_DEFS) {
        const nZ = r.z - r.d / 2, sZ = r.z + r.d / 2;
        if (Math.abs(wallZ - nZ) < .55 && r.doors.includes('N') && r.x > x0 - 1 && r.x < x1 + 1) gaps.push([r.x - 1.5, r.x + 1.5]);
        if (Math.abs(wallZ - sZ) < .55 && r.doors.includes('S') && r.x > x0 - 1 && r.x < x1 + 1) gaps.push([r.x - 1.5, r.x + 1.5]);
      }
      for (const v of HALL_DEFS) {
        if (v === h) continue;
        const vx0 = v.x - v.w / 2, vx1 = v.x + v.w / 2, vz0 = v.z - v.d / 2, vz1 = v.z + v.d / 2;
        if (v.d > v.w * 1.2 && wallZ >= vz0 - .45 && wallZ <= vz1 + .45 && overlaps1d(x0, x1, vx0, vx1)) {
          gaps.push([vx0 - .2, vx1 + .2]);
        }
      }
      addWallLine(true, wallZ, x0, x1, gaps);
    }
  } else {
    for (const wallX of [x0, x1]) {
      const gaps = [];
      for (const r of ROOM_DEFS) {
        const wX = r.x - r.w / 2, eX = r.x + r.w / 2;
        if (Math.abs(wallX - wX) < .55 && r.doors.includes('W') && r.z > z0 - 1 && r.z < z1 + 1) gaps.push([r.z - 1.5, r.z + 1.5]);
        if (Math.abs(wallX - eX) < .55 && r.doors.includes('E') && r.z > z0 - 1 && r.z < z1 + 1) gaps.push([r.z - 1.5, r.z + 1.5]);
      }
      for (const v of HALL_DEFS) {
        if (v === h) continue;
        const vx0 = v.x - v.w / 2, vx1 = v.x + v.w / 2, vz0 = v.z - v.d / 2, vz1 = v.z + v.d / 2;
        if (v.w >= v.d && wallX >= vx0 - .45 && wallX <= vx1 + .45 && overlaps1d(z0, z1, vz0, vz1)) {
          gaps.push([vz0 - .2, vz1 + .2]);
        }
      }
      addWallLine(false, wallX, z0, z1, gaps);
    }
  }
}

function doorHasHall(r, side) {
  const doorHalf = 1.5;
  if (side === 'N' || side === 'S') {
    const wz = r.z + (side === 'N' ? -r.d / 2 : r.d / 2);
    return HALL_DEFS.some(h => {
      const x0 = h.x - h.w / 2, x1 = h.x + h.w / 2;
      const z0 = h.z - h.d / 2, z1 = h.z + h.d / 2;
      return r.x > x0 - doorHalf && r.x < x1 + doorHalf && wz > z0 - 1.1 && wz < z1 + 1.1;
    });
  } else {
    const wx = r.x + (side === 'W' ? -r.w / 2 : r.w / 2);
    return HALL_DEFS.some(h => {
      const x0 = h.x - h.w / 2, x1 = h.x + h.w / 2;
      const z0 = h.z - h.d / 2, z1 = h.z + h.d / 2;
      return r.z > z0 - doorHalf && r.z < z1 + doorHalf && wx > x0 - 1.1 && wx < x1 + 1.1;
    });
  }
}
function hallRect(h) { return { x0: h.x - h.w / 2, x1: h.x + h.w / 2, z0: h.z - h.d / 2, z1: h.z + h.d / 2 }; }
function roomRect(r) { return { x0: r.x - r.w / 2, x1: r.x + r.w / 2, z0: r.z - r.d / 2, z1: r.z + r.d / 2 }; }
function rectOverlap(a, b) { return a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0; }
function capHallEnds() {
  for (const h of HALL_DEFS) {
    const hr = hallRect(h);
    if (h.w >= h.d) {
      for (const ex of [hr.x0, hr.x1]) {
        const endRect = { x0: ex - .35, x1: ex + .35, z0: hr.z0, z1: hr.z1 };
        let open = false;
        for (const o of HALL_DEFS) { if (o !== h && rectOverlap(endRect, hallRect(o))) open = true; }
        for (const r of ROOM_DEFS) { if (rectOverlap(endRect, roomRect(r))) open = true; }
        if (!open) wallSeg(ex, h.z, .34, h.d);
      }
    } else {
      for (const ez of [hr.z0, hr.z1]) {
        const endRect = { x0: hr.x0, x1: hr.x1, z0: ez - .35, z1: ez + .35 };
        let open = false;
        for (const o of HALL_DEFS) { if (o !== h && rectOverlap(endRect, hallRect(o))) open = true; }
        for (const r of ROOM_DEFS) { if (rectOverlap(endRect, roomRect(r))) open = true; }
        if (!open) wallSeg(h.x, ez, h.w, .34);
      }
    }
  }
}

function roomBox(r) {
  const { x, z, w, d, name, accent, doors } = r;
  // Open-top rooms keep the third-person camera clear; walls remain high enough to define rooms.
  box(x, -.28, z, w, .5, d, deckMaterial(accent));
  box(x, -.025, z, w - 1.4, .035, d - 1.4, material(0x101f2a, .92, .08));
  for (let i=-2;i<=2;i++) {
    box(x, -.002, z + i*(d/6), w-2.2, .018, .10, new THREE.MeshBasicMaterial({color:0x4d9bb5}));
  }
  const t=.38, doorW=3.0, doorH=2.75;
  for (const side of ['N','S','E','W']) {
    const hasDoor=doors.includes(side)&&doorHasHall(r,side);
    if(side==='N'||side==='S'){
      const wz=z+(side==='N'?-d/2:d/2);
      if(hasDoor){
        const seg=(w-doorW)/2;
        wallSeg(x-(doorW/2+seg/2),wz,seg,t);
        wallSeg(x+(doorW/2+seg/2),wz,seg,t);
        box(x,(doorH+WALL_H)/2,wz,doorW,WALL_H-doorH,t,wallMat);
        box(x-doorW/2,doorH/2,wz,.16,doorH,t+.12,trimMat);
        box(x+doorW/2,doorH/2,wz,.16,doorH,t+.12,trimMat);
        box(x,doorH+.05,wz,doorW,.10,t+.14,trimMat);
        box(x,doorH-.12,wz,doorW*.78,.045,t*1.35,new THREE.MeshBasicMaterial({color:0x72dcff}));
      } else wallSeg(x,wz,w,t);
    } else {
      const wx=x+(side==='W'?-w/2:w/2);
      if(hasDoor){
        const seg=(d-doorW)/2;
        wallSeg(wx,z-(doorW/2+seg/2),t,seg);
        wallSeg(wx,z+(doorW/2+seg/2),t,seg);
        box(wx,(doorH+WALL_H)/2,z,t,WALL_H-doorH,doorW,wallMat);
        box(wx,doorH/2,z-doorW/2,t+.12,doorH,.16,trimMat);
        box(wx,doorH/2,z+doorW/2,t+.12,doorH,.16,trimMat);
        box(wx,doorH+.05,z,t+.14,.10,doorW,trimMat);
        box(wx,doorH-.12,z,t*1.35,.045,doorW*.78,new THREE.MeshBasicMaterial({color:0x72dcff}));
      } else wallSeg(wx,z,t,d);
    }
  }
  // Slim wall-edge lighting, not crossbeams over the walking route.
  const glow=new THREE.MeshBasicMaterial({color:new THREE.Color(accent).offsetHSL(.02,.22,.28)});
  box(x,2.85,z-d/2+.24,w-1.0,.07,.07,glow);
  box(x,2.85,z+d/2-.24,w-1.0,.07,.07,glow);
  decorateRoom(r);
}

function hall(h) {
  box(h.x,-.26,h.z,h.w,.4,h.d,floorMat);
  box(h.x,-.035,h.z,Math.max(.4,h.w-.8),.025,Math.max(.4,h.d-.8),material(0x101f2a,.94,.06));
  const lightMat=new THREE.MeshBasicMaterial({color:0x8feaff});
  // Recessed, compact ceiling lights; no transverse beams or low hanging geometry.
  if(h.w>=h.d){
    for(let dx=-h.w/2+1.5;dx<=h.w/2-1.0;dx+=5.2)
      box(h.x+dx,3.22,h.z,1.0,.045,.24,lightMat);
  } else {
    for(let dz=-h.d/2+1.5;dz<=h.d/2-1.0;dz+=5.2)
      box(h.x,3.22,h.z+dz,.24,.045,1.0,lightMat);
  }
}

function decorateRoom(r) {
  const n = (r.name || '').toLowerCase();
  const x = r.x, z = r.z, w = r.w, d = r.d;
  if (n.includes('кафетер')) {
    for (const dz of [-2, 0, 2]) {
      for (const dx of [-4.8, 4.8]) {
        box(x + dx, .75, z + dz, 4.0, .22, 1.15, material(0x8aa4b5), true, 3.7, 1.0);
        box(x + dx, .15, z + dz, 4.0, .3, .8, material(0x355268));
      }
    }
    box(x, .82, z - d * .28, 3.0, .24, 1.7, material(0x4e6070, .55, .3), true, 2.6, 1.4);
    box(x, 1.04, z - d * .28, .78, .22, .78, material(0x7a2a31));
    box(x, 1.3, z - d * .28, .38, .3, .38, new THREE.MeshBasicMaterial({ color: 0xffd54a }));
    for (let i = -2; i <= 2; i++) box(x + i * 3, 3.12, z - d * .3, .3, .07, 1.4, new THREE.MeshBasicMaterial({ color: 0x7fcbe5 }));
  } else if (n.includes('мед')) {
    for (const dx of [-2.2, 2.2]) {
      box(x + dx, .55, z + 2.6, 2.0, .45, 1.1, material(0xb2c7d2), true, 1.7, .9);
      box(x + dx, .82, z + 2.6, 1.8, .16, .9, material(0x4687a0));
      box(x + dx, 1.4, z - 1.4, .5, .8, .15, new THREE.MeshBasicMaterial({ color: 0x5ff0c0 }));
    }
    box(x, .1, z + 3.8, 4, .08, .5, new THREE.MeshBasicMaterial({ color: 0x3a9fc0 }));
  } else if (n.includes('реактор')) {
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 2.8, 16), new THREE.MeshStandardMaterial({ color: 0xe25a5a, emissive: 0xb52a2a, emissiveIntensity: 1.3 }));
    core.position.set(x, 1.4, z);
    core.castShadow = true;
    scene.add(core);
    cameraOccluders.push(core);
    colliders.push({ x, z, w: 2.2, d: 2.2 });
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      box(x + Math.cos(a) * 3.4, 1, z + Math.sin(a) * 3.4, .6, 2, .6, material(0x627a8a, .35, .7), false, .5, .5);
    }
  } else if (n.includes('электр')) {
    for (let dx = -3; dx <= 3; dx += 3) {
      box(x + dx, 1.1, z - d * .34, 2, 2.0, .5, material(0x30485a), true, 1.8, .45);
      box(x + dx, 1.4, z - d * .34 + .28, 1.2, .5, .08, new THREE.MeshBasicMaterial({ color: dx === 0 ? 0xffc65c : 0x5ff0c0 }));
    }
    box(x, .05, z, w - 2.5, .05, 2, new THREE.MeshBasicMaterial({ color: 0x3f5546 }));
  } else if (n.includes('склад')) {
    // Keep the central cross and a wide route between all three entrances open.
    for (const [dx, dz] of [
      [-4.1,-4.1], [4.1,-4.1], [-4.1,4.1], [4.1,4.1]
    ]) crate(x + dx, z + dz);
  } else if (n.includes('оруж')) {
    for (const dx of [-2.6, 2.6]) {
      box(x + dx, .75, z - d * .3, 2.0, .3, 1.3, material(0x3d5a6e), true, 1.8, 1.1);
      box(x + dx, 1.25, z - d * .3 - 1.0, 1.5, .5, .18, new THREE.MeshBasicMaterial({ color: 0xffc65c }));
    }
  } else if (n.includes('навигац')) {
    box(x, .8, z - d * .32, w * .6, .3, 1.4, material(0x37566b), true, w * .55, 1.2);
    box(x, 1.15, z - d * .32, w * .5, .3, .25, new THREE.MeshBasicMaterial({ color: 0x5cc5e5 }));
  } else if (n.includes('щит')) {
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1, .12, 8, 20), new THREE.MeshStandardMaterial({ color: 0x7fe0ff, emissive: 0x2fa8d0, emissiveIntensity: 1.2 }));
      ring.position.set(x - 2.8 + i * 2.8, 1.3, z - 2);
      scene.add(ring);
    }
  } else if (n.includes('админ')) {
    box(x, .75, z, 4.0, .3, 2.0, material(0x3b586d), true, 3.6, 1.6);
    box(x, 1.05, z, 3.2, .35, .3, new THREE.MeshBasicMaterial({ color: 0x5cc5e5 }));
  } else if (n.includes('двигател')) {
    for (const dx of [-2.5, 2.5]) {
      const eng = new THREE.Mesh(new THREE.CylinderGeometry(.9, .9, 3.2, 14), material(0x455c6e, .4, .6));
      eng.rotation.z = Math.PI / 2;
      eng.position.set(x + dx, .9, z);
      eng.castShadow = true;
      scene.add(eng);
      cameraOccluders.push(eng);
      colliders.push({ x: x + dx, z, w: 2.4, d: 1.5 });
      box(x + dx, 1.8, z, 1.6, .3, 1.6, new THREE.MeshBasicMaterial({ color: 0xf08a5c }));
    }
  } else if (n.includes('связ')) {
    box(x, .85, z - d * .3, w * .55, 1.1, 1.2, material(0x30485a), true, w * .5, 1.0);
    box(x, 1.1, z - d * .3 + .65, w * .42, .5, .1, new THREE.MeshBasicMaterial({ color: 0x52e6bb }));
  } else if (n.includes('безопасн')) {
    box(x, .8, z - d * .3, w * .5, .3, 1.4, material(0x37566b), true, w * .45, 1.2);
    box(x, 1.15, z - d * .3, w * .4, .35, .25, new THREE.MeshBasicMaterial({ color: 0x5cc5e5 }));
  }
}

function buildShip() {
  box(0, -.72, 0, 86, .25, 72, material(0x060b10));
  for (const h of HALL_DEFS) hall(h);
  for (const h of HALL_DEFS) hallWalls(h);
  for (const r of ROOM_DEFS) roomBox(r);
  capHallEnds();

  // No solid global ceiling: the camera cannot get trapped above/below a ceiling slab.

  for (const v of VENTS) {
    box(v.x, .05, v.y, 1.85, .12, 1.85, material(0x13382c, .6, .4));
    box(v.x, .12, v.y, 1.55, .05, 1.55, new THREE.MeshBasicMaterial({ color: 0x2c9c74 }));
    for (let i = -1; i <= 1; i++) {
      box(v.x + i * .45, .16, v.y, .18, .04, 1.3, new THREE.MeshBasicMaterial({ color: 0x7dffd0 }));
    }
    box(v.x, .75, v.y, .12, .95, .12, new THREE.MeshBasicMaterial({ color: 0x5ff0c0, transparent: true, opacity: .5 }));
  }

  wallSeg(-43, 0, .5, 70, 5);
  wallSeg(32, 0, .5, 70, 5);
  wallSeg(0, -33, 76, .5, 5);
  wallSeg(0, 32, 76, .5, 5);
}

buildShip();

const stars = [];
for (let i = 0; i < 900; i++) {
  stars.push((Math.random() - .5) * 180, Math.random() * 75 - 8, (Math.random() - .5) * 180);
}
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xb8dfff, size: .16 })));

function createCharacter(color = 0x21a8e8, name = '') {
  const group = new THREE.Group();
  const parts = [];
  const suit = material(color, .45, .2);
  const dark = material(0x182b3a, .7, .3);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.46, .48, 6, 14), suit);
  torso.position.y = 1.22;
  torso.castShadow = true;
  group.add(torso);
  parts.push(torso);

  const legGeo = new THREE.CapsuleGeometry(.18, .28, 4, 10);
  legGeo.translate(0, -.3, 0);
  const legs = [];
  for (const sx of [-0.23, 0.23]) {
    const leg = new THREE.Mesh(legGeo, suit);
    leg.position.set(sx, 0.68, 0);
    leg.castShadow = true;
    group.add(leg);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(.26, .14, .34), dark);
    boot.position.set(0, -.48, .06);
    boot.castShadow = true;
    leg.add(boot);
    legs.push(leg);
    parts.push(leg);
  }

  const armGeo = new THREE.CapsuleGeometry(.135, .28, 4, 10);
  armGeo.translate(0, -.28, 0);
  const arms = [];
  for (const sx of [-0.56, 0.56]) {
    const arm = new THREE.Mesh(armGeo, suit);
    arm.position.set(sx, 1.48, 0);
    arm.rotation.z = sx > 0 ? -0.16 : 0.16;
    arm.castShadow = true;
    group.add(arm);
    const glove = new THREE.Mesh(new THREE.SphereGeometry(.15, 12, 10), suit);
    glove.position.set(0, -.44, 0);
    arm.add(glove);
    arms.push(arm);
    parts.push(arm);
  }

  const visorFrame = new THREE.Mesh(
    new THREE.SphereGeometry(.4, 18, 14),
    new THREE.MeshStandardMaterial({ color: 0x142a3a, metalness: .7, roughness: .3 })
  );
  visorFrame.scale.set(.94, .54, .31);
  visorFrame.position.set(0, 1.48, .39);
  group.add(visorFrame);

  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(.36, 20, 16),
    new THREE.MeshStandardMaterial({ color: 0xe6fbff, metalness: .35, roughness: .08, emissive: 0x2a7c99, emissiveIntensity: .8 })
  );
  visor.scale.set(.91, .50, .34);
  visor.position.set(0, 1.49, .445);
  group.add(visor);
  const visorGlint = new THREE.Mesh(new THREE.SphereGeometry(.105, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .58 }));
  visorGlint.scale.set(1.45, .55, .18);
  visorGlint.position.set(-.13, 1.62, .565);
  group.add(visorGlint);

  const pack = new THREE.Mesh(new THREE.CapsuleGeometry(.24, .34, 4, 10), dark);
  pack.scale.set(1, 1, .72);
  pack.position.set(0, 1.18, -.48);
  pack.castShadow = true;
  group.add(pack);
  const packLight = new THREE.Mesh(new THREE.SphereGeometry(.055, 12, 8),
    new THREE.MeshStandardMaterial({ color: 0x5ff0c0, emissive: 0x1b8c70, emissiveIntensity: .65, roughness: .3 }));
  packLight.position.set(0, 1.25, -.685);
  group.add(packLight);

  group.userData = {
    body: torso,
    parts,
    legs,
    arms,
    phase: 0,
    lastPos: new THREE.Vector3(),
    name: '',
    nameSprite: null,
    _color: color
  };
  if (name) setCharacterName(group, name);
  return group;
}

function setCharacterColor(group, color) {
  if (!group || !Number.isFinite(Number(color))) return;
  const hex = Number(color);
  group.userData._color = hex;
  const list = group.userData.parts || [];
  for (const m of list) {
    if (m.material && m.material.color) m.material.color.setHex(hex);
  }
}

function setCharacterName(group, name) {
  if (!group) return;
  name = String(name || '').trim().slice(0, 16);
  if (group.userData.name === name) return;
  group.userData.name = name;

  if (group.userData.nameSprite) {
    group.remove(group.userData.nameSprite);
    const sm = group.userData.nameSprite.material;
    if (sm) {
      if (sm.map) sm.map.dispose();
      sm.dispose();
    }
    group.userData.nameSprite = null;
  }
  if (!name) return;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 128);
  ctx.font = 'bold 62px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#02101a';
  ctx.strokeText(name, 256, 64);
  ctx.fillStyle = '#eaf7ff';
  ctx.fillText(name, 256, 64);

  const tex = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  sprite.scale.set(1.85, 0.46, 1);
  sprite.position.set(0, 2.34, 0);
  group.add(sprite);
  group.userData.nameSprite = sprite;
}

function animateCharacter(group, moving) {
  const d = group && group.userData;
  if (!d || !d.legs) return;
  if (moving) d.phase += 0.24;
  const swing = moving ? Math.sin(d.phase) * 0.75 : 0;
  d.legs[0].rotation.x = swing;
  d.legs[1].rotation.x = -swing;
  d.arms[0].rotation.x = -swing * 0.6;
  d.arms[1].rotation.x = swing * 0.6;
  if (d.body) d.body.position.y = 1.22 + (moving ? Math.abs(Math.sin(d.phase)) * 0.05 : 0);
}

const player = createCharacter();
scene.add(player);
player.position.set(0, 0, 0);

const remotePlayers = new Map();
const bodyMeshes = new Map();

let socket = null;
let myId = null;
let myRole = 'crew';
let matchStarted = false;
let roomPlayers = [];
let isRoomHost = false;
let currentRoomCode = '';
let roomMaxPlayers = 10;
let roomIsPublic = false;
let publicRooms = [];
let assignedTasks = [];
let completedTasks = 0;
let totalTasks = 0;
let gameState = null;
let currentTask = null;
let pendingTaskCompletionId = null;
let ventId = null;
let lastMove = 0;
// Start behind the character, facing from the cafeteria toward the ship interior.
let cameraYaw = Math.PI;
let cameraAutoYawOffset = 0;
let cameraPitchAssist = 0;
let cameraLastOrbitSearchAt = 0;
let cameraNeedsOrbitSearch = true;
let cameraAvatarHidden = false;
let cameraDistance = 5.6;
let cameraPitch = 0.55;
let activePointers = new Map();
let pinchDist = 0;
let cameraDrag = null;
let scanTimer = null;
let cardTimer = null;
let joystick = { x: 0, y: 0 };
let joyActive = false;
let movementPath = [];
let moveVelocityX = 0, moveVelocityZ = 0;
let lastMovementFrame = performance.now();

const hud = $('div', 'position:fixed;inset:0;z-index:5;pointer-events:none');
hud.innerHTML = `
<div id="topInfo" class="panel" style="position:absolute;top:calc(8px + env(safe-area-inset-top));left:calc(8px + env(safe-area-inset-left));font-size:13px;max-width:44vw">Ожидание подключения</div>
<div id="taskInfo" class="panel" style="position:absolute;top:calc(8px + env(safe-area-inset-top));right:calc(8px + env(safe-area-inset-right));font-size:12px;text-align:right;max-width:42vw">Задания: 0/0</div>
<div id="message" style="position:absolute;top:146px;left:50%;transform:translateX(-50%);background:#071522ed;padding:9px 14px;border-radius:10px;display:none;text-align:center;max-width:85vw"></div>
<div id="controls" style="position:absolute;top:calc(54px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);display:flex;gap:6px;pointer-events:auto;flex-wrap:nowrap;justify-content:center;max-width:76vw;overflow-x:auto;padding:3px 4px;scrollbar-width:none"></div>
<div id="stick" style="position:absolute;bottom:calc(18px + env(safe-area-inset-bottom));left:calc(18px + env(safe-area-inset-left));width:96px;height:96px;border:2px solid #9edaff77;border-radius:50%;background:#10283b99;pointer-events:auto;touch-action:none">
  <div id="knob" style="position:absolute;width:38px;height:38px;left:29px;top:29px;border-radius:50%;background:#6dcfffaa;border:2px solid #d5f5ff"></div>
</div>
<div id="taskPanel" class="panel" style="display:none;pointer-events:auto;position:fixed;inset:4%;max-width:520px;margin:auto;overflow:auto;text-align:center;max-height:92%;z-index:20;background:#071522f5"></div>
<div id="meetingPanel" class="panel" style="display:none;pointer-events:auto;position:fixed;inset:4%;max-width:520px;margin:auto;overflow:auto;text-align:center;max-height:92%;z-index:20;background:#071522f5"></div>
`;
const topInfo = byId('topInfo');
const taskInfo = byId('taskInfo');
const message = byId('message');
const controls = byId('controls');
const stick = byId('stick');
const knob = byId('knob');
const taskPanel = byId('taskPanel');
const meetingPanel = byId('meetingPanel');
hud.style.display = 'none';

const miniWrap = document.createElement('div');
miniWrap.style.cssText = 'position:absolute;top:calc(58px + env(safe-area-inset-top));right:calc(8px + env(safe-area-inset-right));width:108px;height:108px;background:#071522e8;border:1px solid #31516c;border-radius:10px;overflow:hidden;pointer-events:auto;z-index:6';
const miniCanvas = document.createElement('canvas');
miniCanvas.width = 108;
miniCanvas.height = 108;
miniCanvas.style.cssText = 'width:108px;height:108px;display:block';
miniWrap.appendChild(miniCanvas);
hud.appendChild(miniWrap);

let discoveredRooms = new Set(ROOM_DEFS.map(r => r.name));

const lobbyPanel = $('div', 'display:none;position:fixed;inset:0;z-index:25;background:#030b13ed;align-items:center;justify-content:center;padding:18px;overflow:auto');
lobbyPanel.innerHTML = '<div class="panel" style="width:min(420px,96vw);text-align:center;padding:22px">' +
  '<h2 style="color:#67d8ff">ЛОББИ КОМНАТЫ</h2>' +
  '<p style="color:#9bb8cc;margin:8px">Код для подключения друзей</p>' +
  '<div id="lobbyCode" style="font-size:30px;font-weight:bold;letter-spacing:5px;color:white;margin:8px"></div>' +
  '<button id="lobbyCopyCode" style="padding:6px 12px;font-size:12px">КОПИРОВАТЬ КОД</button>' +
  '<div id="lobbyCount" style="color:#9bb8cc;margin:12px"></div>' +
  '<div id="lobbyPlayers" style="text-align:left;background:#10283b;padding:12px;border-radius:10px;min-height:55px"></div>' +
  '<p id="lobbyHint" style="color:#9bb8cc;font-size:13px;margin:12px">Ожидание игроков...</p>' +
  '<div id="lobbyRoomMeta" style="color:#9bb8cc;font-size:12px"></div>' +
  '<button id="lobbySettings" style="width:100%;margin-top:8px">⚙ НАСТРОЙКИ</button>' +
  '<button id="lobbyStart" class="good" style="width:100%;margin-top:8px">НАЧАТЬ МАТЧ</button>' +
  '<button id="lobbyTestStart" style="width:100%;margin-top:7px;background:#31516a;border:1px solid #6aa9cf;color:#eaf7ff">ТЕСТОВЫЙ ЗАПУСК · 1 ИГРОК</button>' +
  '<button id="lobbyLeave" class="danger" style="width:100%;margin-top:8px">ВЫЙТИ ИЗ ЛОББИ</button>' +
'</div>';
lobbyPanel.addEventListener('click', e => {
  if (e.target && e.target.id === 'lobbyLeave') {
    try { if (socket) { socket.disconnect(); socket = null; } } catch (err) {}
    matchStarted = false;
    gameState = null;
    myRole = 'crew';
    assignedTasks = [];
    completedTasks = 0;
    totalTasks = 0;
    roomPlayers = [];
    isRoomHost = false;
    currentRoomCode = '';
    try { remotePlayers.forEach(r => scene.remove(r.mesh)); remotePlayers.clear(); } catch (err) {}
    try { bodyMeshes.forEach(m => scene.remove(m)); bodyMeshes.clear(); } catch (err) {}
    try { lobbyPanel.style.display = 'none'; } catch (err) {}
    try { taskPanel.style.display = 'none'; } catch (err) {}
    try { meetingPanel.style.display = 'none'; } catch (err) {}
    try { hud.style.display = 'none'; } catch (err) {}
    try { overlay.style.display = 'flex'; } catch (err) {}
  }
});

function renderLobby() {
  const codeEl = byId('lobbyCode');
  if (codeEl) codeEl.textContent = currentRoomCode || '';
  const copyCode = byId('lobbyCopyCode');
  if (copyCode) copyCode.onclick = async () => {
    try {
      await navigator.clipboard.writeText(currentRoomCode);
      say('Код комнаты скопирован');
    } catch {
      const field = document.createElement('textarea');
      field.value = currentRoomCode;
      document.body.appendChild(field); field.select();
      try { document.execCommand('copy'); say('Код комнаты скопирован'); } catch { say('Код: ' + currentRoomCode); }
      field.remove();
    }
  };
  const countEl = byId('lobbyCount');
  if (countEl) countEl.textContent = 'Игроков: ' + roomPlayers.length + '/' + roomMaxPlayers;
  const metaEl = byId('lobbyRoomMeta');
  if (metaEl) metaEl.textContent = (roomIsPublic ? 'Открытая комната · видна в общем списке' : 'Приватная комната · вход только по коду') + ' · минимум 4 игрока';
  const listEl = byId('lobbyPlayers');
  if (listEl) {
    listEl.innerHTML = '';
    roomPlayers.forEach(p => {
      const row = document.createElement('div');
      row.style.cssText = 'padding:8px 6px;border-bottom:1px solid #1c364a;display:flex;align-items:center;gap:10px';
      const dot = document.createElement('span');
      dot.style.cssText = 'width:14px;height:14px;border-radius:50%;display:inline-block;background:#' + Number(p.color || 0x21a8e8).toString(16).padStart(6, '0');
      const name = document.createElement('span');
      name.textContent = (p.id === myId ? '★ ' : '') + (p.name || 'Игрок') + (p.id === myId ? ' (ты)' : '');
      row.appendChild(dot);
      row.appendChild(name);
      listEl.appendChild(row);
    });
  }
  const hint = byId('lobbyHint');
  if (hint) hint.textContent = roomPlayers.length < 4 ? 'Нужно ещё ' + (4-roomPlayers.length) + ' игрока для старта' : 'Комната готова к запуску';
  isRoomHost = roomPlayers[0] && roomPlayers[0].id === myId;
  const start = byId('lobbyStart');
  if (start) {
    start.disabled = !isRoomHost || roomPlayers.length < 4;
    start.textContent = isRoomHost ? 'НАЧАТЬ МАТЧ' : 'ОЖИДАНИЕ ХОЗЯИНА';
    start.onclick = () => { if (isRoomHost) socket.emit('startGame'); };
  }
  const testStart = byId('lobbyTestStart');
  if (testStart) {
    testStart.style.display = isRoomHost && roomPlayers.length === 1 ? 'block' : 'none';
    testStart.onclick = () => { if (isRoomHost && roomPlayers.length === 1) socket.emit('startTestGame'); };
  }
  const settingsButton = byId('lobbySettings');
  if (settingsButton) settingsButton.onclick = openSettings;
}

function openLobby(data) {
  currentRoomCode = data.code || '';
  roomMaxPlayers = Math.max(4, Math.min(10, Number(data.maxPlayers) || 10));
  roomIsPublic = Boolean(data.isPublic);
  roomPlayers = data.players || [];
  isRoomHost = roomPlayers[0] && roomPlayers[0].id === myId;
  if (overlay) overlay.style.display = 'none';
  if (lobbyPanel) lobbyPanel.style.display = 'flex';
  renderLobby();
}

let sayTimer = null;
function say(text) {
  playSound(/ошиб|не удалось|нужно|заполнена/i.test(String(text)) ? 'error' : 'tap');
  const el = byId('message');
  if (!el) return;
  el.textContent = text;
  el.style.display = 'block';
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => { el.style.display = 'none'; }, 2600);
}

function button(text, fn, cls = '') {
  const b = document.createElement('button');
  b.textContent = text;
  if (cls) b.className = cls;
  b.onclick = fn;
  const c = byId('controls');
  if (c) c.appendChild(b);
  return b;
}

function updateTop() {
  const el = byId('topInfo');
  if (!el) return;
  const roleText = myRole === 'impostor' ? 'ПРЕДАТЕЛЬ' : 'ЭКИПАЖ';
  el.textContent = 'Игроков: ' + Math.max(1, roomPlayers.length) + ' | ' + roleText;
}

function updateTaskInfo() {
  const el = byId('taskInfo');
  if (!el) return;
  const done = assignedTasks.filter(t => t.done).length;
  el.textContent = 'Мои задания: ' + done + '/' + assignedTasks.length + ' | Команда: ' + completedTasks + '/' + totalTasks;
}

function distance(a, b) {
  if (!a || !b) return 0;
  const ax = a.x ?? 0, az = a.z ?? 0;
  const bx = b.x ?? 0, bz = b.z ?? 0;
  return Math.hypot(ax - bx, az - bz);
}

function worldPosition(x, y) {
  return new THREE.Vector3(Number(x) || 0, 0, Number(y) || 0);
}

function serverPosition() {
  return { x: player.position.x, y: player.position.z };
}

function addRemote(p) {
  if (!p || !p.id || p.id === myId) return;
  let remote = remotePlayers.get(p.id);
  if (!remote) {
    const mesh = createCharacter(p.color || 0xcccccc, p.name || 'Игрок');
    mesh.position.set(Number(p.x) || 0, 0, Number(p.y) || 0);
    scene.add(mesh);
    remote = { mesh };
    remotePlayers.set(p.id, remote);
  } else {
    if (p.color) setCharacterColor(remote.mesh, p.color);
    if (p.name) setCharacterName(remote.mesh, p.name);
  }
}

function updateRemote(data) {
  if (!data || !data.id || data.id === myId) return;
  const remote = remotePlayers.get(data.id);
  if (remote && remote.mesh) {
    remote.mesh.position.set(Number(data.x) || 0, 0, Number(data.y) || 0);
  }
}

function updateBodies(bodies) {
  const ids = new Set();
  for (const b of bodies || []) {
    ids.add(b.id);
    let mesh = bodyMeshes.get(b.id);
    if (!mesh) {
      mesh = new THREE.Mesh(new THREE.CapsuleGeometry(.4, .5, 4, 8), material(0x777777, .7, .2));
      mesh.position.set(Number(b.x) || 0, .5, Number(b.y) || 0);
      scene.add(mesh);
      bodyMeshes.set(b.id, mesh);
    } else {
      mesh.position.set(Number(b.x) || 0, .5, Number(b.y) || 0);
    }
  }
  for (const [id, mesh] of [...bodyMeshes.entries()]) {
    if (!ids.has(id)) { scene.remove(mesh); bodyMeshes.delete(id); }
  }
}

function nearestPlayer() {
  let best = null;
  remotePlayers.forEach((r, id) => {
    if (!r.mesh || !r.mesh.visible) return;
    const d = distance(player.position, r.mesh.position);
    if (!best || d < best.distance) best = { id, distance: d, mesh: r.mesh };
  });
  return best;
}

function syncPlayers(players) {
  if (!Array.isArray(players)) return;
  const ids = new Set();
  for (const p of players) {
    if (!p || !p.id) continue;
    ids.add(p.id);
    if (p.id === myId) continue;
    let remote = remotePlayers.get(p.id);
    if (!remote) {
      addRemote(p);
      remote = remotePlayers.get(p.id);
    }
    if (remote && remote.mesh) {
      if (!remote.mesh.userData.targetPos) remote.mesh.userData.targetPos = new THREE.Vector3();
      if (Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y))) {
        remote.mesh.userData.targetPos.set(Number(p.x), 0, Number(p.y));
      }
      if (Number.isFinite(Number(p.color))) setCharacterColor(remote.mesh, p.color);
      if (p.name) setCharacterName(remote.mesh, p.name);
      remote.mesh.visible = p.alive !== false;
    }
  }
  for (const [id, remote] of [...remotePlayers.entries()]) {
    if (!ids.has(id)) {
      if (remote && remote.mesh) scene.remove(remote.mesh);
      remotePlayers.delete(id);
    }
  }
}


let killReadyAt = 0;
let jumpY = 0, jumpVel = 0, isJumping = false;
function doJump() { if (isJumping) return; isJumping = true; jumpVel = 0.26; }
let lastHudTick = 0;
let fullMapOpen = false;
const SABOTAGE_INFO = {
  reactor: { name: 'РЕАКТОР', loc: 'Реактор', x: -36, z: -4 },
  lights: { name: 'ЭЛЕКТРИКА', loc: 'Электрика', x: -36, z: 12 },
  oxygen: { name: 'КИСЛОРОД', loc: 'Медблок', x: -16, z: -17 },
  communications: { name: 'СВЯЗЬ', loc: 'Связь', x: 22, z: 10 }
};

const locEl = document.createElement('div');
locEl.className = 'panel';
locEl.style.cssText = 'position:absolute;top:calc(58px + env(safe-area-inset-top));left:calc(8px + env(safe-area-inset-left));font-size:12px;padding:6px 10px;pointer-events:none';
hud.appendChild(locEl);

const taskHintEl = document.createElement('div');
taskHintEl.style.cssText = 'position:absolute;bottom:calc(124px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);background:#071522ee;border:1px solid #31516c;padding:8px 14px;border-radius:10px;font-size:13px;display:none;pointer-events:none';
hud.appendChild(taskHintEl);

const sabotageBanner = document.createElement('div');
sabotageBanner.style.cssText = 'position:absolute;top:96px;left:50%;transform:translateX(-50%);background:#5a1515ee;border:1px solid #ff6b6b;padding:8px 16px;border-radius:10px;font-size:13px;font-weight:bold;display:none;pointer-events:none;color:#ffd7d7';
hud.appendChild(sabotageBanner);

const killBtnEl = document.createElement('button');
killBtnEl.id = 'killBtn';
killBtnEl.textContent = 'УБИТЬ';
killBtnEl.style.cssText = 'position:absolute;bottom:24px;right:22px;width:86px;height:86px;border-radius:50%;background:#8a1f2b;border:3px solid #ff7a88;font-size:14px;font-weight:bold;display:none;pointer-events:auto;z-index:6;box-shadow:0 0 18px #ff000066';
hud.appendChild(killBtnEl);
killBtnEl.onclick = () => { if (typeof killAttempt === 'function') killAttempt(); };

const fullMapOverlay = document.createElement('div');
fullMapOverlay.style.cssText = 'position:fixed;inset:0;z-index:19;background:#020810ee;display:none;align-items:center;justify-content:center;padding:16px;pointer-events:auto';
const fullMapCanvas = document.createElement('canvas');
fullMapCanvas.width = 640;
fullMapCanvas.height = 460;
fullMapCanvas.style.cssText = 'width:min(640px,92vw);height:min(460px,82vh);background:#030a10;border:1px solid #31516c;border-radius:12px';
fullMapOverlay.appendChild(fullMapCanvas);
document.body.appendChild(fullMapOverlay);
fullMapOverlay.onclick = () => { fullMapOpen = false; fullMapOverlay.style.display = 'none'; };
if (miniWrap) {
  miniWrap.onclick = e => {
    e.stopPropagation();
    fullMapOpen = !fullMapOpen;
    fullMapOverlay.style.display = fullMapOpen ? 'flex' : 'none';
    if (fullMapOpen) drawFullMap();
  };
}

function roomAt(x, z) {
  let best = null;
  let bestScore = Infinity;
  for (const r of ROOM_DEFS) {
    const dx = Math.abs(x - r.x), dz = Math.abs(z - r.z);
    if (dx > r.w / 2 || dz > r.d / 2) continue;
    const score = (dx / Math.max(.1, r.w / 2)) ** 2 + (dz / Math.max(.1, r.d / 2)) ** 2;
    if (score < bestScore) { best = r; bestScore = score; }
  }
  return best ? best.name : 'КОРИДОР';
}

function currentRoomName() { return roomAt(player.position.x, player.position.z); }

function nearestVentInfo() {
  let best = null;
  for (const v of VENTS) {
    const d = Math.hypot(player.position.x - v.x, player.position.z - v.y);
    if (!best || d < best.distance) best = { id: v.id, distance: d, vent: v };
  }
  return best;
}

function taskRoomKnown(t) { return true; }







function showTaskList() {
  taskPanel.style.display = 'block';
  taskPanel.innerHTML = '<h2>ЗАДАНИЯ ЭКИПАЖА</h2><div id="taskList"></div>';
  const list = taskPanel.querySelector('#taskList');
  if (!assignedTasks.length) list.innerHTML = '<p>Задания отсутствуют. Возможно, ты предатель.</p>';
  for (const task of assignedTasks) {
    const dist = Number.isFinite(Number(task.x)) ? distance(player.position, worldPosition(task.x, task.y)) : 0;
    const b = document.createElement('button');
    b.textContent = (task.done ? '✓ ' : '□ ') + task.name + ' — ' + task.room + (task.done ? '' : ' • ' + Math.round(dist) + 'м');
    b.disabled = !!task.done;
    b.style.cssText = 'display:block;width:100%;margin:6px 0;text-align:left';
    b.onclick = () => {
      const d = Number.isFinite(Number(task.x)) ? distance(player.position, worldPosition(task.x, task.y)) : 0;
      if (d > 7.5) { say('Подойди ближе к терминалу «' + task.room + '»'); return; }
      openTask(task);
    };
    list.appendChild(b);
  }
  const close = document.createElement('button');
  close.textContent = 'Закрыть';
  close.onclick = closeTaskPanel;
  taskPanel.appendChild(close);
}

function closeTaskPanel() {
  if (scanTimer) { clearInterval(scanTimer); scanTimer = null; }
  if (cardTimer) { clearInterval(cardTimer); cardTimer = null; }
  currentTask = null;
  pendingTaskCompletionId = null;
  taskPanel.style.display = 'none';
}

function finishTask(task) {
  if (!task || task.done || pendingTaskCompletionId) return;
  if (!socket?.connected) { say('Нет соединения с сервером'); return; }
  // Keep the task panel open until the server confirms the completion.
  pendingTaskCompletionId = task.id;
  say('Проверяем выполнение задания...');
  socket.emit('completeTask', task.id);
}

function openTask(task) {

if (myRole === 'impostor') {
    say('Предатель не выполняет задания');
    return;
  }
  currentTask = task;
  taskPanel.style.display = 'block';
  taskPanel.innerHTML =
    '<h2>' + (task.name || 'Задание') + '</h2>' +
    '<p style="color:#9bb8cc;margin:8px">' + (task.room || '') + '</p>' +
    '<div id="mini" style="padding:15px;min-height:140px;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px"></div>' +
    '<button id="taskClose">Отмена</button>';
  byId('taskClose').onclick = closeTaskPanel;
  const mini = taskPanel.querySelector('#mini');
  const key = ((task.id || '') + ' ' + (task.name || '') + ' ' + (task.room || '')).toLowerCase();
  const done = () => finishTask(task);

  if (key.includes('провод') || key.includes('wire')) {
    mini.innerHTML = '<p style="width:100%">Нажми провода по порядку: красный, синий, жёлтый, зелёный.</p>';
    let seq = [];
    const cols = ['#d64c54', '#327ec1', '#d2b63f', '#3ca879'];
    const labels = ['КРАСНЫЙ', 'СИНИЙ', 'ЖЁЛТЫЙ', 'ЗЕЛЁНЫЙ'];
    cols.forEach((color, i) => {
      const b = document.createElement('button');
      b.textContent = labels[i];
      b.style.cssText = 'background:' + color + ';min-width:110px';
      b.onclick = () => {
        seq.push(i);
        b.disabled = true;
        if (seq.length === 4) {
          if (seq.every((v, j) => v === j)) done();
          else {
            say('Неверный порядок. Начни заново.');
            seq = [];
            mini.querySelectorAll('button').forEach(x => x.disabled = false);
          }
        }
      };
      mini.appendChild(b);
    });
  } else if (key.includes('реактор') || key.includes('двигател') || key.includes('engine') || key.includes('reactor')) {
    mini.innerHTML = '<p style="width:100%">Активируй клапаны по возрастанию: 1 → 5.</p>';
    let next = 1;
    [3, 1, 5, 2, 4].forEach(n => {
      const b = document.createElement('button');
      b.textContent = String(n);
      b.style.cssText = 'width:62px;height:62px;font-size:22px;border-radius:14px';
      b.onclick = () => {
        if (n === next) {
          b.className = 'good';
          b.disabled = true;
          next++;
          if (next === 6) done();
        } else {
          next = 1;
          mini.querySelectorAll('button').forEach(x => { x.className = ''; x.disabled = false; });
          say('Неверная последовательность');
        }
      };
      mini.appendChild(b);
    });
  } else if (key.includes('мед') || key.includes('med')) {
    mini.innerHTML = '<p style="width:100%">Идёт сканирование. Не закрывай окно.</p>' +
      '<div style="width:100%;height:22px;background:#16364b;border-radius:11px;overflow:hidden">' +
      '<div id="scanBar" style="height:100%;width:0;background:#4fe0b0;transition:width .1s"></div></div>';
    let progress = 0;
    scanTimer = setInterval(() => {
      const bar = mini.querySelector('#scanBar');
      if (!bar || currentTask !== task) { clearInterval(scanTimer); scanTimer = null; return; }
      progress += 2;
      bar.style.width = Math.min(100, progress) + '%';
      if (progress >= 100) { clearInterval(scanTimer); scanTimer = null; done(); }
    }, 100);
  } else if (key.includes('карт') || key.includes('card') || key.includes('админ')) {
    mini.innerHTML = '<p style="width:100%">Удерживай кнопку, чтобы провести карту.</p>';
    const b = document.createElement('button');
    b.textContent = 'ПРОВЕСТИ КАРТУ';
    b.style.cssText = 'min-width:180px;height:64px;font-size:18px';
    mini.appendChild(b);
    let hold = 0;
    b.onpointerdown = () => {
      hold = 0;
      cardTimer = setInterval(() => {
        hold += 4;
        b.textContent = 'ПРОВЕСТИ КАРТУ ' + Math.min(100, hold) + '%';
        if (hold >= 100) { clearInterval(cardTimer); cardTimer = null; done(); }
      }, 60);
    };
    const cancel = () => {
      if (cardTimer) { clearInterval(cardTimer); cardTimer = null; }
      b.textContent = 'ПРОВЕСТИ КАРТУ';
    };
    b.onpointerup = cancel;
    b.onpointerleave = cancel;
    b.onpointercancel = cancel;
  } else if (key.includes('припас') || key.includes('склад') || key.includes('cargo') || key.includes('storage')) {
    mini.innerHTML = '<p style="width:100%">Нажми на подсвеченный ящик. 6 ящиков.</p>';
    const cells = [];
    const order = [4, 1, 5, 0, 3, 2];
    const clicked = [];
    const highlight = (idx) => {
      cells.forEach((c, i) => {
        c.style.borderColor = i === idx ? '#ffd54a' : '#54718c';
        c.style.boxShadow = i === idx ? '0 0 12px #ffd54a' : 'none';
      });
    };
    for (let i = 0; i < 6; i++) {
      const b = document.createElement('button');
      b.textContent = 'ЯЩИК';
      b.style.cssText = 'width:84px;height:60px;background:#233b4f';
      b.onclick = () => {
        if (i !== order[clicked.length]) { say('Не тот ящик'); return; }
        b.className = 'good';
        b.disabled = true;
        clicked.push(i);
        if (clicked.length === 6) done();
        else highlight(order[clicked.length]);
      };
      cells.push(b);
      mini.appendChild(b);
    }
    highlight(order[0]);
  } else if (key.includes('оруж') || key.includes('weapon')) {
    mini.innerHTML = '<p style="width:100%">Сбей 5 целей. Нажимай на красную точку.</p>';
    const arena = document.createElement('div');
    arena.style.cssText = 'position:relative;width:260px;height:150px;background:#0d2030;border:1px solid #31516c;border-radius:12px;overflow:hidden';
    const target = document.createElement('button');
    target.textContent = '✕';
    target.style.cssText = 'position:absolute;left:40px;top:40px;width:54px;height:54px;border-radius:50%;background:#d64c54;font-size:22px;transition:left .15s,top .15s';
    arena.appendChild(target);
    mini.appendChild(arena);
    let hits = 0;
    const move = () => {
      target.style.left = Math.floor(Math.random() * 190) + 'px';
      target.style.top = Math.floor(Math.random() * 85) + 'px';
    };
    move();
    target.onclick = () => {
      hits++;
      if (hits >= 5) done();
      else { move(); say('Попадание ' + hits + '/5'); }
    };
  } else if (key.includes('навигац') || key.includes('nav')) {
    mini.innerHTML = '<p style="width:100%">Совмести курсор с центром и зафиксируй.</p>';
    const bar = document.createElement('div');
    bar.style.cssText = 'position:relative;width:280px;height:34px;background:#0d2030;border:1px solid #31516c;border-radius:8px;overflow:hidden';
    const center = document.createElement('div');
    center.style.cssText = 'position:absolute;left:138px;top:0;width:4px;height:100%;background:#4fe0b0';
    const marker = document.createElement('div');
    marker.style.cssText = 'position:absolute;top:4px;width:26px;height:26px;border-radius:6px;background:#6dcfff';
    bar.appendChild(center);
    bar.appendChild(marker);
    mini.appendChild(bar);
    let pos = Math.random() * 240 + 10;
    const update = () => { marker.style.left = pos + 'px'; };
    update();
    const left = document.createElement('button');
    left.textContent = '◀';
    const right = document.createElement('button');
    right.textContent = '▶';
    const lock = document.createElement('button');
    lock.textContent = 'ЗАФИКСИРОВАТЬ';
    lock.className = 'good';
    left.onclick = () => { pos = Math.max(0, pos - 18); update(); };
    right.onclick = () => { pos = Math.min(254, pos + 18); update(); };
    lock.onclick = () => {
      if (Math.abs(pos - 126) <= 16) done();
      else say('Курс не совпал. Попробуй ещё.');
    };
    mini.appendChild(left);
    mini.appendChild(right);
    mini.appendChild(lock);
  } else if (key.includes('связ') || key.includes('comm')) {
    mini.innerHTML = '<p style="width:100%">Повтори сигнал: запомни порядок вспышек.</p>';
    const colors = ['#d64c54', '#327ec1', '#d2b63f', '#3ca879'];
    const btns = [];
    const seqTarget = [];
    for (let i = 0; i < 4; i++) seqTarget.push(Math.floor(Math.random() * 4));
    let seq = [];
    for (let i = 0; i < 4; i++) {
      const b = document.createElement('button');
      b.style.cssText = 'width:58px;height:58px;border-radius:12px;background:#233b4f';
      b.onclick = () => {
        if (currentTask !== task) return;
        if (seq.length < seqTarget.length && i === seqTarget[seq.length]) {
          seq.push(i);
          b.style.background = colors[i];
          if (seq.length === seqTarget.length) done();
        } else {
          say('Сигнал неверный. Начни заново.');
          seq = [];
          btns.forEach(x => x.style.background = '#233b4f');
        }
      };
      btns.push(b);
      mini.appendChild(b);
    }
    let step = 0;
    const flash = () => {
      if (step >= seqTarget.length || currentTask !== task) return;
      const idx = seqTarget[step];
      btns[idx].style.background = colors[idx];
      cardTimer = setTimeout(() => {
        btns[idx].style.background = '#233b4f';
        step++;
        cardTimer = setTimeout(flash, 180);
      }, 320);
    };
    cardTimer = setTimeout(flash, 400);
  } else if (key.includes('щит') || key.includes('shield')) {
    mini.innerHTML = '<p style="width:100%">Включи все 3 щита.</p>';
    let on = 0;
    for (let i = 0; i < 3; i++) {
      const b = document.createElement('button');
      b.textContent = 'ЩИТ ' + (i + 1);
      b.style.cssText = 'width:110px;height:64px';
      b.onclick = () => {
        if (b.classList.contains('good')) return;
        b.classList.add('good');
        on++;
        if (on >= 3) done();
      };
      mini.appendChild(b);
    }
  } else {
    mini.innerHTML = '<p style="width:100%">Активируй все элементы системы.</p>';
    let count = 0;
    for (let i = 0; i < 6; i++) {
      const b = document.createElement('button');
      b.textContent = '●';
      b.style.cssText = 'width:56px;height:56px;margin:4px;border-radius:14px';
      b.onclick = () => {
        if (b.disabled) return;
        b.disabled = true;
        b.className = 'good';
        count++;
        if (count === 6) done();
      };
      mini.appendChild(b);
    }
  }
}

function showSabotage() {
  taskPanel.style.display = 'block';
  taskPanel.innerHTML = '<h2>САБОТАЖ</h2><p>Выбери систему</p>';

  const options = [
    ['Реактор', 'reactor'],
    ['Освещение', 'lights'],
    ['Кислород', 'oxygen'],
    ['Связь', 'communications']
  ];

  for (const [label, type] of options) {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.margin = '5px';
    b.onclick = () => {
      socket.emit('sabotage', type);
      closeTaskPanel();
    };
    taskPanel.appendChild(b);
  }

  const close = document.createElement('button');
  close.textContent = 'Закрыть';
  close.onclick = closeTaskPanel;
  taskPanel.appendChild(close);
}











function leaveMatch() {
  try { if (socket) { socket.disconnect(); socket = null; } } catch (e) {}
  matchStarted = false;
  gameState = null;
  myRole = 'crew';
  assignedTasks = [];
  completedTasks = 0;
  totalTasks = 0;
  roomPlayers = [];
  isRoomHost = false;
  currentRoomCode = '';
  try { closeTaskPanel(); meetingPanel.style.display = 'none'; lobbyPanel.style.display = 'none'; } catch (e) {}
  try { remotePlayers.forEach(r => scene.remove(r.mesh)); remotePlayers.clear(); } catch (e) {}
  try { bodyMeshes.forEach(m => scene.remove(m)); bodyMeshes.clear(); } catch (e) {}
  try { player.visible = true; player.position.set(0, 0, 0); } catch (e) {}
  try { refreshControls(); } catch (e) {}
  hud.style.display = 'none';
  overlay.style.display = 'flex';
}

function refreshControls() {
  controls.innerHTML = '';
  if (!matchStarted) return;

  button('Задания', showTaskList);
  button('Настройки', openSettings);
button('Действие', nearbyAction, 'action');
  // Keep meeting/report controls available in solo QA mode as well.
  // The server still validates distance, body state, cooldowns and player status.
  button('Репорт', reportNearbyBody);
  button('Собрание', () => {
    if (Math.hypot(player.position.x, player.position.z + 25) > 3.9) {
      say('Собрание можно созвать только за столом в Кафетерии');
      return;
    }
    socket.emit('callMeeting');
  }, 'action');

  if (myRole === 'impostor') {
    button('Саботаж', showSabotage, 'danger');
    if (ventId) {
      button('Выйти из люка', () => socket.emit('leaveVent'), 'good');
      button('Сменить люк', () => socket.emit('useVent', ventId));
    } else {
      button('Люк', () => {
        const info = nearestVentInfo();
        if (info && info.distance < 3.4) socket.emit('useVent', info.id);
        else say('Подойди к люку (зелёная решётка)');
      });
    }
  }

  if (gameState && gameState.sabotage) {
    const fb = document.createElement('button');
    fb.id = 'btnFix';
    fb.className = 'good';
    fb.textContent = 'Устранить';
    fb.onclick = fixSabotageAttempt;
    controls.appendChild(fb);
  }

  button('Выйти', leaveMatch, 'danger');
}

let meetingChat = [];
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function renderMeetingChat() {
  const box = byId('meetingChat');
  if (!box) return;
  if (!meetingChat.length) { box.innerHTML = '<span style="color:#7c96a8">Обсудите, кто предатель...</span>'; return; }
  let html = '';
  for (const m of meetingChat) {
    const col = Number.isFinite(Number(m.color)) ? '#' + Number(m.color).toString(16).padStart(6, '0') : '#9bd8ff';
    html += '<div style="margin-bottom:5px"><b style="color:' + col + '">' + escapeHtml(m.name || 'Игрок') + ':</b> ' + escapeHtml(m.text || '') + '</div>';
  }
  box.innerHTML = html;
  box.scrollTop = box.scrollHeight;
}
function showMeeting(data) {
  meetingChat = [];
  meetingPanel.style.display = 'block';
  const players = ((gameState && gameState.players) || roomPlayers).filter(p => p.alive !== false && p.id !== myId);
  meetingPanel.innerHTML =
    '<div style="display:flex;gap:12px;height:100%;min-height:250px">' +
      '<div style="flex:1;display:flex;flex-direction:column;min-width:0">' +
        '<h2 style="margin:0 0 8px">СОБРАНИЕ</h2>' +
        '<div id="meetingChat" style="flex:1;min-height:110px;overflow:auto;background:#0d2030;border:1px solid #31516c;border-radius:10px;padding:8px;text-align:left;font-size:12px"></div>' +
        '<div style="display:flex;gap:6px;margin-top:8px">' +
          '<input id="chatInput" maxlength="120" placeholder="Сообщение..." style="flex:1;margin:0;padding:9px">' +
          '<button id="chatSend" class="action">Отправить</button>' +
        '</div>' +
      '</div>' +
      '<div style="flex:1;display:flex;flex-direction:column;min-width:0">' +
        '<div style="color:#9bb8cc;margin-bottom:6px">Голосование</div>' +
        '<div id="voteList" style="flex:1;overflow:auto"></div>' +
      '</div>' +
    '</div>';
  renderMeetingChat();
  const list = byId('voteList');
  if (list) {
    players.forEach(p => {
      const b = document.createElement('button');
      b.textContent = 'Голос за ' + (p.name || 'Игрок');
      b.style.cssText = 'display:block;width:100%;margin:5px 0';
      b.onclick = () => { socket.emit('castVote', p.id); b.disabled = true; };
      list.appendChild(b);
    });
    const skip = document.createElement('button');
    skip.textContent = 'Пропустить';
    skip.style.cssText = 'display:block;width:100%;margin:5px 0';
    skip.onclick = () => { socket.emit('castVote', 'skip'); skip.disabled = true; };
    list.appendChild(skip);
  }
  const input = byId('chatInput');
  const sendBtn = byId('chatSend');
  const send = () => {
    if (!input || !socket) return;
    const t = input.value.trim();
    if (!t) return;
    socket.emit('meetingMessage', t);
    input.value = '';
  };
  if (sendBtn) sendBtn.onclick = send;
  if (input) input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); send(); } };
}

function endMatch(data) {
  matchStarted = false;
  hud.style.display = 'none';
  try { fullMapOverlay.style.display = 'none'; fullMapOpen = false; } catch(e) {}
  closeTaskPanel();
  meetingPanel.style.display = 'none';
  lobbyPanel.style.display = 'none';
  refreshControls();

  const winner = data?.winner === 'crew' ? 'ПОБЕДА ЭКИПАЖА' : 'ПОБЕДА ПРЕДАТЕЛЕЙ';
  const panel = $('div',
    'position:fixed;inset:0;z-index:40;background:#030b13ed;display:flex;align-items:center;justify-content:center;padding:20px'
  );

  panel.innerHTML = `
    <div class="panel" style="width:min(420px,95vw);text-align:center">
      <h1 style="color:#67d8ff">${winner}</h1>
      <p style="margin:15px 0;color:#c5d8e6">${data?.reason || 'Матч завершён'}</p>
      <button id="returnMenu" class="good" style="width:100%">ВЕРНУТЬСЯ В МЕНЮ</button>
    </div>
  `;

  byId('returnMenu').onclick = () => {
    panel.remove();
    try {
      matchStarted = false;
      gameState = null;
      myRole = 'crew';
      assignedTasks = [];
      completedTasks = 0;
      totalTasks = 0;
    } catch (e) {}
    try {
      closeTaskPanel();
      meetingPanel.style.display = 'none';
      lobbyPanel.style.display = 'none';
    } catch (e) {}
    try { refreshControls(); } catch (e) {}
    try {
      remotePlayers.forEach(r => scene.remove(r.mesh));
      remotePlayers.clear();
      bodyMeshes.forEach(m => scene.remove(m));
      bodyMeshes.clear();
    } catch (e) {}
    try {
      player.visible = true;
      player.position.set(0, 0, 0);
    } catch (e) {}
    try {
      if (socket) { socket.disconnect(); socket = null; }
    } catch (e) {}
    try {
      roomPlayers = [];
      isRoomHost = false;
      currentRoomCode = '';
    } catch (e) {}
    try {
      hud.style.display = 'none';
    if (overlay) overlay.style.display = 'flex';
    } catch (e) {}
  };
}

function connect(mode, code, roomOptions = {}) {
  const name = byId('playerName').value.trim() || 'Игрок';
  const url = byId('serverUrl').value.trim().replace(/\/+$/, '');

  if (!url) {
    say('Укажи адрес сервера');
    return;
  }

  byId('connectInfo').textContent = 'Подключение...';
  if (socket) socket.disconnect();
  currentRoomCode = '';

  socket = io(url, {
    auth: { sessionToken },
    transports: ['websocket', 'polling'],
    timeout: 25000,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 8000
  });

  let initialIntentSent = false;
  let lastJoinSocketId = '';
  let lastJoinCode = '';
  const requestJoin = roomCode => {
    if (!roomCode || (lastJoinSocketId === socket.id && lastJoinCode === roomCode)) return;
    lastJoinSocketId = socket.id;
    lastJoinCode = roomCode;
    socket.emit('joinRoom', { name, code: roomCode });
    byId('connectInfo').textContent = 'Возвращаем в комнату...';
  };
  socket.on('sessionRestored', data => {
    currentRoomCode = data?.code || '';
    if (currentRoomCode) requestJoin(currentRoomCode);
  });
  socket.on('sessionMissing', () => {
    if (currentRoomCode) {
      // The 20-second grace period expired; do not keep trying to join a stale room.
      currentRoomCode = '';
      lastJoinSocketId = '';
      lastJoinCode = '';
      matchStarted = false;
      gameState = null;
      assignedTasks = [];
      completedTasks = 0;
      totalTasks = 0;
      ventId = null;
      player.visible = false;
      if (hud) hud.style.display = 'none';
      if (lobbyPanel) lobbyPanel.style.display = 'none';
      if (meetingPanel) meetingPanel.style.display = 'none';
      if (overlay) overlay.style.display = 'flex';
      byId('connectInfo').textContent = 'Время возврата истекло. Подключись к комнате заново.';
      say('Время возврата истекло. Подключись к комнате заново.');
      return;
    }
    if (initialIntentSent) return;
    initialIntentSent = true;
    socket.emit(mode, { name, code, ...roomOptions });
  });
  socket.on('connect', () => {
    myId = socket.id;
    socket.emit('requestRoomList');
    // Ask the server every time; it knows whether the grace session still exists.
    socket.emit('checkSession');
    byId('connectInfo').textContent = 'Соединение установлено';
  });

  socket.on('disconnect', reason => {
    movementPath.length = 0;
    moveVelocityX = 0;
    moveVelocityZ = 0;
    if (currentRoomCode) {
      byId('connectInfo').textContent = 'Связь потеряна (' + reason + '). Переподключаемся...';
    }
  });

  socket.on('connect_error', e => {
    byId('connectInfo').textContent = 'Ошибка подключения: ' + e.message;
  });

  socket.on('roomError', e => say(typeof e === 'string' ? e : 'Ошибка комнаты'));
  socket.on('roomList', list => { publicRooms = Array.isArray(list) ? list : []; renderPublicRooms(); });
  socket.on('gameError', e => {
    if (pendingTaskCompletionId) {
      pendingTaskCompletionId = null;
      const retryTask = currentTask;
      if (retryTask && taskPanel.style.display === 'block') {
        closeTaskPanel();
        openTask(retryTask);
      }
    }
    say(typeof e === 'string' ? e : 'Ошибка игры');
  });

  socket.on('roomJoined', data => {
    try {
      currentRoomCode = data.code || '';
      roomMaxPlayers = Math.max(4, Math.min(10, Number(data.maxPlayers) || 10));
      roomIsPublic = Boolean(data.isPublic);
      if (byId('roomCode')) byId('roomCode').value = data.code || '';
      if (overlay) overlay.style.display = 'none';
      const lobbySpawn = getPlayerSpawn(data.players, myId);
      player.position.set(lobbySpawn.x, 0, lobbySpawn.y);
      movementPath.length = 0;
      moveVelocityX = 0;
      moveVelocityZ = 0;
      try { syncPlayers(data.players || []); } catch (err) {}
      if (matchStarted) {
        if (lobbyPanel) lobbyPanel.style.display = 'none';
        hud.style.display = 'block';
        updateTop();
        return;
      }
      if (lobbyPanel) lobbyPanel.style.display = 'flex';
      try { openLobby(data); } catch (err) { console.error('openLobby error', err); }
      try { renderLobby(); } catch (err) { console.error('renderLobby error', err); }
      say('Ты в комнате. Код: ' + data.code);
    } catch (e) { console.error(e); }
  });

  socket.on('playerJoined', p => {
    addRemote(p);
    if (!roomPlayers.some(x => x.id === p.id)) roomPlayers.push(p);
    if (lobbyPanel.style.display === 'flex') {
      isRoomHost = roomPlayers[0]?.id === myId;
      renderLobby();
    }
    say((p.name || 'Игрок') + ' подключился');
  });

  socket.on('playerMoved', updateRemote);

  socket.on('playerLeft', id => {
    const remote = remotePlayers.get(id);
    if (remote) scene.remove(remote.mesh);
    remotePlayers.delete(id);
    roomPlayers = roomPlayers.filter(p => p.id !== id);
    if (lobbyPanel.style.display === 'flex') {
      isRoomHost = roomPlayers[0]?.id === myId;
      renderLobby();
    }
    updateTop();
  });

  socket.on('matchResumed', data => {
    if (!data?.state || !data?.player || !data?.roleData) return;
    currentRoomCode = data.code || currentRoomCode;
    if (byId('roomCode')) byId('roomCode').value = currentRoomCode;
    const state = data.state;
    const resumedPlayer = data.player;
    gameState = state;
    matchStarted = true;
    myRole = data.roleData.role || 'crew';
    const completed = new Set(data.roleData.completed || []);
    assignedTasks = (data.roleData.tasks || []).map(task => ({ ...task, done: completed.has(task.id) }));
    completedTasks = Number(state.completedTasks) || 0;
    totalTasks = Number(state.totalTasks) || 0;
    ventId = resumedPlayer.ventId || null;
    player.position.set(Number(resumedPlayer.x) || 0, 0, Number(resumedPlayer.y) || 0);
    movementPath.length = 0;
    player.visible = Boolean(resumedPlayer.alive) && !resumedPlayer.inVent;
    moveVelocityX = 0;
    moveVelocityZ = 0;
    if (overlay) overlay.style.display = 'none';
    if (lobbyPanel) lobbyPanel.style.display = 'none';
    hud.style.display = 'block';
    meetingPanel.style.display = 'none';
    if (state.players) syncPlayers(state.players);
    if (state.bodies) updateBodies(state.bodies);
    if (state.meeting) {
      showMeeting({
        callerId: state.meeting.callerId,
        bodyId: state.meeting.bodyId,
        players: state.players.filter(p => p.alive).map(p => ({ id: p.id, name: p.name, color: p.color }))
      });
    }
    refreshControls();
    updateTaskInfo();
    updateTop();
    say('Связь восстановлена. Ты вернулся в матч.');
  });

  socket.on('roleAssigned', data => {
    myRole = data.role || 'crew';
    assignedTasks = (data.tasks || []).map(t => ({ ...t, done: false }));
    say(myRole === 'impostor' ? 'ТЫ ПРЕДАТЕЛЬ' : 'ТЫ ЧЛЕН ЭКИПАЖА');
    refreshControls();
    updateTaskInfo();
    updateTop();
  });

  socket.on('gameStarted', data => {
    playSound('success');
    matchStarted = true;
    hud.style.display = 'block';
    const spawn = getPlayerSpawn(data?.players, myId);
    player.position.set(spawn.x, 0, spawn.y);
    movementPath.length = 0;
    moveVelocityX = 0;
    moveVelocityZ = 0;
    discoveredRooms.add('КАФЕТЕРИЙ');
    if (socket) socket.emit('move', serverPosition());
    lobbyPanel.style.display = 'none';
    if (data?.players) syncPlayers(data.players);
    refreshControls();
    say('Матч начался!');
  });

  socket.on('gameState', state => {
    const testModeChanged = !gameState || Boolean(gameState.testMode) !== Boolean(state.testMode);
    gameState = state;
    if (testModeChanged) refreshControls();
    if (state.players) syncPlayers(state.players);
    if (typeof state.completedTasks === 'number') completedTasks = state.completedTasks;
    if (typeof state.totalTasks === 'number') totalTasks = state.totalTasks;
    if (state.bodies) updateBodies(state.bodies);
    if (state.meeting === null && meetingPanel.style.display === 'block') {
      meetingPanel.style.display = 'none';
    }
    updateTaskInfo();
  });

  socket.on('taskCompleted', data => {
    const task = assignedTasks.find(t => t.id === data.taskId);
    if (task) task.done = true;
    if (pendingTaskCompletionId === data.taskId) {
      pendingTaskCompletionId = null;
      if (currentTask?.id === data.taskId) closeTaskPanel();
    }
    say('Задание выполнено');
    updateTaskInfo();
  });

  socket.on('taskProgress', data => {
    completedTasks = data.completed ?? completedTasks;
    totalTasks = data.total ?? totalTasks;
    updateTaskInfo();
  });

  socket.on('sabotageStarted', data => { say('САБОТАЖ: ' + data.type); refreshControls(); });
  socket.on('sabotageFixed', () => { say('Саботаж устранён'); refreshControls(); });

  socket.on('ventMoved', data => {
    if (data.id === myId) {
      ventId = data.ventId || null;
      if (Number.isFinite(Number(data.x)) && Number.isFinite(Number(data.y))) {
        player.position.x = Number(data.x);
        player.position.z = Number(data.y);
        movementPath.length = 0;
        moveVelocityX = 0;
        moveVelocityZ = 0;
      }
      player.visible = !data.inVent;
      refreshControls();
    }
  });

  socket.on('movementRejected', position => {
    if (!position || !Number.isFinite(Number(position.x)) || !Number.isFinite(Number(position.y))) return;
    player.position.x = Number(position.x);
    player.position.z = Number(position.y);
    movementPath.length = 0;
    moveVelocityX = 0;
    moveVelocityZ = 0;
  });

  socket.on('meetingStarted', data => showMeeting(data));
  socket.on('meetingMessage', msg => { meetingChat.push(msg); renderMeetingChat(); });
  socket.on('voteUpdated', data => say(`Проголосовало: ${data.votes}/${data.total}`));

  socket.on('meetingEnded', data => {
    meetingPanel.style.display = 'none';
    if (gameState) gameState.phase = 'playing';
    if (data.eliminatedId) {
      say(data.eliminatedId === myId ? 'Тебя исключили!' :
        'Игрок исключён. Роль: ' + (data.eliminatedRole === 'impostor' ? 'предатель' : 'экипаж'));
    } else {
      say(data.tied ? 'Голоса разделились' : 'Никого не исключили');
    }
  });

  socket.on('playerEliminated', data => {
    if (data.id === myId) {
      player.visible = false;
      say('Тебя устранили. Наблюдай за игрой.');
    } else if (data.by === myId) {
      killReadyAt = Date.now() + 25000;
    }
  });

  socket.on('gameEnded', endMatch);
}

byId('createRoom').onclick = () => connect('createRoom', '');
byId('joinRoom').onclick = () => {
  const code = byId('roomCode').value.trim();
  if (!code) {
    say('Введи код комнаты');
    return;
  }
  connect('joinRoom', code);
};

function setJoystick(event) {
  const rect = stick.getBoundingClientRect();
  const dx = event.clientX - (rect.left + rect.width / 2);
  const dy = event.clientY - (rect.top + rect.height / 2);
  const length = Math.hypot(dx, dy);
  const max = 31;
  const scale = Math.min(1, max / (length || 1));

  joystick.x = dx * scale / max;
  joystick.y = dy * scale / max;
  knob.style.transform = `translate(${joystick.x * max}px,${joystick.y * max}px)`;
}

stick.addEventListener('pointerdown', event => {
  joyActive = true;
  stick.setPointerCapture(event.pointerId);
  setJoystick(event);
});
stick.addEventListener('pointermove', event => {
  if (joyActive) setJoystick(event);
});

function stopJoystick() {
  joyActive = false;
  joystick = { x: 0, y: 0 };
  knob.style.transform = 'translate(0,0)';
}
stick.addEventListener('pointerup', stopJoystick);
stick.addEventListener('pointercancel', stopJoystick);

const keys = {};
addEventListener('keydown', e => keys[e.key.toLowerCase()] = true);
addEventListener('keyup', e => keys[e.key.toLowerCase()] = false);

renderer.domElement.addEventListener('pointerdown', event => {
  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (activePointers.size === 1) {
    cameraDrag = { x: event.clientX, y: event.clientY };
    cameraNeedsOrbitSearch = true;
  } else if (activePointers.size === 2) {
    cameraDrag = null;
    const pts = [...activePointers.values()];
    pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }
});
renderer.domElement.addEventListener('pointermove', event => {
  if (activePointers.has(event.pointerId)) {
    activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }
  if (activePointers.size === 2) {
    const pts = [...activePointers.values()];
    const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (pinchDist > 0) {
      cameraDistance = THREE.MathUtils.clamp(cameraDistance - (dist - pinchDist) * 0.02, 3.2, 7.5);
    }
    pinchDist = dist;
    return;
  }
  if (cameraDrag) {
    const dx = event.clientX - cameraDrag.x;
    const dy = event.clientY - cameraDrag.y;
    cameraDrag.x = event.clientX;
    cameraDrag.y = event.clientY;
    cameraYaw -= dx * 0.008;
    cameraPitch = THREE.MathUtils.clamp(cameraPitch + dy * 0.005, 0.22, 0.62);
    cameraAutoYawOffset = 0;
    cameraPitchAssist = cameraPitch;
  }
});
const releasePointer = event => {
  activePointers.delete(event.pointerId);
  if (activePointers.size < 2) pinchDist = 0;
  if (activePointers.size === 0) cameraDrag = null;
};
renderer.domElement.addEventListener('pointerup', releasePointer);
renderer.domElement.addEventListener('pointercancel', releasePointer);
renderer.domElement.addEventListener('wheel', event => {
  cameraDistance = THREE.MathUtils.clamp(cameraDistance + event.deltaY * .015, 3.2, 7.5);
}, { passive: true });

function insideWalkableFloor(x, z) {
  return ROOM_DEFS.some(r =>
    x >= r.x - r.w / 2 && x <= r.x + r.w / 2 &&
    z >= r.z - r.d / 2 && z <= r.z + r.d / 2
  ) || HALL_DEFS.some(h =>
    x >= h.x - h.w / 2 && x <= h.x + h.w / 2 &&
    z >= h.z - h.d / 2 && z <= h.z + h.d / 2
  );
}
function blocked(x, z) {
  // Validate each local movement segment with the same room-transition,
  // floor and obstacle rules used by the authoritative server.
  return !isWalkablePath(
    { x: player.position.x, y: player.position.z },
    { x, y: z },
    .12
  );
}
function recordMovementPath() {
  const point = { x: player.position.x, y: player.position.z };
  const last = movementPath[movementPath.length - 1];
  if (!last || Math.hypot(point.x - last.x, point.y - last.y) > 0.001) movementPath.push(point);
}
function moveWithCollision(dx, dz) {
  // Keep the collision margin smaller at doorways and use bounded substeps.
  // Resolve axes separately so a wall contact does not cancel the open axis.
  const length = Math.hypot(dx, dz);
  if (length < 0.0001) return false;
  const steps = Math.max(1, Math.ceil(length / .12));
  const sx = dx / steps, sz = dz / steps;
  let moved = false;
  for (let i = 0; i < steps; i++) {
    const nextX = player.position.x + sx;
    if (!blocked(nextX, player.position.z)) {
      player.position.x = nextX;
      recordMovementPath();
      moved = true;
    }
    const nextZ = player.position.z + sz;
    if (!blocked(player.position.x, nextZ)) {
      player.position.z = nextZ;
      recordMovementPath();
      moved = true;
    }
  }
  return moved;
}

function updateHudDynamic() {
  const now = Date.now();
  if (now - lastHudTick < 150) return;
  lastHudTick = now;

  const room = currentRoomName();
  if (room !== 'КОРИДОР') discoveredRooms.add(room);
  locEl.textContent = 'ЛОКАЦИЯ: ' + room;

  let nearTask = null;
  let nearTaskDistance = 6.0;
  for (const t of assignedTasks) {
    if (t.done || !Number.isFinite(Number(t.x))) continue;
    const d = distance(player.position, worldPosition(t.x, t.y));
    if (d < nearTaskDistance) { nearTask = t; nearTaskDistance = d; }
  }
  if (nearTask) {
    taskHintEl.style.display = 'block';
    taskHintEl.textContent = 'Задание рядом: ' + nearTask.name + ' — нажми «Действие»';
  } else if (myRole === 'impostor') {
    const vi = nearestVentInfo();
    if (vi && vi.distance < 3.2) {
      taskHintEl.style.display = 'block';
      taskHintEl.textContent = 'Рядом люк — нажми «Люк»';
    } else taskHintEl.style.display = 'none';
  } else taskHintEl.style.display = 'none';

  if (gameState && gameState.sabotage) {
    const info = SABOTAGE_INFO[gameState.sabotage.type];
    sabotageBanner.style.display = 'block';
    sabotageBanner.textContent = '⚠ САБОТАЖ: ' + (info ? info.name + ' — устранить в «' + info.loc + '»' : gameState.sabotage.type);
  } else sabotageBanner.style.display = 'none';

  const jb2 = byId('jumpBtn');
  if (jb2) jb2.style.display = (matchStarted && player.visible && taskPanel.style.display !== 'block' && meetingPanel.style.display !== 'block') ? 'block' : 'none';
  if (myRole === 'impostor' && matchStarted && player.visible && taskPanel.style.display !== 'block' && meetingPanel.style.display !== 'block') {
    const target = nearestPlayer();
    const nearVictim = target && target.distance < 2.9;
    if (nearVictim) {
      const rem = Math.max(0, killReadyAt - now);
      killBtnEl.style.display = 'block';
      if (rem > 0) {
        killBtnEl.disabled = true;
        killBtnEl.textContent = Math.ceil(rem / 1000) + 'с';
      } else {
        killBtnEl.disabled = false;
        killBtnEl.textContent = 'УБИТЬ';
      }
    } else killBtnEl.style.display = 'none';
  } else killBtnEl.style.display = 'none';
}

function cameraBlockedAt(x, z) {
  // Camera must stay over the ship's walkable footprint and outside solid props.
  if (!insideWalkableFloor(x, z)) return true;
  for (const c of colliders) {
    if (Math.abs(x - c.x) < c.w / 2 + .38 && Math.abs(z - c.z) < c.d / 2 + .38) return true;
  }
  return false;
}
function setCameraAvatarVisibility(visible) {
  const hidden = !visible;
  if (cameraAvatarHidden === hidden) return;
  cameraAvatarHidden = hidden;
  // Keep the player group active for movement while hiding only its rendered parts.
  player.traverse(object => {
    if (object.isMesh || object.isSprite) object.visible = visible;
  });
}
function cameraOccluded(target) {
  const origin = target || new THREE.Vector3(player.position.x, .85 + jumpY * .6, player.position.z);
  cameraRayDirection.copy(camera.position).sub(origin);
  const length = cameraRayDirection.length();
  if (length < .1) return false;
  cameraRaycaster.set(origin, cameraRayDirection.normalize());
  cameraRaycaster.near = .04;
  cameraRaycaster.far = Math.max(.04, length - .22);
  const hit = cameraRaycaster.intersectObjects(cameraOccluders, false)[0];
  if (!hit) return false;

  // Correct the smoothed camera itself, not only its desired destination.
  // Stop before the first obstruction so lerp cannot leave the camera behind a wall.
  const safeDistance = Math.max(.16, hit.distance - .28);
  camera.position.copy(origin).addScaledVector(cameraRayDirection, safeDistance);
  camera.lookAt(origin);
  return true;
}
function cameraMaxDistance(tx, tz, dx, dz, desired, pitch = cameraPitch) {
  cameraRayOrigin.set(tx, .85 + jumpY * .6, tz);
  const rise = Math.sin(pitch) * 1.15;
  cameraRayDirection.set(dx, rise, dz).normalize();
  const rayScale = Math.sqrt(1 + rise * rise);
  cameraRaycaster.set(cameraRayOrigin, cameraRayDirection);
  cameraRaycaster.near = .04;
  cameraRaycaster.far = desired * rayScale;
  const hit = cameraRaycaster.intersectObjects(cameraOccluders, false)[0];
  const rayLimit = hit ? Math.max(0, Math.min(desired, (hit.distance - .32) / rayScale)) : desired;
  let safe = 0;
  for (let d = .24; d <= rayLimit + .001; d += .08) {
    if (cameraBlockedAt(tx + dx * d, tz + dz * d)) break;
    safe = d;
  }
  // A short shoulder/near-first-person view is safer than forcing a camera
  // position through an obstruction or jumping to the far side of a wall.
  return Math.min(desired, safe || Math.min(.24, desired));
}

// When a wall or corridor edge blocks the preferred shoulder view, search nearby
// orbit positions before allowing the camera to collapse into the character.
function resolveCameraPlacement(tx, tz) {
  const basePitch = cameraPitch;
  const baseDesired = Math.cos(basePitch) * cameraDistance;
  const currentPitch = Math.max(basePitch, cameraPitchAssist);
  const currentYaw = cameraYaw + cameraAutoYawOffset;
  let selectedDx = Math.sin(currentYaw);
  let selectedDz = Math.cos(currentYaw);
  let selectedPitch = currentPitch;
  let selectedDistance = cameraMaxDistance(
    tx, tz, selectedDx, selectedDz,
    Math.cos(selectedPitch) * cameraDistance, selectedPitch
  );
  const comfortDistance = Math.min(2.7, baseDesired * 0.56);
  const now = performance.now();

  // Search immediately when the current view becomes obstructed, then throttle
  // retries while the player remains beside the same wall. Normal frames need
  // only one camera raycast; the multi-angle search runs occasionally.
  if (selectedDistance < comfortDistance &&
      (cameraNeedsOrbitSearch || now - cameraLastOrbitSearchAt > 320)) {
    cameraLastOrbitSearchAt = now;
    cameraNeedsOrbitSearch = false;
    const offsets = [0, .55, -.55, 1.1, -1.1, 1.65, -1.65, Math.PI];
    const pitches = [basePitch, Math.max(basePitch, 1.02), Math.max(basePitch, 1.12)];
    let best = null;
    for (const pitch of pitches) {
      const desired = Math.cos(pitch) * cameraDistance;
      for (const offset of offsets) {
        const yaw = cameraYaw + offset;
        const dx = Math.sin(yaw), dz = Math.cos(yaw);
        const distance = cameraMaxDistance(tx, tz, dx, dz, desired, pitch);
        const score = distance - Math.abs(offset) * .30 - (pitch - basePitch) * .95;
        if (!best || score > best.score) best = { offset, pitch, desired, distance, score };
      }
    }
    if (best && best.distance > selectedDistance + .35) {
      cameraAutoYawOffset = best.offset;
      cameraPitchAssist = best.pitch;
      selectedDx = Math.sin(cameraYaw + cameraAutoYawOffset);
      selectedDz = Math.cos(cameraYaw + cameraAutoYawOffset);
      selectedPitch = Math.max(basePitch, cameraPitchAssist);
      selectedDistance = best.distance;
    }
  } else if (selectedDistance >= comfortDistance) {
    cameraNeedsOrbitSearch = true;
    const hasAssist = Math.abs(cameraAutoYawOffset) > .035 ||
      cameraPitchAssist > basePitch + .025;
    if (hasAssist && now - cameraLastOrbitSearchAt > 320) {
      cameraLastOrbitSearchAt = now;
      const directDistance = cameraMaxDistance(
        tx, tz, Math.sin(cameraYaw), Math.cos(cameraYaw), baseDesired, basePitch
      );
      if (directDistance > selectedDistance + .65) {
        cameraAutoYawOffset *= .78;
        cameraPitchAssist = basePitch + (cameraPitchAssist - basePitch) * .78;
        if (Math.abs(cameraAutoYawOffset) < .035) cameraAutoYawOffset = 0;
        if (Math.abs(cameraPitchAssist - basePitch) < .025) cameraPitchAssist = basePitch;
        selectedDx = Math.sin(cameraYaw + cameraAutoYawOffset);
        selectedDz = Math.cos(cameraYaw + cameraAutoYawOffset);
        selectedPitch = Math.max(basePitch, cameraPitchAssist);
        selectedDistance = cameraMaxDistance(
          tx, tz, selectedDx, selectedDz,
          Math.cos(selectedPitch) * cameraDistance, selectedPitch
        );
      }
    }
  }

  return { dx: selectedDx, dz: selectedDz, distance: selectedDistance, pitch: selectedPitch };
}
function animate() {
  requestAnimationFrame(animate);
  if (isJumping) { jumpVel -= 0.02; jumpY += jumpVel; if (jumpY <= 0) { jumpY = 0; jumpVel = 0; isJumping = false; } }
  player.position.y = jumpY;

  const forward = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0) - joystick.y;
  const side = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) + joystick.x;

  const nowFrame=performance.now();
  const dt=Math.min(.05,Math.max(.001,(nowFrame-lastMovementFrame)/1000));
  lastMovementFrame=nowFrame;
  const active=matchStarted&&player.visible&&socket?.connected&&taskPanel.style.display!=='block'&&meetingPanel.style.display!=='block';
  const inputLength=Math.hypot(forward,side);
  let desiredX=0,desiredZ=0;
  if(active&&inputLength>.001){
    const f=forward/inputLength,sde=side/inputLength;
    const movementYaw = cameraYaw + cameraAutoYawOffset;
    desiredX=sde*Math.cos(movementYaw)-f*Math.sin(movementYaw);
    desiredZ=-sde*Math.sin(movementYaw)-f*Math.cos(movementYaw);
  }
  // Плавный разгон и торможение вместо резкого старта/остановки.
  const response=(active&&inputLength>.001)?Math.min(1,dt*11):Math.min(1,dt*14);
  moveVelocityX+=(desiredX*7.2-moveVelocityX)*response;
  moveVelocityZ+=(desiredZ*7.2-moveVelocityZ)*response;
  if(!active){moveVelocityX=0;moveVelocityZ=0;}
  let movedNow=false;
  if(Math.hypot(moveVelocityX,moveVelocityZ)>.035){
    movedNow=moveWithCollision(moveVelocityX*dt,moveVelocityZ*dt);
    player.rotation.y=Math.atan2(moveVelocityX,moveVelocityZ);
  }else{moveVelocityX=0;moveVelocityZ=0;}

  const localName = ((byId('playerName') && byId('playerName').value) || '').trim();
  if (localName && player.userData.name !== localName) setCharacterName(player, localName);
  animateCharacter(player, movedNow);

  remotePlayers.forEach((remote, id) => {
    const m = remote && remote.mesh;
    if (!m) return;
    const info = roomPlayers.find(q => q.id === id);
    if (info) {
      if (info.name && m.userData.name !== info.name) setCharacterName(m, info.name);
      if (Number.isFinite(Number(info.color)) && m.userData._color !== Number(info.color)) setCharacterColor(m, info.color);
    }
    if (m.userData.targetPos) m.position.lerp(m.userData.targetPos, .22);
    const dxm = m.position.x - m.userData.lastPos.x;
    const dzm = m.position.z - m.userData.lastPos.z;
    const dd = dxm * dxm + dzm * dzm;
    if (dd > .0002) { m.rotation.y = Math.atan2(dxm, dzm); animateCharacter(m, true); }
    else animateCharacter(m, false);
    m.userData.lastPos.copy(m.position);
  });

  if (socket && socket.connected && matchStarted && Date.now() - lastMove > 100) {
    lastMove = Date.now();
    const position = serverPosition();
    position.path = movementPath.splice(0, movementPath.length);
    socket.emit('move', position);
  }

  const target = new THREE.Vector3(player.position.x, .85 + jumpY * .6, player.position.z);
  const cameraPlan = resolveCameraPlacement(player.position.x, player.position.z);
  // If every shoulder angle is obstructed, switch to a clean near-first-person
  // fallback instead of rendering the camera inside the avatar.
  setCameraAvatarVisibility(cameraPlan.distance > 1.15);
  const maxHoriz = cameraPlan.distance;
  const cx = target.x + cameraPlan.dx * maxHoriz;
  const cz = target.z + cameraPlan.dz * maxHoriz;
  const cy = Math.min(4.65, .85 + Math.sin(cameraPlan.pitch) * Math.max(maxHoriz, 1.2) * 1.15);
  camera.position.lerp(new THREE.Vector3(cx, cy, cz), .28);
  camera.lookAt(target);
  cameraOccluded(target);

  updateHudDynamic();
  drawMinimap();
  if (fullMapOpen) drawFullMap();
  renderer.render(scene, camera);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

updateTop();
updateTaskInfo();

function nearestBody() {
  let best = null;
  bodyMeshes.forEach((mesh, id) => {
    const d = distance(player.position, mesh.position);
    if (!best || d < best.distance) best = { id, distance: d };
  });
  return best;
}
function reportNearbyBody() {
  const body = nearestBody();
  if (body && body.distance < 2.9) socket.emit('reportBody', body.id);
  else say('Рядом нет тела');
}
function fixSabotageAttempt() {
  if (!gameState || !gameState.sabotage) return;
  const type = gameState.sabotage.type;
  const info = SABOTAGE_INFO[type];
  if (!info) return;
  const d = Math.hypot(player.position.x - info.x, player.position.z - info.z);
  if (d > 4.5) { say('Подойди к месту саботажа: ' + info.loc); return; }
  socket.emit('fixSabotage', type);
}
function killAttempt() {
  if (Date.now() < killReadyAt) { say('Перезарядка убийства: ' + Math.ceil((killReadyAt - Date.now()) / 1000) + 'с'); return; }
  const target = nearestPlayer();
  if (!target || target.distance > 3.0) { say('Рядом нет цели'); return; }
  socket.emit('eliminatePlayer', target.id);
}
function nearbyAction() {
  if (myRole === 'impostor') {
    const body = nearestBody();
    if (body && body.distance < 2.9) { socket.emit('reportBody', body.id); return; }
    const target = nearestPlayer();
    if (target && target.distance < 3.0) { killAttempt(); return; }
    say('Подойди к игроку или телу');
    return;
  }
  let bestTask = null;
  for (const t of assignedTasks) {
    if (t.done || !Number.isFinite(Number(t.x))) continue;
    const d = distance(player.position, worldPosition(t.x, t.y));
    if (d < 7.5) {
      if (!bestTask || d < bestTask.distance) bestTask = { task: t, distance: d };
    }
  }
  if (bestTask) { openTask(bestTask.task); return; }
  const body = nearestBody();
  if (body && body.distance < 2.9) { socket.emit('reportBody', body.id); return; }
  if (gameState && gameState.sabotage) {
    const info = SABOTAGE_INFO[gameState.sabotage.type];
    if (info && Math.hypot(player.position.x - info.x, player.position.z - info.z) < 4.5) {
      socket.emit('fixSabotage', gameState.sabotage.type);
      return;
    }
  }
  say('Рядом нет доступного действия');
}
function drawMapTo(ctx, W, H, local) {
  if (!ctx) return;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#06131d';
  ctx.fillRect(0, 0, W, H);

  const minX = -45, maxX = 34, minZ = -35, maxZ = 34;
  const px = player.position.x, pz = player.position.z;
  const localScale = 5.2;
  const fullScale = Math.min((W - 16) / (maxX - minX), (H - 16) / (maxZ - minZ));
  const scale = local ? localScale : fullScale;
  const ox = (W - (maxX - minX) * fullScale) / 2;
  const oz = (H - (maxZ - minZ) * fullScale) / 2;
  const tx = local ? (x => W / 2 + (x - px) * scale) : (x => ox + (x - minX) * scale);
  const tz = local ? (z => H / 2 + (z - pz) * scale) : (z => oz + (z - minZ) * scale);

  for (const h of HALL_DEFS) {
    const rx = tx(h.x - h.w / 2), rz = tz(h.z - h.d / 2), rw = h.w * scale, rd = h.d * scale;
    if (local && (rx > W || rz > H || rx + rw < 0 || rz + rd < 0)) continue;
    ctx.fillStyle = '#173343';
    ctx.fillRect(rx, rz, rw, rd);
    ctx.strokeStyle = '#2e6078';
    ctx.lineWidth = 1;
    ctx.strokeRect(rx, rz, rw, rd);
  }

  for (const r of ROOM_DEFS) {
    const c = new THREE.Color(r.accent).offsetHSL(0, 0.12, 0.14);
    const col = '#' + c.getHex().toString(16).padStart(6, '0');
    const rx = tx(r.x - r.w / 2), rz = tz(r.z - r.d / 2), rw = r.w * scale, rd = r.d * scale;
    if (local && (rx > W || rz > H || rx + rw < 0 || rz + rd < 0)) continue;
    ctx.fillStyle = col;
    ctx.fillRect(rx, rz, rw, rd);
    ctx.strokeStyle = '#7cc9e4';
    ctx.lineWidth = local ? 1.2 : 1.6;
    ctx.strokeRect(rx, rz, rw, rd);
    if (!local) {
      ctx.fillStyle = '#e8f6ff';
      ctx.font = 'bold 10px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(r.name, rx + rw / 2, rz + rd / 2);
    } else if (rw > 26 && rd > 14) {
      ctx.fillStyle = '#d5eefc';
      ctx.font = 'bold 6px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(r.name.slice(0, 6), rx + rw / 2, rz + rd / 2);
    }
  }

  const curRoom = ROOM_DEFS.find(r => r.name === currentRoomName());
  if (curRoom) {
    const rx = tx(curRoom.x - curRoom.w / 2), rz = tz(curRoom.z - curRoom.d / 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = local ? 1.5 : 2.5;
    ctx.strokeRect(rx, rz, curRoom.w * scale, curRoom.d * scale);
  }

  if (assignedTasks) {
    const pulse = (Date.now() % 800) < 400;
    for (const t of assignedTasks) {
      if (t.done || !Number.isFinite(Number(t.x))) continue;
      const mx = tx(Number(t.x)), mz = tz(Number(t.y));
      if (local && (mx < 0 || mx > W || mz < 0 || mz > H)) continue;
      ctx.fillStyle = pulse ? '#fff27a' : '#ffab00';
      ctx.beginPath();
      ctx.arc(mx, mz, (local ? 2.8 : 4.2) + (pulse ? 1.2 : 0), 0, Math.PI * 2);
      ctx.fill();
      if (pulse) {
        ctx.strokeStyle = '#fff9c4';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(mx, mz, local ? 4.6 : 7, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  if (myRole === 'impostor') {
    for (const v of VENTS) {
      const vx = tx(v.x), vz = tz(v.y);
      if (local && (vx < 0 || vx > W || vz < 0 || vz > H)) continue;
      ctx.fillStyle = '#49f0ad';
      ctx.fillRect(vx - (local ? 2 : 3), vz - (local ? 2 : 3), local ? 4 : 6, local ? 4 : 6);
    }
  }

  if (gameState && gameState.bodies) {
    for (const b of gameState.bodies) {
      const bx = tx(Number(b.x)), bz = tz(Number(b.y !== undefined ? b.y : b.z));
      if (!Number.isFinite(bx) || !Number.isFinite(bz)) continue;
      if (local && (bx < 0 || bx > W || bz < 0 || bz > H)) continue;
      ctx.strokeStyle = '#ff5b6e';
      ctx.lineWidth = local ? 2 : 3;
      const rr = local ? 3 : 5;
      ctx.beginPath();
      ctx.moveTo(bx - rr, bz - rr); ctx.lineTo(bx + rr, bz + rr);
      ctx.moveTo(bx + rr, bz - rr); ctx.lineTo(bx - rr, bz + rr);
      ctx.stroke();
    }
  }

  remotePlayers.forEach((remote, id) => {
    const m = remote && remote.mesh;
    if (!m) return;
    const cx = tx(m.position.x), cy = tz(m.position.z);
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
    if (local && (cx < 0 || cx > W || cy < 0 || cy > H)) return;
    const info = roomPlayers.find(q => q.id === id);
    const col = info && Number.isFinite(Number(info.color)) ? '#' + Number(info.color).toString(16).padStart(6, '0') : '#ffffff';
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx, cy, local ? 2.8 : 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#02121c';
    ctx.lineWidth = 1;
    ctx.stroke();
  });

  const cx = tx(px), cy = tz(pz);
  const yaw = player.rotation.y;
  const arrowSize = local ? 7 : 10;
  const fx = Math.sin(yaw) * arrowSize, fz = Math.cos(yaw) * arrowSize;
  const pxo = -fz * .45, pzo = fx * .45;
  ctx.fillStyle = '#7ef0ff';
  ctx.beginPath();
  ctx.moveTo(cx + fx, cy + fz);
  ctx.lineTo(cx - fx * .55 + pxo, cy - fz * .55 + pzo);
  ctx.lineTo(cx - fx * .55 - pxo, cy - fz * .55 - pzo);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#02121c';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}
function drawMinimap() {
  const ctx = miniCanvas.getContext('2d');
  if (!ctx) return;
  drawMapTo(ctx, miniCanvas.width, miniCanvas.height, true);
}
function drawFullMap() {
  const ctx = fullMapCanvas.getContext('2d');
  if (!ctx) return;
  drawMapTo(ctx, fullMapCanvas.width, fullMapCanvas.height, false);
}

// Круглая кнопка прыжка рядом с джойстиком
if (!document.getElementById('jumpBtn')) {
  const jb = document.createElement('button');
  jb.id = 'jumpBtn';
  jb.textContent = '⤒';
  jb.style.cssText = 'position:absolute;bottom:26px;left:126px;width:62px;height:62px;border-radius:50%;background:#1f5f7a;border:2px solid #6fd8ff;color:#eaf7ff;font-size:24px;font-weight:bold;display:none;pointer-events:auto;z-index:6;';
  hud.appendChild(jb);
  jb.onclick = () => { if (typeof doJump === 'function') doJump(); };
}

async function runRoomMechanicsTest() {
  const url = byId('serverUrl').value.trim().replace(/\/+$/, '');
  if (!url) throw new Error('Не указан адрес сервера');
  const clients = [];
  const connectClient = () => new Promise((resolve, reject) => {
    const client = io(url, { transports: ['websocket','polling'], timeout: 12000, reconnection: false });
    clients.push(client);
    const timer = setTimeout(() => reject(new Error('Тайм-аут подключения тестового клиента')), 14000);
    client.once('connect', () => { clearTimeout(timer); resolve(client); });
    client.once('connect_error', err => { clearTimeout(timer); reject(err); });
  });
  const waitEvent = (client, event, timeout = 7000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => { client.off(event, handler); reject(new Error('Нет ответа: ' + event)); }, timeout);
    const handler = data => { clearTimeout(timer); resolve(data); };
    client.once(event, handler);
  });
  try {
    const privateHost = await connectClient();
    const privateJoined = waitEvent(privateHost, 'roomJoined');
    privateHost.emit('createRoom', { name: 'Тест приватной', isPublic: false, maxPlayers: 4 });
    const privateRoom = await privateJoined;
    const minStartWait = waitEvent(privateHost, 'gameError');
    privateHost.emit('startGame');
    const minStartMessage = await minStartWait;

    const publicHost = await connectClient();
    const publicJoined = waitEvent(publicHost, 'roomJoined');
    publicHost.emit('createRoom', { name: 'Тест открытой', isPublic: true, maxPlayers: 10 });
    const publicRoom = await publicJoined;

    const listWait = waitEvent(publicHost, 'roomList');
    publicHost.emit('requestRoomList');
    const list = await listWait;

    const privateGuests = [];
    for (let i = 0; i < 3; i++) {
      const guest = await connectClient();
      const joined = waitEvent(guest, 'roomJoined');
      guest.emit('joinRoom', { code: privateRoom.code, name: 'Тест гость ' + (i + 1) });
      await joined;
      privateGuests.push(guest);
    }
    const startWait = waitEvent(privateHost, 'gameStarted');
    privateHost.emit('startGame');
    const startedMatch = await startWait;
    const overflow = await connectClient();
    const fullWait = waitEvent(overflow, 'roomError');
    overflow.emit('joinRoom', { code: privateRoom.code, name: 'Лишний игрок' });
    const fullMessage = await fullWait;

    const publicGuest = await connectClient();
    const publicJoinWait = waitEvent(publicGuest, 'roomJoined');
    publicGuest.emit('joinPublicRoom', { code: publicRoom.code, name: 'Тест открытый гость' });
    const publicJoinedGuest = await publicJoinWait;

    return {
      timestamp: new Date().toISOString(),
      server: url,
      privateRoom: { created: !privateRoom.isPublic && privateRoom.maxPlayers === 4, codeHiddenFromList: !list.some(r => r.code === privateRoom.code), capacityFour: privateGuests.length === 3 && /заполнена/i.test(String(fullMessage)), minimumFourRequired: /минимум 4/i.test(String(minStartMessage)), startsWithFourHumans: startedMatch.players?.length === 4 },
      publicRoom: { created: publicRoom.isPublic && publicRoom.maxPlayers === 10, visibleInList: list.some(r => r.code === publicRoom.code), joinFromList: publicJoinedGuest.code === publicRoom.code },
      checks: 8,
      passed: [!privateRoom.isPublic && privateRoom.maxPlayers === 4, !list.some(r => r.code === privateRoom.code), privateGuests.length === 3, /заполнена/i.test(String(fullMessage)), /минимум 4/i.test(String(minStartMessage)), startedMatch.players?.length === 4, publicRoom.isPublic && publicRoom.maxPlayers === 10, list.some(r => r.code === publicRoom.code) && publicJoinedGuest.code === publicRoom.code].filter(Boolean).length
    };
  } finally {
    clients.forEach(client => { try { client.disconnect(); } catch {} });
  }
}


animate();


byId('createRoom').onclick = () => {
  const isPublic = byId('roomVisibility').value === 'public';
  const maxPlayers = Number(byId('roomMaxPlayers').value);
  connect('createRoom', '', { isPublic, maxPlayers });
};
byId('joinRoom').onclick = () => {
  const code = (byId('roomCode')?.value || '').trim();
  if (!code) { if (byId('connectInfo')) byId('connectInfo').textContent = 'Введи код комнаты'; return; }
  connect('joinRoom', code);
};
function renderPublicRooms() {
  const box = byId('publicRooms');
  if (!box) return;
  box.innerHTML = '';
  if (!publicRooms.length) { box.textContent = 'Сейчас нет открытых комнат'; return; }
  publicRooms.forEach(room => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:6px;padding:6px 2px;border-bottom:1px solid #29445a';
    const label = document.createElement('span');
    label.style.cssText = 'flex:1;min-width:0';
    label.textContent = room.hostName + ' · ' + room.count + '/' + room.maxPlayers + ' · ' + room.code;
    const join = document.createElement('button');
    join.textContent = 'Войти';
    join.style.cssText = 'padding:5px 8px;font-size:11px';
    join.onclick = () => connect('joinPublicRoom', room.code);
    row.append(label, join);
    box.appendChild(row);
  });
}
byId('refreshRooms').onclick = () => {
  if (socket?.connected) socket.emit('requestRoomList');
  else {
    const url = byId('serverUrl').value.trim().replace(/\/+$/, '');
    if (!url) { byId('connectInfo').textContent = 'Укажи сервер'; return; }
    socket = io(url, { transports: ['websocket','polling'], timeout: 25000 });
    socket.once('connect', () => socket.emit('requestRoomList'));
    socket.on('roomList', list => { publicRooms = Array.isArray(list) ? list : []; renderPublicRooms(); });
    socket.on('connect_error', e => { byId('connectInfo').textContent = 'Ошибка: ' + e.message; });
  }
};
