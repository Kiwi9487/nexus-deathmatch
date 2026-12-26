/* 5v5 爆破在客户端的部分：把规则事件变成画面和声音，管商店、指令和观战。main.js 只在几个固定的地方叫它。 */
import * as THREE from 'three'
import { settings } from '../../src/config.js'
import { BTN } from '../core/constants.js'
import { WEAPONS } from '../core/weapons.js'
import { RULES, isAtk } from '../core/rounds.js'
import { clamp } from '../core/math.js'
import { eyeHeight } from '../core/sim.js'
import { BombUI } from './bomb-ui.js'
import { b, lang } from './bomb-text.js'
import { rifleMaterial } from './character.js'
import { keys } from './binds.js'
import { probeUniform } from './shading.js'
import { touch } from './touch.js'

const ORDERS = ['A', 'B', 'follow', 'stay', null], US = [0.12, 0.5, 1]
/* 双方穿什么：进攻方和防守方各一组，一眼能分开 */
export const SIDES = { atk: ['breaker', 'scout', null], def: ['warden', 'ranger', 'warden'] }
const V = (a) => new THREE.Vector3(a[0], a[1], a[2])

export class Bomb {
  constructor({ ui, audio, stage, fx, kit, probes, amb }) {
    Object.assign(this, { audio, stage, fx, kit, probes, amb, on: false }); this.ui = new BombUI(ui.el.hud, ui.root)
    this.world = new THREE.Group(); this.world.visible = false; stage.scene.add(this.world); this.guns = new Map(); this._model(); this._blast()
  }
  /* back 为真时是接回一局 */
  start(ses, layout) { this.ses = ses; this.on = this.world.visible = true; this.layout = layout; this.eyeId = ses.me.id; this.wait = 0; this.send = null; this.boomT = 0; this.shake = 0; this.ui.siteAt = (p) => ses.sim.rules.siteAt(p); this.ui.show(true, layout); this.clear() }
  stop() { if (!this.on) return; this.on = this.world.visible = false; this.ui.show(false); this.clear() }
  clear() { for (const g of this.guns.values()) this.world.remove(g.root); this.guns.clear(); this.box.visible = false; this.ball.visible = false; this.boomT = 0 }

  /* ---------- 看谁 ---------- */
  /* 活着看自己；倒下后先放完倒地镜头，再接到队友的第一视角 */
  eye() { return this.ses.state.players.find((p) => p.id === this.eyeId) || this.ses.me }
  mates() { const me = this.ses.me; return this.ses.state.players.filter((p) => p.team === me.team && p !== me && p.alive) }
  next() { const l = this.mates(), i = l.findIndex((p) => p.id > this.eyeId); if (l.length) this.eyeId = l[i < 0 ? 0 : i].id; return l.length > 0 }
  get watching() { return this.eyeId !== this.ses.me.id }
  /* deathT：倒地镜头放了多久；返回 true 表示刚切到另一个人 */
  follow(dt, deathT) {
    const me = this.ses.me, was = this.eyeId
    if (me.alive) this.eyeId = me.id
    else if (this.eyeId === me.id) { if (deathT > 3 || (deathT > 0.6 && this.skip)) this.next() } else if (!this.eye().alive) { this.wait += dt; if (this.wait > 1.3) { this.wait = 0; this.next() } } else { this.wait = 0; if (this.skip) this.next() }
    this.skip = false; return was !== this.eyeId
  }

