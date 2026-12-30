/* 5v5 的快捷消息：圆盘选一条，进指令；规则推回 say（有人喊话）和 reply（AI 答话、报点）两种事件，这里负责念出来、写在左侧、标在场景里。
 * bomb.js 每帧叫它；联机后别人的消息也是同样的事件，不用另写。 */
import * as THREE from 'three'
import { settings } from '../../src/config.js'
import { WEAPONS } from '../core/weapons.js'
import { keys } from './binds.js'
import { lang } from './bomb-text.js'
import { phrase } from './chat-text.js'
import { touch } from './touch.js'
import { Voice } from './voice.js'
import { ICON, Wheel } from './wheel.js'

const HORN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9.2h3.7L12 4.5v15l-5.3-4.7H3z"/><path d="M14.6 8.3 16 7a7 7 0 0 1 0 10l-1.4-1.3a5.1 5.1 0 0 0 0-7.4zM17.4 5.5l1.4-1.3a11 11 0 0 1 0 15.6l-1.4-1.3a9.1 9.1 0 0 0 0-13z"/></svg>'
const WOMAN = 5, GAP = 0.7, FAR = 18, PING = { enemy: 7, hold: 9 }, SEND = { keep: 'save', bagme: 'bag' }      // WOMAN：女侦察兵的嗓音；GAP 秒内不能连发；准星指着这么近的地面才算“守那里”

export class Chat {
  constructor({ ui, audio, stage, skin }) { Object.assign(this, { ui, audio, stage, skin }); this.wheel = new Wheel(ui.el.hud); this.voice = new Voice(audio); this.pins = []; this.v = new THREE.Vector3(); ui.el.r5.insertAdjacentHTML('beforeend', '<div id="pings"></div>'); this.box = ui.el.r5.querySelector('#pings'); addEventListener('blur', () => this.wheel.close()) }
  start(ses, layout) { this.ses = ses; this.layout = layout; this.last = -9; this.stop(); this.voice.load(settings.lang) }
  stop() { this.wheel.close(); this.voice.clear(); this.out = null; for (const p of this.pins) p.e.remove(); this.pins = [] }

  /* 每帧一次，在转视角之前。返回 true 表示这一帧鼠标归圆盘用 */
  sense(input) {
    const W = this.wheel, me = this.ses.me, st = this.ses.state; if (!me.alive || st.phase === 'end') { W.close(); return false }
    if (!W.on) { if (!keys.hit('chat')) return false; this.aimAt = this._aim(); W.open(st, me); input.consumeLook(); touch.slide.x = touch.slide.y = 0; this._tick(0.35, 1.2); return true }
    if (!touch.enabled && (keys.hit('fire') || keys.hit('aim'))) { W.close(); return false }                                        // 突然要打，圆盘立刻让开
    if (!keys.on('chat')) { const k = W.release(); if (k) this.send(k); input.consumeLook(); return true }
    if (keys.hit('swap') || (touch.enabled && touch.hit('tap'))) { W.turn(); this._tick(0.35, 1.2) }
    const l = input.consumeLook(), { dx, dy } = touch.enabled ? { dx: touch.slide.x * 1.6, dy: touch.slide.y * 1.6 } : l; touch.slide.x = touch.slide.y = 0
    if (W.move(dx, dy)) this._tick(0.22, 1.7); return true
  }
  _tick(gain, rate) { this.audio.play('click', { bus: 'ui', gain, rate, fixed: true }) }
  send(k) { const t = performance.now() / 1e3; if (t - this.last < GAP) return; this.last = t; const a = this.aimAt, at = k === 'enemy' ? a?.pos : k === 'hold' && a && a.far < FAR ? a.pos : undefined; this.out = { k: SEND[k] || k, ...(at && { at }) } }
  /* 同一个键在不同时候说法不同：买枪阶段的 save 是省钱，开打后是保枪；bag 看炸弹在谁手上 */
  _key(e, p) { const { phase, rd } = this.ses.state; return e.k === 'np' ? 'welcome' : e.k === 'save' && phase !== 'buy' ? 'keep' : e.k === 'save' && p !== this.ses.me ? 'eco' : e.k === 'bag' && rd.bomb.st === 'held' && rd.bomb.id !== p.id ? 'bagme' : e.k }
  command(c) { if (this.out) { c.say = this.out; this.out = null } }
  /* 准星指着的地面 */
  _aim() {
    const c = this.stage.camera, d = c.getWorldDirection(this.v), o = c.position.toArray(), w = this.ses.world, t = w.raycast(o, d.toArray(), 90).t; if (!(t < 90)) return null
    const l = Math.max(0, t - 0.35), x = o[0] + d.x * l, z = o[2] + d.z * l, y = w.groundAt(x, z, o[1] + d.y * l + 0.3, 0.1); return Number.isFinite(y) && y > -50 ? { pos: [x, y, z].map((v) => +v.toFixed(2)), far: l } : null
  }

