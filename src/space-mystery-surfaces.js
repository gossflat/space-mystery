// Procedural ship surface artwork: layered metal, panel seams, bolts and hazard markings.
export function createShipSurfaces(THREE) {
  function makeTexture(kind, tint = '#30495b') {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = tint; g.fillRect(0, 0, 512, 512);
    if (kind === 'wall') {
      for (let y = 0; y < 512; y += 128) {
        for (let x = 0; x < 256; x += 128) {
          const px = x + ((y / 128) % 2) * 64;
          const grad = g.createLinearGradient(px, y, px + 112, y + 112);
          grad.addColorStop(0, '#71899a'); grad.addColorStop(.45, '#3c5669'); grad.addColorStop(1, '#1b2c3b');
          g.fillStyle = grad; g.fillRect(px + 3, y + 3, 106, 106);
          g.strokeStyle = '#9db4c2'; g.lineWidth = 3; g.strokeRect(px + 5, y + 5, 102, 102);
          g.strokeStyle = '#142634'; g.lineWidth = 2; g.strokeRect(px + 11, y + 11, 90, 90);
          g.fillStyle = '#a8c4d2';
          for (const [bx, by] of [[13,13],[96,13],[13,96],[96,96]]) { g.beginPath(); g.arc(px+bx,y+by,3,0,Math.PI*2); g.fill(); }
          g.fillStyle = '#0b1c29'; g.fillRect(px + 18, y + 22, 72, 7);
          g.fillStyle = '#56c9e8'; g.fillRect(px + 18, y + 35, 44, 4);
          g.fillStyle = '#d7a64e'; g.fillRect(px + 18, y + 83, 20, 5);
        }
      }
      g.fillStyle = '#122636'; g.fillRect(0, 0, 512, 9);
      g.fillStyle = '#8edcf0'; g.fillRect(0, 9, 512, 4);
    } else if (kind === 'floor') {
      for (let y = 0; y < 512; y += 128) for (let x = 0; x < 512; x += 128) {
        const grad = g.createLinearGradient(x, y, x + 128, y + 128);
        grad.addColorStop(0, '#60798a'); grad.addColorStop(.5, tint); grad.addColorStop(1, '#142635');
        g.fillStyle = grad; g.fillRect(x + 3, y + 3, 122, 122);
        g.strokeStyle = '#a3bfce'; g.lineWidth = 3; g.strokeRect(x + 5, y + 5, 118, 118);
        g.strokeStyle = '#152b3a'; g.lineWidth = 5; g.strokeRect(x + 13, y + 13, 102, 102);
        g.fillStyle = '#9cb8c6';
        for (const [bx, by] of [[15,15],[112,15],[15,112],[112,112]]) { g.beginPath(); g.arc(x+bx,y+by,3,0,Math.PI*2); g.fill(); }
        g.fillStyle = '#0e202e'; g.fillRect(x + 25, y + 25, 78, 3);
        g.fillStyle = '#6bd6ef'; g.fillRect(x + 25, y + 32, 30, 4);
      }
      g.strokeStyle = '#a5d9e8'; g.lineWidth = 2;
      for (let i = -512; i < 1024; i += 64) { g.beginPath(); g.moveTo(i,0); g.lineTo(i+512,512); g.stroke(); }
    } else {
      g.fillStyle = '#091521'; g.fillRect(0,0,512,512);
      for (let y=0;y<512;y+=64) for(let x=0;x<512;x+=64) {
        g.fillStyle = '#1b3040'; g.fillRect(x+2,y+2,60,60);
        g.strokeStyle = '#426176'; g.lineWidth=2; g.strokeRect(x+4,y+4,56,56);
        g.fillStyle = '#78cce2'; g.fillRect(x+12,y+12,40,3);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  }

  const wallMap = makeTexture('wall');
  const ceilingMap = makeTexture('ceiling');
  const wall = new THREE.MeshStandardMaterial({ map: wallMap, color: 0xffffff, metalness: .58, roughness: .48 });
  const ceiling = new THREE.MeshStandardMaterial({ map: ceilingMap, metalness: .72, roughness: .56 });
  function floor(color) {
    const hex = '#' + Number(color).toString(16).padStart(6,'0');
    return new THREE.MeshStandardMaterial({ map: makeTexture('floor', hex), color: 0xffffff, metalness: .48, roughness: .58 });
  }
  return { wall, ceiling, floor };
}
