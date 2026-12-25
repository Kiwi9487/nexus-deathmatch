/* 程序合成的音效：没有任何外部采样。启动时离线渲染成缓冲，播放只剩定位、遮挡与混响。
 * 分三条总线：sfx（世界）进压缩器；ui（命中、击杀反馈）独立，响起时把世界声压低一点，更有冲击力；amb 是环境声。 */
import { opt } from './options.js'
import { settings } from '../../src/config.js'

const rnd = (a, b) => a + Math.random() * (b - a)

/* 每把枪的音色：lo/hi 爆震滤波起止，thump 低频起止，crack 高频爆裂，mech 机械声，tail 户外尾音，sup 消音 */
const GUN = {
  nx4: { v: 1, dur: 0.13, hi: 5600, lo: 420, thump: [185, 46], crack: 1, mech: 1, tail: 0.55, drive: 3 },
  kv7: { v: 1.1, dur: 0.17, hi: 4300, lo: 300, thump: [150, 40], crack: 1.05, mech: 1.15, tail: 0.75, drive: 4.5 },
  b5: { v: 0.95, dur: 0.11, hi: 6400, lo: 520, thump: [205, 55], crack: 1.05, mech: 0.8, tail: 0.5, drive: 2.6 },
  d8: { v: 1.2, dur: 0.2, hi: 5200, lo: 280, thump: [140, 38], crack: 1.25, mech: 1, tail: 1, drive: 4 },
  s9: { v: 0.62, dur: 0.075, hi: 2500, lo: 380, thump: [170, 62], crack: 0.12, mech: 1.7, tail: 0.12, drive: 1.5, sup: 1 },
  p9: { v: 0.6, dur: 0.085, hi: 2900, lo: 420, thump: [190, 70], crack: 0.15, mech: 1.6, tail: 0.14, drive: 1.5, sup: 1 },
  r44: { v: 1.25, dur: 0.24, hi: 4600, lo: 240, thump: [130, 36], crack: 1.2, mech: 0.3, tail: 1.05, drive: 5 },
  g12: { v: 1.35, dur: 0.3, hi: 3600, lo: 170, thump: [115, 32], crack: 0.8, mech: 0.2, tail: 1.15, drive: 6 },
  a12: { v: 1.2, dur: 0.23, hi: 3500, lo: 200, thump: [125, 36], crack: 0.75, mech: 1.1, tail: 0.85, drive: 5 },
  l7: { v: 1.15, dur: 0.21, hi: 5800, lo: 260, thump: [145, 42], crack: 1.35, mech: 0.2, tail: 1.1, drive: 3.5 },
  x50: { v: 1.55, dur: 0.42, hi: 4200, lo: 120, thump: [95, 27], crack: 1.5, mech: 0.2, tail: 1.7, drive: 7 },
  h6: { v: 1.05, dur: 0.15, hi: 4000, lo: 300, thump: [150, 42], crack: 0.9, mech: 1.5, tail: 0.7, drive: 4.5 },
}
/* 连杀音高：每多一杀往上走一级，第五杀封顶成和弦 */
const LADDER = [293.66, 349.23, 392, 440, 523.25, 587.33]

