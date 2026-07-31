/* ============================================================
   PULSE AIM · fx.js
   模块 7:特效(命中爆裂粒子 + 冲击波环)
   ============================================================ */
'use strict';

const MAX_PARTICLES = 260;
let particles = null, pPos, pCol, pPool = [];
let shock = null, shockAge = 1;

function initFx() {
  /* 粒子系统:Points + 顶点颜色,additive */
  const geo = new THREE.BufferGeometry();
  pPos = new Float32Array(MAX_PARTICLES * 3);
  pCol = new Float32Array(MAX_PARTICLES * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  particles = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.09, vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  particles.frustumCulled = false;
  scene.add(particles);
  for (let i = 0; i < MAX_PARTICLES; i++) {
    pPool.push({ alive: false, age: 0, life: 1, pos: new THREE.Vector3(), vel: new THREE.Vector3(), r: 1, g: 1, b: 1 });
  }
  /* 冲击波:Sprite 环 */
  shock = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeRingTexture(), color: 0x59C3FF, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  shock.visible = false;
  scene.add(shock);
}

function spawnBurst(pos, color, scale) {
  scale = scale || 1;
  const c = new THREE.Color(color);
  let used = 0;
  for (const p of pPool) {
    if (p.alive) continue;
    p.alive = true;
    p.age = 0;
    p.life = rand(0.35, 0.65);
    p.pos.copy(pos).add(tmpV1.set(rand(-0.1, 0.1), rand(-0.1, 0.1), rand(-0.1, 0.1)));
    tmpV1.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
    p.vel.copy(tmpV1).multiplyScalar(rand(3, 9) * scale);
    p.r = c.r * rand(0.7, 1.2); p.g = c.g * rand(0.7, 1.2); p.b = c.b * rand(0.7, 1.2);
    if (++used >= 26) break;
  }
  /* 冲击波环 */
  shock.visible = true;
  shock.position.copy(pos);
  shock.material.color.setHex(color === 0xffffff ? 0xffffff : 0x59C3FF);
  shock.scale.setScalar(0.4);
  shock.material.opacity = 0.9;
  shockAge = 0;
}

function updateFx(dt) {
  for (const p of pPool) {
    if (!p.alive) continue;
    p.age += dt;
    if (p.age >= p.life) { p.alive = false; continue; }
    p.vel.y -= 6 * dt;                       // 轻微重力
    p.pos.addScaledVector(p.vel, dt);
    const k = 1 - p.age / p.life;
    const i = pPool.indexOf(p);
    pPos[i * 3] = p.pos.x; pPos[i * 3 + 1] = p.pos.y; pPos[i * 3 + 2] = p.pos.z;
    pCol[i * 3] = p.r * k; pCol[i * 3 + 1] = p.g * k; pCol[i * 3 + 2] = p.b * k;
  }
  particles.geometry.attributes.position.needsUpdate = true;
  particles.geometry.attributes.color.needsUpdate = true;
  /* 冲击波扩散 */
  if (shock.visible) {
    shockAge += dt;
    const life = 0.3;
    const k = shockAge / life;
    if (k >= 1) { shock.visible = false; shock.material.opacity = 0; }
    else {
      shock.scale.setScalar(0.4 + k * 2.4);
      shock.material.opacity = 0.9 * (1 - k);
    }
  }
}
