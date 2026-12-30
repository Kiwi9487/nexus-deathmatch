/* 检视：每把枪一段自己的动作，写在 inspect-clips.js 里；手型由 next/tools/inspect-fit.mjs 量着枪身算好，放在 inspect-fit.js。
 * 这里分三层：
 *   1. 按时间取值，算出每个零件的矩阵（弹匣、枪机、枪托、消音器、转轮、一发子弹……）；
 *   2. 枪身走弹簧，手离开时枪会下沉，拉机柄时枪被往后带，零件撞到底时枪跟着一震；
 *   3. 手先张开再合拢，每根手指有自己的快慢；手握着哪个零件，就跟着哪个零件走。
 * 被开火、开镜、换弹、奔跑打断时，弹簧带着枪和手一起回位，不会跳一下。 */
import * as THREE from 'three'
import { mixPose } from './rig.js'
import { CLIPS, HANDS } from './inspect-clips.js'
import { FIT } from './inspect-fit.js'
import { clamp, lerp } from '../core/math.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), M4 = () => new THREE.Matrix4(), RAD = Math.PI / 180, CM = 0.01
const glide = (x) => x * x * x * (10 - 15 * x + 6 * x * x), XA = V(1, 0, 0), YA = V(0, 1, 0), ZA = V(0, 0, 1)
/* 手伸向一个小东西：起手快，快到时慢下来对准 */
const reach = (u) => glide(1 - (1 - u) ** 1.35)

/* 曲线：每行 [秒, 值...]。flow 是经过关键点时保留多少速度：0 停一下，1 顺势带过去 */
export function curve(keys, flow = 0) {
  const n = keys.length, m = keys[0].length - 1, S = keys.map((k, i) => (i < n - 1 ? k.slice(1).map((v, j) => (keys[i + 1][j + 1] - v) / (keys[i + 1][0] - k[0])) : null))
  const D = keys.map((k, i) => Array.from({ length: m }, (_, j) => {
    if (!i || i === n - 1) return 0
    const a = S[i - 1][j], b = S[i][j], h = keys[i][0] - keys[i - 1][0], g = keys[i + 1][0] - k[0], mono = a * b <= 0 ? 0 : 3 * (h + g) / ((2 * g + h) / a + (g + 2 * h) / b)
    return flow ? lerp(mono, (a * g + b * h) / (h + g), flow) : mono
  }))
  return (t, out = []) => {
    let i = 0; while (i < n - 2 && t >= keys[i + 1][0]) i++
    if (n < 2) return keys[0].slice(1)
    const a = keys[i], b = keys[i + 1], h = b[0] - a[0], u = clamp((t - a[0]) / h, 0, 1), u2 = u * u, u3 = u2 * u
    for (let j = 0; j < m; j++) out[j] = a[j + 1] * (2 * u3 - 3 * u2 + 1) + b[j + 1] * (3 * u2 - 2 * u3) + h * (D[i][j] * (u3 - 2 * u2 + u) + D[i + 1][j] * (u3 - u2))
    return out
  }
}

/* 拿在手里翻来翻去的东西：位置照曲线走，转动换成四元数再走曲线，怎么翻都不会突然拧一下 */
const turned = (K) => {
  let l = null; const f = curve(K.map(([t, x, y, z, a, b, c]) => { const q = Q().setFromEuler(new THREE.Euler(a * RAD, b * RAD, c * RAD, 'YXZ')); if (l && q.dot(l) < 0) q.set(-q.x, -q.y, -q.z, -q.w); l = q; return [t, x, y, z, q.x, q.y, q.z, q.w] }))
  return (t) => f(t)
}

