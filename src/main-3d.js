import * as THREE from 'three';
import { io } from 'socket.io-client';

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
  'position:fixed;inset:0;z-index:30;display:flex;align-items:center;justify-content:center;background:radial-gradient(#16334c,#030811);padding:16px;overflow:auto'
);
overlay.innerHTML = `
<div class="panel" style="width:min(440px,96vw);text-align:center">
  <h1 style="color:#67d8ff;margin:5px">SPACE MYSTERY</h1>
  <div style="color:#9bb8cc;margin-bottom:15px">3D MULTIPLAYER</div>
  <input id="playerName" maxlength="16" placeholder="Имя игрока" value="Игрок">
  <input id="serverUrl" placeholder="Адрес сервера" value="https://space-mystery-vc57.onrender.com">
  <div style="display:flex;gap:8px;margin:8px 0">
    <button id="onlineMode" class="action" style="flex:1">Интернет</button>
    <button id="lanMode" style="flex:1">Локальный Wi-Fi</button>
  </div>
  <input id="roomCode" maxlength="8" placeholder="Код комнаты">
  <div style="display:flex;gap:8px;margin-top:8px">
    <button id="createRoom" class="good" style="flex:1">Создать комнату</button>
    <button id="joinRoom" class="action" style="flex:1">Войти</button>
  </div>
  <div id="connectInfo" style="font-size:13px;color:#9bb8cc;margin-top:12px">Выбери режим подключения</div>
  <div style="font-size:12px;color:#829caf;margin-top:12px">Для Wi-Fi запусти сервер на телефоне-хосте и введи его локальный IP с портом 3000.</div>
</div>`;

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
scene.fog = new THREE.Fog(0x030916, 62, 125);

const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, .1, 200);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;touch-action:none';
document.body.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xa6d7ff, 0x17202b, 2.4));
const sun = new THREE.DirectionalLight(0xc5e5ff, 2.2);
sun.position.set(-12, 26, 12);
sun.castShadow = true;
scene.add(sun);

const material = (color, roughness = .8, metalness = .1) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

const floorMat = material(0x263e50);
const wallMat = material(0x60798b);
const trimMat = material(0x36a5c7, .35, .6);
const darkMat = material(0x101e2b);
const colliders = [];
const labels = [];

function box(x, y, z, w, h, d, mat, collide = false) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  if (collide) colliders.push({ x, z, w, d });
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
  box(x, .55, z, 1.25, 1.1, 1.1, material(0x806344));
  box(x, .57, z, .12, 1.12, 1.13, material(0xb08a58));
  box(x, .57, z, 1.27, 1.12, .12, material(0xb08a58));
}

const ROOM_DEFS = [
  { x: 0, z: -25, w: 18, d: 14, name: 'КАФЕТЕРИЙ', accent: 0x243f52, doors: ['S','W','E'] },
  { x: -16, z: -17, w: 9, d: 10, name: 'МЕДБЛОК', accent: 0x1c5144, doors: ['N','S'] },
  { x: -27, z: -24.5, w: 10, d: 11, name: 'ВЕРХНИЙ ДВИГАТЕЛЬ', accent: 0x4a3320, doors: ['E','S'] },
  { x: 16, z: -24, w: 10, d: 8, name: 'ОРУЖЕЙНАЯ', accent: 0x45262c, doors: ['W','S'] },
  { x: 23, z: -4, w: 10, d: 10, name: 'НАВИГАЦИЯ', accent: 0x1c3b54, doors: ['W'] },
  { x: -36, z: -4, w: 10, d: 14, name: 'РЕАКТОР', accent: 0x562121, doors: ['N','S'] },
  { x: -17, z: 1, w: 8, d: 7, name: 'БЕЗОПАСНОСТЬ', accent: 0x1b424d, doors: ['E','N'] },
  { x: -7.5, z: 1, w: 11, d: 8, name: 'АДМИНИСТРАЦИЯ', accent: 0x1b424d, doors: ['W','E','S'] },
  { x: 0, z: 14, w: 14, d: 14, name: 'СКЛАД', accent: 0x423427, doors: ['N','W','S'] },
  { x: -36, z: 12, w: 10, d: 10, name: 'ЭЛЕКТРИКА', accent: 0x46411c, doors: ['E'] },
  { x: -27, z: 25, w: 10, d: 10, name: 'НИЖНИЙ ДВИГАТЕЛЬ', accent: 0x4a3320, doors: ['N','E'] },
  { x: 17, z: 23, w: 10, d: 9, name: 'ЩИТЫ', accent: 0x332754, doors: ['N','W'] },
  { x: 22, z: 10, w: 8, d: 7, name: 'СВЯЗЬ', accent: 0x1a3054, doors: ['W'] }
];
const HALL_DEFS = [
  { x: -15.5, z: -24.5, w: 13, d: 5 },
  { x: 10, z: -24.5, w: 2, d: 4 },
  { x: 0, z: -5.5, w: 4, d: 25 },
  { x: -16, z: -7.25, w: 4, d: 9.5 },
  { x: -9, z: 9.5, w: 4, d: 9 },
  { x: 16, z: -0.75, w: 4, d: 38.5 },
  { x: -27, z: 0.5, w: 4, d: 39 },
  { x: -32.5, z: -11, w: 7, d: 4 },
  { x: -32.5, z: 3, w: 7, d: 4 },
  { x: -30, z: 12, w: 2, d: 4 },
  { x: -5, z: 23, w: 34, d: 4 }
];

