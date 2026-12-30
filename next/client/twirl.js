/* 枪绕着护圈里的手指转：不是匀速转圈。枪的重心在护圈前上方，往下落时越转越快，往上翻时慢下来；
 * 手先往反方向带一下起势，转的时候手腕画小圈给它补劲，最后握把拍进掌心，略微冲过头再稳住。 */
const RAD = Math.PI / 180, ss = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) }

/* turns 为负是往前翻（枪口先往下）。com：重心相对护圈的位置（上、后，米）。free：转动惯量半径的平方 */
export function flip({ t0, t1, turns, pivot, com, lead = 0.16, wind = 13, kk = 0.0085, slip = 0.0038, sway = 0.010, more = null }) {
  const N = 480, dt = (t1 - t0) / N, dir = Math.sign(turns), full = Math.abs(turns) * Math.PI * 2 + wind * RAD, A = new Float64Array(N + 1), W = new Float64Array(N + 1), [cy, cz] = com, r = Math.hypot(cy, cz)
  const U = (a) => cy * Math.cos(a) - cz * Math.sin(a)      // 重心高度
  // 先猜平均快慢，再调到刚好在 t1 转完
  let lo = 20, hi = 4000; const run = (E) => { let a = 0; for (let i = 0; i <= N; i++) { const t = i * dt, real = dir * (a - wind * RAD), w = Math.sqrt(Math.max(9, E - 19.6 / kk * (U(real) - 0))) * ss(t / 0.13 + 0.12); A[i] = a; W[i] = w; a += w * dt } return a }
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (run(m) > full) hi = m; else lo = m } run((lo + hi) / 2)
  const wEnd = W[N], top = Math.max(...W), q = [], at = (t) => { const x = Math.min(N, Math.max(0, (t - t0) / dt)), i = Math.min(N - 1, x | 0), u = x - i; return [A[i] + (A[i + 1] - A[i]) * u, W[i] + (W[i + 1] - W[i]) * u] }
  const settle = (t) => { const s = t - t1; return s < 0 || s > 0.6 ? 0 : wEnd * Math.exp(-s * 24) * Math.sin(s * 34) / 34 }      // 拍进掌心后的余势
  return {
    pivot,
    fn: (t) => {
      const back = -dir * wind * ss((t - t0 + lead) / lead); if (t < t0 - lead || t > t1 + 0.6) return [0, 0, 0]
      if (t < t0) return [back, 0, 0]
      if (t >= t1) return [dir * settle(t) / RAD, 0, 0]
      const [a] = at(t), real = dir * (a - wind * RAD), k = slip * ss((t - t0) / 0.1) * ss((t1 - t) / 0.08) / r, C = Math.cos(real), S = Math.sin(real)
      return [real / RAD, (cy * C - cz * S) * k, (cy * S + cz * C) * k]
    },
    // 手腕：总比重心早四分之一圈，像摇呼啦圈；重心甩到底时手被往下拽
    sway: (t) => {
      if (t < t0 - lead || t > t1 + 0.4) return null
      const [a, w] = at(t), k = ss((t - t0 + 0.05) / 0.12) * ss((t1 + 0.05 - t) / 0.12), real = dir * (a - wind * RAD), b = real + dir * 1.4, v = w / top, y = (cy * Math.cos(b) - cz * Math.sin(b)) / r, z = (cy * Math.sin(b) + cz * Math.cos(b)) / r, py = (cy * Math.cos(real) - cz * Math.sin(real)) / r
      const s = t - t1, hit = s > 0 ? Math.exp(-s * 13) * Math.sin(s * 26) * 0.016 : 0
      return [0, sway * y * k + py * v * v * 0.006 * k - hit, sway * z * k, y * 0.05 * k, z * 0.03 * k]
    },
    // 每次甩过最低点时的风声
    beats: (() => { const o = []; for (let i = 1; i <= N; i++) { const h = (x) => dir * (A[x] - wind * RAD), low = (x) => Math.floor((h(x) / Math.PI / 2) + (dir < 0 ? 0.7 : 0.3)); if (low(i) !== low(i - 1)) o.push([t0 + i * dt - 0.05, W[i] / top]) } return o })(),
  }
}
