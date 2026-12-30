/* 装包和拆包的动作表，参考 CS:GO：蹲下，左手扶着 C4，右手食指在键盘上按出 7355608，再双手把它放到地上；
 * 拆包是跪在包前，左手拨开线，右手拿剪线钳。第一人称、第三人称和声音都按这一份时间表走。t 是按住以后过了几秒。 */
import * as THREE from 'three'
import { RULES } from '../core/rounds.js'
import { clamp } from '../core/math.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
export const lin = (t, a, b) => clamp((t - a) / (b - a), 0, 1), seg = (t, a, b) => { const x = lin(t, a, b); return x * x * (3 - 2 * x) }

export const CODE = [7, 3, 5, 5, 6, 0, 8]
// 每一下按键的时刻：人按键有快有慢，连着按同一个键最快
export const PRESS = [0.72, 1.06, 1.36, 1.56, 1.90, 2.26, 2.60]
const DOWN = [2.95, 3.55], OFF = RULES.plant - 0.12
/* 键盘上某个数字的位置（C4 模型坐标），和 props.js 里的按键一一对应 */
const key = (d) => { const i = d ? d - 1 : 10; return V(-0.040 + (i % 3) * 0.0185, 0.0545, 0.006 + Math.floor(i / 3) * 0.0135) }
const REST = V(0.035, 0.085, 0.055)      // 手指悬在键盘上方等着的地方

/* 装包：tip 食指该在的位置，n 已经按了几位，down 往地上放了多少，off 双手松开了多少 */
export function planting(t) {
  let n = 0; while (n < CODE.length && t >= PRESS[n]) n++
  const to = n < CODE.length ? key(CODE[n]) : REST, was = n ? key(CODE[n - 1]) : REST, a = n ? PRESS[n - 1] : 0.35, b = n < CODE.length ? PRESS[n] : a + 0.30
  const k = seg(t, a + (b - a) * 0.22, a + (b - a) * 0.80), tip = was.clone().lerp(to, k), dig = n < CODE.length ? lin(t, b - 0.07, b) : 0, hold = n ? 1 - lin(t, a, a + 0.07) : 0
  tip.y += 0.016 * (1 - Math.max(dig, hold)) - 0.003 * Math.max(dig, hold)
  return { tip, n, hit: Math.max(dig, hold), type: seg(t, 0.15, 0.55) * (1 - seg(t, 2.72, 2.98)), down: seg(t, ...DOWN), off: seg(t, DOWN[1] + 0.05, OFF) }
}

/* 拆包：先拧开面板，再一根一根剪线。cut 是每一剪落下的时刻 */
export const CUTS = [2.35, 3.45, 5.15, 6.75], TURNS = [0.75, 1.15, 1.55]
const WIRES = [V(0.082, 0.070, 0.030), V(0.078, 0.062, -0.020), V(0.112, 0.055, 0.045), V(0.105, 0.052, -0.045)]
const PANEL = V(0.052, 0.058, 0.034)
export function defusing(t) {
  let n = 0; while (n < CUTS.length && t >= CUTS[n]) n++
  const i = Math.min(n, CUTS.length - 1), a = n ? CUTS[n - 1] : 1.75, to = WIRES[i], was = n ? WIRES[n - 1] : PANEL, k = seg(t, a + 0.12, a + 0.62), at = was.clone().lerp(to, k)
  at.y += Math.sin(k * Math.PI) * 0.03
  // 剪之前先对准、停一下、再用力合上；其余时间手会轻轻地抖
  const close = n < CUTS.length ? lin(t, CUTS[n] - 0.10, CUTS[n]) : 1, shut = n ? 1 - lin(t, a, a + 0.18) : 0, turn = TURNS.reduce((x, u) => x + seg(t, u, u + 0.28), 0)
  at.x += Math.sin(t * 7.3) * 0.0012 + Math.sin(t * 13.1) * 0.0007; at.y += Math.sin(t * 9.7) * 0.0010
  return { at, n, bite: Math.max(close, shut), turn: t < 1.75 ? turn : 0, in: seg(t, 0, 0.45) }
}

/* 手型（C4 模型坐标：键盘在右前方，-Z 朝前）：食指伸直去按；捏着剪线钳；左手压住包、拨线 */
export const HANDS = {
  type: { p: [0, 0, 0], f: [-0.34, -0.62, -0.71], n: [-0.42, -0.62, 0.66], fingers: [[0.10, 0.22, 0.14], [0.85, 1.15, 0.6], [1.0, 1.25, 0.7], [1.05, 1.25, 0.75]], thumb: [0.45, 0.30, 0.3, 0.3] },
  tool: { p: [0, 0, 0], f: [-0.30, -0.10, -0.95], n: [-0.72, -0.66, 0.20], fingers: [[0.80, 1.05, 0.55], [0.90, 1.15, 0.6], [1.0, 1.2, 0.65], [1.05, 1.25, 0.7]], thumb: [0.80, 0.35, 0.8, 0.45] },
  press: { p: [0, 0, 0], f: [0.34, -0.22, -0.91], n: [0.30, -0.90, 0.30], fingers: [[0.30, 0.45, 0.30], [0.36, 0.50, 0.32], [0.44, 0.58, 0.36], [0.55, 0.70, 0.40]], spread: [0.10, 0.03, -0.04, -0.10], thumb: [0.35, 0.05, 0.4, 0.2] },
}
/* 剪线钳在手里的位置：顺着手指方向，手柄贴着掌心 */
export function toolAt(pose, out = new THREE.Matrix4()) {
  const f = V(...pose.f).normalize(), n = V(...pose.n).normalize(), z = f.clone().negate(), x = V().crossVectors(n.clone().negate(), z).normalize(), y = V().crossVectors(z, x)
  return out.makeBasis(x, y, z).setPosition(V(...pose.p).addScaledVector(f, 0.112).addScaledVector(n, 0.030))
}
/* 腕点应该在哪，钳口（转轴往前 3 厘米）才正好咬住 at */
export function gripTool(pose, at) { const f = V(...pose.f).normalize(), n = V(...pose.n).normalize(); return { ...pose, p: at.clone().addScaledVector(f, -(0.112 + 0.062 + 0.030)).addScaledVector(n, -0.030).toArray() } }
/* 拧面板时手腕转动 */
export function twist(pose, a) { const f = V(...pose.f).normalize(); return { ...pose, n: V(...pose.n).applyAxisAngle(f, a).toArray() } }

/* 屏幕：按一位亮一位 */
export function screen() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 84; const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.084, 0.0255).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); m.position.set(-0.006, 0.0531, -0.026); m.frustumCulled = false; let last = null
  m.show = (s) => { if (s === last) return; last = s; g.fillStyle = '#0a0503'; g.fillRect(0, 0, 256, 84); g.font = '700 62px ui-monospace, Menlo, Consolas, monospace'; g.textBaseline = 'middle'; g.textAlign = 'center'; for (let i = 0; i < 7; i++) { const x = 26 + i * 34; g.fillStyle = 'rgba(255,92,28,.10)'; g.fillText('8', x, 45); if (s[i]) { g.fillStyle = '#ff6a2a'; g.fillText(s[i], x, 45) } } tex.needsUpdate = true }
  m.show(''); return m
}
