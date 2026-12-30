/* 阵亡镜头，死斗和普通模式共用：
 * 视线被子弹打偏 → 退出身体，从旁边看着自己倒下 → 镜头飞过去，从击杀者身侧绕到他脑后，再推进他的眼睛里 → 接着就是他的第一视角。
 * 全程一条连续的路线，没有切换。击杀者中途也倒下了，就留在原地慢慢退开。 */
import * as THREE from 'three'
import { clamp, wrap } from '../core/math.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0)
const ease = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k) }
export const LEAVE = 1.0, FLY = 1.0, INSIDE = LEAVE + FLY                                  // 什么时候离开自己，飞多久，什么时候到
const FAR = 3.2, NEAR = 1.15

export class DeathCam {
  /* body：尸体；killer：击杀者，没有就是 null；dir：子弹飞行方向；head：是否被爆头 */
  start(cam, body, killer, dir, head, world, crowd = []) {
    Object.assign(this, { t: 0, lost: false, u: 0, dark: 0, world, crowd, body, head, killer: killer?.id ?? null, from: cam.position.clone(), q0: cam.quaternion.clone(), side: 0, arc: undefined, gap: undefined, w0: undefined, hid: 0, exit: null })
    // 被打的一瞬间视线朝子弹飞行方向甩一下
    const r = V(1, 0, 0).applyQuaternion(this.q0), f = V(0, 0, -1).applyQuaternion(this.q0), pel = body.P.pel.p
    this.jerk = [clamp(-(dir[0] * f.x + dir[2] * f.z), -1, 1) * (head ? 0.68 : 0.36), clamp(dir[0] * r.x + dir[2] * r.z, -1, 1) * (head ? 0.5 : 0.32)]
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
    for (const up of [0.42, 0.62, 0.95, 1.3]) for (const o of [0.3, -0.3, 0.9, -0.9, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
      const a = this.back + o, d = V(Math.sin(a) * Math.cos(up), Math.sin(up), Math.cos(a) * Math.cos(up)), l = this._free(p, p.clone().addScaledVector(d, FAR)); if (l < NEAR) continue
      const to = p.clone().addScaledVector(d, l), way = this._free(this.from, to, 0.12) >= this.from.distanceTo(to) - 0.05, s = (l + this._free(p, p.clone().addScaledVector(d, FAR), 0.75)) / 2 - Math.abs(o) * 0.22 - Math.abs(up - 0.5) * 2.2 - (way ? 0 : 2.5) - (this.crowd.some((q) => Math.hypot(q.pos[0] - to.x, q.pos[2] - to.z) < 1.3 && to.y < q.pos[1] + 2.4) ? 2 : 0); if (s > score) { score = s; best = d.clone() }
    }
    return best || V().subVectors(this.from, p).setY(Math.max(1.35, this.from.y - p.y)).normalize()
  }
  /* 每帧一次。cam 进来时已经摆在击杀者的第一视角上（没有击杀者时不用管）。
   * mate：击杀者现在的状态和他的尸体；返回视野倍率 */
  update(dt, cam, { alive, corpse } = {}) {
    const t = this.t += dt, B = this.body, pel = B.P.pel.p, chest = B.P.chest.p, k = ease(t, 0.06, 0.75), eye = cam.position.clone(), rot = V().setFromEuler(cam.rotation.clone().reorder('YXZ'))
    // 1) 看着自己倒下：机位平滑跟着身体走，中间有墙就靠近一点
    const mid = V((pel.x + chest.x) / 2, (pel.y + chest.y) / 2, (pel.z + chest.z) / 2), a = mid.clone(); a.y += 0.25; const l = Math.max(NEAR, Math.min(FAR, this._free(a, a.clone().addScaledVector(this.spot, FAR)))); this.len = this.len === undefined || t < 0.02 ? l : this.len + (l - this.len) * (1 - Math.exp(-dt * 6))
    const want = a.addScaledVector(this.spot, this.len), pos = this.from.clone().add(V(0, 0.10 * Math.sin(k * Math.PI), 0)).lerp(want, k), see = this._turn(pos, want, mid.setY(mid.y + 0.05), ease(t, 0.03, 0.75)); let zoom = 1
    this.out = pos.distanceTo(B.P.head.p) > 0.55; this.dark = 0
    if (!alive && this.killer !== null && !this.lost) { this.lost = true; if (this.u > 0) this.exit = { p: this.last.clone(), q: this.lastQ.clone(), t: 0, corpse } }
    if (this.exit) return this._leave(dt, cam)
    if (this.lost || this.killer === null || t < LEAVE) { this._look(cam, pos, see); if (t >= LEAVE) cam.position.y += 0.05 * ease(t, LEAVE, LEAVE + 2) } else this._fly(cam, pos, see, eye, rot, (t - LEAVE) / FLY)
    zoom = 1 - 0.10 * Math.sin(clamp(this.u, 0, 1) * Math.PI)
    const j = Math.sin(Math.min(1, t / 0.11) * Math.PI * 0.5) * Math.exp(-Math.max(0, t - 0.11) * 5) * (1 - k); if (j > 0.001 || k < 1) { cam.rotateX(this.jerk[0] * j); cam.rotateY(-this.jerk[1] * j); cam.rotateZ(this.jerk[1] * 0.7 * j + 0.05 * (1 - k) * Math.min(1, t * 8)) }
    this.last = cam.position.clone(); this.lastQ = cam.quaternion.clone(); return zoom
  }
  /* 视线从中弹时的方向匀匀地转到自己身上：按角度转，不会在最后一下猛地甩过去 */
  _turn(pos, want, to, k) {
    const d = V().subVectors(to, want), f = this.f0, y0 = Math.atan2(f.x, f.z), p0 = Math.asin(clamp(f.y, -1, 1)), y1 = Math.atan2(d.x, d.z), p1 = Math.atan2(d.y, Math.hypot(d.x, d.z)); let w = wrap(y1 - y0); if (this.w0 !== undefined) w += Math.round((this.w0 - w) / (2 * Math.PI)) * 2 * Math.PI; this.w0 = w
    const y = y0 + w * k, p = p0 + (p1 - p0) * k; return V(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)).multiplyScalar(Math.max(1, d.length())).add(pos)
  }
  _look(cam, pos, see) { cam.position.copy(pos); cam.up.copy(UP); cam.lookAt(see); cam.rotation.reorder('YXZ') }
  /* 2) 飞向击杀者。eye 是他的眼睛，rot 是他的视线。
   * 机位用「离他多远、在他哪个方位」来算：先拉近，再匀匀地绕半圈到他脑后，最后推进眼睛。镜头一直看着他，所以到了脑后，视线自然就和他一致 */
  _fly(cam, pos, see, eye, rot, x) {
    const u = this.u = clamp(x, 0, 1); if (u >= 1) { cam.position.copy(eye); return }                    // 到了：镜头就是他的眼睛
    const TAU = 2 * Math.PI, back = rot.y, at = (a, r) => V(eye.x + Math.sin(a) * r, eye.y + 0.08, eye.z + Math.cos(a) * r)                    // 方位 a：0 是正南；在他脑后时正好等于他的朝向角
    const room = (a) => this._free(eye, at(a, 1.35), 0.14), start = !this.arc
    if (start) {
      this.blind = this._free(pos, eye, 0.05) < pos.distanceTo(eye) - 0.7; this.via = this.blind && this._free(this.from, eye, 0.05) >= this.from.distanceTo(eye) - 0.7
      this._look(cam, pos, see); this.see0 = [cam.rotation.y, cam.rotation.x]
    }
    const base = this.via ? pos.lerp(V(this.from.x, this.from.y + 0.15, this.from.z), ease(u, 0, 0.3)) : pos, dx = base.x - eye.x, dz = base.z - eye.z, D = Math.hypot(dx, dz), a0 = Math.atan2(dx, dz)
    if (start) {                                                                                         // 往哪边绕：哪边空就走哪边，差不多就走近的
      const d = wrap(back - a0), sum = (s) => { let n = 0; for (let i = 1; i < 6; i++) n += room(a0 + s * Math.abs(wrap(back - a0) * s < 0 ? TAU - Math.abs(d) : d) * i / 6); return n - Math.abs(wrap(back - a0) * s < 0 ? TAU - Math.abs(d) : d) * 0.9 }
      this.side = sum(1) > sum(-1) ? 1 : -1; this.arc = wrap(back - a0); if (Math.sign(this.arc) !== this.side && Math.abs(this.arc) > 0.05) this.arc += this.side * TAU
    }
    let arc = wrap(back - a0); arc += Math.round((this.arc - arc) / TAU) * TAU; this.arc = arc            // 他转身时接着算，不会忽然改道
    const a = a0 + arc * ease(u, 0.2, 0.98), far = D + (1.15 - D) * ease(u, 0, 0.6), free = room(a); this.gap = this.gap === undefined ? free : this.gap + (free - this.gap) * 0.25
    const r = (far + (Math.min(far, this.gap) - far) * ease(u, 0.2, 0.6)) * (1 - ease(u, 0.66, 1)), h = (base.y - eye.y) * (1 - ease(u, 0, 0.5)) + 0.1 * Math.sin(clamp((u - 0.2) / 0.8, 0, 1) * Math.PI)
    cam.position.set(eye.x + Math.sin(a) * r, eye.y + h, eye.z + Math.cos(a) * r); const k = ease(u, 0, 0.4), tilt = ease(u, 0.45, 0.95), down = Math.atan2(-h - 0.05, Math.max(0.5, r))
    cam.rotation.set((this.see0[1] + (down - this.see0[1]) * k) * (1 - tilt) + rot.x * tilt, a + wrap(this.see0[0] - a) * (1 - k), 0, 'YXZ')
    // 中间隔着墙：穿过去的那一段压暗
    const c = cam.position, wall = r > 0.5 && this._free(eye, c.clone().lerp(eye, 0.02), 0.02) < c.distanceTo(eye) * 0.98 - 0.1; this.hid += ((wall ? 1 : 0) - this.hid) * 0.3
    this.dark = Math.max(this.hid, this.blind && !this.via ? Math.sin(clamp((u - 0.08) / 0.6, 0, 1) * Math.PI) : 0)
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