/* 绕一条轴转 */
const about = (axis, a, c) => { const q = Q().setFromAxisAngle(axis, a); return M4().compose(V(...c).sub(V(...c).applyQuaternion(q)), q, V(1, 1, 1)) }
/* 拿在手里的零件：先沿 axis 抽出 d，再平移、绕自身中心 c 转（厘米、度） */
const loose = (axis, c, [d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0], spin = 0) => {
  const q = Q().setFromEuler(new THREE.Euler(rx * RAD, ry * RAD, rz * RAD, 'YXZ')); if (spin) q.multiply(Q().setFromAxisAngle(ZA, spin * RAD))
  return M4().compose(axis.clone().multiplyScalar(d * CM).add(V(x * CM, y * CM, z * CM)).add(c).sub(V().copy(c).applyQuaternion(q)), q, V(1, 1, 1))
}
/* 每种零件怎么动。L 是枪的尺寸，J 是这把枪能拆的零件，v 是曲线取到的值，X 里是已经算好的零件（底缘跟着转轮，枪膛里的弹跟着枪管） */
const MOVE = {
  mag: (L, J, v) => { const m = loose(V(...L.mag.axis).normalize(), V(0, L.mag.p[1] * 0.75, L.mag.p[2]), v); return v[7] ? m.multiply(about(XA, v[7] * RAD, [0, -0.045, L.mag.p[2] - 0.062])) : m },
  rack: (L, J, v) => (L.cycle?.part === 'charge' || L.rack ? M4().makeTranslation(0, 0, v[0] * CM) : null),
  bolt: (L, J, v) => (v[1] ? M4().makeTranslation(0, 0, v[0] * CM).multiply(about(ZA, v[1] * RAD, J.boltC || [0, 0, 0])) : M4().makeTranslation(0, 0, v[0] * CM)),
  swing: (L, J, v) => about(ZA, J.crane.swing * v[0] * RAD, [...J.crane.at, 0]),
  cyl: (L, J, v, X) => X.swing.clone().multiply(about(ZA, v[0] * RAD, [...J.crane.axis, 0])),
  rims: (L, J, v, X) => M4().copy(X.cyl || M4()).multiply(M4().makeTranslation(0, 0, v[0] * CM)),
  brk: (L, J, v) => about(XA, -L.brk.open * v[0], L.brk.pivot),
  lever: (L, J, v) => about(XA, v[0] * RAD, L.cycle.pivot),
  can: (L, J, v) => loose(ZA.clone().negate(), V(...J.can.c), v.slice(1), v[0]),
  stock: (L, J, v) => (J.stock.slide ? M4().makeTranslation(0, 0, -v[0] * CM) : about(J.stock.up ? XA : YA, v[0] * RAD, J.stock.at)),
  legs: (L, J, v) => about(XA, v[0] * RAD, J.legs.at),
  ham: (L, J, v) => about(XA, v[0] * RAD, J.ham.at),
  ham2: (L, J, v) => about(XA, v[0] * RAD, J.ham.at),
  one: (L, J, v, X) => M4().copy(J.one.on ? X[J.one.on] || M4() : M4()).multiply(loose(V(...(J.one.axis || [0, 1, 0])), V(...J.one.c), v)),
  rnd: (L, J, v) => M4().compose(V(v[0] * CM, v[1] * CM, v[2] * CM), Q().set(v[3], v[4], v[5], v[6]).normalize(), V(1, 1, 1)),
}
export { MOVE as MOVEX }
const TRACKS = Object.keys(MOVE), PART = { swing: 'arm', cyl: 'mag', lever: 'charge', brk: 'charge', rack: 'charge' }, built = {}
const build = (id) => (built[id] ||= (() => { const C = CLIPS[id], o = { g: curve(C.g, 0.55) }; for (const k of TRACKS) if (C[k]) o[k] = k === 'rnd' ? turned(C[k]) : curve(C[k]); if (C.spin) o.spin = C.spin.fn; if (C.whirl) o.whirl = curve(C.whirl); for (const k of ['lp', 'rp', 'ls', 'rs']) if (FIT[id]?.[k]) o[k] = curve(FIT[id][k]); return o })())
const wrap = (d) => d - Math.round(d / 360) * 360
const N3 = (i, t, s) => Math.sin(t * (1.13 + i * 0.31) + i * 2.1 + s) * 0.55 + Math.sin(t * (2.37 + i * 0.47) + i * 4.7 + s * 2) * 0.3 + Math.sin(t * (4.9 + i * 0.83) + i) * 0.15      // 手不可能完全不动：慢晃加一点点细颤
/* 五根手指各自的快慢，食指最灵活 */
const QUICK = [34, 31, 28, 25, 30]

export class Inspect {
  constructor() { this.x = new Float64Array(6); this.v = new Float64Array(6); this.eye = [0, 0, 0]; this.reset() }
  reset() { this.k = 0; this.t = 0; this.clip = null; this.x.fill(0); this.v.fill(0); this.X = {}; this.busy = 0; this.fg = { l: null, r: null }; this.sup = 1; this.pull = 0; this.eye.fill(0) }
  get on() { return this.k > 0 }
  start(id) { if (this.k > 0.02 || !CLIPS[id]) return false; this.reset(); this.clip = CLIPS[id]; this.id = id; this.fn = build(id); this.k = 1; this.live = true; return true }
  /* 打断：枪从哪里回来都走最近的方向 */
  stop() { if (!this.live) return; this.live = false; this.cut = true; for (let i = 3; i < 6; i++) this.x[i] = wrap(this.x[i] / RAD) * RAD }

