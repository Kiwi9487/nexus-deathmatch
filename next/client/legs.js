/* 双脚：动作片段给出该迈到哪，这里保证踩实的脚不滑。
 * 跑动时，脚着地就钉在地面上，离地再放开；站定时，两只脚轮流挪到该站的位置（急停、转身、下蹲都靠它）；
 * 横移时，胯只转一部分，步子朝真正的移动方向迈。脚掌前端（趾根）是支点，脚跟可以抬起。 */
import * as THREE from 'three'
import { clamp, damp, lerp, wrap } from '../core/math.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion()
const X = V(1, 0, 0), Y = V(0, 1, 0)
const yq = (a) => Q().setFromAxisAngle(Y, a), xq = (a) => Q().setFromAxisAngle(X, a), ease = (t) => t * t * (3 - 2 * t)
export const SIDES = ['L', 'R']

/* 每个动作片段里双脚相对骨盆的轨迹，以及哪些时刻踩着地；同一套外形只算一次 */
export function footTable(rig, clips, sample, cache) {
  if (cache.feet) return cache.feet
  const T = cache.feet = {}
  for (const name of ['walk', 'run', 'sprint']) {
    const n = clips[name].n - 1, t = T[name] = { n, L: [], R: [] }
    for (let i = 0; i < n; i++) {
      const D = {}, pos = V(); sample(name, i / n, D, pos); rig.begin(pos); for (const b in D) rig.setD(b, D[b]); rig.fk()
      for (const k of SIDES) { const p = rig.by[k + 'Toe0'].p; t[k].push({ z: p.z - pos.z, y: p.y }) }
    }
    for (const k of SIDES) { const a = t[k], y0 = Math.min(...a.map((f) => f.y)); t.y0 = Math.min(t.y0 ?? 9, y0); a.forEach((f, i) => { f.down = f.y < y0 + 0.018 && a[(i + 1) % n].z < a[(i + n - 1) % n].z }) }
  }
  return T
}
const at = (t, k, u) => t[k][Math.floor((((u % 1) + 1) % 1) * t.n) % t.n]

export class Legs {
  constructor() { this.f = { L: { p: V(), q: Q(), tq: Q() }, R: { p: V(), q: Q(), tq: Q() } }; this.reset() }
  reset() { this.on = false; this.drop = 0; this.trav = null; this.moving = false; for (const k of SIDES) Object.assign(this.f[k], { lock: null, step: 0, from: null, off: V(), oq: Q(), h: 0, still: 0 }) }

  /* 起步或突然变向：挑一个和当前站姿最接近的步伐时刻接上 */
  match(table, trav, amp, root, rot, back) {
    let best = 0, bs = 1e9
    const c = Math.cos(rot + trav), s = Math.sin(rot + trav), z = {}
    for (const k of SIDES) { const p = this.f[k].p; z[k] = ((p.x - root.x) * s + (p.z - root.z) * c) / amp }
    for (let i = 0; i < table.n; i++) {
      let e = 0; for (const k of SIDES) { const a = table[k][i]; e += (a.z - z[k]) ** 2 + (a.down ? 0 : 0.02) }
      if (e < bs) { bs = e; best = i }
    }
    return best / table.n
  }

  /* 站定时两脚的位置：左脚在前、右脚在后外撇；蹲下时步子拉开，后脚踮起 */
  stance(k, turn, cr, foot) {
    const l = k === 'L', heel = l ? 0 : cr * 0.75, yaw = turn + (l ? 0.12 : -0.52), b = V(l ? 0.125 + cr * 0.03 : -0.145 - cr * 0.02, foot, l ? 0.21 + cr * 0.06 : -0.12 - cr * 0.16).applyAxisAngle(Y, turn)
    return { b, D: yq(yaw).multiply(xq(heel)), T: yq(yaw) }
  }

