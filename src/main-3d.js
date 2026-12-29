import { installFullMapPack } from './space-mystery-pack.js';
import { createShipSurfaces } from './space-mystery-surfaces.js';
import * as THREE from 'three';
import { io } from 'socket.io-client';

document.body.style.cssText = 'margin:0;overflow:hidden;background:#071018;color:white;font-family:Arial,sans-serif;touch-action:none';
try { screen.orientation?.lock?.('landscape').catch(() => {}); } catch {}
addEventListener('contextmenu', e => e.preventDefault());

const style = document.createElement('style');
style.textContent = `
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
input,textarea{user-select:text;-webkit-user-select:text}
button,input{font:inherit;touch-action:manipulation}
button{border:1px solid #477f9b;background:linear-gradient(145deg,#1b3d55,#102638);color:#f0fbff;border-radius:11px;padding:8px 12px;font-weight:bold;box-shadow:inset 0 1px #ffffff18,0 4px 12px #0005}
button:active{background:linear-gradient(145deg,#287ca0,#16415d);transform:translateY(1px)}
button:disabled{opacity:.45}
input{background:linear-gradient(145deg,#0b1c2b,#10283a);color:white;border:1px solid #54718c;border-radius:10px;padding:10px;width:100%;margin:4px 0}
.panel{background:linear-gradient(145deg,#0b1e2df2,#06111df2);border:1px solid #3b6b85;border-radius:15px;padding:12px;box-shadow:inset 0 1px #ffffff12,0 5px 16px #0008}
.action{background:#164f70;border-color:#4ba4d5}
.danger{background:#792c38;border-color:#dc6877}
.good{background:#17634f;border-color:#54c9a2}
#controls{top:48px!important;left:50%;transform:translateX(-50%);width:min(72vw,520px);max-width:72vw;display:none!important;gap:6px!important;padding:7px;background:#071522ed;border:1px solid #477f9b;border-radius:14px;box-shadow:0 6px 22px #0009;z-index:8}
#controls.open{display:flex!important}
#controls button{padding:7px 10px;font-size:11px;border-radius:9px;white-space:nowrap;box-shadow:none}
.hud-chip{background:#071522e8!important;border:1px solid #477f9b!important;border-radius:10px!important;box-shadow:0 3px 12px #0007!important;color:#eaf7ff!important}
#hudMenuToggle{position:absolute;top:10px;left:50%;transform:translateX(-50%);pointer-events:auto;padding:7px 13px;border-radius:10px;background:#0b1e2df2;border:1px solid #5b9ab8;color:#eaf7ff;font-size:12px}
#stick{width:88px!important;height:88px!important;left:14px!important;bottom:14px!important;border-color:#9edaffaa!important;box-shadow:0 0 0 5px #07152299,inset 0 0 18px #69cfff22}
#knob{left:24px!important;top:24px!important;width:36px!important;height:36px!important;box-shadow:0 2px 10px #0009}
#stick:after{content:'▲';position:absolute;top:5px;left:50%;transform:translateX(-50%);font-size:10px;color:#d9f4ff99;pointer-events:none;text-shadow:0 1px 3px #000}
#stick:before{content:'◀     ▶';position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:68px;display:flex;justify-content:space-between;font-size:10px;color:#d9f4ff99;pointer-events:none;text-shadow:0 1px 3px #000}
#miniWrap{top:auto!important;right:10px!important;bottom:12px!important;width:144px!important;height:144px!important;opacity:.97;box-shadow:0 4px 16px #000b}
#miniWrap canvas{width:144px!important;height:144px!important}
@media(max-height:420px){#topInfo{top:6px!important;left:6px!important;padding:5px 8px!important;font-size:11px!important}#taskInfo{top:6px!important;right:6px!important;padding:5px 8px!important;font-size:10px!important}#locInfo{top:40px!important;left:6px!important;font-size:10px!important;padding:4px 7px!important}#miniWrap{width:124px!important;height:124px!important}#miniWrap canvas{width:124px!important;height:124px!important}#jumpBtn{width:54px!important;height:54px!important;right:142px!important;bottom:14px!important}#actionBtn{width:58px!important;height:58px!important;right:14px!important;bottom:146px!important}}
`;
document.head.appendChild(style);

const byId = id => document.getElementById(id);
const $ = (tag, css = '', html = '') => { const el = document.createElement(tag); el.style.cssText = css; el.innerHTML = html; document.body.appendChild(el); return el; };

/* ===== МЕНЮ ===== */
const overlay = $('div', 'position:fixed;inset:0;z-index:30;display:flex;background:radial-gradient(#16334c,#030811);padding:6px 10px;overflow:auto');
overlay.innerHTML =
  '<div class="panel" style="width:min(560px,96vw);margin:auto;padding:10px 14px;text-align:center">' +
  '<h1 style="color:#67d8ff;margin:0 0 2px;font-size:21px;line-height:1.1">SPACE MYSTERY</h1>' +
  '<div style="color:#9bb8cc;margin-bottom:6px;font-size:12px">3D MULTIPLAYER</div>' +
  '<input id="playerName" maxlength="16" placeholder="Имя игрока" value="Игрок" style="margin:3px 0;padding:8px 10px;font-size:14px">' +
  '<input id="serverUrl" placeholder="Адрес сервера" value="https://space-mystery-vc57.onrender.com" style="margin:3px 0;padding:8px 10px;font-size:14px">' +
  '<div style="display:flex;gap:8px;margin:6px 0">' +
  '<button id="onlineMode" class="action" style="flex:1;padding:8px 10px;font-size:14px">Интернет</button>' +
  '<button id="lanMode" style="flex:1;padding:8px 10px;font-size:14px">Локальный Wi-Fi</button></div>' +
  '<input id="roomCode" maxlength="8" placeholder="Код комнаты" style="margin:3px 0;padding:8px 10px;font-size:14px">' +
  '<div style="display:flex;gap:8px;margin-top:6px">' +
  '<button id="createRoom" class="good" style="flex:1;padding:9px 10px;font-size:14px">Создать комнату</button>' +
  '<button id="joinRoom" class="action" style="flex:1;padding:9px 10px;font-size:14px">Войти</button></div>' +
  '<div id="connectInfo" style="font-size:12px;color:#9bb8cc;margin-top:6px">Выбери режим подключения</div>' +
  '<div style="font-size:11px;color:#829caf;margin-top:5px">Соло: сервер в Termux, адрес http://127.0.0.1:3000. Wi-Fi: IP хоста:3000.</div></div>';

let localMode = false;
const LAN_DEFAULT = 'http://127.0.0.1:3000';
const ONLINE_DEFAULT = 'https://space-mystery-vc57.onrender.com';
const savedName = localStorage.getItem('sm_name');
const savedUrl = localStorage.getItem('sm_url');
const savedLan = localStorage.getItem('sm_lan_url') || LAN_DEFAULT;
if (savedName) byId('playerName').value = savedName;
if (savedUrl) byId('serverUrl').value = savedUrl;
byId('playerName').oninput = () => localStorage.setItem('sm_name', byId('playerName').value);
byId('serverUrl').oninput = () => {
  const v = byId('serverUrl').value.trim();
  localStorage.setItem('sm_url', v);
  if (v.startsWith('http://127.0.0.1') || v.startsWith('http://192.168.') || v.startsWith('http://10.')) localStorage.setItem('sm_lan_url', v);
};
byId('onlineMode').onclick = () => { localMode = false; byId('serverUrl').value = ONLINE_DEFAULT; byId('onlineMode').className = 'action'; byId('lanMode').className = ''; byId('connectInfo').textContent = 'Подключение через интернет'; };
byId('lanMode').onclick = () => { localMode = true; byId('serverUrl').value = savedLan || LAN_DEFAULT; byId('onlineMode').className = ''; byId('lanMode').className = 'action'; byId('connectInfo').textContent = 'Локальный сервер: 127.0.0.1:3000 или IP хоста Wi-Fi'; };

/* ===== СЦЕНА ===== */
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a1622);
scene.fog = new THREE.Fog(0x0a1622, 70, 150);
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, .1, 220);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: false, depth: true });
// Keep the internal render target close to the phone's physical viewport instead of supersampling it.
renderer.setPixelRatio(Math.min(devicePixelRatio, 0.9));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.88;
// Per-mesh real-time shadows are too expensive on mid-range Android GPUs.
// The scene uses authored panel relief, emissive strips and ambient/directional lighting instead.
renderer.shadowMap.enabled = false;
renderer.domElement.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;touch-action:none';
document.body.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xd8efff, 0x182b3b, 1.25));
scene.add(new THREE.AmbientLight(0x91c7e8, 0.28));
const sun = new THREE.DirectionalLight(0xe4f5ff, 1.35);
sun.position.set(-18, 30, 14);
sun.castShadow = false;
scene.add(sun);

