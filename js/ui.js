/* ============================================================
   PULSE AIM · ui.js
   模块 8:DOM 引用、准星、HUD、界面流程(菜单/倒计时/暂停/结算)
   ============================================================ */
'use strict';

const $ = (id) => document.getElementById(id);
const ui = {
  menu: $('menu'), hud: $('hud'), countdown: $('countdown'),
  pause: $('pause'), results: $('results'), crosshair: $('crosshair'),
  cdNum: $('cd-num'), hudScore: $('hud-score'), hudCombo: $('hud-combo'),
  hudTime: $('hud-time'), hudBar: $('hud-bar-fill'), hudMode: $('hud-mode'),
  hudAcc: $('hud-acc'), hudErr: $('hud-err'), hudKill: $('hud-kill'), hudOn: $('hud-ontarget'),
};
function show(el) { el.classList.remove('hidden'); }
function hide(el) { el.classList.add('hidden'); }
function showOnly(name) {
  hide(ui.menu); hide(ui.hud); hide(ui.countdown); hide(ui.pause); hide(ui.results);
  if (name === 'menu') show(ui.menu);
  else if (name === 'hud') show(ui.hud);
  else if (name === 'countdown') { show(ui.countdown); show(ui.hud); }
  else if (name === 'pause') show(ui.pause);
  else if (name === 'results') show(ui.results);
}

/* ---- 准星(四线 + 中心点,可调) ---- */
function applyCrosshair() {
  const ch = CONFIG.crosshair;
  const el = ui.crosshair;
  el.style.setProperty('--chc', ch.color);
  el.style.setProperty('--chl', ch.len + 'px');
  el.style.setProperty('--cht', ch.thick + 'px');
  el.style.setProperty('--chg', ch.gap + 'px');
  el.querySelector('.ch.dot').style.display = ch.dot ? 'block' : 'none';
}
let flashTimer = 0;
function crosshairFlash() {
  ui.crosshair.classList.add('flash');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(function () { ui.crosshair.classList.remove('flash'); }, 110);
}

/* ---- HUD 实时刷新 ---- */
let lastComboShown = -1;
function updateHUD() {
  const M = MODES[mode];
  ui.hudMode.textContent = M.en + (mode === 'tracking' ? ' · ' + (trackingStyle === 'jump' ? '跳跃' : '滑行') : '');
  ui.hudScore.textContent = fmt(score);
  const remain = Math.max(0, M.dur - runClock);
  ui.hudTime.textContent = Math.ceil(remain);
  ui.hudTime.classList.toggle('warn', remain <= 5);
  ui.hudBar.style.width = (clamp(1 - runClock / M.dur, 0, 1) * 100) + '%';
  /* combo */
  if (combo >= 2) {
    const mult = 1 + Math.min(combo, CONFIG.comboMax) * CONFIG.comboStep;
    ui.hudCombo.textContent = 'COMBO ×' + combo + '  ·  倍率 ×' + mult.toFixed(2);
    show(ui.hudCombo);
    if (combo !== lastComboShown) {
      ui.hudCombo.classList.remove('bump');
      void ui.hudCombo.offsetWidth;
      ui.hudCombo.classList.add('bump');
      lastComboShown = combo;
    }
  } else { hide(ui.hudCombo); lastComboShown = -1; }
  /* 实时统计 */
  const acc = stats.shots ? (stats.hits / stats.shots * 100) : 0;
  ui.hudAcc.textContent = stats.shots ? acc.toFixed(1) + '%' : '--';
  ui.hudErr.textContent = stats.thetaN ? (stats.thetaSum / stats.thetaN * 180 / Math.PI).toFixed(2) + '°' : '--';
  ui.hudKill.textContent = stats.killN ? fmt(stats.killSum / stats.killN * 1000) + 'ms' : '--';
  if (mode === 'tracking') {
    const rt = stats.runTime ? stats.inTarget / stats.runTime * 100 : 0;
    ui.hudOn.textContent = rt.toFixed(1) + '%';
    ui.hudOn.classList.add('hot');
  } else { ui.hudOn.textContent = '--'; ui.hudOn.classList.remove('hot'); }
}

/* ---- 界面流程:菜单 → 倒计时 → 训练 → 暂停 → 结算 ---- */
let countdownLast = -1;

function startTraining(m) {
  mode = m;
  /* 重置相机朝向与计时 */
  camRot.x = 0; camRot.y = 0;
  camera.rotation.set(0, 0, 0);
  runClock = 0;
  combo = 0; bestCombo = 0; score = 0;
  Object.assign(stats, { shots: 0, hits: 0, misses: 0, thetaSum: 0, thetaN: 0, killSum: 0, killN: 0, inTarget: 0, comboSeconds: 0, runTime: 0 });
  setupMode();
  state = 'countdown';
  countdownLast = -1;
  ui.cdNum.textContent = '3';
  ui.cdNum.classList.remove('go');
  showOnly('countdown');
  show(ui.crosshair);
  applyCrosshair();
  updateHUD();
  requestLock();
}

/* 倒计时数字重播动画 */
function replayCd() {
  ui.cdNum.style.animation = 'none';
  void ui.cdNum.offsetWidth;
  ui.cdNum.style.animation = '';
}

function beginRun() {
  state = 'running';
  stats.runTime = 0;
  showOnly('hud');                 // 隐藏倒计时层(GO 消失)
  /* 重置所有目标出生时间,确保弹性动画完整 */
  for (const t of targets) { if (t.alive) { t.spawnTime = runClock; t.mesh.scale.setScalar(0.001); } }
  updateHUD();
}

