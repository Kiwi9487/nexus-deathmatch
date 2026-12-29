/* 检视：每把枪一段自己的动作，写在 inspect-clips.js 里。这里只负责按时间取值、解算双手和活动部件。
 * 枪身的目标先走一层弹簧，起停都有惯性；被开火、开镜、换弹、奔跑打断时，弹簧带着枪和手一起回位，不会跳一下。 */
import * as THREE from 'three'
import { arcPose, mixPose } from './rig.js'
import { CLIPS, HANDS } from './inspect-clips.js'
import { FIT } from './inspect-fit.js'
import { clamp } from '../core/math.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), RAD = Math.PI / 180, CM = 0.01
const glide = (x) => x * x * x * (10 - 15 * x + 6 * x * x)      // 手伸出去：慢起慢停
const OUT = [-0.07, -0.05, 0.02], UNDER = [-0.015, -0.045, 0]

/* 曲线：经过每个关键点，速度连续，不会冲过头（单调三次插值）。每行 [秒, 值...] */
export function curve(keys) {
  const n = keys.length, m = keys[0].length - 1, S = keys.map((k, i) => (i < n - 1 ? k.slice(1).map((v, j) => (keys[i + 1][j + 1] - v) / (keys[i + 1][0] - k[0])) : null))
  const D = keys.map((k, i) => Array.from({ length: m }, (_, j) => { if (!i || i === n - 1) return 0; const a = S[i - 1][j], b = S[i][j], h = keys[i][0] - keys[i - 1][0], g = keys[i + 1][0] - k[0]; return a * b <= 0 ? 0 : 3 * (h + g) / ((2 * g + h) / a + (g + 2 * h) / b) }))
  return (t, out = []) => {
    let i = 0; while (i < n - 2 && t >= keys[i + 1][0]) i++
    if (n < 2) return keys[0].slice(1)
    const a = keys[i], b = keys[i + 1], h = b[0] - a[0], u = clamp((t - a[0]) / h, 0, 1), u2 = u * u, u3 = u2 * u
    for (let j = 0; j < m; j++) out[j] = a[j + 1] * (2 * u3 - 3 * u2 + 1) + b[j + 1] * (3 * u2 - 2 * u3) + h * (D[i][j] * (u3 - 2 * u2 + u) + D[i + 1][j] * (u3 - u2))
    return out
  }
}

const TRACKS = ['g', 'mag', 'rack', 'bolt', 'cyl', 'brk', 'lever', 'spin'], built = {}
const build = (id) => (built[id] ||= Object.fromEntries(TRACKS.filter((k) => CLIPS[id][k]).map((k) => [k, curve(CLIPS[id][k])])))
const turnAbout = (o, q, c) => { o.quaternion.copy(q); o.position.copy(c).sub(c.clone().applyQuaternion(q)) }
/* 手离开握把的程度：食指只有握着的时候才搭在护圈外 */
const away = (keys, t) => { let i = 0; while (i < keys.length - 1 && t >= keys[i + 1][0]) i++; const a = keys[i][1] === 'hold' ? 0 : 1, b = keys[i + 1] ? (keys[i + 1][1] === 'hold' ? 0 : 1) : a; return a === b ? a : a + (b - a) * glide(clamp((t - keys[i][0]) / (keys[i + 1][0] - keys[i][0]), 0, 1)) }
const wrap = (d) => d - Math.round(d / 360) * 360

/* 手型微调：挪几毫米、转几度、手指松紧 */
const tune = (h, [x, y, z, c, a = 0, b = 0, g = 0]) => {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(a * RAD, b * RAD, g * RAD))
  return { ...h, p: [h.p[0] + x * 0.001, h.p[1] + y * 0.001, h.p[2] + z * 0.001], f: V(...h.f).applyQuaternion(q).toArray(), n: V(...h.n).applyQuaternion(q).toArray(), fingers: h.fingers.map((f) => f.map((v) => v * c)) }
}

