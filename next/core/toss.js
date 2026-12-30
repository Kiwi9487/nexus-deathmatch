/* 丢出去的东西：枪和炸弹离手以后就是一个刚体，有抛物线、会翻滚，碰到地面、墙、箱角会弹、会滑，最后按自己的外形躺稳。
 * 由 rounds.js 每个 tick 推进，玩家和 AI、画面和拾取用的都是同一个结果；只改传进来的纯数据，不依赖 three.js。
 *
 * 一件东西的状态：c 重心，q 朝向（枪本地坐标到世界），v 速度，w 转速，c0、q0 上一个 tick 的位置和朝向（画面在两个 tick 之间插值用），
 * still 躺稳了，pos 它的落点：重心正下方、最低的那一点。拾取、AI、小地图只看 pos。 */
import { DT } from './constants.js'
import { WEAPONS } from './weapons.js'
import { dirFrom, rand } from './math.js'
import { GRAIN, SHAPES } from './toss-shapes.js'

/* gravity 比真实大一些，和跳跃的节奏一致；speed 顺着视线扔出去的速度（米/秒），越沉扔得越近；up 手往上带的一下；carry 跑动时带上自己多少速度 */
export const TOSS = {
  gravity: 13.5, up: 1.5, carry: 0.9, hand: 0.22,                                   // hand：东西离手以后，再过这么多秒才开始掏下一把
  speed: { sidearm: 7.0, smg: 6.5, rifle: 6.2, shotgun: 6.0, sniper: 5.6, heavy: 5.1, item: 5.2 },
}
/* 各种表面：mu 摩擦，e 弹多少 */
const FLOOR = { snow: [0.95, 0.03], ice: [0.16, 0.24], cloth: [0.8, 0.05], wood: [0.5, 0.26], metal: [0.42, 0.3], rail: [0.42, 0.3], stone: [0.55, 0.3], concrete: [0.58, 0.3] }, PLAIN = [0.55, 0.28]
/* 东西本身：bounce 弹性，roll 翻滚慢下来的快慢。炸弹包着布带、又沉，砸下去就不怎么动了 */
const BODY = { c4: { bounce: 0.35, roll: 1.6 }, gun: { bounce: 1, roll: 0.7 } }
const N = 4, H = DT / N, SLOP = 0.002, { abs, hypot, max, min, sqrt } = Math

/* 模型还没有登记外形时，按枪种借一把差不多的 */
const LIKE = { sidearm: 'p9', smg: 's9', shotgun: 'g12', rifle: 'nx4', sniper: 'd8', heavy: 'h2' }
export const shapeOf = (id) => SHAPES[id] || SHAPES[LIKE[WEAPONS[id]?.cls]] || SHAPES.nx4
const cache = new Map()
function form(id) {
  let f = cache.get(id); if (f) return f
  const S = shapeOf(id), [x, y, z] = S.size, k = 0.85 / 12
  cache.set(id, f = { o: S.o, P: S.pts.map((p) => p.map((v, i) => v - S.o[i])), I: [1 / (k * (y * y + z * z)), 1 / (k * (x * x + z * z)), 1 / (k * (x * x + y * y))], ...(BODY[id] || BODY.gun) }); return f      // 每单位质量的转动惯量，取倒数
}

/* ---------- 四元数 ---------- */
const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]
export const rot = (q, v) => { const [x, y, z, w] = q, a = 2 * (y * v[2] - z * v[1]), b = 2 * (z * v[0] - x * v[2]), c = 2 * (x * v[1] - y * v[0]); return [v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a] }
function spin(q, x, y, z) {
  const [a, b, c, d] = q; q[0] += 0.5 * (x * d + y * c - z * b); q[1] += 0.5 * (y * d + z * a - x * c); q[2] += 0.5 * (z * d + x * b - y * a); q[3] += 0.5 * (-x * a - y * b - z * c)
  const l = 1 / hypot(q[0], q[1], q[2], q[3]); for (let i = 0; i < 4; i++) q[i] *= l
}
/* 枪口朝视线方向 */
export const facing = (yaw, pitch) => mul([0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], [Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)])

