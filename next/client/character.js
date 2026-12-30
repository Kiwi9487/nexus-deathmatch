/* 敌人外观：动作片段混合下半身 + 程序化瞄准上半身 + 双手 IK 握枪 + 倒地（物理在 core/ragdoll.js） */
import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { LOOK } from './arsenal.js'
import { POSES, Rig, arcPose, mixPose, supportPose } from './rig.js'
import { boltPose } from './bolt.js'
import { Rotor, glowOf, hotBarrel } from './mg.js'
import { FP, mix, onBody, strike } from './blade.js'
import { HANDS, defusing, gripTool, planting, toolAt, twist } from './c4.js'
import { cutters } from './props.js'
import { Legs, SIDES, footTable } from './legs.js'
import { refine } from './skin.js'
import { shareBones } from './perf.js'
import { claim, edgeNormals, lineMaterial } from './outline.js'
import { shieldMaterial } from './shield.js'
import { WOUNDS, patch, probeUniform, woundUniform } from './shading.js'
import { clamp, damp, lerp, wrap } from '../core/math.js'
import { BODY, SLIDE } from '../core/constants.js'
import { WEAPONS } from '../core/weapons.js'
import { Ragdoll, blow } from '../core/ragdoll.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion()
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1)
const yq = (a) => Q().setFromAxisAngle(Y, a), ONE = Q(), ONE3 = V(1, 1, 1)
const _ap = V(), _aq = Q(), _as = V(), _bp = V(), _bq = Q()
function blend(a, b, k) { a.decompose(_ap, _aq, _as); b.decompose(_bp, _bq, _as); return a.compose(_ap.lerp(_bp, k), _aq.slerp(_bq, k), _as.set(1, 1, 1)) }
const LOWER = ['Pelvis', 'Spine', 'LThigh', 'LCalf', 'LFoot', 'LToe0', 'RThigh', 'RCalf', 'RFoot', 'RToe0']

const SAMPLED = [...LOWER, 'Spine2']

/* 骨骼：[离父骨骼的距离倍率, 自身缩放] */
const FIT = { LCalf: [1.045], RCalf: [1.045], LFoot: [1.045], RFoot: [1.045], LUpperArm: [1.07], RUpperArm: [1.07], Head: [1, 0.945] }

export function rifleMaterial(src, q, probe, solo = false, gone = null) {
  const m = src.clone(); m.envMapIntensity = 1
  return patch(m, 'probe', { taps: Math.min(q.taps, 5), probe, spec: 1.8, solo: solo ? (q.post ? 2 : 1) : false, gone, body: q.post && solo && m.normalMap ? 'gun' : '' })
}

/* 位置相同的顶点算同一个（贴图接缝处顶点是分开的），返回每个顶点的代表 */
function welded(P) {
  const at = new Map(), id = new Uint32Array(P.count)
  for (let i = 0; i < P.count; i++) { const k = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => Math.round(v * 4096)).join(); if (!at.has(k)) at.set(k, i); id[i] = at.get(k) }
  return id
}
/* 网格里互不相连的各个部件，每个部件是一组顶点 */
function pieces(g, I) {
  const id = welded(g.attributes.position), up = id.slice(), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i }, by = new Map()
  for (let i = 0; i < I.length; i += 3) for (const k of [1, 2]) up[find(id[I[i]])] = find(id[I[i + k]])
  for (let i = 0; i < id.length; i++) { const r = find(id[i]); if (!by.has(r)) by.set(r, []); by.get(r).push(i) }
  return by.values()
}
/* 顶点在绑定姿势下的高度：骨盆是 0，脖子根是 1 */
function height(o, i) {
  const k = o.skeleton, at = (n) => V().setFromMatrixPosition(k.boneInverses[k.bones.findIndex((b) => n.test(b.name))].clone().invert())
  const h = k.userHeight ||= { a: at(/Pelvis$/), n: at(/Neck$/) }, d = h.d ||= h.n.clone().sub(h.a)
  return V().fromBufferAttribute(o.geometry.attributes.position, i).applyMatrix4(o.bindMatrix).sub(h.a).dot(d) / d.lengthSq()
}
/* 把网格剪开后留下的口子封上：找出新出现的边，连成圈，再用扇形补面 */
function seal(g, all, out) {
  const id = welded(g.attributes.position)
  const edges = (I) => { const m = new Set(); for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) m.add(id[I[i + k]] * 1e6 + id[I[i + (k + 1) % 3]]); return m }
  const old = edges(all), now = edges(out), next = new Map()
  for (const e of now) { const a = Math.floor(e / 1e6), b = e % 1e6, back = b * 1e6 + a; if (!now.has(back) && old.has(back)) next.set(b, a) }      // 只封剪出来的口子，原本就敞开的边不动
  while (next.size) {
    const loop = [next.keys().next().value]
    for (let v = next.get(loop[0]); next.delete(loop.at(-1)) && v !== undefined && v !== loop[0]; v = next.get(v)) loop.push(v)
    for (let i = 1; i < loop.length - 1; i++) out.push(loop[0], loop[i], loop[i + 1], loop[0], loop[i + 1], loop[i])
  }
}

/* 一套外形里最费时间的计算（细分网格、描边法线）：分块先做好，换装时直接用 */
const geo = (o) => { const g = o.geometry; if (g.attributes.color) { g.setAttribute('ao', g.attributes.color); g.deleteAttribute('color') } return g }
export function* prepare(skin, q) {
  const list = []; skin.scene.traverse((o) => { if (o.isMesh) list.push(o) })
  for (const o of list) { const g = geo(o); if (o.material.transparent) continue; if (q.fine && o.isSkinnedMesh) { g.userData.fine ||= refine(g); yield; edgeNormals(g.userData.fine); yield } edgeNormals(g); yield }
}