const standardMaterialCache = new Map();
const material = (color, roughness = .8, metalness = .1) => {
  const key = [color, roughness, metalness].join(':');
  if (!standardMaterialCache.has(key)) standardMaterialCache.set(key, new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  return standardMaterialCache.get(key);
};
const shipSurfaces = createShipSurfaces(THREE);
const wallMat = shipSurfaces.wall();
const trimMat = material(0x49bde3, .4, .5);
const wallPanelMat = material(0x172b3a, .62, .42);
const wallRailMat = material(0x718b9b, .34, .78);
const darkMat = material(0x1d2d3a);
const colliders = [];
const cameraBlockMeshes = [];
const cameraRaycaster = new THREE.Raycaster();

const unitBoxGeometry = new THREE.BoxGeometry(1, 1, 1);
const instanceBatches = new Map();
const instanceTransform = new THREE.Object3D();
function box(x, y, z, w, h, d, mat, collide = false, cw = w, cd = d) {
  const tiled = !!(mat && mat.userData && mat.userData.tileWorldUV);
  const geometry = tiled ? new THREE.BoxGeometry(w, h, d) : unitBoxGeometry;
  const uv = geometry.attributes.uv;
  if (tiled) {
    const faceScale = [[d/2.2,h/2.2],[d/2.2,h/2.2],[w/2.2,d/2.2],[w/2.2,d/2.2],[w/2.2,h/2.2],[w/2.2,h/2.2]];
    for (let face = 0; face < 6; face++) {
      const [su, sv] = faceScale[face];
      for (let v = 0; v < 4; v++) {
        const i = face * 4 + v;
        uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
      }
    }
    uv.needsUpdate = true;
  }
  // Batch non-colliding, non-tiled decoration into InstancedMeshes to reduce draw calls.
  if (!collide && !tiled) {
    const key = mat.uuid;
    let batch = instanceBatches.get(key);
    if (!batch) {
      batch = new THREE.InstancedMesh(unitBoxGeometry, mat, 2048);
      batch.count = 0;
      batch.frustumCulled = false;
      batch.castShadow = false; batch.receiveShadow = false;
      scene.add(batch);
      instanceBatches.set(key, batch);
    }
    if (batch.count < batch.instanceMatrix.count) {
      instanceTransform.position.set(x, y, z);
      instanceTransform.scale.set(w, h, d);
      instanceTransform.rotation.set(0, 0, 0);
      instanceTransform.updateMatrix();
      batch.setMatrixAt(batch.count++, instanceTransform.matrix);
      batch.instanceMatrix.needsUpdate = true;
    }
    return batch;
  }
  const mesh = new THREE.Mesh(geometry, mat);
  if (!tiled) mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  mesh.castShadow = false; mesh.receiveShadow = false;
  scene.add(mesh);
  if (collide) { colliders.push({ x, z, w: cw, d: cd }); cameraBlockMeshes.push(mesh); }
  return mesh;
}

/* ===== КАРТА ===== */
const ROOM_DEFS = [
  { x: 0, z: -27, w: 20, d: 12, name: 'КАФЕТЕРИЙ', accent: 0x2c4a5e },
  { x: -16, z: -25.5, w: 9, d: 9, name: 'МЕДБЛОК', accent: 0x1f5a4c },
  { x: -29, z: -26, w: 11, d: 10, name: 'ВЕРХНИЙ ДВИГАТЕЛЬ', accent: 0x5a4026 },
  { x: 16, z: -25.5, w: 10, d: 9, name: 'ОРУЖЕЙНАЯ', accent: 0x5a2e36 },
  { x: -39, z: -6, w: 10, d: 12, name: 'РЕАКТОР', accent: 0x6b2626 },
  { x: -19, z: -8, w: 8, d: 7, name: 'БЕЗОПАСНОСТЬ', accent: 0x205062 },
  { x: -12, z: 2, w: 9, d: 7, name: 'АДМИНИСТРАЦИЯ', accent: 0x205062 },
  { x: 0, z: 12, w: 14, d: 13, name: 'СКЛАД', accent: 0x54432e },
  { x: -29, z: 15, w: 11, d: 10, name: 'НИЖНИЙ ДВИГАТЕЛЬ', accent: 0x5a4026 },
  { x: -39.5, z: 15, w: 10, d: 8, name: 'ЭЛЕКТРИКА', accent: 0x5c5526 },
  { x: 25, z: -4, w: 10, d: 9, name: 'НАВИГАЦИЯ', accent: 0x24476b },
  { x: 20, z: 8, w: 8, d: 6, name: 'O2', accent: 0x2c5c66 },
  { x: 18, z: 23, w: 10, d: 9, name: 'ЩИТЫ', accent: 0x41326b },
  { x: 27, z: 14, w: 6, d: 6, name: 'СВЯЗЬ', accent: 0x1f3a6b }
];
const HALL_DEFS = [
  { x: -6.75, z: -19, w: 55.5, d: 4 },
  { x: 0, z: -5.75, w: 4, d: 22.5 },
  { x: -4.75, z: 2, w: 5.5, d: 4 },
  { x: -19, z: -14.25, w: 4, d: 5.5 },
  { x: -39, z: 5.5, w: 4, d: 11 },
  { x: -28.5, z: -8, w: 11, d: 4 },
  { x: -15.25, z: 12, w: 16.5, d: 4 },
  { x: 20, z: 14.75, w: 4, d: 7.5 },
  { x: 22, z: 2.75, w: 4, d: 4.5 },
  { x: 11, z: -4, w: 18, d: 4 },
  { x: 26, z: 8, w: 4, d: 6 }
];
const VENTS = [
  { id: 'medbay', x: -16, y: -28, to: 'electrical' },
  { id: 'electrical', x: -36.5, y: 17.2, to: 'security' },
  { id: 'security', x: -22, y: -10.5, to: 'medbay' },
  { id: 'reactor', x: -42, y: -10, to: 'admin' },
  { id: 'admin', x: -15.5, y: 4.5, to: 'reactor' },
  { id: 'nav', x: 28, y: -7, to: 'shields' },
  { id: 'shields', x: 13.8, y: 26.8, to: 'nav' }
];
const ALL_RECTS = [...ROOM_DEFS, ...HALL_DEFS];
const rectOf = r => ({ x0: r.x - r.w / 2, x1: r.x + r.w / 2, z0: r.z - r.d / 2, z1: r.z + r.d / 2 });

function sideOpenings(A, side) {
  const eps = .25, R = rectOf(A), out = [];
  for (const B of ALL_RECTS) {
    if (B === A) continue;
    const O = rectOf(B);
    const bx0 = O.x0 - eps, bx1 = O.x1 + eps, bz0 = O.z0 - eps, bz1 = O.z1 + eps;
    if (side === 'N') { if (bz0 < R.z0 && bz1 > R.z0) { const a = Math.max(R.x0, bx0), b = Math.min(R.x1, bx1); if (b - a > .6) out.push([a, b]); } }
    else if (side === 'S') { if (bz0 < R.z1 && bz1 > R.z1) { const a = Math.max(R.x0, bx0), b = Math.min(R.x1, bx1); if (b - a > .6) out.push([a, b]); } }
    else if (side === 'W') { if (bx0 < R.x0 && bx1 > R.x0) { const a = Math.max(R.z0, bz0), b = Math.min(R.z1, bz1); if (b - a > .6) out.push([a, b]); } }
    else { if (bx0 < R.x1 && bx1 > R.x1) { const a = Math.max(R.z0, bz0), b = Math.min(R.z1, bz1); if (b - a > .6) out.push([a, b]); } }
  }
  out.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const iv of out) {
    if (merged.length && iv[0] <= merged[merged.length - 1][1] + .05) merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], iv[1]);
    else merged.push([iv[0], iv[1]]);
  }
  return merged;
}

const WALL_H = 4.4;
const roomFloorSeamMat = new THREE.MeshStandardMaterial({ color: 0x263b49, metalness: .62, roughness: .72 });
const hallFloorSeamMat = new THREE.MeshStandardMaterial({ color: 0x1b3444, metalness: .62, roughness: .72 });
const doorThresholdMat = new THREE.MeshStandardMaterial({ color: 0x718b9b, metalness: .82, roughness: .3 });
const doorThresholdGlowMat = new THREE.MeshBasicMaterial({ color: 0x55dfff });
const roomCeilingBeamMat = new THREE.MeshStandardMaterial({ color: 0x526a7a, metalness: .76, roughness: .36 });
const roomCeilingGlowMat = new THREE.MeshBasicMaterial({ color: 0x4abfe8 });

function wallLine(horizontal, fixed, a, b, openings, surfaceMat = wallMat) {
  const segs = [];
  let cur = a;
  for (const [o0, o1] of openings) {
    if (o0 > cur) segs.push([cur, Math.min(o0, b)]);
    cur = Math.max(cur, o1);
  }
  if (cur < b) segs.push([cur, b]);
  for (const [s0, s1] of segs) {
    if (s1 - s0 < .2) continue;
    const mid = (s0 + s1) / 2, len = s1 - s0;
    if (horizontal) box(mid, WALL_H / 2, fixed, len, WALL_H, .36, surfaceMat, true);
    else box(fixed, WALL_H / 2, mid, .36, WALL_H, len, surfaceMat, true);

    // Raised wall panels and continuous metal rails add real depth without excessive draw calls.
    const panelCount = Math.max(1, Math.ceil(len / 4.8));
    const panelWidth = len / panelCount;
    for (let p = 0; p < panelCount; p++) {
      const center = s0 + panelWidth * (p + .5);
      for (const side of [-1, 1]) {
        if (horizontal) {
          box(center, 2.12, fixed + side * .225, .12, 2.32, .07, wallPanelMat);
        } else {
          box(fixed + side * .225, 2.12, center, .07, 2.32, .12, wallPanelMat);
        }
      }
    }
    for (const side of [-1, 1]) {
      if (horizontal) {
        box(mid, .24, fixed + side * .225, len - .08, .07, .065, wallRailMat);
        box(mid, 2.12, fixed + side * .245, len - .08, .045, .045, trimMat);
        box(mid, 3.98, fixed + side * .225, len - .08, .07, .065, wallRailMat);
      } else {
        box(fixed + side * .225, .24, mid, .065, .07, len - .08, wallRailMat);
        box(fixed + side * .245, 2.12, mid, .045, .045, len - .08, trimMat);
        box(fixed + side * .225, 3.98, mid, .065, .07, len - .08, wallRailMat);
      }
    }
  }
  for (const [o0, o1] of openings) {
    const mid = (o0 + o1) / 2, len = o1 - o0;
    if (len < 1) continue;
    if (horizontal) {
      box(mid, (3.2 + WALL_H) / 2, fixed, len, WALL_H - 3.2, .42, wallMat);
      box(o0 + .18, 1.6, fixed, .3, 3.2, .42, trimMat);
      box(o1 - .18, 1.6, fixed, .3, 3.2, .42, trimMat);
      box(mid, 3.14, fixed, len * .8, .07, .5, doorThresholdGlowMat);
      box(mid, .045, fixed, len, .09, .76, doorThresholdMat);
      box(mid, .096, fixed, len * .72, .018, .055, doorThresholdGlowMat);
    } else {
      box(fixed, (3.2 + WALL_H) / 2, mid, .42, WALL_H - 3.2, len, wallMat);
      box(fixed, 1.6, o0 + .18, .42, 3.2, .3, trimMat);
      box(fixed, 1.6, o1 - .18, .42, 3.2, .3, trimMat);
      box(fixed, 3.14, mid, .5, .07, len * .8, doorThresholdGlowMat);
      box(fixed, .045, mid, .76, .09, len, doorThresholdMat);
      box(fixed, .096, mid, .055, .018, len * .72, doorThresholdGlowMat);
    }
  }
}

function crate(x, z) {
  box(x, .55, z, 1.2, 1.1, 1.2, material(0x6b5339), true, 1.05, 1.05);
  box(x, 1.12, z, 1.12, .08, 1.12, material(0x8c704e));
  for (const side of [-1, 1]) {
    box(x + side * .43, .57, z, .075, 1.08, 1.24, material(0xb18a56));
    box(x, .57, z + side * .43, 1.24, 1.08, .075, material(0xb18a56));
  }
  box(x, .58, z - .625, .34, .28, .025, material(0x263b4a));
  box(x, .58, z - .645, .22, .16, .018, new THREE.MeshBasicMaterial({ color: 0xffc45a }));
}