export class Inspect {
  constructor() { this.x = new Float64Array(6); this.v = new Float64Array(6); this.reset() }
  reset() { this.k = 0; this.t = 0; this.clip = null; this.x.fill(0); this.v.fill(0); this.st = {}; this.busy = 0; this.rise = 0 }
  get on() { return this.k > 0 }
  /* 枪侧过来时右肘往外抬，前臂不蹭到枪托 */
  get elbow() { return this.on && this.clip ? glide(clamp(this.x[5] / 0.6, 0, 1)) * (this.live ? 1 : glide(this.k)) : 0 }
  start(id) { if (this.k > 0.02 || !CLIPS[id]) return false; this.reset(); this.clip = CLIPS[id]; this.fn = build(id); this.k = 1; this.live = true; return true }
  /* 打断：枪从哪里回来都走最近的方向 */
  stop() { if (!this.live) return; this.live = false; for (let i = 3; i < 6; i++) this.x[i] = wrap(this.x[i] / RAD) * RAD }
  /* 枪身：在持枪位置上叠加位移和转角 */
  body(vm, s, dt, p, e) {
    if (!this.on) return
    const C = this.clip
    if (this.live) {
      const was = this.t; this.t = Math.min(this.t + dt, C.T); vm.inspect = Math.max(this.t, 0.001)
      for (const [t, cue, z = 0, pi = 0, r = 0, y = 0] of C.cue || []) if (was < t && this.t >= t) { if (cue) vm.cues.push(cue); vm._jolt(z, pi, r, y) }
      if (this.t >= C.T) { this.live = false; vm.inspect = 0; this.k = 0.999; for (let i = 3; i < 6; i++) this.x[i] = wrap(this.x[i] / RAD) * RAD }
    }
    if (!this.live && dt) this.k = Math.max(0, this.k - dt / 0.17)
    const g = this.live ? this.fn.g(this.t, this._g ||= []) : null, w = this.live ? 24 : 38, n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n
    for (let i = 0; i < 6; i++) {
      const to = g ? g[i] * (i < 3 ? CM : RAD) + (i > 2 ? Math.sin(this.t * (1.7 + i * 0.37) + i) * 0.008 * Math.min(1, this.t * 2) : 0) : 0, k = i < 3 ? w * 0.92 : w
      for (let a = 0; a < n; a++) { this.v[i] += ((to - this.x[i]) * k * k - this.v[i] * 1.7 * k) * h; this.x[i] += this.v[i] * h }
    }
    const x = this.x; p.x += x[0]; p.y += x[1]; p.z += x[2]; e[0] += x[3]; e[1] += x[4]; e[2] += x[5]
    if (this.k <= 0) this.reset()
  }
  /* 双手和活动部件的状态。M 是枪的矩阵，绕手指转枪时会被改写；手的姿势都换算到枪的坐标里 */
  hands(vm, M, pose) {
    this.busy = 0; if (!this.on || !this.clip) return
    if (this.live) this.rise = glide(clamp(Math.min(this.t / 0.35, (this.clip.T - this.t) / 0.5), 0, 1))      // 起手和收势时，从平时的握法过渡到贴合的握法
    const C = this.clip, fit = FIT[vm.id] || {}, F = this.fn, L = vm.L, st = this.st = {}, t = this.t, k = this.live ? 1 : glide(this.k)
    for (const n of TRACKS) if (n !== 'g' && F[n]) st[n] = F[n](t)
    if (st.spin && this.live !== true) st.spin[0] = wrap(st.spin[0])
    st.k = k
    if (st.spin && Math.abs(st.spin[0]) > 1e-4) {
      const c = V(...C.pivot), S = new THREE.Matrix4().makeRotationX(st.spin[0] * k * RAD); S.setPosition(c.clone().sub(c.clone().applyMatrix4(S))); st.S = S; M.multiply(S)
    }
    if (st.mag) {
      const c = V(...(C.magC || L.mag.p)), [d, x, y, z, rx, ry, rz] = st.mag, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx * RAD, ry * RAD, rz * RAD, 'YXZ'))
      st.magQ = q; st.magP = vm.magAxis.clone().multiplyScalar(d * CM).add(V(x * CM, y * CM, z * CM)).add(c).sub(c.clone().applyQuaternion(q))
    }
    if (st.bolt?.length > 1) { st.liftQ = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), st.bolt[1] * RAD); st.liftC = V(...C.boltC) }
    if (st.brk) st.brkQ = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -L.brk.open * st.brk[0])
    if (st.lever) st.levQ = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), st.lever[0])
    const inv = M.clone().invert(), iq = new THREE.Quaternion().setFromRotationMatrix(inv), Si = st.S?.clone().invert(), Sq = Si && new THREE.Quaternion().setFromRotationMatrix(Si)
    const turn = (h, q, c, off) => ({ ...h, p: V(...h.p).sub(c).applyQuaternion(q).add(c).add(off || V()).toArray(), f: V(...h.f).applyQuaternion(q).toArray(), n: V(...h.n).applyQuaternion(q).toArray() })
    // 抬拉机柄：手跟着柄球走，手腕只转一小半
    const swing = (h, off) => { const b = V(...C.ball), to = b.clone().sub(st.liftC).applyQuaternion(st.liftQ).add(st.liftC); return turn(h, new THREE.Quaternion().slerp(st.liftQ, h.soft ?? 1), b, to.sub(b).add(off)) }
    const get = (key, base, side) => {
      if (key === 'hold') { const f = fit['hold' + side], to = side === 'l' && !L.sup.kind ? HANDS.cradle(L) : base; return f || to !== base ? arcPose(base, f ? tune(to, f) : to, this.rise, UNDER) : base }
      const own = C.at?.[key], raw = typeof key !== 'string' ? key : typeof own === 'function' ? own(L) : own || HANDS[key](L, C.ball), fix = fit[raw.like || key], h = fix ? tune(raw, fix) : raw
      if (h.on === 'mag' && st.mag) return turn(h, st.magQ, V(), st.magP)
      if (h.on === 'rack') return { ...h, p: [h.p[0], h.p[1], h.p[2] + (st.rack?.[0] || 0) * CM] }
      if (h.on === 'bolt') return st.liftQ ? swing(h, V(0, 0, st.bolt[0] * CM)) : { ...h, p: [h.p[0], h.p[1], h.p[2] + (st.bolt?.[0] || 0) * CM] }
      if (h.on === 'brk' && st.brk) return turn(h, st.brkQ, V(...L.brk.pivot))
      if (h.on === 'lever' && st.lever) return turn(h, st.levQ, V(...L.cycle.pivot))
      if (h.on === 'cam') return { ...h, p: V(...h.p).applyMatrix4(inv).toArray(), f: V(...h.f).applyQuaternion(iq).toArray(), n: V(...h.n).applyQuaternion(iq).toArray() }
      if (h.on === 'still' && Si) return { ...h, p: V(...h.p).applyMatrix4(Si).toArray(), f: V(...h.f).applyQuaternion(Sq).toArray(), n: V(...h.n).applyQuaternion(Sq).toArray() }
      return h
    }
    const walk = (side, base, out) => {
      const keys = C[side]
      let i = 0; while (i < keys.length - 1 && t >= keys[i + 1][0]) i++
      const a = keys[i], b = keys[i + 1]; if (!b || a[1] === b[1]) return get(a[1], base, side)
      return arcPose(get(a[1], base, side), get(b[1], base, side), glide(clamp((t - a[0]) / (b[0] - a[0]), 0, 1)), fit[side + (i + 1)] || b[2] || out)
    }
    if (C.l) pose.l = mixPose(pose.l, walk('l', pose.l, OUT), k)
    this.busy = C.curl ? k : C.r ? k * away(C.r, t) : 0
    if (C.r) pose.r = mixPose(pose.r, walk('r', pose.r, [0.05, 0.01, 0.02]), k)
  }
  /* 够不到时肩膀跟着往前送：手离开了枪比肩膀动一动难看得多 */
  lean(vm, pose, M) {
    if (!this.on || !this.clip) return
    const A = vm.arms, R = vm.rig, D = this.push ||= V()
    if (!this.live) { A.position.addScaledVector(D, glide(this.k)); return }
    const k = this.rise, home = A.position.clone()
    for (let i = 0; i < 2; i++) for (const [s, h] of [['L', pose.l], ['R', pose.r]]) {
      const S = R.arm[s], sh = S.A.p0.clone().applyQuaternion(A.quaternion).add(A.position), d = V(...h.p).applyMatrix4(M).sub(sh), over = d.length() - (S.l1 + S.l2) * 0.985
      if (over > 0) A.position.addScaledVector(d.normalize(), over * k)
    }
    D.copy(A.position).sub(home)
  }
  /* 活动部件：在换弹、开火摆好的位置上覆盖，按 k 过渡 */
  parts(vm) {
    if (!this.on || !this.clip) return
    const P = vm.parts, L = vm.L, st = this.st, k = st.k, C = this.clip
    if (P.mag && st.mag) { P.mag.position.lerp(st.magP, k); P.mag.quaternion.slerp(st.magQ, k) }
    if (P.charge && st.rack) P.charge.position.z += st.rack[0] * CM * k
    if (P.bolt && st.bolt) {
      const z = Math.max(P.bolt.position.z, st.bolt[0] * CM * k)
      if (st.liftQ) turnAbout(P.bolt, new THREE.Quaternion().slerp(st.liftQ, k), st.liftC)
      P.bolt.position.z = z
    }
    if (P.mag && st.cyl) { const c = V(...C.axis); P.mag.position.copy(c).sub(c.clone().applyQuaternion(P.mag.quaternion.setFromAxisAngle(V(0, 0, 1), st.cyl[1] * RAD))).addScaledVector(vm.magAxis, st.cyl[0] * L.mag.pull * k) }
    if (P.charge && st.brk) { const q = new THREE.Quaternion().slerp(st.brkQ, k), c = V(...L.brk.pivot); turnAbout(P.charge, q, c); if (P.mag) turnAbout(P.mag, q, c) }
    if (P.charge && st.lever) turnAbout(P.charge, new THREE.Quaternion().slerp(st.levQ, k), V(...L.cycle.pivot))
  }
}