export class Audio {
  constructor() { this.ok = false; this.buf = {} }
  async start() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return }
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    if (navigator.audioSession) navigator.audioSession.type = 'playback' // iPhone 拨到静音时网页音效默认也被静音
    const c = this.ctx = new AC({ latencyHint: 'interactive' })
    c.resume().catch(() => {})
    this.master = c.createGain()
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -4; lim.knee.value = 4; lim.ratio.value = 16; lim.attack.value = 0.001; lim.release.value = 0.09
    this.master.connect(lim).connect(c.destination)
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -17; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.14
    this.duck = c.createGain(); this.ear = c.createBiquadFilter(); this.ear.type = 'lowpass'; this.ear.frequency.value = 20000; this.ear.Q.value = 0.3; comp.connect(this.duck).connect(this.ear).connect(this.master)
    this.sfx = c.createGain(); this.ui = c.createGain(); this.amb = c.createGain()
    this.sfx.connect(comp); this.ui.connect(this.master); this.air = c.createBiquadFilter(); this.air.type = 'lowpass'; this.air.frequency.value = 18000; this.amb.connect(this.air).connect(this.duck)
    this.rev = c.createConvolver(); try { this.rev.buffer = this._ir(1.5, 5.2, 1) } catch (e) { console.warn('混响不可用', e) }
    this.wet = c.createGain(); this.wet.gain.value = 0.55; this.rev.connect(this.wet).connect(this.sfx)
    // 屋里另有一套又密又短的回声，和户外的按头顶、四周的遮挡程度此消彼长
    this.room = c.createConvolver(); try { this.room.buffer = this._ir(0.9, 6.5, 2) } catch { /* 同上 */ }
    this.roomG = c.createGain(); this.roomG.gain.value = 0; this.room.connect(this.roomG).connect(this.sfx); this.send = c.createGain(); this.send.connect(this.rev); this.send.connect(this.room)
    this.hall = c.createConvolver(); try { this.hall.buffer = this._ir(1.9, 3.2, 0) } catch { /* 没有混响也照常播放 */ }
    const hg = c.createGain(); hg.gain.value = 0.5; this.hall.connect(hg).connect(this.ui)
    this.volumes()
    await this._bake(); this.ok = true; this._ambience()
  }
  volumes() {
    if (!this.ctx) return
    this.master.gain.value = settings.volume; this.sfx.gain.value = settings.volSfx; this.ui.gain.value = settings.volUI * 0.85; this.amb.gain.value = settings.volMusic * 0.8
  }
  /* 脉冲响应：几次砖墙回声 + 衰减的扩散尾音（与声卡同采样率，否则卷积器抛错） */
  _ir(len, decay, walls) {
    const R = this.ctx.sampleRate, n = R * len | 0, b = this.ctx.createBuffer(2, n, R)
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0
      for (let i = 0; i < n; i++) { const t = i / R; lp += ((Math.random() * 2 - 1) - lp) * Math.max(0.05, (walls === 2 ? 0.7 : walls ? 0.55 : 0.8) - t * (walls ? 0.6 : 0.35)); d[i] = lp * Math.exp(-t * decay) * Math.min(1, t * (walls === 2 ? 160 : 40)) * 0.5 }
      if (walls === 2) for (let k = 0; k < 14; k++) { const t = 0.004 + k * 0.0048 * rnd(0.8, 1.2), s = t * R | 0; for (let i = 0; i < 40; i++) d[s + i] += (Math.random() * 2 - 1) * 0.75 * Math.exp(-i / 12) * (1 - k / 16) }
      else if (walls) for (const [t, g] of [[0.031, 0.8], [0.052, 0.55], [0.078, 0.5], [0.113, 0.32], [0.17, 0.2], [0.26, 0.12]]) { const s = (t * (ch ? 1.06 : 1)) * R | 0; for (let i = 0; i < 90; i++) d[s + i] += (Math.random() * 2 - 1) * g * Math.exp(-i / 22) }
    }
    return b
  }
  async _render(dur, f, ch = 1) {
    const SR = this.ctx.sampleRate, o = new OfflineAudioContext(ch, Math.ceil(dur * SR), SR)
    const noise = o.createBuffer(1, Math.ceil(Math.max(0.5, dur) * SR), SR), d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    let dest = o.destination
    const env = (g, a, pk, dec, t = 0) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(pk, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); return g }
    const out = (n, pan) => { if (pan && ch === 2) { const p = o.createStereoPanner(); p.pan.value = pan; n.connect(p).connect(dest) } else n.connect(dest) }
    const N = (type, freq, q, a, pk, dec, t = 0, f2, pan) => { const s = o.createBufferSource(); s.buffer = noise; s.loop = true; const fl = o.createBiquadFilter(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(freq, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + a + dec); const g = env(o.createGain(), a, pk, dec, t); s.connect(fl).connect(g); out(g, pan); s.start(t, Math.random() * noise.duration * 0.5); s.stop(t + a + dec + 0.02) }
    const T = (type, f1, f2, a, pk, dec, t = 0, pan) => { const s = o.createOscillator(); s.type = type; s.frequency.setValueAtTime(f1, t); s.frequency.exponentialRampToValueAtTime(f2, t + a + dec); const g = env(o.createGain(), a, pk, dec, t); s.connect(g); out(g, pan); s.start(t); s.stop(t + a + dec + 0.02) }
    /* 调频钟声：明亮的金属起音，很快收成纯净的长音 */
    const bell = (f0, ratio, depth, pk, dec, t = 0, pan = 0) => { const c = o.createOscillator(), m = o.createOscillator(), mg = o.createGain(); c.frequency.value = f0; m.frequency.value = f0 * ratio; mg.gain.setValueAtTime(f0 * depth, t); mg.gain.exponentialRampToValueAtTime(f0 * 0.01, t + dec * 0.35); m.connect(mg).connect(c.frequency); const g = env(o.createGain(), 0.0015, pk, dec, t); c.connect(g); out(g, pan); c.start(t); m.start(t); c.stop(t + dec + 0.02); m.stop(t + dec + 0.02) }
    /* 过载：把之后的声音推进饱和，枪声才有“肉” */
    const drive = (k, level = 1) => { const w = o.createWaveShaper(), c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k) } w.curve = c; w.oversample = '2x'; const g = o.createGain(); g.gain.value = level; w.connect(g).connect(o.destination); dest = w }
    const clean = () => { dest = o.destination }
    f(N, T, { bell, drive, clean })
    return o.startRendering()
  }
  _shot(id, far) {
    const g = GUN[id], k = rnd(0.95, 1.06), D = g.dur, dur = Math.min(2.2, 0.35 + D + g.tail * 0.9)
    return this._render(dur, (N, T, { drive, clean }) => {
      drive(g.drive, 0.8)
      if (!far) { N('highpass', 2600, 0.7, 0.0005, 0.9 * g.crack, 0.012 + 0.01 * g.crack); N('bandpass', 1700 * k, 0.6, 0.0008, 0.9 * g.v, D * 0.45, 0, 500) }
      N('lowpass', (far ? 0.35 : 1) * g.hi * k, 0.5, 0.0008, 0.85 * g.v, D, 0, g.lo)
      T('sine', g.thump[0] * k, g.thump[1], 0.0012, 1.05 * g.v, D * 1.1); T('triangle', g.thump[0] * 2.1 * k, g.thump[0] * 0.5, 0.001, 0.4 * g.v, D * 0.35)
      if (g.sup) { N('bandpass', 950 * k, 1.4, 0.002, 0.55, 0.05, 0.002, 300); N('highpass', 5200, 0.8, 0.004, 0.16, 0.06, 0.004) }
      clean()
      const t = far ? g.tail : 0; if (t > 0.2) { N('lowpass', far ? 1100 : 1700, 0.6, 0.02, 0.20 * t, 0.45 + 0.55 * t, 0.02, 160); T('sine', 70, 38, 0.02, 0.16 * t, 0.3 + 0.35 * t, 0.02); for (const [e, a] of [[0.085, 0.16], [0.14, 0.11], [0.23, 0.07]]) N('bandpass', 900 - e * 2200, 0.7, 0.004, a * t, 0.09, e * rnd(0.9, 1.1), 260) }
      if (!far && g.mech) { const m = g.mech; N('bandpass', 4100, 5, 0.0008, 0.16 * m, 0.016, 0.038); N('bandpass', 2300, 4, 0.0008, 0.22 * m, 0.024, 0.052); T('square', 1750 * k, 1250, 0.0008, 0.035 * m, 0.018, 0.052) }
    })
  }
  /* 尾音：空旷处的低频滚动和一串越来越暗的墙面回声。单独存放，在屋里开枪时自动减弱 */
  _tail(id) {
    const t = GUN[id].tail
    return this._render(Math.min(2.4, 0.6 + t * 1.2), (N, T) => {
      const p = rnd(-0.4, 0.4); N('lowpass', 1700, 0.6, 0.025, 0.20 * t, 0.45 + 0.6 * t, 0.02, 150, p); N('lowpass', 1300, 0.6, 0.05, 0.15 * t, 0.5 + 0.7 * t, 0.06, 130, -p); T('sine', 70, 36, 0.02, 0.18 * t, 0.3 + 0.4 * t, 0.02)
      for (const [e, a, q] of [[0.085, 0.17, -0.7], [0.14, 0.12, 0.8], [0.23, 0.085, -0.5], [0.34, 0.05, 0.6]]) N('bandpass', 950 - e * 1900, 0.7, 0.004, a * t, 0.1, e * rnd(0.9, 1.1), 240, q)
    }, 2)
  }
  /* 击杀反馈：低频重击 + 金属劈裂 + 随连杀升高的钟声，爆头再加一层碎裂高音 */
  _kill(n, head) {
    const f = LADDER[n], big = n >= 4
    return this._render(1.7, (N, T, { bell, drive, clean }) => {
      drive(2.4, 0.9); T('sine', 175, 41, 0.001, 1.15, 0.22); T('triangle', 330, 70, 0.001, 0.4, 0.06); N('lowpass', 1500, 0.8, 0.001, 0.55, 0.055, 0, 300); clean()
      N('highpass', 5200, 0.8, 0.0006, 0.5, 0.03); N('bandpass', 3400, 2.4, 0.001, 0.42, 0.05, 0.004, 7200); N('highpass', 7000, 0.7, 0.05, 0.10, 0.34, 0.03)                 // 劈裂与“嚓”的拖尾
      bell(f * 2, 1.41, 3.2, 0.36, 0.55, 0.012, -0.25); bell(f * 3, 2.76, 2.1, 0.20, 0.42, 0.016, 0.3); bell(f * 4, 1.0, 1.2, 0.14, 0.8, 0.05, 0.1); T('triangle', f, f, 0.003, 0.22, 0.4, 0.012)
      if (n) bell(f * 3, 1.5, 1.4, 0.10 + n * 0.018, 0.6, 0.085, -0.35)                                                                                                    // 连杀回应音
      if (big) for (const [r, p, d] of [[2, -0.5, 0.09], [2.52, 0.5, 0.13], [3, -0.3, 0.17], [4, 0.3, 0.21]]) bell(f * r, 2, 1.1, 0.15, 0.95, d, p)
      if (head) { bell(2960, 1.73, 2.6, 0.30, 0.30, 0, 0); bell(4430, 2.41, 1.6, 0.18, 0.22, 0.004, 0.4); N('highpass', 6500, 1, 0.0005, 0.45, 0.022); for (const t of [0.045, 0.075, 0.115]) bell(rnd(3800, 6200), 1.4, 1, 0.05, 0.09, t, rnd(-0.7, 0.7)) }
    }, 2)
  }
  async _bake() {
    const R = (d, f, ch) => this._render(d, f, ch), v = (n, d, f, ch) => Promise.all(Array.from({ length: n }, () => R(d, f, ch)))
    const step = (body, top, hiF, hi, extra) => v(5, 0.24, (N, T) => { const k = rnd(0.85, 1.18); N('bandpass', body * k, 1.1, 0.003, 0.7, 0.05); N('bandpass', top * k, 0.9, 0.002, 0.24, 0.045, rnd(0.008, 0.018)); T('sine', 108 * k, 56, 0.003, 0.55, 0.06); N('highpass', hiF, 0.6, 0.004, hi, 0.07, 0.028); extra?.(N, T, k) })
    const j = {
      step: step(520, 2300, 3800, 0.07), stepMetal: step(740, 2900, 4200, 0.05, (N, T, k) => { for (const [f, g] of [[410, 0.2], [687, 0.13], [1130, 0.08]]) T('sine', f * k, f * k * 0.99, 0.001, g, 0.13) }), stepWood: step(330, 1300, 3000, 0.04, (N, T, k) => T('triangle', 190 * k, 120, 0.002, 0.45, 0.06)),
      // 踩水：脚掌拍水、水花散开、几滴落回
      stepWet: v(5, 0.42, (N, T) => { const k = rnd(0.88, 1.14); N('bandpass', 620 * k, 0.9, 0.004, 0.6, 0.06); N('bandpass', 1500 * k, 0.8, 0.008, 0.55, 0.11, 0.006, 3200); N('highpass', 4200, 0.6, 0.02, 0.16, 0.16, 0.02); for (let i = 0; i < 5; i++) { const f = rnd(900, 2200); T('sine', f, f * 1.7, 0.002, rnd(0.03, 0.09), 0.03, rnd(0.08, 0.3)) } }),
      splash: v(3, 0.5, (N, T) => { const k = rnd(0.9, 1.15); N('lowpass', 1500 * k, 0.8, 0.001, 0.9, 0.05, 0, 400); N('bandpass', 2600 * k, 0.7, 0.006, 0.6, 0.16, 0.005, 5200); for (let i = 0; i < 6; i++) { const f = rnd(1100, 2800); T('sine', f, f * 1.6, 0.002, rnd(0.03, 0.08), 0.028, rnd(0.08, 0.36)) } }),
      gear: v(4, 0.16, (N) => { N('bandpass', rnd(1500, 2400), 1.6, 0.01, 0.14, 0.06); N('bandpass', rnd(3200, 4800), 5, 0.001, 0.1, 0.018, rnd(0.02, 0.05)) }),
      land: v(2, 0.34, (N, T) => { N('lowpass', 620, 0.7, 0.003, 1, 0.12); T('sine', 95, 40, 0.003, 1, 0.14); N('bandpass', 2100, 0.8, 0.004, 0.25, 0.1, 0.02); N('bandpass', 3600, 4, 0.001, 0.14, 0.03, 0.06) }),
      magout: v(2, 0.34, (N, T) => { N('bandpass', 2700, 4, 0.0008, 0.9, 0.018); T('square', 900, 500, 0.001, 0.08, 0.02); N('bandpass', 1400, 1.5, 0.012, 0.34, 0.13, 0.03, 850); N('bandpass', 5200, 3, 0.001, 0.2, 0.02, 0.012) }),
      magin: v(2, 0.38, (N, T) => { N('bandpass', 1700, 2, 0.02, 0.26, 0.05); N('bandpass', 1050, 2.4, 0.0008, 1.3, 0.045, 0.075); T('triangle', 240, 105, 0.001, 0.65, 0.06, 0.075); N('highpass', 3500, 1, 0.0008, 0.55, 0.014, 0.078); N('bandpass', 2900, 6, 0.001, 0.3, 0.03, 0.095) }),
      bolt: v(2, 0.34, (N, T) => { N('bandpass', 2300, 3, 0.0008, 0.9, 0.025); N('bandpass', 1300, 1.2, 0.02, 0.18, 0.05, 0.015); N('bandpass', 1500, 3, 0.0008, 1.1, 0.035, 0.085); T('square', 1250, 700, 0.001, 0.08, 0.03, 0.085); T('triangle', 260, 130, 0.001, 0.4, 0.04, 0.085) }),
      pump: v(2, 0.52, (N, T) => { N('bandpass', 1250, 1.3, 0.03, 0.4, 0.07, 0, 800); N('bandpass', 1900, 2.6, 0.0008, 1.1, 0.03, 0.10); T('triangle', 210, 95, 0.001, 0.6, 0.05, 0.10); N('bandpass', 1400, 1.3, 0.025, 0.38, 0.06, 0.18, 1900); N('bandpass', 1350, 2.4, 0.0008, 1.35, 0.045, 0.275); T('triangle', 175, 80, 0.001, 0.8, 0.07, 0.275); N('highpass', 3800, 1, 0.0008, 0.5, 0.016, 0.278) }),
      slide: v(2, 0.6, (N, T) => { N('bandpass', 3000, 4, 0.001, 0.6, 0.02); N('bandpass', 1500, 1.6, 0.04, 0.32, 0.08, 0.03, 900); N('bandpass', 2000, 3, 0.0008, 1, 0.03, 0.17); N('bandpass', 1500, 1.6, 0.04, 0.3, 0.07, 0.27, 2200); N('bandpass', 1500, 2.6, 0.0008, 1.2, 0.04, 0.42); T('triangle', 190, 90, 0.001, 0.6, 0.06, 0.42) }),
      shell: v(3, 0.22, (N, T) => { const k = rnd(0.92, 1.1); N('bandpass', 1500 * k, 2, 0.012, 0.4, 0.04); N('bandpass', 2100 * k, 3.5, 0.0008, 0.9, 0.022, 0.06); T('triangle', 320 * k, 160, 0.001, 0.35, 0.03, 0.06) }),
      draw: v(2, 0.42, (N, T) => { N('bandpass', 900, 0.7, 0.05, 0.3, 0.14); N('bandpass', 2600, 3.5, 0.001, 0.4, 0.022, 0.13); N('bandpass', 1300, 2.4, 0.001, 0.55, 0.04, 0.21); T('triangle', 230, 120, 0.001, 0.25, 0.05, 0.21) }),
      scope: v(1, 0.14, (N, T) => { N('bandpass', 3800, 5, 0.001, 0.3, 0.018); T('sine', 1500, 2100, 0.004, 0.09, 0.05, 0.01) }), cloth: v(3, 0.4, (N) => { N('bandpass', rnd(750, 1100), 0.6, 0.08, 0.24, 0.24) }),
      dry: v(1, 0.1, (N, T) => { N('bandpass', 3100, 5, 0.0008, 0.8, 0.02); T('square', 1500, 1000, 0.001, 0.05, 0.015) }), low: v(1, 0.08, (N, T) => { N('bandpass', 4300, 7, 0.0008, 0.5, 0.02); T('triangle', 2100, 1700, 0.001, 0.12, 0.02) }),
      casing: v(4, 0.6, (N, T) => { const k = rnd(0.88, 1.14); for (const [t, g] of [[0, 0.3], [rnd(0.08, 0.11), 0.17], [rnd(0.15, 0.19), 0.1], [rnd(0.21, 0.25), 0.05]]) { T('sine', 5200 * k, 5100 * k, 0.0008, g, 0.07, t); T('sine', 7900 * k, 7800 * k, 0.0008, g * 0.5, 0.05, t); N('highpass', 6000, 1, 0.0006, g * 0.4, 0.008, t) } }),
      hull: v(2, 0.5, (N, T) => { for (const [t, g] of [[0, 0.4], [rnd(0.1, 0.13), 0.2], [rnd(0.2, 0.24), 0.1]]) { T('triangle', rnd(620, 760), 420, 0.001, g, 0.035, t); N('bandpass', 1900, 2, 0.001, g * 0.6, 0.02, t) } }),
      hit: v(3, 0.16, (N, T) => { const k = rnd(0.95, 1.06); T('triangle', 1180 * k, 720, 0.0008, 0.5, 0.04); N('bandpass', 2700 * k, 1.8, 0.0008, 0.55, 0.02); T('sine', 210, 90, 0.001, 0.55, 0.05) }),
      head: v(2, 0.7, (N, T, { bell }) => { N('highpass', 3400, 1, 0.0005, 0.6, 0.018); bell(2480, 1.62, 2.4, 0.5, 0.3); bell(3710, 2.3, 1.4, 0.26, 0.22, 0.002); T('sine', 230, 80, 0.001, 0.6, 0.06); T('triangle', 900, 480, 0.001, 0.4, 0.045) }),
      flesh: v(3, 0.2, (N, T) => { const k = rnd(0.88, 1.12); N('lowpass', 900 * k, 0.9, 0.001, 1, 0.06, 0, 240); T('sine', 150 * k, 62, 0.001, 0.7, 0.07); N('bandpass', 2300 * k, 1, 0.002, 0.25, 0.035) }),
      hurt: v(3, 0.34, (N, T) => { T('sine', 132, 50, 0.002, 1.1, 0.14); N('lowpass', 1100, 0.8, 0.002, 0.75, 0.08); N('bandpass', 2600, 1.2, 0.002, 0.22, 0.04); N('bandpass', 520, 1.4, 0.02, 0.25, 0.12, 0.03) }), beat: v(1, 0.5, (N, T) => { T('sine', 62, 40, 0.01, 0.8, 0.11); T('sine', 56, 36, 0.01, 0.55, 0.12, 0.19) }),
      down: v(1, 1.5, (N, T, { drive, clean }) => { drive(2); T('sine', 120, 30, 0.002, 1, 0.5); N('lowpass', 900, 0.8, 0.002, 0.7, 0.14, 0, 180); clean(); T('sine', 196, 98, 0.02, 0.28, 1.1, 0.05); T('triangle', 233, 116, 0.02, 0.12, 1.0, 0.05); N('bandpass', 500, 0.7, 0.2, 0.14, 0.9, 0.05, 160) }),
      stone: v(4, 0.42, (N, T) => { const k = rnd(0.8, 1.25); N('bandpass', 1900 * k, 0.9, 0.0008, 1, 0.045); N('highpass', 3000, 0.7, 0.004, 0.22, 0.16, 0.02); T('triangle', 420 * k, 160, 0.001, 0.35, 0.03); for (let i = 0; i < 4; i++) N('bandpass', rnd(2500, 5200), 5, 0.0008, rnd(0.05, 0.14), 0.012, rnd(0.08, 0.32)) }),
      metal: v(4, 0.7, (N, T) => { const k = rnd(0.82, 1.22); N('highpass', 2500, 0.8, 0.0008, 0.8, 0.02); for (const [f, g, d] of [[610, 0.22, 0.4], [870, 0.35, 0.3], [1390, 0.3, 0.26], [2210, 0.22, 0.2], [3570, 0.14, 0.14]]) T('sine', f * k, f * k * 0.99, 0.0008, g, d) }),
      wood: v(3, 0.3, (N, T) => { const k = rnd(0.9, 1.12); N('bandpass', 760 * k, 1.6, 0.0008, 1.1, 0.05); T('triangle', 260 * k, 130, 0.001, 0.6, 0.05); N('highpass', 2600, 0.7, 0.002, 0.24, 0.07); N('bandpass', 3400, 4, 0.001, 0.15, 0.015, rnd(0.05, 0.1)) }),
      ricochet: v(3, 0.6, (N, T) => { const f = rnd(2100, 3300); T('sine', f, f * 0.42, 0.004, 0.16, 0.42); T('sine', f * 1.5, f * 0.6, 0.004, 0.06, 0.3) }), whiz: v(4, 0.25, (N) => { const k = rnd(0.8, 1.25); N('highpass', 3200, 1, 0.0008, 0.35, 0.012, 0.03); N('bandpass', 4600 * k, 2.6, 0.03, 0.6, 0.09, 0, 1200) }),
      click: v(1, 0.1, (N, T) => { T('triangle', 880, 660, 0.001, 0.26, 0.03); N('bandpass', 3600, 3, 0.0008, 0.18, 0.012) }), hover: v(1, 0.05, (N) => { N('bandpass', 4200, 4, 0.001, 0.12, 0.014) }),
      go: v(1, 1.5, (N, T, { bell }) => { T('sine', 130, 45, 0.002, 0.8, 0.3); N('bandpass', 1400, 0.8, 0.002, 0.4, 0.2, 0, 400); bell(440, 2, 1.4, 0.3, 0.7); bell(659.3, 2, 1.2, 0.24, 0.9, 0.07, 0.3); bell(880, 2, 1, 0.18, 1.1, 0.14, -0.3) }, 2),
      beep: v(1, 0.3, (N, T, { bell }) => { bell(440, 2, 0.8, 0.3, 0.2); N('bandpass', 2600, 2, 0.001, 0.12, 0.02) }),
      win: v(1, 3, (N, T, { bell }) => { T('sine', 110, 40, 0.002, 0.8, 0.5); for (const [f, t, p] of [[293.66, 0, -0.3], [440, 0.12, 0.3], [587.33, 0.24, -0.2], [739.99, 0.36, 0.2], [880, 0.52, 0]]) { bell(f, 2, 1.6, 0.24, 1.8, t, p); T('triangle', f / 2, f / 2, 0.02, 0.1, 1.6, t, -p) } }, 2),
      lose: v(1, 2.4, (N, T, { bell }) => { T('sine', 98, 36, 0.002, 0.8, 0.7); for (const [f, t] of [[440, 0], [349.23, 0.2], [293.66, 0.42]]) bell(f, 1.5, 1, 0.22, 1.3, t); N('lowpass', 500, 0.7, 0.1, 0.2, 1.4) }, 2),
      bird: v(4, 0.7, (N, T) => { const f = rnd(2600, 4200); let t = 0; for (let i = 0; i < 2 + Math.random() * 4; i++) { T('sine', f * rnd(0.9, 1.15), f * rnd(0.75, 1.3), 0.012, 0.16, rnd(0.04, 0.1), t); t += rnd(0.08, 0.15) } }),
    }
    Object.assign(j, {
      // 海鸥：一声滑落的长鸣，接几声短促的叫
      gull: v(4, 1.8, (N, T) => { const f = rnd(1250, 1600); let t = 0; for (let i = 0; i < 3 + Math.random() * 3; i++) { const d = i ? rnd(0.09, 0.14) : 0.34; T('sawtooth', f * (i ? 1.12 : 1.25), f * 0.78, 0.03, 0.05, d, t); T('triangle', f * 2 * (i ? 1.1 : 1.22), f * 1.6, 0.03, 0.07, d, t); t += d + rnd(0.05, 0.1) } }),
      horn: v(2, 4.2, (N, T) => { const f = rnd(82, 96); for (const [k, g] of [[1, 0.5], [2, 0.3], [3, 0.16], [4.02, 0.08]]) T('triangle', f * k, f * k * 0.985, 0.35, g, 3.2); N('lowpass', 260, 0.8, 0.3, 0.12, 2.6) }),
      creak: v(3, 1.4, (N, T) => { const f = rnd(210, 330); for (let i = 0; i < 9; i++) N('bandpass', f * rnd(0.9, 1.6), 14, 0.01, 0.4, 0.07, i * rnd(0.09, 0.13)); T('sine', f * 2.1, f * 1.7, 0.2, 0.05, 0.9) }),
      bell: v(2, 4.5, (N, T) => { const f = rnd(228, 236); for (let i = 0; i < 2; i++) for (const [k, g, d] of [[0.5, 0.25, 2.6], [1, 0.3, 1.9], [1.19, 0.2, 1.4], [1.5, 0.12, 1.1], [2, 0.18, 0.9], [2.66, 0.08, 0.5]]) T('sine', f * k, f * k * 0.999, 0.003, g, d, i * 1.6) }),
      swift: v(4, 0.9, (N, T) => { const f = rnd(4600, 5600); for (let i = 0; i < 7; i++) T('sine', f * rnd(0.94, 1.08), f * rnd(0.86, 0.95), 0.01, 0.05, 0.055, i * 0.085) }),
    })
    for (let i = 0; i < 6; i++) { j['kill' + i] = Promise.all([this._kill(i, false)]); j['killh' + i] = Promise.all([this._kill(i, true)]) }
    for (const id in GUN) { j['shot_' + id] = Promise.all([0, 0, 0].map(() => this._shot(id, false))); j['far_' + id] = Promise.all([0, 0].map(() => this._shot(id, true))); if (GUN[id].tail > 0.2) j['tail_' + id] = Promise.all([0, 0].map(() => this._tail(id))) }
    for (const k in j) this.buf[k] = await j[k]
  }
  /* 循环环境声：gain(秒, 声道) 给出包络，tone 是低通系数（越小越闷），首尾交叉淡化 */
  _bed(len, tone, hiss, gain) {
    const SR = this.ctx.sampleRate, n = SR * len | 0, x = SR * 0.6 | 0, b = this.ctx.createBuffer(2, n, SR)
    for (let ch = 0; ch < 2; ch++) {
      const o = new Float32Array(n + x); let a = 0, c = 0
      for (let i = 0; i < n + x; i++) { const w = Math.random() * 2 - 1; a += (w - a) * tone; c += (w - c) * 0.35; o[i] = (a / Math.sqrt(tone) * 0.16 + (w - c) * hiss) * gain(i / SR, ch) }
      const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = i < x ? o[i] * Math.sqrt(i / x) + o[n + i] * Math.sqrt(1 - i / x) : o[i]
    }
    return b
  }
  _loop(buf, gain, pos, ref = 3) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = buf; s.loop = true; g.gain.value = 0; g.gain.setTargetAtTime(gain, c.currentTime, 0.8); s.connect(g); let out = g, pan = null
    if (pos) { pan = c.createPanner(); pan.panningModel = 'equalpower'; pan.distanceModel = 'inverse'; pan.refDistance = ref; pan.rolloffFactor = 1.1; g.connect(pan); out = pan }
    out.connect(this.amb); s.start(0, Math.random() * buf.duration); return { s, g, pan, pos }
  }
  /* 换地图时换环境声：place = { beds: [[种类, 位置|null]], calls: [[叫声, 最短间隔, 最长间隔]] } */
  scene(place) { this.place = place; if (this.ok) this._ambience() }
  _ambience() {
    const T = 6.2832, KIND = {
      wind: () => [this._bed(9, 0.02, 0.004, (t, ch) => 0.72 + 0.28 * Math.sin(t / 9 * T * 2 + ch)), 0.8],
      // 浪：缓慢涌起，碎在码头上时带一点沙沙声
      sea: () => [this._bed(14, 0.07, 0.05, (t, ch) => { const s = Math.max(0, Math.sin(t / 14 * T * 2 + ch * 0.5)), k = Math.max(0, Math.sin(t / 14 * T * 3 + 1.7 - ch * 0.4)); return 0.28 + 0.8 * s ** 3 + 0.45 * k ** 4 }), 1.5, 9],
      fountain: () => [this._bed(5, 0.3, 0.16, (t) => 0.8 + 0.12 * Math.sin(t / 5 * T * 7) + 0.08 * Math.sin(t / 5 * T * 17)), 1.1, 2.4],
      city: () => [this._bed(11, 0.006, 0, (t) => 0.8 + 0.2 * Math.sin(t / 11 * T)), 0.7],
    }
    for (const l of this.beds || []) { l.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25); l.s.stop(this.ctx.currentTime + 1.5) }
    this.beds = (this.place?.beds || [['wind']]).map(([k, pos]) => { const [b, g, ref] = (this.bedBuf ||= {})[k] ||= KIND[k](); return this._loop(b, g, pos, ref) })
    this.calls = (this.place?.calls || [['bird', 5, 15]]).map(([n, a, b]) => ({ n, a, b, t: rnd(2, b) }))
  }
  /* 偶尔的鸟叫、汽笛、钟声，让环境不是一条直线；岸线上的浪声跟着人平移 */
  life(dt, pos) {
    if (!this.ok) return
    for (const l of this.beds) if (l.pan) { const x = l.pos[0] ?? pos.x, z = l.pos[2] ?? pos.z; if (l.pan.positionX) { l.pan.positionX.value = x; l.pan.positionY.value = l.pos[1]; l.pan.positionZ.value = z } else l.pan.setPosition(x, l.pos[1], z) }
    for (const c of this.calls) if ((c.t -= dt) < 0) { c.t = rnd(c.a, c.b); const a = rnd(0, 6.28), far = c.n === 'horn' || c.n === 'bell' ? 40 : 18; this.play(c.n, { pos: [pos.x + Math.cos(a) * far, 10, pos.z + Math.sin(a) * far], gain: rnd(1.8, 3.4) * (far > 20 ? 2.5 : 1), bus: 'amb', wet: 0.4 }) }
  }
  /* open：0 是封闭的屋里，1 是开阔的户外；屋里环境声变闷变轻，回声变密 */
  space(open, dt) {
    if (!this.ok) return
    this.open = (this.open ?? open) + (open - (this.open ?? open)) * (1 - Math.exp(-dt * 5)); const t = this.ctx.currentTime, k = 1 - this.open
    this.wet.gain.setTargetAtTime(0.55 * (1 - k * 0.8), t, 0.05); this.roomG.gain.setTargetAtTime(0.75 * k, t, 0.05); this.air.frequency.setTargetAtTime(900 + 17000 * this.open ** 2, t, 0.1)
  }
  listener(cam) {
    if (!this.ok) return
    const l = this.ctx.listener, e = cam.matrixWorld.elements, t = this.ctx.currentTime, p = cam.position; this.at = [p.x, p.y, p.z]
    if (l.positionX) { for (const [k, v] of [['positionX', p.x], ['positionY', p.y], ['positionZ', p.z], ['forwardX', -e[8]], ['forwardY', -e[9]], ['forwardZ', -e[10]], ['upX', e[4]], ['upY', e[5]], ['upZ', e[6]]]) l[k].setTargetAtTime(v, t, 0.012) } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(-e[8], -e[9], -e[10], e[4], e[5], e[6]) }
  }
  /* 枪声按距离在“近”和“远”两套缓冲之间过渡，远处只剩闷响和回声 */
  shot(id, o = {}) {
    if (!GUN[id]) id = 'nx4'
    const open = this.open ?? 1
    if (!o.pos) { this.play('tail_' + id, { gain: 2 * open }); return this.play('shot_' + id, { gain: 0.95, wet: GUN[id].sup ? 0.18 : 0.5, ...o }) }
    const d = this.at ? Math.hypot(o.pos[0] - this.at[0], o.pos[2] - this.at[2]) : 0, f = Math.min(1, Math.max(0, (d - 6) / 26)), lag = Math.min(0.12, d / 343), q = GUN[id].sup ? 0.55 : 1
    if (f < 1) this.play('tail_' + id, { ...o, gain: 2.2 * (1 - f) * open, delay: lag }); if (f < 1) this.play('shot_' + id, { ...o, gain: 1.5 * q * (1 - f), wet: 0.6, delay: lag }); if (f > 0) this.play('far_' + id, { ...o, gain: 2 * q * f, wet: 0.9, delay: lag })
  }
  /* 自己被击倒：耳朵一闷，外面的声音退到很远，再慢慢回来 */
  fall(head) {
    if (!this.ok) return
    const t = this.ctx.currentTime, f = this.ear.frequency
    f.cancelScheduledValues(t); f.setValueAtTime(20000, t); f.exponentialRampToValueAtTime(head ? 260 : 420, t + 0.07); f.setValueAtTime(head ? 260 : 420, t + 0.55); f.exponentialRampToValueAtTime(2600, t + 1.5)
    this.play('down', { bus: 'ui', gain: 0.75 })
  }
  clear() { if (!this.ok) return; const t = this.ctx.currentTime, f = this.ear.frequency; f.cancelScheduledValues(t); f.setValueAtTime(Math.max(400, f.value), t); f.exponentialRampToValueAtTime(20000, t + 0.25) }
  /* 第 n 连杀（从 1 数）；短暂压低其他声音 */
  kill(n, head) {
    if (!this.ok) return
    const i = Math.min(LADDER.length, Math.max(1, n)) - 1, t = this.ctx.currentTime, g = this.duck.gain
    this.play((head ? 'killh' : 'kill') + i, { bus: 'ui', gain: 0.95, hall: 0.32, fixed: true })
    g.cancelScheduledValues(t); g.setTargetAtTime(0.42, t, 0.008); g.setTargetAtTime(1, t + 0.16, 0.16)
  }
  /* pos 省略 = 自己发出的声音（不做定位） */
  play(name, { pos = null, gain = 1, rate = 1, wet = 0, hall = 0, bus = 'sfx', muffle = 0, delay = 0, fixed = false } = {}) {
    if (!this.ok || this.ctx.state !== 'running') return
    const c = this.ctx, l = this.buf[name]; if (!l) return
    const s = c.createBufferSource(), g = c.createGain(); let out = g
    s.buffer = l[Math.random() * l.length | 0]; s.playbackRate.value = rate * (fixed ? 1 : rnd(0.97, 1.03)); g.gain.value = gain; s.connect(g)
    if (pos && this.at && !muffle) { const d = Math.hypot(pos[0] - this.at[0], pos[2] - this.at[2]); if (d > 8) muffle = 19000 / (1 + (d - 8) / 14) }      // 空气会吃掉远处的高音
    if (muffle) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = muffle; out.connect(f); out = f }
    if (wet) { const w = c.createGain(); w.gain.value = wet; out.connect(w).connect(this.send) }
    if (hall) { const w = c.createGain(); w.gain.value = hall; out.connect(w).connect(this.hall) }
    if (pos) {
      const p = c.createPanner(); p.panningModel = opt.hrtf ? 'HRTF' : 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 2.2; p.rolloffFactor = 0.95
      if (p.positionX) { p.positionX.value = pos[0]; p.positionY.value = pos[1]; p.positionZ.value = pos[2] } else p.setPosition(...pos)
      out.connect(p); out = p
    }
    out.connect(this[bus]); s.start(c.currentTime + delay)
  }
}