function wallSeg(x, z, w, d, h = 3) {
  box(x, h / 2, z, w, h, d, wallMat, true);
}

function roomBox(r) {
  const { x, z, w, d, name, accent, doors } = r;
  box(x, -.28, z, w, .5, d, material(accent));
  box(x, -.25, z, w - 1.6, .04, d - 1.6, material(0x102230, .95, .05));
  for (let i = -2; i <= 2; i++) {
    box(x, -.21, z + i * (d / 6), w - 2.4, .025, .12, new THREE.MeshBasicMaterial({ color: 0x2d667a }));
  }

  const t = .38, doorW = 2.4;
  for (const side of ['N','S','E','W']) {
    const hasDoor = doors.includes(side);
    if (side === 'N' || side === 'S') {
      const wz = z + (side === 'N' ? -d / 2 : d / 2);
      if (hasDoor) {
        const seg = (w - doorW) / 2;
        wallSeg(x - (doorW / 2 + seg / 2), wz, seg, t);
        wallSeg(x + (doorW / 2 + seg / 2), wz, seg, t);
        box(x, 2.85, wz, doorW, .1, t, new THREE.MeshBasicMaterial({ color: 0x63d7ff }));
        box(x, .06, wz, doorW, .06, t * 1.4, new THREE.MeshBasicMaterial({ color: 0x2f9dc4 }));
      } else {
        wallSeg(x, wz, w, t);
      }
      box(x, .14, wz + (side === 'N' ? .18 : -.18), w - .5, .26, .2, trimMat);
    } else {
      const wx = x + (side === 'W' ? -w / 2 : w / 2);
      if (hasDoor) {
        const seg = (d - doorW) / 2;
        wallSeg(wx, z - (doorW / 2 + seg / 2), t, seg);
        wallSeg(wx, z + (doorW / 2 + seg / 2), t, seg);
        box(wx, 2.85, z, t, .1, doorW, new THREE.MeshBasicMaterial({ color: 0x63d7ff }));
        box(wx, .06, z, t * 1.4, .06, doorW, new THREE.MeshBasicMaterial({ color: 0x2f9dc4 }));
      } else {
        wallSeg(wx, z, t, d);
      }
      box(wx + (side === 'W' ? .18 : -.18), .14, z, .2, .26, d - .5, trimMat);
    }
  }

  const ceil = new THREE.MeshBasicMaterial({ color: 0x9fe8ff });
  box(x, 2.82, z, w * .55, .06, .5, ceil);
  box(x, 2.82, z - d * .28, w * .4, .06, .32, ceil);
  box(x, 2.82, z + d * .28, w * .4, .06, .32, ceil);

  const label = makeText(name);
  label.position.set(x, 3.15, z);
  label.scale.set(6.8, 1.7, 1);
  scene.add(label);
  labels.push(label);

  decorateRoom(r);
}

function hall(h) {
  box(h.x, -.26, h.z, h.w, .4, h.d, material(0x1a3142));
  box(h.x, -.23, h.z, Math.max(.4, h.w - .8), .03, Math.max(.4, h.d - .8), material(0x14293a, .95, .05));
  if (h.w >= h.d) {
    for (let dx = -h.w / 2 + 1.5; dx <= h.w / 2 - 1.5; dx += 3) {
      box(h.x + dx, 2.86, h.z, 1.1, .06, .26, new THREE.MeshBasicMaterial({ color: 0x8fdcff }));
    }
  } else {
    for (let dz = -h.d / 2 + 1.5; dz <= h.d / 2 - 1.5; dz += 3) {
      box(h.x, 2.86, h.z + dz, .26, .06, 1.1, new THREE.MeshBasicMaterial({ color: 0x8fdcff }));
    }
  }
}

