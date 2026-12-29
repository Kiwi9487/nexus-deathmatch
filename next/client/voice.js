/* 队友和自己说话的声音。每种语言一个文件（snd/voice.zh.bin 等），里面是许多段很短的 mp3 首尾相接，voice.json 记着每段的位置；
 * 用到哪句才解码哪句，内存里不会多出几十兆。自己说的话是原声，队友的经过无线电：削掉高低频、稍微压扁。 */
import { opt } from './options.js'
import { settings } from '../../src/config.js'
import { fetchAsset } from './assets.js'

const LATE = 3.2                                       // 排队超过这么多秒的话不再说，战况早就变了
export class Voice {
  constructor(audio) { this.audio = audio; this.files = {}; this.clips = new Map(); this.line = []; this.busy = 0; this.who = null }
  /* 进入 5v5 或换语言时先把文件取回来 */
  load(lang) { return this.files[lang] ||= Promise.all([this.index ||= fetchAsset('snd/voice.json', 'json'), fetchAsset(`snd/voice.${lang}.bin`)]).then(([ix, bytes]) => ({ ...ix[lang], bytes })).catch((e) => { this.files[lang] = this.index = null; console.warn('语音载入失败', e); return null }) }
  /* 没录这一句时：先换同一个人意思相近的（spare），再换第 0 个人的 */
  async _clip(lang, who, clip, spare) {
    const f = await this.load(lang), name = [`${who}/${clip}`, `${who}/${spare}`, `0/${clip}`].find((k) => f?.clips[k]); if (!name) return null
    const id = lang + ':' + name, at = f.clips[name], old = this.clips.get(id); if (old) return old
    const buf = await new Promise((ok, no) => { const p = this.audio.ctx.decodeAudioData(f.bytes.slice(at[0], at[0] + at[1]), ok, no); p?.catch?.(no) }).catch(() => null)
    if (buf) { this.clips.set(id, buf); if (this.clips.size > 48) this.clips.delete(this.clips.keys().next().value) } return buf
  }
  /* 每次重建声音环境后，无线电的滤波也要重接 */
  _radio() {
    const c = this.audio.ctx; if (this.ctx === c) return this.radio; this.ctx = c
    const hi = c.createBiquadFilter(), lo = c.createBiquadFilter(), mid = c.createBiquadFilter(), sq = c.createDynamicsCompressor()
    hi.type = 'highpass'; hi.frequency.value = 260; lo.type = 'lowpass'; lo.frequency.value = 5200; mid.type = 'peaking'; mid.frequency.value = 1900; mid.Q.value = 0.8; mid.gain.value = 3.5
    sq.threshold.value = -22; sq.ratio.value = 5; sq.attack.value = 0.003; sq.release.value = 0.12
    hi.connect(lo).connect(mid).connect(sq).connect(this.audio.master); return this.radio = hi
  }
  /* id 谁在说，who 用第几个人的嗓音，own 是不是自己 */
  say(id, who, clip, own = false, spare = null) {
    if (!opt.volVoice || !this.audio.ok) return
    const m = { id, who, clip, spare, own, t: performance.now(), lang: settings.lang }
    if (own) { this.line.unshift(m); this.busy = Math.min(this.busy, performance.now() + 90) } else { this.line = this.line.filter((x) => x.id !== id); this.line.push(m) }
    this.tick()
  }
  /* 同一时间只有一个人在说，像真的无线电一样排队 */
  tick() {
    const now = performance.now(); if (now < this.busy || !this.line.length) { if (now >= this.busy) this.who = null; return }
    const m = this.line.shift(); if (!m.own && now - m.t > LATE * 1e3) return this.tick()
    this.busy = now + 1e3; this._speak(m)
  }
  async _speak(m) {
    const A = this.audio, buf = await this._clip(m.lang, m.who, m.clip, m.spare); if (!buf || A.ctx?.state !== 'running') { this.busy = 0; return }
    const c = A.ctx, s = c.createBufferSource(), g = c.createGain(), t = c.currentTime + 0.01; s.buffer = buf; g.gain.value = opt.volVoice * (m.own ? 0.9 : 1.15); s.connect(g); g.connect(m.own ? A.master : this._radio()); s.start(t)
    this.src?.stop?.(t + 0.05); this.src = m.own ? null : s; this.who = m.id; this.busy = performance.now() + buf.duration * 1e3 + (m.own ? 60 : 140)
    const d = A.duck.gain; d.cancelScheduledValues(t); d.setTargetAtTime(0.72, t, 0.05); d.setTargetAtTime(1, t + buf.duration, 0.2)      // 说话时枪声稍微让一点
    s.onended = () => { if (this.src === s) this.src = null }
  }
  clear() { this.line = []; this.busy = 0; this.who = null; try { this.src?.stop() } catch { /* 已经放完 */ } this.src = null }
}
