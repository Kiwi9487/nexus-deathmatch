/* 白方块地图：用几条矩形描述一张图（哪里能走、地面多高、有没有顶），自动长出地面、台阶、墙和屋顶。
 * 只用来试布局和打法；换成 Blender 场景以后，同名的 layout 字段不变，玩法代码不用改。
 * 坐标和其他地图一致：x 向东、y 向北、z 向上，单位米，原点在西南角。
 *
 * zone：{ id, r: [x0, y0, x1, y1], z: 高度 | { axis, from, to, a, b, rise }, floor, wall, roof }
 *   z 是坡时，从坐标 from 到 to，高度由 a 变到 b；rise 是每级台阶的高度，slope 为真时画成斜坡
 *   wall 是四周墙顶的高度；roof 是 [天花板, 屋顶]
 * box：[x0, y0, x1, y1, z0, z1, 外观, 材质]，高度从所在位置的地面算起 */
const BASE = -1, G = 0.5

export function build({ size, zones, boxes = [], rails = [], gaps = [], ...rest }) {
  const colliders = [], ramps = []
  const put = (x0, y0, x1, y1, z0, z1, look, mat = 'stone', more) => { colliders.push({ c: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], h: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], mat, look, ...more }) }
  const heightIn = (q, x, y) => { const s = q.z; if (typeof s === 'number') return s; const k = Math.min(1, Math.max(0, ((s.axis === 'x' ? x : y) - s.from) / (s.to - s.from))); return s.a + (s.b - s.a) * k }
  const floorAt = (x, y) => { let z = -Infinity; for (const q of zones) if (x >= q.r[0] && x <= q.r[2] && y >= q.r[1] && y <= q.r[3]) z = Math.max(z, heightIn(q, x, y)); return z }

  for (const q of zones) {
    const [x0, y0, x1, y1] = q.r, s = q.z, look = q.floor || 'snow', mat = q.mat || (look === 'grate' ? 'metal' : 'stone')
    if (typeof s === 'number') { put(x0, y0, x1, y1, BASE, s, look, mat); continue }
    const X = s.axis === 'x', n = Math.max(1, Math.round(Math.abs(s.b - s.a) / (s.rise || 0.18))), lo = X ? x0 : y0, hi = X ? x1 : y1, up = s.to > s.from
    const strip = (a, b, z, more) => { if (b - a > 1e-6) X ? put(a, y0, b, y1, BASE, z, look, mat, more) : put(x0, a, x1, b, BASE, z, look, mat, more) }
    // 坡两头的平地
    strip(lo, Math.min(s.from, s.to), up ? s.a : s.b); strip(Math.max(s.from, s.to), hi, up ? s.b : s.a)
    for (let i = 0; i < n; i++) { const a = s.from + (s.to - s.from) * i / n, b = s.from + (s.to - s.from) * (i + 1) / n; strip(Math.min(a, b), Math.max(a, b), s.a + (s.b - s.a) * (i + 0.5) / n, s.slope ? { hide: true } : undefined) }
    if (s.slope) ramps.push({ r: X ? [Math.min(s.from, s.to), y0, Math.max(s.from, s.to), y1] : [x0, Math.min(s.from, s.to), x1, Math.max(s.from, s.to)], axis: s.axis, a: up ? s.a : s.b, b: up ? s.b : s.a, look })
  }

  /* 墙：能走的地方往外一米都是墙，高度取旁边最高的那一档；相同的格子并成大块 */
  const W = size[0] / G, H = size[1] / G, top = new Float32Array(W * H), kind = new Array(W * H).fill(''), free = new Uint8Array(W * H)
  const each = ([x0, y0, x1, y1], f, m = 0) => { for (let v = Math.max(0, Math.round(y0 / G) - m); v < Math.min(H, Math.round(y1 / G) + m); v++) for (let u = Math.max(0, Math.round(x0 / G) - m); u < Math.min(W, Math.round(x1 / G) + m); u++) f(v * W + u) }
  for (const q of zones) each(q.r, (i) => { free[i] = 1 })
  for (const q of zones) each(q.r, (i) => { if (!free[i] && q.wall > top[i]) { top[i] = q.wall; kind[i] = q.side || 'rock' } }, 2)
  for (const g of gaps) each(g, (i) => { if (!free[i]) { top[i] = 0; kind[i] = '' } })
  const done = new Uint8Array(W * H)
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
    const i = v * W + u; if (!kind[i] || done[i]) continue
    const same = (j) => !done[j] && kind[j] === kind[i] && top[j] === top[i]
    let w = 1; while (u + w < W && same(i + w)) w++
    let h = 1; for (; v + h < H; h++) { let ok = true; for (let k = 0; k < w && ok; k++) ok = same(i + h * W + k); if (!ok) break }
    for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) done[i + b * W + a] = 1
    put(u * G, v * G, (u + w) * G, (v + h) * G, BASE, top[i], kind[i])
  }
  for (const q of zones) if (q.roof) put(...q.r, q.roof[0], q.roof[1], 'roof')
  for (const g of rails) put(g[0], g[1], g[2], g[3], g[4] ?? BASE, g[5] ?? 9, 'rail', 'rail', { hide: true })
  for (const [x0, y0, x1, y1, a, b, look, mat, more] of boxes) { const z = more?.abs ? 0 : floorAt((x0 + x1) / 2, (y0 + y1) / 2); put(x0, y0, x1, y1, z + a, z + b, look, mat, more) }
  return { size, colliders, ramps, zones: zones.map(({ id, r, z, roof }) => ({ id, r, z: typeof z === 'number' ? z : (z.a + z.b) / 2, in: !!roof })), floorAt, ...rest }
}
