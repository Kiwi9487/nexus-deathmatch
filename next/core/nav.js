/* 由碰撞盒自动生成的导航网格 + A*，地图改了不用手工维护路点 */
import { BODY, CLIMB, MOVE } from './constants.js'

/* 每个格子可以有好几层（楼上楼下、箱顶），节点 = 格子 + 高度 */
export function createNav(world, cell = 0.5) {
  const [sx, sz] = world.size, ox = sx / 2, oz = sz / 2, W = Math.round(sx / cell), H = Math.round(sz / cell)
  const at = [], h = [], first = new Int32Array(W * H + 1)
  const cx = (c) => (c % W + 0.5) * cell - ox, cz = (c) => (Math.floor(c / W) + 0.5) * cell - oz
  for (let c = 0; c < W * H; c++) {
    const x = cx(c), z = cz(c)
    for (let top = world.navY, k = 0; k < 8; k++) {
      const y = world.groundAt(x, z, top, 0.1); if (y < -1) break
      if (!world.blocked(x, z, y + MOVE.stepH + 0.02, y + 1.75, 0.38) && world.raycast([x, y + 0.05, z], [0, -1, 0], 0.1).mat !== 'awning') {      // 电脑对手不往布棚上爬
        at.push(c); h.push(y)
      }
      top = y - 1.75                                       // 再往下找被这一层盖住的地面
    }
    first[c + 1] = at.length
  }
  const N = at.length, X = (i) => cx(at[i]), Z = (i) => cz(at[i])
  const DIR = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
  const seen = new Uint8Array(N).fill(1)
  // 陡一点的楼梯上，相邻两格会差两级台阶：中间确实有一级就算能走
  const mid = new Map()
  function stair(a, b) {
    const k = a < b ? a * N + b : b * N + a
    if (!mid.has(k)) {
      let y = h[a], ok = true
      for (let i = 1; i <= 4 && ok; i++) { const t = i / 4, g = i === 4 ? h[b] : world.groundAt(X(a) + (X(b) - X(a)) * t, Z(a) + (Z(b) - Z(a)) * t, Math.max(h[a], h[b]) + 0.01); ok = Math.abs(g - y) < MOVE.stepH; y = g }
      mid.set(k, ok)
    }
    return mid.get(k)
  }
  const pass = (a, b) => { const d = h[b] - h[a]; return d > -1 && (d < MOVE.stepH + 0.01 || (d < 0.6 && stair(a, b))) }
  /* 从节点 a 走到格子 (u, v)，返回那一层的节点；走不过去返回 -1 */
  function to(a, u, v) {
    if (u < 0 || v < 0 || u >= W || v >= H) return -1
    const c = v * W + u; let best = -1
    for (let j = first[c]; j < first[c + 1]; j++) if (seen[j] && pass(a, j) && (best < 0 || Math.abs(h[j] - h[a]) < Math.abs(h[best] - h[a]))) best = j
    return best
  }
  /* 离 (x, z) 最近的节点；给了高度 y 就优先同一层 */
  function nearest(x, z, y) {
    const u0 = Math.floor((x + ox) / cell), v0 = Math.floor((z + oz) / cell); let best = -1, bs = Infinity
    for (let r = 0; r < 8 && r - 1 < bs; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue
      const u = u0 + dx, v = v0 + dz; if (u < 0 || v < 0 || u >= W || v >= H) continue
      for (let c = v * W + u, j = first[c]; j < first[c + 1]; j++) {
        if (!seen[j]) continue
        const s = Math.hypot(dx, dz) + (y === undefined ? h[j] * 0.01 : Math.max(0, Math.abs(h[j] - y) - 0.3) * 6); if (s < bs) { bs = s; best = j }
      }
    }
    return best
  }
  /* 地上的东西捡不捡得到：身边一米内有没有人能走到、高度又差不多的地方 */
  function reach([x, y, z], r = 1) {
    const n = Math.ceil(r / cell), u0 = Math.floor((x + ox) / cell), v0 = Math.floor((z + oz) / cell)
    for (let v = Math.max(0, v0 - n); v <= Math.min(H - 1, v0 + n); v++) for (let u = Math.max(0, u0 - n); u <= Math.min(W - 1, u0 + n); u++) for (let c = v * W + u, j = first[c]; j < first[c + 1]; j++) if (seen[j] && Math.abs(h[j] - y) < 1.2 && Math.hypot(X(j) - x, Z(j) - z) < r) return true
    return false
  }
  /* 攀爬和跳下：隔着一道边沿的两层之间连一条单向的线。up 是能翻上去的，down 是能跳下来的 */
  const up = new Int32Array(N * 4).fill(-1), down = new Int32Array(N * 4).fill(-1)
  for (let i = 0; i < N; i++) for (let d = 0; d < 4; d++) {
    const u = at[i] % W, v = Math.floor(at[i] / W)
    for (let k = 1; k <= 3 && up[i * 4 + d] < 0; k++) {
      const a = u + DIR[d][0] * k, b = v + DIR[d][1] * k; if (a < 0 || b < 0 || a >= W || b >= H) break
      for (let c = b * W + a, j = first[c]; j < first[c + 1]; j++) {
        const t = h[j]; if (t - h[i] < 0.62 || t - h[i] > 2.72 || t > world.climbY) continue
        if (world.blocked(X(i), Z(i), h[i] + 0.4, t + BODY.height, 0.3)) continue
        // 中间不能隔着栏杆或更高的墙，边沿的顶面要和落脚点一样高
        let ok = true, edge = false
        for (let q = 1; q < k * 4 && ok; q++) { const f = q / (k * 4), x = X(i) + (X(j) - X(i)) * f, z = Z(i) + (Z(j) - Z(i)) * f, g = world.groundAt(x, z, t + 0.02, 0.05); if (world.blocked(x, z, t + 0.05, t + 1.75, 0.3)) ok = false; if (g > t - 0.3) edge = true; else if (edge || g > h[i] + 0.4) ok = false }
        if (ok) { up[i * 4 + d] = j; if (down[j * 4 + (d ^ 1)] < 0) down[j * 4 + (d ^ 1)] = i; break }
      }
    }
  }
  /* 翻过栏杆、窗台、矮墙：也是单向的线，落点取翻过去之后最近的节点 */
  const over = new Int32Array(N * 4).fill(-1)
  for (let i = 0; i < N; i++) for (let d = 0; d < 4; d++) {
    const [a, b] = DIR[d], y = h[i], top = world.groundAt(X(i) + a * 0.9, Z(i) + b * 0.9, y + 1.3, 0.3); if (top - y < 0.62) continue
    for (let q = 0; q <= 0.5 && over[i * 4 + d] < 0; q += 0.25) {
      const x = X(i) + a * q, z = Z(i) + b * q; if (q && world.blocked(x, z, y + 0.4, y + 1.75, BODY.radius)) break
      const t = world.groundAt(x + a * (BODY.radius + CLIMB.near), z + b * (BODY.radius + CLIMB.near), y + 1.3, 0.06), p = t - y < 0.62 ? null : world.hurdle(x, y, z, a, b, t); if (!p) continue
      const u = Math.floor((p[0] + ox) / cell), v = Math.floor((p[2] + oz) / cell); let bd = 0.8
      for (let m = -1; m <= 1; m++) for (let n = -1; n <= 1; n++) { const s = u + m, c = v + n; if (s < 0 || c < 0 || s >= W || c >= H) continue; for (let e = c * W + s, j = first[e]; j < first[e + 1]; j++) { const l = Math.hypot(X(j) - p[0], Z(j) - p[2]); if (Math.abs(h[j] - p[1]) < 0.4 && l < bd) { bd = l; over[i * 4 + d] = j } } }
    }
  }
  // 只保留从起点走得到、也走得回来的节点
  const st = [nearest(...world.start, 0)], free = []; seen.fill(0); seen[st[0]] = 1
  while (st.length) {
    const i = st.pop(), u = at[i] % W, v = Math.floor(at[i] / W)
    for (let d = 0; d < 4; d++) {
      const a = u + DIR[d][0], b = v + DIR[d][1]; if (a < 0 || b < 0 || a >= W || b >= H) continue
      for (let c = b * W + a, j = first[c]; j < first[c + 1]; j++) if (!seen[j] && pass(i, j) && pass(j, i)) { seen[j] = 1; st.push(j) }
      const j = up[i * 4 + d]; if (j >= 0 && !seen[j]) { seen[j] = 1; st.push(j) }                          // 翻得上去就跳得下来
    }
  }
  for (let i = 0; i < N; i++) if (seen[i]) free.push(i)

  // 二叉堆 + 重复使用的数组：大地图上多个 AI 同时寻路也不产生垃圾
  const cost = new Float32Array(N), prev = new Int32Array(N), seenAt = new Uint32Array(N), done = new Uint32Array(N), hk = new Float32Array(N * 8), hv = new Int32Array(N * 8); let run = 0, n = 0
  function push(k, v) { let i = n++; while (i) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p } hk[i] = k; hv[i] = v }
  function pop() {
    const out = hv[0], k = hk[--n], v = hv[n]; let i = 0
    for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c }
    hk[i] = k; hv[i] = v; return out
  }

  /* 贴着墙的格子：人不会蹭着墙走 */
  const wall = new Int8Array(N)
  const tight = (i) => { if (!wall[i]) { const u = at[i] % W, v = Math.floor(at[i] / W); wall[i] = DIR.some(([a, b]) => to(i, u + a, v + b) < 0) ? 1 : -1 } return wall[i] > 0 }
  /* taste(x, z)：0 到 1，这个人不爱走的地方；每个人不一样，同一段路就不会人人踩同一条线 */
  /* 从每个地方走到 goal 有多远（米），一次算好反复查 */
  function field(goal) {
    const g = nearest(goal[0], goal[2], goal[1]), D = new Float32Array(N).fill(Infinity); if (g < 0) return () => Infinity
    n = 0; D[g] = 0; push(0, g)
    while (n) {
      const d = hk[0], i = pop(); if (d > D[i] + 1e-3) continue
      const u = at[i] % W, v = Math.floor(at[i] / W)
      for (const [a, b] of DIR) { const j = to(i, u + a, v + b); if (j < 0 || (a && b && (to(i, u + a, v) < 0 || to(i, u, v + b) < 0))) continue; const e = Math.fround(D[i] + (a && b ? 1.414 : 1) * cell); if (e < D[j]) { D[j] = e; push(e, j) } }
    }
    return (p) => { const i = nearest(p[0], p[2], p[1]); return i < 0 ? Infinity : D[i] }
  }
  function path(from, goal, taste) {
    const s = nearest(from[0], from[2], from[1]), g = nearest(goal[0], goal[2], goal[1])
    if (s < 0 || g < 0) return []
    run++; n = 0; cost[s] = 0; seenAt[s] = run; prev[s] = -1; push(0, s)
    const gx = X(g), gz = Z(g)
    let found = false
    function relax(i, j, w) {
      if (done[j] === run) return
      const c = Math.fround(cost[i] + w)                       // 和数组同精度，否则舍入误差会让同一个点反复入堆，直到卡死
      if (seenAt[j] !== run || c < cost[j]) { seenAt[j] = run; cost[j] = c; prev[j] = i; push(c + Math.hypot(X(j) - gx, Z(j) - gz) / cell * (taste ? 1.35 : 1), j) }
    }
    while (n) {
      const i = pop()
      if (done[i] === run) continue                          // 堆里可能有同一个点的旧记录，每个点只展开一次
      done[i] = run
      if (i === g) { found = true; break }
      const cu = at[i] % W, cv = Math.floor(at[i] / W)
      for (const [dx, dz] of DIR) {
        const u = cu + dx, v = cv + dz, j = to(i, u, v)
        if (j < 0 || (dx && dz && (to(i, u, cv) < 0 || to(i, cu, v) < 0))) continue
        relax(i, j, (dx && dz ? 1.414 : 1) * (taste ? 1 + taste(X(j), Z(j)) + (tight(j) ? 0.5 : 0) : 1))
      }
      for (let d = 0; d < 4; d++) { const a = up[i * 4 + d], b = down[i * 4 + d]; if (a >= 0 && seen[a]) relax(i, a, 5 + (h[a] - h[i]) * 2.5); if (b >= 0 && seen[b]) relax(i, b, 3); const o = over[i * 4 + d]; if (o >= 0 && seen[o]) relax(i, o, 6) }
    }
    if (!found || g === s) return []
    const out = []
    for (let i = g; i >= 0; i = prev[i]) { const p = prev[i], hop = p >= 0 && (over[p * 4] === i || over[p * 4 + 1] === i || over[p * 4 + 2] === i || over[p * 4 + 3] === i); out.push(hop ? [X(i), h[i], Z(i), true] : [X(i), h[i], Z(i)]) }      // 第四项：这一段要翻过去
    out.reverse()
    // 拉直：能直接走到的中间点去掉
    const line = [out[0]]
    let a = 0
    while (a < out.length - 1) {
      let b = Math.min(out.length - 1, a + 16)
      for (let k = a + 1; k <= b; k++) if (out[k][3]) { b = Math.max(a + 1, k - 1); break }
      while (b > a + 1 && !straight(out[a], out[b])) b--
      line.push(out[b]); a = b
    }
    return line.slice(1)
  }
  function straight(a, b) {
    const d = Math.hypot(b[0] - a[0], b[2] - a[2]), m = Math.ceil(d / (cell * 0.5))
    let last = nearest(a[0], a[2], a[1])
    for (let i = 1; i <= m; i++) {
      const u = Math.floor((a[0] + (b[0] - a[0]) * i / m + ox) / cell), v = Math.floor((a[2] + (b[2] - a[2]) * i / m + oz) / cell)
      if (at[last] === v * W + u) continue
      last = to(last, u, v); if (last < 0) return false
    }
    return Math.abs(h[last] - b[1]) < 0.01
  }
  return { path, field, nearest, reach, free, X, Z, h, W, H, cell, up, down, over }
}