function decorateRoom(r) {
  const n = (r.name || '').toLowerCase();
  const x = r.x, z = r.z;
  if (n.includes('кафетер')) {
    for (const [dx, dz] of [[-6, -4.3], [6, -4.3], [-8, 2.5], [8, 2.5]]) {
      box(x + dx, .75, z + dz, 3.2, .2, 1.2, material(0x9bb4c5), true, 2.9, 1.0);
      box(x + dx, .35, z + dz, 2.6, .7, .8, material(0x3f6078));
    }
    box(x, .82, z, 3.2, .22, 1.7, material(0x5d7283));
    box(x, 1.06, z, .78, .24, .78, material(0x8a2f37));
    box(x, 1.32, z, .38, .3, .38, new THREE.MeshBasicMaterial({ color: 0xffd54a }));
  } else if (n.includes('мед')) {
    for (const dx of [-2.2, 2.2]) {
      box(x + dx, .5, z - 2.6, 1.7, .9, 2.6, material(0xc0d4df), true, 1.5, 2.3);
      box(x + dx, 1.0, z - 2.6, 1.4, .16, 2.2, material(0x4f92ad));
    }
    box(x, .05, z + 2.0, 2.0, .08, 2.0, new THREE.MeshBasicMaterial({ color: 0x3fb98a }));
    box(x - 3.6, 1.1, z + 3.2, 1.4, 1.6, .4, material(0x2c4457), true, 1.2, .35);
    box(x - 3.6, 1.3, z + 3.42, .9, .5, .06, new THREE.MeshBasicMaterial({ color: 0x6ff5c9 }));
  } else if (n.includes('реактор')) {
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 3.0, 16), new THREE.MeshStandardMaterial({ color: 0xf06a6a, emissive: 0xc23535, emissiveIntensity: 1.3 }));
    core.position.set(x - 3.0, 1.5, z);
    core.castShadow = false; core.receiveShadow = false;
    scene.add(core);
    colliders.push({ x: x - 3.0, z, w: 2.0, d: 2.0 });
    cameraBlockMeshes.push(core);
  } else if (n.includes('электр')) {
    for (const dx of [-2.6, 0, 2.6]) {
      box(x + dx, 1.2, z + 3.4, 1.9, 2.0, .45, material(0x3a566b), true, 1.7, .4);
      box(x + dx, 1.5, z + 3.16, 1.1, .5, .06, new THREE.MeshBasicMaterial({ color: dx === 0 ? 0xffc65c : 0x6ff5c9 }));
    }
  } else if (n.includes('склад')) {
    for (const [dx, dz] of [[-5, -4.5], [5, -4.5], [-5, 4.6], [5, 4.6], [5.4, 0]]) crate(x + dx, z + dz);
  } else if (n.includes('оруж')) {
    for (const dx of [-2.6, 2.6]) {
      box(x + dx, .7, z - 3.3, 2.2, .4, 1.4, material(0x466880), true, 2.0, 1.2);
      box(x + dx, 1.15, z - 3.9, 1.5, .5, .16, new THREE.MeshBasicMaterial({ color: 0xffd166 }));
    }
  } else if (n.includes('навигац')) {
    box(x, .75, z - 3.4, 4.6, .5, 1.3, material(0x3f637c), true, 4.2, 1.1);
    box(x, 1.1, z - 3.9, 3.4, .4, .16, new THREE.MeshBasicMaterial({ color: 0x6fd8ff }));
  } else if (n.includes('щит')) {
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.95, .12, 8, 22), new THREE.MeshStandardMaterial({ color: 0x8fe8ff, emissive: 0x36b4de, emissiveIntensity: 1.2 }));
      ring.position.set(x - 3 + i * 3, 1.4, z + 3.2);
      scene.add(ring);
    }
  } else if (n.includes('админ')) {
    box(x, .75, z - 2.2, 5.4, .5, 1.4, material(0x466880), true, 5.0, 1.2);
    box(x, 1.12, z - 2.7, 4.0, .4, .16, new THREE.MeshBasicMaterial({ color: 0x6fd8ff }));
  } else if (n.includes('двигател')) {
    const zOff = n.includes('верхн') ? -3.6 : 3.6;
    for (const dx of [-2.7, 2.7]) {
      const eng = new THREE.Mesh(new THREE.CylinderGeometry(.85, .85, 2.6, 14), material(0x516b80, .4, .6));
      eng.rotation.z = Math.PI / 2;
      eng.position.set(x + dx, .95, z + zOff);
      eng.castShadow = false; eng.receiveShadow = false;
      scene.add(eng);
      colliders.push({ x: x + dx, z: z + zOff, w: 2.4, d: 1.6 });
      cameraBlockMeshes.push(eng);
      box(x + dx, 1.5, z + zOff, 1.4, .2, 1.4, new THREE.MeshBasicMaterial({ color: 0xff9a66 }));
    }
  } else if (n.includes('связ')) {
    box(x + 1.7, .85, z, 1.2, 1.2, 2.6, material(0x3a566b), true, 1.0, 2.2);
    box(x + 1.06, 1.15, z, .06, .5, 1.8, new THREE.MeshBasicMaterial({ color: 0x63f2c6 }));
  } else if (n.includes('безопасн')) {
    // Keep the north doorway to the Medbay corridor completely clear.
    // The security console is moved to the south side of the room.
    box(x, .75, z + 2.25, 3.6, .5, 1.2, material(0x3f637c), true, 3.3, 1.0);
    box(x, 1.1, z + 1.75, 2.8, .4, .14, new THREE.MeshBasicMaterial({ color: 0x6fd8ff }));
    box(x - 2.7, .8, z + 2.1, .9, 1.2, .8, material(0x29465a), true, .75, .7);
    box(x - 2.7, 1.25, z + 1.68, .58, .38, .08, new THREE.MeshBasicMaterial({ color: 0x55e6bd }));
  } else if (n.includes('o2')) {
    box(x - 2.6, .7, z - 1.8, 1.6, .9, 1.6, material(0x2f4a5a), true, 1.4, 1.4);
  }
}

function addRoomSign(r) {
  const canvas = document.createElement('canvas');
  canvas.width = 384; canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#061522'; ctx.fillRect(0, 0, 384, 96);
  ctx.strokeStyle = '#' + Number(r.accent).toString(16).padStart(6, '0');
  ctx.lineWidth = 5; ctx.strokeRect(3, 3, 378, 90);
  ctx.fillStyle = '#eaf8ff'; ctx.font = 'bold 29px Arial';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(r.name || '').toUpperCase(), 192, 49, 344);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sign.scale.set(Math.min(3.7, Math.max(2.5, r.w * .36)), .48, 1);
  sign.position.set(r.x, 3.55, r.z - r.d / 2 + .55);
  scene.add(sign);
}

function buildRect(r, isRoom) {
  const R = rectOf(r);
  const floorCol = isRoom ? new THREE.Color(r.accent).offsetHSL(0, 0.05, 0.06).getHex() : 0x243442;
  const floorMat = shipSurfaces.floor(floorCol, r.name || 'КОРИДОР');
  const roomWallMat = shipSurfaces.wall(isRoom ? r.accent : 0x344c60, r.name || 'КОРИДОР');
  const roomCeilingMat = shipSurfaces.ceiling(isRoom ? r.accent : 0x344c60, r.name || 'КОРИДОР');
  box(r.x, -.25, r.z, r.w, .5, r.d, floorMat);
  const lineCol = isRoom ? new THREE.Color(r.accent).offsetHSL(0, 0.2, 0.25).getHex() : 0x3a7a94;
  for (let i = -1; i <= 1; i++) box(r.x, .012, r.z + i * (r.d / 4), r.w - 2, .02, .1, new THREE.MeshBasicMaterial({ color: lineCol }));
  // Subtle floor inlays make rooms and corridors read as a designed spaceship interior.
  const edgeMat = new THREE.MeshBasicMaterial({ color: isRoom ? lineCol : 0x28617a });
  box(r.x, .018, R.z0 + .28, Math.max(.5, r.w - .8), .025, .055, edgeMat);
  box(r.x, .018, R.z1 - .28, Math.max(.5, r.w - .8), .025, .055, edgeMat);
  box(R.x0 + .28, .018, r.z, .055, .025, Math.max(.5, r.d - .8), edgeMat);
  box(R.x1 - .28, .018, r.z, .055, .025, Math.max(.5, r.d - .8), edgeMat);

  // Fine recessed panel joints break up large uninterrupted floor surfaces.
  const seamMat = isRoom ? roomFloorSeamMat : hallFloorSeamMat;
  const seamY = .009;
  if (r.w >= r.d) {
    for (let x = R.x0 + 3.6; x < R.x1 - 1.8; x += 3.6) {
      box(x, seamY, r.z, .025, .018, r.d - .72, seamMat);
    }
    if (r.d > 5.5) {
      for (let z = R.z0 + 3.2; z < R.z1 - 1.5; z += 3.2) {
        box(r.x, seamY, z, r.w - .72, .018, .025, seamMat);
      }
    }
  } else {
    for (let z = R.z0 + 3.6; z < R.z1 - 1.8; z += 3.6) {
      box(r.x, seamY, z, r.w - .72, .018, .025, seamMat);
    }
    if (r.w > 5.5) {
      for (let x = R.x0 + 3.2; x < R.x1 - 1.5; x += 3.2) {
        box(x, seamY, r.z, .025, .018, r.d - .72, seamMat);
      }
    }
  }

  for (const side of ['N', 'S', 'E', 'W']) {
    const ops = sideOpenings(r, side);
    if (side === 'N') wallLine(true, R.z0, R.x0, R.x1, ops, roomWallMat);
    else if (side === 'S') wallLine(true, R.z1, R.x0, R.x1, ops, roomWallMat);
    else if (side === 'W') wallLine(false, R.x0, R.z0, R.z1, ops, roomWallMat);
    else wallLine(false, R.x1, R.z0, R.z1, ops, roomWallMat);
  }

  const ceiling = box(r.x, WALL_H + .12, r.z, r.w + .1, .16, r.d + .1, roomCeilingMat);
  cameraBlockMeshes.push(ceiling);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xbfeaff });
  if (r.w >= r.d) {
    for (let dx = -r.w / 2 + 2; dx <= r.w / 2 - 2; dx += 4) box(r.x + dx, WALL_H + .02, r.z, 1.2, .04, .3, lightMat);
  } else {
    for (let dz = -r.d / 2 + 2; dz <= r.d / 2 - 2; dz += 4) box(r.x, WALL_H + .02, r.z + dz, .3, .04, 1.2, lightMat);
  }
  if (isRoom) {
    // Shallow ceiling ribs create a modular service-grid above each room.
    const cy = WALL_H - .012;
    for (let x = R.x0 + 2.4; x < R.x1 - 1.2; x += 4.8) {
      box(x, cy, r.z, .075, .045, r.d - .42, roomCeilingBeamMat);
    }
    for (let z = R.z0 + 2.4; z < R.z1 - 1.2; z += 4.8) {
      box(r.x, cy, z, r.w - .42, .045, .075, roomCeilingBeamMat);
    }
    box(r.x, cy - .012, R.z0 + .28, r.w - .7, .018, .035, roomCeilingGlowMat);
    box(r.x, cy - .012, R.z1 - .28, r.w - .7, .018, .035, roomCeilingGlowMat);
  }
  if (!isRoom) {
    // Corridor ceiling crossbeams and recessed luminous strips add depth to the passageways.
    const beamMat = material(0x526d80, .38, .72);
    const stripMat = new THREE.MeshBasicMaterial({ color: 0x70dfff });
    if (r.w >= r.d) {
      for (let x = R.x0 + 2.4; x < R.x1 - 1.2; x += 4.8) {
        box(x, WALL_H + .015, r.z, .14, .13, r.d - .3, beamMat);
        box(x, WALL_H - .055, r.z, .055, .025, r.d - .55, stripMat);
      }
    } else {
      for (let z = R.z0 + 2.4; z < R.z1 - 1.2; z += 4.8) {
        box(r.x, WALL_H + .015, z, r.w - .3, .13, .14, beamMat);
        box(r.x, WALL_H - .055, z, r.w - .55, .025, .055, stripMat);
      }
    }
  }
  if (isRoom) {
    addRoomSign(r);
  }
}

function buildShip() {
  box(0, -1.2, 0, 130, .4, 120, material(0x050a10));
  // Outer hull rim and illuminated perimeter strips.
  box(0, -0.82, -34.5, 96, .18, .42, material(0x172b3a, .45, .55));
  box(0, -0.82, 29.5, 96, .18, .42, material(0x172b3a, .45, .55));
  box(-46.5, -0.82, -2.5, .42, .18, 64, material(0x172b3a, .45, .55));
  box(46.5, -0.82, -2.5, .42, .18, 64, material(0x172b3a, .45, .55));
  const hullGlow = new THREE.MeshBasicMaterial({ color: 0x287b9b });
  box(0, -0.7, -34.5, 94, .035, .08, hullGlow);
  box(0, -0.7, 29.5, 94, .035, .08, hullGlow);
  for (const h of HALL_DEFS) buildRect(h, false);
  for (const r of ROOM_DEFS) buildRect(r, true);
  for (const v of VENTS) {
    box(v.x, .05, v.y, 1.9, .1, 1.9, material(0x12382c, .6, .4));
    box(v.x, .11, v.y, 1.6, .04, 1.6, new THREE.MeshBasicMaterial({ color: 0x2c9c74 }));
    for (let i = -1; i <= 1; i++) box(v.x + i * .45, .15, v.y, .18, .04, 1.3, new THREE.MeshBasicMaterial({ color: 0x7dffd0 }));
    box(v.x, .9, v.y, .1, 1.1, .1, new THREE.MeshBasicMaterial({ color: 0x5ff0c0, transparent: true, opacity: .45 }));
  }
}
buildShip();
const updateShipPack = installFullMapPack({ THREE, scene, box, material, ROOM_DEFS, cameraBlockMeshes });

const stars = [];
for (let i = 0; i < 700; i++) stars.push((Math.random() - .5) * 200, Math.random() * 80 - 10, (Math.random() - .5) * 200);
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xb8dfff, size: .16 })));