/* 更新落点；low 是最低点比重心低多少 */
function rest(g, id) { const F = form(id); let low = 0; for (const p of F.P) low = min(low, rot(g.q, p)[1]); g.pos = [g.c[0], g.c[1] + low - GRAIN, g.c[2]] }

/* 从人手里出去。eye 眼睛的位置，force 是正常扔的几成；limp 是倒下时松手，不是扔出去的 */
export function toss(g, id, p, eye, state, world, { force = 1, limp = false } = {}) {
  const cls = WEAPONS[id]?.cls || 'item', long = shapeOf(id).size[2] > 0.45, f = dirFrom(p.yaw, limp ? 0 : p.pitch), r = [Math.cos(p.yaw), 0, -Math.sin(p.yaw)], R = (k) => (rand(state) - 0.5) * 2 * k
  // 从胸前偏右的手里出去；面前就是墙时，从墙这一侧出去
  const from = [eye[0], eye[1] - 0.10, eye[2]], to = [0, 1, 2].map((i) => r[i] * 0.13 + f[i] * 0.42 - (i === 1 ? (limp ? 0.30 : 0.12) : 0)), l = hypot(...to), d = to.map((v) => v / l), k = max(0.02, min(l, world.raycast(from, d, l + 0.12).t - 0.1))
  g.c = from.map((v, i) => v + d[i] * k); g.q = facing(p.yaw, limp ? -0.3 : p.pitch)
  const v = limp ? 0.7 : TOSS.speed[cls] * force
  g.v = [0, 1, 2].map((i) => f[i] * v + p.vel[i] * TOSS.carry + (limp ? R(0.35) : 0)); g.v[1] += limp ? 0.5 : TOSS.up * min(1, force * 1.3)
  // 枪主要绕着自己平着转，顺带翻个身，侧面着地；手枪轻，翻得快。炸弹平平地抛出去，只轻轻晃一下
  const turn = limp ? 0.5 : min(1, 0.35 + force * 0.65), s = rand(state) < 0.5 ? -1 : 1, w = cls === 'item' ? [-1.1 + R(0.6), R(1.4), R(0.8)] : long ? [-1.6 + R(1.0), s * (2.6 + R(0.9)), s * (4.2 + R(1.2))] : [-5.5 + R(2.0), s * (3.0 + R(1.5)), s * (6.0 + R(2.0))]
  g.w = rot(g.q, w.map((x) => x * turn)); g.c0 = [...g.c]; g.q0 = [...g.q]; g.still = false; g.t = g.calm = g.hush = 0; g.hits = 0; rest(g, id); return g
}
/* 平放在地上，不用算 */
export function lay(g, id, pos, yaw = 0) {
  const flat = id === 'c4' ? [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)] : mul([0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], [0, 0, Math.SQRT1_2, Math.SQRT1_2])
  Object.assign(g, { c: [...pos], q: flat, v: [0, 0, 0], w: [0, 0, 0], still: true, t: 0, calm: 0, hush: 0, hits: 0 }); rest(g, id); g.c[1] += pos[1] - g.pos[1]; g.pos = [...pos]; g.c0 = [...g.c]; g.q0 = [...g.q]; return g
}

