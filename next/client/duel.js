/* 单挑模式在客户端的部分。和 5v5 接口相同（main.js 只认 five），观战、名牌、快捷消息、出发区的光幕都沿用 Bomb；丢枪、捡枪也是；没有商店和炸弹。 */
import * as THREE from 'three'
import { DUEL } from '../core/duel.js'
import { b } from './bomb-text.js'
import { Bomb } from './bomb.js'
import { BTN } from '../core/constants.js'
import { keys } from './binds.js'
import { d } from './duel-text.js'
import { DuelUI } from './duel-ui.js'

const TONE = { '': [1, 0.55, 0.16], us: [0.16, 0.55, 1], them: [1, 0.16, 0.09], both: [0.9, 0.86, 0.8] }

export class Duel extends Bomb {
  constructor(ctx, bomb) { super(ctx, bomb); this.box = bomb.box; this.hud = new DuelUI(this.ui); this.duel = true }
  start(ses, layout) { this.hud.clear(); super.start(ses, layout); document.body.classList.toggle('solo', ses.state.rd.size < 2); this._wall(ses.sim.rules) }
  stop() { if (this.on) { this.hud.clear(); document.body.classList.remove('solo') } super.stop() }
  clear() { super.clear(); this.box.visible = false }
  buyable() { return false }
  toggleShop() {}
  get carrying() { return false }
  table(state, me) { return this.hud.table(state, me) }
  sense(input) {
    if (keys.hit('use')) this.tapped |= BTN.USE; if (keys.hit('drop')) this.tapped |= BTN.DROP
    if (!this.ses.me.alive) { if (keys.hit('fire') || keys.hit('jump')) this.skip = 1; else if (keys.hit('aim')) this.skip = -1 }
    return this.ses.state.rd.size > 1 && this.chat.sense(input) ? 'look' : false
  }
  command(c) {
    if (keys.on('use')) c.buttons |= BTN.USE; if (keys.on('drop')) c.buttons |= BTN.DROP; c.buttons |= this.tapped; this.tapped = 0; delete c.load; this.chat.command(c)
  }

  react(e, at) {
    const { ses, ui: U, audio: A } = this, st = ses.state, me = ses.me, rd = st.rd, ui = (n, o = {}) => A.play(n, { bus: 'ui', ...o })
    switch (e.t) {
      case 'round': this._fence(); this.clear(); this.cd = 0; U.banner(b('round', { n: rd.n }), [e.swapped && d('swap'), rd.score.some((n) => n === rd.first - 1) && d('point')].filter(Boolean).join(' · '), 'us', 2.6); return true
      case 'go': ui('go', { gain: 0.6 }); return true
      case 'say': case 'reply': this.chat.react(e); return true
      case 'drop': case 'thud': case 'take': return super.react(e, at)
      case 'zone': U.banner(d('open'), d('openH', { t: DUEL.hold }), 'amb', 3); for (const k of [0, 1, 2]) ui('beep', { gain: 0.75, rate: 0.85 + k * 0.12, delay: k * 0.14 }); return true
      case 'taking': ui('beep', { gain: 0.6, rate: e.team === me.team ? 1.5 : 0.7 }); this.tk = 0; return true
      case 'over': {
        const won = e.team === me.team, draw = e.team === null, why = { kill: won ? 'whyWipe' : 'whyWiped', zone: won ? 'whyTook' : 'whyLost', hp: won ? 'whyMore' : 'whyLess' }[e.why]
        U.banner(draw ? d('draw') : b(won ? 'won' : 'lost'), draw ? d('drawH') : d(why), draw ? 'amb' : won ? 'us' : 'them', 3.4); if (!draw) ui(won ? 'win' : 'lose', { gain: 0.42, delay: 0.25, fixed: true }); return true
      }
    }
    return false
  }
  /* 占领区：砖亭地上一圈光，边上立起半人高的光幕，颜色跟着占领的一方变 */
  _wall(rules) {
    if (!this.wall) {
      const g = new THREE.PlaneGeometry(1, 1, 1, 1).translate(0, 0.5, 0), mat = this.wallMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color() }, a: { value: 0 }, t: { value: 0 }, k: { value: 0 } },
        vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 c; uniform float a, t, k; varying vec2 u;
          void main(){ float y = u.y, foot = exp(-y * 16.0), veil = (1.0 - y) * (1.0 - y) * (0.16 + 0.05 * sin(t * 3.0)), fill = step(y, k) * 0.16; gl_FragColor = vec4(c * 1.15, min(0.78, foot * 0.7 + veil * 1.5 + fill * 1.3) * a);      // 不用叠加发光：大太阳下的石板地会被冲成一片白
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }` })
      this.wall = new THREE.Group(); for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(g, mat); m.renderOrder = 4; this.wall.add(m) } this.world.add(this.wall)
    }
    const [x, y, z] = rules.heart, h = this.ses.world.duel.zone[2] - 0.04; this.wall.position.set(x, y + 0.03, z)
    this.wall.children.forEach((m, i) => { const q = i * Math.PI / 2; m.rotation.y = q; m.position.set(Math.sin(q) * h, 0, Math.cos(q) * h); m.scale.set(h * 2, 1.15, 1) }); this.wall.visible = false
  }
  frame(dt, cam, fresh) {
    const st = this.ses.state, me = this.ses.me, z = st.rd.zone; if (fresh) this._spot(cam); this._items(cam, dt)
    if (this.gate) { const u = this.gateMat.uniforms; u.t.value += dt; u.a.value = st.phase === 'buy' ? 1 : Math.max(0, u.a.value - dt * 2.5); this.gate.visible = u.a.value > 0 }
    const on = !!z && st.phase !== 'buy', u = this.wallMat.uniforms, who = !z ? '' : z.by === 'both' ? 'both' : z.k > 0 ? (z.team === me.team ? 'us' : 'them') : ''; u.a.value = Math.max(0, Math.min(1, u.a.value + (on && st.phase === 'live' ? dt * 3 : -dt * 2))); u.t.value += dt; this.wall.visible = u.a.value > 0
    if (on) { u.c.value.setRGB(...TONE[who]); u.k.value = z.k / DUEL.hold; if (who === 'us' || who === 'them') { this.tk = (this.tk || 0) + dt; if (this.tk > 0.5 && st.phase === 'live') { this.tk = 0; this.audio.play('beep', { bus: 'ui', gain: 0.3, rate: (who === 'us' ? 1.2 : 0.7) + z.k / DUEL.hold * 0.4 }) } } }
    if (st.phase === 'buy') { const t = Math.ceil(st.phaseT); if (t !== this.cd && t <= 3 && t > 0) this.audio.play('beep', { bus: 'ui', gain: 0.6 }); this.cd = t }
    this.hud.frame(me, this.eye(), st, this.ses.teams[me.team], cam, dt, this.chat.marks()); this.chat.frame(dt, cam, this.eye(), fresh)
  }
}
