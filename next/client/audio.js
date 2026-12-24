/* 程序合成的音效：没有任何外部采样。启动时离线渲染成缓冲，播放只剩定位与混响。 */
import { settings } from '../../src/config.js'

const SR = 44100
const rnd = (a, b) => a + Math.random() * (b - a)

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
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.16
    this.master.connect(comp).connect(c.destination)
    this.sfx = c.createGain(); this.ui = c.createGain(); this.amb = c.createGain()
    for (const g of [this.sfx, this.ui, this.amb]) g.connect(this.master)
    this.rev = c.createConvolver(); try { this.rev.buffer = this._ir() } catch (e) { console.warn('混响不可用', e) } this.wet = c.createGain(); this.wet.gain.value = 0.5; this.rev.connect(this.wet).connect(this.sfx)
    this.volumes()
    await this._bake(); this.ok = true; this._ambience()
  }
  volumes() {
    if (!this.ctx) return
    this.master.gain.value = settings.volume; this.sfx.gain.value = settings.volSfx; this.ui.gain.value = settings.volUI * 0.8; this.amb.gain.value = settings.volMusic * 0.5
  }
  /* 院子的脉冲响应：几次砖墙回声 + 衰减的扩散尾音 */
  _ir() {
    const R = this.ctx.sampleRate, n = R * 1.5 | 0, b = this.ctx.createBuffer(2, n, R) // 卷积器只接受与声卡同采样率的缓冲，写死 44100 会在 48000 的设备上抛错
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0
      for (let i = 0; i < n; i++) { const t = i / R; lp += ((Math.random() * 2 - 1) - lp) * Math.max(0.05, 0.55 - t * 0.6); d[i] = lp * Math.exp(-t * 5.2) * Math.min(1, t * 40) * 0.5 }
      for (const [t, g] of [[0.031, 0.8], [0.052, 0.55], [0.078, 0.5], [0.113, 0.32], [0.17, 0.2]]) { const s = (t * (ch ? 1.06 : 1)) * R | 0; for (let i = 0; i < 90; i++) d[s + i] += (Math.random() * 2 - 1) * g * Math.exp(-i / 22) }
    }
    return b
  }
  async _render(dur, f) {
    const o = new OfflineAudioContext(1, Math.ceil(dur * SR), SR)
    const noise = o.createBuffer(1, Math.ceil(dur * SR), SR), d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const env = (g, a, pk, dec, t = 0) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(pk, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); return g }
    const N = (type, freq, q, a, pk, dec, t = 0, f2) => { const s = o.createBufferSource(); s.buffer = noise; s.loop = true; const fl = o.createBiquadFilter(); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(freq, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + a + dec); s.connect(fl).connect(env(o.createGain(), a, pk, dec, t)).connect(o.destination); s.start(t, Math.random() * dur * 0.5); s.stop(t + a + dec + 0.02) }
    const T = (type, f1, f2, a, pk, dec, t = 0) => { const s = o.createOscillator(); s.type = type; s.frequency.setValueAtTime(f1, t); s.frequency.exponentialRampToValueAtTime(f2, t + a + dec); s.connect(env(o.createGain(), a, pk, dec, t)).connect(o.destination); s.start(t); s.stop(t + a + dec + 0.02) }
    f(N, T)
    return o.startRendering()
  }
  async _bake() {
    const R = (d, f) => this._render(d, f), v = (n, d, f) => Promise.all(Array.from({ length: n }, () => R(d, f)))
    const j = {
      shot: v(4, 0.5, (N, T) => {
        const k = rnd(0.94, 1.06)
        N('highpass', 2600, 0.7, 0.0006, 1.1, 0.018); N('bandpass', 1500 * k, 0.6, 0.001, 1.5, 0.055, 0, 500); N('lowpass', 5200 * k, 0.5, 0.001, 0.95, 0.13, 0, 420)
        T('sine', 190 * k, 46, 0.001, 1.15, 0.12); T('triangle', 410 * k, 90, 0.001, 0.5, 0.045); N('lowpass', 900, 0.7, 0.01, 0.32, 0.32, 0.015, 160)
        N('bandpass', 4300, 5, 0.001, 0.28, 0.02, 0.045); T('square', 1850 * k, 1300, 0.001, 0.05, 0.02, 0.05)
      }),
      step: v(5, 0.2, (N, T) => { const k = rnd(0.85, 1.2); N('bandpass', 520 * k, 1.1, 0.003, 0.7, 0.055); N('bandpass', 2300 * k, 0.9, 0.002, 0.22, 0.05, 0.012); T('sine', 105 * k, 58, 0.003, 0.5, 0.06); N('highpass', 3800, 0.6, 0.004, 0.07, 0.07, 0.03) }),
      land: v(2, 0.3, (N, T) => { N('lowpass', 620, 0.7, 0.003, 1, 0.12); T('sine', 95, 42, 0.003, 0.9, 0.13); N('bandpass', 2100, 0.8, 0.004, 0.25, 0.1, 0.02) }),
      magout: v(1, 0.3, (N, T) => { N('bandpass', 2700, 4, 0.001, 0.7, 0.02); N('bandpass', 1400, 1.5, 0.01, 0.3, 0.12, 0.03, 900); T('square', 900, 500, 0.001, 0.08, 0.02) }),
      magin: v(1, 0.35, (N, T) => { N('bandpass', 1700, 2, 0.004, 0.25, 0.06); N('bandpass', 1050, 2.5, 0.001, 1.1, 0.045, 0.07); T('triangle', 240, 110, 0.001, 0.5, 0.05, 0.07); N('highpass', 3500, 1, 0.001, 0.4, 0.015, 0.075) }),
      bolt: v(1, 0.3, (N, T) => { N('bandpass', 2300, 3, 0.001, 0.8, 0.025); N('bandpass', 1500, 3, 0.001, 0.9, 0.035, 0.075); T('square', 1250, 700, 0.001, 0.08, 0.03, 0.075) }),
      cloth: v(2, 0.4, (N) => { N('bandpass', 900, 0.6, 0.08, 0.22, 0.24) }),
      dry: v(1, 0.1, (N, T) => { N('bandpass', 3100, 5, 0.001, 0.6, 0.02); T('square', 1500, 1000, 0.001, 0.05, 0.015) }),
      shell: v(3, 0.5, (N, T) => { const k = rnd(0.9, 1.15); for (const [t, g] of [[0, 0.3], [0.09, 0.16], [0.15, 0.09]]) { T('sine', 5200 * k, 5100 * k, 0.001, g, 0.07, t); T('sine', 7900 * k, 7800 * k, 0.001, g * 0.5, 0.05, t) } }),
      hit: v(1, 0.12, (N, T) => { T('triangle', 1250, 820, 0.001, 0.55, 0.045); N('bandpass', 2600, 2, 0.001, 0.35, 0.022) }),
      head: v(1, 0.6, (N, T) => { N('highpass', 3200, 1, 0.001, 0.4, 0.02); T('sine', 2480, 2440, 0.001, 0.5, 0.3); T('sine', 3710, 3680, 0.001, 0.28, 0.22); T('sine', 5230, 5200, 0.001, 0.14, 0.12); T('triangle', 900, 500, 0.001, 0.4, 0.05) }),
      kill: v(1, 0.7, (N, T) => { T('sine', 150, 52, 0.002, 0.9, 0.2); T('triangle', 587, 587, 0.004, 0.24, 0.16, 0.02); T('triangle', 880, 880, 0.004, 0.24, 0.34, 0.1); T('sine', 1760, 1760, 0.004, 0.08, 0.3, 0.1) }),
      hurt: v(2, 0.3, (N, T) => { T('sine', 130, 55, 0.002, 1, 0.12); N('lowpass', 1100, 0.8, 0.002, 0.7, 0.07); N('bandpass', 2600, 1.2, 0.002, 0.2, 0.04) }),
      stone: v(3, 0.3, (N, T) => { const k = rnd(0.8, 1.25); N('bandpass', 1900 * k, 0.9, 0.001, 0.8, 0.045); N('highpass', 3000, 0.7, 0.004, 0.2, 0.14, 0.02); T('triangle', 420 * k, 160, 0.001, 0.3, 0.03) }),
      metal: v(3, 0.5, (N, T) => { const k = rnd(0.85, 1.2); N('highpass', 2500, 0.8, 0.001, 0.6, 0.02); for (const [f, g] of [[870, 0.35], [1390, 0.3], [2210, 0.22], [3570, 0.12]]) T('sine', f * k, f * k * 0.99, 0.001, g, 0.22) }),
      wood: v(2, 0.25, (N, T) => { N('bandpass', 760, 1.6, 0.001, 0.9, 0.05); T('triangle', 260, 130, 0.001, 0.5, 0.05); N('highpass', 2600, 0.7, 0.002, 0.2, 0.06) }),
      whiz: v(2, 0.25, (N) => { N('bandpass', 4200, 2.5, 0.03, 0.5, 0.1, 0, 1300) }),
      click: v(1, 0.08, (N, T) => { T('triangle', 760, 620, 0.001, 0.3, 0.03) }),
      go: v(1, 0.8, (N, T) => { T('triangle', 440, 440, 0.004, 0.3, 0.12); T('triangle', 880, 880, 0.004, 0.3, 0.45, 0.13) }),
      beep: v(1, 0.2, (N, T) => { T('triangle', 440, 440, 0.004, 0.25, 0.1) }),
    }
    for (const k in j) this.buf[k] = await j[k]
  }
  _ambience() {
    const n = SR * 6, b = this.ctx.createBuffer(2, n, SR)
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let a = 0, c = 0; for (let i = 0; i < n; i++) { a += ((Math.random() * 2 - 1) - a) * 0.02; c += ((Math.random() * 2 - 1) - c) * 0.12; d[i] = a * 1.1 * (0.75 + 0.25 * Math.sin(i / n * 6.283 * 2 + ch)) + c * 0.05 } for (let i = 0; i < 4000; i++) { const k = i / 4000; d[i] = d[i] * k + d[n - 4000 + i] * (1 - k) } }
    const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopEnd = (n - 4000) / SR; s.connect(this.amb); s.start()
  }
  listener(cam) {
    if (!this.ok) return
    const l = this.ctx.listener, e = cam.matrixWorld.elements, t = this.ctx.currentTime, p = cam.position
    if (l.positionX) { for (const [k, v] of [['positionX', p.x], ['positionY', p.y], ['positionZ', p.z], ['forwardX', -e[8]], ['forwardY', -e[9]], ['forwardZ', -e[10]], ['upX', e[4]], ['upY', e[5]], ['upZ', e[6]]]) l[k].setTargetAtTime(v, t, 0.012) } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(-e[8], -e[9], -e[10], e[4], e[5], e[6]) }
  }
  /* pos 省略 = 自己发出的声音（不做定位） */
  play(name, { pos = null, gain = 1, rate = 1, wet = 0, bus = 'sfx', muffle = 0, delay = 0 } = {}) {
    if (!this.ok || this.ctx.state !== 'running') return
    const c = this.ctx, l = this.buf[name], s = c.createBufferSource(), g = c.createGain(); let out = g
    s.buffer = l[Math.random() * l.length | 0]; s.playbackRate.value = rate * rnd(0.97, 1.03); g.gain.value = gain; s.connect(g)
    if (muffle) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = muffle; out.connect(f); out = f }
    if (wet) { const w = c.createGain(); w.gain.value = wet; out.connect(w).connect(this.rev) }
    if (pos) {
      const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 2.2; p.rolloffFactor = 0.95
      if (p.positionX) { p.positionX.value = pos[0]; p.positionY.value = pos[1]; p.positionZ.value = pos[2] } else p.setPosition(...pos)
      out.connect(p); out = p
    }
    out.connect(this[bus]); s.start(c.currentTime + delay)
  }
}