function decorateRoom(r) {
  const n = (r.name || '').toLowerCase();
  const x = r.x, z = r.z, w = r.w, d = r.d;
  if (n.includes('кафетер')) {
    for (const dz of [-3, 0, 3]) {
      box(x, .75, z + dz, w * .55, .22, 1.4, material(0x8fa9bb));
      box(x, .15, z + dz, w * .55, .3, .9, material(0x36556b));
    }
    for (let i = -2; i <= 2; i++) box(x + i * 3, 2.3, z - d * .32, .3, .18, 2.2, new THREE.MeshBasicMaterial({ color: 0x6fd6ff }));
  } else if (n.includes('мед')) {
    for (const dx of [-2.2, 2.2]) {
      box(x + dx, .55, z, 2.2, .45, 1.2, material(0xc7dce5));
      box(x + dx, .82, z, 2.0, .16, 1.0, material(0x4a8aa3));
      box(x + dx, 1.4, z - 1.2, .5, .8, .15, new THREE.MeshBasicMaterial({ color: 0x4fe0b0 }));
    }
    box(x, .1, z + 3.2, 4, .08, .5, new THREE.MeshBasicMaterial({ color: 0x2f9dc4 }));
  } else if (n.includes('реактор')) {
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 2.6, 16), new THREE.MeshStandardMaterial({ color: 0xff5a5a, emissive: 0xff2a2a, emissiveIntensity: 1.4 }));
    core.position.set(x, 1.3, z);
    scene.add(core);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      box(x + Math.cos(a) * 3.2, 1, z + Math.sin(a) * 3.2, .6, 2, .6, material(0x6a8294, .35, .7));
    }
  } else if (n.includes('электр')) {
    for (let dx = -3; dx <= 3; dx += 3) {
      box(x + dx, 1.1, z - d * .32, 2, 2.0, .5, material(0x2c4457));
      box(x + dx, 1.4, z - d * .32 + .28, 1.2, .5, .08, new THREE.MeshBasicMaterial({ color: dx === 0 ? 0xffc65c : 0x4fe0b0 }));
    }
    box(x, .05, z, w - 2.5, .05, 2, new THREE.MeshBasicMaterial({ color: 0x3a4f40 }));
  } else if (n.includes('склад')) {
    for (let dx = -4; dx <= 4; dx += 2.2) {
      for (let dz = -4; dz <= 4; dz += 2.2) {
        if (Math.abs(dx) < 1.5 && Math.abs(dz) < 1.5) continue;
        crate(x + dx, z + dz);
      }
    }
  } else if (n.includes('оруж')) {
    for (const dx of [-2.5, 2.5]) {
      box(x + dx, .75, z, 2.2, .3, 1.4, material(0x3b586d));
      box(x + dx, 1.25, z - 1.1, 1.6, .5, .18, new THREE.MeshBasicMaterial({ color: 0xffc65c }));
    }
  } else if (n.includes('навигац')) {
    box(x, .8, z, w * .65, .3, 1.6, material(0x37566b));
    box(x, 1.15, z, w * .55, .3, .25, new THREE.MeshBasicMaterial({ color: 0x63d7ff }));
  } else if (n.includes('щит')) {
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1, .12, 8, 20), new THREE.MeshStandardMaterial({ color: 0x7fe8ff, emissive: 0x2fa8d0, emissiveIntensity: 1.2 }));
      ring.position.set(x - 2.8 + i * 2.8, 1.3, z);
      scene.add(ring);
    }
  } else if (n.includes('админ')) {
    box(x, .75, z, 4.2, .3, 2.2, material(0x3b586d));
    box(x, 1.05, z, 3.4, .35, .3, new THREE.MeshBasicMaterial({ color: 0x63d7ff }));
  } else if (n.includes('двигател')) {
    for (const dx of [-2.5, 2.5]) {
      const eng = new THREE.Mesh(new THREE.CylinderGeometry(.9, .9, 3.2, 14), material(0x41586a, .4, .6));
      eng.rotation.z = Math.PI / 2;
      eng.position.set(x + dx, .9, z);
      scene.add(eng);
      box(x + dx, 1.8, z, 1.6, .3, 1.6, new THREE.MeshBasicMaterial({ color: 0xff8a5c }));
    }
  } else if (n.includes('связ')) {
    box(x, .85, z, w * .6, 1.1, 1.2, material(0x2c4457));
    box(x, 1.1, z + .65, w * .45, .5, .1, new THREE.MeshBasicMaterial({ color: 0x52e6bb }));
  } else if (n.includes('безопасн')) {
    box(x, .8, z, w * .55, .3, 1.6, material(0x37566b));
    box(x, 1.15, z, w * .45, .35, .25, new THREE.MeshBasicMaterial({ color: 0x63d7ff }));
  }
}