  /* ---------- 输入 ---------- */
  buyable() { return this.on && this.ses.state.phase === 'buy' && this.ses.me.alive }
  toggleShop() { if (this.ui.shopOn) this.ui.open(false); else if (this.buyable()) { this.ui.orders(false); this.ui.open(true); this.audio.play('click', { bus: 'ui', gain: 0.5 }) } }
  shop(id) { if (id === 'close') return this.ui.open(false); const me = this.ses.me; if (me.bag.some((x) => x.item === id)) { if (touch.enabled) this.send = { buy: 'sell:' + id } } else this.send = { buy: id } }
  sell(id) { if (id && id !== 'close') this.send = { buy: 'sell:' + id } }
  order(i) { const k = ORDERS[+i]; this.send = { order: k }; this.last = +i; this.ui.orders(false) }
  /* 每帧一次，在转视角之前；返回 true 表示鼠标归商店用 */
  sense(input) {
    const U = this.ui; if (U.shopOn && !this.buyable()) U.open(false)
    if (keys.hit('order') && this.ses.me.alive) { U.orders(!U.orderOn, this.last); if (U.orderOn) U.open(false) }
    if (touch.enabled && keys.hit('arms')) this.toggleShop()
    if (!this.ses.me.alive) { U.orders(false); if (keys.hit('fire') || keys.hit('jump')) this.skip = true }
    if (!U.shopOn || touch.enabled) return U.shopOn
    const { dx, dy } = input.consumeLook(); U.point(dx, dy)
    if (keys.hit('fire') && U.hot) this.shop(U.hot); if (keys.hit('aim')) this.sell(U.hot)
    return true
  }
  /* 指令菜单开着时，数字键选指令 */
  digit(code) { if (!this.on || !this.ui.orderOn) return false; const i = +code.slice(5) - 1; if (/^Digit[1-5]$/.test(code)) { this.order(i); this.swallow = performance.now(); return true } return false }
  get busy() { return performance.now() - (this.swallow || -999) < 120 }
  command(c) { if (this.ui.shopOn) c.buttons &= BTN.USE; if (keys.on('use')) c.buttons |= BTN.USE; if (keys.on('drop')) c.buttons |= BTN.DROP; delete c.load; if (this.send) { Object.assign(c, this.send); this.send = null } }

