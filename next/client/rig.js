/* 骨骼解算：所有姿势都用“相对绑定姿势的模型空间旋转 D”描述，
 * 于是动画、IK、布娃娃可以混用，第一人称手臂和敌人共用同一套手型。 */
import * as THREE from 'three'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion()
const _m = new THREE.Matrix4(), _a = V(), _b = V(), _c = V(), _q = Q(), _q2 = Q(), _q3 = Q()
const FINGER = Object.fromEntries(['L', 'R'].map((s) => [s, [0, 1, 2, 3, 4].map((i) => [0, 1, 2].map((j) => `${s}Finger${i}${j || ''}`))]))
export const basisQuat = (x, y, out = Q()) => {      // x、y 近似正交，y 会被校正
  _a.copy(x).normalize(); _c.crossVectors(_a, y).normalize(); _b.crossVectors(_c, _a)
  return out.setFromRotationMatrix(_m.makeBasis(_a, _b, _c))
}
export const axisQuat = (x, y, z, a) => Q().setFromAxisAngle(V(x, y, z).normalize(), a)

export class Rig {
  constructor(root) {
    this.root = root
    root.updateMatrixWorld(true)
    this.bones = []; this.by = {}
    const inv = root.matrixWorld.clone().invert()
    root.traverse((o) => {
      if (!o.isBone || !/^Bip01_./.test(o.name)) return
      const name = o.name.replace(/^Bip01_?/, '').replace(/[_ ]/g, '') || 'Root'
      const m = inv.clone().multiply(o.matrixWorld), p0 = V(), q0 = Q(); m.decompose(p0, q0, _a)
      const b = { name, o, at: o.position.clone(), k: _a.x, p0, q0, D: Q(), p: p0.clone(), wq: q0.clone(), parent: this.bones.find((x) => x.o === o.parent) || null }
      this.bones.push(b); this.by[name] = b
    })
    this.hands = { R: this._hand('R'), L: this._hand('L') }
    this.arm = { R: this._limb('RUpperArm', 'RForearm', 'RHand'), L: this._limb('LUpperArm', 'LForearm', 'LHand') }
    this.leg = { R: this._limb('RThigh', 'RCalf', 'RFoot'), L: this._limb('LThigh', 'LCalf', 'LFoot') }
  }
  _hand(s) {
    const g = (n) => this.by[s + n].p0
    const f = g('Finger2').clone().sub(g('Hand')).normalize(), side = g('Finger1').clone().sub(g('Finger4')).normalize()
    const n = (s === 'R' ? V().crossVectors(side, f) : V().crossVectors(f, side)).normalize()
    return { f, n, q0i: basisQuat(f, n).invert(), flex: V().crossVectors(f, n).normalize(), side }
  }
  _limb(a, b, c) {
    const A = this.by[a], B = this.by[b], C = this.by[c], u = B.p0.clone().sub(A.p0), f = C.p0.clone().sub(B.p0)
    const n = V().crossVectors(u, f).normalize()
    return { A, B, C, l1: u.length(), l2: f.length(), u0i: basisQuat(u, n).invert(), f0i: basisQuat(f, n).invert() }
  }
  /* 从父到子推位置；名单外的骨骼跟随父骨骼 */
  setD(name, q) { this.by[name].D.copy(q); this.by[name].set = true }
  begin(rootPos) { for (const b of this.bones) b.set = false; this.rootPos = rootPos }
  fk() {
    for (const b of this.bones) {
      if (!b.parent) { b.p.copy(this.rootPos || b.p0); if (!b.set) b.D.identity(); continue }      // 骨盆
      if (!b.set) b.D.copy(b.parent.D)
      b.p.copy(b.p0).sub(b.parent.p0).applyQuaternion(b.parent.D).add(b.parent.p); if (b.off) b.p.add(b.off)
    }
  }
  /* 两段 IK：目标是末端关节位置，pole 是肘/膝该朝的方向 */
  ik(L, target, pole, bendSign = 1) {
    const S = L.A.p, d = V().subVectors(target, S), len = Math.min(d.length(), (L.l1 + L.l2) * 0.999)
    d.normalize()
    const cos = (L.l1 * L.l1 + len * len - L.l2 * L.l2) / (2 * L.l1 * len), ang = Math.acos(Math.max(-1, Math.min(1, cos)))
    const side = V().copy(pole).addScaledVector(d, -pole.dot(d)).normalize()
    const E = V().copy(S).addScaledVector(d, Math.cos(ang) * L.l1).addScaledVector(side, Math.sin(ang) * L.l1)
    const H = V().copy(S).addScaledVector(d, len)
    const u = V().subVectors(E, S), f = V().subVectors(H, E), n = V().crossVectors(u, f).normalize()
    this.setD(L.A.name, basisQuat(u, n).multiply(L.u0i)); this.setD(L.B.name, basisQuat(f, n).multiply(L.f0i))
    L.dir = f.normalize()
    return { E, H }
  }
  /* 手：腕点、手指方向、掌心法线、弯曲度 */
  /* to：模型坐标里的另一个手型，k 是过渡到它的比例（转动走最短的弧，不会中途翻腕） */
  hand(s, pose, M, pole, to, k = 0) {
    const h = this.hands[s], L = this.arm[s]
    const p = V(...pose.p).applyMatrix4(M), rot = Q().setFromRotationMatrix(M)
    const D = basisQuat(V(...pose.f), V(...pose.n)).premultiply(rot).multiply(h.q0i)
    if (to && k > 0) { p.lerp(V(...to.p), k); D.slerp(basisQuat(V(...to.f), V(...to.n)).multiply(h.q0i), k); pose = mixPose(pose, to, k) }
    this.ik(L, p, pole)
    // 前臂分担一部分手腕扭转，避免袖口拧成麻花（取最短的方向，否则会多拧一圈）
    const B = L.B, dq = _q.copy(D).multiply(_q2.copy(B.D).invert()), ax = L.dir, w = dq.x * ax.x + dq.y * ax.y + dq.z * ax.z
    B.D.premultiply(_q2.setFromAxisAngle(ax, 2 * Math.atan2(w * Math.sign(dq.w || 1), Math.abs(dq.w)) * 0.45))
    this.setD(L.C.name, D)
    const curl = (i, a, spread = 0) => {
      let t = 0
      for (let j = 0; j < 3; j++) {
        t += a[j]
        this.setD(FINGER[s][i][j], _q.copy(D).multiply(_q2.setFromAxisAngle(h.n, spread * (s === 'R' ? 1 : -1))).multiply(_q3.setFromAxisAngle(h.flex, t)))
      }
    }
    pose.fingers.forEach((a, i) => curl(i + 1, a, pose.spread?.[i] || 0))
    const [tx, tn, ts, t2] = pose.thumb                                          // 拇指：弯曲、内收、转体、末节
    const base = Q().copy(D).multiply(Q().setFromAxisAngle(h.n, tn * (s === 'R' ? 1 : -1))).multiply(Q().setFromAxisAngle(h.flex, tx)).multiply(Q().setFromAxisAngle(h.f, ts * (s === 'R' ? 1 : -1)))
    this.setD(s + 'Finger0', base)
    const bend = Q().setFromAxisAngle(h.n, -t2 * (s === 'R' ? 1 : -1))
    this.setD(s + 'Finger01', Q().copy(base).multiply(bend)); this.setD(s + 'Finger02', Q().copy(base).multiply(bend).multiply(bend))
  }
  /* 食指指尖相对腕点的位置（手型自己的坐标）：伸手去按、去捏某一点时，倒推手腕该在哪 */
  tip(s, pose) {
    const h = this.hands[s], D = basisQuat(V(...pose.f), V(...pose.n)).multiply(h.q0i), g = (n) => this.by[s + n].p0, at = g('Finger1').clone().sub(g('Hand')).applyQuaternion(D), a = pose.fingers[0]; let t = 0, seg = V()
    for (let j = 0; j < 3; j++) { t += a[j]; const q = Q().copy(D).multiply(Q().setFromAxisAngle(h.flex, t)); seg = j < 2 ? g('Finger1' + (j + 1)).clone().sub(g('Finger1' + (j || ''))) : h.f.clone().multiplyScalar(0.024); at.add(seg.applyQuaternion(q)) }
    return at
  }
  /* 把手型挪到食指指尖正好碰到 at 的地方 */
  poke(s, pose, at) { return { ...pose, p: V(at.x, at.y, at.z).sub(this.tip(s, pose)).toArray() } }
  /* 这只手现在的样子（模型坐标），用来从当前动作过渡到别的手型 */
  held(s, pose) { const b = this.by[s + 'Hand'], h = this.hands[s]; return { ...pose, p: b.p.toArray(), f: h.f.clone().applyQuaternion(b.D).toArray(), n: h.n.clone().applyQuaternion(b.D).toArray() } }
  write() {
    this.fk()
    for (const b of this.bones) {
      b.wq.copy(b.D).multiply(b.q0)
      if (!b.parent) { b.o.quaternion.copy(b.wq); b.o.position.copy(b.p); continue }
      b.o.quaternion.copy(_q.copy(b.parent.wq).invert()).multiply(b.wq)
      if (b.off) b.o.position.copy(b.off).applyQuaternion(_q).divideScalar(b.parent.k).add(b.at); else if (b.off === null) b.o.position.copy(b.at)      // 肩膀往前送
    }
  }
}