/* 碰没碰到这个盒子：从重心到这一点的线段先穿过哪个面，就从那个面推出去，再薄的墙也穿不过。重心永远在外面。返回法线和陷进去多深 */
const hit = { x: 0, y: 0, z: 0, deep: 0 }
function touch(b, c, p) {
  const r = GRAIN; if (p[0] < b.x0 - r && c[0] < b.x0 - r || p[0] > b.x1 + r && c[0] > b.x1 + r || p[2] < b.z0 - r && c[2] < b.z0 - r || p[2] > b.z1 + r && c[2] > b.z1 + r || p[1] < b.y0 - r && c[1] < b.y0 - r || p[1] > b.y1 + r && c[1] > b.y1 + r) return false
  const { cos, sin, h } = b, px = p[0] - b.c[0], pz = p[2] - b.c[2], cx = c[0] - b.c[0], cz = c[2] - b.c[2]
  const e0 = px * cos - pz * sin, e1 = p[1] - b.c[1], e2 = px * sin + pz * cos, a0 = cx * cos - cz * sin, a1 = c[1] - b.c[1], a2 = cx * sin + cz * cos; let t0 = -1, t1 = 1, face = -1, side = 0, m = Infinity, mf = 0, ms = 1
  for (let i = 0; i < 3; i++) {
    const a = i ? i > 1 ? a2 : a1 : a0, e = i ? i > 1 ? e2 : e1 : e0, L = h[i] + r, v = e - a, out = L - abs(a); if (out < m) { m = out; mf = i; ms = a < 0 ? -1 : 1 }
    if (abs(v) < 1e-9) { if (abs(a) > L) return false; continue }
    let u = (-L - a) / v, w = (L - a) / v, s = -1; if (u > w) { const k = u; u = w; w = k; s = 1 } if (u > t0) { t0 = u; face = i; side = s } if (w < t1) t1 = w; if (t0 > t1) return false
  }
  if (t1 < 0) return false; if (m > 0) { face = mf; side = ms } else if (t0 < 0 || face < 0) return false      // 重心已经贴在面上：从最近的面出去
  const deep = h[face] + r - side * (face ? face > 1 ? e2 : e1 : e0); if (deep <= 0) return false
  hit.deep = deep; hit.x = face === 1 ? 0 : face ? side * sin : side * cos; hit.y = face === 1 ? side : 0; hit.z = face === 1 ? 0 : face ? side * cos : -side * sin; return true
}