  /* say：有人用圆盘喊话；reply：AI 答话或报点 */
  react(e) {
    const { ses } = this, me = ses.me, p = ses.state.players.find((q) => q.id === e.id); if (!p || p.team !== me.team) return
    const own = p === me, names = this.layout.tac.names || {}, spot = typeof e.at === 'string' ? e.at : null, site = spot === 'A' || spot === 'B' ? spot : null
    const said = phrase(this._key(e, p), { site, zone: site ? null : spot, place: names[spot]?.[lang()], n: e.n, gun: WEAPONS[e.item || (WEAPONS[e.n] && e.n)]?.name }); if (!said) return
    this._line(p, own, said.text); this.voice.say(p.id, own ? 0 : this._who(p), said.clip, own, said.spare); if (own) this._tick(0.4, 1)
    if (Array.isArray(e.at) && PING[e.k]) this._pin(p.id, e.k, e.at)
  }
  /* 每个队友一局里嗓音不变；换成女侦察兵的样子时用女声 */
  _who(p) { if (this.skin?.(p.id) === 'scout') return WOMAN; return 1 + this.ses.state.players.filter((q) => q.team === p.team && q !== this.ses.me).indexOf(p) % 4 }
  _line(p, own, text) {
    const T = this.ui.el.talk, e = document.createElement('div'), b = document.createElement('b'); e.innerHTML = HORN; b.textContent = p.name; e.append(b, text); e.dataset.id = p.id; if (own) e.className = 'me'
    T.append(e); setTimeout(() => e.classList.add('out'), 5200); setTimeout(() => e.remove(), 5600); while (T.children.length > 5) T.firstChild.remove()
  }
  _pin(id, k, at) { this.pins = this.pins.filter((q) => { const old = q.id === id && q.k === k; if (old) q.e.remove(); return !old }); const e = document.createElement('div'); e.className = k; e.innerHTML = `${ICON[k]}<span></span>`; this.box.append(e); this.pins.push({ id, k, at, e, t: PING[k] }); this.audio.play('beep', { bus: 'ui', gain: 0.35, rate: k === 'enemy' ? 1.6 : 1.1 }) }

  /* live：对局正在进行；暂停时圆盘收起，不发送 */
  frame(dt, cam, eye, live) {
    if (!live) this.wheel.close(); this.voice.tick()
    const who = this.voice.who; if (who !== this.vox) { this.vox = who; for (const e of this.ui.el.talk.children) e.classList.toggle('vox', +e.dataset.id === who && e === [...this.ui.el.talk.querySelectorAll(`[data-id="${who}"]`)].at(-1)) }
    const mates = this.ses.state.players.filter((p) => p.team === this.ses.me.team); this.ui.names.forEach((e, i) => e?.classList.toggle('vox', !!mates[i] && mates[i].id === who))
    const w = innerWidth, h = innerHeight; this.pins = this.pins.filter((q) => {
      if ((q.t -= dt) <= 0) { q.e.remove(); return false }
      const v = this.v.set(q.at[0], q.at[1] + (q.k === 'enemy' ? 1.1 : 0.5), q.at[2]).project(cam); let x = v.x, y = v.y; if (v.z > 1) { x = -x; y = -1 } const m = Math.max(Math.abs(x) / 0.92, Math.abs(y) / 0.86, 1); x /= m; y /= m      // 看不见时贴着屏幕边
      q.e.style.transform = `translate(${((x * 0.5 + 0.5) * w).toFixed(1)}px, ${((0.5 - y * 0.5) * h).toFixed(1)}px)`; q.e.style.opacity = Math.min(1, q.t * 2); const d = Math.round(Math.hypot(q.at[0] - eye.pos[0], q.at[2] - eye.pos[2])); if (q.d !== d) { q.d = d; q.e.lastChild.textContent = d + ' m' } return true
    })
  }
  /* 小地图上也画出标记 */
  marks() { return this.pins }
}
