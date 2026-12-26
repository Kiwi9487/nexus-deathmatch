/* 敌人外观：动作片段混合下半身 + 程序化瞄准上半身 + 双手 IK 握枪 + 倒地布娃娃 */
import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { LOOK } from './arsenal.js'
import { POSES, Rig, basisQuat, mixPose, supportPose } from './rig.js'
import { refine } from './skin.js'
import { WOUNDS, patch, probeUniform, woundUniform } from './shading.js'
import { clamp, damp, lerp, wrap } from '../core/math.js'
import { WEAPONS } from '../core/weapons.js'
import { BODY } from '../core/constants.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion()
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1)
const _ap = V(), _aq = Q(), _as = V(), _bp = V(), _bq = Q()
function blend(a, b, k) { a.decompose(_ap, _aq, _as); b.decompose(_bp, _bq, _as); return a.compose(_ap.lerp(_bp, k), _aq.slerp(_bq, k), _as.set(1, 1, 1)) }
const LOWER = ['Pelvis', 'Spine', 'LThigh', 'LCalf', 'LFoot', 'LToe0', 'RThigh', 'RCalf', 'RFoot', 'RToe0']

/* 骨骼：[离父骨骼的距离倍率, 自身缩放] */
const FIT = { LCalf: [1.045], RCalf: [1.045], LFoot: [1.045], RFoot: [1.045], LUpperArm: [1.07], RUpperArm: [1.07], Head: [1, 0.945] }

export function rifleMaterial(src, q, probe, solo = false) {
  const m = src.clone(); m.envMapIntensity = 1
  return patch(m, 'probe', { taps: Math.min(q.taps, 5), probe, spec: 1.8, solo: solo ? (q.post ? 2 : 1) : false, body: q.post && solo && m.normalMap ? 'gun' : '' })
}

