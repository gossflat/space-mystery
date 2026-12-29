// Локальный диагностический агент Space Mystery.
// Не отправляет данные в сеть и не меняет игровой прогресс.
export function installTestAgent(api) {
  const samples = [];
  const errors = [];
  let movementTest = null;
  let running = false;
  let lastFrame = performance.now();
  let frameCount = 0;
  let fps = 0;
  let frameSum = 0;
  let frameMax = 0;

  const panel = document.createElement('div');
  panel.id = 'smTestAgent';
  panel.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:40;width:min(270px,75vw);padding:10px;background:#071522ed;border:1px solid #4ba4d5;border-radius:12px;color:#eaf7ff;font:12px Arial;box-shadow:0 6px 24px #0009;pointer-events:auto';
  panel.innerHTML = '<div style="font-weight:bold;color:#67d8ff;margin-bottom:6px">ТЕСТОВЫЙ АГЕНТ</div><div id="smAgentStatus">Ожидание запуска</div><div style="display:flex;gap:6px;margin-top:8px"><button id="smAgentRun" style="flex:1;padding:8px;background:#164f70;color:white;border:1px solid #4ba4d5;border-radius:8px">Проверить</button><button id="smAgentMove" style="flex:1;padding:8px;background:#72521b;color:white;border:1px solid #d5aa4a;border-radius:8px">Тест движения</button><button id="smAgentCopy" style="padding:8px;background:#17634f;color:white;border:1px solid #54c9a2;border-radius:8px">Отчёт</button></div>';
  document.body.appendChild(panel);
  const status = panel.querySelector('#smAgentStatus');
  const runButton = panel.querySelector('#smAgentRun');
  const moveButton = panel.querySelector('#smAgentMove');
  const copyButton = panel.querySelector('#smAgentCopy');

  const onError = event => {
    errors.push({ type: 'window-error', message: String(event.message || 'unknown'), time: new Date().toISOString() });
  };
  const onRejection = event => {
    errors.push({ type: 'unhandled-rejection', message: String(event.reason?.message || event.reason || 'unknown'), time: new Date().toISOString() });
  };
  addEventListener('error', onError);
  addEventListener('unhandledrejection', onRejection);

  function frameLoop(now) {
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

  function runChecks() {
    if (running) return;
    running = true;
    runButton.disabled = true;
    const colliders = api.getColliders();
    let centerBlocked = 0;
    let centerTotal = 0;
    for (const c of colliders) {
      centerTotal++;
      if (api.isBlocked(c.x, c.z)) centerBlocked++;
    }
    const p = api.getPosition();
    const renderer = api.getRenderer();
    const gl = renderer.getContext();
    const result = {
      timestamp: new Date().toISOString(),
      game: 'Space Mystery',
      matchStarted: api.isMatchStarted(),
      location: api.getRoom(),
      playerPosition: { x: Number(p.x.toFixed(2)), z: Number(p.z.toFixed(2)) },
      graphics: {
        renderer: renderer.isWebGLRenderer ? 'Three.js WebGL' : 'unknown',
        webgl: !!gl,
        canvasWidth: renderer.domElement.width,
        canvasHeight: renderer.domElement.height,
        pixelRatio: renderer.getPixelRatio(),
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures
      },
      collision: {
        colliderCount: colliders.length,
        colliderCentersBlocked: centerBlocked,
        colliderCentersTested: centerTotal,
        centerCheckPassed: centerBlocked === centerTotal
      },
      performance: {
        fpsAtReport: fps,
        recentSamples: samples.slice(-20),
        averageFrameMs: samples.length ? Number((samples.slice(-20).reduce((a,s)=>a+(1000/Math.max(1,s.fps)),0)/Math.min(20,samples.length)).toFixed(1)) : null
      },
      errors: errors.slice(-50)
    };
    status.textContent = 'Проверка завершена. Коллизии: ' + centerBlocked + '/' + centerTotal + '; FPS: ' + (fps || 'сбор данных…') + '; ошибок: ' + errors.length;
    window.__SPACE_MYSTERY_TEST_REPORT__ = result;
    runButton.disabled = false;
    running = false;
    return result;
  }

  async function runMovementTest() {
    if (movementTest) return;
    if (!api.isMatchStarted()) {
      status.textContent = 'Сначала начни матч и появись на карте';
      return;
    }
    const start = api.getPosition();
    if (Math.abs(start.x) > 4 || start.z < -27 || start.z > -19) {
      status.textContent = 'Для безопасного теста вернись в центр кафетерия';
      return;
    }
    movementTest = true;
    moveButton.disabled = true;
    runButton.disabled = true;
    const points = [
      { x: start.x + 1.5, z: start.z },
      { x: start.x + 1.5, z: start.z + 1.5 },
      { x: start.x, z: start.z + 1.5 },
      { x: start.x, z: start.z }
    ];
    const trace = [];
    let completed = 0;
    let failure = null;
    try {
      for (const point of points) {
        const began = performance.now();
        while (performance.now() - began < 5000) {
          const p = api.getPosition();
          const dx = point.x - p.x, dz = point.z - p.z;
          const distance = Math.hypot(dx, dz);
          if (distance < 0.22) { completed++; break; }
          api.setTestInput(dx / distance, dz / distance);
          await new Promise(resolve => setTimeout(resolve, 16));
        }
        api.setTestInput(0, 0);
        const p = api.getPosition();
        trace.push({
          target: { x: Number(point.x.toFixed(2)), z: Number(point.z.toFixed(2)) },
          actual: { x: Number(p.x.toFixed(2)), z: Number(p.z.toFixed(2)) },
          reached: Math.hypot(point.x - p.x, point.z - p.z) < 0.22
        });
        if (!trace[trace.length - 1].reached) {
          failure = 'Не удалось достичь контрольной точки — возможна блокировка или остановка движения';
          break;
        }
      }
    } finally {
      api.setTestInput(0, 0);
      movementTest = false;
      moveButton.disabled = false;
      runButton.disabled = false;
    }
    const result = {
      timestamp: new Date().toISOString(),
      game: 'Space Mystery',
      test: 'movement-route',
      start: { x: Number(start.x.toFixed(2)), z: Number(start.z.toFixed(2)) },
      checkpointsCompleted: completed,
      checkpointsTotal: points.length,
      passed: completed === points.length && !failure,
      failure,
      trace,
      note: 'Автоматический маршрут по небольшому квадрату внутри кафетерия; игровой матч должен быть запущен.'
    };
    window.__SPACE_MYSTERY_MOVEMENT_REPORT__ = result;
    window.__SPACE_MYSTERY_TEST_REPORT__ = {
      ...(window.__SPACE_MYSTERY_TEST_REPORT__ || {}),
      movementTest: result
    };
    status.textContent = result.passed
      ? 'Маршрут пройден: ' + completed + '/' + points.length
      : 'Маршрут: ' + completed + '/' + points.length + '. ' + (failure || 'Тест остановлен');
  }

  moveButton.addEventListener('click', runMovementTest);

  runButton.addEventListener('click', () => {
    status.textContent = 'Сбор метрик…';
    setTimeout(runChecks, 1500);
  });
  copyButton.addEventListener('click', async () => {
    const report = window.__SPACE_MYSTERY_TEST_REPORT__;
    if (!report) { status.textContent = 'Сначала нажми «Проверить»'; return; }
    const json = JSON.stringify(report, null, 2);
    try {
      await navigator.clipboard.writeText(json);
      status.textContent = 'Отчёт скопирован. Вставь его сюда.';
    } catch {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'space-mystery-test-report.json'; a.click();
      URL.revokeObjectURL(url);
      status.textContent = 'Отчёт сохранён в файл.';
    }
  });
}
