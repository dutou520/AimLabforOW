/* ============================================================
   PULSE AIM · main.js
   模块 10:主循环(requestAnimationFrame,一切运动乘 dt)
   ============================================================ */
'use strict';

let lastTs = 0;

function loop(ts) {
  requestAnimationFrame(loop);
  const dt = Math.min((ts - lastTs) / 1000, 0.05);   // 帧率无关,封顶 50ms
  lastTs = ts;

  if (state === 'menu') {
    /* 主菜单相机缓慢自转展示场景 */
    menuYaw += dt * 0.08;
    camera.rotation.y = menuYaw;
    animateDeco(dt);
  } else if (state === 'countdown') {
    runClock += dt;
    const remain = Math.max(0, 3 - runClock);
    const disp = Math.ceil(remain);
    if (disp !== countdownLast) {
      countdownLast = disp;
      if (disp >= 1) {
        ui.cdNum.textContent = String(disp);
        ui.cdNum.classList.remove('go');
        replayCd();
        Audio.playCount(disp);
      } else {
        ui.cdNum.textContent = 'GO';
        ui.cdNum.classList.add('go');
        replayCd();
        Audio.playGo();
      }
    }
    if (runClock >= 3) beginRun();
  } else if (state === 'running') {
    runClock += dt;
    stats.runTime = runClock;
    updateTargets(dt);
    if (mode === 'tracking') updateTracking(dt);
    updateFx(dt);
    updateHUD();
    if (runClock >= MODES[mode].dur) endRun();
  } else if (state === 'paused' || state === 'results') {
    animateDeco(dt);
  }

  renderer.render(scene, camera);
}

/* 跟枪:按住左键,射线与目标持续相交计在靶时间与得分 */
function updateTracking(dt) {
  const tg = targets[0];
  if (!tg.alive) return;
  camera.getWorldDirection(tmpV1).normalize();
  const o = camera.position;
  const hit = raySphere(o.x, o.y, o.z, tmpV1.x, tmpV1.y, tmpV1.z,
    tg.mesh.position.x, tg.mesh.position.y, tg.mesh.position.z, tg.radius);
  if (lockHeld && hit) {
    stats.inTarget += dt;
    stats.comboSeconds += dt;
    combo = Math.max(combo, Math.floor(stats.comboSeconds));
    bestCombo = Math.max(bestCombo, combo);
    const mult = 1 + Math.min(combo, CONFIG.comboMax) * CONFIG.comboStep;
    score += 100 * mult * dt;
    /* 平均角度误差(在靶采样) */
    tmpV2.copy(tg.mesh.position).sub(o).normalize();
    stats.thetaSum += Math.acos(clamp(tmpV1.dot(tmpV2), -1, 1));
    stats.thetaN++;
  } else {
    stats.comboSeconds = 0;
    combo = 0;
  }
}

/* ---- 初始化 ---- */
function init() {
  initScene();
  applyCrosshair();
  bindInput();
  hide($('loading'));
  showOnly('menu');
  lastTs = performance.now();
  requestAnimationFrame(loop);
}
init();
