/* 人挡人：所有活着的人互相占位，谁也不能从谁身上穿过去。
 * separate 在每个 tick 所有人走完之后把重叠的推开；weave 让 AI 提前绕开挡路的人，不在门口顶牛。 */
import { BODY, BTN, DT, MOVE } from './constants.js'
import { clamp, lerp, wrap } from './math.js'

const GAP = BODY.radius * 2 + 0.04         // 两个人中心之间至少隔这么远
const FEET = 0.52, SHIN = 0.24             // 滑铲时双腿伸在身前：再占一个圆
const SLOW = 4.5                           // 突然重叠（落在头上、同时翻过来）时推开的速度，慢慢滑开，不瞬移
const tall = (p) => lerp(BODY.height, BODY.crouchHeight, p.crouch)

/* a 相对 b 的重叠：返回推开方向（从 b 指向 a）和深度 */
function overlap(a, b) {
  let deep = 0, nx = 0, nz = 0
  const fa = a.lie > 0.3 ? 1 : 0, fb = b.lie > 0.3 ? 1 : 0
  for (let i = 0; i <= fa; i++) for (let j = 0; j <= fb; j++) {
    const ax = a.pos[0] - (i ? Math.sin(a.yaw) * FEET : 0), az = a.pos[2] - (i ? Math.cos(a.yaw) * FEET : 0)
    const bx = b.pos[0] - (j ? Math.sin(b.yaw) * FEET : 0), bz = b.pos[2] - (j ? Math.cos(b.yaw) * FEET : 0)
    const dx = ax - bx, dz = az - bz, l = Math.hypot(dx, dz), d = (i ? SHIN : GAP / 2) + (j ? SHIN : GAP / 2) - l
    if (d <= deep) continue
    deep = d
    if (l > 1e-4) { nx = dx / l; nz = dz / l } else { const k = a.id * 2.4; nx = Math.sin(k); nz = Math.cos(k) }      // 完全重合：各挑一个方向
  }
  return deep > 0 ? { deep, nx, nz } : null
}

export function separate(players, world) {
  const live = players.filter((p) => p.alive); for (const p of live) if (p.bumpT > 0) p.bumpT -= DT
  for (let round = 0; round < 2; round++) for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const a = live[i], b = live[j]
    if (Math.abs(a.pos[0] - b.pos[0]) > 1.4 || Math.abs(a.pos[2] - b.pos[2]) > 1.4) continue
    const ha = tall(a), hb = tall(b)
    if (a.pos[1] >= b.pos[1] + hb || b.pos[1] >= a.pos[1] + ha) continue
    const o = overlap(a, b); if (!o) continue
    // 踩到头和肩膀：托住一下，顺着滑下来
    const [up, dn, h] = a.pos[1] > b.pos[1] ? [a, b, hb] : [b, a, ha]
    if (!up.ground && !up.climb && up.vel[1] < -1.2 && up.pos[1] > dn.pos[1] + h * 0.55) up.vel[1] = -1.2
    // 站着不动的人基本不会被推走，走过来的人停住或从旁边滑过去；正在翻越的人不受影响
    const va = Math.max(0, -(a.vel[0] * o.nx + a.vel[2] * o.nz)), vb = Math.max(0, b.vel[0] * o.nx + b.vel[2] * o.nz)
    const wa = a.climb ? 0 : 0.12 + va, wb = b.climb ? 0 : 0.12 + vb; if (!(wa + wb)) continue
    const push = o.deep > 0.24 ? Math.max(SLOW * DT, (va + vb) * DT) : o.deep, ka = wa / (wa + wb)
    shift(a, o.nx, o.nz, push * ka, world); shift(b, -o.nx, -o.nz, push * (1 - ka), world)
    if (va > 0.3 && vb < 0.1) nudge(b, -o.nx, -o.nz); else if (vb > 0.3 && va < 0.1) nudge(a, o.nx, o.nz)
    // 只去掉互相顶着的那部分速度，侧向的保留，贴着人能滑过去
    const c = va + vb; if (c > 0) { a.vel[0] += o.nx * c * ka; a.vel[2] += o.nz * c * ka; b.vel[0] -= o.nx * c * (1 - ka); b.vel[2] -= o.nz * c * (1 - ka) }
  }
}
/* 站着时被人顶了一下：记住对方来的方向，AI 会让开 */
const nudge = (p, x, z) => { p.bumpT = 0.3; p.bumpX = x; p.bumpZ = z }
function shift(p, nx, nz, d, world) {
  if (!d) return
  p.pos[0] += nx * d; p.pos[2] += nz * d; world.resolve(p.pos, [0, 0, 0], BODY.radius, tall(p), p.ground ? MOVE.stepH : 0.02)
}

/* AI 走路时绕人。旁边有空就各自靠右错开；挤在门口错不开时，按行进方向定谁先走，另一边的人退出来、站到旁边等对方过完；
 * 同方向的排队，不往前拱；站着时被人顶了就让开半步。
 * path 是剩下的路点，有人正站在下一个路点上时算已经走到；mem 是这个 AI 自己的记忆。返回新的按键 */
