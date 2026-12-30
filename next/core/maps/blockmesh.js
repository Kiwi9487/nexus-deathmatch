/* 白方块地图的画面网格：由 blocks.js 的碰撞体生成，按外观分组。
 * 烘光照的工具（next/tools/greybox.mjs）和游戏用同一份代码，顶点顺序一致，所以光照只存成一串颜色。
 * 每个面按大约一米切开，并在别的方块边缘处加密，贴着墙根和箱子的地方才有柔和的明暗。 */
const BASE = -1, STEP = 1.1, E = 1e-3
/* 每种外观的反照率，画面和烘焙共用；glow 是自发光 */
export const LOOKS = {
  snow: { c: [0.62, 0.645, 0.69], r: 0.92, tile: 1 }, rock: { c: [0.36, 0.36, 0.39], r: 0.95, tile: 1 }, floor: { c: [0.40, 0.41, 0.42], r: 0.72, tile: 1 }, grate: { c: [0.26, 0.28, 0.31], r: 0.55, tile: 0.5 },
  wall: { c: [0.55, 0.57, 0.60], r: 0.85, tile: 1 }, roof: { c: [0.42, 0.44, 0.47], r: 0.85, tile: 1 }, cover: { c: [0.72, 0.43, 0.20], r: 0.75, tile: 1 }, bag: { c: [0.52, 0.47, 0.35], r: 0.95, tile: 0.5 },
  steel: { c: [0.33, 0.41, 0.49], r: 0.55, tile: 1 }, metal: { c: [0.42, 0.45, 0.48], r: 0.5, tile: 0.5 }, dark: { c: [0.10, 0.11, 0.12], r: 0.8, tile: 1 }, pipe: { c: [0.62, 0.30, 0.17], r: 0.6, tile: 1 }, heli: { c: [0.30, 0.36, 0.30], r: 0.6, tile: 1 },
  lamp: { c: [1, 1, 1], r: 0.5, tile: 1, glow: [1, 0.93, 0.82] }, lampr: { c: [1, 1, 1], r: 0.5, tile: 1, glow: [1, 0.16, 0.08] },
}