/* 推进一个 tick。返回这一刻最重的一下：{ v 撞击速度, slide 贴着面滑多快, mat, n 第几下 }，没有就是 null */
export function advance(g, id, world) {
  if (g.still) { if (g.c0[0] !== g.c[0] || g.c0[1] !== g.c[1] || g.c0[2] !== g.c[2]) g.c0 = [...g.c]; g.q0 = [...g.q]; return null }
  const F = form(id), { c, q, v, w } = g, n = F.P.length, land = world.land; g.c0 = [...c]; g.q0 = [...q]; g.t += DT; g.hush = max(0, g.hush - DT)
  const reach = 0.75 + hypot(...v) * DT, boxes = world.around(c[0], c[1], c[2], reach); let big = 0, slip = 0, mat = null, held = false
  // 角动量传过来：把世界里的力矩转到枪自己的轴上，除以惯量，再转回去
  const inv = (x, y, z) => { const l = rot([-q[0], -q[1], -q[2], q[3]], [x, y, z]); return rot(q, [l[0] * F.I[0], l[1] * F.I[1], l[2] * F.I[2]]) }
  for (let s = 0; s < N; s++) {
    v[1] -= TOSS.gravity * H; const air = 1 - F.roll * 0.35 * H; w[0] *= air; w[1] *= air; w[2] *= air
    // 重心自己先走：路上有东西就停在它前面
    const len = hypot(v[0], v[1], v[2]) * H
    if (len > 1e-6) { const d = [v[0] * H / len, v[1] * H / len, v[2] * H / len], R = solid(world, boxes, c, d, len + 0.012); if (R) { const k = max(0, R.t - 0.012), vn = v[0] * R.x + v[1] * R.y + v[2] * R.z; for (let i = 0; i < 3; i++) c[i] += d[i] * k; if (vn < 0) { const e = -1.15 * vn; v[0] += R.x * e; v[1] += R.y * e; v[2] += R.z * e; if (-vn > big) { big = -vn; mat = R.mat } } } else { c[0] += v[0] * H; c[1] += v[1] * H; c[2] += v[2] * H } }
    spin(q, w[0] * H, w[1] * H, w[2] * H)
    if (world.clip && !world.clip.inside(c[0], c[2])) { const a = [...v]; world.clip.keep(c, v); v[0] -= (a[0] - v[0]) * 0.25; v[2] -= (a[2] - v[2]) * 0.25 }      // 出不了能玩的范围，否则谁也捡不到
    const K = []
    for (let i = 0; i < n; i++) {
      const r = rot(q, F.P[i]), p = [c[0] + r[0], c[1] + r[1], c[2] + r[2]]
      if (land) { const y = land.at(p[0], p[2]); if (y > -90 && p[1] - GRAIN < y) { const m = land.normal(p[0], p[2]), deep = (y - p[1]) * m[1] + GRAIN; if (deep > 0) K.push(contact(r, m[0], m[1], m[2], deep, land.matAt(p[0], p[2], m))) } }
      for (const b of boxes) if (touch(b, c, p)) K.push(contact(r, hit.x, hit.y, hit.z, hit.deep, b.mat))
    }
    if (!K.length) continue; held = true
    const pt = (k) => [v[0] + w[1] * k.r[2] - w[2] * k.r[1], v[1] + w[2] * k.r[0] - w[0] * k.r[2], v[2] + w[0] * k.r[1] - w[1] * k.r[0]]
    const ease = (r, x, y, z) => { const t = inv(r[1] * z - r[2] * y, r[2] * x - r[0] * z, r[0] * y - r[1] * x); return 1 + x * (t[1] * r[2] - t[2] * r[1]) + y * (t[2] * r[0] - t[0] * r[2]) + z * (t[0] * r[1] - t[1] * r[0]) }
    const kick = (r, x, y, z, j) => { v[0] += x * j; v[1] += y * j; v[2] += z * j; const t = inv((r[1] * z - r[2] * y) * j, (r[2] * x - r[0] * z) * j, (r[0] * y - r[1] * x) * j); w[0] += t[0]; w[1] += t[1]; w[2] += t[2] }
    for (const k of K) {
      const u = pt(k), vn = u[0] * k.x + u[1] * k.y + u[2] * k.z, [mu, e] = FLOOR[k.mat] || PLAIN; k.mu = mu; k.up = vn < -0.9 ? -vn * e * F.bounce : 0; k.m = ease(k.r, k.x, k.y, k.z); k.j = 0
      if (-vn > big) { big = -vn; mat = k.mat } slip = max(slip, sqrt(max(0, u[0] * u[0] + u[1] * u[1] + u[2] * u[2] - vn * vn)))
    }
    for (let it = 0; it < 5; it++) for (const k of K) {
      let u = pt(k), vn = u[0] * k.x + u[1] * k.y + u[2] * k.z; const j = max(0, k.j + (k.up - vn) / k.m), dj = j - k.j; k.j = j; if (dj) { kick(k.r, k.x, k.y, k.z, dj); u = pt(k); vn = u[0] * k.x + u[1] * k.y + u[2] * k.z }
      const x = u[0] - k.x * vn, y = u[1] - k.y * vn, z = u[2] - k.z * vn, t = hypot(x, y, z); if (t < 1e-5) continue
      const a = -x / t, b = -y / t, d = -z / t; kick(k.r, a, b, d, min(t / ease(k.r, a, b, d), k.mu * max(dj, k.j / 5)))      // 摩擦不超过压力的 mu 倍
    }
    // 陷进去的部分推出来：先推的那个点动了整件东西，后面的点跟着重算
    let dx = 0, dy = 0, dz = 0, ax = 0, ay = 0, az = 0
    for (let it = 0; it < 3; it++) for (const k of K) {
      const mx = dx + ay * k.r[2] - az * k.r[1], my = dy + az * k.r[0] - ax * k.r[2], mz = dz + ax * k.r[1] - ay * k.r[0], d = k.deep - SLOP - (mx * k.x + my * k.y + mz * k.z); if (d <= 0) continue
      const j = min(d * 0.6, 0.02) / k.m, t = inv((k.r[1] * k.z - k.r[2] * k.y) * j, (k.r[2] * k.x - k.r[0] * k.z) * j, (k.r[0] * k.y - k.r[1] * k.x) * j); dx += k.x * j; dy += k.y * j; dz += k.z * j; ax += t[0]; ay += t[1]; az += t[2]
    }
    c[0] += dx; c[1] += dy; c[2] += dz; spin(q, ax, ay, az)
    { const k = 1 - F.roll * 2.2 * H; w[0] *= k; w[1] *= k; w[2] *= k } const m = hypot(w[0], w[1], w[2]); if (m > 24) { const k = 24 / m; w[0] *= k; w[1] *= k; w[2] *= k }
  }
  if (!Number.isFinite(c[0] + c[1] + c[2] + q[0])) return lay(g, id, g.pos), null
  // 四分之一秒里几乎没动，就算躺稳
  const go = hypot(c[0] - g.c0[0], c[1] - g.c0[1], c[2] - g.c0[2]) / DT, tw = hypot(q[0] - g.q0[0], q[1] - g.q0[1], q[2] - g.q0[2], q[3] - g.q0[3]) * 2 / DT
  g.calm = held && go < 0.12 && tw < 0.5 ? g.calm + DT : 0; if (g.calm > 0.25 || g.t > 9) { g.still = true; g.v = [0, 0, 0]; g.w = [0, 0, 0] } rest(g, id)
  if (big < 0.75 || g.hush > 0) return null
  g.hush = 0.055; g.hits++; return { v: big, slide: slip, mat, n: g.hits }
}
const contact = (r, x, y, z, deep, mat) => ({ r, x, y, z, deep, mat, mu: 0, up: 0, m: 1, j: 0 })

