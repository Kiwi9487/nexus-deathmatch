/* 静态碰撞世界：一组可绕 Y 轴旋转的盒子。布局数据由 Blender 场景脚本导出。 */
import { BODY, HOP } from './constants.js'
import { createGround } from './ground.js'

export function createWorld(layout) {
  const [sx, sz] = layout.size || [30, 24], ox = sx / 2, oy = sz / 2       // Blender 坐标 → 以地图中心为原点
  const boxes = layout.colliders.map((b) => {
    const yaw = b.yaw || 0
    const h = [b.h[0], b.h[2], b.h[1]]
    const c = [b.c[0] - ox, b.c[2], -(b.c[1] - oy)]
    const cos = Math.cos(yaw), sin = Math.sin(yaw)
    const ex = Math.abs(cos) * h[0] + Math.abs(sin) * h[2], ez = Math.abs(sin) * h[0] + Math.abs(cos) * h[2]
    return { c, h, cos, sin, mat: b.mat, fit: b.fit, slim: b.fit && Math.min(h[0], h[2]) < 0.12 && Math.max(h[0], h[2]) < 0.25, x0: c[0] - ex, x1: c[0] + ex, z0: c[2] - ez, z1: c[2] + ez, y0: c[1] - h[1], y1: c[1] + h[1] }
  })
  // 地图四边立一圈看不见的高墙：无论从哪个缺口走、从哪个箱顶跳，都出不去（rail：挡人，不挡子弹和视线）
  for (const [x, z, a, b] of [[ox + 1, 0, 1, oy + 2], [-ox - 1, 0, 1, oy + 2], [0, oy + 1, ox + 2, 1], [0, -oy - 1, ox + 2, 1]]) boxes.push({ c: [x, 20, z], h: [a, 24, b], cos: 1, sin: 0, mat: 'rail', edge: true, x0: x - a, x1: x + a, z0: z - b, z1: z + b, y0: -4, y1: 44 })
  const land = layout.ground ? createGround(layout.ground, [sx, sz]) : null                   // 高度场雪地；没有的地图全是盒子
  const spawns = layout.spawns.map(([x, y, yaw]) => ({ x: x - ox, z: -(y - oy), yaw: yaw * Math.PI / 180 }))
  // 粗筛网格：大地图上每次查询只看附近的盒子
  const C = 3, G0x = -ox - 12, G0z = -oy - 12, GW = Math.ceil((sx + 24) / C), GH = Math.ceil((sz + 24) / C)
  const grid = Array.from({ length: GW * GH }, () => []), solid = Array.from({ length: GW * GH }, () => []), mark = new Uint32Array(boxes.length); let stamp = 0
  const cx = (x) => Math.max(0, Math.min(GW - 1, Math.floor((x - G0x) / C))), cz = (z) => Math.max(0, Math.min(GH - 1, Math.floor((z - G0z) / C)))
  boxes.forEach((b, i) => { b.i = i; for (let v = cz(b.z0 - 0.5); v <= cz(b.z1 + 0.5); v++) for (let u = cx(b.x0 - 0.5); u <= cx(b.x1 + 0.5); u++) { grid[v * GW + u].push(b); if (b.mat !== 'water') solid[v * GW + u].push(b) } })
  const near = (x, z) => solid[cz(z) * GW + cx(x)]                               // 半径不超过 0.5 的查询只需要一格；水面只挡子弹，人会踩进去
  const pen = layout.clip ? createClip(layout.clip, ox, oy) : null                                // 能玩的范围（player clip）
  const w = { boxes, spawns, size: [sx, sz], navY: layout.navY || 0.8, climbY: layout.climbY || 99, hopY: layout.hopY || 99, land, pen, start: layout.start || [-8, 1], raycast, groundAt, ceilAt, blocked, resolve, hurdle, around, clip: pen }
  if (layout.mode === 'bomb') w.bomb = { size: w.size, sites: layout.sites, teams: layout.teams, bombAt: layout.bombAt, buyArea: layout.buyArea }
  if (layout.mode === 'duel') w.duel = layout.duel
  for (const s of spawns) {                                  // 朝向地图中部开阔处
    s.yaw = Math.atan2(s.x, s.z)
    s.y = groundAt(s.x, s.z, layout.spawnY || Math.max(1.5, w.navY + 0.1), BODY.radius)
  }
  return w

  /* (x, y, z) 四周 r 米以内的盒子，水面不算 */
  function around(x, y, z, r) {
    const out = []; stamp++
    for (let v = cz(z - r); v <= cz(z + r); v++) for (let u = cx(x - r); u <= cx(x + r); u++) for (const b of solid[v * GW + u]) { if (mark[b.i] === stamp) continue; mark[b.i] = stamp; if (b.x0 < x + r && b.x1 > x - r && b.z0 < z + r && b.z1 > z - r && b.y0 < y + r && b.y1 > y - r) out.push(b) }
    return out
  }

  /* 世界 → 盒子局部（绕 Y 旋转 yaw 的逆） */
  function raycast(o, d, max) {
    const R = { t: max, n: null, mat: null }
    if (land) { const t = land.ray(o, d, max); if (t < max) { const x = o[0] + d[0] * t, z = o[2] + d[2] * t; R.t = t; R.n = land.normal(x, z); R.mat = land.matAt(x, z, R.n) } }
    stamp++
    let u = cx(o[0]), v = cz(o[2])
    const su = d[0] > 0 ? 1 : -1, sv = d[2] > 0 ? 1 : -1, ix = d[0] ? 1 / Math.abs(d[0]) : Infinity, iz = d[2] ? 1 / Math.abs(d[2]) : Infinity
    let tx = ix === Infinity ? Infinity : (d[0] > 0 ? G0x + (u + 1) * C - o[0] : o[0] - G0x - u * C) * ix, tz = iz === Infinity ? Infinity : (d[2] > 0 ? G0z + (v + 1) * C - o[2] : o[2] - G0z - v * C) * iz
    for (;;) {
      cast(grid[v * GW + u], o, d, R)
      const t = Math.min(tx, tz)
      if (t >= R.t) break
      if (tx < tz) { u += su; tx += C * ix } else { v += sv; tz += C * iz }
      if (u < 0 || v < 0 || u >= GW || v >= GH) break
    }
    return R
  }
  function cast(list, o, d, R) {
    let best = R.t
    for (const b of list) {
      if (mark[b.i] === stamp || b.mat === 'rail') continue      // 栏杆挡人，不挡子弹和视线
      mark[b.i] = stamp
      const px = o[0] - b.c[0], py = o[1] - b.c[1], pz = o[2] - b.c[2]
      const lo = [px * b.cos - pz * b.sin, py, px * b.sin + pz * b.cos]
      const ld = [d[0] * b.cos - d[2] * b.sin, d[1], d[0] * b.sin + d[2] * b.cos]
      let t0 = 0, t1 = best, ax = -1, sg = 0, ok = true
      for (let i = 0; i < 3; i++) {
        if (Math.abs(ld[i]) < 1e-9) { if (Math.abs(lo[i]) > b.h[i]) { ok = false; break } continue }
        let a = (-b.h[i] - lo[i]) / ld[i], c = (b.h[i] - lo[i]) / ld[i], s = -1
        if (a > c) { const q = a; a = c; c = q; s = 1 }
        if (a > t0) { t0 = a; ax = i; sg = s }
        if (c < t1) t1 = c
        if (t0 > t1) { ok = false; break }
      }
      if (!ok || ax < 0 || t0 >= best) continue
      best = R.t = t0; R.mat = b.mat
      R.n = ax === 1 ? [0, sg, 0] : ax === 0 ? [sg * b.cos, 0, -sg * b.sin] : [sg * b.sin, 0, sg * b.cos]
    }
  }

  /* (x,z) 处、不高于 maxY 的最高支撑面。细杆、斜撑（slim）上站不住人，会滑下来。grab：只要手能撑住的，不算路灯、雨棚、横梁这些 */
  function groundAt(x, z, maxY, r = 0, grab = false) {
    let y = -10
    if (land) { const h = land.at(x, z); if (h <= maxY) y = Math.max(y, h) }
    for (const b of near(x, z)) {
      if (b.y1 > maxY || b.y1 <= y || b.slim || (grab && b.fit)) continue
      if (x < b.x0 - r || x > b.x1 + r || z < b.z0 - r || z > b.z1 + r) continue
      const px = x - b.c[0], pz = z - b.c[2]
      const lx = px * b.cos - pz * b.sin, lz = px * b.sin + pz * b.cos
      const dx = Math.max(0, Math.abs(lx) - b.h[0]), dz = Math.max(0, Math.abs(lz) - b.h[2])
      if (dx * dx + dz * dz <= r * r) y = b.y1
    }
    return y
  }

  /* (x,z) 处、高于 minY 的最低天花板 */
  function ceilAt(x, z, minY, r = 0) {
    let y = Infinity
    for (const b of near(x, z)) {
      if (b.y0 < minY || b.y0 >= y || b.mat === 'rail') continue
      if (x < b.x0 - r || x > b.x1 + r || z < b.z0 - r || z > b.z1 + r) continue
      const px = x - b.c[0], pz = z - b.c[2]
      const lx = px * b.cos - pz * b.sin, lz = px * b.sin + pz * b.cos
      const dx = Math.max(0, Math.abs(lx) - b.h[0]), dz = Math.max(0, Math.abs(lz) - b.h[2])
      if (dx * dx + dz * dz < r * r) y = b.y0
    }
    return y
  }

  function blocked(x, z, y0, y1, r) {
    if (pen && !pen.inside(x, z)) return true
    if (land && (land.at(x, z) > y0 || land.at(x - r, z) > y0 || land.at(x + r, z) > y0 || land.at(x, z - r) > y0 || land.at(x, z + r) > y0)) return true
    for (const b of near(x, z)) {
      if (b.y0 >= y1 || b.y1 <= y0) continue
      if (x < b.x0 - r || x > b.x1 + r || z < b.z0 - r || z > b.z1 + r) continue
      const px = x - b.c[0], pz = z - b.c[2]
      const lx = px * b.cos - pz * b.sin, lz = px * b.sin + pz * b.cos
      const dx = Math.max(0, Math.abs(lx) - b.h[0]), dz = Math.max(0, Math.abs(lz) - b.h[2])
      if (dx * dx + dz * dz < r * r) return true
    }
    return false
  }

  /* 顶面高 top 的栏杆、窗台、矮墙站不住人，但洞口够大、那头有地面就翻得过去。返回越过之后的 [x, 地面, z]；过不去返回 null */
  function hurdle(x, y, z, wx, wz, top) {
    const r = BODY.radius, lift = Math.max(top, y)
    if (top > w.hopY) return null                                                      // 地图外墙：站在高处也翻不过去
    if (blocked(x, z, y + BODY.crouchHeight, lift + HOP.tuck, r * 0.85)) return null
    for (let t = 0.1; t <= HOP.far; t += 0.1) {
      const tx = x + wx * t, tz = z + wz * t
      if (Math.abs(tx) > ox - r || Math.abs(tz) > oy - r || blocked(tx, tz, lift + 0.05, lift + HOP.tuck, r * 0.85)) return null
      if (t < r + 0.3 || blocked(tx, tz, top - 0.4, lift + BODY.crouchHeight, r)) continue                  // 身体还没完全离开它
      const g = groundAt(tx, tz, top, r * 0.7, true); return g > -1 && top - g > 0.4 ? [tx, g, tz] : null
    }
    return null
  }

  /* 圆柱体推出墙体；脚下可迈上的台阶不算墙 */
  function resolve(p, v, r, height, stepH) {
    for (let it = 0; it < 3; it++) {
      let hit = false
      for (const b of near(p[0], p[2])) {
        if (b.y1 <= p[1] + (b.slim ? Math.min(stepH, 0.02) : stepH) || b.y0 >= p[1] + height) continue
        if (p[0] < b.x0 - r || p[0] > b.x1 + r || p[2] < b.z0 - r || p[2] > b.z1 + r) continue
        const px = p[0] - b.c[0], pz = p[2] - b.c[2]
        const lx = px * b.cos - pz * b.sin, lz = px * b.sin + pz * b.cos
        const cx = Math.max(-b.h[0], Math.min(b.h[0], lx)), cz = Math.max(-b.h[2], Math.min(b.h[2], lz))
        let nx = lx - cx, nz = lz - cz
        let d = Math.hypot(nx, nz), push
        if (d >= r) continue
        if (d <= 1e-6 && b.y0 > p[1] + height * 0.5) continue                // 头顶碰到天花板：不能当成墙，否则会被横着挤出屋子
        if (d > 1e-6) { nx /= d; nz /= d; push = r - d } else {
          if (b.y0 > p[1] + height * 0.5) continue                             // 头顶的天花板、横梁：该蹲下来，不能横着挤出去
          const ex = b.h[0] - Math.abs(lx), ez = b.h[2] - Math.abs(lz)
          if (ex < ez) { nx = Math.sign(lx) || 1; nz = 0; push = ex + r } else { nx = 0; nz = Math.sign(lz) || 1; push = ez + r }
        }
        const wx = nx * b.cos + nz * b.sin, wz = -nx * b.sin + nz * b.cos
        p[0] += wx * push; p[2] += wz * push
        const vn = v[0] * wx + v[2] * wz
        if (vn < 0) { v[0] -= wx * vn; v[2] -= wz * vn }
        hit = true
      }
      if (!hit) break
    }
    if (pen) pen.keep(p, v)
  }
}