export function mesh({ colliders, ramps, lamps = [] }) {
  const box = colliders.map((c) => ({ a: c.c.map((v, i) => v - c.h[i]), b: c.c.map((v, i) => v + c.h[i]), look: c.look, hide: !!c.hide })), solid = box.filter((q) => q.look !== 'rail')
  // 2 米一格的索引，查某处被哪些方块占着
  const cell = new Map(), key = (u, v) => u * 512 + v; solid.forEach((q, id) => { q.id = id; for (let u = Math.floor(q.a[0] / 2 - 0.05); u <= Math.floor(q.b[0] / 2 + 0.05); u++) for (let v = Math.floor(q.a[1] / 2 - 0.05); v <= Math.floor(q.b[1] / 2 + 0.05); v++) { const k = key(u, v); if (!cell.has(k)) cell.set(k, []); cell.get(k).push(q) } })
  const at = (x, y) => cell.get(key(Math.floor(x / 2), Math.floor(y / 2))) || []
  const inside = (p, skip) => at(p[0], p[1]).some((q) => q !== skip && p[0] > q.a[0] + E && p[0] < q.b[0] - E && p[1] > q.a[1] + E && p[1] < q.b[1] - E && p[2] > q.a[2] + E && p[2] < q.b[2] - E)
  const out = {}, group = (look) => (out[look] ||= { p: [], n: [], uv: [], s: [], i: [] })
  /* 一个面：ax 是法线轴，dir 是朝向，at0 是平面位置，[u0,u1]×[v0,v1] 是范围 */
  function face(q, ax, dir) {
    const [U, V] = ax === 0 ? [1, 2] : ax === 1 ? [0, 2] : [0, 1], w = dir > 0 ? q.b[ax] : q.a[ax], lo = [q.a[U], Math.max(q.a[V], V === 2 ? BASE + 0.99 : -99)], hi = [q.b[U], q.b[V]]; if (hi[1] - lo[1] < E) return
    // 切线：均匀的，加上碰到这个面的方块边缘
    const lines = [0, 1].map((k) => { const s = new Set(), len = hi[k] - lo[k], n = Math.max(1, Math.round(len / STEP)); for (let i = 0; i <= n; i++) s.add(+(lo[k] + len * i / n).toFixed(4)); return s })
    const hard = [new Set([lo[0], hi[0]]), new Set([lo[1], hi[1]])]
    for (const o of solid) {
      if (o === q || o.hide || o.a[ax] > w + 0.02 && dir > 0 || o.b[ax] < w - 0.02 && dir < 0 || (dir > 0 ? o.b[ax] < w - E : o.a[ax] > w + E) || o.a[U] > hi[0] || o.b[U] < lo[0] || o.a[V] > hi[1] || o.b[V] < lo[1]) continue
      for (const [k, A] of [[0, U], [1, V]]) for (const [e, sg] of [[o.a[A], -1], [o.b[A], 1]]) if (e > lo[k] + 0.01 && e < hi[k] - 0.01) { hard[k].add(+e.toFixed(4)); const f = e + sg * 0.32; if (f > lo[k] + 0.05 && f < hi[k] - 0.05) lines[k].add(+f.toFixed(4)) }
    }
    const [us, vs] = [0, 1].map((k) => { const h = [...hard[k]].map((v) => +(+v).toFixed(4)), l = [...lines[k]].filter((v) => h.every((e) => Math.abs(e - v) > 0.12)); return [...new Set([...h, ...l])].sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1] > 0.004) })
    const g = group(q.look), id = new Map(), put = (i, j, cu, cv) => {
      const k = j * us.length + i; let v = id.get(k); if (v !== undefined) { g.s[v][0] += cu; g.s[v][1] += cv; g.s[v][2]++; return v }
      v = g.p.length / 3; id.set(k, v); const p = [0, 0, 0]; p[ax] = w; p[U] = us[i]; p[V] = vs[j]; g.p.push(...p); const n = [0, 0, 0]; n[ax] = dir; g.n.push(...n); g.uv.push(...(ax === 2 ? [p[0], p[1]] : [p[U], p[2]])); g.s.push([cu, cv, 1, U, V]); return v
    }
    for (let j = 0; j + 1 < vs.length; j++) for (let i = 0; i + 1 < us.length; i++) {
      const cu = (us[i] + us[i + 1]) / 2, cv = (vs[j] + vs[j + 1]) / 2, p = [0, 0, 0]; p[ax] = w + dir * 0.004; p[U] = cu; p[V] = cv
      if (inside(p, q)) continue
      if (at(p[0], p[1]).some((o) => o.id < q.id && !o.hide && Math.abs((dir > 0 ? o.b[ax] : o.a[ax]) - w) < 0.003 && cu > o.a[U] && cu < o.b[U] && cv > o.a[V] && cv < o.b[V])) continue      // 两个面叠在同一平面：只留一个
      const a = put(i, j, cu, cv), b = put(i + 1, j, cu, cv), c = put(i + 1, j + 1, cu, cv), d = put(i, j + 1, cu, cv), flip = (ax === 1) !== (dir < 0)
      g.i.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]))
    }
  }
  for (const q of solid) { if (q.hide) continue; for (const [ax, d] of [[0, -1], [0, 1], [1, -1], [1, 1], [2, 1]]) face(q, ax, d); if (q.a[2] > BASE + 0.01) face(q, 2, -1) }
  // 栏杆：两根横杆加立柱；灯：贴着天花板的灯条
  const thin = (a, b, look) => { const q = { a, b, look }; for (const ax of [0, 1, 2]) for (const d of [-1, 1]) face(q, ax, d) }
  for (const q of box) {
    if (q.look !== 'rail' || q.hide) continue
    const X = q.b[0] - q.a[0] > q.b[1] - q.a[1], A = X ? 0 : 1, m = (q.a[1 - A] + q.b[1 - A]) / 2, len = q.b[A] - q.a[A], n = Math.max(1, Math.round(len / 1.8)), bar = (s, t, z0, z1, w) => thin(X ? [s, m - w, z0] : [m - w, s, z0], X ? [t, m + w, z1] : [m + w, t, z1], 'metal')
    for (const z of [q.b[2] - 0.06, (q.a[2] + q.b[2]) / 2]) bar(q.a[A], q.b[A], z, z + 0.05, 0.025)
    for (let i = 0; i <= n; i++) { const s = q.a[A] + (len - 0.05) * i / n; bar(s, s + 0.05, q.a[2], q.b[2] - 0.06, 0.025) }
  }
  for (const l of lamps) thin([l[0], l[1], l[4]], [l[2], l[3], l[4] + 0.07], l[5] === 'r' ? 'lampr' : 'lamp')
  // 斜坡：碰撞是一级级很矮的台阶，画面上是一整块斜面
  for (const { r, axis, a, b, look } of ramps) {
    const X = axis === 'x', lo = X ? r[0] : r[1], hi = X ? r[2] : r[3], s0 = X ? r[1] : r[0], s1 = X ? r[3] : r[2], n = Math.max(2, Math.round((hi - lo) / 0.9)), m = Math.max(2, Math.round((s1 - s0) / 0.9)), g = group(look), base = g.p.length / 3, l = Math.hypot(hi - lo, b - a), N = X ? [-(b - a) / l, 0, (hi - lo) / l] : [0, -(b - a) / l, (hi - lo) / l]
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const t = lo + (hi - lo) * i / n, s = s0 + (s1 - s0) * j / m, x = X ? t : s, y = X ? s : t; g.p.push(x, y, a + (b - a) * i / n + 0.012); g.n.push(...N); g.uv.push(x, y); g.s.push([(r[0] + r[2]) / 2, (r[1] + r[3]) / 2, 1, 0, 1]) }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const p = base + j * (n + 1) + i, q = p + 1, t = p + n + 2, u = p + n + 1; g.i.push(...(X ? [p, q, t, p, t, u] : [p, t, q, p, u, t])) }
  }
  return Object.keys(out).sort().map((look) => { const g = out[look]; return { look, p: new Float32Array(g.p), n: new Float32Array(g.n), uv: new Float32Array(g.uv), s: g.s, i: new Uint32Array(g.i) } })
}
