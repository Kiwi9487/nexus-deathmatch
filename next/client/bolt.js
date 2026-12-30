/* 拉栓：栓柄先往上抬，再往后拉到底抛壳，推回去，压下锁死。开火后的上膛和检视可以共用。
 * 栓柄转动的轴心 boltC、柄球的位置 ball 写在 inspect-clips.js，手握柄球的微调在 inspect-fit.js，两边是同一份。 */
import * as THREE from 'three'
import { CLIPS, HANDS } from './inspect-clips.js'
import { FIT } from './inspect-fit.js'
import { clamp } from '../core/math.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), RAD = Math.PI / 180, Z = V(0, 0, 1)
const go = (x, a, b) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u) }
const snap = (x, a, b) => { const u = clamp((x - a) / (b - a), 0, 1); return 1 - (1 - u) ** 2.4 }      // 一把拉到底：起手猛，到头撞停
/* 抬柄的角度；拉、推各在整个动作的哪一段 */
export const LIFT = 62, BEAT = { up: [0, 0.17], pull: [0.16, 0.42], push: [0.56, 0.82], down: [0.81, 1] }

/* u 从 0 到 1 是一整套动作。返回 turn、c：枪机绕 c 转多少；z：往后拉了多少（米）；ball：柄球此刻在枪身坐标里的位置；hand：右手捏着柄球的姿势 */
export function boltPose(id, L, u) {
  const C = CLIPS[id], lift = go(u, ...BEAT.up) * (1 - go(u, ...BEAT.down)), z = L.cycle.travel * snap(u, ...BEAT.pull) * (1 - go(u, ...BEAT.push) ** 1.3), turn = new THREE.Quaternion().setFromAxisAngle(Z, LIFT * RAD * lift), c = V(...C.boltC)
  const raw = HANDS.knob(L, C.ball), [x, y, k, curl, a, b, g] = FIT[id]?.knob || [0, 0, 0, 1, 0, 0, 0], q = new THREE.Quaternion().setFromEuler(new THREE.Euler(a * RAD, b * RAD, g * RAD)), ball = V(...C.ball), to = ball.clone().sub(c).applyQuaternion(turn).add(c)
  const w = new THREE.Quaternion().slerp(turn, raw.soft)      // 手跟着柄球走，手腕只转一小半
  const p = V(raw.p[0] + x * 0.001, raw.p[1] + y * 0.001, raw.p[2] + k * 0.001).sub(ball).applyQuaternion(w).add(to); p.z += z
  return { lift, z, turn, c, ball: V(to.x, to.y, to.z + z), hand: { ...raw, p: p.toArray(), f: V(...raw.f).applyQuaternion(q).applyQuaternion(w).toArray(), n: V(...raw.n).applyQuaternion(q).applyQuaternion(w).toArray(), fingers: raw.fingers.map((f) => f.map((v) => v * curl)) } }
}
