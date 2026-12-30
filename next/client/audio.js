/* 所有声音都来自真实录音（真枪、刀剑、铃铛、脚步、海浪……，来源见 public/next/LICENSES.txt），由 tools/art/sound.py 剪好、分层、配平，
 * 接成几条音轨：core（枪声与机械、脚步、弹着，单声道）、wide（回声与击杀，立体声），以及最后才载入的 amb（环境底声）和 far（远处的鸟叫、钟声）。
 * 分三条总线：sfx（世界）进压缩器；ui（命中、击杀反馈）独立，响起时把世界声压低一点，更有冲击力；amb 是环境声。 */
import { opt } from './options.js'
import { settings } from '../../src/config.js'
import { fetchAsset } from './assets.js'
import { WEAPONS } from '../core/weapons.js'

const lerp1 = (a, b, k) => a + (b - a) * k
const rnd = (a, b) => a + Math.random() * (b - a)
const SUP = { s9: 1, p9: 1, m11: 1 }                                    // 带消音器的枪：没有户外回声
/* 没有单独录音的枪，借口径和枪管长短最接近的那一把，再调音高和响度：[借谁, 快慢, 响度] */
const AKIN = { m8: ['r44', 1.24, 0.72], e50: ['r44', 0.86, 1.08], f18: ['b5', 1.34, 0.7], s2: ['g12', 0.9, 1.05], m11: ['s9', 1.14, 1.15], u45: ['d8', 1.26, 0.72], p90: ['nx4', 1.24, 0.78], g5: ['b5', 0.92, 1], f7: ['kv7', 1.1, 0.92], m91: ['l7', 0.84, 1.1], s20: ['d8', 0.84, 1.05], h2: ['h6', 1.1, 0.95] }
/* 机械声按供弹方式分：没写的用通用的一套 */
const KIT = { kv7: 'ak', f7: 'ak', h6: 'big', x50: 'big', h2: 'big', s20: 'big', p9: 'pistol', r44: 'pistol', m8: 'pistol', e50: 'pistol', f18: 'pistol', m11: 'pistol', a12: 'auto' }
const BEDS = { alpine: 1, cave: 1.5, hum: 1.1, wind: 0.9, birds: 0.8, sea: 1.3, surf: 0.8, fountain: 1.1, city: 0.8 }, REF = { sea: 9, fountain: 2.4, cave: 7, hum: 3 }
const STREAK = 6
/* 丢出去的东西落在哪种地面上，没写的都算硬地 */
const GROUND = { snow: 'Snow', metal: 'Metal', rail: 'Metal', wood: 'Wood', cloth: 'Soft', awning: 'Soft', plant: 'Soft', dirt: 'Soft', grass: 'Soft', sand: 'Snow' }
/* 同时发声的上限：交火最密时每秒有上百个声音，手机的音频线程算不过来就会断断续续 */
const PHONE = globalThis.matchMedia?.('(pointer: coarse)').matches, VOICES = PHONE ? 32 : 80, FAINT = 0.012
const BEAT = 500                                                         // 每隔多少毫秒检查一次声音还在不在走
/* 五杀连击每一下落在第几秒，和 tools/art/ace.py 的间隔对应；界面照着点亮标志 */
const ACE = [0, 0.125, 0.39, 0.5]
export const beats = (n) => (n > 0 && n % 5 === 0 ? ACE : null)

