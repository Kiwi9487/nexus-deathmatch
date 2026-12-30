/* 布娃娃：十三块有质量、有转动惯量的骨头，用关节连起来，关节只能转到人能做到的角度。
 * 每步很短（1/480 秒），逐个满足约束（XPBD 小步长解法），所以不抖、不拉长、不穿进墙和地面。
 * 刚中弹时肌肉还绷着，按死法在零点几秒里松掉，于是先踉跄再瘫倒。只管表现，不影响胜负；不依赖 three.js，node 里可以直接测。
 *
 * 坐标约定：每块骨头的朝向 q 是“相对绑定姿势的世界旋转”，绑定姿势里模型面朝 +Z、左手在 +X。 */

const H = 1 / 480, G = 13.5                     // 重力比真实略大，和游戏里跳跃、下落的节奏一致
const MU = 0.75                                 // 衣服和地面的摩擦
const SKIN = 0.025                              // 离墙留的缝：看得见的墙面常有凸出来的边线，比碰撞盒厚一点
const { abs, min, max, sqrt, sin, cos, exp, atan2, hypot, PI } = Math

/* ---------- 小工具：结果写进这几个临时变量，避免每步都产生垃圾 ---------- */
let ox = 0, oy = 0, oz = 0
function rot(b, x, y, z) { const { qx, qy, qz, qw } = b, a = 2 * (qy * z - qz * y), c = 2 * (qz * x - qx * z), d = 2 * (qx * y - qy * x); ox = x + qw * a + qy * d - qz * c; oy = y + qw * c + qz * a - qx * d; oz = z + qw * d + qx * c - qy * a }
function inv(b, x, y, z) { const qx = -b.qx, qy = -b.qy, qz = -b.qz, qw = b.qw, a = 2 * (qy * z - qz * y), c = 2 * (qz * x - qx * z), d = 2 * (qx * y - qy * x); ox = x + qw * a + qy * d - qz * c; oy = y + qw * c + qz * a - qx * d; oz = z + qw * d + qx * c - qy * a }
export const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]
export const conj = (q) => [-q[0], -q[1], -q[2], q[3]]
const norm = (v) => { const l = hypot(...v) || 1; return v.map((x) => x / l) }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], mid = (a, b, k = 0.5) => a.map((v, i) => v + (b[i] - v) * k)
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x)
const quat = (b) => [b.qx, b.qy, b.qz, b.qw]

/* 转动惯量的倒数乘向量：绕骨头长轴转得快，横着转得慢 */
let ix = 0, iy = 0, iz = 0
function invI(b, x, y, z) { const d = (b.wa - b.wp) * (x * b.ax + y * b.ay + z * b.az); ix = b.wp * x + b.ax * d; iy = b.wp * y + b.ay * d; iz = b.wp * z + b.az * d }
function axis(b) { rot(b, b.lx, b.ly, b.lz); b.ax = ox; b.ay = oy; b.az = oz }
function spin(b, x, y, z) {
  const { qx, qy, qz, qw } = b; b.qx += 0.5 * (x * qw + y * qz - z * qy); b.qy += 0.5 * (y * qw + z * qx - x * qz); b.qz += 0.5 * (z * qw + x * qy - y * qx); b.qw += 0.5 * (-x * qx - y * qy - z * qz)
  const l = 1 / sqrt(b.qx * b.qx + b.qy * b.qy + b.qz * b.qz + b.qw * b.qw); b.qx *= l; b.qy *= l; b.qz *= l; b.qw *= l
}
/* 在力臂 r 处沿 n 推 b 时，它有多容易动 */
function ease(b, rx, ry, rz, nx, ny, nz) { const x = ry * nz - rz * ny, y = rz * nx - rx * nz, z = rx * ny - ry * nx; invI(b, x, y, z); return b.im + x * ix + y * iy + z * iz }
function push(b, rx, ry, rz, px, py, pz) { b.x += px * b.im; b.y += py * b.im; b.z += pz * b.im; invI(b, ry * pz - rz * py, rz * px - rx * pz, rx * py - ry * px); spin(b, ix, iy, iz) }
/* 把 b 相对 a 转 (x,y,z) 弧度，按惯量分摊 */
function twist(a, b, x, y, z) {
  const t = sqrt(x * x + y * y + z * z); if (t < 1e-7) return; const nx = x / t, ny = y / t, nz = z / t
  invI(a, nx, ny, nz); const wa = nx * ix + ny * iy + nz * iz; invI(b, nx, ny, nz); const l = t / (wa + nx * ix + ny * iy + nz * iz)
  const bx = ix, by = iy, bz = iz; invI(a, nx, ny, nz); spin(a, -ix * l, -iy * l, -iz * l); spin(b, bx * l, by * l, bz * l)
}