function endRun() {
  state = 'results';
  if (document.pointerLockElement) document.exitPointerLock();
  stats.runTime = runClock;
  currentGrade = gradeFor();
  saveBest();
  showResults();
}

function pauseTrain() {
  if (state !== 'running' && state !== 'countdown') return;
  pausedFrom = state;
  state = 'paused';
  const M = MODES[mode];
  $('pause-info').innerHTML = '当前得分 <b>' + fmt(score) + '</b> · 剩余 <b>' + Math.max(0, Math.ceil(M.dur - runClock)) + 's</b>';
  showOnly('pause');
}

function resumeTrain() {
  state = pausedFrom;
  showOnly(pausedFrom === 'running' ? 'hud' : 'countdown');
  show(ui.crosshair);
  updateHUD();
  requestLock();
}

/* ---- 结算面板 ---- */
function showResults() {
  const M = MODES[mode];
  showOnly('results');
  hide(ui.crosshair);
  const acc = stats.shots ? stats.hits / stats.shots * 100 : 0;
  const avgErr = stats.thetaN ? stats.thetaSum / stats.thetaN * 180 / Math.PI : 0;
  const avgKill = stats.killN ? stats.killSum / stats.killN * 1000 : 0;
  const onTarget = stats.runTime ? stats.inTarget / stats.runTime * 100 : 0;

  $('res-grade').textContent = currentGrade;
  $('res-grade').className = 'grade-letter g' + currentGrade;
  $('res-mode').textContent = M.en + ' · ' + M.name + (mode === 'tracking' ? ' · ' + (trackingStyle === 'jump' ? '跳跃' : '滑行') : '');
  $('res-score').textContent = fmt(score);

  const rows = [];
  rows.push({ k: '命中率', v: (mode === 'tracking' ? (onTarget.toFixed(1) + '%') : (stats.shots ? acc.toFixed(1) + '%' : '--')), note: mode === 'tracking' ? '在靶率' : '' });
  rows.push({ k: '平均角度误差', v: avgErr ? avgErr.toFixed(2) + '°' : '--', note: '' });
  if (mode === 'tracking') {
    rows.push({ k: '在靶率', v: onTarget.toFixed(1) + '%', note: '' });
    rows.push({ k: '平均击杀耗时', v: '—', note: '持续锁定模式' });
  } else {
    rows.push({ k: '平均击杀耗时', v: avgKill ? fmt(avgKill) + ' ms' : '--', note: mode === 'flick' ? '平均反应' : '' });
    rows.push({ k: '最高连击', v: '×' + bestCombo, note: '' });
  }
  $('res-data').innerHTML = rows.map(function (r) {
    return '<div class="dg-item"><div class="k">' + r.k + (r.note ? ' <span style="color:#F99E1A">' + r.note + '</span>' : '') + '</div><div class="v">' + r.v + '</div></div>';
  }).join('');

  /* 历史最佳对比 */
  const prev = bests[mode];
  const isNew = !prev || score > prev.score;
  $('res-new').classList.toggle('hidden', !isNew);
  $('res-best').innerHTML = '历史最佳 <b>' + fmt(prev ? prev.score : 0) + '</b> 分 · 评级 <b>' + (prev ? prev.grade : '—') + '</b> · ' + new Date().toLocaleDateString('zh-CN');

  Audio.playResult(currentGrade);
}

/* ---- 模式卡片构建与选中 ---- */
function buildModeCards() {
  const g = $('mode-grid');
  g.innerHTML = Object.keys(MODES).map(function (k) {
    const M = MODES[k];
    const b = bests[k];
    /* 跟枪卡片附带运动风格切换(跳跃/滑行) */
    const styleHtml = (k === 'tracking') ?
      '<div class="mc-style">' +
        '<span class="ms-btn' + (trackingStyle === 'jump' ? ' active' : '') + '" data-style="jump">跳跃</span>' +
        '<span class="ms-btn' + (trackingStyle === 'glide' ? ' active' : '') + '" data-style="glide">滑行</span>' +
      '</div>' : '';
    return '<button class="mode-card' + (k === mode ? ' active' : '') + '" data-mode="' + k + '">' +
      '<div class="mc-head"><span class="mc-num">' + M.num + '</span><span class="mc-en">' + M.en + '</span></div>' +
      '<h3>' + M.name + '</h3><p>' + M.desc + '</p>' + styleHtml +
      '<div class="mc-foot"><span>最佳</span><b class="mc-best">' + fmt(b ? b.score : 0) + '</b><span class="mc-dur">' + M.dur + 's</span></div>' +
      '</button>';
  }).join('');
  g.querySelectorAll('.mode-card').forEach(function (el) {
    el.addEventListener('click', function () {
      mode = el.dataset.mode;
      g.querySelectorAll('.mode-card').forEach(function (x) { x.classList.toggle('active', x === el); });
    });
  });
  /* 跟枪风格切换:不冒泡触发卡片选中 */
  g.querySelectorAll('.mc-style .ms-btn').forEach(function (b) {
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      trackingStyle = b.dataset.style;
      if (mode !== 'tracking') {
        mode = 'tracking';
        g.querySelectorAll('.mode-card').forEach(function (x) { x.classList.toggle('active', x.dataset.mode === 'tracking'); });
      }
      g.querySelectorAll('.mc-style .ms-btn').forEach(function (x) { x.classList.toggle('active', x === b); });
    });
  });
}
