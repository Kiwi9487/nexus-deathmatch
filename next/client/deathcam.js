/* 阵亡镜头，死斗和普通模式共用：
 * 视线被子弹打偏 → 退出身体，从旁边看着自己倒下 → 镜头飞过去，从击杀者身侧绕到他脑后，再推进他的眼睛里 → 接着就是他的第一视角。
 * 全程一条连续的路线，没有切换。击杀者中途也倒下了，就留在原地慢慢退开。 */
import * as THREE from 'three'
import { clamp, wrap } from '../core/math.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0)
const ease = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k) }
export const LEAVE = 1.05, FLY = 0.8, INSIDE = LEAVE + FLY                                  // 什么时候离开自己，飞多久，什么时候到
const FAR = 2.9, NEAR = 1.15

export class DeathCam {
  /* body：尸体；killer：击杀者，没有就是 null；dir：子弹飞行方向；head：是否被爆头 */
  start(cam, body, killer, dir, head, world) {
    Object.assign(this, { t: 0, lost: false, u: 0, dark: 0, world, body, head, killer: killer?.id ?? null, from: cam.position.clone(), q0: cam.quaternion.clone(), side: 0, path: null, turn: 0, exit: null })
    // 被打的一瞬间视线朝子弹飞行方向甩一下
    const r = V(1, 0, 0).applyQuaternion(this.q0), f = V(0, 0, -1).applyQuaternion(this.q0), pel = body.P.pel.p
    this.jerk = [clamp(-(dir[0] * f.x + dir[2] * f.z), -1, 1) * (head ? 0.55 : 0.22), clamp(dir[0] * r.x + dir[2] * r.z, -1, 1) * (head ? 0.4 : 0.2)]
    this.back = killer ? Math.atan2(pel.x - killer.pos[0], pel.z - killer.pos[2]) : Math.atan2(-f.x, -f.z)
    this.f0 = f; this.pos = this.from.clone(); this.see = this.from.clone().add(f); this.spot = this._spot(pel.clone().addScaledVector(V(dir[0], 0, dir[2]), 0.5).setY(this.world.groundAt(pel.x, pel.z, pel.y, 0.1) + 0.3)); this.out = false
  }
  /* 从 a 往 b 看，几米内会碰到东西；四周留一点余量，机位不会贴在墙里 */
  _free(a, b, pad = 0.2) {
    const d = V().subVectors(b, a), l = d.length(); if (l < 1e-3) return 0; d.divideScalar(l); const x = V().crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : UP).normalize(), y = V().crossVectors(x, d); let t = l
    for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const o = a.clone().addScaledVector(x, i * pad * 0.6).addScaledVector(y, j * pad * 0.6); t = Math.min(t, this.world.raycast([o.x, o.y, o.z], [d.x, d.y, d.z], l + pad).t - pad) }
    return Math.max(0, t)
  }
  /* 倒下以后看哪儿最清楚：不同方位和高度都试一遍，取离得开、又不用大转弯的。实在没地方就留在自己头部的高度往下看，那里一定是空的 */
  _spot(p) {
    let best = null, score = -Infinity
    for (const up of [0.62, 0.95, 1.3]) for (const o of [0.3, -0.3, 0.9, -0.9, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
      const a = this.back + o, d = V(Math.sin(a) * Math.cos(up), Math.sin(up), Math.cos(a) * Math.cos(up)), l = this._free(p, p.clone().addScaledVector(d, FAR)); if (l < NEAR) continue
      const to = p.clone().addScaledVector(d, l), way = this._free(this.from, to, 0.12) >= this.from.distanceTo(to) - 0.05, s = l - Math.abs(o) * 0.22 - (up - 0.62) * 0.9 - (way ? 0 : 2.5); if (s > score) { score = s; best = d.clone() }
    }
    return best || V().subVectors(this.from, p).setY(Math.max(1.35, this.from.y - p.y)).normalize()
  }
  /* 每帧一次。cam 进来时已经摆在击杀者的第一视角上（没有击杀者时不用管）。
   * mate：击杀者现在的状态和他的尸体；返回视野倍率 */
  update(dt, cam, { alive, corpse } = {}) {
    const t = this.t += dt, B = this.body, pel = B.P.pel.p, chest = B.P.chest.p, k = ease(t, 0.06, 0.75), eye = cam.position.clone(), rot = V().setFromEuler(cam.rotation.clone().reorder('YXZ'))
    // 1) 看着自己倒下：机位平滑跟着身体走，中间有墙就靠近一点
    const mid = V((pel.x + chest.x) / 2, (pel.y + chest.y) / 2, (pel.z + chest.z) / 2), a = mid.clone(); a.y += 0.25; const l = Math.max(NEAR, Math.min(FAR, this._free(a, a.clone().addScaledVector(this.spot, FAR)))); this.len = this.len === undefined || t < 0.02 ? l : this.len + (l - this.len) * (1 - Math.exp(-dt * 6))
    const want = a.addScaledVector(this.spot, this.len), pos = this.from.clone().add(V(0, 0.10 * Math.sin(k * Math.PI), 0)).lerp(want, k), see = this.f0.clone().add(this.from).lerp(mid.setY(mid.y + 0.05), ease(t, 0.04, 0.55)); let zoom = 1
    this.out = pos.distanceTo(B.P.head.p) > 0.55; this.dark = 0
    if (!alive && this.killer !== null && !this.lost) { this.lost = true; if (this.u > 0) this.exit = { p: this.last.clone(), q: this.lastQ.clone(), t: 0, corpse } }
    if (this.exit) return this._leave(dt, cam)
    if (this.lost || this.killer === null || t < LEAVE) { this._look(cam, pos, see); if (t >= LEAVE) cam.position.y += 0.05 * ease(t, LEAVE, LEAVE + 2) } else this._fly(cam, pos, see, eye, rot, (t - LEAVE) / FLY)
    zoom = 1 - 0.10 * Math.sin(clamp(this.u, 0, 1) * Math.PI)
    const j = Math.sin(Math.min(1, t / 0.11) * Math.PI * 0.5) * Math.exp(-Math.max(0, t - 0.11) * 5) * (1 - k); if (j > 0.001 || k < 1) { cam.rotateX(this.jerk[0] * j); cam.rotateY(-this.jerk[1] * j); cam.rotateZ(this.jerk[1] * 0.7 * j + 0.05 * (1 - k) * Math.min(1, t * 8)) }
    this.last = cam.position.clone(); this.lastQ = cam.quaternion.clone(); return zoom
  }
  _look(cam, pos, see) { cam.position.copy(pos); cam.up.copy(UP); cam.lookAt(see); cam.rotation.reorder('YXZ') }
  /* 2) 飞向击杀者。eye 是他的眼睛，rot 是他的视线 */
  _fly(cam, pos, see, eye, rot, x) {
    const u = this.u = clamp(x, 0, 1); if (u >= 1) { cam.position.copy(eye); return }                    // 到了：镜头就是他的眼睛
    const f = V(-Math.sin(rot.y), 0, -Math.cos(rot.y)), r = V(Math.cos(rot.y), 0, -Math.sin(rot.y))
    if (!this.side) {                                                                                    // 从哪边绕：本来就在哪边、哪边空就走哪边
      const d = V().subVectors(pos, eye), s = Math.sign(d.dot(r)) || 1, room = (q) => this._free(eye, eye.clone().addScaledVector(r, q * 0.85).addScaledVector(f, 0.2), 0.15); this.side = room(s) > 0.5 || room(s) >= room(-s) ? s : -s
      this.blind = this._free(pos, eye, 0.05) < pos.distanceTo(eye) - 0.7; this.via = this.blind && this._free(this.from, eye, 0.05) >= this.from.distanceTo(eye) - 0.7 ? this.from.clone().setY(this.from.y + 0.15) : null
      cam.up.copy(UP); cam.position.copy(pos); cam.lookAt(eye); cam.rotation.reorder('YXZ')
    }
    const s = this.side, near = (v) => { const l = this._free(eye, v, 0.12), d = V().subVectors(v, eye), n = d.length(); return eye.clone().addScaledVector(d, Math.min(1, l / n)) }
    const P1 = near(eye.clone().addScaledVector(r, s * 0.62).addScaledVector(f, 0.35).add(V(0, 0.10, 0))), P2 = near(eye.clone().addScaledVector(f, -0.55).addScaledVector(r, s * 0.26).add(V(0, 0.09, 0)))
    // 前七成时间到他身侧，然后绕到脑后，再推进眼睛
    const w = u * u * (3 - 2 * u), A = 0.66, pts = this.via ? [pos, this.via, P1, P2, eye] : [pos, P1, P2, eye], at = this.via ? [0, 0.22, A, 0.84, 1] : [0, A, 0.84, 1]; let i = 0; while (i < at.length - 2 && w > at[i + 1]) i++
    const g = (w - at[i]) / (at[i + 1] - at[i]), m = (n) => (n <= 0 || n >= pts.length - 1 ? V() : V().subVectors(pts[n + 1], pts[n - 1]).divideScalar(at[n + 1] - at[n - 1])), h = at[i + 1] - at[i], lim = (v, d) => { const n = v.length(), q = d * 2.2; return n > q ? v.multiplyScalar(q / n) : v }, seg = pts[i].distanceTo(pts[i + 1])
    const m0 = lim(m(i).multiplyScalar(h), seg), m1 = lim(m(i + 1).multiplyScalar(h), seg), g2 = g * g, g3 = g2 * g, p = V().addScaledVector(pts[i], 2 * g3 - 3 * g2 + 1).addScaledVector(m0, g3 - 2 * g2 + g).addScaledVector(pts[i + 1], -2 * g3 + 3 * g2).addScaledVector(m1, g3 - g2)
    // 视线：先从自己身上抬起来看向击杀者，经过他身边时顺着他的方向转过去；左右只往一个方向转，不会翻跟头
    const look = eye.clone().add(V(0, -0.08, 0)); this._look(cam, p, see.clone().lerp(look, ease(u, 0, 0.32))); const y0 = cam.rotation.y, x0 = cam.rotation.x, d = wrap(rot.y - y0), way = Math.abs(d) > 1.9 ? (Math.sign(d) === s ? d : d + s * 2 * Math.PI) : d, q = ease(u, 0.42, 0.97)
    if (this.y1 === undefined || q === 0) this.y1 = y0; if (q > 0) { this.turn ||= Math.abs(way) > 1.9 ? s : Math.sign(way) || s; let e = wrap(rot.y - this.y1); if (Math.abs(e) > 1.9 && Math.sign(e) !== this.turn) e += this.turn * 2 * Math.PI; cam.rotation.set(x0 + (rot.x - x0) * q, this.y1 + e * q, 0, 'YXZ') }
    this.dark = this.blind && !this.via ? Math.sin(clamp((u - 0.08) / 0.6, 0, 1) * Math.PI) : 0                                    // 中间隔着墙：穿过去的那一段压暗
  }
  /* 3) 看着看着击杀者也倒了：从他的位置往后上方退开 */
  _leave(dt, cam) {
    const e = this.exit; e.t += dt; const k = ease(e.t, 0, 0.9), c = e.corpse?.P ? e.corpse.P.chest.p : null, f = V(0, 0, -1).applyQuaternion(e.q).setY(0).normalize(), to = e.p.clone().addScaledVector(f, -1.3).add(V(0, 0.35, 0)), l = this._free(e.p, to)
    cam.position.copy(e.p).addScaledVector(V().subVectors(to, e.p).normalize(), l * k); cam.quaternion.copy(e.q); if (c) { const q = cam.quaternion.clone(); cam.up.copy(UP); cam.lookAt(c); cam.quaternion.copy(q.slerp(cam.quaternion.clone(), k)) } cam.rotation.reorder('YXZ'); this.u = 0; return 1
  }
  /* 已经在他脑袋里了：这时才藏起他的身体、换成第一人称的枪 */
  /* 普通模式里阵亡镜头一共放多久，再转到队友 */
  get stay() { return this.exit ? this.t + (this.exit.t > 1.3 ? -1 : 9) : this.lost || this.killer === null ? 3 : INSIDE + 2 }
  get inside() { return this.u > 0.86 && !this.exit }
}
