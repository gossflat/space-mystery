// Space Mystery — tiled, room-specific PBR-style procedural surfaces.
export function createShipSurfaces(THREE) {
  const cache = new Map();
  const hex = n => '#' + Number(n).toString(16).padStart(6, '0');
  function make(kind, accent = 0x426078, room = 'corridor') {
    const key = kind + ':' + accent + ':' + room;
    if (cache.has(key)) return cache.get(key);
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    // Keep authoring coordinates at 1024 while storing compact 512px GPU textures.
    g.scale(.5, .5);
    const base = new THREE.Color(accent);
    const tint = '#' + base.getHexString();
    const dark = '#' + base.clone().multiplyScalar(.34).getHexString();
    const mid = '#' + base.clone().multiplyScalar(.72).getHexString();
    const light = '#' + base.clone().lerp(new THREE.Color(0xc5d8e4), .48).getHexString();
    g.fillStyle = kind === 'ceiling' ? '#111f2c' : dark;
    g.fillRect(0, 0, 1024, 1024);
    // Four large, non-identical structural plates per tile.
    const cells = kind === 'floor' ? 2 : 3;
    const step = 1024 / cells;
    for (let row = 0; row < cells; row++) for (let col = 0; col < cells; col++) {
      const x = col * step + 9, y = row * step + 9, w = step - 18, h = step - 18;
      const grad = g.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, light); grad.addColorStop(.24, mid); grad.addColorStop(1, dark);
      g.fillStyle = grad; g.fillRect(x, y, w, h);
      g.fillStyle = '#07131e'; g.fillRect(x + 10, y + 10, w - 20, h - 20);
      g.fillStyle = tint; g.fillRect(x + 14, y + 14, w - 28, h - 28);
      g.strokeStyle = light; g.lineWidth = 5; g.strokeRect(x + 13, y + 13, w - 26, h - 26);
      g.strokeStyle = '#0a1722'; g.lineWidth = 3; g.strokeRect(x + 24, y + 24, w - 48, h - 48);
      // Recesses, vents and service markings differ by room and panel index.
      const variant = (row * 7 + col * 11 + accent) % 4;
      if (kind === 'floor') {
        g.fillStyle = '#0b1925'; g.fillRect(x + w * .12, y + h * .12, w * .76, 8);
        g.fillStyle = '#8faaba'; g.fillRect(x + w * .12, y + h * .12 + 8, w * .76, 3);
        for (let k = 0; k < 5; k++) {
          g.fillStyle = k % 2 ? '#263c4b' : '#8298a7';
          g.fillRect(x + w * .16 + k * w * .13, y + h * .72, w * .085, h * .12);
        }
        if (variant === 1) {
          g.fillStyle = '#d2a44e'; g.fillRect(x + w * .12, y + h * .88, w * .76, 9);
          g.fillStyle = '#172431';
          for (let k = 0; k < 8; k++) g.fillRect(x + w * (.12 + k * .095), y + h * .88, 18, 9);
        } else {
          g.fillStyle = '#4ab9de'; g.fillRect(x + w * .12, y + h * .88, w * .3, 5);
        }
      } else if (kind === 'wall') {
        g.fillStyle = '#0a1722'; g.fillRect(x + w * .12, y + h * .18, w * .76, h * .32);
        g.fillStyle = '#183043'; g.fillRect(x + w * .14, y + h * .20, w * .72, h * .28);
        g.fillStyle = variant % 2 ? '#48c8eb' : '#75e0bd';
        g.fillRect(x + w * .18, y + h * .25, w * (.2 + variant * .08), 7);
        g.fillStyle = '#0b1824'; g.fillRect(x + w * .12, y + h * .62, w * .76, h * .12);
        for (let k = 0; k < 7; k++) {
          g.fillStyle = k % 2 ? '#6c8493' : '#172b3a';
          g.fillRect(x + w * .16 + k * w * .095, y + h * .64, w * .055, h * .08);
        }
      } else {
        g.fillStyle = '#0a1722'; g.fillRect(x + w * .12, y + h * .12, w * .76, h * .76);
        g.fillStyle = '#22394a'; g.fillRect(x + w * .16, y + h * .16, w * .68, h * .68);
        g.fillStyle = '#a9c5d5'; g.fillRect(x + w * .2, y + h * .2, w * .6, 5);
        g.fillStyle = '#4dbde2'; g.fillRect(x + w * .2, y + h * .28, w * .18, 6);
      }
      // Metal fasteners with dark sockets.
      for (const [bx, by] of [[x+22,y+22],[x+w-22,y+22],[x+22,y+h-22],[x+w-22,y+h-22]]) {
        g.fillStyle = '#08131d'; g.beginPath(); g.arc(bx, by, 10, 0, Math.PI*2); g.fill();
        g.fillStyle = '#b7cbd6'; g.beginPath(); g.arc(bx, by, 5, 0, Math.PI*2); g.fill();
        g.fillStyle = '#263d4d'; g.fillRect(bx-3, by-1, 6, 2);
      }
    }
    // Fine brushed-metal grain, kept subtle to avoid noisy mobile rendering.
    let roomHash = 2166136261;
    for (let i = 0; i < room.length; i++) roomHash = Math.imul(roomHash ^ room.charCodeAt(i), 16777619) >>> 0;
    let seed = (accent ^ (kind.length * 7919) ^ roomHash) >>> 0;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    // Subtle wear, machining marks and service details break the repeated clean-panel look.
    g.save();
    g.globalAlpha = .22;
    for (let i = 0; i < 95; i++) {
      const x = rand() * 1024, y = rand() * 1024;
      const len = 8 + rand() * 54;
      g.strokeStyle = rand() > .52 ? '#d5e4eb' : '#020b13';
      g.lineWidth = .7 + rand() * 1.5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y + (rand() - .5) * 2.8); g.stroke();
    }
    g.globalAlpha = .16;
    for (let y = 70; y < 1024; y += 86) for (let x = 70; x < 1024; x += 86) {
      if (rand() < .38) continue;
      g.fillStyle = '#06111a';
      g.beginPath(); g.arc(x + rand() * 10, y + rand() * 10, 2.4 + rand() * 2.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#a8bdc9';
      g.beginPath(); g.arc(x - 1, y - 1, 1.1, 0, Math.PI * 2); g.fill();
    }
    if (kind === 'floor') {
      g.globalAlpha = .32;
      for (let i = 0; i < 12; i++) {
        const x = rand() * 900, y = rand() * 900;
        g.fillStyle = i % 2 ? '#0a1720' : '#b5c5ce';
        g.fillRect(x, y, 42 + rand() * 90, 2 + rand() * 3);
      }
    }
    g.restore();
    g.globalAlpha = .12;
    for (let i = 0; i < 1800; i++) {
      const x = rand() * 1024, y = rand() * 1024;
      g.fillStyle = rand() > .5 ? '#d9e8ef' : '#020a10';
      g.fillRect(x, y, 1 + rand() * 18, 1);
    }
    g.globalAlpha = 1;
    // Build compact tangent-space normal and roughness maps from the authored panel relief.
    // These are independent linear data maps (not color textures).
    const detail = document.createElement('canvas');
    detail.width = detail.height = 256;
    const dg = detail.getContext('2d', { willReadFrequently: true });
    dg.drawImage(c, 0, 0, 256, 256);
    const pixels = dg.getImageData(0, 0, detailSize, detailSize);
    const src = pixels.data;
    const normalPixels = new Uint8ClampedArray(src.length);
    const roughPixels = new Uint8ClampedArray(src.length);
    const detailSize = 256;
    const heightAt = (x, y) => {
      const i = (Math.max(0, Math.min(detailSize - 1, y)) * detailSize + Math.max(0, Math.min(detailSize - 1, x))) * 4;
      return (src[i] * .2126 + src[i + 1] * .7152 + src[i + 2] * .0722) / 255;
    };
    for (let y = 0; y < detailSize; y++) for (let x = 0; x < detailSize; x++) {
      const i = (y * detailSize + x) * 4;
      const dx = (heightAt(x + 1, y) - heightAt(x - 1, y)) * 1.8;
      const dy = (heightAt(x, y + 1) - heightAt(x, y - 1)) * 1.8;
      let nx = -dx, ny = -dy, nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;
      normalPixels[i] = Math.round((nx * .5 + .5) * 255);
      normalPixels[i + 1] = Math.round((ny * .5 + .5) * 255);
      normalPixels[i + 2] = Math.round((nz * .5 + .5) * 255);
      normalPixels[i + 3] = 255;
      const luminance = (src[i] * .2126 + src[i + 1] * .7152 + src[i + 2] * .0722) / 255;
      const grain = ((x * 17 + y * 31 + accent) % 19) / 19;
      const rough = kind === 'floor' ? .62 : kind === 'ceiling' ? .72 : .54;
      const value = Math.max(0, Math.min(255, Math.round((rough + (grain - .5) * .12 + (luminance - .5) * .08) * 255)));
      roughPixels[i] = roughPixels[i + 1] = roughPixels[i + 2] = value;
      roughPixels[i + 3] = 255;
    }
    const normalCanvas = document.createElement('canvas');
    normalCanvas.width = normalCanvas.height = detailSize;
    normalCanvas.getContext('2d').putImageData(new ImageData(normalPixels, detailSize, detailSize), 0, 0);
    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = roughCanvas.height = detailSize;
    roughCanvas.getContext('2d').putImageData(new ImageData(roughPixels, detailSize, detailSize), 0, 0);
    const map = new THREE.CanvasTexture(c);
    const normalMap = new THREE.CanvasTexture(normalCanvas);
    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    for (const texture of [map, normalMap, roughnessMap]) {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 4;
      texture.generateMipmaps = true;
    }
    const mat = new THREE.MeshStandardMaterial({
      map, normalMap, roughnessMap, color: 0xffffff,
      normalScale: new THREE.Vector2(.42, .42),
      metalness: kind === 'floor' ? .48 : .38,
      roughness: kind === 'ceiling' ? .72 : .56
    });
    mat.userData.tileWorldUV = true;
    cache.set(key, mat);
    return mat;
  }
  return {
    wall: (accent = 0x426078, room = 'corridor') => make('wall', accent, room),
    ceiling: (accent = 0x26394a, room = 'corridor') => make('ceiling', accent, room),
    floor: (accent = 0x30495b, room = 'corridor') => make('floor', accent, room)
  };
}