  /* 枪身：在持枪位置上叠加位移和转角 */
  body(vm, s, dt, p, e) {
    if (!this.on) return
    const C = this.clip, F = this.fn, W = C.w ?? 0.5
    if (this.live) {
      const was = this.t; this.t = Math.min(this.t + dt, C.T); vm.inspect = Math.max(this.t, 0.001); this.cut = false
      for (const [t, cue, g = 1, z = 0, pi = 0, r = 0, y = 0, rate = 1] of C.cue || []) if (was < t && this.t >= t) { if (cue) vm.cues.push([cue, g, rate]); vm._jolt(z, pi, r, y) }
      // 转轮每过一格响一声，枪每甩过一次最低点带一声风
      if (F.cyl) { const a = F.cyl(was)[0] / 60, b = F.cyl(this.t)[0] / 60; if (Math.floor(b + 0.5) !== Math.floor(a + 0.5)) vm.cues.push(['tick', clamp((b - a) / Math.max(dt, 0.004) / 22, 0.3, 1), 0.94 + Math.random() * 0.12]) }
      if (F.whirl) { const a = F.whirl(was)[0] / 60, b = F.whirl(this.t)[0] / 60; if (Math.floor(b) !== Math.floor(a)) vm.cues.push(['tick', clamp((b - a) / Math.max(dt, 0.004) / 26, 0.18, 0.7), 0.70 + Math.random() * 0.05]) }
      if (C.spin) for (const [t, g] of C.spin.beats) if (was < t && this.t >= t) vm.cues.push(['swish', 0.35 + g * 0.5, 0.9 + g * 0.25])
      if (this.t >= C.T) { this.live = false; vm.inspect = 0; this.k = 0.999; for (let i = 3; i < 6; i++) this.x[i] = wrap(this.x[i] / RAD) * RAD }
    }
    if (!this.live && dt) this.k = Math.max(0, this.k - dt / 0.17)
    const g = this.live ? F.g(this.t, this._g ||= []) : null, w = this.live ? lerp(19, 12.5, W) : 38, z = this.live ? 0.74 : 0.85, n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n, calm = this.live ? Math.min(1, this.t * 2, (C.T - this.t) * 2) : 0
    // 左手没托着的时候枪口往下沉，右手慢慢把它撑住；拉机柄时枪被往后带
    this.sup += ((this.live ? this.held ?? 1 : 1) - this.sup) * (1 - Math.exp(-dt * 9)); this.pull += ((this.live ? this.drag || 0 : 0) - this.pull) * (1 - Math.exp(-dt * 30))
    const sag = 1 - this.sup, add = [0, -sag * lerp(0.35, 0.9, W), this.pull * 0.16, -sag * lerp(1.0, 2.6, W) + this.pull * 0.35, 0, -sag * 1.2 + this.pull * 0.25]
    for (let i = 0; i < 6; i++) {
      const to = g ? (g[i] + add[i] + N3(i, this.t, 1.3) * (i < 3 ? 0.16 : 0.62) * calm) * (i < 3 ? CM : RAD) : 0, k = w * [1, 0.92, 1.05, 1, 1.08, 0.86][i]
      for (let a = 0; a < n; a++) { this.v[i] += ((to - this.x[i]) * k * k - this.v[i] * 2 * z * k) * h; this.x[i] += this.v[i] * h }
    }
    const x = this.x, o = this.live && C.spin?.sway(this.t); p.x += x[0]; p.y += x[1]; p.z += x[2]; e[0] += x[3]; e[1] += x[4]; e[2] += x[5]
    if (o) { p.x += o[0]; p.y += o[1]; p.z += o[2]; e[0] += o[3] || 0; e[2] += o[4] || 0 }
    // 眼睛跟着枪走一点：画面极轻地带一下
    const q = this.live ? 1 : glide(this.k); this.eye[0] = clamp(-this.v[1] * 0.010 + this.v[3] * 0.0012, -0.006, 0.006) * q; this.eye[1] = clamp(this.v[4] * 0.0011, -0.006, 0.006) * q; this.eye[2] = clamp(this.v[5] * 0.0016, -0.008, 0.008) * q
    if (this.k <= 0) this.reset()
  }

