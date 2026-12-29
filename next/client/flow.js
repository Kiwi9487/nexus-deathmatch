/* 地上流动的一滩血：一小块网格上的薄层流动，单位毫米。
 * 血从源头渗出来，往低处走；边缘要积到一定厚度才能往干的地方推进，所以会一鼓一鼓地伸出去，而不是均匀长大的圆。
 * 地面的细小起伏按世界坐标算，同一处地方的流向总是一样；压在地上的身体把那一块垫高，血就绕着身体走。 */
const hash = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296 }
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1); return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1 }

export const N = 128, SPAN = 2.1, CELL = SPAN / N
const TILE = 4, H = 1 / 60, WALL = 1e4, VOID = -1e4

export class Flow {
  constructor() { const n = N * N; this.h = new Float32Array(n); this.d = new Float32Array(n); this.g = new Float32Array(n); this.c = new Float32Array(n); this.body = new Float32Array(n); this.seen = new Uint8Array((N / TILE) ** 2); this.box = [0, 0, 0, 0] }
  /* x、z：这块网格的中心；level(x, z)：那里的地面比中心高多少米，没有地面返回 null */
  start(x, z, level) { this.h.fill(0); this.body.fill(0); this.seen.fill(0); this.x = x - SPAN / 2; this.z = z - SPAN / 2; this.level = level; this.top = new Map(); this.acc = 0; this.box = [N, N, 0, 0]; return this }
  at(x, z) { return [(x - this.x) / CELL - 0.5, (z - this.z) / CELL - 0.5] }
  _level(x, z) { const y = this.level(x, z); return y === null ? -9 : y }
  _corner(a, b) { const k = a + b * 64; let y = this.top.get(k); if (y === undefined) this.top.set(k, y = this._level(this.x + a * TILE * CELL, this.z + b * TILE * CELL)); return y }
  /* 血流到哪里，才去量哪里的地面 */
  _tile(a, b) {
    const t = a + b * (N / TILE); if (this.seen[t]) return; this.seen[t] = 1
    const S = TILE * CELL, y = [this._corner(a, b), this._corner(a + 1, b), this._corner(a, b + 1), this._corner(a + 1, b + 1)], edge = Math.max(...y) - Math.min(...y) > 0.05      // 正好跨着台阶的边，就逐格去量
    for (let j = b * TILE; j < (b + 1) * TILE; j++) for (let i = a * TILE; i < (a + 1) * TILE; i++) {
      const wx = this.x + (i + 0.5) * CELL, wz = this.z + (j + 0.5) * CELL, k = i + j * N, u = (i - a * TILE + 0.5) / TILE, v = (j - b * TILE + 0.5) / TILE, l = edge ? this._level(wx, wz) : (y[0] * (1 - u) + y[1] * u) * (1 - v) + (y[2] * (1 - u) + y[3] * u) * v
      this.g[k] = (l < -0.12 ? VOID : l > 0.12 ? WALL : l * 1000) + noise(wx * 1.9, wz * 1.9) * 2.6 + noise(wx * 5.3 + 9, wz * 5.3) * 1.7 + noise(wx * 14, wz * 14 + 7) * 0.5
      this.c[k] = 0.80 * (1 + 0.60 * noise(wx * 8 + 3, wz * 8) + 0.30 * noise(wx * 23, wz * 23 + 5))
    }
  }
  _grow(i, j, r = 0) { const b = this.box; b[0] = Math.min(b[0], Math.max(1, i - r)); b[1] = Math.min(b[1], Math.max(1, j - r)); b[2] = Math.max(b[2], Math.min(N - 2, i + r)); b[3] = Math.max(b[3], Math.min(N - 2, j + r)) }
  /* 在 x、z 处加进 ml 毫升，摊在半径 r 米里 */
  add(x, z, ml, r = 0.03) {
    const [u, v] = this.at(x, z), R = Math.max(1, r / CELL), i0 = Math.round(u), j0 = Math.round(v), q = Math.ceil(R), w = []; let s = 0
    for (let j = j0 - q; j <= j0 + q; j++) for (let i = i0 - q; i <= i0 + q; i++) { const k = 1 - ((i - u) ** 2 + (j - v) ** 2) / (R * R + 0.5); if (k > 0 && i > 1 && j > 1 && i < N - 2 && j < N - 2) { w.push([i, j, k]); s += k } }
    if (!s) return; const mm = ml / (CELL * CELL * 1000) / s      // 1 毫升铺在 1 平方米上是 0.001 毫米
    for (const [i, j, k] of w) { this._tile(i / TILE | 0, j / TILE | 0); if (this.g[i + j * N] < VOID / 2 || this.g[i + j * N] > WALL / 2) continue; this.h[i + j * N] += mm * k; this._grow(i, j) }
  }
  /* 身体压在哪里：一串 [x1, z1, 离地 1, x2, z2, 离地 2, 半径]，单位米 */
  press(list) {
    this.body.fill(0)
    for (const [x1, z1, y1, x2, z2, y2, r] of list) {
      const [a, b] = this.at(x1, z1), [c, d] = this.at(x2, z2), R = r / CELL + 1, dx = c - a, dz = d - b, L = dx * dx + dz * dz || 1e-6
      for (let j = Math.max(1, Math.floor(Math.min(b, d) - R)); j <= Math.min(N - 2, Math.max(b, d) + R); j++) for (let i = Math.max(1, Math.floor(Math.min(a, c) - R)); i <= Math.min(N - 2, Math.max(a, c) + R); i++) {
        const t = Math.min(1, Math.max(0, ((i - a) * dx + (j - b) * dz) / L)), q = Math.hypot(i - a - dx * t, j - b - dz * t) * CELL; if (q > r) continue
        const gap = y1 + (y2 - y1) * t - Math.sqrt(r * r - q * q), k = i + j * N; if (gap < 0.012) this.body[k] = Math.max(this.body[k], 7 * Math.min(1, (0.012 - gap) / 0.012))
      }
    }
  }
  /* 干的一格周围湿了几格：凹进去的地方先填上，边缘就圆润，像有表面张力 */
  _wet(m) { const h = this.h; return (h[m + 1] > 0.12) + (h[m - 1] > 0.12) + (h[m + N] > 0.12) + (h[m - N] > 0.12) + (h[m + N + 1] > 0.12) + (h[m + N - 1] > 0.12) + (h[m - N + 1] > 0.12) + (h[m - N - 1] > 0.12) }
  _step() {
    const { h, d, g, c, body, box } = this, K = 0.06; let i0 = N, j0 = N, i1 = 0, j1 = 0, moved = 0
    for (let j = box[1]; j <= box[3]; j++) for (let i = box[0]; i <= box[2]; i++) {
      const k = i + j * N, hk = h[k]; if (hk < 0.16) continue
      if (!(i % TILE) || !(j % TILE) || i % TILE === 3 || j % TILE === 3) for (let y = (j - 1) / TILE | 0; y <= ((j + 1) / TILE | 0); y++) for (let x = (i - 1) / TILE | 0; x <= ((i + 1) / TILE | 0); x++) this._tile(x, y)
      const f = g[k] + body[k] + hk; let out = 0
      for (let n = 0; n < 8; n++) {
        const m = k + (n < 4 ? (n === 0 ? 1 : n === 1 ? -1 : n === 2 ? N : -N) : (n === 4 ? N + 1 : n === 5 ? N - 1 : n === 6 ? 1 - N : -1 - N)), e = f - g[m] - body[m] - h[m]; if (e <= 0) continue
        const drive = h[m] < 0.12 ? Math.min(e, hk) - c[m] * (2.0 - 0.28 * this._wet(m)) : Math.min(e, hk + 1); if (drive <= 0) continue
        out += this.q[n] = K * (n < 4 ? 1 : 0.32) * Math.min(4, hk) * drive; this.t[n] = m; this.on |= 1 << n
      }
      if (this.on) { const s = Math.min(1, (hk - 0.1) * 0.55 / out); for (let n = 0; n < 8; n++) if (this.on >> n & 1) { d[this.t[n]] += this.q[n] * s; d[k] -= this.q[n] * s } moved += out * s; this.on = 0 }
    }
    const [a, b, e, f] = [Math.max(1, box[0] - 1), Math.max(1, box[1] - 1), Math.min(N - 2, box[2] + 1), Math.min(N - 2, box[3] + 1)]
    for (let j = b; j <= f; j++) for (let i = a; i <= e; i++) { const k = i + j * N; if (d[k]) { h[k] = g[k] < VOID / 2 ? 0 : h[k] + d[k]; d[k] = 0 } if (h[k] > 0.02) { if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j } }
    if (i1) this.box = [i0, j0, i1, j1]; this.moved = moved
  }
  q = new Float32Array(8); t = new Int32Array(8); on = 0
  run(dt) { this.acc = Math.min(this.acc + dt, 0.1); while (this.acc >= H) { this.acc -= H; this._step() } }
  area() { let n = 0; for (const x of this.h) if (x > 0.12) n++; return n * CELL * CELL }
}