/* ===== ПЕРСОНАЖИ ===== */
function setCharacterColor(group, color) {
  if (!group || !Number.isFinite(Number(color))) return;
  const hex = Number(color);
  group.userData._color = hex;
  for (const m of group.userData.parts || []) if (m.material && m.material.color) m.material.color.setHex(hex);
}
function setCharacterName(group, name) {
  if (!group) return;
  name = String(name || '').trim().slice(0, 16);
  if (group.userData.name === name) return;
  group.userData.name = name;
  if (group.userData.nameSprite) { group.remove(group.userData.nameSprite); group.userData.nameSprite = null; }
  if (!name) return;
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(3,14,24,.88)'; ctx.fillRect(22, 18, 468, 92);
  ctx.strokeStyle = '#4b91ad'; ctx.lineWidth = 3; ctx.strokeRect(22, 18, 468, 92);
  ctx.font = 'bold 62px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 10; ctx.strokeStyle = '#020912'; ctx.strokeText(name, 256, 64);
  ctx.fillStyle = '#f2fbff'; ctx.fillText(name, 256, 64);
  const nameTexture = new THREE.CanvasTexture(canvas);
  nameTexture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTexture, transparent: true, depthWrite: false }));
  sprite.scale.set(2.35, .58, 1);
  sprite.position.set(0, 2.12, 0);
  group.add(sprite);
  group.userData.nameSprite = sprite;
}
function createCharacter(color = 0x21a8e8, name = '') {
  const group = new THREE.Group();
  const parts = [];
  const suit = material(color, .45, .2);
  const dark = material(0x182b3a, .7, .3);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.62, 20), new THREE.MeshBasicMaterial({ color: 0x02070c, transparent: true, opacity: .3, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .025; shadow.renderOrder = 1;
  group.add(shadow);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.46, .48, 6, 14), suit);
  torso.position.y = 1.22; torso.castShadow = true;
  group.add(torso); parts.push(torso);
  const legGeo = new THREE.CapsuleGeometry(.18, .28, 4, 10);
  legGeo.translate(0, -.3, 0);
  const legs = [];
  for (const sx of [-0.23, 0.23]) {
    const leg = new THREE.Mesh(legGeo, suit);
    leg.position.set(sx, 0.68, 0); leg.castShadow = true;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(.26, .14, .34), dark);
    boot.position.set(0, -.48, .06);
    leg.add(boot);
    group.add(leg); legs.push(leg); parts.push(leg);
  }
  const armGeo = new THREE.CapsuleGeometry(.135, .28, 4, 10);
  armGeo.translate(0, -.28, 0);
  const arms = [];
  for (const sx of [-0.56, 0.56]) {
    const arm = new THREE.Mesh(armGeo, suit);
    arm.position.set(sx, 1.48, 0); arm.rotation.z = sx > 0 ? -0.16 : 0.16; arm.castShadow = true;
    group.add(arm); arms.push(arm); parts.push(arm);
  }
  const visorFrame = new THREE.Mesh(new THREE.SphereGeometry(.4, 18, 14), new THREE.MeshStandardMaterial({ color: 0x142a3a, metalness: .7, roughness: .3 }));
  visorFrame.scale.set(1, .58, .42); visorFrame.position.set(0, 1.48, .38);
  group.add(visorFrame);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(.36, 20, 16), new THREE.MeshStandardMaterial({ color: 0xe6fbff, metalness: .35, roughness: .08, emissive: 0x2a7c99, emissiveIntensity: .8 }));
  visor.scale.set(1, .56, .46); visor.position.set(0, 1.49, .43);
  group.add(visor);
  const packMat = material(0x29465a, .48, .42);
  const pack = new THREE.Mesh(new THREE.CapsuleGeometry(.22, .24, 4, 8), packMat);
  pack.scale.set(1.05, 1.2, .72);
  pack.position.set(0, 1.18, -.48); pack.castShadow = true;
  group.add(pack);
  const packRail = new THREE.Mesh(new THREE.BoxGeometry(.34, .055, .045), material(0x527f94, .38, .62));
  packRail.position.set(0, 1.38, -.66);
  group.add(packRail);
  const packInset = new THREE.Mesh(new THREE.BoxGeometry(.27, .32, .055), material(0x102331, .55, .35));
  packInset.position.set(0, 1.2, -.69);
  group.add(packInset);
  const packLight = new THREE.Mesh(new THREE.BoxGeometry(.075, .075, .035), new THREE.MeshBasicMaterial({ color: 0x5ff0c0 }));
  packLight.position.set(0, 1.2, -.73);
  group.add(packLight);
  group.userData = { body: torso, parts, legs, arms, shadow, phase: 0, lastPos: new THREE.Vector3(), targetPos: null, name: '', nameSprite: null, _color: color };
  if (name) setCharacterName(group, name);
  return group;
}
function animateCharacter(group, moving) {
  const d = group && group.userData;
  if (!d || !d.legs) return;
  if (moving) d.phase += 0.24;
  if (d.shadow) {
    d.shadow.material.opacity = moving ? .24 : .32;
    const jump = Math.max(0, group.position.y || 0);
    d.shadow.scale.setScalar(1 + jump * .22);
    d.shadow.material.opacity *= Math.max(.18, 1 - jump * .32);
  }
  const swing = moving ? Math.sin(d.phase) * 0.75 : 0;
  d.legs[0].rotation.x = swing; d.legs[1].rotation.x = -swing;
  d.arms[0].rotation.x = -swing * 0.6; d.arms[1].rotation.x = swing * 0.6;
}

const player = createCharacter();
scene.add(player);
player.position.set(0, 0, -24);

/* ===== HUD ===== */
const hud = $('div', 'position:fixed;inset:0;z-index:5;pointer-events:none');
hud.style.display = 'none';
hud.innerHTML =
  '<div id="topInfo" class="panel hud-chip" style="position:absolute;top:8px;left:8px;font-size:12px;max-width:38vw;padding:7px 10px">Ожидание</div>' +
  '<div id="locInfo" class="panel hud-chip" style="position:absolute;top:48px;left:8px;font-size:11px;padding:5px 8px">ЛОКАЦИЯ: —</div>' +
  '<div id="taskInfo" class="panel hud-chip" style="position:absolute;top:8px;right:8px;font-size:11px;text-align:right;max-width:32vw;padding:7px 9px">Задания: 0/0</div>' +
  '<div id="message" style="position:absolute;top:150px;left:50%;transform:translateX(-50%);background:#071522ee;padding:9px 14px;border-radius:10px;display:none;text-align:center;max-width:80vw;font-size:13px"></div>' +
  '<div id="sabBanner" style="position:absolute;top:100px;left:50%;transform:translateX(-50%);background:#5a1515ee;border:1px solid #ff6b6b;padding:8px 14px;border-radius:10px;font-size:13px;font-weight:bold;display:none;color:#ffd7d7"></div>' +
  '<button id="hudMenuToggle" type="button">☰ ДЕЙСТВИЯ</button><div id="controls" style="position:absolute;top:48px;left:50%;transform:translateX(-50%);display:none;gap:5px;pointer-events:auto;flex-wrap:wrap;justify-content:center;max-width:72vw"></div>' +
  '<div id="taskHint" style="position:absolute;bottom:118px;left:50%;transform:translateX(-50%);background:#071522f2;border:1px solid #4b819b;padding:7px 12px;border-radius:10px;font-size:12px;display:none;pointer-events:none;max-width:54vw;text-align:center;box-shadow:0 4px 14px #0009"></div>' +
  '<div id="stick" style="position:absolute;bottom:16px;left:18px;width:104px;height:104px;border:2px solid #9edaff77;border-radius:50%;background:#10283b99;pointer-events:auto;touch-action:none"><div id="knob" style="position:absolute;width:40px;height:40px;left:30px;top:30px;border-radius:50%;background:#6dcfffaa;border:2px solid #d5f5ff"></div></div>' +
  '<button id="actionBtn" style="position:absolute;bottom:166px;right:18px;width:66px;height:66px;border-radius:50%;background:#17634f;border:2px solid #67e0b5;color:#f0fff9;font-size:11px;font-weight:bold;display:none;pointer-events:auto;z-index:9">ДЕЙСТВИЕ</button>' +
  '<button id="jumpBtn" style="position:absolute;bottom:18px;right:164px;width:62px;height:62px;border-radius:50%;background:#1f5f7a;border:2px solid #6fd8ff;color:#eaf7ff;font-size:24px;font-weight:bold;display:none;pointer-events:auto;z-index:9">⤒</button>' +
  '<button id="killBtn" style="position:absolute;bottom:104px;right:18px;width:78px;height:78px;border-radius:50%;background:#8a1f2b;border:3px solid #ff7a88;font-size:13px;font-weight:bold;display:none;pointer-events:auto">УБИТЬ</button>';

const miniWrap = document.createElement('div');
miniWrap.id = 'miniWrap';
miniWrap.style.cssText = 'position:absolute;bottom:12px;right:10px;width:144px;height:144px;background:#071522e8;border:1px solid #477f9b;border-radius:12px;overflow:hidden;pointer-events:auto;z-index:6';
const miniCanvas = document.createElement('canvas');
miniCanvas.width = 144; miniCanvas.height = 144;
miniCanvas.style.cssText = 'width:144px;height:144px;display:block';
miniWrap.appendChild(miniCanvas);
hud.appendChild(miniWrap);

const fullMapOverlay = $('div', 'position:fixed;inset:0;z-index:19;background:#020810ee;display:none;align-items:center;justify-content:center;padding:14px;pointer-events:auto');
const fullMapCanvas = document.createElement('canvas');
fullMapCanvas.width = 700; fullMapCanvas.height = 470;
fullMapCanvas.style.cssText = 'width:min(700px,94vw);height:min(470px,84vh);background:#040d15;border:1px solid #31516c;border-radius:12px';
fullMapOverlay.appendChild(fullMapCanvas);
let fullMapOpen = false;
let lastMapDraw = 0;
let lastFullMapDraw = 0;
fullMapOverlay.onclick = () => { fullMapOpen = false; fullMapOverlay.style.display = 'none'; };
miniWrap.onclick = () => { fullMapOpen = !fullMapOpen; fullMapOverlay.style.display = fullMapOpen ? 'flex' : 'none'; if (fullMapOpen) drawFullMap(); };

const taskPanel = $('div', 'display:none;pointer-events:auto;position:fixed;inset:6%;max-width:520px;margin:auto;overflow:auto;text-align:center;max-height:88%;z-index:20;background:#071522f5;border:1px solid #31516c;border-radius:14px;padding:14px');
taskPanel.className = 'panel';
const meetingPanel = $('div', 'display:none;pointer-events:auto;position:fixed;inset:5%;max-width:600px;margin:auto;overflow:auto;text-align:center;max-height:90%;z-index:20;background:#071522f5;border:1px solid #31516c;border-radius:14px;padding:12px');
meetingPanel.className = 'panel';
const lobbyPanel = $('div', 'display:none;position:fixed;inset:0;z-index:25;background:#030b13ed;align-items:center;justify-content:center;padding:18px;overflow:auto');
lobbyPanel.innerHTML =
  '<div class="panel" style="width:min(420px,96vw);text-align:center;padding:22px">' +
  '<h2 style="color:#67d8ff">ЛОББИ КОМНАТЫ</h2>' +
  '<p style="color:#9bb8cc;margin:8px">Код для подключения друзей</p>' +
  '<div id="lobbyCode" style="font-size:30px;font-weight:bold;letter-spacing:5px;color:white;margin:8px"></div>' +
  '<div id="lobbyCount" style="color:#9bb8cc;margin:12px"></div>' +
  '<div id="lobbyPlayers" style="text-align:left;background:#10283b;padding:12px;border-radius:10px;min-height:55px"></div>' +
  '<p id="lobbyHint" style="color:#9bb8cc;font-size:13px;margin:12px">Ожидание игроков...</p>' +
  '<button id="lobbyStart" class="good" style="width:100%;margin-top:8px">НАЧАТЬ МАТЧ</button>' +
  '<button id="lobbySolo" class="danger" style="width:100%;margin-top:8px;display:none">СОЛО: Я ПРЕДАТЕЛЬ</button>' +
  '<button id="lobbyLeave" class="danger" style="width:100%;margin-top:8px">ВЫЙТИ ИЗ ЛОББИ</button></div>';