const WALKING = BTN.FWD | BTN.BACK | BTN.LEFT | BTN.RIGHT, HURRY = BTN.SPRINT | BTN.DASH
const keys = (x, z, yaw) => { const a = wrap(Math.atan2(-x, -z) - yaw), c = Math.cos(a), s = Math.sin(a); return (c > 0.38 ? BTN.FWD : c < -0.38 ? BTN.BACK : 0) | (s > 0.38 ? BTN.LEFT : s < -0.38 ? BTN.RIGHT : 0) }
export function weave(p, players, path, b, yaw, world, mem) {
  if (p.climb || !p.ground || p.use) return b                                 // 装弹、拆弹时不让
  const [x, y, z] = p.pos, open = (u, v, r = BODY.radius) => !world.blocked(u, v, y + 0.5, y + 1.6, r)
  if (mem.wait > 0) {                                                        // 正在给别人让路
    mem.wait -= DT; const q = players.find((o) => o.id === mem.who), dx = mem.x - x, dz = mem.z - z
    if (!q?.alive || Math.hypot(q.pos[0] - x, q.pos[2] - z) > 3.2) mem.wait = Math.min(mem.wait, 0.15)
    return b & ~(WALKING | HURRY | BTN.JUMP) | (Math.hypot(dx, dz) > 0.2 ? keys(dx, dz, yaw) : 0)
  }
  if (!(b & WALKING)) {
    if (p.bumpT > 0) for (const s of [1, -1]) { const u = x - p.bumpZ * s * 0.7, v = z + p.bumpX * s * 0.7; if (open(u, v)) { Object.assign(mem, { wait: 0.5, who: 0, x: u, z: v }); break } }
    return b
  }
  const f = (b & BTN.FWD ? 1 : 0) - (b & BTN.BACK ? 1 : 0), r = (b & BTN.RIGHT ? 1 : 0) - (b & BTN.LEFT ? 1 : 0); if (!f && !r) return b
  const sy = Math.sin(yaw), cy = Math.cos(yaw), l = Math.hypot(f, r), hx = (-sy * f + cy * r) / l, hz = (-cy * f - sy * r) / l      // 想走的方向
  let ahead = 1.7, who = null, off = 0
  for (const q of players) {
    if (q === p || !q.alive || Math.abs(q.pos[1] - y) > 1.2) continue
    const dx = q.pos[0] - x, dz = q.pos[2] - z, n = path[0]
    if (n && !n[3] && path.length > 1 && Math.hypot(n[0] - x, n[2] - z) < 1.15 && Math.hypot(n[0] - q.pos[0], n[2] - q.pos[2]) < 0.6) path.shift()
    const a = dx * hx + dz * hz, s = -dx * hz + dz * hx                       // 前方多远、偏右多少
    if (a > 0 && a < ahead && Math.abs(s) < GAP + 0.06) { who = q; ahead = a; off = s }
  }
  const now = Math.hypot(p.vel[0], p.vel[2]); mem.jam = who && now < 1 ? (mem.jam || 0) + DT : Math.max(0, (mem.jam || 0) - DT * 2)
  if (!who) return b
  const along = who.vel[0] * hx + who.vel[2] * hz, side = [Math.abs(off) < 0.22 || off < 0 ? 1 : -1].flatMap((s) => [s, -s]).find((s) => open(x - hz * s * 0.6 + hx * 0.2, z + hx * s * 0.6 + hz * 0.2)) || 0
  if (along > 1.2) return ahead < 1.05 && now > along ? b & ~HURRY | BTN.WALK : b                                                  // 跟在别人后面
  if ((!side || mem.jam > 0.25) && hx * 0.8 + hz * 0.6 < 0) {                                                                          // 错不开，对方先走：找个不挡路的地方站
    let best = null, bs = 1e9
    for (let i = 0; i < 16; i++) for (const d of [0.7, 1.3, 2, 2.8]) {
      const a = i * Math.PI / 8, ux = Math.sin(a), uz = Math.cos(a), u = x + ux * d, v = z + uz * d, back = ux * hx + uz * hz, wide = Math.abs(-ux * hz + uz * hx) * d
      if (back > 0.3 || !open(u, v) || !open(x + ux * d / 2, z + uz * d / 2) || players.some((q) => q !== p && q.alive && Math.hypot(q.pos[0] - u, q.pos[2] - v) < GAP)) continue
      const s = d - Math.min(wide, 1.2) * 2.2; if (s < bs) { bs = s; best = [u, v] }
    }
    if (best) { Object.assign(mem, { wait: 1.6, who: who.id, x: best[0], z: best[1], jam: 0 }); return b & ~(WALKING | HURRY) }
  }
  const k = side * clamp((1.7 - ahead) / 0.7, 0.45, 1.6)
  return b & ~(WALKING | (ahead < 1.1 ? HURRY : 0)) | keys(hx - hz * k, hz + hx * k, yaw)
}

/* 枪口正前方贴着人、又没在开火：把枪收下来，免得枪管戳进别人身体里（只影响看到的动作） */
export function huddle(p, players) {
  if (p.sinceShot < 0.4) return false
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw)
  return players.some((q) => { if (q === p || !q.alive || Math.abs(q.pos[1] - p.pos[1]) > 1) return false; const dx = q.pos[0] - p.pos[0], dz = q.pos[2] - p.pos[2], a = dx * fx + dz * fz; return a > 0 && a < 1.15 && Math.abs(dx * fz - dz * fx) < 0.5 })
}
