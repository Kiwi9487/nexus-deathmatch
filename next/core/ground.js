/* 高度场地面：雪地、坡道和岩壁。数据由 next/tools/art/snow_plan.py 写出，每格 0.25 米，双线性插值。
 * 人踩在上面、子弹和视线打在上面都用它；人走不走得过去由护栏（mat: 'rail'）决定。坐标是游戏坐标，原点在地图中心。 */
function unpack(b64, nx, ny) {
  const s = atob(b64), H = new Float32Array(nx * ny), q = new Int32Array(nx * ny); let k = 0
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let v = 0, sh = 0, b; do { b = s.charCodeAt(k++); v |= (b & 127) << sh; sh += 7 } while (b & 128)
    const d = v & 1 ? -(v + 1) / 2 : v / 2, c = j * nx + i
    q[c] = d + (i ? q[c - 1] : 0) + (j ? q[c - nx] : 0) - (i && j ? q[c - nx - 1] : 0); H[c] = q[c] / 100
  }
  return H
}

export function createGround({ cell, nx, ny, data, mats = [] }, [sx, sy]) {
  const H = unpack(data, nx, ny), ox = sx / 2, oy = sy / 2, B = 8, bx = Math.ceil((nx - 1) / B), by = Math.ceil((ny - 1) / B), top = new Float32Array(bx * by).fill(-99)
  for (let v = 0; v < by; v++) for (let u = 0; u < bx; u++) { let m = -99; for (let j = v * B; j <= Math.min(ny - 1, v * B + B); j++) for (let i = u * B; i <= Math.min(nx - 1, u * B + B); i++) m = Math.max(m, H[j * nx + i]); top[v * bx + u] = m }      // 每 2 米一块的最高点，光线从上面掠过时整块跳过
  const at = (x, z) => {
    const u = (x + ox) / cell, v = (oy - z) / cell; if (u < 0 || v < 0 || u >= nx - 1 || v >= ny - 1) return -99
    const i = u | 0, j = v | 0, f = u - i, g = v - j, c = j * nx + i
    return (H[c] * (1 - f) + H[c + 1] * f) * (1 - g) + (H[c + nx] * (1 - f) + H[c + nx + 1] * f) * g
  }
  const normal = (x, z) => { const e = cell * 0.6, a = at(x - e, z) - at(x + e, z), b = at(x, z - e) - at(x, z + e), l = Math.hypot(a, 2 * e, b); return [a / l, 2 * e / l, b / l] }
  const matAt = (x, z, n) => { const p = x + ox, q = oy - z; for (const [a, b, c, d, m] of mats) if (p >= a && p <= c && q >= b && q <= d) return m; return n[1] > 0.72 ? 'snow' : 'rock' }
  /* 射线第一次从上面穿到雪地下面的距离；没有就返回 max。起点已经在雪地下面时，先等它出来 */
  function ray(o, d, max) {
    const h = Math.hypot(d[0], d[2])
    if (h < 1e-4) { const y = at(o[0], o[2]); return d[1] < 0 && o[1] >= y && o[1] - y < max * -d[1] ? (y - o[1]) / d[1] : max }
    const step = cell * 0.8 / h, W = B * cell; let t = 0, was = o[1] >= at(o[0], o[2])
    while (t < max) {
      const x = o[0] + d[0] * t, z = o[2] + d[2] * t, u = Math.floor((x + ox) / W), v = Math.floor((oy - z) / W)
      if (u < 0 || v < 0 || u >= bx || v >= by) { const go = Math.max((u < 0 ? -(x + ox) : u >= bx ? x + ox - (nx - 1) * cell : 0) / Math.abs(d[0] || 1e-9), (v < 0 ? z - oy : v >= by ? oy - z - (ny - 1) * cell : 0) / Math.abs(d[2] || 1e-9)); if ((u < 0 && d[0] <= 0) || (u >= bx && d[0] >= 0) || (v < 0 && d[2] >= 0) || (v >= by && d[2] <= 0)) return max; t += Math.max(go, step) + 1e-3; continue }
      // 这一块的出口
      const tx = d[0] ? ((d[0] > 0 ? (u + 1) * W : u * W) - ox - x) / d[0] : Infinity, tz = d[2] ? ((d[2] < 0 ? oy - (v + 1) * W : oy - v * W) - z) / d[2] : Infinity, out = Math.min(t + Math.max(Math.min(tx, tz), 0) + 1e-3, max)
      if (was && Math.min(o[1] + d[1] * t, o[1] + d[1] * out) > top[v * bx + u]) { t = out; continue }
      while (t < out) {
        const n = Math.min(t + step, out), y = o[1] + d[1] * n, over = y >= at(o[0] + d[0] * n, o[2] + d[2] * n)
        if (was && !over) { let a = t, b = n; for (let i = 0; i < 7; i++) { const m = (a + b) / 2; if (o[1] + d[1] * m >= at(o[0] + d[0] * m, o[2] + d[2] * m)) a = m; else b = m } return a }
        was = over; t = n
      }
    }
    return max
  }
  return { at, normal, matAt, ray, H, cell, nx, ny }
}
