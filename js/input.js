/* ============================================================
   PULSE AIM · input.js
   模块 9:Pointer Lock 瞄准、射击判定、设置面板绑定
   ============================================================ */
'use strict';

function requestLock() {
  if (document.pointerLockElement || lockPending) return;
  lockPending = true;
  try {
    const p = renderer.domElement.requestPointerLock({ unadjustedMovement: true });
    if (p && p.catch) p.catch(function () { lockPending = false; renderer.domElement.requestPointerLock(); });
  } catch (e) {
    try { renderer.domElement.requestPointerLock(); } catch (e2) { /* 忽略 */ }
    lockPending = false;
  }
}

/* 精确射线-球求交(禁止吸附,纯几何) */
function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const oxc = ox - cx, oyc = oy - cy, ozc = oz - cz;
  const b = oxc * dx + oyc * dy + ozc * dz;
  const c = oxc * oxc + oyc * oyc + ozc * ozc - r * r;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t > 0.05 ? { t: t } : null;
}

/* 射击(左键):Raycaster 从屏幕中心发射,与目标球体精确求交 */
function fire() {
  if (state !== 'running' || mode === 'tracking') return;
  const o = camera.position;
  camera.getWorldDirection(tmpV1).normalize();
  const dx = tmpV1.x, dy = tmpV1.y, dz = tmpV1.z;

  stats.shots++;
  let hitInfo = null;                       // 命中的最近目标
  let minTheta = Infinity;                  // 最近角距(用于误差统计)

  for (const tg of targets) {
    if (!tg.alive) continue;
    const c = tg.mesh.position;
    /* 角度误差:theta = acos((v·t)/(|v||t|)) */
    tmpV2.copy(c).sub(o);
    const dist = tmpV2.length();
    const theta = Math.acos(clamp((dx * tmpV2.x + dy * tmpV2.y + dz * tmpV2.z) / dist, -1, 1));
    if (theta < minTheta) minTheta = theta;
    /* 精确球体求交 */
    const hit = raySphere(o.x, o.y, o.z, dx, dy, dz, c.x, c.y, c.z, tg.radius);
    if (hit && (!hitInfo || hit.t < hitInfo.t)) hitInfo = { t: hit.t, theta: theta, target: tg };
  }

  stats.thetaSum += minTheta; stats.thetaN++;
  if (hitInfo) onHit(hitInfo.target, hitInfo.theta);
  else onMiss();
}

function onHit(tg, theta) {
  stats.hits++;
  const dist = camera.position.distanceTo(tg.mesh.position);
  const angRadius = Math.atan2(tg.radius, dist);          // 目标角半径
  const perfect = theta < angRadius * 0.5;                // 精准:误差 < 角半径一半

  stats.killSum += runClock - tg.spawnTime; stats.killN++;

  combo++;
  bestCombo = Math.max(bestCombo, combo);
  const mult = 1 + Math.min(combo, CONFIG.comboMax) * CONFIG.comboStep;  // 倍率上限 x2.0
  const pts = Math.round(100 * mult + (perfect ? CONFIG.perfectBonus : 0));
  score += pts;

  Audio.playHit(perfect);
  spawnBurst(tg.mesh.position, perfect ? 0xffffff : 0xF99E1A);
  crosshairFlash();
  if (combo > 0 && combo % 10 === 0) Audio.playCombo();

  if (mode === 'gridshot') {
    spawnTarget(tg, {});                      // 命中即刻新位置重生
  } else if (mode === 'flick') {
    killTarget(tg, false);
    spawnFlickTarget();                       // 立即出现下一个目标
  } else if (mode === 'micro') {
    spawnTarget(tg, { near: true, radius: MODES.micro.radius });
  }
}

function onMiss() {
  combo = 0;
  Audio.playMiss();
  if (mode === 'flick' && flickTarget && flickTarget.alive) {
    /* 甩枪:一枪未中目标即消失,记 miss */
    killTarget(flickTarget, true);
    spawnFlickTarget();
  }
}

