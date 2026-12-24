/* 由碰撞盒自动生成的导航网格 + A*，地图改了不用手工维护路点 */
import { MOVE } from './constants.js'

export function createNav(world, cell = 0.5) {
  const W = Math.round(30 / cell), H = Math.round(24 / cell), N = W * H
  const h = new Float32Array(N).fill(-99)
  const X = (i) => (i % W + 0.5) * cell - 15, Z = (i) => (Math.floor(i / W) + 0.5) * cell - 12
  for (let i = 0; i < N; i++) {
    const x = X(i), z = Z(i), y = world.groundAt(x, z, 0.8, 0.1)
    if (y > -1 && !world.blocked(x, z, y + MOVE.stepH + 0.02, y + 1.75, 0.38)) h[i] = y
  }
  const DIR = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
  const pass = (a, b) => h[b] > -50 && h[b] - h[a] < MOVE.stepH + 0.01 && h[a] - h[b] < 1
  function nearest(x, z) {
    const cx = Math.floor((x + 15) / cell), cz = Math.floor((z + 12) / cell)
    for (let r = 0; r < 8; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue
      const u = cx + dx, v = cz + dz
      if (u >= 0 && v >= 0 && u < W && v < H && h[v * W + u] > -50) return v * W + u
    }
    return -1
  }
  // 只保留从地图中心能走到的格子
  const seen = new Uint8Array(N), st = [nearest(-8, 1)]; seen[st[0]] = 1
  while (st.length) {
    const i = st.pop()
    for (const [dx, dz] of DIR.slice(0, 4)) { const u = i % W + dx, v = Math.floor(i / W) + dz, j = v * W + u; if (u >= 0 && v >= 0 && u < W && v < H && !seen[j] && pass(i, j) && pass(j, i)) { seen[j] = 1; st.push(j) } }
  }
  const free = []
  for (let i = 0; i < N; i++) if (seen[i]) free.push(i); else h[i] = -99

  function path(from, to) {
    const s = nearest(from[0], from[2]), g = nearest(to[0], to[2])
    if (s < 0 || g < 0) return []
    const cost = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), open = [[0, s]]
    cost[s] = 0
    const gx = X(g), gz = Z(g)
    while (open.length) {
      let bi = 0
      for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i
      const [, i] = open[bi]; open[bi] = open[open.length - 1]; open.pop()
      if (i === g) break
      const cu = i % W, cv = Math.floor(i / W)
      for (const [dx, dz] of DIR) {
        const u = cu + dx, v = cv + dz
        if (u < 0 || v < 0 || u >= W || v >= H) continue
        const j = v * W + u
        if (!pass(i, j) || (dx && dz && (!pass(i, cv * W + u) || !pass(i, v * W + cu)))) continue
        const c = cost[i] + (dx && dz ? 1.414 : 1)
        if (c < cost[j]) { cost[j] = c; prev[j] = i; open.push([c + Math.hypot(X(j) - gx, Z(j) - gz) / cell, j]) }
      }
    }
    if (prev[g] < 0) return []
    const out = []
    for (let i = g; i >= 0; i = prev[i]) out.push([X(i), h[i], Z(i)])
    out.reverse()
    // 拉直：能直接走到的中间点去掉
    const line = [out[0]]
    let a = 0
    while (a < out.length - 1) {
      let b = Math.min(out.length - 1, a + 16)
      while (b > a + 1 && !straight(out[a], out[b])) b--
      line.push(out[b]); a = b
    }
    return line.slice(1)
  }
  function straight(a, b) {
    const d = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.ceil(d / (cell * 0.5))
    let last = nearest(a[0], a[2])
    for (let i = 1; i <= n; i++) {
      const x = a[0] + (b[0] - a[0]) * i / n, z = a[2] + (b[2] - a[2]) * i / n
      const j = Math.floor((z + 12) / cell) * W + Math.floor((x + 15) / cell)
      if (h[j] < -50 || !pass(last, j)) return false
      last = j
    }
    return true
  }
  return { path, free, X, Z, h, W, H, cell }
}
