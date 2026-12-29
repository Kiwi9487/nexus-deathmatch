/* 手：把「想看哪里」变成一下一下的鼠标动作。
 * 真人转视角不是匀速跟踪：先甩一大下，多半差一点或者过一点，停一瞬，再补一两下小的；
 * 目标在动就跟着拖，跟得有快有慢；转大弯时鼠标要提起来分两三下；没什么要看的时候，手是完全不动的。
 * 水平只改变这些数：甩得准不准、补得快不快、跟得紧不紧、压枪压住多少。 */
import { DT } from './constants.js'
import { RAD, clamp, rand, wrap } from './math.js'

/* lat 两下之间的停顿；a、b 一下要花的时间（b 随距离和精度增加）；k 甩得越远越不准；gain 实际甩出的比例；base 停下来以后还差多少（度）；
 * swipe 一下最多转多少度；pursue、lag 跟移动目标跟住多少、慢多少；dead 差多少度以内就懒得动；comp、tau、shake 压枪压住多少、慢多少、压歪多少 */
export const HAND = {
  easy: { lat: [0.14, 0.34], a: 0.12, b: 0.088, k: 0.15, gain: [0.74, 1.16], base: 1.5, swipe: 58, pursue: 0.42, lag: 0.22, dead: 2.2, comp: 0.28, shake: 0.7, tau: 0.16 },
  normal: { lat: [0.09, 0.22], a: 0.085, b: 0.07, k: 0.12, gain: [0.82, 1.1], base: 1.4, swipe: 82, pursue: 0.68, lag: 0.15, dead: 1.4, comp: 0.55, shake: 0.6, tau: 0.09 },
  hard: { lat: [0.055, 0.14], a: 0.06, b: 0.056, k: 0.08, gain: [0.88, 1.05], base: 1.0, swipe: 105, pursue: 0.85, lag: 0.1, dead: 1.0, comp: 0.76, shake: 0.6, tau: 0.055 },
  elite: { lat: [0.03, 0.085], a: 0.045, b: 0.045, k: 0.052, gain: [0.92, 1.03], base: 0.78, swipe: 130, pursue: 0.94, lag: 0.065, dead: 0.7, comp: 0.84, shake: 0.5, tau: 0.03 },
}
const ease = (u) => { const s = clamp(u, 0, 1) ** 0.82; return s * s * s * (10 - s * (15 - s * 6)) }      // 起手快、收手慢

export function createHand(r, level, loose = 1) {
  const base = HAND[level], v = () => 0.85 + rand(r) * 0.3, S = { ...base, k: base.k * v(), base: base.base * v() * loose, dead: base.dead * loose, a: base.a * v(), b: base.b * v(), comp: Math.min(1, base.comp * (0.92 + rand(r) * 0.16)) }
  const R = (l) => l[0] + rand(r) * (l[1] - l[0]), N = () => (rand(r) + rand(r) + rand(r) - 1.5) * 1.15
  let mv = null, wait = 0, id = null, ly = 0, lp = 0, wy = 0, wp = 0, by = 0, bp = 0, vy = null, vp = 0, still = 0
  return { step, reset() { mv = null; wait = 0; id = null; wy = wp = by = bp = 0; vy = null }, get still() { return still }, skill: S }

  /* yaw、pitch 是现在的视角，recY、recP 是后坐力顶出去的部分（弧度）；想看的方向是 ty、tp。
   * key 变了说明换了一个东西看；fast 是在对枪；size 是目标看上去有多大（弧度）；shaky 是慌了 */
  function step(yaw, pitch, recY, recP, ty, tp, { key = 0, fast = false, size = 0.02, relax = 1.9, shaky = 1, idle = false } = {}) {
    let y = wrap(yaw + recY), p = pitch + recP, oy = 0, op = 0
    // 枪口被后坐力顶起来：按熟练程度往回压，压得慢、压不全
    if (vy !== null) { const u = wrap(y - vy), v = p - vp; if (Math.abs(u) + Math.abs(v) > 1e-3) { by -= u * S.comp + N() * S.shake * Math.abs(v); bp -= v * (S.comp + N() * S.shake) } }
    { const k = Math.min(1, DT / S.tau); oy += by * k; op += bp * k; by *= 1 - k; bp *= 1 - k }
    if (idle) { mv = null; wait = Math.max(wait, 0.05); wy = wp = 0; id = key; ly = ty; lp = tp } else {
      if (key !== id) { id = key; wy = wp = 0; wait = Math.max(wait, R(S.lat) * (fast ? 0.6 : 1)); if (mv && mv.t < mv.T * 0.4) mv = null } else { const k = 1 - Math.exp(-DT / S.lag); wy += (clamp(wrap(ty - ly) / DT, -5, 5) - wy) * k; wp += (clamp((tp - lp) / DT, -3, 3) - wp) * k }
      ly = ty; lp = tp
      const g = S.pursue * (fast ? 1 : 0.75); oy += wy * g * DT; op += wp * g * DT
      if (mv) {
        const u0 = mv.t / mv.T; mv.t += DT; const u1 = mv.t / mv.T
        oy += mv.y * (ease(u1) - ease(u0)); op += mv.p * (ease(u1 * mv.q) - ease(u0 * mv.q)); if (u1 >= 1 && u1 * mv.q >= 1) { mv = null; wait = R(S.lat) * (fast ? 1 : 1.7) }
      } else if ((wait -= DT) <= 0) plan(wrap(ty - y - oy), tp - p - op, fast, size, relax, shaky)
    }
    still = Math.abs(oy) + Math.abs(op) < 2e-4 ? still + DT : 0
    vy = wrap(y + oy); vp = p + op
    return [wrap(yaw + oy), clamp(pitch + op, -1.4, 1.4)]
  }
  function plan(ey, ep, fast, size, relax, shaky) {
    const D = Math.hypot(ey, ep), dead = Math.max(S.dead * RAD * (fast ? 1 : 2), size * 0.45); if (D < dead) { wait = 0.03; return }
    const A = Math.min(D, S.swipe * RAD * (0.8 + rand(r) * 0.3)), f = A / D * R(S.gain), n = (A * S.k + S.base * RAD * (fast ? 0.7 : 1)) * shaky
    mv = { t: 0, T: Math.max(0.05, (S.a + S.b * Math.log2(1 + A / Math.max(size, 0.5 * RAD))) * (fast ? 1 : relax) * (0.88 + rand(r) * 0.28) / (shaky > 1 ? 1.15 : 1)), y: ey * f + N() * n, p: ep * f + N() * n * 0.55, q: 0.8 + rand(r) * 0.5 }      // q：上下和左右不完全同步，路线带一点弧
  }
}
