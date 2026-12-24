/* 静态碰撞世界：一组可绕 Y 轴旋转的盒子。布局数据由 Blender 场景脚本导出。 */
import { BODY } from './constants.js'

export function createWorld(layout) {
  const ox = 15, oy = 12                                     // Blender 坐标 → 以地图中心为原点
  const boxes = layout.colliders.map((b) => {
    const yaw = b.yaw || 0
    const h = [b.h[0], b.h[2], b.h[1]]
    const c = [b.c[0] - ox, b.c[2], -(b.c[1] - oy)]
    const cos = Math.cos(yaw), sin = Math.sin(yaw)
    const ex = Math.abs(cos) * h[0] + Math.abs(sin) * h[2], ez = Math.abs(sin) * h[0] + Math.abs(cos) * h[2]
    return { c, h, cos, sin, mat: b.mat, x0: c[0] - ex, x1: c[0] + ex, z0: c[2] - ez, z1: c[2] + ez, y0: c[1] - h[1], y1: c[1] + h[1] }
  })
  const spawns = layout.spawns.map(([x, y, yaw]) => ({ x: x - ox, z: -(y - oy), yaw: yaw * Math.PI / 180 }))
  const w = { boxes, spawns, raycast, groundAt, blocked, resolve }
  for (const s of spawns) {                                  // 朝向地图中部开阔处
    s.yaw = Math.atan2(s.x, s.z)
    s.y = groundAt(s.x, s.z, 1.5, BODY.radius)
  }
  return w

  /* 世界 → 盒子局部（绕 Y 旋转 yaw 的逆） */
  function raycast(o, d, max) {
    let best = max, n = null, mat = null
    for (const b of boxes) {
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
      best = t0; mat = b.mat
      n = ax === 1 ? [0, sg, 0] : ax === 0 ? [sg * b.cos, 0, -sg * b.sin] : [sg * b.sin, 0, sg * b.cos]
    }
    return { t: best, n, mat }
  }

  /* (x,z) 处、不高于 maxY 的最高支撑面 */
  function groundAt(x, z, maxY, r = 0) {
    let y = -10
    for (const b of boxes) {
      if (b.y1 > maxY || b.y1 <= y) continue
      if (x < b.x0 - r || x > b.x1 + r || z < b.z0 - r || z > b.z1 + r) continue
      const px = x - b.c[0], pz = z - b.c[2]
      const lx = px * b.cos - pz * b.sin, lz = px * b.sin + pz * b.cos
      const dx = Math.max(0, Math.abs(lx) - b.h[0]), dz = Math.max(0, Math.abs(lz) - b.h[2])
      if (dx * dx + dz * dz <= r * r) y = b.y1
    }
    return y
  }

  function blocked(x, z, y0, y1, r) {
    for (const b of boxes) {
      if (b.y0 >= y1 || b.y1 <= y0) continue
      if (x < b.x0 - r || x > b.x1 + r || z < b.z0 - r || z > b.z1 + r) continue
      const px = x - b.c[0], pz = z - b.c[2]
      const lx = px * b.cos - pz * b.sin, lz = px * b.sin + pz * b.cos
      const dx = Math.max(0, Math.abs(lx) - b.h[0]), dz = Math.max(0, Math.abs(lz) - b.h[2])
      if (dx * dx + dz * dz < r * r) return true
    }
    return false
  }

  /* 圆柱体推出墙体；脚下可迈上的台阶不算墙 */
  function resolve(p, v, r, height, stepH) {
    for (let it = 0; it < 3; it++) {
      let hit = false
      for (const b of boxes) {
        if (b.y1 <= p[1] + stepH || b.y0 >= p[1] + height) continue
        if (p[0] < b.x0 - r || p[0] > b.x1 + r || p[2] < b.z0 - r || p[2] > b.z1 + r) continue
        const px = p[0] - b.c[0], pz = p[2] - b.c[2]
        const lx = px * b.cos - pz * b.sin, lz = px * b.sin + pz * b.cos
        const cx = Math.max(-b.h[0], Math.min(b.h[0], lx)), cz = Math.max(-b.h[2], Math.min(b.h[2], lz))
        let nx = lx - cx, nz = lz - cz
        let d = Math.hypot(nx, nz), push
        if (d >= r) continue
        if (d > 1e-6) { nx /= d; nz /= d; push = r - d } else {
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
  }
}
