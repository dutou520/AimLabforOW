/* ============================================================
   PULSE AIM · core.js
   模块 1:全局配置、模式元数据、状态、工具函数、历史最佳
   ============================================================ */
'use strict';

/* CONFIG — 所有可调参数集中于此 */
const CONFIG = {
  yawConst: 0.0066,          // 守望先锋 yaw 常数(度 / 鼠标计数)
  dpi: 800,                  // 鼠标 DPI
  sens: 5.0,                 // OW 口径灵敏度
  fov: 103,                  // 水平 FOV(OW 默认 103)
  pitchClamp: 85,            // 俯仰角钳制(度)
  targetDist: [8, 14],       // 目标生成距离范围(米)
  yawRange: 28,              // 目标生成 yaw 偏转 ±28°
  pitchRange: [-10, 18],     // 目标生成 pitch 范围(度)
  minGap: 2.5,               // 任意两目标最小间距(米)
  flickWindow: [8, 30],      // 甩枪目标相对视线的偏转角范围(度)
  flickTimeout: 1.2,         // 甩枪目标未命中消失时限(秒)
  trackingSpeed: [4.5, 8.5],   // 滑行式目标速度范围(m/s)
  trackingZone: 5.0,         // 跟枪目标活动球半径(米,以前方 11m 为球心)
  minTargetY: 0.6,           // 目标中心最低高度(米),防止球体穿入地板
  jumpZoneX: 2.8,            // 跳跃式目标横向活动半径(米)
  jumpGravity: 18,           // 跳跃式目标重力加速度(m/s²)
  comboMax: 20,              // combo 倍率封顶基数
  comboStep: 0.05,           // 每层 combo 倍率增量
  perfectBonus: 50,          // 精准命中额外分
  grades: {                  // 各模式评级阈值(自行设定,可调)
    gridshot: { s: 5200, a: 3600, b: 2400, c: 1300 },   // 按总分
    flick:    { s: 4800, a: 3300, b: 2200, c: 1200 },   // 按总分
    tracking: { s: 0.82, a: 0.68, b: 0.54, c: 0.40 },   // 按在靶率
    micro:    { s: 0.8,  a: 1.3,  b: 2.0,  c: 3.0 },    // 按平均角度误差(°),越小越好
  },
  crosshair: { color: '#59C3FF', len: 14, thick: 2, gap: 4, dot: true },
  volume: 0.6,
};

/* 训练模式元数据 */
const MODES = {
  gridshot: { name: '网格连射', en: 'GRIDSHOT', desc: '多目标循环 · 稳定输出', dur: 60, count: 3, radius: 0.35, num: '01' },
  flick:    { name: '甩枪',    en: 'FLICK',    desc: '快速锁定 · 一枪制敌',   dur: 60, count: 1, radius: 0.32, num: '02' },
  tracking: { name: '跟枪',    en: 'TRACKING', desc: '持续压制 · 保持锁定',   dur: 30, count: 1, radius: 0.40, num: '03' },
  micro:    { name: '微操',    en: 'MICRO',    desc: '极限精度 · 细枝末节',   dur: 60, count: 1, radius: 0.14, num: '04' },
};

/* ---- 全局状态 ---- */
let state = 'menu';            // menu | countdown | running | paused | results
let mode = 'gridshot';
let runClock = 0;              // 训练/倒计时已进行秒数(暂停时冻结)
let combo = 0, bestCombo = 0, score = 0;
let locked = false;            // Pointer Lock 是否激活
let lockHeld = false;          // Tracking 模式左键按住
let pausedFrom = 'running';    // 暂停前状态
let currentGrade = 'D';
let lockPending = false;       // Pointer Lock 请求进行中(防重复请求)
let trackingStyle = 'jump';    // 跟枪目标运动风格:'jump' 跳跃(巴蒂斯特) | 'glide' 滑行变向(法老之鹰/朱诺)

/* 统计 */
const stats = {
  shots: 0, hits: 0, misses: 0,
  thetaSum: 0, thetaN: 0,     // 角度误差(弧度)累计
  killSum: 0, killN: 0,       // 击杀耗时累计(ms 语义用秒累计)
  inTarget: 0,                // 在靶累计秒数
  comboSeconds: 0,            // 连续在靶秒数(Tracking)
  runTime: 0,
};

/* ---- 工具函数 ---- */
const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
/* 弹性出生缓动(目标 scale 动画) */
function easeOutBack(x) {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}
function fmt(n) { return Math.round(n).toLocaleString('zh-CN'); }

/* ---- localStorage 历史最佳 ---- */
const LS_KEY = 'pulseaim_bests_v1';
function loadBests() { try { return JSON.parse(localStorage.getItem(LS_KEY)) || {}; } catch (e) { return {}; } }
let bests = loadBests();
function saveBest() {
  try {
    bests[mode] = {
      score: score,
      grade: currentGrade,
      acc: stats.shots ? stats.hits / stats.shots : 0,
      err: stats.thetaN ? stats.thetaSum / stats.thetaN : 0,
      kill: stats.killN ? stats.killSum / stats.killN : 0,
      onTarget: stats.runTime ? stats.inTarget / stats.runTime : 0,
      date: Date.now(),
    };
    localStorage.setItem(LS_KEY, JSON.stringify(bests));
  } catch (e) { /* 存储不可用时忽略 */ }
}

/* 评级判定(按模式阈值) */
function gradeFor() {
  const c = CONFIG.grades[mode];
  if (mode === 'tracking') {
    const rt = stats.runTime ? stats.inTarget / stats.runTime : 0;
    if (rt >= c.s) return 'S'; if (rt >= c.a) return 'A'; if (rt >= c.b) return 'B'; if (rt >= c.c) return 'C'; return 'D';
  }
  if (mode === 'micro') {
    const err = stats.thetaN ? stats.thetaSum / stats.thetaN : 99;
    if (err <= c.s) return 'S'; if (err <= c.a) return 'A'; if (err <= c.b) return 'B'; if (err <= c.c) return 'C'; return 'D';
  }
  if (score >= c.s) return 'S'; if (score >= c.a) return 'A'; if (score >= c.b) return 'B'; if (score >= c.c) return 'C'; return 'D';
}
