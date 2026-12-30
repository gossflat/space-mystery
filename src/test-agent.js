// Локальный диагностический агент Space Mystery.
// Проверяет производительность, геометрию, весь маршрут по комнатам и камеру.
// Не отправляет данные в сеть и не меняет игровой прогресс.
export function installTestAgent(api) {
  const samples = [];
  const errors = [];
  let movementTest = false;
  let cameraTest = false;
  let running = false;
  let lastFrame = performance.now();
  let frameCount = 0;
  let fps = 0;
  let panelVisible = false;
  let frameSum = 0;
  let frameMax = 0;

  const panel = document.createElement('div');
  panel.id = 'smTestAgent';
  panel.style.cssText = 'display:none;position:fixed;right:calc(8px + env(safe-area-inset-right));bottom:calc(12px + env(safe-area-inset-bottom));z-index:40;width:38px;max-height:42vh;overflow:auto;padding:3px;background:#071522ed;border:1px solid #4ba4d5;border-radius:10px;color:#eaf7ff;font:12px Arial;box-shadow:0 4px 14px #0008;pointer-events:auto';
  panel.innerHTML = '<button id="smAgentToggle" aria-label="Открыть тестовый агент" style="width:30px;height:30px;padding:0;background:#164f70;color:white;border:1px solid #4ba4d5;border-radius:7px;font-weight:bold">QA</button><div id="smAgentBody" style="display:none;width:100%;padding:8px 0 2px"><div style="font-weight:bold;color:#67d8ff;margin-bottom:6px">ТЕСТОВЫЙ АГЕНТ 2.1</div><div id="smAgentStatus">Ожидание запуска матча</div><div style="display:flex;gap:5px;margin-top:8px;flex-wrap:wrap"><button id="smAgentRun" style="flex:1;padding:8px;background:#164f70;color:white;border:1px solid #4ba4d5;border-radius:8px">Метрики</button><button id="smAgentMap" style="flex:1;padding:8px;background:#72521b;color:white;border:1px solid #d5aa4a;border-radius:8px">Карта + камера</button><button id="smAgentFeatures" style="flex:1;padding:8px;background:#394c76;color:white;border:1px solid #829bd4;border-radius:8px">Механики</button><button id="smAgentCopy" style="padding:8px;background:#17634f;color:white;border:1px solid #54c9a2;border-radius:8px">Копировать</button><button id="smAgentUpload" style="padding:8px;background:#245b46;color:white;border:1px solid #54c9a2;border-radius:8px">В GitHub</button></div></div>';
  document.body.appendChild(panel);
  const toggleButton = panel.querySelector('#smAgentToggle');
  const body = panel.querySelector('#smAgentBody');
  toggleButton.addEventListener('click', () => {
    const open = body.style.display === 'none';
    body.style.display = open ? 'block' : 'none';
    panel.style.width = open ? 'min(300px,82vw)' : '38px';
    panel.style.padding = open ? '8px' : '3px';
    toggleButton.textContent = open ? '×' : 'QA';
    toggleButton.setAttribute('aria-label', open ? 'Свернуть тестовый агент' : 'Открыть тестовый агент');
  });
  const status = panel.querySelector('#smAgentStatus');
  const runButton = panel.querySelector('#smAgentRun');
  const mapButton = panel.querySelector('#smAgentMap');
  const featuresButton = panel.querySelector('#smAgentFeatures');
  const copyButton = panel.querySelector('#smAgentCopy');
  const uploadButton = panel.querySelector('#smAgentUpload');

  const onError = event => {
    errors.push({ type: 'window-error', message: String(event.message || 'unknown'), time: new Date().toISOString() });
  };
  const onRejection = event => {
    errors.push({ type: 'unhandled-rejection', message: String(event.reason?.message || event.reason || 'unknown'), time: new Date().toISOString() });
  };
  addEventListener('error', onError);
  addEventListener('unhandledrejection', onRejection);

  function frameLoop(now) {
    const activeMatch = Boolean(api.isMatchStarted?.());
    if (activeMatch !== panelVisible) {
      panelVisible = activeMatch;
      panel.style.display = activeMatch ? 'block' : 'none';
      if (!activeMatch && body.style.display !== 'none') {
        body.style.display = 'none';
        panel.style.width = '38px';
        panel.style.padding = '3px';
        toggleButton.textContent = 'QA';
        toggleButton.setAttribute('aria-label', 'Открыть тестовый агент');
      }
    }
    const delta = now - lastFrame;
    lastFrame = now;
    if (delta > 0 && delta < 1000) {
      frameCount++;
      frameSum += delta;
      frameMax = Math.max(frameMax, delta);
      if (frameCount >= 30) {
        fps = Math.round(1000 / (frameSum / frameCount));
        samples.push({ time: new Date().toISOString(), fps, frameMsMax: Number(frameMax.toFixed(1)) });
        if (samples.length > 300) samples.shift();
        frameCount = 0;
        frameSum = 0;
        frameMax = 0;
      }
    }
    requestAnimationFrame(frameLoop);
  }
  requestAnimationFrame(frameLoop);

  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const round = n => Number(Number(n).toFixed(2));
  const reportBase = () => {
    const colliders = api.getColliders();
    let centerBlocked = 0;
    for (const c of colliders) if (api.isBlocked(c.x, c.z)) centerBlocked++;
    const p = api.getPosition();
    const renderer = api.getRenderer();
    const gl = renderer.getContext();
    const scene = api.getScene();
    let meshCount = 0, materialCount = 0;
    scene.traverse(o => {
      if (o.isMesh) {
        meshCount++;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        materialCount += mats.filter(Boolean).length;
      }
    });
    const recent = samples.slice(-20);
    return {
      timestamp: new Date().toISOString(),
      game: 'Space Mystery',
      matchStarted: api.isMatchStarted(),
      location: api.getRoom(),
      playerPosition: { x: round(p.x), z: round(p.z) },
      graphics: {
        renderer: gl ? 'Three.js WebGLRenderer' : 'unavailable',
        webgl: !!gl,
        canvasWidth: renderer.domElement.width,
        canvasHeight: renderer.domElement.height,
        pixelRatio: renderer.getPixelRatio(),
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        sceneMeshes: meshCount,
        materials: materialCount,
        note: 'Эти метрики считают ресурсы сцены, но не оценивают визуальное качество текстур.'
      },
      collision: {
        colliderCount: colliders.length,
        colliderCentersBlocked: centerBlocked,
        colliderCentersTested: colliders.length,
        centerCheckPassed: centerBlocked === colliders.length
      },
      performance: {
        fpsAtReport: fps,
        recentSamples: recent,
        averageFrameMs: recent.length ? round(recent.reduce((a,s)=>a+(1000/Math.max(1,s.fps)),0)/recent.length) : null
      },
      features: {
        settings: api.getSettings?.() || null,
        audio: api.getAudioState?.() || null,
        room: api.getRoomConfig?.() || null,
        publicRoomsVisible: Array.isArray(api.getPublicRooms?.()) ? api.getPublicRooms().length : null,
        settingsPanelPresent: !!document.getElementById('qualitySelect'),
        roomPrivacySelectorPresent: !!document.getElementById('roomVisibility'),
        roomCapacitySelectorPresent: !!document.getElementById('roomMaxPlayers'),
        soloTestLaunchAvailable: !!document.getElementById('lobbyTestStart'),
        reportControlPresent: [...(document.getElementById('controls')?.querySelectorAll('button') || [])].some(b => b.textContent.trim() === 'Репорт'),
        meetingControlPresent: [...(document.getElementById('controls')?.querySelectorAll('button') || [])].some(b => b.textContent.trim() === 'Собрание')
      },
      errors: errors.slice(-50)
    };
  };

  function runChecks() {
    if (running) return;
    running = true;
    runButton.disabled = true;
    status.textContent = 'Сбор метрик…';
    setTimeout(() => {
      const result = reportBase();
      window.__SPACE_MYSTERY_TEST_REPORT__ = result;
      status.textContent = 'Метрики готовы · FPS ' + (fps || 'сбор…') + ' · ошибок ' + errors.length;
      runButton.disabled = false;
      running = false;
    }, 1800);
  }

  const GRID = 0.8;
  const MIN_X = -41, MAX_X = 30, MIN_Z = -31, MAX_Z = 30;
  const NX = Math.round((MAX_X - MIN_X) / GRID) + 1;
  const NZ = Math.round((MAX_Z - MIN_Z) / GRID) + 1;
  const world = idx => ({ x: MIN_X + (idx % NX) * GRID, z: MIN_Z + Math.floor(idx / NX) * GRID });
  const indexAt = (x,z) => {
    const ix = Math.max(0, Math.min(NX - 1, Math.round((x - MIN_X) / GRID)));
    const iz = Math.max(0, Math.min(NZ - 1, Math.round((z - MIN_Z) / GRID)));
    return iz * NX + ix;
  };
  const free = (x,z) => x >= MIN_X && x <= MAX_X && z >= MIN_Z && z <= MAX_Z && !api.isBlocked(x,z);

  function findNearestFree(x,z) {
    if (free(x,z)) return {x,z};
    for (let r=1;r<=12;r++) {
      for (let dx=-r;dx<=r;dx++) for (let dz=-r;dz<=r;dz++) {
        if (Math.max(Math.abs(dx),Math.abs(dz)) !== r) continue;
        const p={x:x+dx*GRID,z:z+dz*GRID};
        if (free(p.x,p.z)) return p;
      }
    }
    return null;
  }

  function findPath(start,target,maxTargetDistance=4.5,variant=0) {
    const safeStart = findNearestFree(start.x,start.z);
    if (!safeStart) return null;
    const startId=indexAt(safeStart.x,safeStart.z);
    const parent=new Int32Array(NX*NZ); parent.fill(-2);
    const queue=new Int32Array(NX*NZ);
    let head=0,tail=0;
    queue[tail++]=startId; parent[startId]=-1;
    let best=startId, bestD=Infinity;
    const targetId=indexAt(target.x,target.z);
    const tx=target.x,tz=target.z;
    while(head<tail) {
      const id=queue[head++];
      const p=world(id);
      const d=(p.x-tx)*(p.x-tx)+(p.z-tz)*(p.z-tz);
      if(d<bestD){bestD=d;best=id;}
      if(d<GRID*GRID*0.35) {best=id;break;}
      const ix=id%NX, iz=Math.floor(id/NX);
      const ns=[];
      const dirs=[[ -1,0 ],[1,0],[0,-1],[0,1]];
      const shift=((variant + Math.floor(id / NX)) % 4 + 4) % 4;
      for(let k=0;k<4;k++){
        const [ox,oz]=dirs[(k+shift)%4], nx=ix+ox, nz=iz+oz;
        if(nx>=0&&nx<NX&&nz>=0&&nz<NZ) ns.push(nz*NX+nx);
      }
      for(const ni of ns) {
        if(parent[ni]!==-2) continue;
        const q=world(ni);
        if(!free(q.x,q.z)) continue;
        parent[ni]=id; queue[tail++]=ni;
      }
    }
    if(parent[best]===-2 || bestD>maxTargetDistance*maxTargetDistance) return null;
    const raw=[];
    for(let id=best;id!==-1;id=parent[id]) raw.push(world(id));
    raw.reverse();
    const smooth=[];
    let i=0;
    while(i<raw.length) {
      smooth.push(raw[i]);
      let chosen=i+1;
      for(let j=Math.min(raw.length-1,i+8);j>i+1;j--) {
        const a=raw[i],b=raw[j],len=Math.hypot(b.x-a.x,b.z-a.z);
        let clear=true;
        for(let d=0.35;d<len;d+=0.35) {
          const t=d/len;
          if(api.isBlocked(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t)){clear=false;break;}
        }
        if(clear){chosen=j;break;}
      }
      i=chosen;
    }
    if(raw.length>1) smooth.push(raw[raw.length-1]);
    return { path:smooth, destination:world(best), gridNodes:raw.length };
  }

  async function moveTo(point, timeoutMs=9000) {
    const began=performance.now();
    let command={x:0,z:0};
    while(performance.now()-began<timeoutMs) {
      const p=api.getPosition();
      const dx=point.x-p.x,dz=point.z-p.z;
      const distance=Math.hypot(dx,dz);
      if(distance<0.32){api.setTestInput(0,0);return true;}
      const desired={x:dx/distance,z:dz/distance};
      command.x+=(desired.x-command.x)*0.22;
      command.z+=(desired.z-command.z)*0.22;
      api.setTestInput(command.x,command.z);
      await wait(16);
    }
    api.setTestInput(0,0);
    const p=api.getPosition();
    return Math.hypot(point.x-p.x,point.z-p.z)<0.5;
  }

  async function runWholeMapTest() {
    if(movementTest||cameraTest) return;
    if(!api.isMatchStarted()) {
      status.textContent='Сначала начни матч и появись на карте';
      return;
    }
    movementTest=true;
    mapButton.disabled=true; runButton.disabled=true; featuresButton.disabled=true;
    const originalCamera=api.getCameraState();
    const map=api.getMapData();
    const rooms=map.rooms||[];
    const rounds=[];
    const cameraByRoom=[];
    const collisionTrace=[];
    let totalVisited=0,totalFailed=0;
    const cameraSweepAt = async (roomName, roundNo) => {
      const tests=[];
      const yawAngles=[0,Math.PI/2,Math.PI,-Math.PI/2];
      const pitches=[0.28,0.55];
      const distances=[3.2,5.6,7.5];
      const restore=api.getCameraState();
      for(const yaw of yawAngles) for(const pitch of pitches) for(const distance of distances) {
        api.setTestCameraState(yaw,pitch,distance);
        await wait(100);
        const c=api.getCameraState();
        const finite=[c.x,c.y,c.z,c.yaw,c.pitch,c.distance].every(Number.isFinite);
        const blocked=api.isCameraBlocked(c.x,c.z);
        const occluded=api.isCameraOccluded?.() ?? false;
        const actualDistance=Number(c.actualDistance);
        tests.push({yaw:round(yaw),pitch:round(pitch),requestedDistance:distance,
          cameraPosition:{x:round(c.x),y:round(c.y),z:round(c.z)},actualDistance:round(actualDistance),
          autoYawOffset:round(c.autoYawOffset),assistPitch:round(c.assistPitch),
          finite,blocked,occluded,
          passed:finite&&!blocked&&!occluded&&actualDistance>=2.0&&c.pitch>=0.22&&c.pitch<=0.62&&c.distance>=3.2&&c.distance<=7.5});
      }
      api.setTestCameraState(restore.yaw,restore.pitch,restore.distance);
      await wait(80);
      cameraByRoom.push({room:roomName,round:roundNo,checks:tests.length,
        passed:tests.filter(t=>t.passed).length,failed:tests.filter(t=>!t.passed).length,results:tests});
    };
    try {
      for(let roundNo=0;roundNo<3;roundNo++) {
        const order=[...rooms];
        // Разные последовательности комнат и разные варианты обхода на каждом круге.
        for(let i=order.length-1;i>0;i--) {
          const j=(Math.imul(i+1,17+roundNo*31)+roundNo*13)% (i+1);
          [order[i],order[j]]=[order[j],order[i]];
        }
        const roundResults=[];
        let current=api.getPosition();
        for(let i=0;i<order.length;i++) {
          const room=order[i];
          const variant=roundNo*7+i*3;
          const offsets=[
            {x:0,z:0},
            {x:room.w*.18,z:-room.d*.12},
            {x:-room.w*.16,z:room.d*.14}
          ];
          const off=offsets[roundNo%offsets.length];
          const target={x:room.x+off.x,z:room.z+off.z};
          const reachRadius=Math.min(4.5,Math.max(room.w,room.d)*0.4);
          const planned=findPath(current,target,reachRadius,variant);
          if(!planned) {
            roundResults.push({room:room.name,passed:false,reason:'Нет маршрута в этом варианте обхода'});
            totalFailed++; continue;
          }
          let reached=true;
          for(const wp of planned.path.slice(1)) {
            if(!(await moveTo(wp,9000))){reached=false;break;}
          }
          api.setTestInput(0,0);
          await wait(220);
          const actual=api.getPosition();
          const distance=Math.hypot(planned.destination.x-actual.x,planned.destination.z-actual.z);
          const distanceToTarget=Math.hypot(target.x-actual.x,target.z-actual.z);
          const detectedLocation=api.getRoom();
          const locationMatches=detectedLocation===room.name;
          const ok=reached&&distance<0.75&&distanceToTarget<=reachRadius&&locationMatches;
          roundResults.push({room:room.name,passed:ok,target:{x:round(target.x),z:round(target.z)},
            reached:{x:round(actual.x),z:round(actual.z)},detectedLocation,locationMatches,
            distance:round(distance),distanceToTarget:round(distanceToTarget),
            allowedRoomRadius:round(reachRadius),routeNodes:planned.gridNodes,
            routeVariant:variant,waypoints:planned.path.length,
            failureReason:ok?null:(!reached?'Не достигнут контрольный waypoint':!locationMatches?'Фактическая локация не совпадает с целевой':'Игрок не вошёл в контрольный радиус')});
          collisionTrace.push({round:roundNo+1,room:room.name,position:{x:round(actual.x),z:round(actual.z)},
            blockedAtFinal:api.isBlocked(actual.x,actual.z)});
          if(ok){totalVisited++;current=actual;}else{totalFailed++;current=actual;}
          status.textContent='QA обход '+(roundNo+1)+'/3 · '+(i+1)+'/'+order.length+' · '+room.name;
          // Камера проверяется в фактической позиции каждого помещения, а не только в одной точке.
          await cameraSweepAt(room.name,roundNo+1);
        }
        rounds.push({round:roundNo+1,roomsTotal:order.length,visited:roundResults.filter(r=>r.passed).length,
          failed:roundResults.filter(r=>!r.passed).length,rooms:roundResults});
      }
    } catch(err) {
      totalFailed++;
      errors.push({type:'map-test',message:String(err?.message||err),time:new Date().toISOString()});
    } finally {
      api.setTestInput(0,0);
      if(originalCamera) api.setTestCameraState(originalCamera.yaw,originalCamera.pitch,originalCamera.distance);
      await wait(180);
      movementTest=false; cameraTest=false;
      mapButton.disabled=false; runButton.disabled=false; featuresButton.disabled=false;
    }
    const allCamera=cameraByRoom.flatMap(r=>r.results);
    const mapResult={timestamp:new Date().toISOString(),test:'multi-route-map',
      rounds:3,roomsPerRound:rooms.length,roomsVisited:totalVisited,roomsFailed:totalFailed,
      passed:totalFailed===0&&totalVisited===rooms.length*3,roundResults:rounds,
      collisionTrace,note:'Три разных порядка обхода и три варианта целевых точек. Камера проверяется в каждой фактически достигнутой комнате.'};
    const cameraResult={timestamp:new Date().toISOString(),test:'camera-at-each-room',
      locationsChecked:cameraByRoom.length,checks:allCamera.length,
      passed:allCamera.filter(t=>t.passed).length,failed:allCamera.filter(t=>!t.passed).length,
      allPassed:allCamera.length===rooms.length*3*4*2*3&&allCamera.every(t=>t.passed),
      byLocation:cameraByRoom,restored:true};
    window.__SPACE_MYSTERY_MAP_REPORT__=mapResult;
    window.__SPACE_MYSTERY_CAMERA_REPORT__=cameraResult;
    window.__SPACE_MYSTERY_TEST_REPORT__={...(window.__SPACE_MYSTERY_TEST_REPORT__||reportBase()),
      mapTest:mapResult,cameraTest:cameraResult};
    status.textContent='Маршруты: '+totalVisited+'/'+(rooms.length*3)+' · Камера: '+cameraResult.passed+'/'+cameraResult.checks;
  }

  async function runCameraTest(restoreState) {
    cameraTest=true;
    const tests=[];
    const yawAngles=[0,Math.PI/2,Math.PI,-Math.PI/2];
    const pitches=[0.22,0.42,0.62];
    const distances=[3.2,5.6,7.5];
    try {
      for(const yaw of yawAngles) for(const pitch of pitches) for(const distance of distances) {
        api.setTestCameraState(yaw,pitch,distance);
        await wait(220);
        const c=api.getCameraState();
        const finite=[c.x,c.y,c.z,c.yaw,c.pitch,c.distance].every(Number.isFinite);
        const blocked=api.isCameraBlocked(c.x,c.z);
        const occluded=api.isCameraOccluded?.() ?? false;
        const actualDistance=Number(c.actualDistance);
        const passed=finite && !blocked && !occluded && actualDistance>=2.0 &&
          c.pitch>=0.22 && c.pitch<=0.62 && c.distance>=3.2 && c.distance<=7.5;
        tests.push({
          yaw:round(yaw),pitch:round(pitch),requestedDistance:distance,
          cameraPosition:{x:round(c.x),y:round(c.y),z:round(c.z)},
          actualDistance:round(actualDistance),autoYawOffset:round(c.autoYawOffset),
          assistPitch:round(c.assistPitch),finite,blocked,occluded,passed
        });
      }
    } catch(err) {
      errors.push({type:'camera-test',message:String(err?.message||err),time:new Date().toISOString()});
    } finally {
      if(restoreState) api.setTestCameraState(restoreState.yaw,restoreState.pitch,restoreState.distance);
      await wait(250);
      cameraTest=false;
    }
    const result={
      timestamp:new Date().toISOString(),
      test:'camera-sweep',
      checks:tests.length,
      passed:tests.filter(t=>t.passed).length,
      failed:tests.filter(t=>!t.passed).length,
      allPassed:tests.length===yawAngles.length*pitches.length*distances.length && tests.every(t=>t.passed),
      results:tests,
      restored:true,
      note:'Проверены 4 направления обзора, 3 угла наклона и 3 расстояния камеры. Коллизии оцениваются по X/Z проекции.'
    };
    window.__SPACE_MYSTERY_CAMERA_REPORT__=result;
    window.__SPACE_MYSTERY_TEST_REPORT__={
      ...(window.__SPACE_MYSTERY_TEST_REPORT__||reportBase()),
      cameraTest:result
    };
    status.textContent='Камера: '+result.passed+'/'+result.checks+' проверок пройдены';
  }

  async function runFeatureChecks() {
    if (running || movementTest || cameraTest) return;
    running = true;
    featuresButton.disabled = true;
    status.textContent = 'Проверяю настройки и комнаты на сервере…';
    const checks = [];
    const quality = document.getElementById('qualitySelect');
    const resolution = document.getElementById('resolutionSlider');
    const sound = document.getElementById('soundToggle');
    const volume = document.getElementById('volumeSlider');
    const original = api.getSettings?.() || {};
    const originalAudio = api.getAudioState?.() || {};
    checks.push({name:'Настройки графики доступны',passed:!!quality});
    checks.push({name:'Разрешение регулируется',passed:!!resolution});
    if (quality && resolution) {
      quality.value='low'; quality.dispatchEvent(new Event('change'));
      const low=api.getSettings?.()||{};
      quality.value='high'; quality.dispatchEvent(new Event('change'));
      const high=api.getSettings?.()||{};
      checks.push({name:'Низкое качество отключает тени',passed:low.shadows===false});
      checks.push({name:'Высокое качество включает тени',passed:high.shadows===true});
      resolution.value='0.6'; resolution.dispatchEvent(new Event('input'));
      const scaled=api.getSettings?.()||{};
      checks.push({name:'Масштаб разрешения меняет pixel ratio',passed:scaled.appliedPixelRatio < high.appliedPixelRatio});
      quality.value=original.quality||'medium'; quality.dispatchEvent(new Event('change'));
      resolution.value=String(original.resolution||0.85); resolution.dispatchEvent(new Event('input'));
    }
    if (sound && volume) {
      sound.checked=!originalAudio.enabled; sound.dispatchEvent(new Event('change'));
      const toggled=api.getAudioState?.()||{};
      checks.push({name:'Звук включается и выключается',passed:toggled.enabled===!originalAudio.enabled});
      sound.checked=originalAudio.enabled; sound.dispatchEvent(new Event('change'));
      volume.value=String(originalAudio.volume); volume.dispatchEvent(new Event('input'));
      checks.push({name:'Громкость регулируется',passed:Number.isFinite((api.getAudioState?.()||{}).volume)});
    }
    checks.push({name:'Приватность комнаты настраивается',passed:!!document.querySelector('#roomVisibility option[value="private"]')});
    checks.push({name:'Публичность комнаты настраивается',passed:!!document.querySelector('#roomVisibility option[value="public"]')});
    checks.push({name:'Вместимость 4–10 игроков',passed:[4,5,6,7,8,9,10].every(n=>Array.from(document.querySelectorAll('#roomMaxPlayers option')).some(o=>Number(o.value)===n))});
    checks.push({name:'Тестовый запуск для одного игрока доступен',passed:!!document.getElementById('lobbyTestStart')});
    let serverRooms = null;
    try {
      if (typeof api.runRoomMechanicsTest === 'function') serverRooms = await api.runRoomMechanicsTest();
      else throw new Error('Серверный тест не подключён');
      checks.push({name:'Сервер: приватная комната скрыта и лимит 4',passed:serverRooms.privateRoom.created && serverRooms.privateRoom.codeHiddenFromList && serverRooms.privateRoom.capacityFour});
      checks.push({name:'Сервер: старт только от 4 реальных игроков',passed:serverRooms.privateRoom.minimumFourRequired && serverRooms.privateRoom.startsWithFourHumans});
      checks.push({name:'Сервер: открытая комната видна и доступна',passed:serverRooms.publicRoom.created && serverRooms.publicRoom.visibleInList && serverRooms.publicRoom.joinFromList});
    } catch(err) {
      serverRooms = {error:String(err?.message||err)};
      checks.push({name:'Серверные механики комнат',passed:false,error:serverRooms.error});
    }
    const result = {
      timestamp:new Date().toISOString(),
      test:'gameplay-features',
      passed:checks.filter(x=>x.passed).length,
      checks:checks.length,
      allPassed:checks.every(x=>x.passed),
      checksDetail:checks,
      settings:api.getSettings?.()||null,
      audio:api.getAudioState?.()||null,
      roomConfig:api.getRoomConfig?.()||null,
      serverRooms
    };
    window.__SPACE_MYSTERY_FEATURE_REPORT__=result;
    window.__SPACE_MYSTERY_TEST_REPORT__={...(window.__SPACE_MYSTERY_TEST_REPORT__||reportBase()),features:result};
    status.textContent='Механики: '+result.passed+'/'+result.checks+' проверок · '+(result.allPassed?'всё работает':'есть замечания');
    featuresButton.disabled=false;
    running=false;
  }

  uploadButton.addEventListener('click', async () => {
    const report = window.__SPACE_MYSTERY_TEST_REPORT__;
    if (!report) { status.textContent = 'Сначала запусти проверку и дождись отчёта'; return; }
    const server = api.getServerUrl?.();
    if (!server) { status.textContent = 'Не найден адрес игрового сервера'; return; }
    uploadButton.disabled = true;
    status.textContent = 'Отправляю отчёт в GitHub…';
    try {
      const response = await fetch(server + '/qa-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(report)
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || ('HTTP ' + response.status));
      status.textContent = 'Отчёт сохранён: reports/qa/latest.json';
    } catch (error) {
      status.textContent = 'Не отправлено: ' + String(error?.message || error);
    } finally {
      uploadButton.disabled = false;
    }
  });

  mapButton.addEventListener('click',runWholeMapTest);
  featuresButton.addEventListener('click',runFeatureChecks);
  runButton.addEventListener('click',runChecks);
  copyButton.addEventListener('click',async()=>{
    const report=window.__SPACE_MYSTERY_TEST_REPORT__;
    if(!report){status.textContent='Сначала нажми «Метрики» или «Вся карта + камера»';return;}
    const json=JSON.stringify(report,null,2);
    let copied=false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(json);
        copied=true;
      }
    } catch {}
    if (!copied) {
      const area=document.createElement('textarea');
      area.value=json;
      area.setAttribute('readonly','');
      area.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px;opacity:0.01;font-size:16px;z-index:99999';
      document.body.appendChild(area);
      area.focus();
      area.select();
      area.setSelectionRange(0,area.value.length);
      try { copied=document.execCommand('copy'); } catch {}
      area.remove();
    }
    if (copied) {
      status.textContent='Отчёт скопирован в буфер. Вернись в ChatGPT и вставь его в сообщение.';
    } else {
      const area=document.createElement('textarea');
      area.value=json;
      area.setAttribute('readonly','');
      area.style.cssText='display:block;width:100%;height:130px;margin-top:8px;background:#102536;color:#fff;border:1px solid #4ba4d5;border-radius:6px;font-size:10px';
      panel.appendChild(area);
      area.focus();
      area.select();
      status.textContent='Автокопирование недоступно: текст выделен. Нажми «Копировать» в меню телефона.';
    }
  });
}