export class Character {
  /* self：自己的身体。镜头里露出躯干和腿，完整的身体只用来投影 */
  constructor(assets, q, self = false) {
    this.arsenal = assets.arsenal; this.q = q; this.self = self; this.clips = assets.clips; this.probes = assets.probes; this.legs = new Legs(); this.join = { p: null, q: Q(), dq: Q(), dp: V() }; this.pole = { L: V(), R: V() }
    this.root = new THREE.Group(); this.root.userData.who = this
    this.goneU = this.self ? null : { value: 0 }; this.shieldU = { value: 0 }; this.probe = probeUniform(); this.gash = woundUniform(); this.hurts = []
    this.rimU = { value: new THREE.Vector4(1, 0.10, 0.06, 0.4) }
    this.gun = new THREE.Group(); this.glow = { value: 0 }; this.rotor = new Rotor()
    this.guns = {}; this.hold('nx4')
    this.root.add(this.gun); this._dress(assets.enemy)
    if (self) this._ownBody()
    this.t = 0; this.phase = 0; this.speed = 0; this.dir = 0; this.kick = 0; this.flinch = 0; this.knock = { p: 0, r: 0, y: 0, vp: 0, vr: 0, vy: 0 }; this.trav = 0; this.drop = 0; this.beat = 0; this.late = 0; this.lead = 1; this.sliding = false
    this.pelvis = V(); this.dead = false; this.lean = 0; this.reload = 0; this.back = 0
    this.face = null; this.turnT = 9; this.turnBy = 0; this.sway = { x: 0, z: 0, vx: 0, vz: 0 }; this.pv = [0, 0]; this.dip = 0; this.wasAir = 0; this.swapT = 0; this.idleK = Math.random() * 9
  }
  /* 换一套外形：活着时先记下，下次重生再换，免得当面变脸 */
  wear(skin) { this.next = skin; if (!this.root.visible) this._dress(skin) }
  _dress(skin) {
    this.next = null; if (this.skin === skin) return
    if (this.body) { this.root.remove(this.body); this.body.traverse((o) => { if (o.isMesh) { if (o.material !== this.edge && o.material !== this.film) o.material.dispose(); o.skeleton?.dispose() } }) }
    this.skin = skin; this.body = clone(skin.scene); shareBones(this.body)
    this.fine = []; this.line = []; this.shell = []; const list = []; this.body.traverse((o) => { if (o.isMesh) list.push(o) })
    this.body.updateMatrixWorld(true); const flat = this.body.matrixWorld.clone().invert(); this.rest0 = {}; this.body.traverse((o) => { if (o.isBone) this.rest0[o.name] = flat.clone().multiply(o.matrixWorld) })
    for (const o of list) {
      const g = geo(o), fine = this.q.fine && !this.self && o.isSkinnedMesh && !o.material.transparent
      o.frustumCulled = false
      const k = o.skeleton, rest = { value: k ? flat.clone().multiply(k.bones[0].matrixWorld).multiply(k.boneInverses[0]).multiply(o.bindMatrix) : flat.clone().multiply(o.matrixWorld) }      // 顶点 → 绑定姿势下的真实尺寸
      o.material = patch(o.material.clone(), 'probe', { gone: this.goneU, wound: { ...this.gash, rest }, taps: Math.min(this.q.taps, 5), probe: this.probe, rim: this.self ? null : this.rimU, rimK: /head|hood/.test(o.material.name) ? 0.12 : 1, spec: o.material.transparent ? 0.3 : 1.6, ao: g.attributes.ao ? 0.8 : 0, body: !this.q.post || !o.material.normalMap || o.material.transparent ? '' : /head/.test(o.material.name) ? 'skin' : /gear/.test(o.material.name) ? 'gear' : /hood/.test(o.material.name) ? 'wrap' : skin.side === 't' ? 'street' : skin.bare ? 'bare' : 'cloth' })
      if (/hood/.test(o.material.name)) for (const t of [o.material.map, o.material.normalMap]) if (t) t.anisotropy = this.q.aniso || 4
      o.material.metalnessMap = null; o.material.metalness = 0; o.material.vertexColors = false; o.material.color.multiplyScalar(1.12)
      if (fine) { const c = o.clone(); c.geometry = g.userData.fine ||= refine(g); c.skeleton = o.skeleton; c.material = o.material; c.visible = false; o.parent.add(c); this.fine.push([o, c]) }
      if (!this.self && !o.material.transparent) { claim(o.material); for (const m of fine ? this.fine.at(-1) : [o]) { edgeNormals(m.geometry); const e = m.clone(); e.skeleton = m.skeleton; e.material = this.edge ||= lineMaterial(this.rimU); e.renderOrder = 6; e.visible = false; e.userData = { noShadow: true }; m.parent.add(e); this.line.push([m, e]); const h = m.clone(); h.skeleton = m.skeleton; h.material = this.film ||= shieldMaterial(this.shieldU); h.renderOrder = 5; h.visible = false; h.userData = { noShadow: true }; m.parent.add(h); this.shell.push([m, h]) } }
    }
    // 比例：原模型腿短、肩窄、戴上头盔显得头大，按真实军人的身材调一点
    if (!skin.fit) { skin.fit = {}; skin.scene.traverse((o) => { if (o.isBone) { const n = o.name.replace(/^Bip01_?/, '').replace(/[_ ]/g, ''), k = FIT[n]; if (k) skin.fit[o.name] = k } }) }
    this.body.traverse((o) => { const k = o.isBone && skin.fit[o.name]; if (k) { o.position.multiplyScalar(k[0]); if (k[1]) o.scale.setScalar(k[1]) } })
    this.rig = new Rig(this.body); this.root.add(this.body)
    this.feet = footTable(this.rig, this.clips, (...a) => this._clip(...a), skin); this.legs.reset()
    this.sole = {}; for (const k of SIDES) this.sole[k] = this.rig.by[k + 'Toe0'].p0.clone().sub(this.rig.by[k + 'Foot'].p0)
    this.hip = this.rig.by.Pelvis.p0.y - this.rig.by.LFoot.p0.y - 0.793                                   // 动作按男性腿长录制，腿长不同时抬高骨盆
    this.legK = 1 + this.hip / 0.793                                                                          // 腿长不同，步幅也不同
    { const R = this.rig, D = {}, p = V(); this._clip('idle', 0, D, p); p.y += 0.012 + this.hip; R.begin(p); for (const n of LOWER) R.setD(n, D[n]); R.fk(); this.foot = (R.by.LToe0.p.y + R.by.RToe0.p.y) / 2 }        // 站着时趾根离地的高度
  }
  hold(id) {
    if (this.gunId === id) return
    if (!this.guns[id]) {
      const g = this.guns[id] = new THREE.Group()
      for (const o of this.arsenal.get(id, 'tp').children) { if (o.name === 'rifle_glass') continue; const c = o.clone(); c.material = rifleMaterial(o.material, this.q, this.probe, false, this.goneU); if (!this.self) claim(c.material); c.frustumCulled = false; if (this.self) { c.visible = false; c.userData.shadowOnly = true }
        const L = LOOK[id]; if (L.hot) { o.updateMatrix(); hotBarrel(c.material, o, L.hot, this.glow) }
        if (L.whirl && o.name === 'rifle_' + L.whirl.part) { const p = g.userData.whirl = new THREE.Group(); p.add(c); g.add(p) } else g.add(c) }
      this.gun.add(g)
    }
    if (this.gunId) this.guns[this.gunId].visible = false
    this.gunId = id; this.guns[id].visible = true; this.L = LOOK[id]; this.w = WEAPONS[id]; this.support = supportPose(this.L); this.grip = this.L.knife ? POSES.saber : this.L.grip ? { ...POSES.grip, ...this.L.grip } : POSES.grip
    this.magHand = this.L.knife ? null : this.L.mag ? { ...POSES.mag, p: this.L.mag.cyl ? [-0.115, -0.045, 0.02] : this.L.mag.p } : { ...POSES.shell, p: [this.L.shellAt[0], this.L.shellAt[1] - 0.14, this.L.shellAt[2] + 0.08] }
  }
  /* 自己低头看到的身体：躯干和腿，不含头和手臂（手臂由第一人称模型画）。切开的领口、袖口都封上，看不到衣服里面 */
  _ownBody() {
    const cut = /Neck|Head|Clavicle|UpperArm|Forearm|Hand|Finger|Jaw|Eye|Lip|Brow|Ponytail/i, add = []
    this.body.traverse((o) => {
      if (!o.isMesh) return
      if (o.isSkinnedMesh) {
        const g = o.geometry, I = g.index.array, J = g.attributes.skinIndex, W = g.attributes.skinWeight, ok = new Uint8Array(J.count), out = []
        const off = o.skeleton.bones.map((b) => cut.test(b.name))
        for (let i = 0; i < J.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (off[J.getComponent(i, k)]) w += W.getComponent(i, k); ok[i] = w < 0.5 }
        if (/equipment|gear/.test(o.material.name)) for (const part of pieces(g, I)) { let top = 0; for (const i of part) top = Math.max(top, height(o, i)); if (top > 0.92) for (const i of part) ok[i] = 0 }      // 肩上的电台、天线会戳到眼前，整件拿掉
        for (let i = 0; i < I.length; i += 3) if (ok[I[i]] && ok[I[i + 1]] && ok[I[i + 2]]) out.push(I[i], I[i + 1], I[i + 2])
        if (out.length) { seal(g, I, out); const h = new THREE.BufferGeometry(); for (const k in g.attributes) h.setAttribute(k, g.attributes[k]); h.setIndex(out); const c = o.clone(); c.geometry = h; c.skeleton = o.skeleton; c.userData = { noShadow: true }; add.push([o.parent, c]) }
      }
      o.visible = false; o.userData.shadowOnly = true
    })
    for (const [p, c] of add) p.add(c)
  }
  _clip(name, u, out, pos) {
    const c = this.clips[name], f = ((u % 1) + 1) % 1 * (c.n - 1), i = Math.floor(f), k = f - i
    for (const b of SAMPLED) {
      const r = c.rot[b], a = r[i], n = r[Math.min(i + 1, c.n - 1)]
      out[b] = Q().set(a[0], a[1], a[2], a[3]).slerp(Q().set(n[0], n[1], n[2], n[3]), k)
    }
    const a = c.pos[i], n = c.pos[Math.min(i + 1, c.n - 1)]
    pos.set(lerp(a[0], n[0], k), lerp(a[1], n[1], k), lerp(a[2], n[2], k))
  }
  /* 按速度在走、跑、冲刺之间混合；amp 是步幅倍率（横移时步子小、步频快） */
  _loco(dt, v, amp) {
    const s = this.speed, C = this.clips
    const stops = [['idle', 0], ['walk', 1.4], ['run', C.run.speed], ['sprint', C.sprint.speed]]
    let i = 0; while (i < 2 && s > stops[i + 1][1]) i++
    const k = clamp((s - stops[i][1]) / (stops[i + 1][1] - stops[i][1]), 0, 1), [a] = stops[i], [b] = stops[i + 1]
    const len = (n) => C[n].n / C[n].fps * (C[n].speed || 0)
    const stride = lerp(len(a) || len(b), len(b), k) * amp
    this.near = k > 0.5 || a === 'idle' ? b : a
    this.phase += (this.back ? -1 : 1) * v * dt / Math.max(0.5, stride)
    const A = {}, B = {}, pa = V(), pb = V(), T = this.feet
    this._clip(a, a === 'idle' ? this.t / (C.idle.n / C.idle.fps) : this.phase, A, pa); this._clip(b, this.phase, B, pb)
    for (const n in A) A[n].slerp(B[n], k)
    const mean = this._mean(a).clone().slerp(this._mean(b), k), low = (n) => T[n]?.y0 ?? T.walk.y0
    return { D: A, pos: pa.lerp(pb, k), y0: lerp(low(a), low(b), k), down: this.legs.phaseAt(T[this.near], this.phase), wave: A.Spine2.clone().multiply(mean.invert()) }
  }
  /* 片段里胸口的平均朝向：减掉它，剩下的就是跑动时肩膀的摆动 */
  _mean(name) {
    const c = this.clips[name]; if (c.mean) return c.mean
    const q = [0, 0, 0, 0]; for (const r of c.rot.Spine2) for (let i = 0; i < 4; i++) q[i] += r[i] * Math.sign(r[3] || 1)
    return c.mean = Q().set(...q).normalize()
  }
  /* s: 模拟里的玩家状态（可插值） */
  update(s, dt, time) {
    this.t += dt
    // 换枪：先压低，换上新枪再举起来；旧的是丢出去的，手里已经空了，直接掏新的
    if (this.out && s.gun && !this.dead) { this.out = false; if (s.gun !== this.gunId) { this.hold(s.gun); this.swapT = 0.3 } }
    if (s.gun && !this.dead) { if (!this.root.visible || this.swapT > 0.16 || s.gun === this.gunId) { if (s.gun !== this.gunId) this.hold(s.gun) } this.swapT = s.gun === this.gunId ? Math.max(0, this.swapT - dt * 0.7) : this.swapT + dt }
    const w = this.w; if (this.L.hot) { const on = !this.dead && s.gun === this.gunId; this.glow.value = damp(this.glow.value, on ? glowOf(s) : 0, on && s.over ? 9 : 3, dt); this.rotor.step(dt, on ? s.spin : 0, s.rev); this.rotor.turn(this.guns[this.gunId].userData.whirl, this.L.whirl, dt) } else this.glow.value = this.rotor.v = 0
    if (this.dead) return this.lie(dt)
    this.probes.body(s.pos, this.probe)
    this.root.position.set(...s.pos); this._bleed(dt, s.hp >= BODY.hp && s.armor >= BODY.armor)
    this.root.rotation.set(0, s.yaw + Math.PI, 0)
    const fwd = -Math.sin(s.yaw) * s.vel[0] - Math.cos(s.yaw) * s.vel[2], right = Math.cos(s.yaw) * s.vel[0] - Math.sin(s.yaw) * s.vel[2]
    const sp = Math.hypot(fwd, right)
    this.speed = damp(this.speed, sp, 18, dt)
    const free = !s.ground || s.slide > 0 || !!s.climb, moving = sp > 0.45 && !free, L = this.legs
    if (sp > 0.45) {
      let th = Math.atan2(-right, fwd)                               // 模型面朝 +Z，右手在 -X
      const back = Math.abs(th) > 1.9 || (this.back && Math.abs(th) > 1.45) ? 1 : 0
      if (back) th = wrap(th + Math.PI)
      th = clamp(th, -1.7, 1.7)
      const flip = back !== this.back || Math.abs(th - this.trav) > 1.1; this.back = back
      if (flip) L.moving = false
      this.trav = flip || !L.moving ? th : damp(this.trav, th, 14, dt)
      // 胯只转一部分：往左横移时上身已经侧过来，胯转得更少
      this.dir = damp(this.dir, th > 0 ? Math.min(th * 0.42, 0.5) : Math.max(th * 0.7, -0.95), 11, dt)
      this.face = s.yaw + this.dir
    } else {
      // 站着转身：脚先留在原地，身体拧过头了才迈步跟上
      if (this.face === null) this.face = s.yaw
      const lag = wrap(this.face - s.yaw)
      if (this.turnT > 0.3 && Math.abs(lag) > 0.62) { this.turnT = 0; this.turnBy = -lag; this.turnFrom = this.face }
      if (this.turnT <= 0.3) { this.turnT += dt; const k = clamp(this.turnT / 0.3, 0, 1); this.face = this.turnFrom + this.turnBy * k * k * (3 - 2 * k) } else if (Math.abs(lag) > 1.2) this.face = s.yaw + Math.sign(lag) * 1.2
      this.dir = damp(this.dir, wrap(this.face - s.yaw), 16, dt)
    }
    // 起步、急停、变向时身体的惯性
    if (dt > 0) {
      const w = this.sway, ax = clamp((right - this.pv[0]) / dt, -40, 40), az = clamp((fwd - this.pv[1]) / dt, -40, 40), h = Math.min(dt, 0.033); this.pv = [right, fwd]
      w.vx += (ax * 0.075 - w.x * 130 - w.vx * 14) * h; w.vz += (az * 0.075 - w.z * 130 - w.vz * 14) * h; w.x = clamp(w.x + w.vx * h, -0.22, 0.22); w.z = clamp(w.z + w.vz * h, -0.22, 0.22)
      if (s.ground && this.wasAir > 0.12) this.dip = Math.min(1, this.wasAir * 1.6); this.wasAir = s.ground ? 0 : this.wasAir + dt; this.dip = damp(this.dip, 0, 7, dt)
    }
    this.kick = damp(this.kick, 0, 14, dt); this.flinch = damp(this.flinch, 0, 9, dt)
    { const n = this.knock, h = Math.min(dt, 0.033); for (const [x, v] of [['p', 'vp'], ['r', 'vr'], ['y', 'vy']]) { n[v] += (-n[x] * 150 - n[v] * 15) * h; n[x] = clamp(n[x] + n[v] * h, -0.4, 0.4) } }
    this.lean = damp(this.lean, clamp(sp / w.speed, 0, 1), 8, dt)

    // 奔跑放低枪、冲刺竖枪甩臂、滑铲、攀爬各占几成
    this.lo = damp(this.lo || 0, clamp(s.low || 0, 0, 1), 16, dt); this.up = damp(this.up || 0, clamp((s.low || 0) - 1, 0, 1) * (s.climb ? 0 : 1), 13, dt); this.sl = damp(this.sl || 0, s.slide ? 1 : 0, s.slide ? 13 : 9, dt); this.cl = damp(this.cl || 0, s.climb ? 1 : 0, s.climb ? 18 : 9, dt)
    const sl = this.sl, cl = this.cl, ck = s.climb ? clamp(s.climb.t / s.climb.T, 0, 1) : 1, low1 = this.lo * (1 - this.up) * (1 - cl), dash = this.up
    const hp = s.climb?.hop ? cl * Math.sin(ck * Math.PI) ** 0.6 : 0                       // 翻栏杆、窗台：压低身子，手才撑得到栏杆顶，腿从上面收过去
    const vy = clamp(s.vel[1] / 5, -1, 1), slideU = s.slide > 0 ? 1 - s.slide / SLIDE.time : 1, late = this.late = damp(this.late, s.slide > 0 ? clamp((slideU - 0.6) / 0.4, 0, 1) : sl > 0.05 ? 1 : 0, 12, dt)
    const R = this.rig, rem = this.trav - this.dir, side = clamp(Math.abs(rem), 0, 1.2) / 1.2 * (moving ? 1 : 0), amp = lerp(1, 0.74, side) * this.legK, rot = this.root.rotation.y
    const splice = moving && !L.moving
    if (splice) this.phase = L.match(this.feet[this.speed > 4.4 ? 'sprint' : this.speed > 2.2 ? 'run' : 'walk'], this.trav, amp, this.root.position, rot, this.back)
    const { D, pos, y0, down, wave } = this._loco(dt, moving ? sp : 0, amp), ku = this.ku = damp(this.ku || 0, s.use ? 1 : 0, s.use ? 8 : 7, dt), dn = this.dn = damp(this.dn || 0, s.use ? (s.use.k === 'plant' ? 0.25 + 0.75 * planting(s.use.t).down : 1) : 0, 9, dt), cr = Math.max(s.crouch * (1 - sl), this.dip * 0.45, 0.17 * (1 - this.lean)) * (1 - cl * 0.7)
    this.air = damp(this.air || 0, s.ground ? 0 : 1, 14, dt); const air = this.air * (1 - cl), low0 = 0.012 + this.hip
    if (s.slide > 0 && !this.sliding) { const z = (f) => (f.p.x - this.root.position.x) * Math.sin(rot) + (f.p.z - this.root.position.z) * Math.cos(rot); this.lead = z(L.f.L) >= z(L.f.R) ? 1 : -1 }     // 哪只脚在前就用哪只脚铲
    this.sliding = s.slide > 0
    const ld = this.lead, hips = this.dir - sl * (ld > 0 ? 0.30 : -0.18), turn = yq(hips), buzz = sl * clamp(sp / 8, 0, 1) * (Math.sin(this.t * 71) * 0.008 + Math.sin(this.t * 43) * 0.010)
    // 1) 片段里双脚的轨迹，摆向真正的移动方向
    R.begin(pos.clone()); for (const n of LOWER) R.setD(n, D[n]); R.fk()
    const goal = {}, tq = yq(this.dir)
    for (const k of SIDES) {
      const b = R.by[k + 'Toe0'].p, sx = k === 'L' ? 1 : -1, across = V(b.x - pos.x + sx * 0.035 * side, 0, 0).applyQuaternion(tq), along = V(0, 0, (b.z - pos.z) * amp).applyAxisAngle(Y, this.trav)
      const p = across.add(along); p.y = this.foot + Math.max(0, b.y - y0) * lerp(1, 0.75, side)
      const sq = yq(this.dir + rem * 0.35); goal[k] = { b: p, D: sq.clone().multiply(D[k + 'Foot']), T: sq.multiply(D[k + 'Toe0']), down: down[k] }
    }
    const feet = L.solve({ dt, root: this.root.position, rot, moving, goal, turn: this.dir, cr: s.crouch, foot: this.foot, ground: this.ground, free })
    // 2) 骨盆：片段里的起伏，加上蹲、落地、滑铲
    pos.applyQuaternion(tq); pos.y += low0 - cr * 0.36
    pos.x += Math.sin(this.t * 0.47 + this.idleK) * 0.014 * (1 - this.lean); if (!moving) pos.z += 0.02 * (1 - this.lean) + s.crouch * 0.05 * (1 - sl)
    if (ku > 0.01) { pos.y = lerp(pos.y, 0.46 - dn * 0.05, ku); pos.z = lerp(pos.z, -0.12, ku); pos.x *= 1 - ku }          // 装包、拆包：单膝跪下
    if (sl > 0.01) { pos.y = lerp(pos.y, 0.315 + late * 0.05 + buzz, sl); pos.x *= 1 - sl; pos.z = lerp(pos.z, 0.10, sl) }
    // 换到另一个步伐时刻时，骨盆从原来的姿态滑过去，不跳变
    const pel = tq.clone().multiply(D.Pelvis), J = this.join; if (splice && J.p) { J.dq.copy(J.q).multiply(pel.clone().invert()); J.dp.copy(J.p).sub(pos) }
    { const e = Math.exp(-12 * dt); J.dq.slerp(ONE, 1 - e); J.dp.multiplyScalar(e); pel.premultiply(J.dq); pos.add(J.dp); (J.p ||= V()).copy(pos); J.q.copy(pel) }
    const legsAt = {}
    for (const k of SIDES) {
      const sx = k === 'L' ? 1 : -1, g = feet[k], a = g.b.clone().sub(this.sole[k].clone().applyQuaternion(g.D)), knee = V(sx * lerp(0.22, 0.12, this.lean), 0.1, 1).applyAxisAngle(Y, moving ? this.dir + rem * 0.4 : this.dir + sx * 0.05)
      if (air > 0.01) {                                      // 腾空：上升时前腿提膝、后腿蹬直，下落时双腿伸向地面
        const up = V(sx * 0.115, sx > 0 ? 0.30 + vy * 0.14 : 0.26 + vy * 0.05, (sx > 0 ? 0.20 : -0.30) * (0.55 + this.lean * 0.45)).applyQuaternion(turn), q = turn.clone().multiply(Q().setFromAxisAngle(X, sx > 0 ? 0.25 : 0.75 + vy * 0.2))
        a.lerp(up, air); g.D.slerp(q, air); g.T.slerp(q, air)
      }
      if (sl > 0.01) {                                       // 滑铲：前腿伸直，脚跟蹭地、脚尖翘起；后腿屈膝压在身下，快停时收腿准备起身
        const front = sx === ld, p = front ? V(sx * 0.10, 0.095 + buzz * 0.6, 0.86 - late * 0.22) : V(sx * 0.17, 0.10, 0.12 - late * 0.10); a.lerp(p.applyQuaternion(turn), sl); knee.lerp((front ? V(sx * 0.30, 1, 0.1) : V(sx, 0.22, 0.75)).applyQuaternion(turn), sl)
        const tilt = turn.clone().multiply(Q().setFromAxisAngle(X, front ? -0.62 + late * 0.3 : 0.9)).multiply(Q().setFromAxisAngle(Z, sx * (front ? 0.12 : 0.5))); g.D.slerp(tilt, sl); g.T.slerp(tilt, sl)
      }
      if (ku > 0.01) {                                       // 跪姿：左脚踩在前面，右膝着地、脚尖撑在后面
        const front = sx > 0; a.lerp(V(sx * 0.15, front ? 0.095 : 0.12, front ? 0.24 : -0.42).applyQuaternion(turn), ku); knee.lerp(V(front ? 0.35 : -0.25, front ? 1 : -0.75, front ? 0.6 : 0.8).applyQuaternion(turn), ku)
        const q = turn.clone().multiply(Q().setFromAxisAngle(Y, sx * 0.12)); if (!front) q.multiply(Q().setFromAxisAngle(X, 0.95)); g.D.slerp(q, ku); g.T.slerp(front ? q : turn, ku)
      }
      if (cl > 0.01) {                                       // 攀爬：一条腿先跨上去，另一条腿蹬墙
        const lead = sx < 0, c = Math.sin(clamp(lead ? ck * 1.25 : ck * 1.25 - 0.35, 0, 1) * Math.PI), p = V(sx * 0.12, 0.12 + c * (lead ? lerp(0.52, 0.32, hp) : lerp(0.34, 0.26, hp)), 0.02 + c * (lead ? lerp(0.30, 0.52, hp) : lerp(0.05, 0.22, hp))).applyQuaternion(turn); a.lerp(p, cl); g.D.slerp(turn.clone().multiply(Q().setFromAxisAngle(X, 0.45 * (1 - c))), cl); g.T.slerp(g.D, cl)
      }
      const pole = this.pole[k]; if (pole.lengthSq()) pole.lerp(knee, 1 - Math.exp(-22 * dt)); else pole.copy(knee)
      legsAt[k] = { a, g, knee: pole }
      if (free) L.took(k, this.sole[k].clone().applyQuaternion(g.D).add(a), g.D, g.T, this.root.position, rot)
    }
    // 3) 腿够不着就把骨盆放低，再用 IK 接上
    if (sl > 0.01) pel.slerp(turn.clone().multiply(Q().setFromAxisAngle(X, -0.42 + late * 0.2)).multiply(Q().setFromAxisAngle(Z, -0.10 * ld)), sl)
    let need = Math.max(0, -Math.min(feet.L.h, feet.R.h))
    for (const k of SIDES) {
      const j = R.by[k + 'Thigh'].p0.clone().sub(R.by.Pelvis.p0).applyQuaternion(pel).add(pos), G = R.leg[k], l = (G.l1 + G.l2) * 0.992, { a } = legsAt[k], flat = Math.hypot(j.x - a.x, j.z - a.z)
      need = Math.max(need, j.y - a.y - Math.sqrt(Math.max(0.01, l * l - flat * flat)))
    }
    if (moving) need = Math.min(need, clamp(-Math.min(feet.L.h, feet.R.h) * 0.6, 0.03, 0.14))
    this.drop = damp(this.drop, clamp(need, 0, 0.45), need > this.drop ? 30 : 12, dt); pos.y -= Math.max(this.drop, Math.min(need, 0.5) * 0.7) + hp * 0.46
    R.begin(pos); R.setD('Pelvis', pel); R.setD('Spine', tq.clone().multiply(D.Spine)); R.fk()
    for (const k of SIDES) { const { a, g, knee } = legsAt[k]; R.ik(R.leg[k], a, knee); R.setD(k + 'Foot', g.D); R.setD(k + 'Toe0', g.T) }
    this.beat = damp(this.beat, clamp((feet.L.b.z - feet.R.b.z) / 0.9, -1, 1) * this.lean, 24, dt)
    // 上半身：侧身据枪，跟随俯仰
    const kf = this.L.knife ? this._knife(s, dt) : null
    const pitch = s.pitch + this.kick * 0.03, blade = (kf ? (-0.30 + kf.twist) * (1 - dash * 0.6 - cl * 0.5) : -0.52 * (1 - dash * 0.75 - cl * 0.5)) * (1 - ku * 0.85)
    const up = (y, p, r = 0) => Q().setFromAxisAngle(Y, y).multiply(Q().setFromAxisAngle(X, p)).multiply(Q().setFromAxisAngle(Z, r))
    const kn = this.knock, breath = Math.sin(time * 1.7) * 0.012, tilt = 0.1 + this.lean * 0.12 + cr * 0.2 + this.sway.z * 0.8 + this.lo * 0.14 * (1 - cl) + dash * 0.10 - sl * (0.56 - late * 0.30) + kn.p + cl * Math.sin(ck * Math.PI) * 0.45 + hp * 0.5 + ku * (0.22 + dn * 0.92) + (kf ? 0.06 + kf.reach * 1.4 : 0), fl = this.flinch * 0.10, roll = this.sway.x * 0.9 + Math.sin(this.t * 0.55 + this.idleK) * 0.012 * (1 - this.lean) - sl * 0.10 + kn.r
    // 肩膀跟着步子摆：据枪时只留一点，跑起来放开；头尽量保持稳定
    const swing = (moving ? 1 : 0.4) * this.lean * lerp(0.30, 1, Math.max(this.lo, dash)) * (1 - sl) * (1 - cl), W = ONE.clone().slerp(tq.clone().multiply(wave).multiply(yq(-this.dir)), swing), Wh = ONE.clone().slerp(W, 0.55), We = ONE.clone().slerp(W, 0.18), wv = (q, e) => e.clone().multiply(q)
    const bow = ku * (0.42 + dn * 0.30)      // 低头看着手里的活
    R.setD('Spine', Q().copy(R.by.Spine.D).slerp(up(blade * 0.4 + this.dir * 0.35, tilt * 0.6, roll * 0.5), 0.6))
    R.setD('Spine1', wv(up(blade * 0.8 + this.dir * 0.12 + kn.y * 0.6, tilt - pitch * 0.35 * (1 - ku) + breath - fl, roll), Wh))
    R.setD('Spine2', wv(up(blade + kn.y, tilt - pitch * 0.6 * (1 - ku) - fl, roll), W))
    R.setD('Neck', wv(up(blade * 0.35 + kn.y * 0.4, 0.16 + bow * 0.8 - pitch * 0.8 * (1 - ku) - fl * 0.5 + kn.p * 0.8), Wh))
    if (s.gaze) { R.setD('Neck', up(s.gaze[0] * 0.45, 0.10 + s.gaze[1] * 0.4)); R.setD('Head', up(s.gaze[0], s.gaze[1])) } else R.setD('Head', wv(up(-0.05, 0.1 + bow - pitch * (1 - ku) - fl * 2 - this.lo * 0.04 + sl * 0.10 + kn.p * 1.1, -0.14 - roll * 0.6 + kn.r * 0.9), We))
    R.setD('LClavicle', wv(up(blade * 0.8, tilt - pitch * 0.6, 0.06), W)); R.setD('RClavicle', wv(up(blade * 0.9, tilt - pitch * 0.6, -0.04), W))
    R.fk()
    if (kf) return this._stab(s, kf, pitch, Wh, dash, cl, ck, dt)
    // 枪：瞄具贴着眼睛，奔跑时略微放低
    const sw = clamp(this.swapT / 0.16, 0, 1), low = lerp(0.055, 0.02, s.ads) + this.lean * 0.035 + sw * 0.20, head = R.by.Head
    const eye = V(-0.032, 0.075, 0.09).applyQuaternion(head.D).add(head.p)
    const aim = V(0, Math.sin(pitch), Math.cos(pitch)), upv = V(0, Math.cos(pitch), -Math.sin(pitch))
    const o = eye.addScaledVector(aim, (this.L.pistol ? 0.34 : 0.13) - this.kick * 0.03).addScaledVector(upv, -this.L.sight - low - (this.L.pistol ? 0.02 : 0))
    const re = this.reload = s.reloadT > 0 ? Math.min(1, this.reload + dt * 5) : Math.max(0, this.reload - dt * 5)
    const M = new THREE.Matrix4().makeBasis(V(-1, 0, 0), upv, aim.clone().negate())
    M.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(re * 0.25 - sw * 0.8 + this.kick * 0.035, 0, re * 0.35 + sw * 0.25))); M.setPosition(o.addScaledVector(upv, -re * 0.05))
    const beat = this.beat, pi = this.L.pistol ? 1 : 0, both = w.cls === 'heavy' || w.cls === 'sniper', one = both ? 0 : dash
    if (this.lo > 0.01 || cl > 0.01) {                         // 奔跑：枪斜挎在胸前；冲刺：右手单手竖着枪，机枪和狙击枪太沉，双手斜端在胸前；攀爬：枪收在右侧
      const chest = V(0, 0, 0).add(R.by.Spine2.p), Wg = Wh.clone().multiply(yq(Math.PI)), put = (x, y, z, ex, ey, ez) => new THREE.Matrix4().compose(V(x, y, z).applyQuaternion(Wh).add(chest), Q().setFromEuler(new THREE.Euler(ex, ey, ez, 'YXZ')).premultiply(Wg), V(1, 1, 1))
      const to = put(-0.10 + beat * 0.02, (pi ? 0.02 : -0.06) + Math.abs(beat) * 0.015, 0.30, pi ? -0.45 : -0.30, pi ? 0.25 : 0.85 + beat * 0.08, 0.30)
      if (dash > 0.01) blend(to, both ? put(-0.13 + beat * 0.03, -0.09 + Math.abs(beat) * 0.03, 0.27, 0.42 + beat * 0.07, 0.95 + beat * 0.10, 0.16) : put(-0.24, -0.02 + beat * 0.03, 0.30 + beat * 0.05, 1.05 + beat * 0.08, 0.10, -0.12), dash)
      if (cl > 0.01) blend(to, put(-0.27, -0.12, 0.22, -0.5, 0.15, 0.2), cl)
      blend(M, to, Math.max(low1, dash, cl))
    }
    this.gun.matrixAutoUpdate = false; this.gun.matrix.copy(M); this.gun.matrixWorldNeedsUpdate = true
    // 打完一发手动上膛：栓动枪右手去拉栓，泵动枪左手前后拉护木
    const cy = this.L.cycle, cu = cy && w.work && s.mag > 0 && !(s.reloadT > 0) && !(s.equipT > 0) ? (s.sinceShot - w.work[0]) / (w.work[1] - w.work[0]) : -9, near = clamp(1 + Math.min(cu, 0) * 5, 0, 1) * clamp(1 - Math.max(cu - 1, 0) * 5, 0, 1) * (cu > -9 ? 1 : 0), pull = cy ? Math.sin(clamp(cu, 0, 1) * Math.PI) : 0
    R.hand('R', cy?.kind === 'bolt' && near > 0 ? arcPose(this.grip, boltPose(this.gunId, this.L, clamp(cu, 0, 1)).hand, near, [0.05, 0.02, 0.02]) : this.grip, M, V(-0.75, -0.75, -0.1))
    const q = s.reloadT > 0 ? Math.sin(clamp(w.shell ? 1 - s.reloadT / w.shell.each : (w.reload - s.reloadT) / w.reloadCommit, 0, 1) * Math.PI) : 0
    const hold = q > 0 ? mixPose(this.support, this.magHand, Math.min(1, q * 1.6)) : cy?.kind === 'pump' && pull > 0 ? { ...this.support, p: [this.support.p[0], this.support.p[1], this.support.p[2] + pull * cy.travel] } : this.support, pole = V(0.55, -0.85, 0.1)
    if ((one > 0.02 && s.reloadT <= 0) || (cl > 0.02 && s.climb)) this._free(s, R, M, one, cl, ck, beat, hold, pole); else R.hand('L', hold, M, pole)
    if (!this._work(s) && !this._fling(s, dt)) R.write()
  }
  /* 手里的东西出去了：返回它在世界里的位置和朝向；手臂顺着视线甩出去，再收回来掏下一把 */
  release(id, soft = false) {
    if (this.gunId !== id || this.dead) return null
    this.root.updateMatrixWorld(true); const p = V(), q = Q(); this.root.matrixWorld.clone().multiply(this.gun.matrix).decompose(p, q, V())
    this.out = true; this.cast = { t: 0, soft, two: id === 'c4', r: this.rig.held('R', this.grip), l: this.rig.held('L', this.L.knife ? POSES.guard : this.support) }; return { p, q }
  }
  _fling(s, dt) {
    const c = this.cast; if (!c) return false; c.t += dt; const t = c.t, end = c.soft ? 0.30 : 0.52; this.gun.visible = t > end * 0.45; if (t >= end) { this.cast = null; return false }
    const R = this.rig, e = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x) }, go = 1 - (1 - clamp(t / 0.12, 0, 1)) ** 3, away = e((t - 0.15) / (end * 0.45)), k = 1 - e((t - end * 0.5) / (end * 0.5)), tip = Q().setFromAxisAngle(X, -s.pitch * 0.85), at = R.by.Spine2.p, none = new THREE.Matrix4(); R.fk()
    const put = (x, y, z, f, n) => ({ ...POSES.palm, p: V(x, y, z).applyQuaternion(tip).add(at).toArray(), f: V(...f).applyQuaternion(tip).toArray(), n: V(...n).applyQuaternion(tip).toArray() })
    const way = (from, a, b) => mixPose(mixPose(from, a, go), b, away), y = c.soft ? -0.22 : 0.12, z = c.soft ? 0.36 : 0.56
    const r = way(c.r, put(c.two ? -0.12 : -0.09, y, z, [0.2, 0.3, 0.93], c.two ? [0.62, 0.70, -0.34] : [0.86, -0.42, -0.1]), put(-0.26, -0.22, 0.24, [0.1, -0.2, 0.97], [0.85, -0.5, 0])), l = way(c.l, c.two ? put(0.12, y, z, [-0.2, 0.3, 0.93], [-0.62, 0.70, -0.34]) : put(0.20, -0.14, 0.30, [-0.3, 0.2, 0.93], [-0.85, -0.5, 0]), put(0.24, -0.22, 0.24, [-0.1, -0.2, 0.97], [-0.85, -0.5, 0]))
    R.hand('R', R.held('R', this.grip), none, V(-0.75, -0.75, -0.1), r, k); R.hand('L', R.held('L', this.L.knife ? POSES.guard : this.support), none, V(0.55, -0.85, 0.1), l, k); R.write(); return true
  }
  /* 装包、拆包时的手：装包捧着 C4 按键盘再放到地上；拆包把枪甩到背后，双手伸向地上的包 */
  _work(s) {
    const k = this.ku, R = this.rig, was = this.busyK; if (s.use) { this.busyK = s.use.k; this.useT = s.use.t; this.bag = s.work || null }
    const kind = this.busyK; if (this.tool) this.tool.visible = kind === 'defuse' && k > 0.25; if (k < 0.01 || !kind) { if (was && !s.use) { this.busyK = null; this.gun.visible = true } return false }
    R.fk(); const none = new THREE.Matrix4(), t = this.useT, hr = R.held('R', kind === 'plant' ? HANDS.type : HANDS.tool), hl = R.held('L', kind === 'plant' ? POSES.carry : HANDS.press), spin = yq(Math.PI), to = (q, M) => { const m = Q().setFromRotationMatrix(M); return { ...q, p: V(...q.p).applyMatrix4(M).toArray(), f: V(...q.f).applyQuaternion(m).toArray(), n: V(...q.n).applyQuaternion(m).toArray() } }
    if (kind === 'plant') {
      const a = planting(t), M = new THREE.Matrix4().compose(V(0, lerp(0.44, 0.046, a.down) - a.hit * 0.004, lerp(0.40, 0.48, a.down)), spin.multiply(Q().setFromAxisAngle(X, 0.55 * (1 - a.down))), ONE3), G = this.gun.matrix.clone(); blend(G, M, k)
      if (this.L.prop) this.gun.matrix.copy(G); this.gun.matrixWorldNeedsUpdate = true
      let r = mixPose({ ...POSES.grip, ...LOOK.c4.grip }, R.poke('R', HANDS.type, a.tip), a.type), l = POSES.carry; if (a.off) { r = { ...r, p: [r.p[0] + 0.05 * a.off, r.p[1] + 0.10 * a.off, r.p[2] + 0.08 * a.off] }; l = { ...l, p: [l.p[0] - 0.05 * a.off, l.p[1] + 0.10 * a.off, l.p[2] + 0.08 * a.off] } }
      R.hand('R', hr, none, V(-0.9, -0.5, -0.3), to(r, M), k); R.hand('L', hl, none, V(0.9, -0.5, -0.3), to(l, M), k)
    } else {
      if (!this.tool) { this.tool = cutters(); this.tool.matrixAutoUpdate = false; this.tool.traverse((o) => { if (o.isMesh) { o.material = patch(o.material.clone(), 'probe', { taps: 1, probe: this.probe, spec: 1.4 }); if (this.self) { o.visible = false; o.userData.shadowOnly = true } } }); this.root.add(this.tool) }
      // 包在自己身前哪里：够不着时手停在够得着的地方，朝着它
      const a = defusing(t), B = this.bag, ry = -this.root.rotation.y, c = B ? V(...B.pos).sub(this.root.position).applyAxisAngle(Y, ry) : V(0, 0, 0.5), d = Math.hypot(c.x, c.z) || 1, ang = clamp(Math.atan2(c.x, c.z), -0.7, 0.7), l0 = clamp(d, 0.40, 0.56); const o = V(Math.sin(ang) * l0, clamp(c.y, -0.1, 0.3) + 0.0435, Math.cos(ang) * l0), q = yq(ry + (B?.yaw || 0)), at = (v) => v.clone().applyQuaternion(q).add(o)
      const face = new THREE.Matrix4().makeRotationFromQuaternion(yq(Math.PI)), mir = (h) => { const p = to(h, face); return p }
      let r = mir(HANDS.tool); r = gripTool(twist(r, Math.sin((a.turn % 1) * Math.PI) * 0.9), at(a.at)); const l = R.poke('L', mir(HANDS.press), at(V(0, 0.056, 0)).add(V(0.05, 0.004, -0.03)))
      R.hand('R', hr, none, V(-0.9, -0.4, -0.3), r, k); R.hand('L', hl, none, V(0.9, -0.4, -0.3), l, k); toolAt(r, this.tool.matrix); this.tool.open(1 - a.bite); this.tool.matrixWorldNeedsUpdate = true
      const S = R.by.Spine2, bk = new THREE.Matrix4().compose(V(0.02, 0.02, -0.20).applyQuaternion(S.D).add(S.p), S.D.clone().multiply(Q().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0.95 + Math.PI / 2, 'YZX'))), ONE3); if (this.L.knife || this.L.prop) this.gun.visible = k < 0.4; else blend(this.gun.matrix, bk, k); this.gun.matrixWorldNeedsUpdate = true
    }
    R.write(); return true
  }
  /* 刀的姿态：平时护在胸前，挥出去时和第一人称是同一套动作 */
  _knife(s, dt) {
    const g = s.swing; let K = FP.rest
    if (g) { if (this.gn !== g.n) { this.gn = g.n; this.from = this.pose || K } const k = clamp(g.t / (g.k ? 0.12 : 0.06), 0, 1), S = strike(g); K = k < 1 ? mix(this.from, S, k) : S } else this.gn = null
    this.pose = K; return onBody(K)
  }
  _stab(s, kf, pitch, Wh, dash, cl, ck, dt) {
    const R = this.rig, c = R.by.Spine2.p, beat = this.beat, run = Math.max(this.lo * 0.7, dash) * (s.swing ? 0 : 1), sw = clamp(this.swapT / 0.16, 0, 1), tip = Q().setFromAxisAngle(X, -pitch * 0.85), hub = V(0, 0.16, 0)
    const at = (p) => p.clone().sub(hub).applyQuaternion(tip).add(hub).applyQuaternion(Wh).add(c)
    const M = new THREE.Matrix4().compose(at(kf.p.clone().add(V(0, -sw * 0.25, -sw * 0.08))), Wh.clone().multiply(tip).multiply(kf.q), V(1, 1, 1))
    if (run > 0.01) blend(M, new THREE.Matrix4().compose(V(-0.25, -0.06 + Math.max(0, beat) * 0.14, 0.16 + beat * 0.24).applyQuaternion(Wh).add(c), Wh.clone().multiply(onBody(FP.run).q), V(1, 1, 1)), run)
    if (cl > 0.01) blend(M, new THREE.Matrix4().compose(V(-0.27, -0.10, 0.24).applyQuaternion(Wh).add(c), Wh.clone().multiply(kf.q), V(1, 1, 1)), cl)
    this.gun.matrixAutoUpdate = false; this.gun.matrix.copy(M); this.gun.matrixWorldNeedsUpdate = true; this.reload = 0
    R.hand('R', this.grip, M, V(-0.75, -0.75, -0.1))
    const f = [-0.30, 0.62, 0.72], n = [-0.80, -0.35, -0.10], hold = { ...POSES.guard, p: at(V(...kf.l)).toArray(), f: V(...f).applyQuaternion(tip).toArray(), n }, ID4 = new THREE.Matrix4(), pole = V(0.55, -0.85, 0.1)
    if (run > 0.02 || (cl > 0.02 && s.climb)) this._free(s, R, ID4, run, cl, ck, beat, hold, pole); else R.hand('L', hold, ID4, pole)
    if (!this._work(s) && !this._fling(s, dt)) R.write()
  }
  /* 空出来的左手：冲刺时前后摆臂，攀爬时撑住边沿 */
  _free(s, R, M, dash, cl, ck, beat, hold, pole) {
    const c = R.by.Spine2.p, put = (h, at, f, n) => ({ ...h, p: at.toArray(), f, n })
    let pose = put(POSES.fist, V(0.25 - Math.max(0, -beat) * 0.10, -0.17 + Math.max(0, -beat) * 0.17, 0.08 - beat * 0.27).add(c), [-0.25 - Math.max(0, -beat) * 0.2, 0.40 - beat * 0.45, 0.85], [-1, 0, -0.1]), k = dash
    if (cl > 0.02 && s.climb) {
      const d = V(s.climb.b[0] - s.climb.a[0], 0, s.climb.b[2] - s.climb.a[2]).normalize(), e = V(...(s.climb.hop ? s.climb.a : s.climb.b)).setY(s.climb.b[1] + 0.03).addScaledVector(d, s.climb.hop ? 0.6 : -0.22); e.sub(this.root.position).applyAxisAngle(Y, -this.root.rotation.y); e.x += 0.18
      const g = put(POSES.palm, e, [-0.2, 0.05, 1], [0, -1, 0]), w = 1 - clamp((ck - 0.78) / 0.22, 0, 1); pose = dash > 0.02 ? mixPose(pose, g, cl * w) : g; k = Math.max(dash, cl * w)
    }
    R.hand('L', hold, M, pole.lerp(V(0.8, -0.6, -0.3), k), pose, clamp(k, 0, 1))
  }
  /* 离镜头近（或被瞄准镜放大）时换成细分过的网格；seen：在镜头前面，才需要画描边 */
  detail(d, seen = true) { const on = d < 11; if (this.fine[0] && this.fine[0][1].visible !== on) for (const [a, b] of this.fine) { a.visible = !on; b.visible = on }; const line = seen && !this.dead && this.rimU.value.w > 0; for (const [m, e] of this.line) e.visible = line && m.visible; const film = !this.dead && this.shieldU.value > 0; for (const [m, h] of this.shell) h.visible = film && m.visible }
  /* 复活后的无敌：身上裹一层微微透明的护膜，k 从 1 到 0 时散掉 */
  shield(k) { this.shieldU.value = k }
  /* 尸体淡出，0 到 1 */
  melt(k) { if (this.goneU) this.goneU.value = k }
  /* 中弹：上身顺着子弹的方向晃一下 */
  hit(dir, zone) {
    this.flinch = zone === 'head' ? 1.5 : zone === 'legs' ? 0.4 : 1; if (zone === 'legs') this.dip = 0.7
    const y = this.root.rotation.y, d = dir || [0, 0, 0], x = d[0] * Math.cos(y) - d[2] * Math.sin(y), z = d[0] * Math.sin(y) + d[2] * Math.cos(y), k = zone === 'legs' ? 2 : zone === 'head' ? 5 : 4.4, n = this.knock
    n.vp += z * k; n.vr -= x * k; n.vy += (Math.random() < 0.5 ? -1 : 1) * k * 0.55
  }
  /* 衣服上留下血迹：把世界里的弹道换算到绑定姿势，之后怎么动都贴在原处。at 弹着点，size 半径（米） */
  wound(at, dir, zone, size) {
    const R = this.rig.by, p = V(...at), near = zone === 'head' ? ['Head'] : zone === 'legs' ? ['LThigh', 'RThigh', 'LCalf', 'RCalf'] : ['Pelvis', 'Spine1', 'Spine2']; this.root.updateMatrixWorld(true); this.body.updateMatrixWorld(true)
    const c = V(), b = near.map((n) => R[n].o).sort((x, y) => c.setFromMatrixPosition(x.matrixWorld).distanceToSquared(p) - c.setFromMatrixPosition(y.matrixWorld).distanceToSquared(p))[0], M = b.matrixWorld.clone().invert().premultiply(this.rest0[b.name])
    const d = V(...dir).transformDirection(M); p.applyMatrix4(M); p.addScaledVector(d, zone === 'head' ? 0.13 : 0.2)      // 线段的中点放在身体里
    if (this.hurts.length >= WOUNDS) this.hurts.shift(); this.hurts.push({ p, d, r: size, t: 0, bone: b, zone, cell: Math.random() * 4 | 0 })
  }
  /* 伤口现在在哪：[{ p 世界坐标, dir 子弹方向, zone, k 出血强弱 }] */
  wounds() {
    this.root.updateMatrixWorld(true); this.body.updateMatrixWorld(true)
    return this.hurts.map((h) => { const M = h.bone.matrixWorld.clone().multiply(this.rest0[h.bone.name].clone().invert()); return { p: h.p.clone().applyMatrix4(M), dir: h.d.clone().transformDirection(M), zone: h.zone, k: Math.min(1.3, h.r / (h.zone === 'head' ? 0.043 : 0.085)) } })
  }
  /* 血慢慢洇开；血量回满（击杀回血、重生）后褪掉 */
  _bleed(dt, full) {
    const { a, b, c } = this.gash; if (full && !this.dead) this.hurts = this.hurts.filter((h) => (h.off = (h.off || 0) + dt) < 1.2)
    for (let i = 0; i < WOUNDS; i++) { const h = this.hurts[i]; if (!h) { a.value[i].w = 0; continue } h.t += dt; c.value[i].set(h.cell, 0.03 + 0.8 * (1 - Math.exp(-h.t * 0.35))); a.value[i].set(h.p.x, h.p.y, h.p.z, h.r * (0.5 + 0.5 * (1 - Math.exp(-h.t * 1.1)))); b.value[i].set(h.d.x, h.d.y, h.d.z, Math.min(1, h.t * 12) * (1 - (h.off || 0) / 1.2)) }
  }
  fire() { this.kick = Math.min(2.2, this.L.kick ** 0.7) }
  muzzle(out) { return out.set(...this.L.muzzle).applyMatrix4(this.gun.matrix).applyMatrix4(this.root.matrixWorld) }
  setVisible(v) { this.root.visible = v }
  revive() { this.hurts = []; this.cast = null; this.out = false; if (this.next) this._dress(this.next); this.dead = false; this.face = null; this.swapT = this.dip = this.wasAir = 0; this.sway = { x: 0, z: 0, vx: 0, vz: 0 }; this.pv = [0, 0]; this.turnT = 9; this.speed = this.dir = this.trav = this.drop = this.beat = this.kick = this.flinch = this.lean = 0; this.lo = this.up = this.sl = this.cl = this.air = 0; this.knock = { p: 0, r: 0, y: 0, vp: 0, vr: 0, vy: 0 }; this.legs.reset(); this.join.p = null; this.join.dq.identity(); this.join.dp.set(0, 0, 0); this.pole.L.set(0, 0, 0); this.pole.R.set(0, 0, 0); this.gun.visible = true; this.rag = null; this.melt(0); this.shield(0) }

  /* ---------- 倒下：物理在 core/ragdoll.js，这里把结果写回骨架 ---------- */
  /* s 是死亡瞬间的玩家状态，dir 子弹方向，how 是 { gun, zone, at, dist, heavy } */
  die(world, s, dir, how) {
    if (this.dead) return
    if (this.cast) { this.cast = null; this.gun.visible = true } this.out = false; this.clack = this.clacks = this.fallV = 0; this.gunY = undefined; this.root.updateMatrixWorld(true); this.dead = true; this.age = 0; this.how = how; this.gone = 0
    const R = this.rig, m = this.root.matrixWorld, rq = this.root.quaternion.clone(), at = this.root.position, rest = this.skin.rest ||= Object.fromEntries(R.bones.map((b) => [b.name, b.p0.toArray()]))
    const pose = (n) => ({ p: R.by[n].p.clone().applyMatrix4(m).toArray(), q: rq.clone().multiply(R.by[n].D).toArray() })
    const D = this.D0 = {}; for (const b of R.bones) D[b.name] = b.D.clone()
    this.rel = (a, b) => D[a].clone().invert().multiply(D[b])                 // 死亡瞬间 b 相对 a 的转动
    const rag = this.rag = new Ragdoll(world, rest, pose, [s.vel[0] * 0.85, Math.min(0, s.vel[1]), s.vel[2] * 0.85]), G = this.guns[this.gunId]
    G.userData.box ||= boxOf(G); this.gunQ = Q(); this.gunP = V(); this.gunM = m.clone().multiply(this.gun.matrix); this.gunM.decompose(this.gunP, this.gunQ, V())
    this.L.knife ? rag.arm({ p: this.gunP.toArray(), q: this.gunQ.toArray(), box: G.userData.box, hold: 0.12 }) : rag.arm({ p: this.gunP.toArray(), q: this.gunQ.toArray(), box: G.userData.box, hold: how.zone === 'head' ? 0.08 : 0.15 + Math.random() * 0.45 })
    rag.hit(how.at || pose('Spine2').p, dir, blow({ cls: WEAPONS[how.gun]?.cls, zone: how.zone, dist: how.dist, heavy: how.heavy }))
    this.P = {}; for (const k in JOINTS) this.P[k] = { p: V(), r: 0.08 }; this.settled = false; void at; this._limp()
  }
  /* 每帧推进：停稳以后不再计算，只剩淡出 */
  lie(dt) { this.age += dt; const live = this.rag.step(dt); if (live || !this.settled) { this._limp(); this.settled = !live; const p = this.root.position; this.probes.body([p.x, p.y, p.z], this.probe) } this._clack(dt); this._bleed(dt, false) }
  /* 手里松开的枪掉到地上：往下落的速度一下子没了，就是碰到了，记下撞得多快，main.js 去出声 */
  _clack(dt) {
    if (!dt || !this.gun.visible || this.clacks > 2) return; const y = this.gunP.y, v = (y - (this.gunY ?? y)) / dt, was = this.fallV || 0; this.gunY = y; this.fallV = v
    if (was < -1.3 && v > was * 0.45) { this.clack = Math.min(6, -was); this.clacks++; this.fallV = 0 }
  }
  poke(at, dir, k) { this.rag.poke(at, dir, k); this.settled = false }
  _limp() {
    const R = this.rig, g = this.rag, W = (k) => Q().fromArray(g.q(k)), at = V().fromArray(g.joint('pel')), k = clamp(this.age / 0.35, 0, 1), e = k * k * (3 - 2 * k), slack = 1 - Math.exp(-this.age * 2.2)
    this.root.position.copy(at); this.root.quaternion.identity(); this.root.updateMatrixWorld(true)
    const pel = W('pel'), chest = W('chest'), head = W('head'), on = (base, a, b, to = ONE) => base.clone().multiply(this.rel(a, b).slerp(to, e)), half = pel.clone().slerp(chest, 0.5)
    R.setD('Pelvis', pel)
    const lay = (root) => {
      R.begin(root); R.setD('Pelvis', pel); R.setD('Spine', on(pel, 'Pelvis', 'Spine')); R.setD('Spine1', on(pel, 'Pelvis', 'Spine1').slerp(half, e)); R.setD('Spine2', chest)
      R.setD('Neck', on(chest, 'Spine2', 'Neck').slerp(chest.clone().slerp(head, 0.25), e)); R.setD('Head', head); R.setD('LClavicle', on(chest, 'Spine2', 'LClavicle')); R.setD('RClavicle', on(chest, 'Spine2', 'RClavicle'))
      for (const s of SIDES) {
        const l = s.toLowerCase(), fa = W(l + 'fa'), ft = W(l + 'ft'), hand = fa.clone().multiply(this.rel(s + 'Forearm', s + 'Hand').slerp(DROOP[s], slack))
        R.setD(s + 'UpperArm', W(l + 'ua')); R.setD(s + 'Forearm', fa); R.setD(s + 'Hand', hand); R.setD(s + 'Thigh', W(l + 'th')); R.setD(s + 'Calf', W(l + 'ca')); R.setD(s + 'Foot', ft); R.setD(s + 'Toe0', on(ft, s + 'Foot', s + 'Toe0'))
        for (const b of R.bones) if (b.name.startsWith(s + 'Finger')) R.setD(b.name, hand.clone().multiply(this.rel(s + 'Hand', b.name).slerp(ONE, slack * 0.55)))      // 手指松开一半
      }
      R.fk()
    }
    lay(V()); lay(V().fromArray(g.joint('chest')).sub(at).sub(R.by.Spine2.p).multiplyScalar(0.5)); R.write()                 // 腰弯着时，两段脊椎和物理里的一个关节差一点点，上下各让一半
    for (const n in JOINTS) this.P[n].p.copy(R.by[JOINTS[n]].p).add(at); this.P.head.p.add(V(0, 0.11, 0.02).applyQuaternion(head))
    this.gunP.fromArray(g.gunAt()); this.gunQ.copy(W('gun')); this.gunM.compose(this.gunP, this.gunQ, V(1, 1, 1)); this.gun.matrix.compose(V().copy(this.gunP).sub(at), this.gunQ, V(1, 1, 1)); this.gun.matrixWorldNeedsUpdate = true
  }
}
const JOINTS = { pel: 'Pelvis', chest: 'Spine2', neck: 'Neck', head: 'Head', ls: 'LUpperArm', rs: 'RUpperArm', le: 'LForearm', re: 'RForearm', lh: 'LHand', rh: 'RHand', lp: 'LThigh', rp: 'RThigh', lk: 'LCalf', rk: 'RCalf', lf: 'LFoot', rf: 'RFoot' }
const DROOP = { L: Q().setFromAxisAngle(V(0.7, 0.2, 0.7).normalize(), 0.18), R: Q().setFromAxisAngle(V(0.7, -0.2, -0.7).normalize(), 0.18) }
/* 枪的外形盒子（枪本地坐标） */
function boxOf(g) { const b = new THREE.Box3(), q = new THREE.Box3(), inv = g.matrixWorld.clone().invert(); g.updateMatrixWorld(true); inv.copy(g.matrixWorld).invert(); g.traverse((o) => { if (o.isMesh) { o.geometry.boundingBox || o.geometry.computeBoundingBox(); b.union(q.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld.clone().premultiply(inv))) } }); return [b.min.toArray(), b.max.toArray()] }
