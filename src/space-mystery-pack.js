// Space Mystery — detailed room equipment, lighting and animated machinery.
export function installFullMapPack({ THREE, scene, box, material, ROOM_DEFS, cameraBlockMeshes = [] }) {
  const animated = [];
  const lights = [];
  const std = (color, roughness=.38, metalness=.72) => material(color, roughness, metalness);
  const glow = (color, intensity=2.2) => new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: intensity, metalness:.28, roughness:.24
  });
  const hull = std(0x263b4d), edge = std(0x91a9b8,.3,.82), rubber = std(0x101b26,.82,.18);
  const white = std(0xb9cbd5,.32,.28), glass = new THREE.MeshPhysicalMaterial({
    color:0x9bdcff, metalness:.12, roughness:.08, transmission:.24, transparent:true, opacity:.58, thickness:.35
  });
  const cyan=glow(0x36cfff,2.4), mint=glow(0x49efbd,2.1), amber=glow(0xffb64d,2.0);
  const red=glow(0xff405d,2.4), violet=glow(0x9878ff,2.0), blue=glow(0x438cff,2.1);

  function mesh(geo, mat, x,y,z, cast=true) {
    const m=new THREE.Mesh(geo,mat); m.position.set(x,y,z); m.castShadow=cast; m.receiveShadow=true; scene.add(m); cameraBlockMeshes.push(m); return m;
  }
  function cyl(x,y,z,r,h,mat,sides=24) { return mesh(new THREE.CylinderGeometry(r,r,h,sides),mat,x,y,z); }
  function torus(x,y,z,r,t,mat,axis='horizontal') {
    const m=mesh(new THREE.TorusGeometry(r,t,12,64),mat,x,y,z);
    if(axis==='horizontal') m.rotation.x=Math.PI/2;
    if(axis==='verticalX') m.rotation.y=Math.PI/2;
    return m;
  }
  // Mobile-friendly emissive lighting: avoid dozens of per-pixel point lights on Android.
  // Return a tiny animation handle so existing reactor pulse animation remains intact.
  function light(x,y,z,color,intensity,distance) { return { intensity, color, distance }; }
  function panel(x,y,z,w,h,d,accent=cyan) {
    box(x,y,z,w,h,d,rubber);
    box(x,y+h*.08,z-d*.51,w*.88,h*.72,.045,hull);
    box(x,y+h*.08,z-d*.54,w*.74,h*.42,.025,accent);
    box(x,y-h*.34,z-d*.55,w*.32,.035,.035,edge);
    for(let i=-1;i<=1;i++) cyl(x+i*w*.34,y-h*.3,z-d*.56,.035,.035,amber,10);
  }
  function console(x,z,w,accent=cyan,depth=1.1) {
    box(x,.52,z,w,.24,depth,hull);
    box(x,.68,z-depth*.23,w*.88,.12,depth*.52,rubber);
    box(x,.76,z-depth*.25,w*.72,.035,depth*.36,accent);
    box(x,.34,z+depth*.28,w*.78,.12,.08,edge);
    for(let i=-2;i<=2;i++) box(x+i*w*.17,.805,z-depth*.25,.055,.025,.12,amber);
  }
  function makeMonitor(x,y,z,w,h,accent=cyan) {
    const c=document.createElement('canvas'); c.width=512; c.height=256;
    const g=c.getContext('2d');
    g.fillStyle='#03111d'; g.fillRect(0,0,512,256);
    g.strokeStyle='#17445d'; g.lineWidth=2;
    for(let x=24;x<512;x+=48){g.beginPath();g.moveTo(x,12);g.lineTo(x,244);g.stroke();}
    for(let y=24;y<256;y+=40){g.beginPath();g.moveTo(12,y);g.lineTo(500,y);g.stroke();}
    const tex=new THREE.CanvasTexture(c); tex.colorSpace=THREE.SRGBColorSpace;
    const screenMat=new THREE.MeshBasicMaterial({map:tex});
    box(x,y,z,w,h,.07,rubber);
    box(x,y,z-.045,w*.9,h*.82,.025,screenMat);
    box(x,y-h*.42,z-.06,w*.78,.025,.025,accent);
    const state={canvas:c,ctx:g,texture:tex,phase:Math.random()*8,accent};
    animated.push({type:'monitor',state});
    return state;
  }
  function bed(x,z) {
    box(x,.28,z,1.9,.18,2.9,rubber);
    for(const dx of [-.78,.78]) for(const dz of [-1.15,1.15]) cyl(x+dx,.16,z+dz,.075,.28,edge,12);
    box(x,.53,z,1.82,.22,2.78,white);
    box(x,.68,z-.18,1.58,.13,2.15,std(0x2479b8,.82,.08));
    box(x,.79,z-1.08,1.22,.12,.42,white);
    box(x,.88,z-1.08,1.08,.12,.3,std(0xc8dbe5,.8,.05));
    box(x-0.98,.65,z, .08,.62,3.0,edge);
    box(x+0.98,.65,z, .08,.62,3.0,edge);
    const arm=cyl(x+1.12,1.25,z-1.0,.045,.85,edge,12);
    box(x+1.12,1.69,z-1.0,.55,.06,.36,white);
    makeMonitor(x+1.12,1.98,z-1.0,.48,.26,mint);
    return arm;
  }
  function reactor(r) {
    const x=r.x,z=r.z;
    cyl(x,.18,z,2.55,.28,hull,48);
    torus(x,.38,z,2.28,.13,edge);
    const outer=cyl(x,1.72,z,1.22,2.9,hull,48);
    const inner=cyl(x,1.72,z,.82,2.55,glow(0xff536c,2.7),48);
    const glassShell=mesh(new THREE.CylinderGeometry(.96,.96,2.7,48,1,true),glass,x,1.72,z,false);
    const core=mesh(new THREE.SphereGeometry(.56,32,24),glow(0xffd5ec,3.6),x,1.72,z);
    const ringA=torus(x,.92,z,1.72,.105,red);
    const ringB=torus(x,2.45,z,1.72,.105,cyan); ringB.rotation.y=.35;
    const ringC=torus(x,1.72,z,2.05,.075,amber,'verticalX');
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,px=x+Math.cos(a)*2.12,pz=z+Math.sin(a)*2.12;
      cyl(px,1.35,pz,.16,2.25,edge,16);
      cyl(px,1.35,pz,.095,1.95,amber,16);
      box(px,2.53,pz,.42,.12,.42,red);
    }
    const l=light(x,2,z,0xff315c,5.2,17);
    animated.push({type:'reactor',core,inner,ringA,ringB,ringC,light:l});
    for(const dx of [-3.65,3.65]) panel(x+dx,1.85,z-3.5,1.3,1.65,.3,red);
  }
  function engine(r) {
    const zoff=r.name.includes('ВЕРХН')?-3.15:3.15;
    for(const dx of [-2.7,2.7]){
      const x=r.x+dx,z=r.z+zoff;
      cyl(x,.35,z,.9,.42,hull,32);
      const shell=mesh(new THREE.CylinderGeometry(.78,.78,2.2,32,1,true),edge,x,1.35,z);
      shell.rotation.z=Math.PI/2;
      const core=cyl(x,1.35,z,.53,2.05,glow(0xff9a4c,2.4),32); core.rotation.z=Math.PI/2;
      const fan=mesh(new THREE.TorusGeometry(.72,.09,10,40),cyan,x,1.35,z);
      fan.rotation.y=Math.PI/2;
      const blades=new THREE.Group(); blades.position.set(x,1.35,z);
      for(let i=0;i<6;i++){
        const a=i*Math.PI/3;
        const b=mesh(new THREE.BoxGeometry(.12,.72,.09),amber,Math.cos(a)*.32,Math.sin(a)*.32,0);
        b.rotation.z=a; blades.add(b);
      }
      scene.add(blades); animated.push({type:'fan',blades,core});
      light(x,1.4,z,0xff8a43,1.6,7);
    }
  }

  for(const r of ROOM_DEFS){
    const n=r.name.toLowerCase();
    const accent=n.includes('мед')?mint:n.includes('реактор')?red:n.includes('двигател')?amber:n.includes('щит')?violet:n.includes('электр')?amber:cyan;
    // Structural ceiling ribs and inset light bars.
    for(const side of [-1,1]){
      box(r.x+side*r.w*.31,4.12,r.z,.12,.14,r.d-1.0,edge);
      box(r.x+side*r.w*.31,4.035,r.z,.055,.025,r.d-1.25,accent);
    }
    box(r.x,4.1,r.z,r.w*.72,.1,.16,hull);
    box(r.x,4.025,r.z,r.w*.62,.035,.055,accent);
    for(const side of [-1,1]){
      box(r.x+side*(r.w/2-.2),2.65,r.z,.09,.07,r.d*.78,edge);
      box(r.x+side*(r.w/2-.25),2.62,r.z,.035,.025,r.d*.7,accent);
    }
    if(n.includes('мед')){
      bed(r.x-2.15,r.z-1.55); bed(r.x+2.15,r.z-1.55);
      panel(r.x-3.8,1.8,r.z+2.1,.22,1.65,1.6,mint);
      box(r.x+3.75,.9,r.z+2.0,.9,1.8,.85,white);
      box(r.x+3.75,1.0,r.z+1.55,.65,.055,.05,mint);
      for(let i=0;i<3;i++) box(r.x+3.75,.35+i*.42,r.z+1.56,.55,.025,.025,edge);
      // Surgical ceiling lamp with a soft local pool of light.
      cyl(r.x,3.75,r.z-1.5,.58,.12,edge,32);
      cyl(r.x,3.66,r.z-1.5,.43,.045,glow(0xe4fbff,2.1),32);
      light(r.x,3.35,r.z-1.5,0x9beaff,1.8,9);
    } else if(n.includes('реактор')) reactor(r);
    else if(n.includes('двигател')) engine(r);
    else if(n.includes('электр')){
      for(let i=0;i<4;i++){
        const x=r.x-3.55+i*2.35;
        box(x,1.3,r.z+3.35,1.72,2.25,.48,hull);
        box(x,1.32,r.z+3.08,1.46,1.92,.06,edge);
        panel(x,1.72,r.z+3.0,1.18,.55,.08,i%2?mint:amber);
        for(let k=0;k<5;k++) box(x-.48+k*.24,.45,r.z+3.0,.08,.18,.06,k%2?cyan:amber);
      }
      for(let i=0;i<5;i++){
        const arc=mesh(new THREE.TorusGeometry(.35+i*.12,.025,6,36),cyan,r.x-2+i,r.z*0+2.05,r.z+1.5);
        arc.rotation.x=Math.PI/2; animated.push({type:'arc',mesh:arc,phase:i});
      }
      light(r.x,2.4,r.z,0xffbd59,1.5,8);
    } else if(n.includes('кафетер')){
      console(r.x,r.z,4.5,amber,1.5);
      for(const [dx,dz] of [[-6,-3.6],[6,-3.6],[-6,3.6],[6,3.6]]){
        box(r.x+dx,.68,r.z+dz,2.6,.18,1.25,white);
        box(r.x+dx,.79,r.z+dz,.9,.035,.48,glow(0x8bcfff,1.2));
        for(const sx of [-.8,.8]) cyl(r.x+dx+sx,.32,r.z+dz,.1,.55,edge,12);
      }
    } else if(n.includes('безопасн')){
      console(r.x,r.z+2.35,4.3,cyan,1.0);
      for(let i=-1;i<=1;i++) makeMonitor(r.x+i*1.25,1.75,r.z+1.82,1.05,.72,cyan);
      panel(r.x-3.25,1.85,r.z+1.9,.22,1.35,1.4,mint);
    } else if(n.includes('админ')){
      console(r.x,r.z-2.2,4.7,cyan,1.05);
      for(let i=-1;i<=1;i++) makeMonitor(r.x+i*2.0,1.85,r.z+2.65,1.2,.82,i===0?mint:cyan);
    } else if(n.includes('навигац')){
      console(r.x,r.z+2.5,4.4,cyan,1.0);
      const globeMat=new THREE.MeshStandardMaterial({color:0x176b91,emissive:0x073b59,emissiveIntensity:.72,metalness:.22,roughness:.34});
      const globe=mesh(new THREE.SphereGeometry(.9,32,24),globeMat,r.x,1.65,r.z-1.25,false);
      const orbit=torus(r.x,1.65,r.z-1.25,1.22,.035,cyan,'verticalX');
      const latitude=torus(r.x,1.65,r.z-1.25,.64,.025,blue,'verticalX');
      latitude.rotation.z=.58;
      const longitude=torus(r.x,1.65,r.z-1.25,.98,.022,mint);
      longitude.rotation.z=.72;
      animated.push({type:'globe',globe,orbit,latitude,longitude});
      light(r.x,1.8,r.z-1.25,0x32baff,1.4,8);
    } else if(n.includes('щит')){
      for(let i=0;i<3;i++){
        const x=r.x-3+i*3;
        cyl(x,.4,r.z+2.45,.52,.45,hull);
        const a=torus(x,1.25,r.z+2.45,.82,.12,violet);
        const b=torus(x,1.25,r.z+2.45,.58,.055,cyan,'verticalX');
        animated.push({type:'shield',a,b,phase:i});
      }
      console(r.x,r.z-2.25,3.3,violet,.9);
    } else if(n.includes('склад')){
      for(const [dx,dz] of [[-5,-4],[5,-4],[-5,4],[5,4]]){
        box(r.x+dx,.72,r.z+dz,1.55,1.4,1.5,std(0x68513a,.72,.38));
        for(let k=-1;k<=1;k++) box(r.x+dx+k*.48,.74,r.z+dz-.77,.08,1.28,.06,amber);
        box(r.x+dx,.22,r.z+dz,1.65,.08,1.6,rubber);
      }
    } else if(n.includes('оруж')){
      for(let i=-1;i<=1;i++){
        const rackX=r.x+i*2.7;
        box(rackX,1.3,r.z-3.25,1.55,2.1,.42,hull);
        box(rackX,2.38,r.z-3.25,1.68,.09,.5,edge);
        for(let k=0;k<3;k++){
          const wx=rackX-.42+k*.42;
          box(wx,1.42,r.z-3.53,.12,1.15,.09,edge);
          box(wx,1.72,r.z-3.58,.22,.11,.13,amber);
          box(wx,1.03,r.z-3.56,.19,.3,.14,rubber);
          cyl(wx,1.92,r.z-3.55,.055,.58,cyan,10);
        }
        box(rackX,.34,r.z-3.25,1.72,.12,.58,rubber);
      }
      console(r.x,r.z+2.5,3.3,red,.9);
    } else if(n.includes('связ')){
      box(r.x+1.7,1.25,r.z,.9,2.4,.9,hull);
      for(let i=0;i<5;i++) box(r.x+1.7,1.55+i*.24,r.z-.48,.55,.05,.035,i%2?mint:cyan);
      const dish=mesh(new THREE.SphereGeometry(.78,24,16,0,Math.PI*2,0,Math.PI/2),white,r.x-1.2,1.55,r.z-1);
      dish.rotation.x=Math.PI; animated.push({type:'dish',dish});
      cyl(r.x-1.2,2.15,r.z-1,.045,1.2,cyan,12);
    } else if(n.includes('o2')){
      for(let i=0;i<3;i++){
        const x=r.x-2.7+i*2.5;
        cyl(x,1.2,r.z-1.8,.52,2.1,edge,32);
        cyl(x,1.2,r.z-1.8,.42,1.85,glow(0x4bdcb7,1.7),32);
        torus(x,.32,r.z-1.8,.54,.07,cyan);
      }
      console(r.x,r.z+2.1,2.8,mint,.8);
    }
    // Room-specific soft light accents; no shadow maps on local lights for mobile performance.
    if(!n.includes('реактор')&&!n.includes('мед')&&!n.includes('двигател')&&!n.includes('электр')&&!n.includes('навигац'))
      light(r.x,3.35,r.z,0x72cfff,.65,9);
  }
  let tick=0;
  return function updateShipPack(time) {
    tick++;
    for(const a of animated){
      if(a.type==='reactor'){
        a.ringA.rotation.y=time*.62; a.ringB.rotation.x=time*-.48; a.ringC.rotation.z=time*.38;
        const pulse=1+Math.sin(time*3.1)*.075;
        a.core.scale.setScalar(pulse); a.inner.material.emissiveIntensity=2.2+Math.sin(time*4)*.65;
        a.light.intensity=4.4+Math.sin(time*2.6)*1.3;
      } else if(a.type==='fan') a.blades.rotation.x=time*2.4;
      else if(a.type==='globe'){a.globe.rotation.y=time*.24;a.orbit.rotation.z=time*.55;a.latitude.rotation.y=time*-.28;a.longitude.rotation.z=.72+Math.sin(time*.3)*.08;}
      else if(a.type==='shield'){a.a.rotation.y=time*.7+a.phase;a.b.rotation.x=-time*.9;}
      else if(a.type==='dish') a.dish.rotation.y=Math.sin(time*.28)*.18;
      else if(a.type==='arc'){a.mesh.rotation.z=time*.7+a.phase;a.mesh.material.emissiveIntensity=1.2+Math.sin(time*5+a.phase)*.8;}
      else if(a.type==='monitor' && tick%3===0){
        const s=a.state,g=s.ctx,c=s.canvas;
        g.fillStyle='#03111d';g.fillRect(0,0,c.width,c.height);
        g.strokeStyle='#17445d';g.lineWidth=2;
        for(let x=24;x<512;x+=48){g.beginPath();g.moveTo(x,12);g.lineTo(x,244);g.stroke();}
        for(let y=24;y<256;y+=40){g.beginPath();g.moveTo(12,y);g.lineTo(500,y);g.stroke();}
        g.strokeStyle='#49e8c1';g.lineWidth=5;g.beginPath();
        for(let x=0;x<512;x+=2){
          const p=(x+time*95+s.phase*30)%170;
          const spike=p>55&&p<70?Math.sin((p-55)/15*Math.PI)*-72:0;
          const y=128+Math.sin(x*.035+time*2+s.phase)*5+spike;
          if(x===0)g.moveTo(x,y);else g.lineTo(x,y);
        }
        g.stroke();s.texture.needsUpdate=true;
      }
    }
  };
}