/* ===== СОСТОЯНИЕ ===== */
let socket = null, myId = null, myRole = 'crew', matchStarted = false;
let roomPlayers = [], isRoomHost = false, currentRoomCode = '';
let assignedTasks = [], completedTasks = 0, totalTasks = 0;
let gameState = null, currentTask = null, ventId = null;
let lastMove = 0, cameraYaw = 0, cameraPitch = 0.78, cameraDistance = 7.8;
let scanTimer = null, cardTimer = null;
let joystick = { x: 0, y: 0 };
let jumpY = 0, jumpVel = 0, isJumping = false;
let killReadyAt = 0, lastHudTick = 0, sayTimer = null;
let meetingChat = [];
const remotePlayers = new Map();
const bodyMeshes = new Map();
const keys = {};

const SABOTAGE_INFO = {
  reactor: { name: 'РЕАКТОР', loc: 'Реактор', x: -39, z: -6 },
  lights: { name: 'ЭЛЕКТРИКА', loc: 'Электрика', x: -39.5, z: 15 },
  oxygen: { name: 'КИСЛОРОД', loc: 'Медблок', x: -16, z: -25.5 },
  communications: { name: 'СВЯЗЬ', loc: 'Связь', x: 27, z: 14 }
};

/* ===== УТИЛИТЫ ===== */
function say(text) {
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
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const worldPosition = (x, y) => new THREE.Vector3(Number(x) || 0, 0, Number(y) || 0);
const serverPosition = () => ({ x: player.position.x, y: player.position.z });
function currentRoomName() {
  for (const r of ROOM_DEFS) if (Math.abs(player.position.x - r.x) <= r.w / 2 + 1 && Math.abs(player.position.z - r.z) <= r.d / 2 + 1) return r.name;
  return 'КОРИДОР';
}
function nearestVentInfo() {
  let best = null;
  for (const v of VENTS) {
    const d = Math.hypot(player.position.x - v.x, player.position.z - v.y);
    if (!best || d < best.distance) best = { id: v.id, distance: d };
  }
  return best;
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
function nearestBody() {
  let best = null;
  bodyMeshes.forEach((mesh, id) => {
    const d = distance(player.position, mesh.position);
    if (!best || d < best.distance) best = { id, distance: d };
  });
  return best;
}
function updateTop() {
  const el = byId('topInfo');
  if (!el) return;
  el.textContent = 'Игроков: ' + Math.max(1, roomPlayers.length) + ' | ' + (myRole === 'impostor' ? 'ПРЕДАТЕЛЬ' : 'ЭКИПАЖ');
}
function updateTaskInfo() {
  const el = byId('taskInfo');
  if (!el) return;
  const done = assignedTasks.filter(t => t.done).length;
  el.textContent = 'Мои задания: ' + done + '/' + assignedTasks.length + ' | Команда: ' + completedTasks + '/' + totalTasks;
}
function lockGameInput(lock) {
  const st = byId('stick'), ct = byId('controls');
  if (st) st.style.pointerEvents = lock ? 'none' : 'auto';
  if (ct) ct.style.pointerEvents = lock ? 'none' : 'auto';
  if (lock) { joystick.x = 0; joystick.y = 0; const k = byId('knob'); if (k) k.style.transform = 'translate(0px,0px)'; }
}
function doJump() { if (isJumping || ventId) return; isJumping = true; jumpVel = 0.26; }

/* ===== СЕТЬ ===== */
function connect(mode, code) {
  try { if (socket) socket.disconnect(); } catch (e) {}
  const url = (byId('serverUrl').value || '').trim().replace(/\/+$/, '');
  const name = (byId('playerName').value || '').trim() || 'Игрок';
  if (!url) { say('Укажи адрес сервера'); return; }
  byId('connectInfo').textContent = 'Подключение...';
  socket = io(url, { transports: ['websocket', 'polling'], timeout: 8000, reconnection: true });

  socket.on('connect', () => { myId = socket.id; socket.emit(mode, { name, code }); byId('connectInfo').textContent = 'Соединение установлено'; });
  socket.on('connect_error', e => { byId('connectInfo').textContent = 'Ошибка подключения: ' + e.message; });
  socket.on('roomError', e => say(typeof e === 'string' ? e : 'Ошибка комнаты'));
  socket.on('gameError', e => say(typeof e === 'string' ? e : 'Ошибка игры'));

  socket.on('roomJoined', data => {
    try {
      currentRoomCode = data.code || '';
      byId('roomCode').value = currentRoomCode;
      roomPlayers = data.players || [];
      isRoomHost = roomPlayers[0] && roomPlayers[0].id === myId;
      overlay.style.display = 'none';
      lobbyPanel.style.display = 'flex';
      renderLobby();
      say('Ты в комнате. Код: ' + currentRoomCode);
    } catch (e) { console.error(e); }
  });
  socket.on('playerJoined', p => {
    addRemote(p);
    if (!roomPlayers.some(x => x.id === p.id)) roomPlayers.push(p);
    isRoomHost = roomPlayers[0] && roomPlayers[0].id === myId;
    if (lobbyPanel.style.display === 'flex') renderLobby();
    say((p.name || 'Игрок') + ' подключился');
  });
  socket.on('playerMoved', updateRemote);
  socket.on('positionCorrected', data => {
    if (!data || !Number.isFinite(Number(data.x)) || !Number.isFinite(Number(data.y))) return;
    player.position.x = Number(data.x);
    player.position.z = Number(data.y);
  });
  socket.on('playerLeft', id => {
    const r = remotePlayers.get(id);
    if (r && r.mesh) scene.remove(r.mesh);
    remotePlayers.delete(id);
    roomPlayers = roomPlayers.filter(p => p.id !== id);
    isRoomHost = roomPlayers[0] && roomPlayers[0].id === myId;
    if (lobbyPanel.style.display === 'flex') renderLobby();
    updateTop();
  });
  socket.on('roleAssigned', data => {
    myRole = data.role || 'crew';
    assignedTasks = (data.tasks || []).map(t => ({ ...t, done: false }));
    say(myRole === 'impostor' ? 'ТЫ ПРЕДАТЕЛЬ' : 'ТЫ ЧЛЕН ЭКИПАЖА');
    updateTop(); updateTaskInfo(); refreshControls();
  });
  socket.on('gameStarted', data => {
    matchStarted = true;
    hud.style.display = 'block';
    lobbyPanel.style.display = 'none';
    const me = data && Array.isArray(data.players) ? data.players.find(p => p.id === myId) : null;
    if (me && Number.isFinite(Number(me.x)) && Number.isFinite(Number(me.y))) {
      player.position.set(Number(me.x), 0, Number(me.y));
    } else {
      player.position.set(0, 0, -24);
    }
    killReadyAt = 0; ventId = null; player.visible = true;
    if (data && data.players) syncPlayers(data.players);
    gameState = data;
    refreshControls(); updateTop(); updateTaskInfo();
    say('Матч начался!');
  });
  socket.on('gameState', state => {
    gameState = state;
    if (state.players) {
      syncPlayers(state.players);
      const me = state.players.find(p => p.id === myId);
      if (me) {
        const wasVisible = player.visible;
        player.visible = me.alive !== false && !me.inVent;
        if (!me.inVent) ventId = null;
        if (wasVisible !== player.visible) refreshControls();
      }
    }
    if (typeof state.completedTasks === 'number') completedTasks = state.completedTasks;
    if (typeof state.totalTasks === 'number') totalTasks = state.totalTasks;
    if (state.bodies) updateBodies(state.bodies);
    if (state.meeting === null && meetingPanel.style.display === 'block') meetingPanel.style.display = 'none';
    updateTaskInfo();
    const hasSab = !!state.sabotage;
    const fb = byId('btnFix');
    if (hasSab && !fb) refreshControls(); else if (!hasSab && fb) refreshControls();
  });
  socket.on('taskCompleted', data => {
    const t = assignedTasks.find(x => x.id === data.taskId);
    if (t) t.done = true;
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
      ventId = data.inVent ? (data.ventId || null) : null;
      player.visible = !data.inVent;
      refreshControls();
    }
  });
  socket.on('meetingStarted', data => showMeeting(data));
  socket.on('meetingMessage', msg => { meetingChat.push(msg); renderMeetingChat(); });
  socket.on('voteUpdated', data => say('Проголосовало: ' + data.votes + '/' + data.total));
  socket.on('meetingEnded', data => {
    meetingPanel.style.display = 'none';
    if (data.eliminatedId) say(data.eliminatedId === myId ? 'Тебя исключили!' : 'Игрок исключён. Роль: ' + (data.eliminatedRole === 'impostor' ? 'предатель' : 'экипаж'));
    else say(data.tied ? 'Голоса разделились' : 'Никого не исключили');
  });
  socket.on('playerEliminated', data => {
    if (data.id === myId) { player.visible = false; say('Тебя устранили. Наблюдай за игрой.'); }
    else if (data.by === myId) killReadyAt = Date.now() + 25000;
  });
  socket.on('gameEnded', endMatch);
}
byId('onlineMode').addEventListener('click', () => {});
byId('createRoom').onclick = () => connect('createRoom', '');
byId('joinRoom').onclick = () => {
  const code = (byId('roomCode').value || '').trim();
  if (!code) { byId('connectInfo').textContent = 'Введи код комнаты'; return; }
  connect('joinRoom', code);
};
byId('lobbyLeave').onclick = () => resetAll();
byId('lobbyStart').onclick = () => { if (isRoomHost && socket) socket.emit('startGame'); };
byId('lobbySolo').onclick = () => { if (isRoomHost && socket) socket.emit('startGame', { soloRole: 'impostor' }); };

function resetAll() {
  try { if (socket) { socket.disconnect(); socket = null; } } catch (e) {}
  matchStarted = false; gameState = null; myRole = 'crew';
  assignedTasks = []; completedTasks = 0; totalTasks = 0;
  roomPlayers = []; isRoomHost = false; currentRoomCode = '';
  ventId = null; killReadyAt = 0;
  try { closeTaskPanel(); } catch (e) {}
  meetingPanel.style.display = 'none';
  lobbyPanel.style.display = 'none';
  fullMapOverlay.style.display = 'none'; fullMapOpen = false;
  remotePlayers.forEach(r => scene.remove(r.mesh)); remotePlayers.clear();
  bodyMeshes.forEach(m => scene.remove(m)); bodyMeshes.clear();
  player.visible = true; player.position.set(0, 0, -24);
  hud.style.display = 'none';
  overlay.style.display = 'flex';
}

function renderLobby() {
  const codeEl = byId('lobbyCode'); if (codeEl) codeEl.textContent = currentRoomCode || '';
  const countEl = byId('lobbyCount'); if (countEl) countEl.textContent = 'Игроков: ' + roomPlayers.length + '/10';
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
      row.appendChild(dot); row.appendChild(name); listEl.appendChild(row);
    });
  }
  const hint = byId('lobbyHint');
  if (hint) hint.textContent = roomPlayers.length === 1 ? 'Соло: можно начинать, добавится 4 бота' : 'Можно начинать матч';
  const start = byId('lobbyStart');
  if (start) {
    start.disabled = !isRoomHost;
    start.textContent = isRoomHost ? 'НАЧАТЬ МАТЧ' : 'ОЖИДАНИЕ ХОЗЯИНА';
  }
  const solo = byId('lobbySolo');
  if (solo) solo.style.display = (isRoomHost && roomPlayers.length === 1) ? 'block' : 'none';
}