function buildShip() {
  box(0, -.72, 0, 78, .25, 68, material(0x08131e));
  for (const h of HALL_DEFS) hall(h);
  for (const r of ROOM_DEFS) roomBox(r);

  const hull = [
    [-43, 0, .5, 68], [32, 0, .5, 68], [0, -33, 76, .5], [0, 32, 76, .5]
  ];
  for (const [hx, hz, hw, hd] of hull) wallSeg(hx, hz, hw, hd, 2.2);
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
  visorFrame.scale.set(1, .58, .42);
  visorFrame.position.set(0, 1.48, .38);
  group.add(visorFrame);

  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(.36, 20, 16),
    new THREE.MeshStandardMaterial({ color: 0xe6fbff, metalness: .35, roughness: .08, emissive: 0x2a7c99, emissiveIntensity: .8 })
  );
  visor.scale.set(1, .56, .46);
  visor.position.set(0, 1.49, .43);
  group.add(visor);

  const pack = new THREE.Mesh(new THREE.BoxGeometry(.52, .68, .3), dark);
  pack.position.set(0, 1.18, -.48);
  pack.castShadow = true;
  group.add(pack);
  const packTop = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, .42, 10), dark);
  packTop.rotation.z = Math.PI / 2;
  packTop.position.set(0, 1.54, -.48);
  group.add(packTop);
  const packLight = new THREE.Mesh(new THREE.BoxGeometry(.18, .14, .06), new THREE.MeshBasicMaterial({ color: 0x5ff0c0 }));
  packLight.position.set(0, 1.26, -.64);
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
  sprite.scale.set(3.4, 0.9, 1);
  sprite.position.set(0, 2.65, 0);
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
let assignedTasks = [];
let completedTasks = 0;
let totalTasks = 0;
let gameState = null;
let currentTask = null;
let ventId = null;
let lastMove = 0;
let cameraYaw = 0;
let cameraDistance = 6.2;
let cameraPitch = 0.62;
let activePointers = new Map();
let pinchDist = 0;
let cameraDrag = null;
let scanTimer = null;
let cardTimer = null;
let joystick = { x: 0, y: 0 };
let joyActive = false;

const hud = $('div', 'position:fixed;inset:0;z-index:5;pointer-events:none');
hud.innerHTML = `
<div id="topInfo" class="panel" style="position:absolute;top:8px;left:8px;font-size:13px;max-width:60vw">Ожидание подключения</div>
<div id="taskInfo" class="panel" style="position:absolute;top:8px;right:8px;font-size:12px;text-align:right;max-width:43vw">Задания: 0/0</div>
<div id="message" style="position:absolute;top:75px;left:50%;transform:translateX(-50%);background:#071522ed;padding:9px 14px;border-radius:10px;display:none;text-align:center;max-width:85vw"></div>
<div id="controls" style="position:absolute;bottom:12px;right:12px;display:flex;gap:7px;pointer-events:auto;flex-wrap:wrap;justify-content:flex-end;max-width:56vw"></div>
<div id="stick" style="position:absolute;bottom:24px;left:24px;width:144px;height:144px;border:2px solid #9edaff77;border-radius:50%;background:#10283b99;pointer-events:auto;touch-action:none">
  <div id="knob" style="position:absolute;width:56px;height:56px;left:44px;top:44px;border-radius:50%;background:#6dcfffaa;border:2px solid #d5f5ff"></div>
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
miniWrap.style.cssText = 'position:absolute;top:64px;right:8px;width:112px;height:176px;background:#071522cc;border:1px solid #31516c;border-radius:10px;overflow:hidden;pointer-events:none';
const miniCanvas = document.createElement('canvas');
miniCanvas.width = 112;
miniCanvas.height = 176;
miniCanvas.style.cssText = 'width:112px;height:176px;display:block';
miniWrap.appendChild(miniCanvas);
hud.appendChild(miniWrap);

function drawMinimap() {
  const ctx = miniCanvas.getContext('2d');
  if (!ctx) return;
  const W = miniCanvas.width, H = miniCanvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#020b13';
  ctx.fillRect(0, 0, W, H);

  const minX = -44, maxX = 33, minZ = -34, maxZ = 33;
  const k = Math.min(W / (maxX - minX), H / (maxZ - minZ));
  const ox = (W - (maxX - minX) * k) / 2;
  const oz = (H - (maxZ - minZ) * k) / 2;
  const tx = x => ox + (x - minX) * k;
  const tz = z => oz + (z - minZ) * k;

  for (const h of HALL_DEFS) {
    ctx.fillStyle = '#0b2434';
    ctx.fillRect(tx(h.x - h.w / 2), tz(h.z - h.d / 2), h.w * k, h.d * k);
  }
  for (const r of ROOM_DEFS) {
    const col = '#' + Number(r.accent).toString(16).padStart(6, '0');
    ctx.fillStyle = col;
    ctx.fillRect(tx(r.x - r.w / 2), tz(r.z - r.d / 2), r.w * k, r.d * k);
    ctx.strokeStyle = '#4a8ca8';
    ctx.lineWidth = 1;
    ctx.strokeRect(tx(r.x - r.w / 2), tz(r.z - r.d / 2), r.w * k, r.d * k);
  }

  if (assignedTasks) {
    for (const t of assignedTasks) {
      if (t.done || !Number.isFinite(Number(t.x))) continue;
      ctx.fillStyle = '#ffd54a';
      ctx.beginPath();
      ctx.arc(tx(Number(t.x)), tz(Number(t.y)), 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (gameState && gameState.bodies) {
    ctx.strokeStyle = '#ff5b6e';
    ctx.lineWidth = 2;
    for (const b of gameState.bodies) {
      const bx = tx(Number(b.x)), bz = tz(Number(b.y !== undefined ? b.y : b.z));
      if (!Number.isFinite(bx) || !Number.isFinite(bz)) continue;
      ctx.beginPath();
      ctx.moveTo(bx - 3, bz - 3);
      ctx.lineTo(bx + 3, bz + 3);
      ctx.moveTo(bx + 3, bz - 3);
      ctx.lineTo(bx - 3, bz + 3);
      ctx.stroke();
    }
  }

  remotePlayers.forEach((remote, id) => {
    const m = remote && remote.mesh;
    if (!m) return;
    const cx = tx(m.position.x), cy = tz(m.position.z);
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
    const info = roomPlayers.find(q => q.id === id);
    const col = info && Number.isFinite(Number(info.color))
      ? '#' + Number(info.color).toString(16).padStart(6, '0')
      : '#ffffff';
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
    ctx.fill();
  });

  const cx = tx(player.position.x), cy = tz(player.position.z);
  const yaw = player.rotation.y;
  const fx = Math.sin(yaw) * 6.5, fz = Math.cos(yaw) * 6.5;
  const px = -fz * 0.4, pz = fx * 0.4;
  ctx.fillStyle = '#7ef0ff';
  ctx.beginPath();
  ctx.moveTo(cx + fx, cy + fz);
  ctx.lineTo(cx - fx * 0.55 + px, cy - fz * 0.55 + pz);
  ctx.lineTo(cx - fx * 0.55 - px, cy - fz * 0.55 - pz);
  ctx.closePath();
  ctx.fill();
}
document.body.appendChild(taskPanel);
document.body.appendChild(meetingPanel);
taskPanel.style.position = 'fixed';
meetingPanel.style.position = 'fixed';

const lobbyPanel = $('div',
  'display:none;position:fixed;inset:0;z-index:25;background:#030b13ed;align-items:center;justify-content:center;padding:18px;overflow:auto'
);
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
    lobbyPanel.style.display = 'none';
    taskPanel.style.display = 'none';
    meetingPanel.style.display = 'none';
    hud.style.display = 'none';
    overlay.style.display = 'flex';
  }
});
lobbyPanel.innerHTML = `
<div class="panel" style="width:min(420px,96vw);text-align:center;padding:22px">
  <h2 style="color:#67d8ff">ЛОББИ КОМНАТЫ</h2>
  <p style="color:#9bb8cc;margin:8px">Код для подключения друзей</p>
  <div id="lobbyCode" style="font-size:30px;font-weight:bold;letter-spacing:5px;color:white;margin:8px"></div>
  <div id="lobbyCount" style="color:#9bb8cc;margin:12px"></div>
  <div id="lobbyPlayers" style="text-align:left;background:#10283b;padding:12px;border-radius:10px;min-height:55px"></div>
  <p id="lobbyHint" style="color:#9bb8cc;font-size:13px;margin:12px">Ожидание игроков...</p>
  <button id="lobbyStart" class="good" style="width:100%;margin-top:8px">НАЧАТЬ МАТЧ</button>
  <button id="lobbyLeave" class="danger" style="width:100%;margin-top:8px">ВЫЙТИ ИЗ ЛОББИ</button>