  /* t 时刻每个零件的矩阵 */
  tracks(vm, t) { const F = this.fn, X = {}; for (const n of TRACKS) if (F[n]) X[n] = MOVE[n](vm.L, vm.J, F[n](t), X); return X }
  /* t 时刻两只手该在哪：姿势都换算到枪的坐标里。still 是绕手指转枪时，“手没动”在枪的坐标里的样子 */
  plan(vm, M, base, t, X, still) {
    const C = this.clip, L = vm.L, J = vm.J, fit = FIT[this.id] || {}, inv = M.clone().invert()
    const carry = (h, m) => { const q = Q().setFromRotationMatrix(m), r = V(...h.p).applyMatrix4(m); return { ...h, p: r.toArray(), f: V(...h.f).applyQuaternion(q).toArray(), n: V(...h.n).applyQuaternion(q).toArray() } }
    const get = (key, side) => {
      if (key === 'hold') return base[side]
      const h = this.seed(vm, side, key)
      if (h.on === 'cam') return carry(h, inv)
      if (h.on === 'still') return still ? carry(h, still) : h
      const m = h.on && X[h.on]; if (!m) return h
      if (h.soft == null) return carry(h, m)
      // 抬拉机柄：手跟着柄球走，手腕只转一小半
      const b = V(...h.ball), to = b.clone().applyMatrix4(m), q = Q().slerp(Q().setFromRotationMatrix(m), h.soft); return { ...h, p: V(...h.p).sub(b).applyQuaternion(q).add(to).toArray(), f: V(...h.f).applyQuaternion(q).toArray(), n: V(...h.n).applyQuaternion(q).toArray() }
    }
    const walk = (side) => {
      const K = C[side]; if (!K) return { pose: base[side], w: 0, at: base[side] }
      let i = 0; while (i < K.length - 1 && t >= K[i + 1][0]) i++
      const a = K[i], b = K[i + 1], A = get(a[1], side); if (!b || a[1] === b[1]) return { pose: A, w: a[1] === 'hold' ? 0 : 1, at: A }
      const u = clamp((t - a[0]) / (b[0] - a[0]), 0, 1), s = reach(u), B = get(b[1], side), o = mixPose(A, B, s), out = b[2] || fit[side + '>' + (i + 1)] || (side === 'l' ? [-0.05, -0.035, 0.015] : [0.045, 0.005, 0.02]), arc = Math.sin(Math.PI * Math.min(1, s)) ** 0.9
      // 手腕比手先转好；手指在半路张开，快到时按要抓的东西合拢
      const r = mixPose(A, B, reach(Math.min(1, u * 1.18))); o.f = r.f; o.n = r.n; o.p = o.p.map((x, j) => x + out[j] * arc)
      const grip = 1 - 0.62 * Math.sin(Math.PI * clamp(u * 1.05, 0, 1) ** 1.25); o.fingers = o.fingers.map((f, j) => f.map((x) => x * Math.min(1, grip + j * 0.03)))
      return { pose: o, w: (a[1] === 'hold' ? 0 : 1) * (1 - s) + (b[1] === 'hold' ? 0 : 1) * s, at: u < 0.5 ? A : B, far: 1 }
    }
    const o = { l: walk('l'), r: walk('r') }; for (const s of ['l', 'r']) if (this.fn[s + 'p']) o[s].pose = { ...o[s].pose, pole: this.fn[s + 'p'](t)[0], ...(this.fn[s + 's'] ? { shrug: this.fn[s + 's'](t)[0] } : {}) }
    return o
  }
  /* 某个手型：动作里写的大概位置，加上量好的贴合结果 */
  seed(vm, side, key) { const own = this.clip.at?.[key] || HANDS[key], h = typeof own === 'function' ? own(vm.L, vm.J, vm) : own, f = FIT[this.id]?.[side + ':' + key]; return f ? { ...h, ...f } : h }

