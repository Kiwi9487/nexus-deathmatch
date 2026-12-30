/* 眼睛：没有敌人的时候往哪看。返回世界里的一个点；手怎么转过去在 hand.js。
 * 高手的准星一直停在敌人最可能露头的地方：下一个拐角的边沿，高度正好是头，过了一个再看下一个，还会回头；
 * 菜鸟只看脚下的路，准星偏低，拐过去才想起来看，时不时盯着没用的地方。 */
import { DT } from './constants.js'
import { clamp, rand, wrap } from './math.js'
import { eyeHeight } from './sim.js'

const HEAD = 1.55, flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]), toward = (o, t) => Math.atan2(-(t[0] - o[0]), -(t[2] - o[2]))

export function createGaze(W, nav, r, L, self) {
  const R = (a, b) => a + rand(r) * (b - a), done = []
  let at = null, id = 1, t = 0, kind = '', blindT = R(5, 16), backT = R(8, 26), now = 0, mouthAt = null, mouthFrom = null, mouthT = 0, baseYaw = 0
  const eye = (p) => [p.pos[0], p.pos[1] + eyeHeight(p), p.pos[2]]
  const clear = (o, q) => { const d = [q[0] - o[0], q[1] - o[1], q[2] - o[2]], l = Math.hypot(...d) || 1; return W.raycast(o, d.map((v) => v / l), l).t >= l - 0.1 }
  const set = (k, q, secs) => { kind = k; at = q; t = secs; id++; return q }
  /* 准星的高低：每个人习惯不同，菜鸟大多偏低，离得越远差得越多 */
  const height = (floor, d) => floor + HEAD + self.high * clamp(d / 9, 0.35, 1.6)
  const put = (o, a, d, floor) => [o[0] - Math.sin(a) * d, height(floor, d), o[2] - Math.cos(a) * d]

  /* 顺着要走的路往前看，看到能看见的最远处 */
  function ahead(p, path) {
    const o = eye(p); let far = null, i = 0
    for (; i < path.length && i < 10; i++) { const q = path[i]; if (flat(q, p.pos) > 26 || !clear(o, [q[0], q[1] + 1.4, q[2]])) break; far = q }
    const n = path[i]; let q = far || path[0]; if (!q) return null
    if (n && L.lead > 0.4 && flat(q, p.pos) < 7) { const k = Math.min(1, 2.2 * L.lead / (flat(n, q) || 1)); q = q.map((v, j) => v + (n[j] - v) * k * 0.5) }      // 快到拐弯处：老手会提前往要去的那边看
    const a = toward(p.pos, q) + R(-1, 1) * self.stray, d = Math.max(5, flat(q, p.pos)); return put(o, a, d, lerpY(p, q, d))
  }
  const level = (p, q) => { q.rel = q[1] - p.pos[1]; return q }      // 拐角的高低跟着自己脚下走，上下楼时不会越看越低
  const lerpY = (p, q, d) => p.pos[1] + (q[1] - p.pos[1]) * clamp(d / Math.max(1, flat(q, p.pos)), 0, 1.6)
  /* 前方有哪些拐角：相邻两条视线的远近突然变了，近的那一侧就是墙角，人会从那里露出来 */
  function edges(p, base, wide = 1.45) {
    const o = eye(p), n = Math.round(wide * 2 / 0.13), l = []; let was = 0, wa = 0
    for (let i = 0; i <= n; i++) {
      const a = base - wide + i * 0.13, d = W.raycast(o, [-Math.sin(a), 0, -Math.cos(a)], 34).t
      if (i && Math.abs(d - was) > 2.6 && Math.min(d, was) < 25) {
        let [x, y] = d < was ? [a, wa] : [wa, a]; const near = Math.min(d, was), far = Math.max(d, was)                    // x 在墙上，y 在空处
        for (let k = 0; k < 3; k++) { const m = (x + y) / 2; W.raycast(o, [-Math.sin(m), 0, -Math.cos(m)], 34).t < near + 1.3 ? (x = m) : (y = m) }
        const off = Math.sign(wrap(y - x)) * clamp((0.25 + self.wide) / near, 0.01, 0.3); l.push({ a: x + off, d: near + 0.8, far })      // 准星放在墙边外面一点点
      }
      was = d; wa = a
    }
    return l
  }
  const seen = (q) => done.some((c) => now - c.t < 5 && Math.hypot(c.x - q[0], c.z - q[2]) < 1.8)
  function corner(p, base, danger, wide) {
    const o = eye(p); let best = null, bs = -9
    for (const e of edges(p, base, wide)) {
      if (e.d < 1.6) continue; const q = put(o, e.a, e.d, p.pos[1]); if (seen(q)) continue
      const v = R(0, lerp3(L.comp)) - Math.abs(wrap(e.a - base)) * 0.75 - Math.abs(e.d - 8) * 0.045 + (danger ? 1.2 - Math.abs(wrap(e.a - toward(p.pos, danger))) : 0); if (v > bs) { bs = v; best = q }
    }
    return best && level(p, best)
  }
  const lerp3 = (c) => 1.5 - c

  /* 走路。heading 是前进方向；danger 是觉得敌人在的位置；calm 是有一阵没动静了 */
  function walk(p, path, heading, { danger = null, calm = true, run = false } = {}) {
    now += DT; t -= DT; blindT -= DT; backT -= DT
    if (kind === 'blank') { if (t > 0) return null; at = null }
    if (at) {
      if (at.rel !== undefined) at[1] = p.pos[1] + at.rel
      const a = Math.abs(wrap(toward(p.pos, at) - heading)), d = flat(at, p.pos)
      if (kind === 'corner' && (d < 1.5 || a > 1.75 || t < 0)) { done.push({ x: at[0], z: at[2], t: now }); if (done.length > 12) done.shift(); at = null } else if (kind !== 'idle' && Math.abs(at[1] - eye(p)[1]) > d * 0.36 + 0.25) at = null; else if (kind === 'ahead' && (d < 3 || a > 0.9)) at = null; else if (kind === 'back' && t < 0) at = null; else if (kind !== 'back' && kind !== 'mouth' && a > 2) at = null
    }
    if (at && t > 0) return at
    // 听到动静以后：准星放在那边的人最先会露出来的口子
    if (danger && rand(r) < 0.55 + L.sense * 0.4) { const m = mouth(p, danger); if (m) return set('mouth', m, R(0.35, 1)) }
    if (blindT < 0) { blindT = R(9, 28); if (calm) { set('blank', null, R(...L.glance)); return null } }                     // 看一眼小地图：手停住，人还在往前走
    if (calm && !run && backT < 0) { backT = R(12, 34) / (0.4 + L.corner); const a = heading + Math.PI + R(-0.5, 0.5), o = eye(p); if (rand(r) < L.corner) return set('back', put(o, a, 8, p.pos[1]), R(0.45, 0.8)) }
    const k = rand(r)
    if (k < L.corner * self.corner) { const q = corner(p, heading, danger); if (q) return set('corner', q, R(0.5, 1.6)) }
    if (k > 1 - L.idle) { const o = eye(p), a = heading + R(-0.9, 0.9), d = R(3, 12); return set('idle', [o[0] - Math.sin(a) * d, o[1] + R(-1.6, 1.1), o[2] - Math.cos(a) * d], R(0.25, 0.9)) }
    const q = ahead(p, path); return q ? set('ahead', q, R(...L.gap)) : at
  }
  /* 架住一个角度：主要盯着 to，隔一会儿挪一点点；老手会抽空看一眼别的口子，菜鸟过一会儿就走神 */
  function hold(p, to, { calm = true } = {}) {
    now += DT; t -= DT; if (at && kind[0] === 'h' && flat(baseTo, to) > 0.6) at = null
    if (at && t > 0) return kind === 'blank' ? null : at
    if (kind === 'blank') at = null
    baseTo = to; const o = eye(p), a = toward(p.pos, to), d = Math.max(2, flat(to, p.pos)), k = rand(r)
    if (calm && kind === 'h') {
      if (k < L.idle * 1.3) { const b = a + R(-1.5, 1.5), l = R(2, 9); return set('hidle', [o[0] - Math.sin(b) * l, o[1] + R(-1.7, 0.8), o[2] - Math.cos(b) * l], R(0.4, 1.8)) }
      if (k < L.idle * 1.3 + 0.14 * L.corner) { const q = corner(p, a, null, 1.9); if (q) return set('hcorner', q, R(0.35, 0.9)) }
      if (k > 0.9) { set('h', put(o, a, d, to[1]), 0); return set('hmap', at, R(0.5, 1.5)) }
    }
    return set('h', put(o, a + R(-1, 1) * self.stray * 0.6 * clamp(8 / d, 0.4, 1.4), d, to[1]), R(1.1, 4.5) * (0.5 + L.comp))
  }
  let baseTo = [0, 0, 0]
  /* 一个人从 from 过来，会在哪里先被我看到 */
  function mouth(p, from) {
    if (mouthAt && now - mouthT < 0.5 && flat(mouthAt, p.pos) > 1.5 && mouthFrom && flat(mouthFrom, from) < 1.5) return mouthAt
    mouthT = now; mouthFrom = [...from]; mouthAt = null; const o = eye(p), line = [from, ...nav.path(from, p.pos)]; let a = null
    out: for (const q of line) {
      const n = a ? Math.max(1, Math.ceil(flat(a, q) / 1.6)) : 1
      for (let i = 1; i <= n; i++) { const m = a ? a.map((v, k) => v + (q[k] - v) * i / n) : q; if (flat(m, p.pos) < 1.2) break out; if (clear(o, [m[0], m[1] + 1.4, m[2]])) { mouthAt = [m[0], height(m[1], flat(m, p.pos)), m[2]]; break out } }
      a = q
    }
    // 菜鸟不会想「他会从哪出来」，只会朝着声音的方向看，哪怕隔着墙
    if (rand(r) > L.sense) mouthAt = [from[0], height(from[1], 8), from[2]]
    return mouthAt
  }
  /* 指定看一个点（队友、地上的枪、敌人消失的地方） */
  function look(q, k = 'look') { now += DT; t -= DT; if (kind !== k || !at || Math.hypot(at[0] - q[0], at[1] - q[1], at[2] - q[2]) > 0.8) set(k, [...q], 1); return at }
  /* 近处突然一枪：先朝声音那边扭头看一眼，再去想他会从哪出来 */
  function snap(p, from, secs) { const o = eye(p); return set('ear', put(o, toward(p.pos, from), Math.max(4, Math.min(flat(from, p.pos), 14)), p.pos[1] + clamp(from[1] - p.pos[1], -3, 3) * 0.6), secs) }
  function blank(secs) { set('blank', null, secs) }
  return { walk, hold, mouth, look, blank, snap, reset() { at = null; t = 0; done.length = 0; kind = '' }, get kind() { return kind } }
}
export { toward, flat }