  /* ---------- 事件 ---------- */
  /* 返回 true 表示不用再走死斗那套 */
  react(e, at) {
    const st = this.ses.state, me = this.ses.me, rd = st.rd, A = this.audio, U = this.ui, own = (id) => id === me.id, who = st.players.find((p) => p.id === e.id), ui = (n, o = {}) => A.play(n, { bus: 'ui', ...o })
    switch (e.t) {
      case 'round': { const k = b(isAtk(st, me) ? 'atk' : 'def'); this.clear(); this.last = undefined; U.orders(false); U.banner(e.swapped ? b('swap', { k: k.toLowerCase() }) : b('round', { n: rd.n }) + ' · ' + k, b(isAtk(st, me) ? 'atkTask' : 'defTask'), 'us', 4.2); this.cd = 0; return true }
      case 'go': U.open(false); ui('go', { gain: 0.6 }); return true
      case 'buy': if (own(e.id)) { ui('draw', { gain: 0.6 }); ui('gear', { gain: 0.5, delay: 0.05 }) } return true
      case 'sold': if (own(e.id)) ui('gear', { gain: 0.6 }); return true
      case 'deny': if (own(e.id)) ui('dry', { gain: 0.6 }); return true
      case 'drop': case 'bombdrop': A.play('drop', at(e.pos, { gain: 1.1, delay: 0.2 })); return true
      case 'take': case 'bombtake': if (who) A.play('gear', own(e.id) ? { gain: 0.7 } : at(who.pos)); if (e.t === 'bombtake' && own(e.id)) ui('beep', { gain: 0.35, rate: 1.3 }); return true
      case 'planting': case 'defusing': A.play('cloth', own(e.id) ? { gain: 0.7 } : at(e.pos, { gain: 1.4 })); for (let i = 0; i < (e.t === 'planting' ? 6 : 3); i++) A.play('beep', own(e.id) ? { gain: 0.25, rate: 1.7 + (i * 7 % 5) * 0.12, delay: 0.7 + i * 0.42 } : at(e.pos, { gain: 0.5, rate: 1.7 + (i * 7 % 5) * 0.12, delay: 0.7 + i * 0.42 })); return true
      case 'planted': U.banner(b('live'), (st.players.find((p) => p.id === e.id)?.name || '') + ' · ' + e.site, 'amb', 2.6); ui('beep', { gain: 0.8, rate: 0.8 }); ui('beep', { gain: 0.8, rate: 0.8, delay: 0.16 }); return true
      case 'tick': A.play('beep', { ...at(e.pos), gain: 1.5, rate: 1.15 + e.k * 0.35 }); this.flash = 1; return true
      case 'defused': ui('beep', { gain: 0.7, rate: 1.5 }); ui('beep', { gain: 0.7, rate: 2, delay: 0.13 }); return true
      case 'boom': this.boom(e.pos); return true
      case 'over': { const won = e.team === me.team, dead = b(rd.atk === e.team ? 'def' : 'atk').toLowerCase(); U.open(false); U.banner(b(won ? 'won' : 'lost'), { kill: b('whyKill', { k: dead }), boom: b('whyBoom'), defuse: b('whyDefuse'), time: b('whyTime') }[e.why], won ? 'us' : 'them', 4.6); ui(won ? 'win' : 'lose', { gain: 0.42, delay: e.why === 'boom' ? 0.9 : 0.25, fixed: true }); return true }
      case 'order': if (own(e.id)) ui('click', { gain: 0.6 }); return true
      case 'stop': return true
    }
    return false
  }
  /* 队友报点 */
  _talk() {
    const t = this.ses.teams[this.ses.me.team], me = this.ses.me; for (const q of t.talk.splice(0)) {
      if (q.id === me.id || !settings) continue
      const n = this.layout.tac.names, at = q.at ? (n[q.at]?.[lang()] || q.at) : '', p = this.ses.state.players.find((x) => x.id === q.id); if (!p) continue
      this.ui.say(p.name, b('say.' + q.k, { at, n: q.n })); this.audio.play('click', { bus: 'ui', gain: 0.22, rate: 1.5 })
    }
    for (const x of this.ses.teams) if (x !== t) x.talk.length = 0
  }
  /* 自己看见的敌人也报给队友 */
  _spot(cam) {
    const me = this.ses.me, st = this.ses.state, t = this.ses.teams[me.team]; if (!me.alive || st.phase !== 'live' || (this.sn = (this.sn || 0) + 1) % 9) return
    const f = cam.getWorldDirection(new THREE.Vector3()), o = [me.pos[0], me.pos[1] + eyeHeight(me), me.pos[2]]
    for (const q of st.players) { if (q.team === me.team || !q.alive) continue; const d = [q.pos[0] - o[0], q.pos[1] + 1.2 - o[1], q.pos[2] - o[2]], l = Math.hypot(...d); if ((d[0] * f.x + d[1] * f.y + d[2] * f.z) / l > 0.6 && this.ses.world.raycast(o, d.map((v) => v / l), l).t >= l - 0.15) t.spot(me, q) }
  }

