// Space Mystery — Full Map 3D Resource Pack
// Procedural, mobile-friendly room assets. Uses the existing Three.js scene and collision helper.
export function installFullMapPack({ THREE, scene, box, material, ROOM_DEFS }) {
  const glow = (color, intensity = 1.4) => new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: intensity, metalness: 0.35, roughness: 0.3
  });
  const metal = material(0x263b4d, 0.34, 0.78);
  const dark = material(0x101d29, 0.72, 0.38);
  const white = material(0xb8cbd5, 0.52, 0.28);
  const cyan = glow(0x39c8ed, 1.6);
  const green = glow(0x43e0ae, 1.5);
  const amber = glow(0xffb84d, 1.4);
  const red = glow(0xf05262, 1.6);
  const violet = glow(0x9b7aff, 1.5);

  function panel(x, y, z, w, h, d, accent = cyan) {
    box(x, y, z, w, h, d, dark);
    box(x, y + h * 0.18, z - d * 0.51, w * 0.78, h * 0.12, 0.035, accent);
    for (let i = -1; i <= 1; i++) box(x + i * w * 0.34, y - h * 0.28, z - d * 0.52, 0.07, 0.09, 0.035, amber);
  }
  function consoleDesk(x, z, w, accent = cyan, depth = 1.05) {
    box(x, 0.52, z, w, 0.22, depth, metal, true, w * 0.9, depth * 0.8);
    box(x, 0.68, z - depth * 0.25, w * 0.82, 0.1, depth * 0.38, dark);
    box(x, 0.79, z - depth * 0.28, w * 0.7, 0.025, depth * 0.24, accent);
    for (let i = -1; i <= 1; i++) box(x + i * w * 0.29, 0.88, z - depth * 0.28, 0.16, 0.035, 0.11, amber);
  }
  function cylinder(x, y, z, radius, height, mat, sides = 16) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, sides), mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; scene.add(m);
    return m;
  }
  function ring(x, y, z, radius, tube, mat, horizontal = true) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 28), mat);
    if (horizontal) m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z); scene.add(m); return m;
  }
  function wallConsole(r, side, accent) {
    const x = side === 'W' ? r.x - r.w / 2 + 0.35 : r.x + r.w / 2 - 0.35;
    const z = r.z - r.d / 2 + 1.1;
    panel(x, 2.0, z, 0.16, 1.25, 1.8, accent);
  }
  function ceiling(r, accent) {
    const y = 4.12;
    box(r.x, y, r.z, r.w - 0.9, 0.12, 0.16, metal);
    box(r.x, y - 0.08, r.z, r.w - 1.2, 0.035, 0.055, accent);
    if (r.d > 8) {
      box(r.x - r.w * 0.28, y, r.z, 0.12, 0.12, r.d - 1.0, metal);
      box(r.x + r.w * 0.28, y, r.z, 0.12, 0.12, r.d - 1.0, metal);
    }
  }

  for (const r of ROOM_DEFS) {
    const n = r.name.toLowerCase();
    let accent = cyan;
    if (n.includes('мед')) accent = green;
    else if (n.includes('реактор')) accent = red;
    else if (n.includes('двигател')) accent = amber;
    else if (n.includes('щит')) accent = violet;
    else if (n.includes('электр')) accent = amber;
    ceiling(r, accent);

    // Recessed-looking wall equipment and illuminated wall rails.
    const zN = r.z - r.d / 2 + 0.24, zS = r.z + r.d / 2 - 0.24;
    box(r.x, 2.55, zN, Math.max(1.8, r.w - 1.2), 0.08, 0.12, metal);
    box(r.x, 2.55, zN - 0.07, Math.max(1.5, r.w - 1.8), 0.035, 0.035, accent);
    box(r.x, 2.55, zS, Math.max(1.8, r.w - 1.2), 0.08, 0.12, metal);
    box(r.x, 2.55, zS + 0.07, Math.max(1.5, r.w - 1.8), 0.035, 0.035, accent);

    if (n.includes('кафетер')) {
      // Central serving island, four dining pods, benches and food trays.
      consoleDesk(r.x, r.z - 0.3, 4.6, amber, 1.7);
      for (const [dx, dz] of [[-6,-3.6],[6,-3.6],[-6,3.6],[6,3.6]]) {
        box(r.x+dx,0.62,r.z+dz,2.7,0.18,1.35,white,true,2.5,1.15);
        for (const sx of [-0.8,0.8]) cylinder(r.x+dx+sx,0.3,r.z+dz,0.12,0.55,metal,10);
        box(r.x+dx,0.76,r.z+dz,0.55,0.035,0.38,glow(0x72d9ff,0.8));
      }
      cylinder(r.x,1.0,r.z+2.2,0.32,0.16,red);
    } else if (n.includes('мед')) {
      for (const dx of [-2.25,2.25]) {
        box(r.x+dx,0.48,r.z-1.6,1.55,0.22,2.55,white,true,1.35,2.3);
        box(r.x+dx,0.7,r.z-1.6,1.28,0.16,2.05,material(0x9bc7d7));
        box(r.x+dx,1.12,r.z-2.7,1.35,0.95,0.12,metal);
        box(r.x+dx,1.25,r.z-2.78,0.9,0.32,0.035,green);
        cylinder(r.x+dx,1.55,r.z-2.7,0.16,0.12,white);
      }
      panel(r.x-3.85,1.9,r.z+1.6,0.18,1.45,1.6,green);
      box(r.x,0.04,r.z+2.4,1.6,0.07,1.1,green);
    } else if (n.includes('реактор')) {
      cylinder(r.x,1.55,r.z,1.15,2.8,metal,20);
      cylinder(r.x,1.55,r.z,0.72,2.45,glow(0xff485c,1.9),20);
      for (let i=0;i<8;i++) {
        const a=i*Math.PI/4, px=r.x+Math.cos(a)*1.65, pz=r.z+Math.sin(a)*1.65;
        cylinder(px,1.2,pz,0.16,2.0,amber,10);
        box(px,2.25,pz,0.34,0.1,0.34,red);
      }
      ring(r.x,0.25,r.z,2.15,0.12,red);
      for (const dx of [-3.6,3.6]) panel(r.x+dx,1.8,r.z-3.2,1.3,1.5,0.25,red);
    } else if (n.includes('безопасн')) {
      // Keep the north doorway and its approach completely clear.
      consoleDesk(r.x,r.z+2.45,4.2,cyan,1.0);
      panel(r.x-3.25,1.85,r.z+1.9,0.22,1.3,1.4,green);
      panel(r.x+3.25,1.85,r.z+1.9,0.22,1.3,1.4,red);
      box(r.x,1.18,r.z-2.55,3.8,0.035,0.06,cyan);
    } else if (n.includes('админ')) {
      consoleDesk(r.x,r.z-2.25,4.8,cyan,1.1);
      for (const dx of [-2.6,0,2.6]) panel(r.x+dx,1.9,r.z+2.7,1.15,1.45,0.22,dx===0?green:cyan);
      cylinder(r.x,0.2,r.z+0.3,1.15,0.12,metal,24);
    } else if (n.includes('двигател')) {
      const zoff=n.includes('верхн')?-3.2:3.2;
      for (const dx of [-2.65,2.65]) {
        const eng=cylinder(r.x+dx,1.05,r.z+zoff,0.72,2.4,metal,18);
        eng.rotation.z=Math.PI/2;
        cylinder(r.x+dx,1.05,r.z+zoff,0.48,2.42,amber,18).rotation.z=Math.PI/2;
        ring(r.x+dx,1.05,r.z+zoff,0.86,0.1,cyan,false);
      }
      panel(r.x,1.65,r.z,0.2,1.5,2.1,amber);
    } else if (n.includes('электр')) {
      for (let i=0;i<4;i++) {
        const px=r.x-3.6+i*2.4;
        box(px,1.3,r.z+3.35,1.65,2.25,0.5,metal,true,1.45,0.42);
        panel(px,1.55,r.z+3.05,1.15,0.62,0.06,i%2?green:amber);
        for(let k=0;k<3;k++) box(px-0.42+k*0.42,0.45,r.z+3.02,0.13,0.12,0.07,cyan);
      }
      box(r.x,0.08,r.z,5.8,0.035,0.16,amber);
    } else if (n.includes('склад')) {
      for (const [dx,dz] of [[-5,-4.2],[5,-4.2],[-5,4.2],[5,4.2]]) {
        box(r.x+dx,0.68,r.z+dz,1.45,1.35,1.45,material(0x705638),true,1.3,1.3);
        for(let k=-1;k<=1;k++) box(r.x+dx+k*0.42,0.7,r.z+dz-0.74,0.07,1.28,0.07,amber);
      }
      consoleDesk(r.x,r.z,2.6,green,1.0);
    } else if (n.includes('оруж')) {
      for (const dx of [-3,0,3]) {
        box(r.x+dx,1.25,r.z-3.35,1.6,2.1,0.42,metal,true,1.4,0.35);
        for(let k=0;k<3;k++) box(r.x+dx-0.42+k*0.42,1.3,r.z-3.59,0.18,0.75,0.08,amber);
      }
      consoleDesk(r.x,r.z+2.6,3.4,red,0.9);
    } else if (n.includes('навигац')) {
      consoleDesk(r.x,r.z+2.7,4.6,cyan,1.0);
      const globe=new THREE.Mesh(new THREE.SphereGeometry(0.82,20,14),new THREE.MeshStandardMaterial({color:0x1b6383,emissive:0x0b5275,emissiveIntensity:0.7,wireframe:true}));
      globe.position.set(r.x,1.75,r.z-1.2); scene.add(globe);
      ring(r.x,1.75,r.z-1.2,1.12,0.035,cyan,false);
    } else if (n.includes('щит')) {
      for(let i=0;i<3;i++) {
        const px=r.x-3+i*3;
        ring(px,1.25,r.z+2.5,0.82,0.14,violet);
        cylinder(px,0.65,r.z+2.5,0.42,0.7,metal);
        box(px,2.25,r.z+2.5,0.12,1.0,0.12,cyan);
      }
      consoleDesk(r.x,r.z-2.4,3.4,violet,0.85);
    } else if (n.includes('связ')) {
      box(r.x+1.7,1.25,r.z,0.85,2.4,0.85,metal,true,0.75,0.75);
      for(let i=0;i<4;i++) box(r.x+1.7,2.0+i*0.22,r.z-0.45,0.5,0.055,0.035,green);
      cylinder(r.x-1.2,1.45,r.z-1.0,0.72,0.12,metal);
      const dish=new THREE.Mesh(new THREE.SphereGeometry(0.75,18,10,0,Math.PI*2,0,Math.PI/2),white);
      dish.position.set(r.x-1.2,1.55,r.z-1.0); dish.rotation.x=Math.PI; scene.add(dish);
      box(r.x-1.2,2.15,r.z-1.0,0.08,1.2,0.08,cyan);
    } else if (n.includes('o2')) {
      for(let i=0;i<3;i++) {
        cylinder(r.x-2.7+i*2.5,1.15,r.z-1.9,0.52,2.0,metal);
        cylinder(r.x-2.7+i*2.5,1.15,r.z-1.9,0.4,1.85,green);
        ring(r.x-2.7+i*2.5,0.35,r.z-1.9,0.52,0.07,cyan);
      }
      consoleDesk(r.x,r.z+2.1,2.8,green,0.8);
    }
  }
}