/* 能玩的范围：几圈多边形，第一圈是外沿，其余是里面不能进的山体。跟高度无关，所以站得再高也翻不出去。
 * inside 查一点在不在里面；keep 把出了界的人推回最近的边上，沿着边还能滑 */
function createClip(loops, ox, oy) {
  const C = 1, nx = Math.ceil(ox * 2 / C), E = [], cells = new Map(), rows = new Map(), put = (m, k, e) => { const l = m.get(k); if (l) l.push(e); else m.set(k, [e]) }
  for (const L of loops) L.forEach(([a, b], i) => { const [c, d] = L[(i + 1) % L.length]; E.push([a - ox, oy - b, c - ox, oy - d]) })
  for (const e of E) {
    const v0 = Math.floor((Math.min(e[1], e[3]) + oy) / C), v1 = Math.floor((Math.max(e[1], e[3]) + oy) / C), u0 = Math.floor((Math.min(e[0], e[2]) + ox) / C), u1 = Math.floor((Math.max(e[0], e[2]) + ox) / C)
    for (let v = v0; v <= v1; v++) put(rows, v, e)
    for (let v = v0 - 1; v <= v1 + 1; v++) for (let u = u0 - 1; u <= u1 + 1; u++) put(cells, v * nx + u, e)
  }
  const memo = new Map(), test = (x, z) => { let c = false; for (const [a, b, d, e] of rows.get(Math.floor((z + oy) / C)) || []) if ((b > z) !== (e > z) && x < (d - a) * (z - b) / (e - b) + a) c = !c; return c }
  const key = (x, z) => Math.floor((z + oy) / C) * nx + Math.floor((x + ox) / C)
  /* 没有边经过的格子整格一样，记住结果 */
  const inside = (x, z) => { if (Math.abs(x) >= ox || Math.abs(z) >= oy) return false; const k = key(x, z); if (cells.has(k)) return test(x, z); let r = memo.get(k); if (r === undefined) memo.set(k, r = test(x, z)); return r }
  function keep(p, v) {
    if (inside(p[0], p[2])) return
    let best = Infinity, bx = 0, bz = 0
    for (const [a, b, c, d] of cells.get(key(p[0], p[2])) || E) { const ux = c - a, uz = d - b, t = Math.max(0, Math.min(1, ((p[0] - a) * ux + (p[2] - b) * uz) / (ux * ux + uz * uz || 1))), qx = a + ux * t, qz = b + uz * t, m = (p[0] - qx) ** 2 + (p[2] - qz) ** 2; if (m < best) { best = m; bx = qx; bz = qz } }
    const l = Math.sqrt(best) || 1, wx = (bx - p[0]) / l, wz = (bz - p[2]) / l; p[0] = bx + wx * 0.005; p[2] = bz + wz * 0.005
    const vn = v[0] * wx + v[2] * wz; if (vn < 0) { v[0] -= wx * vn; v[2] -= wz * vn }
  }
  return { inside, keep }
}