/* 步枪上的手型（步枪本地坐标：-Z 枪口，+Y 上，+X 右） */
export const POSES = {
  grip: { p: [0.030, -0.066, 0.150], f: [-0.10, -0.30, -1], n: [-1, 0.05, 0.12], fingers: [[0.32, 0.70, 0.40], [0.95, 1.25, 0.7], [1.0, 1.3, 0.75], [1.05, 1.3, 0.8]], spread: [0.02, 0, 0, 0], thumb: [0.35, 0.15, 0.5, 0.35] },
  support: { p: [-0.038, -0.092, -0.135], f: [0.42, 0.18, -0.9], n: [0.72, 0.66, 0.2], fingers: [[0.5, 0.75, 0.45], [0.6, 0.8, 0.5], [0.68, 0.85, 0.5], [0.75, 0.9, 0.5]], thumb: [0.1, 0.25, 0.3, 0.1] },
  cup: { p: [-0.052, -0.092, 0.118], f: [0.50, -0.06, -0.86], n: [0.80, 0.12, 0.58], fingers: [[0.55, 0.95, 0.5], [0.62, 1.0, 0.55], [0.68, 1.0, 0.55], [0.72, 1.0, 0.6]], thumb: [0.15, 0.1, 0.3, 0.1] },
  vgrip: { p: [-0.034, -0.075, -0.06], f: [0.12, -0.22, -0.97], n: [0.97, 0.05, 0.16], fingers: [[0.75, 1.1, 0.6], [0.85, 1.2, 0.7], [0.92, 1.25, 0.7], [1.0, 1.25, 0.75]], thumb: [0.4, 0.2, -0.3, 0.3] },
  knob: { p: [0.115, -0.03, 0.155], f: [-0.62, 0.0, -0.78], n: [-0.55, -0.72, 0.42], fingers: [[0.5, 0.9, 0.5], [0.6, 1.0, 0.6], [0.8, 1.1, 0.6], [0.9, 1.1, 0.6]], spread: [0, 0, 0, 0], thumb: [0.3, 0.2, 0.3, 0.3] },
  hook: { p: [0.100, 0.005, 0.013], f: [-0.34, 0.04, -0.94], n: [-0.93, -0.22, 0.30], fingers: [[0.30, 0.75, 0.55], [0.38, 0.85, 0.6], [0.75, 1.1, 0.7], [0.9, 1.15, 0.75]], thumb: [0.75, -0.15, 0.3, 0.6] },
  load: { p: [0, -0.12, 0.10], f: [0.10, 0.38, -0.92], n: [0.30, 0.86, 0.40], fingers: [[0.55, 0.7, 0.35], [0.62, 0.8, 0.4], [0.85, 1.0, 0.5], [1.0, 1.1, 0.6]], thumb: [0.55, 0.40, 0.3, 0.15] },
  push: { p: [-0.10, -0.03, 0.055], f: [0.30, 0.10, -0.95], n: [0.94, -0.05, 0.30], fingers: [[0.35, 0.6, 0.4], [0.42, 0.7, 0.4], [0.5, 0.8, 0.45], [0.6, 0.85, 0.5]], thumb: [0.2, 0.2, 0.3, 0.2] },
  feed: { p: [-0.045, -0.02, 0.115], f: [0.05, 0.10, -0.99], n: [0.55, -0.80, 0.05], fingers: [[0.62, 0.62, 0.3], [0.66, 0.66, 0.3], [0.75, 0.75, 0.4], [0.95, 1.0, 0.55]], thumb: [0.75, 0.35, 0.3, 0.1] },
  shell: { p: [-0.04, -0.17, 0.10], f: [0.22, 0.62, -0.75], n: [0.72, 0.42, 0.55], fingers: [[0.55, 0.7, 0.35], [0.65, 0.8, 0.4], [0.8, 1.0, 0.5], [0.9, 1.1, 0.6]], thumb: [0.5, 0.45, 0.3, 0.2] },
  rack: { p: [-0.03, 0.05, 0.12], f: [0.46, -0.42, -0.78], n: [0.30, -0.80, 0.52], fingers: [[0.55, 1.05, 0.55], [0.65, 1.15, 0.6], [0.85, 1.2, 0.7], [0.95, 1.2, 0.7]], thumb: [0.35, 0.45, 0.2, 0.35] },
  mag: { p: [-0.045, -0.235, 0.03], f: [0.35, 0.35, -0.85], n: [0.9, 0.2, 0.4], fingers: [[0.6, 0.9, 0.5], [0.65, 0.95, 0.5], [0.7, 0.95, 0.5], [0.75, 0.95, 0.5]], thumb: [0.2, 0.3, 0.3, 0.2] },
}
/* 左手托着炸弹的左侧 */
POSES.carry = { p: [-0.158, -0.050, 0.105], f: [0.22, 0.10, -0.97], n: [0.72, 0.68, 0.10], fingers: [[0.35, 0.55, 0.35], [0.42, 0.62, 0.4], [0.5, 0.7, 0.4], [0.55, 0.75, 0.45]], thumb: [0.15, 0.35, 0.35, 0.15] }
/* 空手的姿势：冲刺时摆动的拳头、攀爬时撑在边沿上的手掌（手指张开） */
POSES.fist = { p: [0, 0, 0], f: [0.25, 0.35, -0.9], n: [0.95, -0.1, 0.2], fingers: [[0.9, 1.2, 0.7], [1.0, 1.25, 0.75], [1.05, 1.3, 0.8], [1.1, 1.3, 0.85]], thumb: [0.55, 0.35, 0.4, 0.5] }
POSES.palm = { p: [0, 0, 0], f: [0.18, 0.12, -0.97], n: [0, -1, -0.12], fingers: [[0.12, 0.28, 0.2], [0.14, 0.30, 0.2], [0.18, 0.32, 0.22], [0.22, 0.34, 0.25]], spread: [0.16, 0.04, -0.07, -0.18], thumb: [0.1, -0.35, 0.2, 0.1] }
/* 握刀：刀柄斜着穿过手掌，拇指压在护手后面；松开是抛刀时张着的手；guard 是空着的左手，半握着护在身前 */
POSES.saber = { p: [0.024, 0.034, 0.120], f: [-0.10, -0.62, -0.78], n: [-0.97, -0.10, 0.20], fingers: [[0.95, 1.15, 0.6], [1.05, 1.25, 0.7], [1.1, 1.3, 0.75], [1.1, 1.3, 0.8]], spread: [0.02, 0, 0, 0], thumb: [0.85, 0.80, 1.2, 0.55] }
POSES.loose = { ...POSES.saber, fingers: [[0.35, 0.45, 0.3], [0.42, 0.5, 0.3], [0.5, 0.55, 0.35], [0.55, 0.6, 0.4]], spread: [0.10, 0.03, -0.05, -0.12], thumb: [0.55, 0.0, 0.8, 0.2] }
POSES.guard = { p: [0, 0, 0], f: [0.42, 0.50, -0.76], n: [0.72, -0.62, 0.05], fingers: [[0.55, 0.75, 0.45], [0.65, 0.85, 0.5], [0.75, 0.95, 0.55], [0.85, 1.0, 0.6]], spread: [0.06, 0.02, -0.03, -0.06], thumb: [0.35, 0.10, 0.4, 0.3] }
/* 某把枪的支撑手 */
export const supportPose = (L) => ({ ...POSES[L.sup.kind || 'support'], ...(L.sup.p ? { p: L.sup.p } : {}) })
export function mixPose(a, b, t) {
  const l = (x, y) => x.map((v, i) => Array.isArray(v) ? l(v, y[i]) : v + (y[i] - v) * t)
  return { p: l(a.p, b.p), f: l(a.f, b.f), n: l(a.n, b.n), fingers: l(a.fingers, b.fingers), thumb: l(a.thumb, b.thumb), spread: l(a.spread || NO, b.spread || NO), pole: (a.pole || 0) + ((b.pole || 0) - (a.pole || 0)) * t, shrug: (a.shrug || 0) + ((b.shrug || 0) - (a.shrug || 0)) * t }
}
const NO = [0, 0, 0, 0]
/* 从一个手型走到另一个，中途向外绕开（out 是枪本地坐标的最大偏移），手指顺势张开，不从枪身里穿过去 */
export function arcPose(a, b, t, out) {
  const m = mixPose(a, b, t), k = Math.sin(t * Math.PI); if (t <= 0 || t >= 1) return m
  m.p = m.p.map((x, i) => x + out[i] * k); m.fingers = m.fingers.map((f) => f.map((x) => x * (1 - 0.55 * k))); return m
}