/* ===== ПЕРСОНАЖИ УДАЛЁННЫЕ ===== */
function addRemote(p) {
  if (!p || !p.id || p.id === myId) return;
  let r = remotePlayers.get(p.id);
  if (!r) {
    const mesh = createCharacter(p.color || 0xcccccc, p.name || 'Игрок');
    mesh.position.set(Number(p.x) || 0, 0, Number(p.y) || 0);
    mesh.userData.targetPos = mesh.position.clone();
    scene.add(mesh);
    r = { mesh };
    remotePlayers.set(p.id, r);
  } else {
    if (p.color) setCharacterColor(r.mesh, p.color);
    if (p.name) setCharacterName(r.mesh, p.name);
  }
}
function updateRemote(data) {
  if (!data || !data.id || data.id === myId) return;
  const r = remotePlayers.get(data.id);
  if (r && r.mesh) {
    if (!r.mesh.userData.targetPos) r.mesh.userData.targetPos = new THREE.Vector3();
    r.mesh.userData.targetPos.set(Number(data.x) || 0, 0, Number(data.y) || 0);
  }
}
function syncPlayers(players) {
  if (!Array.isArray(players)) return;
  roomPlayers = players.map(p => ({ ...p }));
  const ids = new Set();
  for (const p of players) {
    if (!p || !p.id) continue;
    ids.add(p.id);
    if (p.id === myId) continue;
    let r = remotePlayers.get(p.id);
    if (!r) { addRemote(p); r = remotePlayers.get(p.id); }
    if (r && r.mesh) {
      if (!r.mesh.userData.targetPos) r.mesh.userData.targetPos = r.mesh.position.clone();
      if (Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y))) r.mesh.userData.targetPos.set(Number(p.x), 0, Number(p.y));
      if (Number.isFinite(Number(p.color))) setCharacterColor(r.mesh, p.color);
      if (p.name) setCharacterName(r.mesh, p.name);
      r.mesh.visible = p.alive !== false;
    }
  }
  for (const [id, r] of [...remotePlayers.entries()]) {
    if (!ids.has(id)) { if (r.mesh) scene.remove(r.mesh); remotePlayers.delete(id); }
  }
}
function updateBodies(bodies) {
  const ids = new Set();
  for (const b of bodies || []) {
    ids.add(b.id);
    let mesh = bodyMeshes.get(b.id);
    if (!mesh) {
      mesh = new THREE.Mesh(new THREE.CapsuleGeometry(.4, .5, 4, 8), material(0x888888, .7, .2));
      mesh.position.set(Number(b.x) || 0, .5, Number(b.y) || 0);
      scene.add(mesh);
      bodyMeshes.set(b.id, mesh);
    } else mesh.position.set(Number(b.x) || 0, .5, Number(b.y) || 0);
  }
  for (const [id, mesh] of [...bodyMeshes.entries()]) if (!ids.has(id)) { scene.remove(mesh); bodyMeshes.delete(id); }
}

/* ===== КОЛЛИЗИИ ===== */
function insideShip(x, z) {
  for (const r of ALL_RECTS) {
    const R = rectOf(r);
    if (x > R.x0 - .28 && x < R.x1 + .28 && z > R.z0 - .28 && z < R.z1 + .28) return true;
  }
  return false;
}
function blocked(x, z) {
  if (!insideShip(x, z)) return true;
  for (const c of colliders) {
    if (Math.abs(x - c.x) < c.w / 2 + .42 && Math.abs(z - c.z) < c.d / 2 + .42) return true;
  }
  return false;
}
function cameraBlocked(x, z) {
  if (!insideShip(x, z)) return true;
  for (const c of colliders) {
    if (Math.abs(x - c.x) < c.w / 2 + .2 && Math.abs(z - c.z) < c.d / 2 + .2) return true;
  }
  return false;
}

/* ===== ЗАДАНИЯ ===== */
function closeTaskPanel() {
  taskPanel.style.display = 'none';
  currentTask = null;
  if (scanTimer) { clearInterval(scanTimer); scanTimer = null; }
  if (cardTimer) { clearInterval(cardTimer); clearTimeout(cardTimer); cardTimer = null; }
  lockGameInput(false);
}
function finishTask(task) {
  if (!task || task.done) return;
  if (!socket || !socket.connected) {
    closeTaskPanel();
    say('Нет соединения с сервером. Задание не засчитано');
    return;
  }
  socket.emit('completeTask', task.id);
  closeTaskPanel();
  say('Проверяю выполнение задания...');
}
function showTaskList() {
  lockGameInput(true);
  taskPanel.style.display = 'block';
  taskPanel.innerHTML = '<h2 style="margin:6px">ЗАДАНИЯ ЭКИПАЖА</h2><div id="taskList"></div>';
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
      if (d > 7.5) { say('Подойди ближе к терминалу: ' + task.room); return; }
      openTask(task);
    };
    list.appendChild(b);
  }
  const close = document.createElement('button');
  close.textContent = 'Закрыть';
  close.onclick = closeTaskPanel;
  taskPanel.appendChild(close);
}
function openTask(task) {
  if (myRole === 'impostor') { say('Предатель не выполняет задания'); return; }
  currentTask = task;
  taskPanel.style.display = 'block';
  taskPanel.innerHTML = '<h2>' + (task.name || 'Задание') + '</h2><p style="color:#9bb8cc;margin:8px">' + (task.room || '') + '</p><div id="mini" style="padding:10px;min-height:140px;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px"></div><button id="taskClose">Отмена</button>';
  byId('taskClose').onclick = closeTaskPanel;
  const mini = taskPanel.querySelector('#mini');
  const key = ((task.id || '') + ' ' + (task.name || '')).toLowerCase();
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
        seq.push(i); b.disabled = true;
        if (seq.length === 4) {
          if (seq.every((v, j) => v === j)) done();
          else { say('Неверный порядок'); seq = []; mini.querySelectorAll('button').forEach(x => x.disabled = false); }
        }
      };
      mini.appendChild(b);
    });
  } else if (key.includes('реактор') || key.includes('двигател')) {
    mini.innerHTML = '<p style="width:100%">Активируй клапаны по возрастанию: 1 → 5.</p>';
    let next = 1;
    [3, 1, 5, 2, 4].forEach(n => {
      const b = document.createElement('button');
      b.textContent = String(n);
      b.style.cssText = 'width:62px;height:62px;font-size:22px;border-radius:14px';
      b.onclick = () => {
        if (n === next) { b.className = 'good'; b.disabled = true; next++; if (next === 6) done(); }
        else { next = 1; mini.querySelectorAll('button').forEach(x => { x.className = ''; x.disabled = false; }); say('Неверная последовательность'); }
      };
      mini.appendChild(b);
    });
  } else if (key.includes('мед') || key.includes('med')) {
    mini.innerHTML = '<p style="width:100%">Идёт сканирование...</p><div style="width:100%;height:22px;background:#16364b;border-radius:11px;overflow:hidden"><div id="scanBar" style="height:100%;width:0;background:#4fe0b0;transition:width .1s"></div></div>';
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
    b.onpointerdown = () => {
      let hold = 0;
      cardTimer = setInterval(() => {
        hold += 4; b.textContent = 'ПРОВЕСТИ КАРТУ ' + Math.min(100, hold) + '%';
        if (hold >= 100) { clearInterval(cardTimer); cardTimer = null; done(); }
      }, 60);
    };
    const cancel = () => { if (cardTimer) { clearInterval(cardTimer); cardTimer = null; } b.textContent = 'ПРОВЕСТИ КАРТУ'; };
    b.onpointerup = cancel; b.onpointerleave = cancel; b.onpointercancel = cancel;
  } else if (key.includes('припас') || key.includes('склад') || key.includes('cargo')) {
    mini.innerHTML = '<p style="width:100%">Нажми на подсвеченный ящик. 6 ящиков.</p>';
    const cells = [], order = [4, 1, 5, 0, 3, 2], clicked = [];
    const highlight = idx => cells.forEach((c, i) => { c.style.borderColor = i === idx ? '#ffd54a' : '#54718c'; c.style.boxShadow = i === idx ? '0 0 12px #ffd54a' : 'none'; });
    for (let i = 0; i < 6; i++) {
      const b = document.createElement('button');
      b.textContent = 'ЯЩИК';
      b.style.cssText = 'width:84px;height:60px;background:#233b4f';
      b.onclick = () => {
        if (i !== order[clicked.length]) { say('Не тот ящик'); return; }
        b.className = 'good'; b.disabled = true; clicked.push(i);
        if (clicked.length === 6) done(); else highlight(order[clicked.length]);
      };
      cells.push(b); mini.appendChild(b);
    }
    highlight(order[0]);
  } else if (key.includes('оруж') || key.includes('weapon')) {
    mini.innerHTML = '<p style="width:100%">Сбей 5 целей.</p>';
    const arena = document.createElement('div');
    arena.style.cssText = 'position:relative;width:260px;height:150px;background:#0d2030;border:1px solid #31516c;border-radius:12px;overflow:hidden';
    const target = document.createElement('button');
    target.textContent = '✕';
    target.style.cssText = 'position:absolute;left:40px;top:40px;width:54px;height:54px;border-radius:50%;background:#d64c54;font-size:22px;transition:left .15s,top .15s';
    arena.appendChild(target); mini.appendChild(arena);
    let hits = 0;
    const move = () => { target.style.left = Math.floor(Math.random() * 190) + 'px'; target.style.top = Math.floor(Math.random() * 85) + 'px'; };
    move();
    target.onclick = () => { hits++; if (hits >= 5) done(); else { move(); say('Попадание ' + hits + '/5'); } };
  } else if (key.includes('навигац') || key.includes('nav')) {
    mini.innerHTML = '<p style="width:100%">Совмести курсор с центром и зафиксируй.</p>';
    const bar = document.createElement('div');
    bar.style.cssText = 'position:relative;width:280px;height:34px;background:#0d2030;border:1px solid #31516c;border-radius:8px;overflow:hidden';
    const center = document.createElement('div');
    center.style.cssText = 'position:absolute;left:138px;top:0;width:4px;height:100%;background:#4fe0b0';
    const marker = document.createElement('div');
    marker.style.cssText = 'position:absolute;top:4px;width:26px;height:26px;border-radius:6px;background:#6dcfff';
    bar.appendChild(center); bar.appendChild(marker); mini.appendChild(bar);
    let pos = Math.random() * 240 + 10;
    const update = () => { marker.style.left = pos + 'px'; };
    update();
    const left = document.createElement('button'); left.textContent = '◀';
    const right = document.createElement('button'); right.textContent = '▶';
    const lock = document.createElement('button'); lock.textContent = 'ЗАФИКСИРОВАТЬ'; lock.className = 'good';
    left.onclick = () => { pos = Math.max(0, pos - 18); update(); };
    right.onclick = () => { pos = Math.min(254, pos + 18); update(); };
    lock.onclick = () => { if (Math.abs(pos - 126) <= 16) done(); else say('Курс не совпал'); };
    mini.appendChild(left); mini.appendChild(right); mini.appendChild(lock);
  } else if (key.includes('связ') || key.includes('comm')) {
    mini.innerHTML = '<p style="width:100%">Запомни порядок вспышек и повтори.</p>';
    const colors = ['#d64c54', '#327ec1', '#d2b63f', '#3ca879'];
    const btns = [], seqTarget = [0, 1, 2, 3].map(() => Math.floor(Math.random() * 4));
    let seq = [];
    for (let i = 0; i < 4; i++) {
      const b = document.createElement('button');
      b.style.cssText = 'width:58px;height:58px;border-radius:12px;background:#233b4f';
      b.onclick = () => {
        if (seq.length < seqTarget.length && i === seqTarget[seq.length]) {
          seq.push(i); b.style.background = colors[i];
          if (seq.length === seqTarget.length) done();
        } else { say('Сигнал неверный'); seq = []; btns.forEach(x => x.style.background = '#233b4f'); }
      };
      btns.push(b); mini.appendChild(b);
    }
    let step = 0;
    const flash = () => {
      if (step >= seqTarget.length || currentTask !== task) return;
      const idx = seqTarget[step];
      btns[idx].style.background = colors[idx];
      cardTimer = setTimeout(() => {
        btns[idx].style.background = '#233b4f'; step++;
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
      b.onclick = () => { if (b.classList.contains('good')) return; b.classList.add('good'); on++; if (on >= 3) done(); };
      mini.appendChild(b);
    }
  } else {
    mini.innerHTML = '<p style="width:100%">Активируй все элементы системы.</p>';
    let count = 0;
    for (let i = 0; i < 6; i++) {
      const b = document.createElement('button');
      b.textContent = '●';
      b.style.cssText = 'width:56px;height:56px;margin:4px;border-radius:14px';
      b.onclick = () => { if (b.disabled) return; b.disabled = true; b.className = 'good'; count++; if (count === 6) done(); };
      mini.appendChild(b);
    }
  }
}
function showSabotage() {
  if (myRole !== 'impostor') return;
  lockGameInput(true);
  taskPanel.style.display = 'block';
  taskPanel.innerHTML = '<h2>САБОТАЖ</h2><p>Выбери систему</p><div id="sabList" style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center"></div>';
  const list = byId('sabList');
  for (const [type, label] of [['reactor', 'Реактор'], ['lights', 'Электрика'], ['oxygen', 'Кислород'], ['communications', 'Связь']]) {
    const b = document.createElement('button');
    b.className = 'danger'; b.textContent = label;
    b.onclick = () => { socket.emit('sabotage', type); closeTaskPanel(); };
    list.appendChild(b);
  }
  const close = document.createElement('button');
  close.textContent = 'Закрыть'; close.onclick = closeTaskPanel;
  taskPanel.appendChild(close);
}

/* ===== СОБРАНИЕ ===== */
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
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
function showMeeting() {
  meetingChat = [];
  meetingPanel.style.display = 'block';
  const players = ((gameState && gameState.players) || roomPlayers).filter(p => p.alive !== false && p.id !== myId);
  meetingPanel.innerHTML =
    '<div style="display:flex;gap:12px;min-height:250px">' +
    '<div style="flex:1;display:flex;flex-direction:column;min-width:0">' +
    '<h2 style="margin:0 0 8px">СОБРАНИЕ</h2>' +
    '<div id="meetingChat" style="flex:1;min-height:110px;overflow:auto;background:#0d2030;border:1px solid #31516c;border-radius:10px;padding:8px;text-align:left;font-size:12px"></div>' +
    '<div style="display:flex;gap:6px;margin-top:8px"><input id="chatInput" maxlength="120" placeholder="Сообщение..." style="flex:1;margin:0;padding:9px"><button id="chatSend" class="action">Отправить</button></div></div>' +
    '<div style="flex:1;display:flex;flex-direction:column;min-width:0"><div style="color:#9bb8cc;margin-bottom:6px">Голосование</div><div id="voteList" style="flex:1;overflow:auto"></div></div></div>';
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
  const send = () => { const t = input && input.value.trim(); if (!t || !socket) return; socket.emit('meetingMessage', t); input.value = ''; };
  const sb = byId('chatSend'); if (sb) sb.onclick = send;
  if (input) input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); send(); } };
}