/* ---------- 人体 ---------- */
/* 骨头：质量（千克，含装备）、碰撞球；joints：关节能转的范围（弧度）。坐标都是绑定姿势里的位置 */
function build(p) {
  const L = {}, S = {}                          // L：骨头的长轴两端；S：碰撞球 [位置, 半径]
  const c = (a, b, k) => mid(p[a], p[b], k), up = (v, x, y, z) => [v[0] + x, v[1] + y, v[2] + z]
  L.pel = [p.Pelvis, p.Spine, 13, 0.14]; S.pel = [[up(p.Pelvis, 0.075, 0, -0.015), 0.115], [up(p.Pelvis, -0.075, 0, -0.015), 0.115], [up(p.Spine, 0, 0.03, 0.0), 0.13]]
  L.chest = [p.Spine1, p.Neck, 24, 0.17]; S.chest = [[up(p.Spine1, 0, 0.02, 0.005), 0.14], [up(p.Spine2, 0.075, 0.02, 0.0), 0.145], [up(p.Spine2, -0.075, 0.02, 0.0), 0.145], [up(p.Neck, 0.11, -0.085, -0.02), 0.085], [up(p.Neck, -0.11, -0.085, -0.02), 0.085]]
  const top = up(p.Head, 0, 0.17, 0.02); L.head = [p.Head, top, 5.5, 0.11]; S.head = [[up(p.Head, 0, 0.085, 0.022), 0.115], [up(p.Head, 0, 0.12, -0.005), 0.12]]
  for (const s of ['L', 'R']) {
    const k = s.toLowerCase(), hand = add(p[s + 'Hand'], norm(sub(p[s + 'Hand'], p[s + 'Forearm'])), 0.09), toe = up(p[s + 'Toe0'], 0, 0.012, 0.045), heel = up(p[s + 'Foot'], 0, -0.045, -0.035)
    L[k + 'ua'] = [p[s + 'UpperArm'], p[s + 'Forearm'], 2.6, 0.055]; S[k + 'ua'] = [[c(s + 'UpperArm', s + 'Forearm', 0.35), 0.062], [c(s + 'UpperArm', s + 'Forearm', 0.9), 0.052]]
    L[k + 'fa'] = [p[s + 'Forearm'], p[s + 'Hand'], 2.2, 0.045]; S[k + 'fa'] = [[c(s + 'Forearm', s + 'Hand', 0.45), 0.046], [p[s + 'Hand'], 0.037], [hand, 0.034]]
    L[k + 'th'] = [p[s + 'Thigh'], p[s + 'Calf'], 9.5, 0.085]; S[k + 'th'] = [[c(s + 'Thigh', s + 'Calf', 0.4), 0.088], [c(s + 'Thigh', s + 'Calf', 0.97), 0.068]]
    L[k + 'ca'] = [p[s + 'Calf'], p[s + 'Foot'], 4.4, 0.06]; S[k + 'ca'] = [[c(s + 'Calf', s + 'Foot', 0.4), 0.062], [c(s + 'Calf', s + 'Foot', 0.93), 0.05]]
    L[k + 'ft'] = [heel, toe, 1.6, 0.05]; S[k + 'ft'] = [[heel, 0.043], [toe, 0.036]]
  }
  return { L, S }
}
/* 参照“骨头名: 哪块、关节在哪”，供外面把结果写回骨架 */
export const DRIVE = { pel: 'Pelvis', chest: 'Spine2', head: 'Head', lua: 'LUpperArm', lfa: 'LForearm', rua: 'RUpperArm', rfa: 'RForearm', lth: 'LThigh', lca: 'LCalf', lft: 'LFoot', rth: 'RThigh', rca: 'RCalf', rft: 'RFoot' }

/* 不同的死法：force 推得多狠（米/秒），lift 往上带多少，tone 腿、躯干、手臂的肌肉多久松掉（秒），fold 身体蜷起来的程度 */
const CLS = { sidearm: 1.8, smg: 2.0, rifle: 2.8, heavy: 3.2, sniper: 5.0, shotgun: 5.6, melee: 1.2, item: 6.5 }      // 比真实的重一截，每一枪都看得出把人打飞出去的劲
export function blow({ cls = 'rifle', zone = 'body', dist = 8, heavy = false, scale = 1 }) {
  let force = CLS[cls] ?? 1.2; if (cls === 'shotgun') force *= clamp(1.12 - dist / 26, 0.34, 1); if (cls === 'melee' && heavy) force = 2.6; force *= scale
  const big = clamp((force - 2.5) / 2.4, 0, 1), head = zone === 'head', legs = zone === 'legs'
  return { force: force * (head ? 0.85 : legs ? 0.6 : 1), lift: 0.13 + big * 0.25, big, zone, tone: head ? [0.05, 0.07, 0.04] : legs ? [0.03, 0.42, 0.45] : [0.16 + big * 0.12, 0.34, 0.30], fold: head ? 0 : legs ? 0.25 : 0.5 * (1 - big) }
}