</div>`;

function say(text) {
  message.textContent = text;
  message.style.display = 'block';
  clearTimeout(say.timer);
  say.timer = setTimeout(() => message.style.display = 'none', 2800);
}

function worldPosition(x, y) {
  return { x: (x - 900) / 50, z: (y - 600) / 50 };
}

function serverPosition() {
  return {
    x: 900 + player.position.x * 50,
    y: 600 + player.position.z * 50
  };
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function renderLobby() {
  const codeEl = byId('lobbyCode');
  if (codeEl) codeEl.textContent = currentRoomCode || '';
  const countEl = byId('lobbyCount');
  if (countEl) countEl.textContent = 'Игроков: ' + roomPlayers.length + '/10';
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
  if (hint) hint.textContent = roomPlayers.length === 1 ? 'Соло: можно начинать, добавится 4 бота' : 'Можно начинать матч';
  isRoomHost = roomPlayers[0] && roomPlayers[0].id === myId;
  const start = byId('lobbyStart');
  if (start) {
    start.disabled = !isRoomHost || roomPlayers.length < 1;
    start.textContent = isRoomHost ? 'НАЧАТЬ МАТЧ' : 'ОЖИДАНИЕ ХОЗЯИНА';
    start.onclick = () => { if (isRoomHost) socket.emit('startGame'); };
  }
  let soloBtn = byId('lobbySoloImpostor');
  if (!soloBtn) {
    soloBtn = document.createElement('button');
    soloBtn.id = 'lobbySoloImpostor';
    soloBtn.className = 'danger';
    soloBtn.style.cssText = 'width:100%;margin-top:8px;display:none';
    soloBtn.textContent = 'СОЛО: Я ПРЕДАТЕЛЬ';
    const leave = byId('lobbyLeave');
    if (leave && leave.parentNode) leave.parentNode.insertBefore(soloBtn, leave);
  }
  soloBtn.style.display = (isRoomHost && roomPlayers.length === 1) ? 'block' : 'none';
  soloBtn.onclick = () => { if (isRoomHost) socket.emit('startGame', { soloRole: 'impostor' }); };
}

function openLobby(data) {
  currentRoomCode = data?.code || '';
  roomPlayers = Array.isArray(data?.players) ? data.players : [];
  isRoomHost = roomPlayers.length > 0 && roomPlayers[0].id === myId;

  const own = roomPlayers.find(p => p.id === myId);
  if (own) setCharacterColor(player, own.color);

  overlay.style.display = 'none';
  lobbyPanel.style.display = 'flex';
  renderLobby();
}

function addRemote(p) {
  if (!p?.id || p.id === myId) return;
  if (remotePlayers.has(p.id)) {
    updateRemote(p);
    return;
  }

  const mesh = createCharacter(p.color ?? 0xe85a66);
  scene.add(mesh);
  remotePlayers.set(p.id, { mesh, data: p });
  updateRemote(p);
}

function updateRemote(p) {
  if (!p?.id || p.id === myId) return;
  if (!remotePlayers.has(p.id)) addRemote(p);

  const remote = remotePlayers.get(p.id);
  if (!remote) return;

  remote.data = { ...remote.data, ...p };
  setCharacterColor(remote.mesh, p.color);

  const pos = worldPosition(p.x ?? 900, p.y ?? 600);
  remote.mesh.position.set(pos.x, 0, pos.z);
  remote.mesh.visible = p.alive !== false && !p.inVent;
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

function updateBodies(bodies = []) {
  const ids = new Set();

  for (const body of bodies) {
    if (!body.id) continue;
    ids.add(body.id);

    if (!bodyMeshes.has(body.id)) {
      const group = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.38, .45, 4, 8), material(0xb13c4a));
      torso.rotation.z = Math.PI / 2;
      torso.position.y = .3;
      group.add(torso);

      const visor = new THREE.Mesh(new THREE.SphereGeometry(.2, 12, 8), material(0x8edcff));
      visor.position.set(.35, .38, 0);
      group.add(visor);

      scene.add(group);
      bodyMeshes.set(body.id, group);
    }

    const pos = worldPosition(body.x, body.y);
    bodyMeshes.get(body.id).position.set(pos.x, 0, pos.z);
  }

  for (const [id, mesh] of bodyMeshes) {
    if (!ids.has(id)) {
      scene.remove(mesh);
      bodyMeshes.delete(id);
    }
  }
}

function updateTop() {
  topInfo.textContent =
    `Игроков: ${remotePlayers.size + 1} | ${myRole === 'impostor' ? 'ПРЕДАТЕЛЬ' : 'ЭКИПАЖ'}`;
}

function updateTaskInfo() {
  const done = assignedTasks.filter(t => t.done).length;
  taskInfo.textContent =
    `Мои задания: ${done}/${assignedTasks.length} | Команда: ${completedTasks}/${totalTasks}`;
}

function button(text, fn, cls = '') {
  const b = document.createElement('button');
  b.textContent = text;
  if (cls) b.className = cls;
  b.onclick = fn;
  controls.appendChild(b);
  return b;
}

function nearestPlayer() {
  let best = null;
  let bestDistance = Infinity;

  for (const [id, remote] of remotePlayers) {
    if (remote.data?.alive === false || remote.data?.inVent) continue;
    const d = distance(player.position, remote.mesh.position);
    if (d < bestDistance) {
      bestDistance = d;
      best = { id, distance: d };
    }
  }
  return best;
}

function nearestBody() {
  let best = null;
  let bestDistance = Infinity;

  for (const [id, mesh] of bodyMeshes) {
    const d = distance(player.position, mesh.position);
    if (d < bestDistance) {
      bestDistance = d;
      best = { id, distance: d };
    }
  }
  return bestDistance < 2.8 ? best : null;
}

function nearestVent() {
  const vents = [
    ['vent1', -9, 14], ['vent2', 0, 6], ['vent3', 9, -5],
    ['vent4', -9, 23], ['vent5', 0, 14], ['vent6', 9, 23]
  ];

  let best = null;
  let bestDistance = Infinity;
  for (const [id, x, z] of vents) {
    const d = distance(player.position, { x, z });
    if (d < bestDistance) {
      bestDistance = d;
      best = { id, distance: d };
    }
  }
  return bestDistance < 2.5 ? best : null;
}

function lockGameInput(lock) {
  try {
    if (stick) stick.style.pointerEvents = lock ? 'none' : 'auto';
    if (controls) controls.style.pointerEvents = lock ? 'none' : 'auto';
    if (lock) {
      joyActive = false;
      joystick.x = 0;
      joystick.y = 0;
      knob.style.transform = 'translate(0px,0px)';
    }
  } catch (e) {}
}

function closeTaskPanel() {
  taskPanel.style.display = 'none';
  currentTask = null;
  if (scanTimer) { clearInterval(scanTimer); clearTimeout(scanTimer); }
  if (cardTimer) { clearInterval(cardTimer); clearTimeout(cardTimer); }
  scanTimer = null;
  cardTimer = null;
  lockGameInput(false);
}

function showTaskList() {
  lockGameInput(true);
  taskPanel.style.display = 'block';
  taskPanel.innerHTML = '<h2>ЗАДАНИЯ ЭКИПАЖА</h2><div id="taskList"></div>';
  const list = taskPanel.querySelector('#taskList');

  if (!assignedTasks.length) {
    list.innerHTML = '<p>Задания отсутствуют. Возможно, ты предатель.</p>';
  }

  for (const task of assignedTasks) {
    const b = document.createElement('button');
    b.textContent = (task.done ? '✓ ' : '□ ') + task.name + ' — ' + task.room;
    b.disabled = !!task.done;
    b.style.cssText = 'display:block;width:100%;margin:6px 0;text-align:left';
    b.onclick = () => openTask(task);
    list.appendChild(b);
  }

  const close = document.createElement('button');
  close.textContent = 'Закрыть';
  close.onclick = closeTaskPanel;
  taskPanel.appendChild(close);
}

function finishTask(task) {
  if (!task || task.done) return;
  task.done = true;
  updateTaskInfo();
  socket.emit('completeTask', task.id);
  closeTaskPanel();
}

function openTask(task) {
  lockGameInput(true);
if (myRole === 'impostor') {
    say('Предатель не выполняет задания');
    lockGameInput(false);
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

function nearbyAction() {
  if (myRole === 'impostor') {
    const vent = nearestVent();
    if (vent) {
      socket.emit('useVent', vent.id);
      return;
    }

    const body = nearestBody();
    if (body) {
      socket.emit('reportBody', body.id);
      return;
    }

    const target = nearestPlayer();
    if (target && target.distance < 2.3) {
      socket.emit('eliminatePlayer', target.id);
      return;
    }

    say('Подойди к игроку или люку');
    return;
  }

  const task = assignedTasks.find(t =>
    !t.done && distance(player.position, worldPosition(t.x, t.y)) < 3
  );

  if (task) {
    openTask(task);
    return;
  }

  const body = nearestBody();
  if (body) {
    socket.emit('reportBody', body.id);
    return;
  }

  if (gameState?.sabotage) {
    const locations = {
      reactor: { x: -36, z: -4 },
      lights: { x: -36, z: 12 },
      oxygen: { x: -16, z: -17 },
      communications: { x: 22, z: 10 }
    };
    const location = locations[gameState.sabotage.type];
    if (location && distance(player.position, location) < 3.3) {
      socket.emit('fixSabotage', gameState.sabotage.type);
      return;
    }
  }

  say('Рядом нет доступного действия');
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
  button('Действие', nearbyAction, 'action');
  button('Собрание', () => socket.emit('callMeeting'), 'action');

  if (myRole === 'impostor') {
    button('Саботаж', showSabotage, 'danger');
    button(ventId ? 'Выйти из люка' : 'Вентиляция', () => {
      if (ventId) socket.emit('leaveVent');
      else {
        const vent = nearestVent();
        if (vent) socket.emit('useVent', vent.id);
        else say('Подойди к люку');
      }
    });
  }
  button('Выйти', leaveMatch, 'danger');
}

function showMeeting(data) {
  meetingPanel.style.display = 'block';
  meetingPanel.innerHTML = '<h2>СОБРАНИЕ</h2><p>Выберите игрока для голосования</p>';

  const players = data?.players || [];
  for (const p of players) {
    if (p.alive === false) continue;

    const b = document.createElement('button');
    b.textContent = 'Голос за ' + p.name;
    b.style.cssText = 'display:block;width:100%;margin:6px 0';
    b.onclick = () => {
      socket.emit('castVote', p.id);
      meetingPanel.style.display = 'none';
    };
    meetingPanel.appendChild(b);
  }

  const skip = document.createElement('button');
  skip.textContent = 'Пропустить голосование';
  skip.style.marginTop = '8px';
  skip.onclick = () => {
    socket.emit('castVote', 'skip');
    meetingPanel.style.display = 'none';
  };
  meetingPanel.appendChild(skip);
}

function endMatch(data) {
  matchStarted = false;
  hud.style.display = 'none';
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

function connect(mode, code) {
  const name = byId('playerName').value.trim() || 'Игрок';
  const url = byId('serverUrl').value.trim().replace(/\/+$/, '');

  if (!url) {
    say('Укажи адрес сервера');
    return;
  }

  byId('connectInfo').textContent = 'Подключение...';
  if (socket) socket.disconnect();

  socket = io(url, {
    transports: ['websocket', 'polling'],
    timeout: 25000,
    reconnection: true
  });

  socket.on('connect', () => {
    myId = socket.id;
    socket.emit(mode, { name, code });
    byId('connectInfo').textContent = 'Соединение установлено';
  });

  socket.on('connect_error', e => {
    byId('connectInfo').textContent = 'Ошибка подключения: ' + e.message;
  });

  socket.on('roomError', e => say(typeof e === 'string' ? e : 'Ошибка комнаты'));
  socket.on('gameError', e => say(typeof e === 'string' ? e : 'Ошибка игры'));

  socket.on('roomJoined', data => {
    byId('roomCode').value = data.code || '';
    openLobby(data);
    syncPlayers(data.players || []);
    say('Ты в комнате. Код: ' + data.code);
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

  socket.on('roleAssigned', data => {
    myRole = data.role || 'crew';
    assignedTasks = (data.tasks || []).map(t => ({ ...t, done: false }));
    say(myRole === 'impostor' ? 'ТЫ ПРЕДАТЕЛЬ' : 'ТЫ ЧЛЕН ЭКИПАЖА');
    refreshControls();
    updateTaskInfo();
    updateTop();
  });

  socket.on('gameStarted', data => {
    matchStarted = true;
    hud.style.display = 'block';
    player.position.set(0, 0, -25);
    if (socket) socket.emit('move', serverPosition());
    lobbyPanel.style.display = 'none';
    if (data?.players) syncPlayers(data.players);
    refreshControls();
    say('Матч начался!');
  });

  socket.on('gameState', state => {
    gameState = state;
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
    say('Задание выполнено');
    updateTaskInfo();
  });

  socket.on('taskProgress', data => {
    completedTasks = data.completed ?? completedTasks;
    totalTasks = data.total ?? totalTasks;
    updateTaskInfo();
  });

  socket.on('sabotageStarted', data => say('САБОТАЖ: ' + data.type));
  socket.on('sabotageFixed', () => say('Саботаж устранён'));

  socket.on('ventMoved', data => {
    if (data.id === myId) {
      ventId = data.ventId || null;
      player.visible = !data.inVent;
      refreshControls();
    }
  });

  socket.on('meetingStarted', data => showMeeting(data));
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
  const max = 46;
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
      cameraDistance = THREE.MathUtils.clamp(cameraDistance - (dist - pinchDist) * 0.02, 3.2, 12);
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
    cameraPitch = THREE.MathUtils.clamp(cameraPitch + dy * 0.005, 0.28, 1.32);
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
  cameraDistance = THREE.MathUtils.clamp(cameraDistance + event.deltaY * .015, 3.2, 12);
}, { passive: true });

function blocked(x, z) {
  for (const c of colliders) {
    if (Math.abs(x - c.x) < c.w / 2 + .48 &&
        Math.abs(z - c.z) < c.d / 2 + .48) return true;
  }
  return false;
}

function animate() {
  requestAnimationFrame(animate);

  const forward =
    (keys.w || keys.arrowup ? 1 : 0) -
    (keys.s || keys.arrowdown ? 1 : 0) - joystick.y;

  const side =
    (keys.d || keys.arrowright ? 1 : 0) -
    (keys.a || keys.arrowleft ? 1 : 0) + joystick.x;

  let movedNow = false;
  if (matchStarted && player.visible && taskPanel.style.display !== 'block' && meetingPanel.style.display !== 'block' && (forward || side)) {
    const length = Math.hypot(forward, side) || 1;
    const f = forward / length;
    const s = side / length;

    const dx = (s * Math.cos(cameraYaw) - f * Math.sin(cameraYaw)) * .105;
    const dz = (-s * Math.sin(cameraYaw) - f * Math.cos(cameraYaw)) * .105;

    const nx = player.position.x + dx;
    const nz = player.position.z + dz;

    if (!blocked(nx, player.position.z)) { player.position.x = nx; movedNow = true; }
    if (!blocked(player.position.x, nz)) { player.position.z = nz; movedNow = true; }

    player.rotation.y = Math.atan2(dx, dz);
  }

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
    if (m.userData.targetPos) {
      m.position.lerp(m.userData.targetPos, 0.22);
    }
    const dxm = m.position.x - m.userData.lastPos.x;
    const dzm = m.position.z - m.userData.lastPos.z;
    const dd = dxm * dxm + dzm * dzm;
    if (dd > 0.0002) {
      m.rotation.y = Math.atan2(dxm, dzm);
      animateCharacter(m, true);
    } else {
      animateCharacter(m, false);
    }
    m.userData.lastPos.copy(m.position);
  });

  if (socket?.connected && matchStarted && Date.now() - lastMove > 70) {
    lastMove = Date.now();
    socket.emit('move', serverPosition());
  }

  const target = new THREE.Vector3(player.position.x, 0.8, player.position.z);
  const horiz = Math.cos(cameraPitch) * cameraDistance;
  const cx = target.x + Math.sin(cameraYaw) * horiz;
  const cz = target.z + Math.cos(cameraYaw) * horiz;
  const cy = Math.sin(cameraPitch) * cameraDistance + 0.6;
  camera.position.lerp(new THREE.Vector3(cx, cy, cz), .16);
  camera.lookAt(target);

  drawMinimap();
  renderer.render(scene, camera);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

updateTop();
updateTaskInfo();
animate();
