/* ============================================================
   PULSE AIM · audio.js
   模块 3:WebAudio 合成音效(全部实时合成,无音频文件)
   ============================================================ */
'use strict';

const Audio = {
  ctx: null, master: null,
  init() {
    if (this.ctx) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = CONFIG.volume;
      this.master.connect(this.ctx.destination);
    } catch (e) { /* 音频不可用时静默 */ }
  },
  ensure() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },
  /* 单音 blip:频率包络 + 短促增益包络 */
  blip(f0, f1, dur, type, vol, delay) {
    type = type || 'sine'; vol = vol || 0.4; delay = delay || 0;
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, f0), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.005);      // 5ms 起音
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.03); // 包络收尾
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.08);
  },
  playHit(perfect) {                       // 命中:880→1320 上扬 blip
    this.ensure();
    this.blip(880, 1320, 0.09, 'triangle', 0.4);
    if (perfect) {                          // 精准:双音叠加更高频
      this.blip(1320, 1760, 0.08, 'sine', 0.3, 0);
      this.blip(1760, 2200, 0.10, 'sine', 0.25, 0.035);
    }
  },
  playMiss() { this.ensure(); this.blip(180, 140, 0.18, 'sine', 0.45); },   // 未中:低频闷响
  playTimeout() { this.ensure(); this.blip(620, 150, 0.28, 'triangle', 0.32); }, // 目标超时:下滑音
  playCombo() {                              // combo 满 10:短琶音
    this.ensure();
    [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { this.blip(f, f, 0.09, 'triangle', 0.3, i * 0.07); }, this);
  },
  playCount(n) { this.ensure(); this.blip(440 + n * 160, 440 + n * 160, 0.09, 'square', 0.16); },
  playGo() { this.ensure(); this.blip(660, 1320, 0.22, 'triangle', 0.4); },
  playResult(grade) {                        // 结算:按评级演奏音阶
    this.ensure();
    const seq = {
      S: [523.25, 659.25, 783.99, 1046.5, 1318.5],
      A: [523.25, 659.25, 783.99, 1046.5],
      B: [392.0, 493.88, 587.33, 783.99],
      C: [329.63, 392.0, 493.88],
      D: [261.63, 196.0],
    }[grade] || [261.63];
    seq.forEach(function (f, i) { this.blip(f, f, 0.16, 'triangle', 0.32, i * 0.11); }, this);
  },
};