/* ---- 输入绑定 ---- */
function bindInput() {
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });   // 禁用右键菜单
  document.addEventListener('mousemove', function (e) {
    if (!locked || (state !== 'running' && state !== 'countdown')) return;
    /* 旋转增量:Δyaw = -movementX * sens * 0.0066 * PI/180(OW 口径) */
    const f = CONFIG.sens * CONFIG.yawConst * DEG;
    camRot.y -= e.movementX * f;
    camRot.x -= e.movementY * f;
    camRot.x = clamp(camRot.x, -CONFIG.pitchClamp * DEG, CONFIG.pitchClamp * DEG);
    camera.rotation.x = camRot.x;
    camera.rotation.y = camRot.y;
  });
  document.addEventListener('mousedown', function (e) {
    if (e.button !== 0) return;
    if (state === 'running' && mode === 'tracking') lockHeld = true;
    else fire();
  });
  document.addEventListener('mouseup', function (e) { if (e.button === 0) lockHeld = false; });
  document.addEventListener('click', function () {
    if (!locked && (state === 'running' || state === 'countdown')) requestLock();
  });
  document.addEventListener('pointerlockchange', function () {
    locked = document.pointerLockElement === renderer.domElement;
    lockPending = false;
    if (!locked && (state === 'running' || state === 'countdown')) pauseTrain();
  });
  /* 页面失焦自动暂停 */
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && (state === 'running' || state === 'countdown')) pauseTrain();
  });

  /* ---- 设置面板 ---- */
  const inDpi = $('in-dpi'), inSens = $('in-sens'), inCm = $('in-cm360');
  const syncCm = function () { inCm.value = ((360 * 2.54) / (CONFIG.yawConst * CONFIG.sens * CONFIG.dpi)).toFixed(1); };
  inDpi.addEventListener('input', function () {
    CONFIG.dpi = Math.max(100, parseFloat(inDpi.value) || 800);
    syncCm();
  });
  inSens.addEventListener('input', function () {
    CONFIG.sens = Math.max(0.1, parseFloat(inSens.value) || 5);
    syncCm();
  });
  inCm.addEventListener('input', function () {   // 反向输入 cm/360 → OW 灵敏度
    const cm = parseFloat(inCm.value);
    if (cm > 0) {
      CONFIG.sens = (360 * 2.54) / (CONFIG.yawConst * CONFIG.dpi * cm);
      inSens.value = CONFIG.sens.toFixed(2);
    }
  });
  $('in-fov').addEventListener('input', function (e) {
    CONFIG.fov = parseFloat(e.target.value);
    $('fov-val').textContent = CONFIG.fov + '°';
    applyFov(); camera.updateProjectionMatrix();
  });
  $('in-ch-color').addEventListener('input', function (e) { CONFIG.crosshair.color = e.target.value; applyCrosshair(); });
  $('in-ch-len').addEventListener('input', function (e) { CONFIG.crosshair.len = parseFloat(e.target.value); $('ch-len-val').textContent = e.target.value; applyCrosshair(); });
  $('in-ch-thick').addEventListener('input', function (e) { CONFIG.crosshair.thick = parseFloat(e.target.value); $('ch-thick-val').textContent = e.target.value; applyCrosshair(); });
  $('in-ch-dot').addEventListener('change', function (e) { CONFIG.crosshair.dot = e.target.checked; applyCrosshair(); });
  $('in-vol').addEventListener('input', function (e) {
    CONFIG.volume = parseFloat(e.target.value) / 100;
    $('vol-val').textContent = e.target.value;
    if (Audio.master) Audio.master.gain.value = CONFIG.volume;
  });

  /* ---- 菜单 / 流程按钮 ---- */
  buildModeCards();
  $('btn-start').addEventListener('click', function () {
    Audio.ensure();
    startTraining(mode);
  });
  $('btn-resume').addEventListener('click', function () { Audio.ensure(); resumeTrain(); });
  $('btn-restart').addEventListener('click', function () { Audio.ensure(); startTraining(mode); });
  $('btn-quit').addEventListener('click', function () { state = 'menu'; showOnly('menu'); hide(ui.crosshair); });
  $('btn-retry').addEventListener('click', function () { Audio.ensure(); startTraining(mode); });
  $('btn-modes').addEventListener('click', function () { state = 'menu'; showOnly('menu'); hide(ui.crosshair); });
}
