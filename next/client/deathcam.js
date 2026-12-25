/* 阵亡镜头：视线被打偏 → 退出身体看着自己倒下 → 飞到击杀者面前定格。顺序和节奏参考 CS:GO。 */
import * as THREE from 'three'
import { clamp } from '../core/math.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const ease = (t, a, b) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k) }
export const FREEZE = 1.15                                  // 从这一刻开始转向击杀者

export class DeathCam {
  /* dir：子弹飞行方向；head：是否被爆头 */
  start(cam, pel, killer, dir, head, world) {
    this.t = 0; this.lost = false; this.ka = null; this.world = world; this.from = cam.position.clone(); this.q0 = cam.quaternion.clone(); this.head = head
    // 被打的一瞬间视线朝子弹飞行方向甩一下
    const r = V(1, 0, 0).applyQuaternion(this.q0), f = V(0, 0, -1).applyQuaternion(this.q0)
    this.jerk = [clamp(-(dir[0] * f.x + dir[2] * f.z), -1, 1) * (head ? 0.55 : 0.22), clamp(dir[0] * r.x + dir[2] * r.z, -1, 1) * (head ? 0.4 : 0.2)]
    // 机位放在身体背对击杀者的一侧，正好顺着看过去；贴墙时换一个空旷的方向
    const back = killer ? Math.atan2(pel.x - killer.pos[0], pel.z - killer.pos[2]) : Math.atan2(-f.x, -f.z)
    let best = -1
    for (const o of [0.25, -0.25, 0.8, -0.8, 1.5, -1.5, 2.3, -2.3, Math.PI]) { const a = back + o, l = this._clear(pel, a) - Math.abs(o) * 0.12; if (l > best) { best = l; this.a = a } }
    this.len = 0.4; this.pos = this.from.clone(); this.at = this.from.clone().add(f)
  }
  _clear(p, a) { const d = V(Math.sin(a) * 2.3, 1.5, Math.cos(a) * 2.3), l = d.length(); d.divideScalar(l); return Math.min(l, this.world.raycast([p.x, p.y + 0.35, p.z], [d.x, d.y, d.z], l).t - 0.22) }
  /* 返回视野倍率 */
  update(dt, cam, body, killer) {
    const t = this.t += dt, pel = body.P.pel.p, chest = body.P.chest.p, k = ease(t, 0.07, 0.6)
    const l = Math.max(0.3, this._clear(pel, this.a)); this.len += (Math.min(l, 2.75) - this.len) * (1 - Math.exp(-dt * 9)); if (this.len > l) this.len = l
    const d = V(Math.sin(this.a) * 2.3, 1.5, Math.cos(this.a) * 2.3).normalize(), out = V(pel.x, pel.y + 0.35, pel.z).addScaledVector(d, this.len)
    this.pos.lerpVectors(this.from.clone().add(V(0, -0.12 * k, 0)), out, k)
    const front = V(0, 0, -1).applyQuaternion(this.q0).add(this.from), see = front.lerp(V((pel.x + chest.x) / 2, (pel.y + chest.y) / 2 - 0.45 * k, (pel.z + chest.z) / 2), k)
    let zoom = 1
    if (!killer?.alive) this.lost = true                    // 击杀者自己也倒下了，就留在原地看着
    if (!this.lost) {
      const z = ease(t, FREEZE, FREEZE + 0.34), eye = V(killer.pos[0], killer.pos[1] + 1.42 - killer.crouch * 0.45, killer.pos[2])
      if (z > 0) {
        // 站在击杀者斜前方约两米；中间有墙就靠近一点
        this.ka ??= Math.atan2(pel.x - eye.x, pel.z - eye.z) + 0.35
        const o = V(Math.sin(this.ka), 0.02, Math.cos(this.ka)), m = Math.max(0.8, Math.min(2.1, this.world.raycast([eye.x, eye.y, eye.z], [o.x, o.y, o.z], 2.4).t - 0.25))
        this.pos.lerp(eye.clone().addScaledVector(o, m), z); see.lerp(eye.clone().add(V(0, -0.12, 0)), z); zoom = 1 - 0.36 * z
      }
    }
    this.out = this.pos.distanceTo(body.P.head.p) > 0.5       // 离开头部之后才显示完整的身体
    cam.position.copy(this.pos); cam.up.set(0, 1, 0); cam.lookAt(see)
    const j = Math.sin(Math.min(1, t / 0.11) * Math.PI * 0.5) * Math.exp(-Math.max(0, t - 0.11) * 5) * (1 - k)
    cam.rotateX(this.jerk[0] * j); cam.rotateY(-this.jerk[1] * j); cam.rotateZ(this.jerk[1] * 0.7 * j + 0.05 * (1 - k) * Math.min(1, t * 8))
    return zoom
  }
}