/* ===== КОНЕЦ МАТЧА ===== */
function endMatch(data) {
  matchStarted = false;
  hud.style.display = 'none';
  try { closeTaskPanel(); } catch (e) {}
  meetingPanel.style.display = 'none';
  lobbyPanel.style.display = 'none';
  fullMapOverlay.style.display = 'none'; fullMapOpen = false;
  const winner = data && data.winner === 'crew' ? 'ПОБЕДА ЭКИПАЖА' : 'ПОБЕДА ПРЕДАТЕЛЕЙ';
  const panel = $('div', 'position:fixed;inset:0;z-index:40;background:#030b13ed;display:flex;align-items:center;justify-content:center;padding:20px');
  panel.innerHTML = '<div class="panel" style="width:min(420px,95vw);text-align:center"><h1 style="color:#67d8ff">' + winner + '</h1><p style="margin:15px 0;color:#c5d8e6">' + ((data && data.reason) || 'Матч завершён') + '</p><button id="returnMenu" class="good" style="width:100%">ВЕРНУТЬСЯ В МЕНЮ</button></div>';
  byId('returnMenu').onclick = () => { panel.remove(); resetAll(); };
}

/* ===== УПРАВЛЕНИЕ (кнопки) ===== */
function reportNearbyBody() {
  const b = nearestBody();
  if (b && b.distance < 2.8) socket.emit('reportBody', b.id); else say('Рядом нет тела');
}
function fixSabotageAttempt() {
  if (!gameState || !gameState.sabotage) return;
  const info = SABOTAGE_INFO[gameState.sabotage.type];
  if (!info) return;
  if (Math.hypot(player.position.x - info.x, player.position.z - info.z) > 4.5) { say('Подойди к месту саботажа: ' + info.loc); return; }
  socket.emit('fixSabotage', gameState.sabotage.type);
}
function killAttempt() {
  if (Date.now() < killReadyAt) { say('Перезарядка: ' + Math.ceil((killReadyAt - Date.now()) / 1000) + 'с'); return; }
  const t = nearestPlayer();
  if (!t || t.distance > 3.0) { say('Рядом нет цели'); return; }
  socket.emit('eliminatePlayer', t.id);
}
function nearbyAction() {
  if (myRole === 'impostor') {
    const body = nearestBody();
    if (body && body.distance < 2.8) { socket.emit('reportBody', body.id); return; }
    const t = nearestPlayer();
    if (t && t.distance < 3.0) { killAttempt(); return; }
    if (gameState && gameState.sabotage) { fixSabotageAttempt(); return; }
    say('Подойди к игроку или телу');
    return;
  }
  let best = null;
  for (const t of assignedTasks) {
    if (t.done || !Number.isFinite(Number(t.x))) continue;
    const d = distance(player.position, worldPosition(t.x, t.y));
    if (d < 7.5 && (!best || d < best.d)) best = { task: t, d };
  }
  if (best) { openTask(best.task); return; }
  const body = nearestBody();
  if (body && body.distance < 2.8) { socket.emit('reportBody', body.id); return; }
  if (gameState && gameState.sabotage) {
    const info = SABOTAGE_INFO[gameState.sabotage.type];
    if (info && Math.hypot(player.position.x - info.x, player.position.z - info.z) < 4.5) { socket.emit('fixSabotage', gameState.sabotage.type); return; }
  }
  say('Рядом нет доступного действия');
}
function refreshControls() {
  const controls = byId('controls');
  const menuWasOpen = controls.classList.contains('open');
  controls.innerHTML = '';
  const menuToggle = byId('hudMenuToggle');
  if (menuToggle) menuToggle.textContent = menuWasOpen ? '✕ ЗАКРЫТЬ' : '☰ ДЕЙСТВИЯ';
  if (!matchStarted) return;
  button('Задания', showTaskList);
  button('Действие', nearbyAction, 'action');
  button('Репорт', reportNearbyBody);
  button('Собрание', () => {
    if (Math.hypot(player.position.x, player.position.z + 27) > 4.5) { say('Собрание только за столом в Кафетерии'); return; }
    socket.emit('callMeeting');
  }, 'action');
  if (myRole === 'impostor') {
    button('Саботаж', showSabotage, 'danger');
    if (ventId) {
      button('Выйти из люка', () => socket.emit('leaveVent'), 'good');
      button('Сменить люк', () => socket.emit('useVent', ventId));
    } else {
      button('Люк', () => {
        const v = nearestVentInfo();
        if (v && v.distance < 3.4) socket.emit('useVent', v.id);
        else say('Подойди к люку (зелёная решётка)');
      });
    }
  }
  if (gameState && gameState.sabotage) {
    const fb = document.createElement('button');
    fb.id = 'btnFix'; fb.className = 'good'; fb.textContent = 'Устранить';
    fb.onclick = fixSabotageAttempt;
    controls.appendChild(fb);
  }
  button('Выйти', resetAll, 'danger');
  controls.classList.toggle('open', menuWasOpen);
}
byId('hudMenuToggle').onclick = () => {
  const panel = byId('controls');
  const open = !panel.classList.contains('open');
  panel.classList.toggle('open', open);
  byId('hudMenuToggle').textContent = open ? '✕ ЗАКРЫТЬ' : '☰ ДЕЙСТВИЯ';
};
byId('jumpBtn').onclick = doJump;
byId('actionBtn').onclick = nearbyAction;

/* ===== ВВОД ===== */
const stick = byId('stick'), knob = byId('knob');
let joyPointer = null;
function setJoystick(e) {
  const rect = stick.getBoundingClientRect();
  const dx = e.clientX - (rect.left + rect.width / 2);
  const dy = e.clientY - (rect.top + rect.height / 2);
  const len = Math.hypot(dx, dy), max = 36;
  const sc = Math.min(1, max / (len || 1));
  joystick.x = dx * sc / max;
  joystick.y = dy * sc / max;
  knob.style.transform = 'translate(' + (joystick.x * max) + 'px,' + (joystick.y * max) + 'px)';
}
stick.addEventListener('pointerdown', e => { joyPointer = e.pointerId; stick.setPointerCapture(e.pointerId); setJoystick(e); });
stick.addEventListener('pointermove', e => { if (e.pointerId === joyPointer) setJoystick(e); });
const stopJoy = e => { if (e.pointerId === joyPointer) { joyPointer = null; joystick.x = 0; joystick.y = 0; knob.style.transform = 'translate(0px,0px)'; } };
stick.addEventListener('pointerup', stopJoy);
stick.addEventListener('pointercancel', stopJoy);

addEventListener('keydown', e => keys[e.key.toLowerCase()] = true);
addEventListener('keyup', e => keys[e.key.toLowerCase()] = false);

let cameraDrag = null;
const pointers = new Map();
let pinchDist = 0;
renderer.domElement.addEventListener('pointerdown', e => {
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) cameraDrag = { x: e.clientX, y: e.clientY };
  else if (pointers.size === 2) {
    cameraDrag = null;
    const pts = [...pointers.values()];
    pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }
});
renderer.domElement.addEventListener('pointermove', e => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const pts = [...pointers.values()];
    const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (pinchDist > 0) cameraDistance = THREE.MathUtils.clamp(cameraDistance - (d - pinchDist) * 0.02, 5.0, 13.5);
    pinchDist = d;
    return;
  }
  if (cameraDrag) {
    const dx = e.clientX - cameraDrag.x, dy = e.clientY - cameraDrag.y;
    cameraDrag.x = e.clientX; cameraDrag.y = e.clientY;
    cameraYaw -= dx * 0.008;
    cameraPitch = THREE.MathUtils.clamp(cameraPitch + dy * 0.005, 0.42, 1.05);
  }
});
const relPtr = e => { pointers.delete(e.pointerId); if (pointers.size < 2) pinchDist = 0; if (pointers.size === 0) cameraDrag = null; };
renderer.domElement.addEventListener('pointerup', relPtr);
renderer.domElement.addEventListener('pointercancel', relPtr);
renderer.domElement.addEventListener('wheel', e => { cameraDistance = THREE.MathUtils.clamp(cameraDistance + e.deltaY * .015, 5.0, 13.5); }, { passive: true });
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

