/* 5v5 爆破在客户端的部分：把规则事件变成画面和声音，管商店、指令和观战。main.js 只在几个固定的地方叫它。 */
import * as THREE from 'three'
import { settings } from '../../src/config.js'
import { BTN, DT } from '../core/constants.js'
import { shapeOf } from '../core/toss.js'
import { WEAPONS } from '../core/weapons.js'
import { PRICE, RULES, isAtk } from '../core/rounds.js'
import { clamp, lerp } from '../core/math.js'
import { eyeHeight } from '../core/sim.js'
import { BombUI } from './bomb-ui.js'
import { b, kindText, lang } from './bomb-text.js'
import { rifleMaterial } from './character.js'
import { keys } from './binds.js'
import { probeUniform } from './shading.js'
import { touch } from './touch.js'
import { Chat } from './chat.js'
import { CUTS, PRESS, TURNS, screen } from './c4.js'
import { bomb as c4 } from './props.js'

const US = [0.12, 0.5, 1]
const TQ = new THREE.Quaternion(), TV = new THREE.Vector3()
const V = (a) => new THREE.Vector3(a[0], a[1], a[2])

export class Bomb {
  /* base：单挑模式（duel.js）接着用同一套界面和快捷消息，不另建一份 */
  constructor({ ui, audio, stage, fx, kit, probes, amb, skin }, base = null) {
    Object.assign(this, { audio, stage, fx, kit, probes, amb, on: false }); this.ui = base?.ui || new BombUI(ui.el.hud, ui.root, () => audio.play('click', { bus: 'ui', gain: 0.16, rate: 1.6 })); this.chat = base?.chat || new Chat({ ui: this.ui, audio, stage, skin })
    this.jobs = []; this.world = new THREE.Group(); this.world.visible = false; stage.scene.add(this.world); this.guns = new Map(); if (base) Object.assign(this, { box: base.box, ball: base.ball, led: base.led, halo: base.halo, probe: base.probe }); else { this.from = new Map(); this._model(); this._blast() }
  }
  /* back 为真时是接回一局 */
  start(ses, layout) { this.ses = ses; this.on = this.world.visible = true; this.layout = layout; this.eyeId = ses.me.id; this.wait = 0; this.send = null; this.boomT = 0; this.shake = 0; this.tapped = 0; this.ui.siteAt = (p) => ses.sim.rules.siteAt(p); this.ui.show(true, layout); this.chat.start(ses, layout); this.clear(); if (ses.state.phase === 'buy') this._fence() }
  /* 买枪阶段的边界：沿着活动范围的边，凡是能走过去的地方立一道半透明的光幕，走近才明显，开打时散掉 */
  _fence() {
    if (this.gate) { this.world.remove(this.gate); this.gate.geometry.dispose() } this.gate = null
    const W = this.ses.world, P = [], S = 0.5, pens = this.ses.sim.rules.pens, floor = (x, z) => W.groundAt(x, z, W.navY + 3, 0.05), ok = (x, z) => { const y = floor(x, z); return Number.isFinite(y) && y > -5 && !W.blocked(x, z, y + 0.5, y + 1.6, 0.05) ? y : null }
    for (const k in pens) { const has = (x, z) => pens[k].some((b) => x > b[0] && x < b[2] && z > b[1] && z < b[3])
      for (const [x0, z0, x1, z1] of pens[k]) for (const [ax, az, bx, bz, nx, nz] of [[x0, z0, x1, z0, 0, -1], [x0, z1, x1, z1, 0, 1], [x0, z0, x0, z1, -1, 0], [x1, z0, x1, z1, 1, 0]]) {
        const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / S)), dx = (bx - ax) / n, dz = (bz - az) / n
        for (let i = 0; i < n; i++) { const x = ax + dx * (i + 0.5), z = az + dz * (i + 0.5); if (has(x + nx * 0.3, z + nz * 0.3)) continue; const a = ok(x - nx * 0.35, z - nz * 0.35), c = ok(x + nx * 0.35, z + nz * 0.35); if (a === null || c === null || Math.abs(a - c) > 1) continue; const y = Math.min(a, c), h = 3.1, u = [x - dx / 2, z - dz / 2], v = [x + dx / 2, z + dz / 2]; P.push(u[0], y, u[1], 0, v[0], y, v[1], 0, v[0], y + h, v[1], 1, u[0], y, u[1], 0, v[0], y + h, v[1], 1, u[0], y + h, u[1], 1) } } }
    if (!P.length) return; const g = new THREE.BufferGeometry(), n = P.length / 4; g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => P[(i / 3 | 0) * 4 + i % 3]), 3)); g.setAttribute('k', new THREE.Float32BufferAttribute(Array.from({ length: n }, (_, i) => P[i * 4 + 3]), 1))
    this.gate = new THREE.Mesh(g, this.gateMat ||= new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: { value: 0 }, a: { value: 1 } },
      vertexShader: 'attribute float k; varying float h; varying vec3 w; void main(){ h = k; w = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float t; uniform float a; varying float h; varying vec3 w;
        void main(){ float d = distance(cameraPosition, w), near = 1.0 - smoothstep(2.0, 16.0, d), y = h * 3.1, line = fract(y * 7.0 - t * 0.35), e = fwidth(y * 7.0);
          float s = smoothstep(0.5 - e, 0.5, line) * (1.0 - smoothstep(0.5, 0.5 + e, line)), foot = exp(-y * 9.0), al = (0.10 + 0.20 * near + s * 0.30 * near + foot * 0.7) * (1.0 - smoothstep(0.55, 1.0, h)) * a;
          gl_FragColor = vec4(mix(vec3(0.10, 0.42, 0.92), vec3(0.45, 0.8, 1.0), foot), al);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })); this.gate.frustumCulled = false; this.gate.renderOrder = 4; this.world.add(this.gate)
  }
  stop() { if (!this.on) return; this.on = this.world.visible = false; this.ui.show(false); this.chat.stop(); this.clear() }
  clear() { for (const g of this.guns.values()) this.world.remove(g.root); this.guns.clear(); this.from.clear(); this.box.visible = false; this.ball.visible = false; this.boomT = 0 }

  /* ---------- 看谁 ---------- */
  /* 活着看自己；倒下后先放完倒地镜头，再接到队友的第一视角 */
  eye() { return this.ses.state.players.find((p) => p.id === this.eyeId) || this.ses.me }
  mates() { const me = this.ses.me; return this.ses.state.players.filter((p) => p.team === me.team && p !== me && p.alive) }
  /* d 为 1 往后换一个队友，-1 往前 */
  next(d = 1) { const l = this.mates().sort((a, b) => (a.id - b.id) * d), k = l.find((p) => (p.id - this.eyeId) * d > 0) || l[0]; if (k) this.eyeId = k.id; return !!k }
  get carrying() { return this.ses.sim.rules.carries(this.ses.me) }
  get watching() { return this.eyeId !== this.ses.me.id }
  /* deathT：倒地镜头放了多久，stay：放多久才转到队友；返回 true 表示刚切到另一个人 */
  follow(dt, deathT, stay = 3) {
    const me = this.ses.me, was = this.eyeId
    if (me.alive) this.eyeId = me.id
    else if (this.eyeId === me.id) { if (deathT > stay || (deathT > 0.6 && this.skip)) this.next(this.skip || 1) } else if (!this.eye().alive) { this.wait += dt; if (this.wait > 1.3) { this.wait = 0; this.next() } } else { this.wait = 0; if (this.skip) this.next(this.skip) }
    this.skip = 0; return was !== this.eyeId
  }

  /* 有人倒下：掉在地上的枪和尸体手里松开的是同一把，从他手里的位置接着往下落 */
  fell(p, corpse) {
    if (!corpse?.gunId) return; const g = this.ses.state.rd.drops.findLast((g) => g.from === p.id && g.age < 0.1), bag = corpse.gunId === 'c4'; if (!bag && corpse.gunId !== g?.gun) return
    corpse.gun.visible = false; this.flung(bag ? 'bag' : g.uid, { p: corpse.gunP.clone(), q: corpse.gunQ.clone() })
  }
  /* 从手里出去的东西：from 是它离手那一刻在画面里的位置和朝向，和模拟算出来的差一点，在零点几秒里慢慢抹平 */
  flung(key, from) { if (from) this.from.set(key, { ...from, t: 0 }); else this.from.delete(key) }
  gunAt(uid) { return this.ses.state.rd.drops.find((g) => g.uid === uid)?.gun }
  /* 这一帧它在哪：两个 tick 之间插值，再加上离手时的那点差。lift：画面里的模型原点比模拟用的低多少 */
  _place(o, g, id, key, dt, lift = 0) {
    const k = g.still ? 1 : clamp(this.ses.acc / DT, 0, 1), O = shapeOf(id).o, q = o.quaternion.set(...g.q0).slerp(TQ.set(...g.q), k); o.position.set(-O[0], -O[1] - lift, -O[2]).applyQuaternion(q)
    o.position.x += lerp(g.c0[0], g.c[0], k); o.position.y += lerp(g.c0[1], g.c[1], k); o.position.z += lerp(g.c0[2], g.c[2], k)
    const f = this.from.get(key); if (!f) return; if (!f.dq) { f.dp = f.p.clone().add(TV.set(0, -lift, 0).applyQuaternion(f.q)).sub(o.position); f.dq = f.q.clone().multiply(q.clone().invert()) }
    f.t += dt; const u = clamp(f.t / 0.2, 0, 1), w = 1 - u * u * (3 - 2 * u); if (w <= 0) return void this.from.delete(key)
    q.premultiply(TQ.identity().slerp(f.dq, w)); o.position.addScaledVector(f.dp, w)
  }

  /* ---------- 输入 ---------- */
  buyable() { return this.on && this.ses.state.phase === 'buy' && this.ses.me.alive }
  toggleShop() { if (this.ui.shopOn) this.ui.open(false); else if (this.buyable()) { this.ui.open(true); this.audio.play('click', { bus: 'ui', gain: 0.5 }) } }
  /* 点一下：买；买不起就向队友要。give.谁.什么 是替队友买 */
  shop(id) {
    if (id === 'close') return this.ui.open(false); if (id === 'auto') return void (this.queue = [...(this.ui.shop.rec || [])])
    if (id === 'ready') return void (this.send = { ready: true }); if (id.startsWith('give.')) return void (this.send = { buy: id.replaceAll('.', ':') })
    const me = this.ses.me, w = WEAPONS[id], slot = w?.slot, own = me.bag.find((x) => x.slot === slot); if (own?.item === id) { if (touch.enabled) this.sell(id) } else if (me.money + (own?.cost || 0) < PRICE[id]) this.ask(id); else { this.send = { buy: id }; if (w?.cls === 'rifle') this.ui.shop.fav = id }
  }
  sell(id) { if (id && id in PRICE) this.send = { buy: 'sell:' + id } }
  ask(id) { if (id && WEAPONS[id] && this.ses.me.load[WEAPONS[id].slot] !== id) this.send = { buy: 'ask:' + id }; else if (id) this.audio.play('dry', { bus: 'ui', gain: 0.6 }) }
  /* 每帧一次，在转视角之前；返回 true 表示鼠标归商店用 */
  sense(input) {
    const U = this.ui, can = this.buyable(); if (can !== this.can) document.body.classList.toggle('buying', this.can = can); if (U.shopOn && !can) U.open(false)
    if (keys.hit('use')) this.tapped |= BTN.USE; if (keys.hit('drop')) this.tapped |= BTN.DROP      // 按得再快也算数：先记着，等下一条指令带走
    if (touch.enabled && keys.hit('arms')) this.toggleShop()
    if (!this.ses.me.alive) { if (keys.hit('fire') || keys.hit('jump')) this.skip = 1; else if (keys.hit('aim')) this.skip = -1 }      // 左键下一个，右键上一个
    if (keys.hit('ready') && this.ses.state.phase === 'buy') this.send = { ...this.send, ready: true }
    if (!U.shopOn && this.chat.sense(input)) return 'look'
    if (!U.shopOn || touch.enabled) return U.shopOn
    const { dx, dy } = input.consumeLook(); U.shop.point(dx, dy)
    if (keys.hit('fire') && U.hot) this.shop(U.hot); if (keys.hit('aim')) this.sell(U.hot); if (keys.hit('use')) { this.ask(U.hot); this.tapped &= ~BTN.USE }
    return true
  }
  command(c) {
    if (this.queue?.length && !this.send) this.send = { buy: this.queue.shift() }      // 「按建议买」：一件一件买
    if (this.ui.shopOn) c.buttons &= ~(BTN.FIRE | BTN.ADS | BTN.RELOAD); if (keys.on('use')) c.buttons |= BTN.USE; if (keys.on('slot4')) c.buttons |= BTN.PLANT      // 开着商店也能走动
    if (touch.enabled && keys.on('use') && this.carrying && this.ses.sim.rules.siteAt(this.ses.me.pos)) { c.buttons |= BTN.PLANT; if (this.ses.me.cur !== 3) c.slot = 3 }
    if (keys.on('drop')) c.buttons |= BTN.DROP; c.buttons |= this.tapped; this.tapped = 0; delete c.load; if (this.send) { Object.assign(c, this.send); this.send = null } this.chat.command(c)
  }

  /* ---------- 事件 ---------- */
  /* 返回 true 表示不用再走死斗那套 */
  react(e, at) {
    const st = this.ses.state, me = this.ses.me, rd = st.rd, A = this.audio, U = this.ui, own = (id) => id === me.id, who = st.players.find((p) => p.id === e.id), ui = (n, o = {}) => A.play(n, { bus: 'ui', ...o })
    switch (e.t) {
      case 'round': { this._fence(); const k = b(isAtk(st, me) ? 'atk' : 'def'); this.clear(); U.banner(e.swapped ? b('swap', { k: k.toLowerCase() }) : b('round', { n: rd.n }) + ' · ' + k, kindText(rd.kind?.[me.team] || 'full')[0] + ' · ' + b(isAtk(st, me) ? 'atkTask' : 'defTask'), 'us', 4.2); this.cd = 0; return true }
      case 'go': U.open(false); ui('go', { gain: 0.6 }); return true
      case 'buy': if (own(e.id)) { ui('draw', { gain: 0.6 }); ui('gear', { gain: 0.5, delay: 0.05 }) } return true
      case 'gift': if (own(e.to)) { ui('draw', { gain: 0.6 }); ui('gear', { gain: 0.5, delay: 0.05 }) } else if (own(e.id)) ui('gear', { gain: 0.6 }); return true
      case 'say': case 'reply': this.chat.react(e); return true
      case 'ask': return true
      case 'sold': if (own(e.id)) ui('gear', { gain: 0.6 }); return true
      case 'deny': if (own(e.id)) ui('dry', { gain: 0.6 }); return true
      // 出手时只有衣料和背带的声音，落地的声音等它真的碰到东西那一刻
      case 'drop': case 'bombdrop': if (e.id) { const mine = e.id === this.eyeId; A.play('cloth', mine ? { gain: 0.8 } : at(e.pos, { gain: 1.2 })); A.play('gear', mine ? { gain: 0.45 } : at(e.pos, { gain: 0.8 })) } return true
      case 'thud': A.thud(e.item, e, at(e.pos)); return true
      case 'take': case 'bombtake': if (who) A.play('gear', own(e.id) ? { gain: 0.7 } : at(who.pos)); if (e.t === 'bombtake' && own(e.id)) ui('beep', { gain: 0.35, rate: 1.3 }); return true
      case 'planting': case 'defusing': {
        // 每一下按键、拧面板和剪线都有自己的声音，时刻和手上的动作是同一张表；中途停下就不再响
        const mine = e.id === this.eyeId, put = (n, t, gain, rate) => t >= 0 && this.jobs.push({ id: e.id, n, t: st.tick / 64 + t, o: { gain, rate } }); this.put = at
        A.play('cloth', mine ? { gain: 0.7 } : at(e.pos, { gain: 1.4 })); this.jobs = this.jobs.filter((j) => j.id !== e.id); const from = who?.use?.t || 0
        if (e.t === 'planting') { for (const t of PRESS) put('beep', t, mine ? 0.26 : 0.55, 1.75); put('beep', 3.7, mine ? 0.3 : 0.6, 1.2); put('drop', 3.5, mine ? 0.5 : 0.8, 1.3) } else { for (const t of TURNS) put('gear', t - from, mine ? 0.28 : 0.6, 1.5); for (const t of CUTS) put('dry', t - from, mine ? 0.5 : 0.9, 1.35) }
        return true
      }
      case 'planted': U.banner(b('live'), (st.players.find((p) => p.id === e.id)?.name || '') + ' · ' + e.site, 'amb', 2.6); ui('beep', { gain: 0.8, rate: 0.8 }); ui('beep', { gain: 0.8, rate: 0.8, delay: 0.16 }); return true
      case 'tick': A.play('beep', { ...at(e.pos), gain: 1.5, rate: 1.15 + e.k * 0.35 }); this.flash = 1; return true
      case 'defused': ui('beep', { gain: 0.7, rate: 1.5 }); ui('beep', { gain: 0.7, rate: 2, delay: 0.13 }); return true
      case 'boom': this.boom(e.pos); return true
      case 'over': { const won = e.team === me.team, dead = b(rd.atk === e.team ? 'def' : 'atk').toLowerCase(); U.open(false); U.banner(b(won ? 'won' : 'lost'), { kill: b('whyKill', { k: dead }), boom: b('whyBoom'), defuse: b('whyDefuse'), time: b('whyTime') }[e.why], won ? 'us' : 'them', 4.6); ui(won ? 'win' : 'lose', { gain: 0.42, delay: e.why === 'boom' ? 0.9 : 0.25, fixed: true }); return true }
      case 'stop': this.jobs = this.jobs.filter((j) => j.id !== e.id); return true
    }
    return false
  }
  /* 自己看见的敌人也报给队友 */
  _spot(cam) {
    const me = this.ses.me, st = this.ses.state, t = this.ses.teams[me.team]; if (!me.alive || st.phase !== 'live' || (this.sn = (this.sn || 0) + 1) % 9) return
    const f = cam.getWorldDirection(new THREE.Vector3()), o = [me.pos[0], me.pos[1] + eyeHeight(me), me.pos[2]]
    for (const q of st.players) { if (q.team === me.team || !q.alive) continue; const d = [q.pos[0] - o[0], q.pos[1] + 1.2 - o[1], q.pos[2] - o[2]], l = Math.hypot(...d); if ((d[0] * f.x + d[1] * f.y + d[2] * f.z) / l > 0.6 && this.ses.world.raycast(o, d.map((v) => v / l), l).t >= l - 0.15) t.spot(me, q) }
  }

  /* ---------- 画面里的东西 ---------- */
  _model() {
    const g = this.box = new THREE.Group(); this.probe = probeUniform()
    for (const o of [...c4().children]) { o.position.y = 0.0435; if (o.name === 'lamp') this.led = o; else if (o.name !== 'screen') o.material = rifleMaterial(o.material, this.stage.q, this.probe); g.add(o) }
    this.code = screen(); this.code.position.y += 0.0435; this.code.show('*******'); g.add(this.code); g.visible = false; this.world.add(g)
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xff2a10, map: glow(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); this.halo.position.set(0.046, 0.108, 0.034); g.add(this.halo)
  }
  /* 爆炸：几十团朝向镜头的火球，先亮后冷却成烟，边缘用噪声撕开，贴地处变淡 */
  _blast() {
    const N = 34, P = [], D = [], S = [], I = []; let q = 7; const r = () => (q = (q * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < N; i++) {
      const a = r() * 6.283, low = i < 12, e = low ? r() * 0.16 : 0.15 + r() ** 0.8 * 1.35, l = low ? 4.6 + r() * 3 : 1.2 + r() * 3.6, d = [Math.cos(a) * Math.cos(e) * l, Math.sin(e) * l * 1.35 + 0.4, Math.sin(a) * Math.cos(e) * l], z = [low ? 1.5 + r() * 0.8 : 2 + r() * 1.5, r() * 40, r() * (low ? 0.08 : 0.22), 0.75 + r() * 0.5]
      for (const c of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(c[0], c[1], 0); D.push(...d); S.push(...z) } I.push(...[0, 1, 2, 0, 2, 3].map((k) => k + i * 4))
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('dir', new THREE.Float32BufferAttribute(D, 3)); g.setAttribute('sd', new THREE.Float32BufferAttribute(S, 4)); g.setIndex(I)
    this.ball = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { t: { value: 0 }, amb: { value: 0.5 } },
      vertexShader: `attribute vec3 dir; attribute vec4 sd; uniform float t; varying vec2 u; varying vec3 k; varying float h;
        void main(){ float a = max(t - sd.z, 0.0) * sd.w, o = 1.0 - exp(-a * 7.0), s = sd.x * (0.25 + 0.95 * o + a * 0.22) * step(0.0001, a), r = sd.y + a * 0.35 * (fract(sd.y) - 0.5);
          vec3 c = dir * o + vec3(0.0, a * a * 0.25 + a * 0.55, 0.0); vec2 p = mat2(cos(r), sin(r), -sin(r), cos(r)) * position.xy; vec4 m = modelViewMatrix * vec4(c, 1.0); m.xy += p * s; m.z += s * 0.25;
          u = position.xy; k = vec3(a, sd.y, s); h = c.y + 0.5 + p.y * s; gl_Position = projectionMatrix * m; }`,
      fragmentShader: `uniform float amb; varying vec2 u; varying vec3 k; varying float h;
        float n1(vec3 x){ return fract(sin(dot(x, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        float ns(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0); return mix(mix(mix(n1(i), n1(i + e.yxx), f.x), mix(n1(i + e.xyx), n1(i + e.yyx), f.x), f.y), mix(mix(n1(i + e.xxy), n1(i + e.yxy), f.x), mix(n1(i + e.xyy), n1(i + 1.0), f.x), f.y), f.z); }
        void main(){ float r = length(u), a = k.x; vec3 q = vec3(u * 1.7, k.y + a * 0.7); float f = ns(q) * 0.5 + ns(q * 2.3) * 0.28 + ns(q * 5.1) * 0.15 + ns(q * 11.0) * 0.07;
          float d = smoothstep(0.0, 0.34, (1.0 - r) - (1.0 - f) * 0.62) * smoothstep(1.0, 0.8, r), al = d * (1.0 - smoothstep(1.1, 3.4, a)) * smoothstep(0.0, 0.9, h); if (al < 0.004) discard;
          float heat = clamp(1.35 - a * 2.1 + (f - 0.5) * 1.9 - r * 0.35, 0.0, 1.4); vec3 smoke = vec3(0.17, 0.155, 0.145) * amb * (0.55 + 0.9 * f) * (0.8 + 0.35 * u.y);
          vec3 fire = vec3(1.5, 0.30, 0.03) * smoothstep(0.12, 0.6, heat) + vec3(3.0, 0.95, 0.12) * smoothstep(0.55, 1.05, heat) + vec3(6.0, 4.6, 2.9) * smoothstep(1.0, 1.4, heat);
          gl_FragColor = vec4((smoke * (1.0 - smoothstep(0.15, 0.6, heat)) + fire) * al, al);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })); this.ball.visible = false; this.ball.renderOrder = 5; this.ball.frustumCulled = false; this.world.add(this.ball)
  }
  boom(pos) {
    const A = this.audio, me = this.eye(), d = Math.hypot(pos[0] - me.pos[0], pos[2] - me.pos[2]), lag = Math.min(0.25, d / 343), k = clamp(1.25 - d / 70, 0.35, 1)
    // 几段真实枪炮录音放慢叠在一起，听起来是一声闷雷
    for (const [n, rate, g, t] of [['shot_x50', 0.42, 1.6, 0], ['shot_g12', 0.36, 1.5, 0.015], ['tail_x50', 0.45, 1.6, 0.05], ['far_x50', 0.4, 1.4, 0.12], ['body', 0.5, 1.1, 0.3]]) A.play(n, { bus: 'ui', gain: g * k, rate, delay: lag + t, fixed: true, hall: 0.3 })
    this.boomT = 0.0001; this.ball.position.copy(V(pos)).add(new THREE.Vector3(0, 0.5, 0)); this.ball.material.uniforms.t.value = 0; this.ball.visible = true; this.box.visible = false; this.shake = k; this.fx.light(this.ball.position, 60)
    const L = 0.35 + (this.amb(pos) || 0.4); this.ball.material.uniforms.amb.value = 2 * L; this.at = pos; this.dust = L
    for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, r = Math.random(); this.fx._add({ p: V(pos).add(new THREE.Vector3(0, 0.3, 0)), v: new THREE.Vector3(Math.cos(a) * 16 * r, 4 + 14 * Math.random(), Math.sin(a) * 16 * r), drag: 0.8, g: 12, s: 0.014, c: [12, 6, 2], a: 1, life: 0.6 + Math.random() * 0.9, t: 0, spark: 1 }) }
  }
  /* 火球散开后贴地卷出去的雪尘 */
  _dust() {
    const L = this.dust * 0.8, up = new THREE.Vector3(); this.dust = 0
    for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, r = 0.4 + 0.6 * Math.random(), e = Math.random(); up.set(Math.cos(a) * (3 + 11 * r), 0.4 + 2.2 * e, Math.sin(a) * (3 + 11 * r)); this.fx._add({ p: V(this.at).add(new THREE.Vector3(0, 0.4, 0)), v: up.clone(), drag: 2.6, g: -0.5, s: 0.5, grow: 1.6 + e * 1.8, c: [0.32 * L, 0.3 * L, 0.28 * L], a: 0.4, life: 1.6 + e * 2.2, t: 0, r: a, rv: (r - 0.5) * 1.2 }) }
  }
  /* 地上的枪和炸弹 */
  _items(cam, dt) {
    const rd = this.ses.state.rd, B = rd.bomb, keep = new Set()
    for (const g of rd.drops) {
      keep.add(g.uid); if (this.guns.has(g.uid)) continue
      const src = this.kit.arsenal.get(g.gun, 'tp'); if (!src) continue
      const root = new THREE.Group(), probe = probeUniform(); this.probes.sample(g.pos[0], g.pos[2], probe.value, g.pos[1]); for (const o of src.children) { const c = o.clone(); c.material = rifleMaterial(o.material, this.stage.q, probe); root.add(c) }
      this.world.add(root); this.guns.set(g.uid, { root, probe })
    }
    // 飞着的每帧摆一次，躺稳以后就不用再动了
    for (const g of rd.drops) { const m = this.guns.get(g.uid); if (!m || !g.q || m.done) continue; this._place(m.root, g, g.gun, g.uid, dt); this.probes.sample(g.c[0], g.c[2], m.probe.value, g.c[1]); m.done = g.still && !this.from.has(g.uid) }
    for (const [k, g] of this.guns) if (!keep.has(k)) { this.world.remove(g.root); g.root.traverse((o) => o.isMesh && o.material.dispose()); this.guns.delete(k) }
    const on = B.st === 'loose' || B.st === 'live' || B.st === 'safe'; this.box.visible = on; if (on) { if (B.st === 'loose' && B.q) this._place(this.box, B, 'c4', 'bag', dt, 0.0435); else { this.box.position.set(...B.pos); this.box.rotation.set(0, this.work.yaw, 0) } this.probes.sample(B.pos[0], B.pos[2], this.probe.value, B.pos[1]) }
    this.flash = Math.max(0, (this.flash || 0) - 0.09); const f = B.st === 'live' ? this.flash : 0; this.led.material.emissiveIntensity = 0.2 + f * 12; this.halo.scale.setScalar(0.02 + f * 0.55); this.halo.material.opacity = f; void cam
  }
  /* 包现在的位置和朝向：拆包的手照着它伸过去 */
  get work() { const B = this.ses.state.rd.bomb; return { pos: B.pos, yaw: B.yaw || 0 } }
  /* 飞着的和近处地上的也有影子 */
  shadows() { const l = this.box.visible ? [this.box] : [], c = this.stage.camera.position; for (const g of this.guns.values()) if (!g.done || g.root.position.distanceToSquared(c) < 64) l.push(g.root); return l }
  /* 每帧：画面、报点、界面 */
  frame(dt, cam, fresh) {
    const st = this.ses.state, me = this.ses.me; if (fresh) this._spot(cam); this._items(cam, dt)
    if (this.jobs.length) { const now = st.tick / 64; this.jobs = this.jobs.filter((j) => { if (j.t > now) return true; const p = st.players.find((q) => q.id === j.id); if (p?.alive && p.use) this.audio.play(j.n, j.id === this.eyeId ? j.o : this.put(p.pos, j.o)); return false }) }
    if (this.boomT) { this.boomT += dt; const t = this.boomT; if (t > 0.3 && this.dust) this._dust(); this.ball.material.uniforms.t.value = t; if (t < 0.45) this.fx.light(this.ball.position, 60 * (1 - t / 0.5)); if (t > 5) { this.boomT = 0; this.ball.visible = false } }
    if (this.gate) { const u = this.gateMat.uniforms; u.t.value += dt; u.a.value = st.phase === 'buy' ? 1 : Math.max(0, u.a.value - dt * 2.5); this.gate.visible = u.a.value > 0 }
    if (this.shake > 0.004) { const k = this.shake * 0.05; cam.rotation.x += (Math.random() - 0.5) * k; cam.rotation.y += (Math.random() - 0.5) * k; cam.rotation.z += (Math.random() - 0.5) * k * 0.7; this.shake *= Math.exp(-dt * 3.4) }
    if (st.phase === 'buy') { const t = Math.ceil(st.phaseT); if (t !== this.cd && t <= 3 && t > 0) this.audio.play('beep', { bus: 'ui', gain: 0.6 }); this.cd = t }
    this.ui.frame(me, this.eye(), st, this.ses.teams[me.team], cam, dt, this.chat.marks()); this.chat.frame(dt, cam, this.eye(), fresh)
  }
  table(state, me) { return this.ui.table(state, me) }
  rim(p) { return p.team === this.ses.me.team ? US : null }
}
function glow() { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(0.3, 'rgba(255,255,255,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c) }
export { b, RULES, WEAPONS }