/* 重心往前走这一小段会不会撞进盒子或地里 */
function solid(world, boxes, o, d, far) {
  let R = null
  for (const b of boxes) {
    const x = o[0] - b.c[0], z = o[2] - b.c[2], a = [x * b.cos - z * b.sin, o[1] - b.c[1], x * b.sin + z * b.cos], u = [d[0] * b.cos - d[2] * b.sin, d[1], d[0] * b.sin + d[2] * b.cos]; let t0 = 0, t1 = far, f = -1, s = 0, ok = true
    for (let i = 0; i < 3; i++) { if (abs(u[i]) < 1e-9) { if (abs(a[i]) > b.h[i]) { ok = false; break } continue } let p = (-b.h[i] - a[i]) / u[i], q = (b.h[i] - a[i]) / u[i], k = -1; if (p > q) { const e = p; p = q; q = e; k = 1 } if (p > t0) { t0 = p; f = i; s = k } if (q < t1) t1 = q; if (t0 > t1) { ok = false; break } }
    if (ok && f >= 0 && t0 < far) { far = t0; R = { t: t0, x: f === 1 ? 0 : f ? s * b.sin : s * b.cos, y: f === 1 ? s : 0, z: f === 1 ? 0 : f ? s * b.cos : -s * b.sin, mat: b.mat } }
  }
  const L = world.land; if (L) { const x = o[0] + d[0] * far, z = o[2] + d[2] * far, y = L.at(x, z); if (y > -90 && o[1] + d[1] * far < y) { const n = L.normal(x, z); R = { t: max(0, far + (o[1] + d[1] * far - y) / max(0.2, -(d[0] * n[0] + d[1] * n[1] + d[2] * n[2]))), x: n[0], y: n[1], z: n[2], mat: L.matAt(x, z, n) } } }
  return R
}

/* 这样扔出去会落在哪：拿一份副本先跑完 */
export function landing(g, id, world) { const k = { ...g, c: [...g.c], q: [...g.q], v: [...g.v], w: [...g.w] }; for (let i = 0; i < 260 && !k.still; i++) advance(k, id, world); return k.pos }

/* 检查用：陷进地面或盒子最深多少 */
export function sunk(g, id, world) {
  const F = form(id), boxes = world.around(g.c[0], g.c[1], g.c[2], 0.9); let d = 0
  for (const a of F.P) { const r = rot(g.q, a), p = [g.c[0] + r[0], g.c[1] + r[1], g.c[2] + r[2]]; if (world.land) d = max(d, world.land.at(p[0], p[2]) - p[1]); for (const b of boxes) { const x = p[0] - b.c[0], z = p[2] - b.c[2]; d = max(d, min(b.h[0] - abs(x * b.cos - z * b.sin), b.h[1] - abs(p[1] - b.c[1]), b.h[2] - abs(x * b.sin + z * b.cos))) } }
  return d
}