export class Ragdoll {
  /* world 碰撞世界；rest 骨架绑定姿势 {骨头名: [x,y,z]}；pose(骨头名) 返回死亡瞬间的 { p, q } 世界坐标；vel 整体速度 */
  constructor(world, rest, pose, vel, rnd = Math.random) {
    this.world = world; this.age = 0; this.acc = 0; this.asleep = false; this.rnd = rnd; this.boxes = []; this.scan = 0
    const { L, S } = build(rest), B = this.b = {}; this.rest = rest; this.list = []
    for (const k in L) {
      const [a, e, m, r] = L[k], o = mid(a, e), l = hypot(...sub(e, a)), n = norm(sub(e, a)), J = DRIVE[k], j = rest[J], { p, q } = pose(J)
      const b = B[k] = { k, o, x: 0, y: 0, z: 0, qx: q[0], qy: q[1], qz: q[2], qw: q[3], vx: vel[0], vy: vel[1], vz: vel[2], wx: 0, wy: 0, wz: 0, im: 1 / m, m, wp: 1 / (m * (l * l / 12 + r * r / 4) * 1.7), wa: 1 / (m * r * r * 0.5 * 2.6), lx: n[0], ly: n[1], lz: n[2], ax: 0, ay: 0, az: 0, px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, rw: 1, jo: sub(j, o), S: [] }
      rot(b, ...sub(o, j)); b.x = p[0] + ox; b.y = p[1] + oy; b.z = p[2] + oz; axis(b); this.list.push(b)
      for (const [c, rad] of S[k]) { const t = sub(c, o); rot(b, ...t); b.S.push({ x: t[0], y: t[1], z: t[2], r: rad, b, cx: b.x + ox, cy: b.y + oy, cz: b.z + oz, sx: 0, sy: 0, sz: 0, tx: 0, ty: 0, tz: 0, on: false }) }
    }
    // 起点：胸口是安全的；手脚伸进墙里的，从胸口出发往外找，挡住了就算在墙这一侧
    const h = B.chest; for (const b of this.list) for (const s of b.S) { s.sx = h.x; s.sy = h.y; s.sz = h.z }
    this._joints(rest, pose); this._pairs(); this.gun = null; this.tone = [0.2, 0.3, 0.3]; this.fold = 0; this.jerk = []
  }
  _joints(p, pose) {
    const B = this.b, J = this.j = [], rel = (a, b) => mul(conj(quat(a)), quat(b))
    const joint = (a, b, at, o) => {
      const A = B[a], C = B[b], w = pose(at.w || DRIVE[b]).p, pt = at.p; inv(A, w[0] - A.x, w[1] - A.y, w[2] - A.z); const from = [ox, oy, oz], to = sub(pt, A.o), rb = sub(pt, C.o)
      const q = rel(A, C); J.push({ A, B: C, a0: from, a1: to, a: from.slice(), b: rb, q0: q, qt: q.slice(), ...o, slack: 0 })
    }
    const s2 = (s) => (s === 'L' ? 1 : -1)
    // 腰：离胸椎中段一半的地方；脖子；肩、肘、髋、膝、踝
    { const m = p.Spine1, A = pose('Spine1').p; joint('pel', 'chest', { p: m, w: 'Spine1' }, { g: 1, ax: [0, 1, 0], mid: norm([0, 1, 0.16]), cone: 0.72, tw: [-0.55, 0.55], damp: 5 }); void A }
    joint('chest', 'head', { p: p.Head }, { g: 1, ax: [0, 1, 0], mid: norm([0, 1, 0.12]), cone: 0.80, tw: [-1.05, 1.05], damp: 5 })
    for (const s of ['L', 'R']) {
      const k = s.toLowerCase(), x = s2(s), u = norm(sub(p[s + 'Forearm'], p[s + 'UpperArm'])), f = norm(sub(p[s + 'Hand'], p[s + 'Forearm'])), th = norm(sub(p[s + 'Calf'], p[s + 'Thigh'])), ca = norm(sub(p[s + 'Foot'], p[s + 'Calf']))
      joint('chest', k + 'ua', { p: p[s + 'UpperArm'] }, { g: 2, ax: u, mid: norm([x * 0.55, -0.42, 0.72]), cone: 1.72, tw: [-1.25, 1.25], damp: 3 })
      joint(k + 'ua', k + 'fa', { p: p[s + 'Forearm'] }, { g: 2, hinge: norm(cross(u, f)), lo: -0.42, hi: 2.05, damp: 3 })
      joint('pel', k + 'th', { p: p[s + 'Thigh'] }, { g: 0, ax: th, mid: norm([x * 0.30, -0.70, 0.72]), cone: 1.12, tw: [-0.5, 0.5], damp: 5 })
      joint(k + 'th', k + 'ca', { p: p[s + 'Calf'] }, { g: 0, hinge: norm(cross(th, ca)), lo: -0.10, hi: 2.35, damp: 5 })
      joint(k + 'ca', k + 'ft', { p: p[s + 'Foot'] }, { g: 0, ax: norm(sub(p[s + 'Toe0'], p[s + 'Foot'])), mid: norm([x * 0.25, -0.80, 0.62]), cone: 0.55, tw: [-0.35, 0.35], damp: 8 })
    }
    for (const j of J) if (j.hinge) { const n = j.hinge, u = norm(cross(n, abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])); j.u = u; j.v = cross(n, u) }
  }
  /* 自己的手臂和身子、两条腿之间也不能互相穿过；一开始就挨着的，允许慢慢分开 */
  _pairs() {
    const B = this.b, P = this.pairs = [], put = (a, b, k = 0.94) => { for (const s of B[a].S) for (const t of B[b].S) P.push({ s, t, d: (s.r + t.r) * k, d0: min((s.r + t.r) * k, hypot(s.cx - t.cx, s.cy - t.cy, s.cz - t.cz)) }) }
    for (const k of ['l', 'r']) { for (const t of ['pel', 'chest', 'head', 'lth', 'rth']) put(k + 'fa', t); put(k + 'ca', 'pel', 0.8); put(k + 'ua', 'pel', 0.8); { const e = B[k + 'ua'].S[1]; for (const t of B.chest.S.slice(0, 3)) P.push({ s: e, t, d: (e.r + t.r) * 0.9, d0: min((e.r + t.r) * 0.9, hypot(e.cx - t.cx, e.cy - t.cy, e.cz - t.cz)) }) } }
    for (const [a, b] of [['lth', 'rth'], ['lth', 'rca'], ['lca', 'rth'], ['lca', 'rca'], ['lca', 'rft'], ['lft', 'rca'], ['lft', 'rft'], ['lfa', 'rfa'], ['lth', 'chest'], ['rth', 'chest']]) put(a, b, a === 'lth' && b === 'rth' ? 0.85 : 0.9)
  }

  /* 致命一击：at 弹着点，dir 子弹方向，B 是 blow() 的结果 */
  hit(at, dir, B) {
    this.tone = B.tone.map((t) => t * (0.8 + this.rnd() * 0.5)); this.fold = B.fold; this.big = B.big
    const f = B.force * (0.9 + this.rnd() * 0.2), d = norm([dir[0], dir[1] * 0.4 + B.lift, dir[2]]), W = { head: { head: 1.5, chest: 0.9, pel: 0.6 }, body: { chest: 1.3, pel: 0.95, head: 0.8 }, legs: { pel: 0.6, chest: 0.4, lth: 1, rth: 1 } }[B.zone]
    // 大部分推力分给整个躯干，剩下的打在中弹的那块骨头上，于是身体会朝正确的方向拧过去
    for (const b of this.list) { const k = f * (W[b.k] ?? 0.55); b.vx += d[0] * k; b.vy += d[1] * k; b.vz += d[2] * k }
    const near = this._near(at, B.zone); this._impulse(near, at, d, f * (B.zone === 'head' ? 2.6 : B.zone === 'legs' ? 5 : 9) * (0.6 + near.m / 24))
    // 每次都有一点随机的侧向和扭转，不会每个人都倒成一个样
    const r = (k) => (this.rnd() - 0.5) * k, y = r(2.4) * (0.5 + B.big); for (const k of ['pel', 'chest', 'head']) { this.b[k].wy += y; this.b[k].vx += r(0.25); this.b[k].vz += r(0.25) }
    this.knee = [r(1) + 0.5, r(1) + 0.5]
  }
  /* 已经倒下后又被打中：抽动一下 */
  poke(at, dir, k) { const b = this._near(at); this._impulse(b, at, norm([dir[0], dir[1] * 0.5 + 0.15, dir[2]]), k * min(b.m, 9)); this.b.chest.vx += dir[0] * k * 0.12; this.b.chest.vz += dir[2] * k * 0.12; this.wake() }
  wake() { this.asleep = false; this.stir = 0.7 }
  _near(at, zone) { const pick = zone === 'head' ? ['head'] : zone === 'legs' ? ['lth', 'rth', 'lca', 'rca'] : zone === 'body' ? ['chest', 'pel'] : null; let best = null, d = Infinity; for (const b of this.list) { if (pick && !pick.includes(b.k)) continue; for (const s of b.S) { const l = hypot(s.cx - at[0], s.cy - at[1], s.cz - at[2]) - s.r; if (l < d) { d = l; best = b } } } return best }
  _impulse(b, at, d, J) { const rx = clamp(at[0] - b.x, -0.3, 0.3), ry = clamp(at[1] - b.y, -0.3, 0.3), rz = clamp(at[2] - b.z, -0.3, 0.3); b.vx += d[0] * J * b.im; b.vy += d[1] * J * b.im; b.vz += d[2] * J * b.im; invI(b, ry * d[2] - rz * d[1], rz * d[0] - rx * d[2], rx * d[1] - ry * d[0]); const l = J * 0.5; b.wx += clamp(ix * l, -14, 14); b.wy += clamp(iy * l, -14, 14); b.wz += clamp(iz * l, -14, 14) }
  /* 射线打不打得到这具尸体 */
  ray(o, d, far) { let t = far; const c = this.b.pel, l = (c.x - o[0]) * d[0] + (c.y - o[1]) * d[1] + (c.z - o[2]) * d[2]; if (l < -2 || l > far + 2 || (c.x - o[0] - d[0] * l) ** 2 + (c.y - o[1] - d[1] * l) ** 2 + (c.z - o[2] - d[2] * l) ** 2 > 2.2) return null; for (const b of this.list) for (const s of b.S) { const x = s.cx - o[0], y = s.cy - o[1], z = s.cz - o[2], m = x * d[0] + y * d[1] + z * d[2], q = x * x + y * y + z * z - m * m, r = s.r * 1.05; if (q < r * r) { const k = m - sqrt(r * r - q); if (k > 0 && k < t) t = k } } return t < far ? t : null }

  /* 枪：几个角点代表它的外形，先攥在右手里，过一会儿松开。box 是枪本地坐标的包围盒 [min, max] */
  arm({ p, q, box, hold = 0.3 }) {
    const [a, b] = box, m = 3.4, l = max(b[2] - a[2], 0.2), o = mid(a, b), h = max(0.012, (b[0] - a[0]) * 0.36), B = { k: 'gun', o, qx: q[0], qy: q[1], qz: q[2], qw: q[3], im: 1 / m, m, wp: 1 / (m * l * l / 12 * 1.4), wa: 1 / (m * 0.006), lx: 0, ly: 0, lz: 1, ax: 0, ay: 0, az: 1, px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, rw: 1, wx: 0, wy: 0, wz: 0, S: [] }
    rot(B, ...o); B.x = p[0] + ox; B.y = p[1] + oy; B.z = p[2] + oz; const f = this.b.rfa; B.vx = f.vx; B.vy = f.vy; B.vz = f.vz; axis(B)
    const y1 = b[1] - 0.012, y0 = a[1] + 0.012, ym = o[1] + (y1 - o[1]) * 0.4
    for (const [x, y, z] of [[1, ym, a[2]], [-1, ym, a[2]], [1, ym, b[2]], [-1, ym, b[2]], [1, y0, o[2]], [-1, y0, o[2]], [1, y1, o[2]], [-1, y1, o[2]]]) { const c = this.b.chest, t = [x * h - 0 + o[0], y, z + (z === a[2] ? 0.012 : z === b[2] ? -0.012 : 0)].map((v, i) => v - o[i]); B.S.push({ x: t[0], y: t[1], z: t[2], r: 0.012, b: B, cx: 0, cy: 0, cz: 0, sx: c.x, sy: c.y, sz: c.z, tx: 0, ty: 0, tz: 0, on: false }) }
    this.gun = B; this.list.push(B); this.hold = hold; const hd = f.S[1]; inv(B, hd.cx - B.x, hd.cy - B.y, hd.cz - B.z); this.grip = { a: [hd.x, hd.y, hd.z], b: [ox, oy, oz], q: mul(conj(quat(f)), quat(B)) }
  }

  /* 推进 dt 秒；睡着了就什么都不算 */
  step(dt) {
    this.age += dt; if (this.asleep) return false
    this.acc = min(this.acc + dt, 0.06); this.scan -= dt; if (this.scan <= 0) { this._gather(); this.scan = 0.03 }
    while (this.acc >= H) { this.acc -= H; this._sub(H) }
    for (const b of this.list) if (!Number.isFinite(b.x + b.qx)) { this.broken = this.asleep = true; return false }
    // 四分之一秒里哪儿都没挪过几毫米，就算躺稳了：看位移而不看速度，被约束来回拉扯的微小颤动不会让它一直算下去
    this.look = (this.look || 0) - dt
    if (this.look <= 0) { this.look = 0.25; let m = 0; for (const b of this.list) for (const s of b.S) { m = max(m, abs(s.cx - (s.mx ?? 1e3)), abs(s.cy - s.my), abs(s.cz - s.mz)); s.mx = s.cx; s.my = s.cy; s.mz = s.cz } this.slow = this.age > 1.6 && m < 0.07; if (this.age > 0.8 && (m < (this.age > 3 ? 0.012 : 0.005) || this.age > 8 && !this.stir)) this.asleep = true }
    this.stir = max(0, (this.stir || 0) - dt); return true
  }
  /* 附近可能碰到的盒子，每 30 毫秒找一次 */
  _gather() {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (const b of this.list) { const e = 0.5 + 0.06 * hypot(b.vx, b.vy, b.vz); x0 = min(x0, b.x - e); x1 = max(x1, b.x + e); y0 = min(y0, b.y - e); y1 = max(y1, b.y + e); z0 = min(z0, b.z - e); z1 = max(z1, b.z + e) }
    this.boxes = this.world.boxes.filter((b) => b.mat !== 'water' && b.x0 < x1 && b.x1 > x0 && b.z0 < z1 && b.z1 > z0 && b.y0 < y1 && b.y1 > y0)
  }

  _sub(h) {
    const t = this.age, L = this.list, C = this.b.chest, P = this.b.pel
    // 躯干已经躺下不动了，还在晃的手脚就越来越沉，不会突然甩一下；躯干还在滚、还在往下掉时不管
    this.calm = this.stir > 0 || t < 0.5 ? 0 : clamp((this.calm || 0) + (max(hypot(C.vx, C.vy, C.vz), hypot(P.vx, P.vy, P.vz)) < 0.45 ? h / 0.45 : -h / 0.15), 0, 1)
    const c = this.calm, wear = exp(-h * ((t > 1.3 && !(this.stir > 0) ? 3.2 : 0.25) + c * 9)), wearW = exp(-h * ((t > 1.3 && !(this.stir > 0) ? 7 : 1.2) + c * 16))
    for (const b of L) {
      b.px = b.x; b.py = b.y; b.pz = b.z; b.rx = b.qx; b.ry = b.qy; b.rz = b.qz; b.rw = b.qw
      for (const s of b.S) { s.tx = s.cx; s.ty = s.cy; s.tz = s.cz; s.on = false }
      b.vx *= wear; b.vz *= wear; b.vy = b.vy * wear - G * h; b.wx *= wearW; b.wy *= wearW; b.wz *= wearW
      b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h; spin(b, b.wx * h, b.wy * h, b.wz * h); axis(b)
    }
    for (const j of this.j) this._solve(j, h, t)
    if (this.gun) { if (t < this.hold) this._grip(); else if (!this.loose) { this.loose = true; const g = this.gun, r = () => this.rnd() - 0.5; g.wx += r() * 5; g.wy += r() * 5; g.wz += r() * 5; g.vy += 0.4 } }
    for (const b of L) this._place(b); this._self(h); for (const b of L) this._touch(b, h)
    // 躺在斜坡上时，关节和接触点来回拉扯会让整个人慢慢往下溜。已经挪得很慢了（slow），就把每一步的位移越收越小，直到停住
    this.held = this.stir > 0 ? 0 : clamp((this.held || 0) + (this.slow ? h / 0.8 : -h / 0.2), 0, 1)
    if (this.held > 0) {
      const k = 1 - this.held, q = this.held
      for (const b of L) { b.x = b.px + (b.x - b.px) * k; b.y = b.py + (b.y - b.py) * k; b.z = b.pz + (b.z - b.pz) * k; b.qx += (b.rx - b.qx) * q; b.qy += (b.ry - b.qy) * q; b.qz += (b.rz - b.qz) * q; b.qw += (b.rw - b.qw) * q; const l = 1 / sqrt(b.qx * b.qx + b.qy * b.qy + b.qz * b.qz + b.qw * b.qw); b.qx *= l; b.qy *= l; b.qz *= l; b.qw *= l; axis(b); this._place(b) }
    }
    const hi = 1 / h
    for (const b of L) {
      b.vx = (b.x - b.px) * hi; b.vy = (b.y - b.py) * hi; b.vz = (b.z - b.pz) * hi
      // 这一步转了多少
      const x = -b.rx, y = -b.ry, z = -b.rz, w = b.rw, k = (b.qw * w - b.qx * x - b.qy * y - b.qz * z) < 0 ? -2 * hi : 2 * hi
      b.wx = (b.qw * x + b.qx * w + b.qy * z - b.qz * y) * k; b.wy = (b.qw * y - b.qx * z + b.qy * w + b.qz * x) * k; b.wz = (b.qw * z + b.qx * y - b.qy * x + b.qz * w) * k
      const v = sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz), m = sqrt(b.wx * b.wx + b.wy * b.wy + b.wz * b.wz); if (v > 11) { const q = 11 / v; b.vx *= q; b.vy *= q; b.vz *= q } if (m > 22) { const q = 22 / m; b.wx *= q; b.wy *= q; b.wz *= q }
    }
    // 关节里的阻力：相对转速慢慢消掉，不会像绳子一样甩来甩去
    for (const j of this.j) { const { A, B } = j, k = 1 - exp(-h * j.damp * (t > 1 ? 3 : 1)), x = (B.wx - A.wx) * k, y = (B.wy - A.wy) * k, z = (B.wz - A.wz) * k, s = A.wp + B.wp, a = A.wp / s, c = B.wp / s; A.wx += x * a; A.wy += y * a; A.wz += z * a; B.wx -= x * c; B.wy -= y * c; B.wz -= z * c }
  }
  _place(b) { for (const s of b.S) { rot(b, s.x, s.y, s.z); s.cx = b.x + ox; s.cy = b.y + oy; s.cz = b.z + oz } }

  _solve(j, h, t) {
    const { A, B } = j
    // 肌肉：把关节往目标姿势拉，越到后面越松
    const T = this.tone[j.g], m = T > 0 ? exp(-((t / T) ** 2)) : 0
    if (m > 0.02) {
      const q = j.qt, a = quat(A), g = mul(a, q), e = mul(g, conj(quat(B))), s = e[3] < 0 ? -2 : 2, k = (1 - exp(-h * 34 * m)); twist(A, B, e[0] * s * k, e[1] * s * k, e[2] * s * k)
    }
    if (j.hinge) {
      const [nx, ny, nz] = j.hinge; rot(A, nx, ny, nz); const ax = ox, ay = oy, az = oz; rot(B, nx, ny, nz); twist(A, B, oy * az - oz * ay, oz * ax - ox * az, ox * ay - oy * ax)      // 只能绕一根轴弯
      rot(A, nx, ny, nz); const px = ox, py = oy, pz = oz; rot(A, ...j.u); const ux = ox, uy = oy, uz = oz; rot(A, ...j.v); const vx = ox, vy = oy, vz = oz; rot(B, ...j.u); const an = atan2(ox * vx + oy * vy + oz * vz, ox * ux + oy * uy + oz * uz)
      this._limit(j, A, B, px, py, pz, an < -2.6 ? an + 2 * PI : an, j.lo, j.hi, h)
    } else {
      const [ax, ay, az] = j.ax; rot(A, ...j.mid); const mx = ox, my = oy, mz = oz; rot(B, ax, ay, az); const dx = ox, dy = oy, dz = oz
      // 摆动：骨头方向离中间方向不能超过 cone
      const c = clamp(mx * dx + my * dy + mz * dz, -1, 1), an = Math.acos(c); if (an > j.cone) { let nx = dy * mz - dz * my, ny = dz * mx - dx * mz, nz = dx * my - dy * mx; const l = sqrt(nx * nx + ny * ny + nz * nz); if (l > 1e-5) { const k = min(an - j.cone, 2.2 * h + (an - j.cone) * 0.05) / l; twist(A, B, nx * k, ny * k, nz * k) } }
      // 拧转：绕骨头自己的轴
      const q = mul(conj(quat(A)), quat(B)), v = q[0] * ax + q[1] * ay + q[2] * az; let tw = 2 * atan2(v, q[3]); if (tw > PI) tw -= 2 * PI; else if (tw < -PI) tw += 2 * PI
      rot(B, ax, ay, az); this._limit(j, A, B, ox, oy, oz, tw, j.tw[0], j.tw[1], h)
    }
    // 关节连在一起。锁骨、脖子在动作里各有各的角度，先按死亡瞬间的位置接上，再滑回骨架本来的位置，画面不会跳
    const s = min(1, t / 0.35), e = s * s * (3 - 2 * s), a = j.a; if (e < 1 || !j.done) { for (let i = 0; i < 3; i++) a[i] = j.a0[i] + (j.a1[i] - j.a0[i]) * e; j.done = e >= 1 }
    rot(A, a[0], a[1], a[2]); const rx = ox, ry = oy, rz = oz; rot(B, j.b[0], j.b[1], j.b[2]); const x = B.x + ox - A.x - rx, y = B.y + oy - A.y - ry, z = B.z + oz - A.z - rz, d = sqrt(x * x + y * y + z * z); if (d < 1e-7) return
    const nx = x / d, ny = y / d, nz = z / d, sx = ox, sy = oy, sz = oz, l = d / (ease(A, rx, ry, rz, nx, ny, nz) + ease(B, sx, sy, sz, nx, ny, nz)); push(A, rx, ry, rz, nx * l, ny * l, nz * l); push(B, sx, sy, sz, -nx * l, -ny * l, -nz * l)
  }
  /* 超出范围就转回来；一次转得不快，死亡瞬间本来就超出的姿势会平滑收回 */
  _limit(j, A, B, x, y, z, an, lo, hi, h) { const over = an > hi ? an - hi : an < lo ? an - lo : 0; if (!over) return; const k = clamp(over, -(2.2 * h + abs(over) * 0.05), 2.2 * h + abs(over) * 0.05); twist(A, B, -x * k, -y * k, -z * k) }
  _grip() {
    const f = this.b.rfa, g = this.gun, K = this.grip, e = mul(mul(quat(f), K.q), conj(quat(g))), s = (e[3] < 0 ? -2 : 2) * 0.2; twist(f, g, e[0] * s, e[1] * s, e[2] * s)
    rot(f, ...K.a); const rx = ox, ry = oy, rz = oz; rot(g, ...K.b); const sx = ox, sy = oy, sz = oz, x = g.x + sx - f.x - rx, y = g.y + sy - f.y - ry, z = g.z + sz - f.z - rz, d = sqrt(x * x + y * y + z * z); if (d < 1e-6) return
    const nx = x / d, ny = y / d, nz = z / d, l = d / (ease(f, rx, ry, rz, nx, ny, nz) + ease(g, sx, sy, sz, nx, ny, nz)); push(f, rx, ry, rz, nx * l, ny * l, nz * l); push(g, sx, sy, sz, -nx * l, -ny * l, -nz * l)
  }
  _self(h) {
    const open = min(1, this.age / 0.5)
    for (const p of this.pairs) {
      const { s, t } = p, x = t.cx - s.cx, y = t.cy - s.cy, z = t.cz - s.cz, q = x * x + y * y + z * z, D = p.d0 + (p.d - p.d0) * open; if (q >= D * D || q < 1e-8) continue
      const d = sqrt(q), nx = x / d, ny = y / d, nz = z / d, A = s.b, B = t.b, rx = s.cx - A.x, ry = s.cy - A.y, rz = s.cz - A.z, ux = t.cx - B.x, uy = t.cy - B.y, uz = t.cz - B.z, l = min(D - d, 1.5 * h) / (ease(A, rx, ry, rz, nx, ny, nz) + ease(B, ux, uy, uz, nx, ny, nz))
      push(A, rx, ry, rz, -nx * l, -ny * l, -nz * l); push(B, ux, uy, uz, nx * l, ny * l, nz * l); this._place(A); this._place(B)
    }
  }

  /* 碰地面和墙：先把球推出来，再按压力算摩擦 */
  _touch(b, h) {
    const land = this.world.land
    for (const s of b.S) {
      let clear = true
      if (land) {
        // 坡上最近的点不在正下方：竖着量还没碰到时，斜着量可能已经陷进去了，先放宽再按法线算
        const g = land.at(s.cx, s.cz), dy = g - (s.cy - s.r * 1.6); if (dy > 0 && g > -90) { const n = land.normal(s.cx, s.cz), d = (g - s.cy) * n[1] + s.r; if (d > 0) { this._press(b, s, n[0], n[1], n[2], d, h); if (d > s.r) clear = false } }
      }
      for (const w of this.boxes) {
        const x = s.cx, y = s.cy, z = s.cz, r = s.r + SKIN, far = abs(s.sx - x) + abs(s.sy - y) + abs(s.sz - z) > r
        if (!far && (x < w.x0 - r || x > w.x1 + r || y < w.y0 - r || y > w.y1 + r || z < w.z0 - r || z > w.z1 + r)) continue
        const c0 = w.cos, s0 = w.sin, X = x - w.c[0], Z = z - w.c[2], lx = X * c0 - Z * s0, ly = y - w.c[1], lz = X * s0 + Z * c0, hx = w.h[0], hy = w.h[1], hz = w.h[2]
        const qx = clamp(lx, -hx, hx), qy = clamp(ly, -hy, hy), qz = clamp(lz, -hz, hz); let nx = lx - qx, ny = ly - qy, nz = lz - qz, d = nx * nx + ny * ny + nz * nz, deep
        const inside = d < 1e-12
        if (inside || far) {
          // 从上一个安全的位置走过来，先碰到的是哪个面，就从那个面推回去
          const sX = s.sx - w.c[0], sZ = s.sz - w.c[2], a = [sX * c0 - sZ * s0, s.sy - w.c[1], sX * s0 + sZ * c0], e = [lx, ly, lz], H3 = [hx, hy, hz]; let t0 = 0, t1 = 1, face = -1, ok = true
          for (let i = 0; i < 3; i++) { const v = e[i] - a[i]; if (abs(v) < 1e-9) { if (abs(a[i]) > H3[i]) { ok = false; break } continue } let p = (-H3[i] - a[i]) / v, q = (H3[i] - a[i]) / v; if (p > q) { const k = p; p = q; q = k } if (p > t0) { t0 = p; face = i } if (q < t1) t1 = q; if (t0 > t1) { ok = false; break } }
          if (ok && face >= 0) { const sg = a[face] > 0 ? 1 : -1; nx = ny = nz = 0; if (face === 0) nx = sg; else if (face === 1) ny = sg; else nz = sg; deep = H3[face] - sg * e[face] + r; clear = false } else if (inside) {
            const px = hx - abs(lx), py = hy - ly, pz = hz - abs(lz); nx = ny = nz = 0; if (py < min(px, pz) * 1.5) { ny = 1; deep = py + r } else if (px < pz) { nx = lx > 0 ? 1 : -1; deep = px + r } else { nz = lz > 0 ? 1 : -1; deep = pz + r } clear = false
          } else if (d < r * r) { d = sqrt(d); nx /= d; ny /= d; nz /= d; deep = r - d } else continue
        } else if (d < r * r) { d = sqrt(d); nx /= d; ny /= d; nz /= d; deep = r - d } else continue
        if (abs(ny) > 0.5 && (deep -= SKIN) <= 0) continue; this._press(b, s, nx * c0 + nz * s0, ny, -nx * s0 + nz * c0, deep, h)
      }
      if (clear) { s.sx = s.cx; s.sy = s.cy; s.sz = s.cz }
    }
  }
  _press(b, s, nx, ny, nz, deep, h) {
    // 一开始就陷进墙里的手脚慢慢推出来，不会弹飞
    const d = min(deep, 3.5 * h + max(0, deep - 0.02) * 0.02 + max(0, -((s.cx - s.tx) * nx + (s.cy - s.ty) * ny + (s.cz - s.tz) * nz)))
    let rx = s.cx - nx * s.r - b.x, ry = s.cy - ny * s.r - b.y, rz = s.cz - nz * s.r - b.z; const l = d / ease(b, rx, ry, rz, nx, ny, nz); push(b, rx, ry, rz, nx * l, ny * l, nz * l); s.on = true; this._place(b)
    // 接触点这一步滑了多少：在摩擦力允许的范围内拉回去
    let tx = s.cx - s.tx, ty = s.cy - s.ty, tz = s.cz - s.tz; const k = tx * nx + ty * ny + tz * nz; tx -= nx * k; ty -= ny * k; tz -= nz * k
    const m = sqrt(tx * tx + ty * ty + tz * tz); if (m < 1e-7) return; const ux = -tx / m, uy = -ty / m, uz = -tz / m; rx = s.cx - b.x; ry = s.cy - b.y; rz = s.cz - b.z      // 滑动按球心量，也就推在球心上；推在接触点上只会让骨头原地打转
    const slip = min(m, MU * d), f = slip / ease(b, rx, ry, rz, ux, uy, uz); push(b, rx, ry, rz, ux * f, uy * f, uz * f); this._place(b)
  }

  /* 外面用的结果：某块骨头对应的关节位置和朝向 */
  joint(k, out = [0, 0, 0]) { const b = this.b[k]; rot(b, b.jo[0], b.jo[1], b.jo[2]); out[0] = b.x + ox; out[1] = b.y + oy; out[2] = b.z + oz; return out }
  q(k) { return quat(k === 'gun' ? this.gun : this.b[k]) }
  gunAt(out = [0, 0, 0]) { const g = this.gun; rot(g, -g.o[0], -g.o[1], -g.o[2]); out[0] = g.x + ox; out[1] = g.y + oy; out[2] = g.z + oz; return out }
  /* 检查用：陷进墙或地面最深多少、关节拉开多少 */
  check() {
    let deep = 0, gap = 0, where = ''; const W = this.world
    for (const b of this.list) for (const s of b.S) {
      if (W.land) { const g = W.land.at(s.cx, s.cz); if (g > -90 && g - s.cy > deep) { deep = g - s.cy; where = b.k + ' land' } }
      for (const w of W.boxes) { if (w.mat === 'water' || s.cx < w.x0 || s.cx > w.x1 || s.cy < w.y0 || s.cy > w.y1 || s.cz < w.z0 || s.cz > w.z1) continue; const X = s.cx - w.c[0], Z = s.cz - w.c[2], a = w.h[0] - abs(X * w.cos - Z * w.sin), c = w.h[2] - abs(X * w.sin + Z * w.cos), e = w.h[1] - abs(s.cy - w.c[1]), d = min(a, c, e); if (d > deep) { deep = d; where = b.k + ' ' + w.mat } }
    }
    for (const j of this.j) { rot(j.A, ...j.a); const x = j.A.x + ox, y = j.A.y + oy, z = j.A.z + oz; rot(j.B, ...j.b); gap = max(gap, hypot(j.B.x + ox - x, j.B.y + oy - y, j.B.z + oz - z)) }
    return { deep, gap, where }
  }
}