export class Character {
  /* self：自己的身体。镜头里只露出腰和腿，完整的身体只用来投影 */
  constructor(assets, q, self = false) {
    this.arsenal = assets.arsenal; this.q = q; this.self = self; this.clips = assets.clips; this.probes = assets.probes
    this.root = new THREE.Group()
    this.probe = probeUniform(); this.wounds = woundUniform(); this.hurts = []
    this.rimU = { value: new THREE.Vector4(1, 0.10, 0.06, 0.4) }
    this.gun = new THREE.Group()
    this.guns = {}; this.hold('nx4')
    this.root.add(this.gun); this._dress(assets.enemy)
    if (self) this._legsOnly()
    this.t = 0; this.phase = 0; this.speed = 0; this.dir = 0; this.kick = 0; this.flinch = 0; this.flinchDir = 1
    this.pelvis = V(); this.dead = false; this.lean = 0; this.reload = 0; this.fade = 1; this.back = 0
    this.face = null; this.turnT = 9; this.turnBy = 0; this.sway = { x: 0, z: 0, vx: 0, vz: 0 }; this.pv = [0, 0]; this.dip = 0; this.wasAir = 0; this.swapT = 0; this.idleK = Math.random() * 9
  }
  /* 换一套外形：活着时先记下，下次重生再换，免得当面变脸 */
  wear(skin) { this.next = skin; if (!this.root.visible) this._dress(skin) }
  _dress(skin) {
    this.next = null; if (this.skin === skin) return
    if (this.body) { this.root.remove(this.body); this.body.traverse((o) => { if (o.isMesh) { o.material.dispose(); o.skeleton?.dispose() } }) }
    this.skin = skin; this.body = clone(skin.scene)
    this.fine = []; const list = []; this.body.traverse((o) => { if (o.isMesh) list.push(o) })
    this.body.updateMatrixWorld(true); const flat = this.body.matrixWorld.clone().invert(); this.rest0 = {}; this.body.traverse((o) => { if (o.isBone) this.rest0[o.name] = flat.clone().multiply(o.matrixWorld) })
    for (const o of list) {
      const g = o.geometry, fine = this.q.fine && !this.self && o.isSkinnedMesh && !o.material.transparent
      if (g.attributes.color) { g.setAttribute('ao', g.attributes.color); g.deleteAttribute('color') }
      o.frustumCulled = false
      const k = o.skeleton, rest = { value: k ? flat.clone().multiply(k.bones[0].matrixWorld).multiply(k.boneInverses[0]).multiply(o.bindMatrix) : flat.clone().multiply(o.matrixWorld) }      // 顶点 → 绑定姿势下的真实尺寸
      o.material = patch(o.material.clone(), 'probe', { wound: { ...this.wounds, rest }, taps: Math.min(this.q.taps, 5), probe: this.probe, rim: this.self ? null : this.rimU, spec: o.material.transparent ? 0.3 : 1.6, ao: g.attributes.ao ? 0.8 : 0, body: !this.q.post || !o.material.normalMap || o.material.transparent ? '' : /head/.test(o.material.name) ? 'skin' : skin.bare ? 'bare' : 'cloth' })
      o.material.metalnessMap = null; o.material.metalness = 0; o.material.vertexColors = false; o.material.color.multiplyScalar(1.12)
      if (fine) { const c = o.clone(); c.geometry = g.userData.fine ||= refine(g); c.skeleton = o.skeleton; c.material = o.material; c.visible = false; o.parent.add(c); this.fine.push([o, c]) }
    }
    // 比例：原模型腿短、肩窄、戴上头盔显得头大，按真实军人的身材调一点
    if (!skin.fit) { skin.fit = {}; skin.scene.traverse((o) => { if (o.isBone) { const n = o.name.replace(/^Bip01_?/, '').replace(/[_ ]/g, ''), k = FIT[n]; if (k) skin.fit[o.name] = k } }) }
    this.body.traverse((o) => { const k = o.isBone && skin.fit[o.name]; if (k) { o.position.multiplyScalar(k[0]); if (k[1]) o.scale.setScalar(k[1]) } })
    this.rig = new Rig(this.body); this.root.add(this.body)
    this.hip = this.rig.by.Pelvis.p0.y - this.rig.by.LFoot.p0.y - 0.793                                   // 动作按男性腿长录制，腿长不同时抬高骨盆
  }
  hold(id) {
    if (this.gunId === id) return
    if (!this.guns[id]) {
      const g = this.guns[id] = new THREE.Group()
      for (const o of this.arsenal.get(id, 'tp').children) { if (o.name === 'rifle_glass') continue; const c = o.clone(); c.material = rifleMaterial(o.material, this.q, this.probe); c.frustumCulled = false; if (this.self) { c.visible = false; c.userData.shadowOnly = true } g.add(c) }
      this.gun.add(g)
    }
    if (this.gunId) this.guns[this.gunId].visible = false
    this.gunId = id; this.guns[id].visible = true; this.L = LOOK[id]; this.w = WEAPONS[id]; this.support = supportPose(this.L)
    this.magHand = this.L.mag ? { ...POSES.mag, p: this.L.mag.cyl ? [-0.115, -0.045, 0.02] : this.L.mag.p } : { ...POSES.shell, p: [this.L.shellAt[0], this.L.shellAt[1] - 0.14, this.L.shellAt[2] + 0.08] }
  }
  _legsOnly() {
    const keep = /Pelvis|Thigh|Calf|Foot|Toe/, add = []
    this.body.traverse((o) => {
      if (!o.isMesh) return
      if (o.isSkinnedMesh) {
        const g = o.geometry, I = g.index.array, J = g.attributes.skinIndex, W = g.attributes.skinWeight, ok = new Uint8Array(J.count), out = []
        const low = o.skeleton.bones.map((b) => keep.test(b.name))
        for (let i = 0; i < J.count; i++) { let w = 0; for (let k = 0; k < 4; k++) if (low[J.getComponent(i, k)]) w += W.getComponent(i, k); ok[i] = w > 0.5 }
        for (let i = 0; i < I.length; i += 3) if (ok[I[i]] && ok[I[i + 1]] && ok[I[i + 2]]) out.push(I[i], I[i + 1], I[i + 2])
        if (out.length) { const h = new THREE.BufferGeometry(); for (const k in g.attributes) h.setAttribute(k, g.attributes[k]); h.setIndex(out); const c = o.clone(); c.geometry = h; c.skeleton = o.skeleton; c.userData = { noShadow: true }; add.push([o.parent, c]) }
      }
      o.visible = false; o.userData.shadowOnly = true
    })
    for (const [p, c] of add) p.add(c)
  }
  _clip(name, u, out, pos) {
    const c = this.clips[name], f = ((u % 1) + 1) % 1 * (c.n - 1), i = Math.floor(f), k = f - i
    for (const b of LOWER) {
      const r = c.rot[b], a = r[i], n = r[Math.min(i + 1, c.n - 1)]
      out[b] = Q().set(a[0], a[1], a[2], a[3]).slerp(Q().set(n[0], n[1], n[2], n[3]), k)
    }
    const a = c.pos[i], n = c.pos[Math.min(i + 1, c.n - 1)]
    pos.set(lerp(a[0], n[0], k), lerp(a[1], n[1], k), lerp(a[2], n[2], k))
  }
  _loco(dt) {
    const s = this.speed, C = this.clips
    const stops = [['idle', 0], ['walk', 1.4], ['run', C.run.speed], ['sprint', C.sprint.speed]]
    let i = 0; while (i < 2 && s > stops[i + 1][1]) i++
    const k = clamp((s - stops[i][1]) / (stops[i + 1][1] - stops[i][1]), 0, 1), [a] = stops[i], [b] = stops[i + 1]
    const len = (n) => C[n].n / C[n].fps * (C[n].speed || 0)
    const stride = lerp(len(a) || len(b), len(b), k)
    this.phase += (this.back ? -1 : 1) * s * dt / Math.max(0.5, stride)
    const A = {}, B = {}, pa = V(), pb = V()
    this._clip(a, a === 'idle' ? this.t / (C.idle.n / C.idle.fps) : this.phase, A, pa); this._clip(b, this.phase, B, pb)
    for (const n of LOWER) A[n].slerp(B[n], k)
    return { D: A, pos: pa.lerp(pb, k) }
  }
  /* s: 模拟里的玩家状态（可插值） */
  update(s, dt, time) {
    this.t += dt
    // 换枪：先压低，换上新枪再举起来
    if (s.gun && !this.dead) { if (!this.root.visible || this.swapT > 0.16 || s.gun === this.gunId) { if (s.gun !== this.gunId) this.hold(s.gun) } this.swapT = s.gun === this.gunId ? Math.max(0, this.swapT - dt * 0.7) : this.swapT + dt }
    const w = this.w
    this.probes.sample(s.pos[0], s.pos[2], this.probe.value, s.pos[1])
    this.root.position.set(...s.pos); this._bleed(dt, s.hp >= BODY.hp && s.armor >= BODY.armor)
    if (this.dead) return this._ragdoll(dt)
    this.root.rotation.set(0, s.yaw + Math.PI, 0)
    const fwd = -Math.sin(s.yaw) * s.vel[0] - Math.cos(s.yaw) * s.vel[2], right = Math.cos(s.yaw) * s.vel[0] - Math.sin(s.yaw) * s.vel[2]
    const sp = Math.hypot(fwd, right)
    this.speed = damp(this.speed, sp, 16, dt)
    if (sp > 0.4) {
      let th = Math.atan2(-right, fwd)                               // 模型面朝 +Z，右手在 -X
      const back = Math.abs(th) > 1.9 || (this.back && Math.abs(th) > 1.4)
      this.back = back ? 1 : 0
      if (back) th = wrap(th + Math.PI)
      this.dir += wrap(clamp(th, -1.45, 1.45) - this.dir) * (1 - Math.exp(-12 * dt))
      this.face = s.yaw
    } else {
      // 站着转身：脚先留在原地，身体拧过头了才迈一小步跟上
      if (this.face === null) this.face = s.yaw
      const lag = wrap(this.face - s.yaw)
      if (this.turnT > 0.3 && Math.abs(lag) > 0.75) { this.turnT = 0; this.turnBy = -lag; this.turnFrom = this.face }
      if (this.turnT <= 0.3) { this.turnT += dt; const k = clamp(this.turnT / 0.3, 0, 1); this.face = this.turnFrom + this.turnBy * k * k * (3 - 2 * k) } else if (Math.abs(lag) > 1.3) this.face = s.yaw + Math.sign(lag) * 1.3
      this.dir = damp(this.dir, wrap(this.face - s.yaw), 18, dt)
    }
    // 起步、急停、变向时身体的惯性
    if (dt > 0) {
      const w = this.sway, ax = clamp((right - this.pv[0]) / dt, -40, 40), az = clamp((fwd - this.pv[1]) / dt, -40, 40), h = Math.min(dt, 0.033); this.pv = [right, fwd]
      w.vx += (ax * 0.075 - w.x * 130 - w.vx * 14) * h; w.vz += (az * 0.075 - w.z * 130 - w.vz * 14) * h; w.x = clamp(w.x + w.vx * h, -0.22, 0.22); w.z = clamp(w.z + w.vz * h, -0.22, 0.22)
      if (s.ground && this.wasAir > 0.12) this.dip = Math.min(1, this.wasAir * 1.6); this.wasAir = s.ground ? 0 : this.wasAir + dt; this.dip = damp(this.dip, 0, 7, dt)
    }
    this.kick = damp(this.kick, 0, 14, dt); this.flinch = damp(this.flinch, 0, 9, dt)
    this.lean = damp(this.lean, clamp(sp / w.speed, 0, 1), 8, dt)

    // 奔跑放低枪、冲刺竖枪甩臂、滑铲、攀爬各占几成
    this.lo = damp(this.lo || 0, clamp(s.low || 0, 0, 1), 16, dt); this.up = damp(this.up || 0, clamp((s.low || 0) - 1, 0, 1) * (s.climb ? 0 : 1), 13, dt); this.sl = damp(this.sl || 0, s.slide ? 1 : 0, s.slide ? 13 : 9, dt); this.cl = damp(this.cl || 0, s.climb ? 1 : 0, s.climb ? 18 : 9, dt)
    const sl = this.sl, cl = this.cl, ck = s.climb ? clamp(s.climb.t / s.climb.T, 0, 1) : 1, low1 = this.lo * (1 - this.up) * (1 - cl), dash = this.up
    const step = this.turnT < 0.3 ? Math.sin(this.turnT / 0.3 * Math.PI) : 0
    const { D, pos } = this._loco(dt), R = this.rig, cr = Math.max(s.crouch * (1 - sl), this.dip * 0.45, 0.13 * (1 - this.lean)) * (1 - cl * 0.7), wide = Math.max(cr, 0.8 * (1 - this.lean)), turn = Q().setFromAxisAngle(Y, this.dir)
    const air = s.ground ? 0 : 1; this.air = damp(this.air || 0, air, 12, dt)
    pos.applyQuaternion(turn); pos.y += 0.012 + this.hip - cr * 0.36; if (sl > 0.01) { pos.y = lerp(pos.y, 0.34, sl); pos.x *= 1 - sl; pos.z *= 1 - sl }
    // 1) 站立动作里的双脚位置 → 2) 骨盆压低后用腿部 IK 把脚留在原处
    R.begin(pos)
    for (const n of LOWER) R.setD(n, Q().copy(turn).multiply(D[n]))
    if (cr > 0.01 || this.air > 0.01 || step > 0.01 || sl > 0.01 || cl > 0.01) {
      const low = pos.clone(); pos.y += cr * 0.36
      R.fk()
      const feet = ['L', 'R'].map((k) => ({ k, p: R.by[k + 'Foot'].p.clone(), D: R.by[k + 'Foot'].D.clone(), T: R.by[k + 'Toe0'].D.clone() }))
      R.rootPos = low; R.fk()
      for (const f of feet) {
        const sx = f.k === 'L' ? 1 : -1, st = V(sx * 0.065 * wide, this.air * (0.16 + (sx > 0 ? 0.08 : 0)) + ((this.turnBy > 0) === (sx > 0) ? step * 0.09 : 0), (sx > 0 ? 0.17 : -0.19) * wide * (1 - this.lean)).applyQuaternion(turn)
        f.p.add(st); const knee = V(sx * 0.35, 0.1, 1).applyQuaternion(turn)
        if (sl > 0.01) {                                     // 滑铲：左腿蹬直在前贴地，右腿屈膝压在身下
          const a = sx > 0 ? V(0.10, 0.10, 0.82) : V(-0.22, 0.09, 0.10); f.p.lerp(a.applyQuaternion(turn), sl); knee.lerp((sx > 0 ? V(0.25, 1, 0.1) : V(-1, 0.12, 0.9)).applyQuaternion(turn), sl)
          const tilt = Q().copy(turn).multiply(Q().setFromAxisAngle(X, sx > 0 ? -0.75 : 0.9)).multiply(Q().setFromAxisAngle(Z, sx > 0 ? 0.1 : -0.5)); f.D.slerp(tilt, sl); f.T.slerp(tilt, sl)
        }
        if (cl > 0.01) {                                     // 攀爬：一条腿先跨上去，另一条腿蹬墙
          const lead = sx < 0, k = Math.sin(clamp(lead ? ck * 1.25 : ck * 1.25 - 0.35, 0, 1) * Math.PI); f.p.y += cl * (0.10 + k * (lead ? 0.52 : 0.34)); f.p.addScaledVector(V(0, 0, 1).applyQuaternion(turn), cl * k * (lead ? 0.30 : 0.05)); f.D.multiply(Q().setFromAxisAngle(X, cl * 0.45 * (1 - k)))
        }
        R.ik(R.leg[f.k], f.p, knee)
        R.setD(f.k + 'Foot', f.D); R.setD(f.k + 'Toe0', f.T)
      }
    }
    // 上半身：侧身据枪，跟随俯仰
    const pitch = s.pitch + this.kick * 0.03, blade = -0.52 * (1 - dash * 0.75 - cl * 0.5)
    const up = (y, p, r = 0) => Q().setFromAxisAngle(Y, y).multiply(Q().setFromAxisAngle(X, p)).multiply(Q().setFromAxisAngle(Z, r))
    const breath = Math.sin(time * 1.7) * 0.012, tilt = 0.1 + this.lean * 0.12 + cr * 0.2 + this.sway.z * 0.8 + this.lo * 0.14 * (1 - cl) + dash * 0.10 - sl * 0.34 + cl * Math.sin(ck * Math.PI) * 0.45, fl = this.flinch * 0.22, roll = this.sway.x * 0.9 + Math.sin(this.t * 0.55 + this.idleK) * 0.012 * (1 - this.lean) + Math.sin(this.phase * Math.PI * 2) * 0.05 * this.lo * (1 - cl) - sl * 0.12
    R.setD('Spine', Q().copy(R.by.Spine.D).slerp(up(blade * 0.4 + this.dir * 0.35, tilt * 0.6, roll * 0.5), 0.6))
    R.setD('Spine1', up(blade * 0.8 + this.dir * 0.12, tilt - pitch * 0.35 + breath - fl, this.flinchDir * fl * 0.4 + roll))
    R.setD('Spine2', up(blade, tilt - pitch * 0.6 - fl, this.flinchDir * fl * 0.6 + roll))
    R.setD('Neck', up(blade * 0.35, 0.16 - pitch * 0.8 - fl * 0.5))
    R.setD('Head', up(-0.05, 0.1 - pitch - fl - this.lo * 0.04 + sl * 0.10, -0.14 - roll * 0.6))
    R.setD('LClavicle', up(blade * 0.8, tilt - pitch * 0.6, 0.06)); R.setD('RClavicle', up(blade * 0.9, tilt - pitch * 0.6, -0.04))
    R.fk()
    // 枪：瞄具贴着眼睛，奔跑时略微放低
    const sw = clamp(this.swapT / 0.16, 0, 1), low = lerp(0.055, 0.02, s.ads) + this.lean * 0.035 + sw * 0.20, head = R.by.Head
    const eye = V(-0.032, 0.075, 0.09).applyQuaternion(head.D).add(head.p)
    const aim = V(0, Math.sin(pitch), Math.cos(pitch)), upv = V(0, Math.cos(pitch), -Math.sin(pitch))
    const o = eye.addScaledVector(aim, (this.L.pistol ? 0.34 : 0.13) - this.kick * 0.03).addScaledVector(upv, -this.L.sight - low - (this.L.pistol ? 0.02 : 0))
    const re = this.reload = s.reloadT > 0 ? Math.min(1, this.reload + dt * 5) : Math.max(0, this.reload - dt * 5)
    const M = new THREE.Matrix4().makeBasis(V(-1, 0, 0), upv, aim.clone().negate())
    M.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(re * 0.25 - sw * 0.8 + this.kick * 0.035, 0, re * 0.35 + sw * 0.25))); M.setPosition(o.addScaledVector(upv, -re * 0.05))
    const beat = Math.sin(this.phase * Math.PI * 2), pi = this.L.pistol ? 1 : 0
    if (this.lo > 0.01 || cl > 0.01) {                         // 奔跑：枪斜挎在胸前；冲刺：右手单手竖着枪；攀爬：枪收在右侧
      const chest = V(0, 0, 0).add(R.by.Spine2.p), put = (x, y, z, ex, ey, ez) => new THREE.Matrix4().compose(V(x, y, z).add(chest), Q().setFromEuler(new THREE.Euler(ex, ey, ez, 'YXZ')).premultiply(Q().setFromAxisAngle(Y, Math.PI)), V(1, 1, 1))
      const to = put(-0.10 + beat * 0.02, (pi ? 0.02 : -0.06) + Math.abs(beat) * 0.015, 0.30, pi ? -0.45 : -0.30, pi ? 0.25 : 0.85 + beat * 0.08, 0.30)
      if (dash > 0.01) blend(to, put(-0.24, -0.02 + beat * 0.03, 0.30 + beat * 0.05, 1.05 + beat * 0.08, 0.10, -0.12), dash)
      if (cl > 0.01) blend(to, put(-0.27, -0.12, 0.22, -0.5, 0.15, 0.2), cl)
      blend(M, to, Math.max(low1, dash, cl))
    }
    this.gun.matrixAutoUpdate = false; this.gun.matrix.copy(M); this.gun.matrixWorldNeedsUpdate = true
    R.hand('R', POSES.grip, M, V(-0.75, -0.75, -0.1))
    const q = s.reloadT > 0 ? Math.sin(clamp(w.shell ? 1 - s.reloadT / w.shell.each : (w.reload - s.reloadT) / w.reloadCommit, 0, 1) * Math.PI) : 0
    R.hand('L', q > 0 ? mixPose(this.support, this.magHand, Math.min(1, q * 1.6)) : this.support, M, V(0.55, -0.85, 0.1))
    if ((dash > 0.02 && s.reloadT <= 0) || cl > 0.02) this._free(s, R, M, dash, cl, ck, beat)
    R.write()
  }
  /* 空出来的左手：冲刺时前后摆臂，攀爬时撑住边沿 */
  _free(s, R, M, dash, cl, ck, beat) {
    const inv = M.clone().invert(), tq = Q().setFromRotationMatrix(inv), c = R.by.Spine2.p, put = (h, at, f, n) => ({ ...h, p: at.applyMatrix4(inv).toArray(), f: V(...f).applyQuaternion(tq).toArray(), n: V(...n).applyQuaternion(tq).toArray() })
    let pose = this.support, k = dash
    if (dash > 0.02) pose = put(POSES.fist, V(0.25, -0.16 - beat * 0.10, 0.12 - beat * 0.26).add(c), [-0.25, 0.45 - beat * 0.35, 0.85], [-1, 0, -0.1])
    if (cl > 0.02 && s.climb) {
      const e = V(s.climb.b[0], s.climb.b[1] + 0.03, s.climb.b[2]), d = V(s.climb.b[0] - s.climb.a[0], 0, s.climb.b[2] - s.climb.a[2]).normalize(); e.addScaledVector(d, -0.22).sub(this.root.position).applyAxisAngle(Y, -this.root.rotation.y); e.x += 0.18
      const g = put(POSES.palm, e, [-0.2, 0.05, 1], [0, -1, 0]), w = 1 - clamp((ck - 0.78) / 0.22, 0, 1); pose = dash > 0.02 ? mixPose(pose, g, cl * w) : g; k = Math.max(dash, cl * w)
    }
    R.hand('L', mixPose(this.support, pose, clamp(k, 0, 1)), M, V(0.8, -0.6, -0.3))
  }
  /* 离镜头近（或被瞄准镜放大）时换成细分过的网格 */
  detail(d) { const on = d < 11; if (this.fine[0] && this.fine[0][1].visible !== on) for (const [a, b] of this.fine) { a.visible = !on; b.visible = on } }
  hit(dir, zone) { this.flinch = zone === 'head' ? 1.5 : zone === 'legs' ? 0.6 : 1; if (zone === 'legs') this.dip = 0.7; const y = this.root.rotation.y, r = dir ? dir[0] * Math.cos(y) - dir[2] * Math.sin(y) : 0; this.flinchDir = Math.abs(r) > 0.15 ? Math.sign(r) : Math.random() < 0.5 ? -1 : 1 }
  /* 衣服上留下血迹：把世界里的弹道换算到绑定姿势，之后怎么动都贴在原处。at 弹着点，size 半径（米） */
  wound(at, dir, zone, size) {
    const R = this.rig.by, p = V(...at), near = zone === 'head' ? ['Head'] : zone === 'legs' ? ['LThigh', 'RThigh', 'LCalf', 'RCalf'] : ['Pelvis', 'Spine1', 'Spine2']; this.root.updateMatrixWorld(true); this.body.updateMatrixWorld(true)
    const c = V(), b = near.map((n) => R[n].o).sort((x, y) => c.setFromMatrixPosition(x.matrixWorld).distanceToSquared(p) - c.setFromMatrixPosition(y.matrixWorld).distanceToSquared(p))[0], M = b.matrixWorld.clone().invert().premultiply(this.rest0[b.name])
    const d = V(...dir).transformDirection(M); p.applyMatrix4(M); p.addScaledVector(d, zone === 'head' ? 0.13 : 0.2)      // 线段的中点放在身体里
    if (this.hurts.length >= WOUNDS) this.hurts.shift(); this.hurts.push({ p, d, r: size, t: 0 })
  }
  /* 血慢慢洇开；血量回满（击杀回血、重生）后褪掉 */
  _bleed(dt, full) {
    const { a, b } = this.wounds; if (full && !this.dead) this.hurts = this.hurts.filter((h) => (h.off = (h.off || 0) + dt) < 1.2)
    for (let i = 0; i < WOUNDS; i++) { const h = this.hurts[i]; if (!h) { a.value[i].w = 0; continue } h.t += dt; a.value[i].set(h.p.x, h.p.y, h.p.z, h.r * (0.5 + 0.5 * (1 - Math.exp(-h.t * 1.1)))); b.value[i].set(h.d.x, h.d.y, h.d.z, Math.min(1, h.t * 12) * (1 - (h.off || 0) / 1.2)) }
  }
  fire() { this.kick = Math.min(2.2, this.L.kick ** 0.7) }
  muzzle(out) { return out.set(...this.L.muzzle).applyMatrix4(this.gun.matrix).applyMatrix4(this.root.matrixWorld) }
  setVisible(v) { this.root.visible = v }
  /* 自己阵亡时镜头退到身外：把平时只投影的完整身体和枪显示出来 */
  ghost(on) { this.root.traverse((o) => { if (!o.isMesh) return; if (o.userData.full ??= !!o.userData.shadowOnly) { o.visible = on; o.userData.shadowOnly = !on } else if (o.userData.noShadow) o.visible = !on }) }
  revive() { this.hurts = []; if (this.next) this._dress(this.next); this.dead = false; this.face = null; this.swapT = this.dip = this.wasAir = 0; this.sway = { x: 0, z: 0, vx: 0, vz: 0 }; this.pv = [0, 0]; this.turnT = 9; this.speed = this.dir = this.kick = this.flinch = this.lean = 0; this.gun.visible = true }

  /* ---------- 布娃娃：关节点 + 距离约束 ---------- */
  die(world, s, dir, zone) {
    if (this.dead) return
    this.root.updateMatrixWorld(true); this.dead = true; this.world = world
    const R = this.rig, m = this.root.matrixWorld, P = {}
    const names = { pel: 'Pelvis', chest: 'Spine2', neck: 'Neck', head: 'Head', ls: 'LUpperArm', rs: 'RUpperArm', le: 'LForearm', re: 'RForearm', lh: 'LHand', rh: 'RHand', lp: 'LThigh', rp: 'RThigh', lk: 'LCalf', rk: 'RCalf', lf: 'LFoot', rf: 'RFoot' }
    const d = V(...dir), vel = V(...s.vel)
    const push = { head: { head: 5.5, neck: 3.2, chest: 1.6 }, body: { chest: 3.4, neck: 2.4, pel: 1.4, ls: 2.6, rs: 2.2 }, legs: { lk: 3, rk: 3, pel: 0.5 } }[zone] || {}
    for (const k in names) {
      const p = R.by[names[k]].p.clone(); if (k === 'head') p.add(V(0, 0.13, 0.03).applyQuaternion(R.by.Head.D))
      p.applyMatrix4(m)
      const v = vel.clone().multiplyScalar(0.8).addScaledVector(d, push[k] || 0.35); v.y += 0.2
      P[k] = { p, o: p.clone().addScaledVector(v, -1 / 90), r: k === 'pel' || k === 'chest' ? 0.13 : k === 'head' ? 0.12 : 0.06 }
    }
    const link = (a, b, k = 1, min = 0) => ({ a: P[a], b: P[b], l: P[a].p.distanceTo(P[b].p) * (min || 1), k, min: !!min })
    this.links = [
      ...[['pel', 'chest'], ['chest', 'neck'], ['neck', 'head'], ['chest', 'ls'], ['chest', 'rs'], ['neck', 'ls'], ['neck', 'rs'], ['ls', 'rs'], ['pel', 'lp'], ['pel', 'rp'], ['lp', 'rp'], ['chest', 'lp'], ['chest', 'rp'], ['ls', 'rp'], ['rs', 'lp'], ['ls', 'le'], ['le', 'lh'], ['rs', 're'], ['re', 'rh'], ['lp', 'lk'], ['lk', 'lf'], ['rp', 'rk'], ['rk', 'rf']].map(([a, b]) => link(a, b)),
      link('head', 'ls', 0.4), link('head', 'rs', 0.4), link('head', 'pel', 0.5, 0.82), link('lp', 'lf', 0.6, 0.55), link('rp', 'rf', 0.6, 0.55), link('ls', 'lh', 0.5, 0.6), link('rs', 'rh', 0.5, 0.6), link('lk', 'rk', 0.5, 0.7), link('lf', 'rf', 0.4, 0.8),
    ]
    // 每块骨头记住“死亡瞬间的方向 → 当前方向”，据此还原旋转
    this.P = P; this.D0 = {}; for (const b of R.bones) this.D0[b.name] = b.D.clone()
    this.rq = this.root.quaternion.clone(); this.rqi = this.rq.clone().invert()
    this.frames = {}
    const F = { Pelvis: ['pel', 'chest', 'lp', 'rp'], Spine2: ['chest', 'neck', 'ls', 'rs'], Head: ['neck', 'head', 'ls', 'rs'], LUpperArm: ['ls', 'le', 'chest', 'neck'], LForearm: ['le', 'lh', 'chest', 'neck'], RUpperArm: ['rs', 're', 'chest', 'neck'], RForearm: ['re', 'rh', 'chest', 'neck'], LThigh: ['lp', 'lk', 'lp', 'rp'], LCalf: ['lk', 'lf', 'lp', 'rp'], RThigh: ['rp', 'rk', 'lp', 'rp'], RCalf: ['rk', 'rf', 'lp', 'rp'] }
    for (const b in F) this.frames[b] = { k: F[b], i: this._frame(F[b]).invert() }
    this.acc = 0; this.dt0 = 1 / 90; this.age = 0
    this.gunV = vel.clone().addScaledVector(d, 0.8).add(V(0, 0.8, 0)); this.gunW = V(Math.random() * 4 - 2, 2, Math.random() * 6 - 3)
    this.gunM = new THREE.Matrix4().multiplyMatrices(m, this.gun.matrix); this.gunP = V(); this.gunQ = Q(); this.gunM.decompose(this.gunP, this.gunQ, V()); this.gunRest = false
  }
  _frame([a, b, c, d]) { return basisQuat(V().subVectors(this.P[b].p, this.P[a].p), V().subVectors(this.P[d].p, this.P[c].p)) }
  _ragdoll(dt) {
    this.age += dt; this.acc = Math.min(this.acc + dt, 0.05)
    const h = this.dt0, W = this.world
    while (this.acc >= h) {
      this.acc -= h
      const settle = this.age > 1.4 ? 0.9 : 0.992
      for (const k in this.P) {
        const n = this.P[k], v = V().subVectors(n.p, n.o).multiplyScalar(settle)
        n.o.copy(n.p); n.p.add(v); n.p.y -= 11 * h * h
      }
      for (let i = 0; i < 9; i++) {
        for (const l of this.links) {
          const x = V().subVectors(l.b.p, l.a.p), d = x.length() || 1e-4
          if (l.min && d > l.l) continue
          x.multiplyScalar((d - l.l) / d * 0.5 * l.k); l.a.p.add(x); l.b.p.sub(x)
        }
        if (i % 3 === 2) for (const k in this.P) {
          const n = this.P[k], a = [n.p.x, n.p.y - n.r, n.p.z], vv = [0, 0, 0]
          W.resolve(a, vv, n.r * 0.8, n.r * 2, 0.12); n.p.x = a[0]; n.p.z = a[2]
          const g = W.groundAt(n.p.x, n.p.z, n.p.y + 0.25) + n.r
          if (n.p.y < g) { n.p.y = g; n.o.x = lerp(n.o.x, n.p.x, 0.45); n.o.z = lerp(n.o.z, n.p.z, 0.45); n.o.y = n.p.y }
        }
      }
    }
    const R = this.rig, inv = this.root.matrix.compose(this.root.position, this.rq, V(1, 1, 1)).clone().invert()
    this.root.quaternion.copy(this.rq); this.root.updateMatrixWorld(true)
    R.begin(this.P.pel.p.clone().applyMatrix4(inv))
    const rel = (b) => Q().copy(this.rqi).multiply(this._frame(this.frames[b].k)).multiply(this.frames[b].i).multiply(this.rq)
    const set = (n, src) => R.setD(n, rel(src).multiply(this.D0[n]))
    set('Pelvis', 'Pelvis'); set('Spine2', 'Spine2')
    R.setD('Spine', rel('Pelvis').multiply(this.D0.Spine)); R.setD('Spine1', rel('Pelvis').slerp(rel('Spine2'), 0.5).multiply(this.D0.Spine1))
    for (const n of ['Neck', 'LClavicle', 'RClavicle']) set(n, 'Spine2')
    set('Head', 'Head')
    for (const s of ['L', 'R']) {
      set(s + 'UpperArm', s + 'UpperArm'); set(s + 'Forearm', s + 'Forearm'); set(s + 'Thigh', s + 'Thigh'); set(s + 'Calf', s + 'Calf'); set(s + 'Foot', s + 'Calf'); set(s + 'Toe0', s + 'Calf')
      const relax = Math.min(1, this.age * 2.5)
      for (const b of R.bones) if (b.name.startsWith(s + 'Hand') || b.name.startsWith(s + 'Finger')) { const q = rel(s + 'Forearm').multiply(this.D0[b.name]); if (b.name !== s + 'Hand') q.slerp(rel(s + 'Forearm').multiply(this.D0[s + 'Hand']), relax * 0.45); R.setD(b.name, q) }
    }
    R.write()
    // 枪脱手落地
    if (!this.gunRest) {
      this.gunV.y -= 11 * dt; this.gunP.addScaledVector(this.gunV, dt)
      const g = W.groundAt(this.gunP.x, this.gunP.z, this.gunP.y + 0.3) + 0.035, w = this.gunW.length()
      if (w > 0.01) this.gunQ.premultiply(Q().setFromAxisAngle(this.gunW.clone().divideScalar(w), w * dt))
      if (this.gunP.y < g) {
        this.gunP.y = g; this.gunV.multiplyScalar(0.3); this.gunV.y = Math.abs(this.gunV.y) > 0.5 ? this.gunV.y * -0.4 : 0; this.gunW.multiplyScalar(0.5)
        const r = V(1, 0, 0).applyQuaternion(this.gunQ), t = V(0, r.y < 0 ? -1 : 1, 0)          // 侧躺
        this.gunQ.premultiply(Q().setFromUnitVectors(r, r.clone().lerp(t, 0.5).normalize()))
        if (Math.abs(r.y) > 0.995) this.gunRest = true
      }
    }
    this.gun.matrix.compose(this.gunP, this.gunQ, V(1, 1, 1)).premultiply(inv); this.gun.matrixWorldNeedsUpdate = true
  }
}
