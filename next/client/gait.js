/* 奔跑和冲刺时手和枪怎么摆、怎么晃。按枪的分量分：手枪、冲锋枪、步枪冲刺时右手提枪、左手甩开摆臂；狙击枪和机枪太重，一直双手抱在胸前。
 * 晃动由步子推动：每一步先沉一下再弹起来，肩膀左右扭；枪跟在手后面走，越重跟得越慢、甩得越远（见 HEFT 的弹簧）。
 * 冲刺久了会喘，停下来以后枪口还会随着呼吸起伏一阵。
 * 姿势写成 [x, y, z, 抬枪口, 枪口向左, 向左歪]，叠加在平时端枪的姿势上，单位米和弧度。 */
import { clamp, damp, lerp } from '../core/math.js'

/* run 奔跑，dash 冲刺；one：冲刺时左手松开几成；amp：摆动幅度 */
const CARRY = {
  sidearm: { run: [-0.030, -0.006, 0.030, 0.34, 0.30, 0.16], dash: [0.050, -0.010, 0.020, 0.62, 0.10, -0.16], one: 1, amp: 1.15 },
  smg: { run: [-0.040, -0.012, 0.020, 0.30, 0.62, 0.20], dash: [0.055, -0.045, 0.010, 0.80, 0.14, -0.20], one: 1, amp: 1.1 },
  shotgun: { run: [-0.050, -0.018, 0.010, 0.34, 0.70, 0.22], dash: [0.060, -0.060, 0.015, 0.88, 0.18, -0.20], one: 1, amp: 1 },
  rifle: { run: [-0.050, -0.016, 0.010, 0.34, 0.70, 0.22], dash: [0.058, -0.060, 0.010, 0.86, 0.16, -0.20], one: 1, amp: 1 },
  sniper: { run: [-0.060, -0.034, 0.000, 0.38, 0.78, 0.20], dash: [-0.070, -0.020, -0.020, 0.66, 0.92, 0.24], one: 0, amp: 0.95 },
  heavy: { run: [-0.050, -0.022, 0.010, 0.10, 0.60, 0.24], dash: [-0.075, -0.030, -0.010, 0.34, 0.86, 0.30], one: 0, amp: 0.9 },
}
/* 弹簧的软硬和阻尼：越软越拖沓 */
const HEFT = { sidearm: [520, 30], smg: [430, 26], shotgun: [330, 21], rifle: [350, 22], sniper: [250, 17], heavy: [190, 14] }

export class Gait {
  constructor() { this.s = [0, 0, 0, 0, 0, 0]; this.v = [0, 0, 0, 0, 0, 0]; this.wind = 0; this.breath = 0; this.out = [0, 0, 0, 0, 0, 0]; this.one = 0; this.was = 0 }
  /* ru 奔跑、da 冲刺各占几成；calm 是边跑边检视的程度，枪端稳、起伏收小；ph 步子的相位，每 π 是一步；B 摆动的强弱；dash 剩多少体力 0 到 1 */
  step(cls, dt, ru, da, ph, B, dash, run, calm = 0) {
    const C = CARRY[cls] || CARRY.rifle, [k, c] = HEFT[cls] || HEFT.rifle, o = this.out, sw = Math.sin(ph), A = C.amp * B
    for (let i = 0; i < 6; i++) o[i] = C.run[i] * ru * (1 - calm) + C.dash[i] * da
    this.one = C.one * da
    // 一步里的起伏：脚落地时猛地一沉，随后慢慢抬起来（不是匀称的正弦），左右脚略有轻重
    const u = ((ph / Math.PI) % 1 + 1) % 1, foot = Math.exp(-u * 5.5) * Math.sin(Math.min(1, u * 2.2) * Math.PI) * 1.9, rise = Math.sin(u * Math.PI), side = Math.floor(ph / Math.PI) & 1 ? 1 : 0.82
    const r = ru * A * (1 - calm * 0.45), d = da * A, solo = this.one, pump = sw * d
    const to = [
      sw * (0.016 * r + lerp(0.030, 0.016, solo) * d), (rise * 0.012 - foot * 0.016 * side) * r + (rise * 0.026 - foot * 0.030 * side) * d, rise * 0.008 * r + pump * lerp(0.010, 0.050, solo),
      (rise * 0.030 - foot * 0.055 * side) * r + (rise * 0.050 - foot * 0.085 * side) * d + pump * 0.07 * solo, sw * (0.050 * r + 0.085 * d), sw * (0.060 * r + lerp(0.120, 0.075, solo) * d),
    ]
    // 起跑、收步的一下惯性
    if (run !== this.was) { const up = run > this.was; this.v[1] += up ? -0.35 : -0.28; this.v[2] += up ? 0.45 : -0.55; this.v[3] += up ? -0.9 : 1.5; this.v[5] += up ? 0.7 : -0.8; this.was = run }
    for (let n = Math.max(1, Math.ceil(dt / 0.005)), h = dt / n, j = 0; j < n; j++) for (let i = 0; i < 6; i++) { this.v[i] += ((to[i] - this.s[i]) * k - this.v[i] * c) * h; this.s[i] += this.v[i] * h }
    // 喘气：体力掉下去才明显，停下来约三秒缓过来
    const tired = clamp((0.75 - dash) / 0.75, 0, 1); this.wind = damp(this.wind, tired, tired > this.wind ? 2.2 : 0.75, dt); this.breath += dt * (1.9 + this.wind * 4.6)
    const b = Math.sin(this.breath), w = this.wind * (1 - da * 0.75); for (let i = 0; i < 6; i++) o[i] += this.s[i]
    o[1] += b * 0.0055 * w; o[3] += b * 0.018 * w; o[5] += Math.sin(this.breath * 0.5 + 0.7) * 0.012 * w
    return o
  }
  /* 空着的左手在镜头前怎么甩：握拳，从腰侧划着弧线摆到胸前再收回去 */
  arm(ph, B) { const g = Math.sin(ph + 0.35) * B, f = Math.max(0, g), b = Math.max(0, -g); return { p: [-0.215 + f * 0.085 - b * 0.02, -0.285 + f * 0.135 - b * 0.03, -0.30 - g * 0.15], f: [0.34 + f * 0.30, 0.52 + f * 0.34, -0.80 + f * 0.25] } }
}

/* 镜头：每一步的下沉、左右倾斜、轻微的点头和摆头；冲刺时大约是奔跑的两倍。返回 { y, rx, ry, rz }，q 是总强弱（跟随“镜头晃动”设置） */
export function headBob(ph, run, dash, q, breath = 0, wind = 0) {
  const u = ((ph / Math.PI) % 1 + 1) % 1, foot = Math.exp(-u * 5) * Math.sin(Math.min(1, u * 2) * Math.PI) * 1.8, sw = Math.sin(ph), a = (run + dash * 0.9) * q
  return { y: -foot * 0.017 * a + Math.sin(u * Math.PI) * 0.006 * a, rx: -foot * 0.0042 * a + Math.sin(breath) * 0.0022 * wind * q, ry: Math.sin(ph + 0.5) * 0.0032 * a, rz: sw * 0.0068 * a }
}
