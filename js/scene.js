/* ============================================================
   PULSE AIM · scene.js
   模块 5:Three.js 场景(暗色竞技场 + 发光网格 + 光带 + 雾)
   ============================================================ */
'use strict';

let renderer, scene, camera, camRot;
let menuYaw = 0;              // 主菜单相机缓慢自转
const tmpV1 = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3();
const tmpE = new THREE.Euler();

function initScene() {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  document.body.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a1420);
  scene.fog = new THREE.Fog(0x0a1420, 18, 70);

  camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 300);
  camera.position.set(0, 1.7, 0);
  camera.rotation.order = 'YXZ';            // 欧拉顺序 YXZ(pitch/yaw 分离)
  camRot = { x: 0, y: 0 };

  /* 灯光 */
  scene.add(new THREE.AmbientLight(0x2e4256, 1.1));
  const dir = new THREE.DirectionalLight(0xbfd9ff, 0.8);
  dir.position.set(12, 22, 8);
  scene.add(dir);

  /* 地面:半透明深色,突出发光网格线条 */
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(320, 320),
    new THREE.MeshStandardMaterial({ color: 0x0c1622, roughness: 0.92, metalness: 0.08, transparent: true, opacity: 0.35 })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  /* 发光网格地板 */
  const grid = new THREE.GridHelper(160, 80, 0x59C3FF, 0x16304a);
  grid.position.y = 0.02;
  scene.add(grid);

  /* 远处地平线光带(Canvas 渐变,additive) */
  const band = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 16),
    new THREE.MeshBasicMaterial({ map: makeBandTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true })
  );
  band.position.set(0, 3.5, -74);
  scene.add(band);
  const band2 = band.clone();
  band2.material = band.material.clone();
  band2.material.map = makeBandTexture(true);
  band2.position.set(0, 5.5, -86);
  band2.scale.set(1.2, 1, 1);
  scene.add(band2);

  /* 远处漂浮装饰菱形(现代科技感) */
  const decoColors = [0x59C3FF, 0xF99E1A, 0x59C3FF, 0xF99E1A, 0x59C3FF, 0xF99E1A];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.5 + Math.random() * 0.6, 0),
      new THREE.MeshBasicMaterial({ color: decoColors[i], transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    const a = (i / 6) * Math.PI * 2;
    m.position.set(Math.cos(a) * rand(16, 26), rand(2.5, 7), -rand(14, 34));
    m.userData = { phase: Math.random() * 10, base: m.position.y };
    scene.add(m);
  }

  /* 目标/特效系统挂到场景 */
  initTargets();
  initFx();

  window.addEventListener('resize', onResize);
  onResize();
}

/* ---- Canvas 纹理工厂 ---- */
function makeBandTexture(alt) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 64);
  if (alt) {
    grad.addColorStop(0, 'rgba(249,158,26,0)'); grad.addColorStop(0.5, 'rgba(249,158,26,0.55)'); grad.addColorStop(1, 'rgba(249,158,26,0)');
  } else {
    grad.addColorStop(0, 'rgba(89,195,255,0)'); grad.addColorStop(0.5, 'rgba(89,195,255,0.5)'); grad.addColorStop(1, 'rgba(89,195,255,0)');
  }
  g.fillStyle = grad; g.fillRect(0, 0, 512, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/* 目标同心环贴图:实心亮橙径向渐变 + 白色环线(避免半透明黑球) */
function makeTargetTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const cx = 128, cy = 128;
  /* 实心底:白亮中心 → 主橙 → 深橙,球体整体明亮醒目 */
  const grad = g.createRadialGradient(cx, cy, 4, cx, cy, 128);
  grad.addColorStop(0, '#fff6e0');
  grad.addColorStop(0.30, '#ffd27a');
  grad.addColorStop(0.62, '#F99E1A');
  grad.addColorStop(1, '#9c5c06');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  /* 白色同心环线 */
  const rings = [34, 58, 82, 106];
  for (const r of rings) {
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(255,255,255,0.92)';
    g.lineWidth = 5;
    g.stroke();
  }
  /* 中心亮心 */
  g.beginPath(); g.arc(cx, cy, 9, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/* 光晕:柔和橙色发光(中心不过曝,无白色亮点) */
function makeGlowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,178,84,0.42)');
  grad.addColorStop(0.45, 'rgba(249,158,26,0.20)');
  grad.addColorStop(1, 'rgba(249,158,26,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/* 冲击波圆环 */
function makeRingTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2);
  g.strokeStyle = '#ffffff'; g.lineWidth = 7; g.stroke();
  g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 3; g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  applyFov();                 // 重算垂直 FOV
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

/* FOV:输入为水平 FOV(OW 口径),换算成 Three 的垂直 FOV */
function applyFov() {
  const hf = CONFIG.fov * DEG;
  camera.fov = 2 * Math.atan(Math.tan(hf / 2) / camera.aspect) / DEG;
}

/* 装饰菱形缓慢旋转浮动 */
function animateDeco(dt) {
  for (const obj of scene.children) {
    if (obj.isMesh && obj.geometry.type === 'OctahedronGeometry') {
      obj.rotation.y += dt * 0.3;
      obj.rotation.x += dt * 0.18;
      obj.position.y = obj.userData.base + Math.sin(performance.now() / 900 + obj.userData.phase) * 0.35;
    }
  }
}