export class Audio {
  constructor() { this.ok = false; this.buf = {}; this.irs = {}; this.live = new Set(); this.stuck = 0; this.wait = 5e3; this.builtAt = 0 }
  /* 每次点击、触碰都可以调用：没建好就建，停了就接上，接不上就整套重建 */
  async start() {
    if (this.off) return
    if (!this.ctx || (this.dead && !this.busy && performance.now() - this.builtAt > this.wait)) { if (!this._build()) return } else if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {})
    return this._bank()
  }
  /* 开局、从暂停页继续时调用。手机还有一种静音查不出来：状态和时钟都正常，系统却没把声音放出来（WebKit 276687），
   * 所以趁这些停顿换一套新的；没声音时暂停再继续也就能找回来 */
  fresh() { if (PHONE && !this.off && this.ctx && !this.busy && performance.now() - this.builtAt > 1e4) { this._build(); this.wait = 5e3 } return this.start() }
  /* 手机上来电、切后台、别的应用放声音、插拔耳机都会打断网页声音。iPhone 上有时打断后状态仍是 running，时间却不再往前走
   * （WebKit 263627、276016、276687），只看状态发现不了，所以盯着时间：停了先挂起再恢复，还不行就等下一次触碰时重建。 */
  _watch() {
    const c = this.ctx; if (!c || this.off || navigator.userActivation?.hasBeenActive === false) return
    if (c.state === 'running' && c.currentTime !== this.seen) { this.seen = c.currentTime; this.stuck = 0; this.dead = false; if (performance.now() - this.builtAt > 6e4) this.wait = 5e3; return }
    this.stuck++
    if (c.state !== 'running') c.resume().catch(() => {}); else if (this.stuck % 4 === 2) this._kick()
    if (this.stuck >= 8) this.dead = true
  }
  _kick() { const c = this.ctx; c.suspend().catch(() => {}); setTimeout(() => { if (!this.off && c === this.ctx) c.resume().catch(() => {}) }, 250) }
  /* 页面看不见时主动停下，回来时再接上，比等系统打断更可靠 */
  sleep() { this.off = true; this.ctx?.suspend().catch(() => {}) }
  wake() { this.off = false; this.stuck = 0; if (this.ctx) this.ctx.state === 'running' ? this._kick() : this.ctx.resume().catch(() => {}) }
  /* 建立声音环境和总线。重建时录音不用重新解码，旧的那套直接关掉 */
  _build() {
    const AC = window.AudioContext || window.webkitAudioContext, old = this.ctx
    if (!AC) return false
    if (old) { old.onstatechange = old.onerror = null; old.close().catch(() => {}); if (navigator.audioSession) navigator.audioSession.type = 'auto'; this.wait = Math.min(6e4, this.wait * 2) } else setInterval(() => this._watch(), BEAT)
    if (navigator.audioSession) navigator.audioSession.type = 'playback' // iPhone 拨到静音时网页音效默认也被静音；重建时先还原再设，系统才会重新启用声音
    this.builtAt = performance.now(); this.dead = false; this.stuck = 0; this.seen = -1; this.live.clear(); this.beds = this.echo = this.den = this.denG = null
    const c = this.ctx = new AC({ latencyHint: 'interactive' }); let cut = false
    c.onstatechange = () => { if (c.state === 'interrupted') cut = true; else if (c.state === 'running' && cut) { cut = false; this._kick() } }
    c.onerror = () => { this.dead = true }                               // 声卡出错（新版 Chrome 会通知）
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
    this.volumes(); this._ambience()
    return true
  }
  volumes() {
    if (!this.ctx) return
    this.master.gain.value = settings.volume; this.sfx.gain.value = settings.volSfx; this.ui.gain.value = settings.volUI * 0.85; this.amb.gain.value = settings.volMusic * 0.8
  }
  /* 脉冲响应：几次砖墙回声 + 衰减的扩散尾音（与声卡同采样率，否则卷积器抛错） */
  _ir(len, decay, walls) {
    const R = this.ctx.sampleRate, n = R * len | 0, id = R + '/' + walls; if (this.irs[id]) return this.irs[id]
    const b = this.irs[id] = this.ctx.createBuffer(2, n, R)
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0
      for (let i = 0; i < n; i++) { const t = i / R; lp += ((Math.random() * 2 - 1) - lp) * Math.max(0.05, (walls === 2 ? 0.7 : walls === 3 ? 0.42 : walls ? 0.55 : 0.8) - t * (walls ? 0.6 : 0.35)); d[i] = lp * Math.exp(-t * decay) * Math.min(1, t * (walls === 2 ? 160 : 40)) * 0.5 }
      if (walls === 2) for (let k = 0; k < 14; k++) { const t = 0.004 + k * 0.0048 * rnd(0.8, 1.2), s = t * R | 0; for (let i = 0; i < 40; i++) d[s + i] += (Math.random() * 2 - 1) * 0.75 * Math.exp(-i / 12) * (1 - k / 16) }
      else if (walls) for (const [t, g] of [[0.031, 0.8], [0.052, 0.55], [0.078, 0.5], [0.113, 0.32], [0.17, 0.2], [0.26, 0.12]]) { const s = (t * (ch ? 1.06 : 1)) * R | 0; for (let i = 0; i < 90; i++) d[s + i] += (Math.random() * 2 - 1) * g * Math.exp(-i / 22) }
    }
    return b
  }
  /* 载入全部录音；断网失败时，下次点击会再试 */
  async _bank() {
    if (this.ok || this.busy) return
    this.busy = true
    try { await Promise.all([this._load('core'), this._load('wide'), this._load('knife'), this._load('feel')]); this.ok = true; this._track(); this._extra('steps'); this._extra('toss') } catch (e) { console.warn('音效载入失败', e); this.files = null }
    if (!this.ok) this.busy = false; else Promise.all([this._load('amb'), this._load('far')]).then(() => { this.bedsOk = true; this._ambience() }).catch((e) => console.warn('环境声载入失败', e)).finally(() => { this.busy = false })
  }
  /* 自带索引的音轨：各种地面的脚步、丢出去的东西落地。载入失败就先用 core 里的旧录音 */
  async _extra(k) { try { await this._load(k, await fetchAsset(`snd/${k}.json`, 'json')) } catch (e) { console.warn('音轨载入失败: ' + k, e); if (this.files) this.files[k] = null } }
  /* 提前把文件取回来，点开始时只剩解码 */
  prefetch() { this.files ||= { index: fetchAsset('snd/index.json', 'json') }; for (const k of ['core', 'wide', 'knife', 'feel', 'steps', 'toss', 'amb', 'far']) (this.files[k] ||= fetchAsset('snd/' + k + '.mp3')).catch(() => {}); this.files.index.catch(() => {}); return this.files }
  /* 解码一条音轨并按索引切开。各浏览器解 mp3 时开头补的空白不一样长，用音轨开头的定位脉冲对齐 */
  async _load(name, own = null) {
    const F = this.prefetch(), [idx, bytes] = await Promise.all([own ? { [name]: own } : F.index, F[name]]), c = this.ctx, all = await new Promise((ok, no) => { const p = c.decodeAudioData(bytes.slice(0), ok, no); p?.catch?.(no) })
    const R = all.sampleRate, ch = Array.from({ length: all.numberOfChannels }, (_, i) => all.getChannelData(i)); let o = 0; while (o < R && Math.abs(ch[0][o]) < 0.4) o++
    if (o >= R) throw new Error('音轨缺少定位脉冲: ' + name)
    for (const k in idx[name]) this.buf[k] = idx[name][k].map(([t, d, mono]) => { const n = Math.round(d * R), a = o + Math.round(t * R), l = mono ? ch.slice(0, 1) : ch, b = c.createBuffer(l.length, n, R); l.forEach((x, i) => b.copyToChannel(x.subarray(a, a + n), i)); return b })
  }
  _loop(buf, gain, pos, ref = 3) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = buf; s.loop = true; g.gain.value = 0; g.gain.setTargetAtTime(gain, c.currentTime, 0.8); s.connect(g); let out = g, pan = null
    if (pos) { pan = c.createPanner(); pan.panningModel = 'equalpower'; pan.distanceModel = 'inverse'; pan.refDistance = ref; pan.rolloffFactor = 1.1; g.connect(pan); out = pan }
    out.connect(this.amb); s.start(0, Math.random() * buf.duration); return { s, g, pan, pos }
  }
  /* 换地图时换环境声：place = { beds: [[种类, 位置|null]], calls: [[叫声, 最短间隔, 最长间隔]] } */
  scene(place) { this.place = place; this.cave = 0; if (this.ok) this._track(); this._ambience() }
  /* 有的地图另带一条音轨（雪山的踩雪、滴水、风声），进这张图才下载 */
  async _track() {
    const k = this.place?.track; if (!k || this.buf['bed_' + this.place.beds[0][0]] || this.adding) return; this.adding = true
    try { this.files[k + '_i'] ||= fetchAsset(`snd/${k}.json`, 'json'); this.files[k] ||= fetchAsset(`snd/${k}.mp3`); await this._load(k, await this.files[k + '_i']); this._ambience() } catch (e) { console.warn('地图音轨载入失败', e); this.files[k] = this.files[k + '_i'] = null } finally { this.adding = false }
  }
  _ambience() {
    if (!this.bedsOk) return
    for (const l of this.beds || []) { l.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25); l.s.stop(this.ctx.currentTime + 1.5) }
    this.beds = (this.place?.beds || [['wind']]).filter(([k]) => this.buf['bed_' + k]).map(([k, pos, g = 1]) => this._loop(this.buf['bed_' + k][0], BEDS[k] * g, pos, REF[k]))
    this.calls = (this.place?.calls || [['bird', 25, 70, 0.6]]).map(([n, a, b, g = 1, spots]) => ({ n, a, b, g, spots, t: rnd(a * 0.5, b) }))
  }
  /* 偶尔的鸟叫、汽笛、钟声，让环境不是一条直线；岸线上的浪声跟着人平移 */
  life(dt, pos) {
    if (!this.beds) return
    for (const l of this.beds) if (l.pan) { const x = l.pos[0] ?? pos.x, z = l.pos[2] ?? pos.z; if (l.pan.positionX) { l.pan.positionX.value = x; l.pan.positionY.value = l.pos[1]; l.pan.positionZ.value = z } else l.pan.setPosition(x, l.pos[1], z) }
    for (const c of this.calls) if ((c.t -= dt) < 0) { c.t = rnd(c.a, c.b); if (c.spots) { const s = c.spots[Math.random() * c.spots.length | 0]; if (Math.hypot(s[0] - pos.x, s[2] - pos.z) < 34) this.play(c.n, { pos: [s[0] + rnd(-2, 2), s[1], s[2] + rnd(-2, 2)], gain: rnd(0.6, 1.2) * c.g, bus: 'amb', wet: 0.6 }); continue } const a = rnd(0, 6.28), far = c.n === 'horn' || c.n === 'bell' ? 40 : 18; this.play(c.n, { pos: [pos.x + Math.cos(a) * far, 10, pos.z + Math.sin(a) * far], gain: rnd(1.8, 3) * c.g * (c.n === 'horn' ? 0.7 : c.n === 'bell' ? 1.2 : 1), bus: 'amb', wet: 0.4 }) }
  }
  /* open：0 是封闭的屋里，1 是开阔的户外；屋里环境声变闷变轻，回声变密 */
  space(open, dt, at = null) {
    if (!this.ok) return
    // 冰洞里换一套又长又冷的回声：按离洞中心的远近过渡
    const Z = this.place?.cave; if (Z || this.cave) { const v = Z && at ? Math.max(...Z.map(([x, z, r]) => 1 - Math.max(0, Math.hypot(at.x - x, at.z - z) - r) / 4)) : 0; this.cave = Math.max(0, Math.min(1, v)); if (this.cave && !this.den) { try { this.den = this.ctx.createConvolver(); this.den.buffer = this._ir(2.6, 2.1, 3); this.denG = this.ctx.createGain(); this.denG.gain.value = 0; this.send.connect(this.den); this.den.connect(this.denG).connect(this.sfx) } catch { this.den = null } } this.denG?.gain.setTargetAtTime(1.5 * this.cave, this.ctx.currentTime, 0.1); open = Math.max(open, this.cave * 0.55) }
    this.open = (this.open ?? open) + (open - (this.open ?? open)) * (1 - Math.exp(-dt * 5)); const t = this.ctx.currentTime, k = 1 - this.open
    this.wet.gain.setTargetAtTime(0.55 * (1 - k * 0.8), t, 0.05); this.roomG.gain.setTargetAtTime(0.75 * k * (1 - (this.cave || 0) * 0.7), t, 0.05); this.air.frequency.setTargetAtTime(900 + 17000 * this.open ** 2, t, 0.1)
  }
  listener(cam) {
    if (!this.ok) return
    // 直接赋值，不排自动化曲线：听者一旦有曲线，每个带方位的声音都要逐个采样算方向，交火时音频线程的负担会翻倍
    const l = this.ctx.listener, e = cam.matrixWorld.elements, p = cam.position; this.at = [p.x, p.y, p.z]
    if (l.positionX) { for (const [k, v] of [['positionX', p.x], ['positionY', p.y], ['positionZ', p.z], ['forwardX', -e[8]], ['forwardY', -e[9]], ['forwardZ', -e[10]], ['upX', e[4]], ['upY', e[5]], ['upZ', e[6]]]) l[k].value = v } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(-e[8], -e[9], -e[10], e[4], e[5], e[6]) }
  }
  /* 枪声按距离在“近”和“远”两套缓冲之间过渡，远处只剩闷响和回声 */
  shot(id, o = {}) {
    const open = this.open ?? 1, sup = SUP[id], [as, rate, vol] = this.buf['shot_' + id] ? [id, 1, 1] : AKIN[id] || ['nx4', 1, 1]; id = as
    if (!o.pos) {
      // 连射时上一发的回声让位给新的一发，否则叠成一片轰鸣
      const t = this.ctx.currentTime; if (this.echo && t - this.echo.t < 0.4) this.echo.g.gain.setTargetAtTime(this.echo.v * 0.3, t, 0.03)
      const v = 0.62 * open * vol, g = this.play('tail_' + id, { gain: v, rate }); this.echo = g && { g, v, t }
      return this.play('shot_' + id, { gain: 0.95 * vol, rate, wet: sup ? 0.15 : 0.22, ...o }) }
    const d = this.at ? Math.hypot(o.pos[0] - this.at[0], o.pos[2] - this.at[2]) : 0, f = Math.min(1, Math.max(0, (d - 6) / 26)), lag = Math.min(0.12, d / 343), q = (sup ? 0.55 : 1) * vol; o = { ...o, rate }
    if (f < 1) this.play('tail_' + id, { ...o, gain: (1 - f) * open, delay: lag }); if (f < 1) this.play('shot_' + id, { ...o, gain: 1.5 * q * (1 - f), wet: 0.3, delay: lag }); if (f > 0) this.play('far_' + id, { ...o, gain: 1.5 * q * f, wet: 0.3, delay: lag })
  }
  /* 机枪开转的声音：把真枪击锤的轻响一颗颗排密，转得越快越密、越尖。k 是转速 0 到 1；pos 省略是自己 */
  motor(id, k, pos = null, big = true) {
    const M = this.motors ||= new Map(); let m = M.get(id); if (!this.ok || this.ctx.state !== 'running') return
    if (m && m.c !== this.ctx) { M.delete(id); m = null }
    if (k < 0.02) { if (m) { M.delete(id); m.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05); m.s.stop(this.ctx.currentTime + 0.3) } return }
    const c = this.ctx, t = c.currentTime
    if (!m) {
      if (M.size > 3) return
      const s = c.createBufferSource(), g = c.createGain(); s.buffer = this._whir(); s.loop = true; g.gain.value = 0; s.connect(g); let p = null
      if (pos) { p = c.createPanner(); p.panningModel = opt.hrtf ? 'HRTF' : 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 2.2; p.rolloffFactor = 1.1; g.connect(p).connect(this.sfx) } else g.connect(this.sfx)
      s.start(); M.set(id, m = { c, s, g, p })
    }
    m.s.playbackRate.setTargetAtTime((big ? 0.32 : 0.45) + (big ? 0.72 : 0.62) * k, t, 0.03); m.g.gain.setTargetAtTime((big ? 0.55 : 0.3) * Math.min(1, k * 1.6) * (pos ? 1.8 : 1), t, 0.03)
    if (pos) { if (m.p.positionX) { m.p.positionX.value = pos[0]; m.p.positionY.value = pos[1]; m.p.positionZ.value = pos[2] } else m.p.setPosition(...pos) }
  }
  _whir() {
    if (this.whir) return this.whir
    const R = this.ctx.sampleRate, N = 24, step = Math.round(R / 34), b = this.ctx.createBuffer(1, step * N, R), out = b.getChannelData(0), put = (src, at, g, len, rate) => { const d = src.getChannelData(0), k = src.sampleRate / R * rate; let o = 0, pk = 0; for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > pk) { pk = Math.abs(d[i]) } while (o < d.length && Math.abs(d[o]) < pk * 0.2) o++; for (let i = 0; i < len; i++) { const x = o + i * k | 0; if (x >= d.length) break; out[(at + i) % out.length] += d[x] / pk * g * Math.exp(-i / len * 3.5) } }
    for (let i = 0; i < N; i++) { put(this.buf.dry[i % this.buf.dry.length], i * step, i % 6 ? 0.42 : 0.6, step * 1.6 | 0, 1.25); put(this.buf.gear[i % this.buf.gear.length], i * step + (step >> 1), 0.2, step * 2, 0.7) }
    return (this.whir = b)
  }
  /* 冲刺时耳边的风和喘气，都取自风声录音：风随速度起来，喘气随体力掉下去，吸短呼长。k、tired 都是 0 到 1 */
  rush(k, tired, dt) {
    const l = this.buf.bed_wind; if (!this.ok || !l || this.ctx.state !== 'running') return
    const c = this.ctx, t = c.currentTime
    if (!this.air2 || this.air2.c !== c) {
      if (k < 0.05 && tired < 0.05) return
      const src = (rate, ...fs) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = l[0]; s.loop = true; s.playbackRate.value = rate; g.gain.value = 0; let out = s; for (const [type, f, q] of fs) { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; out.connect(b); out = b } out.connect(g).connect(this.sfx); s.start(0, Math.random() * l[0].duration); return { g, s, f: out } }
      this.air2 = { c, wind: src(1.9, ['highpass', 260, 0.5], ['lowpass', 1500, 0.6]), lung: src(2.6, ['highpass', 420, 0.7], ['bandpass', 1250, 0.9]), u: 0 }
    }
    const A = this.air2; A.u += dt * lerp1(0.42, 0.78, tired); const u = A.u % 1, breath = u < 0.36 ? Math.sin(u / 0.36 * Math.PI) * 0.7 : u < 0.44 ? 0 : Math.sin((u - 0.44) / 0.56 * Math.PI)
    A.wind.g.gain.setTargetAtTime(k * k * 0.85, t, 0.06); A.wind.f.frequency.setTargetAtTime(900 + 900 * k, t, 0.1)
    A.lung.g.gain.setTargetAtTime(Math.max(0, tired - 0.12) * breath * 1.5, t, 0.035); A.lung.f.frequency.setTargetAtTime(u < 0.4 ? 1700 : 1050, t, 0.05)
  }
  /* 枪管过热：一阵蒸汽声，取海浪录音里的高频 */
  hiss(pos = null) {
    const l = this.buf.bed_surf || this.buf.bed_fountain; if (!this.ok || !l || this.ctx.state !== 'running') return
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = l[0]; s.playbackRate.value = 1.6; f.type = 'highpass'; f.frequency.setValueAtTime(3200, t); f.frequency.linearRampToValueAtTime(6200, t + 1.7); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(pos ? 2.6 : 1.5, t + 0.05); g.gain.setTargetAtTime(0, t + 0.12, 0.5)
    s.connect(f).connect(g); if (pos) { const p = c.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 2.2; p.rolloffFactor = 1.4; if (p.positionX) { p.positionX.value = pos[0]; p.positionY.value = pos[1]; p.positionZ.value = pos[2] } else p.setPosition(...pos); g.connect(p).connect(this.sfx) } else g.connect(this.sfx)
    s.start(t, Math.random() * Math.max(0, l[0].duration - 4)); s.stop(t + 2.2)
  }
  /* 机械声：同一个动作，不同的枪用各自的录音 */
  part(kind, id, o) { const k = kind + '_' + KIT[id]; this.play(this.buf[k] ? k : kind, o) }
  /* 自己被击倒：耳朵一闷，外面的声音退到很远，再慢慢回来 */
  fall(head) {
    if (!this.ok) return
    const t = this.ctx.currentTime, f = this.ear.frequency
    f.cancelScheduledValues(t); f.setValueAtTime(20000, t); f.exponentialRampToValueAtTime(head ? 260 : 420, t + 0.07); f.setValueAtTime(head ? 260 : 420, t + 0.55); f.exponentialRampToValueAtTime(2600, t + 1.5)
    this.play('down', { bus: 'ui', gain: 1.1 })
  }
  /* 血量很低时，外面的声音像隔了一层；k 从 0 到 1 */
  strain(k) { if (!this.ok || Math.abs(k - (this.dim || 0)) < 0.04 && k) return; if (!k && !this.dim) return; this.dim = k; const t = this.ctx.currentTime, f = this.ear.frequency; f.cancelScheduledValues(t); f.setTargetAtTime(20000 * 0.36 ** k, t, 0.25) }
  /* 护甲碎了：mine 是自己的，own 是自己打碎了别人的，其余从那个方向传来 */
  crack({ mine = false, own = false, kill = false, at = {} }) {
    if (!this.ok) return
    if (mine) return this.play('crackSelf', { gain: 1.1 })
    if (!own) return this.play('crack', { ...at, gain: 1.1 })
    const t = this.ctx.currentTime, g = this.duck.gain; this.play('crack', { bus: 'ui', gain: kill ? 0.75 : 1.1, hall: 0.12 }); if (!kill) { g.cancelScheduledValues(t); g.setTargetAtTime(0.5, t, 0.006); g.setTargetAtTime(1, t + 0.12, 0.14) }
  }
  clear() { this.dim = 0; if (!this.ok) return; const t = this.ctx.currentTime, f = this.ear.frequency; f.cancelScheduledValues(t); f.setValueAtTime(Math.max(400, f.value), t); f.exponentialRampToValueAtTime(20000, t + 0.25) }
  /* 第 n 连杀（从 1 数）；短暂压低其他声音。每满五杀换成一串连击，中间的几杀用单声 */
  kill(n, head) {
    if (!this.ok) return
    const ace = beats(n), i = Math.min(STREAK, Math.max(1, n)) - 1, t = this.ctx.currentTime, g = this.duck.gain
    if (ace) { this.ace(); if (head) this.play('head', { bus: 'ui', gain: 0.8 }) } else this.play((head ? 'killh' : 'kill') + i, { bus: 'ui', gain: 1.15, hall: 0.22, fixed: true })
    g.cancelScheduledValues(t); g.setTargetAtTime(ace ? 0.3 : 0.42, t, 0.008); g.setTargetAtTime(1, t + (ace ? ace.at(-1) + 0.3 : 0.16), ace ? 0.35 : 0.16)
  }
  ace() { this.play('ace_heavy', { bus: 'ui', gain: 1.25, hall: 0.16, fixed: true }) }
  has(name) { return !!this.buf[name] }
  /* 同一种声音不连着放同一个录音 */
  _pick(name, n) { const o = this.last ||= {}; let i = Math.random() * n | 0; if (n > 2 && i === o[name]) i = (i + 1 + (Math.random() * (n - 1) | 0)) % n; return o[name] = i }
  /* pos 省略 = 自己发出的声音（不做定位） */
  play(name, { pos = null, gain = 1, rate = 1, wet = 0, hall = 0, bus = 'sfx', muffle = 0, delay = 0, fixed = false } = {}) {
    if (!this.ok || this.ctx.state !== 'running' || this.stuck > 1) return
    const c = this.ctx, l = this.buf[name]; if (!l) return
    const loud = gain * (pos && this.at ? 2.2 / (2.2 + 0.95 * Math.max(0, Math.hypot(pos[0] - this.at[0], pos[1] - this.at[1], pos[2] - this.at[2]) - 2.2)) : 1)
    if (bus !== 'ui' && (loud < FAINT || !this._room(loud))) return
    const s = c.createBufferSource(), g = c.createGain(); let out = g
    s.buffer = l[this._pick(name, l.length)]; s.playbackRate.value = rate * (fixed ? 1 : rnd(0.97, 1.03)); g.gain.value = gain; s.connect(g)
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
    if (bus !== 'ui') { const v = { s, g, loud, t: c.currentTime + delay, d: s.buffer.duration }; this.live.add(v); s.onended = () => { this.live.delete(v); out.disconnect() } }
    return g
  }
  /* 枪、手枪、包碰到东西的一下：v 撞得多快（米/秒），slide 贴着面滑多快，mat 碰到的是什么 */
  thud(item, { v, slide = 0, mat }, at = {}) {
    const w = WEAPONS[item], cls = w?.cls, kind = item === 'c4' ? 'Bag' : cls === 'sidearm' || !w?.mag ? 'Pistol' : 'Gun', on = GROUND[mat] || 'Hard', name = 'toss' + kind + on, k = Math.min(1.25, (v / 5.2) ** 1.15); if (k < 0.06) return
    if (!this.has(name)) return k > 0.4 && void this.play(kind === 'Pistol' ? 'drop_pistol' : 'drop', { ...at, gain: 1.1 * k })
    this.play(name, { ...at, gain: 1.5 * k, rate: ({ heavy: 0.86, sniper: 0.9, shotgun: 0.95, smg: 1.06 }[cls] || (item === 'knife' ? 1.3 : item === 'r44' || item === 'e50' ? 0.92 : 1)) * (1.05 - 0.05 * Math.min(1, k)) })
    if (slide > 1.4 && v < 7) this.play(on === 'Snow' || on === 'Soft' || kind === 'Bag' ? 'tossSlideSnow' : 'tossSlideHard', { ...at, gain: Math.min(1, slide / 5) * (kind === 'Pistol' ? 0.6 : 0.9), delay: 0.02 })
  }
  /* 声音太多时，让此刻最轻的一个（离得远，或已经快放完）给新的让位；新的比谁都轻就不放 */
  _room(loud) {
    if (this.live.size < VOICES) return true
    const t = this.ctx.currentTime; let low = null, min = loud
    for (const v of this.live) { const x = v.loud * Math.min(1, Math.max(0, 1 - (t - v.t) / v.d)); if (x < min) { min = x; low = v } }
    if (!low) return false
    this.live.delete(low); low.g.gain.cancelScheduledValues(t); low.g.gain.setTargetAtTime(0, t, 0.015); low.s.stop(Math.max(t, low.t) + 0.08); return true
  }
}
