/* 由碰撞盒自动生成的导航网格 + A*，地图改了不用手工维护路点 */
import { MOVE } from './constants.js'

export function createNav(world, cell = 0.5) {
  const [sx, sz] = world.size, ox = sx / 2, oz = sz / 2, W = Math.round(sx / cell), H = Math.round(sz / cell), N = W * H
  const h = new Float32Array(N).fill(-99)
  const X = (i) => (i % W + 0.5) * cell - ox, Z = (i) => (Math.floor(i / W) + 0.5) * cell - oz
  for (let i = 0; i < N; i++) {
    const x = X(i), z = Z(i), y = world.groundAt(x, z, world.navY, 0.1)
    if (y > -1 && !world.blocked(x, z, y + MOVE.stepH + 0.02, y + 1.75, 0.38)) h[i] = y
  }
  const DIR = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
  const pass = (a, b) => h[b] > -50 && h[b] - h[a] < MOVE.stepH + 0.01 && h[a] - h[b] < 1
  function nearest(x, z) {
    const cx = Math.floor((x + ox) / cell), cz = Math.floor((z + oz) / cell)
    for (let r = 0; r < 8; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue
      const u = cx + dx, v = cz + dz
      if (u >= 0 && v >= 0 && u < W && v < H && h[v * W + u] > -50) return v * W + u
    }
    return -1
  }
  // 只保留从地图中心能走到的格子
  const seen = new Uint8Array(N), st = [nearest(...world.start)]; seen[st[0]] = 1
  while (st.length) {
    const i = st.pop()
    for (const [dx, dz] of DIR.slice(0, 4)) { const u = i % W + dx, v = Math.floor(i / W) + dz, j = v * W + u; if (u >= 0 && v >= 0 && u < W && v < H && !seen[j] && pass(i, j) && pass(j, i)) { seen[j] = 1; st.push(j) } }
  }
  const free = []
  for (let i = 0; i < N; i++) if (seen[i]) free.push(i); else h[i] = -99

  // 二叉堆 + 重复使用的数组：大地图上多个 AI 同时寻路也不产生垃圾
  const cost = new Float32Array(N), prev = new Int32Array(N), seenAt = new Uint32Array(N), hk = new Float32Array(N * 8), hv = new Int32Array(N * 8); let run = 0, n = 0
  function push(k, v) { let i = n++; while (i) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p } hk[i] = k; hv[i] = v }
  function pop() {
    const out = hv[0], k = hk[--n], v = hv[n]; let i = 0
    for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c }
    hk[i] = k; hv[i] = v; return out
  }

  function path(from, to) {
    const s = nearest(from[0], from[2]), g = nearest(to[0], to[2])
    if (s < 0 || g < 0) return []
    run++; n = 0; cost[s] = 0; seenAt[s] = run; prev[s] = -1; push(0, s)
    const gx = X(g), gz = Z(g)
    let found = false
    while (n) {
      const i = pop()
      if (i === g) { found = true; break }
      const cu = i % W, cv = Math.floor(i / W)
      for (const [dx, dz] of DIR) {
        const u = cu + dx, v = cv + dz
        if (u < 0 || v < 0 || u >= W || v >= H) continue
        const j = v * W + u
        if (!pass(i, j) || (dx && dz && (!pass(i, cv * W + u) || !pass(i, v * W + cu)))) continue
        const c = cost[i] + (dx && dz ? 1.414 : 1)
        if (seenAt[j] !== run || c < cost[j]) { seenAt[j] = run; cost[j] = c; prev[j] = i; push(c + Math.hypot(X(j) - gx, Z(j) - gz) / cell, j) }
      }
    }
    if (!found || g === s) return []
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
    const d = Math.hypot(b[0] - a[0], b[2] - a[2]), m = Math.ceil(d / (cell * 0.5))
    let last = nearest(a[0], a[2])
    for (let i = 1; i <= m; i++) {
      const x = a[0] + (b[0] - a[0]) * i / m, z = a[2] + (b[2] - a[2]) * i / m
      const j = Math.floor((z + oz) / cell) * W + Math.floor((x + ox) / cell)
      if (h[j] < -50 || !pass(last, j)) return false
      last = j
    }
    return true
  }
  return { path, nearest, free, X, Z, h, W, H, cell }
}