/* ===== МИНИКАРТА ===== */
function drawMapTo(ctx, W, H, local) {
  if (!ctx) return;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#05121c';
  ctx.fillRect(0, 0, W, H);
  const minX = -45, maxX = 31, minZ = -34, maxZ = 29;
  const px = player.position.x, pz = player.position.z;
  const localScale = 3.15;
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
    ctx.strokeStyle = '#2e6078'; ctx.lineWidth = 1;
    ctx.strokeRect(rx, rz, rw, rd);
  }
  for (const r of ROOM_DEFS) {
    const rx = tx(r.x - r.w / 2), rz = tz(r.z - r.d / 2), rw = r.w * scale, rd = r.d * scale;
    if (local && (rx > W || rz > H || rx + rw < 0 || rz + rd < 0)) continue;
    const col = '#' + new THREE.Color(r.accent).offsetHSL(0, .12, .16).getHex().toString(16).padStart(6, '0');
    ctx.fillStyle = col;
    ctx.fillRect(rx, rz, rw, rd);
    ctx.strokeStyle = '#7cc9e4'; ctx.lineWidth = local ? 1.2 : 1.6;
    ctx.strokeRect(rx, rz, rw, rd);
    if (!local) {
      ctx.fillStyle = '#e8f6ff'; ctx.font = 'bold 10px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(r.name, rx + rw / 2, rz + rd / 2);
    } else {
      const cx = rx + rw / 2, cy = rz + rd / 2;
      if (cx > 8 && cx < W - 8 && cy > 8 && cy < H - 8 && rw > 18 && rd > 12) {
        const shortName = ({'КАФЕТЕРИЙ':'КАФЕ','МЕДБЛОК':'МЕД','БЕЗОПАСНОСТЬ':'БЕЗОП.','РЕАКТОР':'РЕАКТОР','ЭЛЕКТРИКА':'ЭЛЕКТР.','НИЖНИЙ ДВИГАТЕЛЬ':'ДВИГ.','ВЕРХНИЙ ДВИГАТЕЛЬ':'ДВИГ.','СКЛАД':'СКЛАД','НАВИГАЦИЯ':'НАВИГ.','ОРУЖЕЙНАЯ':'ОРУЖ.','АДМИНИСТРАЦИЯ':'АДМИН','ЩИТЫ':'ЩИТЫ','СВЯЗЬ':'СВЯЗЬ','O2':'O2'})[r.name] || r.name.slice(0,6);
        ctx.font = 'bold 7px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 2.4; ctx.strokeStyle = '#07121b'; ctx.strokeText(shortName,cx,cy);
        ctx.fillStyle = '#f2fbff'; ctx.fillText(shortName,cx,cy);
      }
    }
  }
  const cur = ROOM_DEFS.find(r => r.name === currentRoomName());
  if (cur) {
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = local ? 1.5 : 2.5;
    ctx.strokeRect(tx(cur.x - cur.w / 2), tz(cur.z - cur.d / 2), cur.w * scale, cur.d * scale);
  }
  const pulse = (Date.now() % 800) < 400;
  for (const t of assignedTasks) {
    if (t.done || !Number.isFinite(Number(t.x))) continue;
    const mx = tx(Number(t.x)), mz = tz(Number(t.y));
    if (local && (mx < 0 || mx > W || mz < 0 || mz > H)) continue;
    ctx.fillStyle = pulse ? '#fff27a' : '#ffab00';
    ctx.beginPath(); ctx.arc(mx, mz, (local ? 2.8 : 4.2) + (pulse ? 1.2 : 0), 0, Math.PI * 2); ctx.fill();
    if (pulse) { ctx.strokeStyle = '#fff9c4'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(mx, mz, local ? 4.6 : 7, 0, Math.PI * 2); ctx.stroke(); }
  }
  if (myRole === 'impostor') {
    for (const v of VENTS) {
      const vx = tx(v.x), vz = tz(v.y);
      if (local && (vx < 0 || vx > W || vz < 0 || vz > H)) continue;
      ctx.fillStyle = '#49f0ad';
      ctx.fillRect(vx - (local ? 2 : 3), vz - (local ? 2 : 3), local ? 4 : 6, local ? 4 : 6);
    }
  }
  if (gameState && gameState.sabotage && SABOTAGE_INFO[gameState.sabotage.type] && pulse) {
    const si = SABOTAGE_INFO[gameState.sabotage.type];
    ctx.fillStyle = '#ff4d4d';
    ctx.beginPath(); ctx.arc(tx(si.x), tz(si.z), local ? 3.4 : 5, 0, Math.PI * 2); ctx.fill();
  }
  if (gameState && gameState.bodies) {
    for (const b of gameState.bodies) {
      const bx = tx(Number(b.x)), bz = tz(Number(b.y !== undefined ? b.y : b.z));
      if (!Number.isFinite(bx) || !Number.isFinite(bz)) continue;
      if (local && (bx < 0 || bx > W || bz < 0 || bz > H)) continue;
      ctx.strokeStyle = '#ff5b6e'; ctx.lineWidth = local ? 2 : 3;
      const rr = local ? 3 : 5;
      ctx.beginPath(); ctx.moveTo(bx - rr, bz - rr); ctx.lineTo(bx + rr, bz + rr); ctx.moveTo(bx + rr, bz - rr); ctx.lineTo(bx - rr, bz + rr); ctx.stroke();
    }
  }
  remotePlayers.forEach((r, id) => {
    const m = r && r.mesh;
    if (!m || !m.visible) return;
    const cx = tx(m.position.x), cy = tz(m.position.z);
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;
    if (local && (cx < 0 || cx > W || cy < 0 || cy > H)) return;
    const info = roomPlayers.find(q => q.id === id);
    ctx.fillStyle = info && Number.isFinite(Number(info.color)) ? '#' + Number(info.color).toString(16).padStart(6, '0') : '#fff';
    ctx.beginPath(); ctx.arc(cx, cy, local ? 2.8 : 4.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#02121c'; ctx.lineWidth = 1; ctx.stroke();
  });
  const cx = tx(px), cy = tz(pz);
  const yaw = player.rotation.y;
  const as = local ? 7 : 10;
  const fx = Math.sin(yaw) * as, fz = Math.cos(yaw) * as;
  const pxo = -fz * .45, pzo = fx * .45;
  ctx.fillStyle = '#020b13'; ctx.beginPath(); ctx.arc(cx, cy, local ? 7.2 : 10.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7ef0ff';
  ctx.beginPath(); ctx.moveTo(cx + fx, cy + fz); ctx.lineTo(cx - fx * .55 + pxo, cy - fz * .55 + pzo); ctx.lineTo(cx - fx * .55 - pxo, cy - fz * .55 - pzo); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.8; ctx.stroke();
}
function drawMinimap() { const ctx = miniCanvas.getContext('2d'); if (ctx) drawMapTo(ctx, miniCanvas.width, miniCanvas.height, true); }
function drawFullMap() { const ctx = fullMapCanvas.getContext('2d'); if (ctx) drawMapTo(ctx, fullMapCanvas.width, fullMapCanvas.height, false); }

/* ===== ДИНАМИЧЕСКИЙ HUD ===== */
function updateHudDynamic() {
  const now = Date.now();
  if (now - lastHudTick < 150) return;
  lastHudTick = now;
  const loc = byId('locInfo'); if (loc) loc.textContent = 'ЛОКАЦИЯ: ' + currentRoomName();
  let nearTask = null;
  for (const t of assignedTasks) {
    if (t.done || !Number.isFinite(Number(t.x))) continue;
    if (distance(player.position, worldPosition(t.x, t.y)) < 7.5) { nearTask = t; break; }
  }
  const hint = byId('taskHint');
  if (hint) {
    if (nearTask && myRole === 'crew') { hint.style.display = 'block'; hint.textContent = 'Задание рядом: ' + nearTask.name + ' — нажми «Действие»'; }
    else if (myRole === 'impostor' && !ventId) {
      const v = nearestVentInfo();
      if (v && v.distance < 3.2) { hint.style.display = 'block'; hint.textContent = 'Рядом люк — нажми «Люк»'; }
      else hint.style.display = 'none';
    } else hint.style.display = 'none';
  }
  const sb = byId('sabBanner');
  if (sb) {
    if (gameState && gameState.sabotage) {
      const info = SABOTAGE_INFO[gameState.sabotage.type];
      sb.style.display = 'block';
      sb.textContent = '⚠ САБОТАЖ: ' + (info ? info.name + ' — устранить в «' + info.loc + '»' : gameState.sabotage.type);
    } else sb.style.display = 'none';
  }
  const jb = byId('jumpBtn');
  const activePlay = matchStarted && player.visible && taskPanel.style.display !== 'block' && meetingPanel.style.display !== 'block';
  if (jb) jb.style.display = activePlay ? 'block' : 'none';
  const ab = byId('actionBtn');
  if (ab) ab.style.display = activePlay ? 'block' : 'none';
  const kb = byId('killBtn');
  if (kb) {
    const show = myRole === 'impostor' && matchStarted && player.visible && taskPanel.style.display !== 'block' && meetingPanel.style.display !== 'block';
    if (show) {
      const t = nearestPlayer();
      if (t && t.distance < 3.0) {
        kb.style.display = 'block';
        const rem = Math.max(0, killReadyAt - now);
        if (rem > 0) { kb.disabled = true; kb.textContent = Math.ceil(rem / 1000) + 'с'; }
        else { kb.disabled = false; kb.textContent = 'УБИТЬ'; }
      } else kb.style.display = 'none';
    } else kb.style.display = 'none';
  }
}
byId('killBtn').onclick = killAttempt;

/* ===== ГЛАВНЫЙ ЦИКЛ ===== */
function animate() {
  requestAnimationFrame(animate);
  if (isJumping) { jumpVel -= 0.02; jumpY += jumpVel; if (jumpY <= 0) { jumpY = 0; jumpVel = 0; isJumping = false; } }
  player.position.y = jumpY;

  const forward = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0) - joystick.y;
  const side = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) + joystick.x;
  let moved = false;
  if (matchStarted && player.visible && !ventId && taskPanel.style.display !== 'block' && meetingPanel.style.display !== 'block' && (forward || side)) {
    const len = Math.hypot(forward, side) || 1;
    const f = forward / len, s = side / len;
    const dx = (s * Math.cos(cameraYaw) - f * Math.sin(cameraYaw)) * .135;
    const dz = (-s * Math.sin(cameraYaw) - f * Math.cos(cameraYaw)) * .135;
    const nx = player.position.x + dx, nz = player.position.z + dz;
    if (!blocked(nx, player.position.z)) { player.position.x = nx; moved = true; }
    if (!blocked(player.position.x, nz)) { player.position.z = nz; moved = true; }
    player.rotation.y = Math.atan2(dx, dz);
  }
  const localName = ((byId('playerName') && byId('playerName').value) || '').trim();
  if (localName && player.userData.name !== localName) setCharacterName(player, localName);
  animateCharacter(player, moved);

  remotePlayers.forEach((r, id) => {
    const m = r && r.mesh;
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

  if (socket && socket.connected && matchStarted && Date.now() - lastMove > 70) {
    lastMove = Date.now();
    socket.emit('move', serverPosition());
  }

  const target = new THREE.Vector3(player.position.x, 1.02 + jumpY * .6, player.position.z);
  const desired = Math.cos(cameraPitch) * cameraDistance;
  const dirX = Math.sin(cameraYaw), dirZ = Math.cos(cameraYaw);
  const desiredY = Math.min(3.92, target.y + Math.tan(cameraPitch) * desired);
  const wanted = new THREE.Vector3(target.x + dirX * desired, desiredY, target.z + dirZ * desired);
  const rayDirection = wanted.clone().sub(target);
  const rayLength = rayDirection.length();
  rayDirection.normalize();
  cameraRaycaster.set(target, rayDirection);
  cameraRaycaster.far = rayLength;
  const hits = cameraRaycaster.intersectObjects(cameraBlockMeshes, false);
  let allowed = rayLength;
  if (hits.length) allowed = Math.max(.22, hits[0].distance - .48);
  // Raycaster distances are measured along the full 3D ray, not only on the XZ plane.
  let dist = Math.min(rayLength, allowed);
  for (let step = .35; step < dist; step += .35) {
    const horizontalStep = rayLength > 0 ? step * desired / rayLength : 0;
    if (cameraBlocked(target.x + dirX * horizontalStep, target.z + dirZ * horizontalStep)) {
      dist = Math.max(.22, step - .48);
      break;
    }
  }
  const cameraGoal = target.clone().addScaledVector(rayDirection, dist);
  cameraGoal.y = Math.min(3.92, cameraGoal.y);
  camera.position.lerp(cameraGoal, .42);
  camera.lookAt(target);

  if (matchStarted) {
    updateHudDynamic();
    const mapNow = performance.now();
    if (mapNow - lastMapDraw >= 140) { lastMapDraw = mapNow; drawMinimap(); }
    if (fullMapOpen && mapNow - lastFullMapDraw >= 220) { lastFullMapDraw = mapNow; drawFullMap(); }
  }
  updateShipPack(performance.now() * 0.001);
  renderer.render(scene, camera);
}
animate();