  /* 双手和活动零件。M 是枪的矩阵，绕手指转枪时会被改写 */
  hands(vm, M, pose, dt) {
    this.busy = 0; if (!this.on || !this.clip) return
    const C = this.clip, F = this.fn, t = this.t, k = this.live ? 1 : glide(this.k), X = this.X = this.tracks(vm, t)
    // 绕手指转枪：手留在原处，枪绕着护圈里的手指转；护圈比手指粗，枪会在手指上滑一点
    let still = null
    if (F.spin) { const [a, dy, dz] = F.spin(t); if (a || dy) { const c = V(...C.spin.pivot), S = M4().makeRotationX((this.live ? a : wrap(a)) * k * RAD); S.setPosition(c.clone().sub(c.clone().applyMatrix4(S)).add(V(0, dy, dz).multiplyScalar(k))); still = S.clone().invert(); M.multiply(S) } }
    const P = this.plan(vm, M, pose, t, X, still), l = P.l.at
    this.held = !P.l.far && (!l.on || l.on === 'rack' && l.firm) ? 1 : 0; this.drag = 0
    pose.l = this._feel('l', mixPose(pose.l, P.l.pose, k), dt); this.busy = P.r.w * k; pose.r = this._feel('r', mixPose(pose.r, P.r.pose, k), dt)
    for (const n of ['rack', 'bolt']) if (F[n] && !C.free?.includes(n)) this.drag = Math.max(this.drag, F[n](t)[0])
  }
  /* 手指：每根都有惯性，握着的时候也会轻轻松一下、紧一下 */
  _feel(side, h, dt) {
    const S = this.fg[side], T = this.t, all = [...h.fingers, h.thumb], sg = side === 'l' ? 0 : 3
    if (!S || !dt) { if (!S) this.fg[side] = all.map((f) => f.map((x) => [x, 0])); return h }
    const n = Math.max(1, Math.ceil(dt / 0.006)), q = dt / n, amp = 0.02 * (this.live ? Math.min(1, T * 2) : 0)
    const r = all.map((f, i) => f.map((x, j) => { const c = S[i][j], w = this.live ? QUICK[i] : 60, to = x - Math.max(0, N3(i + sg, T * 1.4, sg)) * amp * (i < 4 ? j + 1 : 0.5); for (let a = 0; a < n; a++) { c[1] += ((to - c[0]) * w * w - c[1] * 1.7 * w) * q; c[0] += c[1] * q } return c[0] }))
    return { ...h, fingers: r.slice(0, 4), thumb: r[4] }
  }
  /* 肘部绕着“肩到手”的连线摆开多少度，避开枪托：和手型一起量好，记在 pose.pole 里 */
  pole(base, S, h, M) { return h.pole ? base.applyAxisAngle(V(...h.p).applyMatrix4(M).sub(S).normalize(), h.pole * RAD) : base }
  /* 够不到时肩膀跟着往前送：手离开了枪比肩膀动一动难看得多 */
  lean(vm, pose, M) {
    const A = vm.arms, R = vm.rig, q = A.quaternion.clone().invert()
    for (const [s, h] of [['L', pose.l], ['R', pose.r]]) {
      const S = R.arm[s], off = V(0, 0, h.shrug || 0), d = V(...h.p).applyMatrix4(M).sub(S.A.p0.clone().add(off).applyQuaternion(A.quaternion).add(A.position)), over = d.length() - (S.l1 + S.l2) * 0.975
      if (over > 0) off.add(d.normalize().multiplyScalar(over).applyQuaternion(q)); S.A.off = off
    }
  }
  /* 活动零件：在换弹、开火摆好的位置上覆盖，按 k 过渡 */
  parts(vm) {
    const P = vm.parts, J = vm.J, same = (o, b) => { if (o && b) { o.position.copy(b.position); o.quaternion.copy(b.quaternion); o.visible = b.visible } }
    for (const n in J) if (P[n]) { P[n].position.set(0, 0, 0); P[n].quaternion.identity(); if (J[n].on) same(P[n], P[PART[J[n].on]]) }
    if (J.crane) { for (const n of ['rims', 'rod', 'arm']) same(P[n], P.mag); if (P.arm) P.arm.visible = P.mag.quaternion.w < 0.9999 }
    for (const o of vm.rounds) if (o) o.visible = false
    if (!this.on || !this.clip) return
    const X = this.X, k = this.live ? 1 : glide(this.k), p = V(), q = Q(), s = V()
    const put = (o, m) => { if (!o || !m) return; m.decompose(p, q, s); o.position.lerp(p, k); o.quaternion.slerp(q, k) }
    for (const n of TRACKS) { if (n === 'rnd' || !X[n]) continue; put(P[n === 'rack' && !P.charge ? 'bolt' : PART[n] || n], X[n]) }
    if (X.brk) { put(P.mag, X.brk); if (!X.one) put(P.one, X.brk) }
    if (X.cyl) { put(P.arm, X.swing); P.arm.visible = this.fn.swing(this.t)[0] > 0.01; if (!X.rims) put(P.rims, X.cyl); put(P.rod, X.rims || X.cyl) }
    if (this.live && this.fn.whirl) { vm.rotor.a = this.fn.whirl(this.t)[0] * RAD; vm.rotor.turn(P[vm.L.whirl.part], vm.L.whirl, 0) }
    if (this.live && X.rnd && this.clip.see.some(([a, b]) => this.t >= a && this.t < b)) { const o = vm.round(this.clip.round || 0); X.rnd.decompose(o.position, o.quaternion, s); o.scale.setScalar(this.clip.size || 1); o.visible = true }
  }
}