  /* ---------- 画面里的东西 ---------- */
  _model() {
    const g = this.box = new THREE.Group(), P = this.probe = probeUniform(), add = (w, h, d, x, y, z, c, r = 0.6, m = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, envMapIntensity: 0.8 })); o.position.set(x, y, z); g.add(o); return o }; void P
    add(0.34, 0.09, 0.22, 0, 0.045, 0, 0x2a2d2c); add(0.30, 0.05, 0.075, 0, 0.115, -0.055, 0x8c5a2e, 0.8); add(0.30, 0.05, 0.075, 0, 0.115, 0.035, 0x8c5a2e, 0.8); add(0.02, 0.07, 0.20, -0.09, 0.11, -0.01, 0x151716); add(0.02, 0.07, 0.20, 0.09, 0.11, -0.01, 0x151716); add(0.15, 0.03, 0.1, 0, 0.152, -0.01, 0x1c1f20, 0.45)
    const scr = add(0.09, 0.004, 0.034, -0.012, 0.169, -0.035, 0x000000); scr.material.emissive.setRGB(0.9, 0.25, 0.05); for (let i = 0; i < 9; i++) add(0.014, 0.006, 0.012, -0.045 + (i % 3) * 0.02, 0.169, 0.0 + Math.floor(i / 3) * 0.015, 0xb9b6ad)
    this.led = add(0.014, 0.014, 0.014, 0.055, 0.174, -0.035, 0x300000); this.led.material.emissive.setRGB(1, 0.05, 0.02); g.visible = false; g.scale.setScalar(1.15); this.world.add(g)
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xff2a10, map: glow(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); this.halo.position.set(0.055, 0.2, -0.035); g.add(this.halo)
  }
  _blast() {
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec3 n, v, p; void main(){ p = position; n = normalize(normalMatrix * normal); vec4 q = modelViewMatrix * vec4(position, 1.0); v = normalize(-q.xyz); gl_Position = projectionMatrix * q; }',
      fragmentShader: `uniform float t; varying vec3 n, v, p; float h(vec3 x){ return fract(sin(dot(x, vec3(12.9, 78.2, 37.7))) * 43758.5); } float ns(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); float r = 0.0; for (int k = 0; k < 8; k++) { vec3 o = vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1); vec3 w = mix(1.0 - f, f, o); r += h(i + o) * w.x * w.y * w.z; } return r; }
        void main(){ float f = ns(p * 3.0 + t * 2.0) * 0.55 + ns(p * 7.0 - t * 3.0) * 0.3 + ns(p * 15.0) * 0.15, e = max(dot(n, v), 0.0), heat = clamp(1.25 - t * 1.5 + (f - 0.5) * 1.1, 0.0, 1.3); vec3 c = mix(vec3(0.10, 0.09, 0.085), vec3(7.0, 2.1, 0.35), smoothstep(0.1, 0.7, heat)); c = mix(c, vec3(22.0, 14.0, 6.0), smoothstep(0.75, 1.2, heat)); gl_FragColor = vec4(c, smoothstep(0.0, 0.55, e + (f - 0.5) * 0.7) * (1.0 - smoothstep(0.55, 1.0, t))); 
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }` })); this.ball.visible = false; this.ball.renderOrder = 5; this.world.add(this.ball)
  }
  boom(pos) {
    const A = this.audio, me = this.eye(), d = Math.hypot(pos[0] - me.pos[0], pos[2] - me.pos[2]), lag = Math.min(0.25, d / 343), k = clamp(1.25 - d / 70, 0.35, 1)
    // 几段真实枪炮录音放慢叠在一起，听起来是一声闷雷
    for (const [n, rate, g, t] of [['shot_x50', 0.42, 1.6, 0], ['shot_g12', 0.36, 1.5, 0.015], ['tail_x50', 0.45, 1.6, 0.05], ['far_x50', 0.4, 1.4, 0.12], ['body', 0.5, 1.1, 0.3]]) A.play(n, { bus: 'ui', gain: g * k, rate, delay: lag + t, fixed: true, hall: 0.3 })
    this.boomT = 0.0001; this.ball.position.copy(V(pos)).add(new THREE.Vector3(0, 0.8, 0)); this.ball.visible = true; this.box.visible = false; this.shake = k; this.fx.light(this.ball.position, 60)
    const L = 0.35 + (this.amb(pos) || 0.4), up = new THREE.Vector3()
    for (let i = 0; i < 46; i++) { const a = Math.random() * 6.28, r = Math.random(), e = Math.random(); up.set(Math.cos(a) * (3 + 11 * r), 1.5 + 9 * e, Math.sin(a) * (3 + 11 * r)); this.fx._add({ p: V(pos).add(new THREE.Vector3(0, 0.4, 0)), v: up.clone(), drag: 2.6, g: -0.5, s: 0.5, grow: 1.6 + e * 1.8, c: [0.32 * L, 0.3 * L, 0.28 * L], a: 0.55, life: 1.6 + e * 2.2, t: 0, r: a, rv: (r - 0.5) * 1.2 }) }
    for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, r = Math.random(); this.fx._add({ p: V(pos).add(new THREE.Vector3(0, 0.3, 0)), v: new THREE.Vector3(Math.cos(a) * 16 * r, 4 + 14 * Math.random(), Math.sin(a) * 16 * r), drag: 0.8, g: 12, s: 0.014, c: [12, 6, 2], a: 1, life: 0.6 + Math.random() * 0.9, t: 0, spark: 1 }) }
  }
  /* 地上的枪和炸弹 */
  _items(cam) {
    const rd = this.ses.state.rd, B = rd.bomb, keep = new Set()
    for (const g of rd.drops) {
      keep.add(g.uid); if (this.guns.has(g.uid)) continue
      const src = this.kit.arsenal.get(g.gun, 'tp'); if (!src) continue
      const root = new THREE.Group(), probe = probeUniform(); this.probes.sample(g.pos[0], g.pos[2], probe.value, g.pos[1]); for (const o of src.children) { const c = o.clone(); c.material = rifleMaterial(o.material, this.stage.q, probe); root.add(c) }
      root.rotation.set(0, g.uid * 2.4, Math.PI / 2, 'YXZ'); root.position.set(g.pos[0], g.pos[1] + 0.035, g.pos[2]); this.world.add(root); this.guns.set(g.uid, { root })
    }
    for (const [k, g] of this.guns) if (!keep.has(k)) { this.world.remove(g.root); g.root.traverse((o) => o.isMesh && o.material.dispose()); this.guns.delete(k) }
    const on = B.st === 'loose' || B.st === 'live' || B.st === 'safe'; this.box.visible = on; if (on) { this.box.position.set(...B.pos); this.box.rotation.y = B.pos[0] * 3 }
    this.flash = Math.max(0, (this.flash || 0) - 0.09); const f = B.st === 'live' ? this.flash : 0; this.led.material.emissiveIntensity = 0.2 + f * 12; this.halo.scale.setScalar(0.02 + f * 0.55); this.halo.material.opacity = f; void cam
  }
  shadows() { return this.box.visible ? [this.box] : [] }
  /* 每帧：画面、报点、界面 */
  frame(dt, cam, fresh) {
    const st = this.ses.state, me = this.ses.me; this._talk(); if (fresh) this._spot(cam); this._items(cam)
    if (this.boomT) { this.boomT += dt; const t = this.boomT / 1.5; this.ball.scale.setScalar(1 + 6.4 * (1 - Math.exp(-this.boomT * 7)) + this.boomT); this.ball.material.uniforms.t.value = t; if (this.boomT < 0.18) this.fx.light(this.ball.position, 60 * (1 - this.boomT / 0.2)); if (t > 1) { this.boomT = 0; this.ball.visible = false } }
    if (this.shake > 0.004) { const k = this.shake * 0.05; cam.rotation.x += (Math.random() - 0.5) * k; cam.rotation.y += (Math.random() - 0.5) * k; cam.rotation.z += (Math.random() - 0.5) * k * 0.7; this.shake *= Math.exp(-dt * 3.4) }
    if (st.phase === 'buy') { const t = Math.ceil(st.phaseT); if (t !== this.cd && t <= 3 && t > 0) this.audio.play('beep', { bus: 'ui', gain: 0.6 }); this.cd = t }
    this.ui.frame(me, this.eye(), st, this.ses.teams[me.team], cam, dt)
  }
  rim(p) { return p.team === this.ses.me.team ? US : null }
}
function glow() { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(0.3, 'rgba(255,255,255,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c) }
export { b, RULES, WEAPONS }
