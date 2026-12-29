// Space Mystery — tiled, room-specific PBR-style procedural surfaces.
export function createShipSurfaces(THREE) {
  const cache = new Map();
  const hex = n => '#' + Number(n).toString(16).padStart(6, '0');
  function make(kind, accent = 0x426078, room = 'corridor') {
    const key = kind + ':' + accent + ':' + room;
    if (cache.has(key)) return cache.get(key);
    const c = document.createElement('canvas');
    c.width = c.height = 1024;
    const g = c.getContext('2d');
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
    let seed = (accent ^ (kind.length * 7919)) >>> 0;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    g.globalAlpha = .12;
    for (let i = 0; i < 1800; i++) {
      const x = rand() * 1024, y = rand() * 1024;
      g.fillStyle = rand() > .5 ? '#d9e8ef' : '#020a10';
      g.fillRect(x, y, 1 + rand() * 18, 1);
    }
    g.globalAlpha = 1;
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 8;
    map.generateMipmaps = true;
    const mat = new THREE.MeshStandardMaterial({
      map, color: 0xffffff,
      metalness: kind === 'floor' ? .68 : .74,
      roughness: kind === 'ceiling' ? .62 : .43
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
