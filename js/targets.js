/* ============================================================
   PULSE AIM · targets.js
   模块 6:目标系统(发光球体 + 同心环 + 光晕 + 甩枪警示环)
   ============================================================ */
'use strict';

const targets = [];           // 目标池(最多 3 个)
let flickTarget = null;       // Flick 模式当前目标

function initTargets() {
  const targetTex = makeTargetTexture();
  const glowTex = makeGlowTexture();
  const ringTex = makeRingTexture();
  for (let i = 0; i < 3; i++) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 28, 20),
      new THREE.MeshBasicMaterial({ map: targetTex })
    );
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xF99E1A, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    const warn = new THREE.Sprite(new THREE.SpriteMaterial({
      map: ringTex, color: 0x59C3FF, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    mesh.visible = false; glow.visible = false; warn.visible = false;
    mesh.add(glow); mesh.add(warn);
    scene.add(mesh);
    targets.push({
      mesh, glow, warn,
      radius: 0.35, alive: false,
      spawnTime: 0, baseScale: 1,
      /* 通用运动 */
      dir: new THREE.Vector3(0, 0, -1), speed: 4, speedTarget: 4, wp: new THREE.Vector3(),
      /* 跳跃式(巴蒂斯特) */
      anchor: new THREE.Vector3(), rightVec: new THREE.Vector3(),
      hx: 0, hdir: 1, hspeed: 3, air: true, vy: 5, phaseY: 0, groundT: 0, groundY: 0.6,
      /* 滑行式 */
      floatPhase: 0,
    });
  }
}

/* 生成目标位置:
   opts.near  → 贴近视线中心(Micro)
   opts.flick → 视线偏转 8°~30°(Flick)
   opts.zone  → 限制在前方球形活动区(Tracking) */
function genPos(opts) {
  opts = opts || {};
  const camPos = camera.position;
  camera.getWorldDirection(tmpV1);
  for (let i = 0; i < 160; i++) {
    let yaw, pitch;
    if (opts.near) {
      yaw = rand(-7, 7) * DEG;
      pitch = rand(-5, 5) * DEG;
    } else {
      yaw = rand(-1, 1) * CONFIG.yawRange * DEG;
      pitch = rand(CONFIG.pitchRange[0], CONFIG.pitchRange[1]) * DEG;
    }
    const dist = rand(CONFIG.targetDist[0], CONFIG.targetDist[1]);
    tmpV2.set(0, 0, -1).applyEuler(tmpE.set(pitch, yaw, 0, 'YXZ')).multiplyScalar(dist);
    const p = tmpV3.copy(camPos).add(tmpV2);
    /* 目标中心最低高度:避免球体穿入地板 */
    if (p.y < CONFIG.minTargetY) continue;
    /* 任意两目标间距 ≥ 2.5m */
    let ok = true;
    for (const t of targets) {
      if (t.alive && t.mesh.position.distanceTo(p) < CONFIG.minGap) { ok = false; break; }
    }
    if (!ok) continue;
    /* Flick:偏转 8°~30° */
    if (opts.flick) {
      const theta = Math.acos(clamp(tmpV1.dot(tmpV2.clone().normalize()), -1, 1));
      if (theta < CONFIG.flickWindow[0] * DEG || theta > CONFIG.flickWindow[1] * DEG) continue;
    }
    /* Tracking:前方球形区域(以前方 11m 为球心) */
    if (opts.zone) {
      const center = tmpV3.copy(camPos).addScaledVector(tmpV1, 11);
      if (p.distanceTo(center) > CONFIG.trackingZone) continue;
    }
    return p;
  }
  /* 兜底:正前方 11m,并钳制最低高度 */
  const fb = tmpV3.copy(camPos).add(tmpV1.clone().multiplyScalar(11));
  fb.y = Math.max(fb.y, CONFIG.minTargetY);
  return fb;
}

function spawnTarget(tg, opts) {
  opts = opts || {};
  tg.alive = false;                 // 先标记不在场,生成位置时排除自身旧位置
  const pos = genPos(opts);
  tg.mesh.position.copy(pos);
  tg.radius = opts.radius !== undefined ? opts.radius : MODES[mode].radius;
  tg.baseScale = tg.radius;
  tg.alive = true;
  tg.spawnTime = runClock;
  tg.mesh.visible = true;
  tg.glow.visible = true;
  tg.warn.visible = false;
  tg.mesh.scale.setScalar(0.001);
  /* 跟枪目标按风格初始化运动参数 */
  if (mode === 'tracking') initTrackingMotion(tg);
}

function killTarget(tg, isMiss) {
  if (!tg.alive) return;
  tg.alive = false;
  tg.mesh.visible = false;
  tg.glow.visible = false;
  tg.warn.visible = false;
  if (isMiss) {
    stats.misses++;
    combo = 0;
    Audio.playTimeout();
    spawnBurst(tg.mesh.position, 0x59C3FF, 0.6);
  }
}

/* Tracking 目标按风格初始化:
   'jump'  跳跃式(巴蒂斯特):地面左右往返 + 抛物线跳跃
   'glide' 滑行式(法老之鹰/朱诺):空中滑行 + 快速变向 */
function initTrackingMotion(tg) {
  if (trackingStyle === 'jump') {
    camera.updateMatrixWorld();
    /* 锚点:正前方 10.5m、水平偏移 ±1.5m,固定在地面高度 */
    camera.getWorldDirection(tmpV1);
    tmpV1.y = 0; tmpV1.normalize();
    tmpV2.setFromMatrixColumn(camera.matrixWorld, 0);
    tmpV2.y = 0; tmpV2.normalize();
    tg.anchor.copy(camera.position).addScaledVector(tmpV1, 10.5).addScaledVector(tmpV2, rand(-1.5, 1.5));
    tg.anchor.y = CONFIG.minTargetY;
    tg.rightVec.copy(tmpV2);
    tg.groundY = CONFIG.minTargetY;
    tg.hx = 0;
    tg.hdir = Math.random() < 0.5 ? -1 : 1;
    tg.hspeed = rand(2.4, 4.2);
    tg.air = true;
    tg.vy = rand(4.4, 6.4);        // 起跳初速度 → 跳跃高度 0.5~1.1m
    tg.phaseY = 0;
    tg.groundT = 0;
    tg.mesh.position.copy(tg.anchor);
  } else {
    tg.speed = tg.speedTarget = rand(CONFIG.trackingSpeed[0], CONFIG.trackingSpeed[1]);
    tg.dir.set(rand(-1, 1), rand(-0.5, 0.5), -1).normalize();
    tg.floatPhase = rand(0, 10);
    pickWaypoint(tg);
  }
}

/* 跳跃式(巴蒂斯特):左右往返 + 重力抛物线,跳跃中随机换向 */
function moveJump(tg, dt) {
  tg.hx += tg.hdir * tg.hspeed * dt;
  const zx = CONFIG.jumpZoneX;
  if (tg.hx > zx) { tg.hx = zx; tg.hdir = -1; }
  if (tg.hx < -zx) { tg.hx = -zx; tg.hdir = 1; }
  if (tg.air) {
    tg.vy -= CONFIG.jumpGravity * dt;
    tg.phaseY += tg.vy * dt;
    if (tg.phaseY <= 0) {          // 落地,短暂停顿
      tg.phaseY = 0; tg.air = false;
      tg.groundT = rand(0.06, 0.24);
    }
  } else {
    tg.groundT -= dt;
    if (tg.groundT <= 0) {         // 起跳
      tg.air = true;
      tg.vy = rand(4.4, 6.4);
      if (Math.random() < 0.45) tg.hdir *= -1;   // 跳跃中换向
      tg.hspeed = rand(2.4, 4.2);
    }
  }
  tg.mesh.position.copy(tg.anchor).addScaledVector(tg.rightVec, tg.hx);
  tg.mesh.position.y = tg.groundY + tg.phaseY;
}

/* 滑行式(法老之鹰/朱诺):waypoint 高频更新 + 快速转向 + 速度波动 + 空中起伏 */
function moveGlide(tg, dt) {
  tmpV1.copy(tg.wp).sub(tg.mesh.position);
  if (tmpV1.length() < 0.8 || Math.random() < dt * 0.5) {
    pickWaypoint(tg);                 // 内部会改写 tmpV1,需重新计算方向
    tmpV1.copy(tg.wp).sub(tg.mesh.position);
  }
  tmpV1.normalize();
  tg.dir.lerp(tmpV1, Math.min(1, dt * 3.4)).normalize();   // 快速变向
  tg.speed += (tg.speedTarget - tg.speed) * Math.min(1, dt * 1.8);  // 急停/加速
  tg.mesh.position.addScaledVector(tg.dir, tg.speed * dt);
  tg.floatPhase += dt;
  tg.mesh.position.y += Math.sin(tg.floatPhase * 3.2) * 0.55 * dt;  // 空中飘浮起伏
}

/* 按风格分派跟枪运动 */
function trackingMove(tg, dt) {
  if (trackingStyle === 'jump') moveJump(tg, dt);
  else moveGlide(tg, dt);
  tg.glow.position.copy(tg.mesh.position);
  tg.warn.position.copy(tg.mesh.position);
}

/* 滑行式 waypoint:限制在前方球形活动区 */
function pickWaypoint(tg) {
  tg.wp.copy(genPos({ zone: true }));
  tg.speedTarget = rand(CONFIG.trackingSpeed[0], CONFIG.trackingSpeed[1]);
}

/* 按模式生成初始目标 */
function setupMode() {
  for (const t of targets) killTarget(t, false);
  flickTarget = null;
  const M = MODES[mode];
  if (mode === 'gridshot') {
    for (let i = 0; i < M.count; i++) spawnTarget(targets[i], {});
  } else if (mode === 'flick') {
    spawnFlickTarget();
  } else if (mode === 'tracking') {
    spawnTarget(targets[0], { zone: true });
  } else if (mode === 'micro') {
    spawnTarget(targets[0], { near: true, radius: M.radius });
  }
}
function spawnFlickTarget() {
  flickTarget = targets[0];
  spawnTarget(flickTarget, { flick: true });
}

/* 目标每帧更新:出生弹性动画 / 甩枪超时 / 跟枪移动 */
function updateTargets(dt) {
  for (const tg of targets) {
    if (!tg.alive) continue;
    const age = runClock - tg.spawnTime;
    /* 出生弹性放大 */
    const bt = clamp(age * 4, 0, 1);
    const s = Math.max(0.001, easeOutBack(bt) * tg.baseScale);
    tg.mesh.scale.setScalar(s);
    tg.glow.scale.setScalar(s * 4.4);
    if (mode === 'flick' && tg === flickTarget) {
      /* 甩枪:1.2s 未命中消失记 miss */
      if (age > CONFIG.flickTimeout) {
        killTarget(tg, true);
        spawnFlickTarget();
        continue;
      }
      /* 警示环随时间收缩提示 */
      const p = clamp(age / CONFIG.flickTimeout, 0, 1);
      tg.warn.visible = true;
      tg.warn.scale.setScalar((1.9 - 0.9 * p) * tg.radius * 2);
      tg.warn.material.opacity = 0.75 * (1 - p);
    }
    if (mode === 'tracking') trackingMove(tg, dt);
  }
}