  /* o: dt、root（世界坐标）、rot（朝向）、moving、goal（跑动时双脚的模型坐标 {b, D, T, down}）、turn、cr、foot（趾根离地高）、ground（查地面高度）、free（腾空、滑铲、攀爬时脚不归这里管） */
  solve(o) {
    const { dt, root, rot, moving, goal, turn, cr, foot, ground, free } = o, R = yq(rot), out = {}
    const world = (v) => v.clone().applyAxisAngle(Y, rot).add(root), local = (v) => v.clone().sub(root).applyAxisAngle(Y, -rot)
    const first = !this.on || Math.hypot(root.x - this.rx, root.z - this.rz) > 2; this.on = true; this.rx = root.x; this.rz = root.z
    const want = {}
    for (const k of SIDES) { const g = moving ? goal[k] : this.stance(k, turn, cr, foot); want[k] = { p: world(g.b), D: R.clone().multiply(g.D), T: R.clone().multiply(g.T), down: moving && g.down } }
    if (first || free) {
      for (const k of SIDES) { const f = this.f[k], w = want[k]; if (first) { f.p.copy(w.p); f.q.copy(w.D); f.tq.copy(w.T) } f.lock = null; f.off.set(0, 0, 0); f.step = 0; f.from = null; f.air = !!free && !first }
    }
    if (moving) for (const k of SIDES) {
      const f = this.f[k], w = want[k]
      if (!this.moving) { f.off.copy(f.p).sub(w.p); f.from = null }
      f.off.multiplyScalar(Math.exp(-11 * dt))
      if (w.down && !f.lock) { f.lock = w.p.clone().add(f.off.multiplyScalar(0.8)); f.lock.y = w.p.y }
      if (f.lock) {
        const dx = f.lock.x - w.p.x, dz = f.lock.z - w.p.z
        if (!w.down || Math.hypot(dx, dz) > 0.30) { f.off.set(dx, 0, dz); f.lock = null } else { w.p.x = f.lock.x; w.p.z = f.lock.z }
      }
      if (!f.lock) w.p.add(f.off)
      const e = 1 - Math.exp(-30 * dt); f.p.copy(w.p); f.q.slerp(w.D, e); f.tq.slerp(w.T, e)
    } else {
      const E = {}
      for (const k of SIDES) {
        const f = this.f[k], w = want[k]
        if (this.moving || f.air) { const up = f.p.y - w.p.y; f.lock = null; if (up > 0.03 || f.air) this._lift(f, 0.15) ; f.air = false }
        E[k] = Math.hypot(f.p.x - w.p.x, f.p.z - w.p.z) + 2 * Math.acos(Math.min(1, Math.abs(f.tq.dot(w.T)))) * 0.22 + Math.abs(f.p.y - w.p.y)
      }
      const [a, b] = E.L > E.R ? ['L', 'R'] : ['R', 'L']
      for (const k of [a, b]) { const f = this.f[k], other = this.f[k === 'L' ? 'R' : 'L']; if (!f.from && ((E[k] > 0.13 && !other.from) || E[k] > 0.62)) this._lift(f, clamp(0.17 + E[k] * 0.12, 0.17, 0.27)) }
      for (const k of SIDES) {
        const f = this.f[k], w = want[k]
        if (f.from) {                                                       // 抬脚、落到目标处
          f.step = Math.min(1, f.step + dt / f.T); const t = ease(f.step), far = Math.min(1, Math.hypot(f.from.x - w.p.x, f.from.z - w.p.z) / 0.5)
          f.p.lerpVectors(f.from, w.p, t); f.p.y += Math.sin(Math.PI * f.step) * lerp(0.035, 0.10, far)
          f.q.slerpQuaternions(f.fq, w.D, t).multiply(xq(Math.sin(Math.PI * f.step) * 0.32 * far)); f.tq.slerpQuaternions(f.ft, w.T, t)
          if (f.step >= 1) f.from = null
        } else { f.p.y = damp(f.p.y, w.p.y, 14, dt); if (cr > 0.02 || Math.abs(f.q.dot(f.tq)) < 0.999) f.q.slerp(f.tq.clone().multiply(xq(k === 'R' ? cr * 0.75 : 0)), 1 - Math.exp(-14 * dt)) }
      }
    }
    this.moving = moving
    for (const k of SIDES) {
      const f = this.f[k]
      if (ground && !free) { const g = ground(f.p.x, f.p.z, root.y + 0.46) - root.y; f.h = damp(f.h, g > -0.42 ? g : 0, 22, dt) } else f.h = damp(f.h, 0, 14, dt)
      const p = local(f.p); p.y += f.h; const inv = yq(-rot)
      out[k] = { b: p, D: inv.clone().multiply(f.q), T: inv.multiply(f.tq), h: f.h }
    }
    return out
  }
  _lift(f, T) { f.from = f.p.clone(); f.fq = f.q.clone(); f.ft = f.tq.clone(); f.step = 0; f.T = T }
  /* 腾空、滑铲时脚由别处摆放：记下位置，落地后从那里接着迈 */
  took(k, b, D, T, root, rot) { const f = this.f[k], R = yq(rot); f.p.copy(b).applyAxisAngle(Y, rot).add(root); f.q.copy(R).multiply(D); f.tq.copy(R).multiply(T) }
  phaseAt(table, u) { return { L: at(table, 'L', u).down, R: at(table, 'R', u).down } }
}
