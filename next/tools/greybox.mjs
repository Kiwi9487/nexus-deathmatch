/* 给白方块地图烘光照：node next/tools/greybox.mjs snow <天空目录>
 * 读 sky_snow.py 写出的 sky.f32，算天光、阳光反弹和室内灯光，写出 public/next/map/<id>/ 下的 irr.bin（逐顶点）、probes.bin（给人物用）和 env.webp（反射）。
 * 直射阳光由游戏实时投影，不烘进去。 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import { LOOKS, mesh } from '../core/maps/blockmesh.js'

const [id, dir] = isMainThread ? process.argv.slice(2) : workerData.args, L = (await import(`../core/maps/${id}.js`)).default
const [SX, SY] = L.size, LAMP = 22, PASS = [96, 128, 320], GZ = 11, BASE = -1
const sun = L.view.sunDir, sl = Math.hypot(...sun), S = [sun[0] / sl, -sun[2] / sl, sun[1] / sl], SC = L.view.sun.slice(1).map((c) => c * L.view.sun[0] / Math.PI)      // 地图坐标：x 东 y 北 z 上
const sky = new Float32Array(readFileSync(dir + '/sky.f32').buffer.slice(0)), skyAt = (d, o) => { const u = 1 - Math.atan2(d[1], d[0]) / (2 * Math.PI), i = (Math.min(255, Math.floor((0.5 - Math.asin(Math.max(-1, Math.min(1, d[2]))) / Math.PI) * 256)) * 512 + (Math.floor((u % 1) * 512) + 512) % 512) * 3; o[0] = sky[i]; o[1] = sky[i + 1]; o[2] = sky[i + 2] }

/* ---------- 光线求交：2 米格子里的轴对齐方块 ---------- */
const B = L.colliders.filter((c) => c.look !== 'rail' && !c.hide).map((c) => ({ a: c.c.map((v, i) => v - c.h[i]), b: c.c.map((v, i) => v + c.h[i]), k: LOOKS[c.look].c }))
for (const r of L.ramps) { const X = r.axis === 'x', lo = X ? r.r[0] : r.r[1], hi = X ? r.r[2] : r.r[3], n = Math.ceil((hi - lo) / 0.4); for (let i = 0; i < n; i++) { const s = lo + (hi - lo) * i / n, t = lo + (hi - lo) * (i + 1) / n, z = r.a + (r.b - r.a) * (i + 0.5) / n; B.push({ a: X ? [s, r.r[1], BASE] : [r.r[0], s, BASE], b: X ? [t, r.r[3], z] : [r.r[2], t, z], k: LOOKS[r.look].c }) } }
const G = 2, NX = Math.ceil(SX / G), NY = Math.ceil(SY / G), cells = Array.from({ length: NX * NY }, () => [])
B.forEach((q, i) => { for (let v = Math.max(0, Math.floor(q.a[1] / G)); v <= Math.min(NY - 1, Math.floor((q.b[1] - 1e-6) / G)); v++) for (let u = Math.max(0, Math.floor(q.a[0] / G)); u <= Math.min(NX - 1, Math.floor((q.b[0] - 1e-6) / G)); u++) cells[v * NX + u].push(i) })
const F = new Float64Array(B.length * 6); B.forEach((q, i) => F.set([...q.a, ...q.b], i * 6)); const C = cells.map((l) => Int32Array.from(l))
const H = { t: 0, i: -1, ax: 0, sg: 1 }
function cast(ox, oy, oz, dx, dy, dz, max, any) {
  const ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let u = Math.floor(ox / G), v = Math.floor(oy / G), t = 0; H.t = max; H.i = -1
  const su = dx > 0 ? 1 : -1, sv = dy > 0 ? 1 : -1; let tu = ((u + (su > 0 ? 1 : 0)) * G - ox) * ix, tv = ((v + (sv > 0 ? 1 : 0)) * G - oy) * iy; const du = Math.abs(G * ix), dv = Math.abs(G * iy)
  while (t < H.t) {
    if (u < 0 || v < 0 || u >= NX || v >= NY) break
    const c = C[v * NX + u]
    for (let n = 0; n < c.length; n++) {
      const j = c[n] * 6; let a = (F[j] - ox) * ix, b = (F[j + 3] - ox) * ix, t0 = Math.min(a, b), t1 = Math.max(a, b), ax = 0
      a = (F[j + 1] - oy) * iy; b = (F[j + 4] - oy) * iy; const y0 = Math.min(a, b); if (y0 > t0) { t0 = y0; ax = 1 } t1 = Math.min(t1, Math.max(a, b))
      a = (F[j + 2] - oz) * iz; b = (F[j + 5] - oz) * iz; const z0 = Math.min(a, b); if (z0 > t0) { t0 = z0; ax = 2 } t1 = Math.min(t1, Math.max(a, b))
      if (t1 >= Math.max(t0, 0) && t0 > 0 && t0 < H.t) { H.t = t0; H.i = c[n]; H.ax = ax; H.sg = (ax === 0 ? dx : ax === 1 ? dy : dz) > 0 ? -1 : 1; if (any) return true }
    }
    if (oz + dz * t > 12 && dz > 0) break
    if (tu < tv) { t = tu; tu += du; u += su } else { t = tv; tv += dv; v += sv }
  }
  return H.i >= 0
}
const inside = (p) => { const u = Math.floor(p[0] / G), v = Math.floor(p[1] / G); if (u < 0 || v < 0 || u >= NX || v >= NY) return true; for (const i of C[v * NX + u]) { const j = i * 6; if (p[0] > F[j] && p[0] < F[j + 3] && p[1] > F[j + 1] && p[1] < F[j + 4] && p[2] > F[j + 2] && p[2] < F[j + 5]) return true } return false }

/* ---------- 某点朝 n 方向收到的光（除以 π） ---------- */
const V = (x, y, z, f) => (Math.min(GZ - 1, Math.max(0, Math.floor(z - BASE))) * SY * SX + Math.min(SY - 1, Math.max(0, Math.floor(y))) * SX + Math.min(SX - 1, Math.max(0, Math.floor(x)))) * 24 + f * 4
const tmp = [0, 0, 0], ham = (i, n) => { let b = i, r = 0, f = 0.5; while (b) { if (b & 1) r += f; f /= 2; b >>= 1 } return [(i + 0.5) / n, r] }
function radiance(vol, ox, oy, oz, d, o) {
  if (!cast(ox, oy, oz, d[0], d[1], d[2], 400)) { skyAt(d, o); return }
  const k = B[H.i].k, ax = H.ax, sg = H.sg, t = H.t - 0.02, x = ox + d[0] * t, y = oy + d[1] * t, z = oz + d[2] * t, nl = S[ax] * sg; o[0] = o[1] = o[2] = 0
  const j = V(x + (ax === 0 ? sg * 0.3 : 0), y + (ax === 1 ? sg * 0.3 : 0), z + (ax === 2 ? sg * 0.3 : 0), ax * 2 + (sg > 0 ? 0 : 1)); if (vol && vol[j + 3]) for (let c = 0; c < 3; c++) o[c] = vol[j + c] / vol[j + 3]
  if (nl > 0 && !cast(x, y, z, S[0], S[1], S[2], 400, true)) for (let c = 0; c < 3; c++) o[c] += SC[c] * nl
  for (let c = 0; c < 3; c++) o[c] *= k[c]
}
function gather(vol, p, n, rays, o) {
  const a = Math.abs(n[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], t = [a[1] * n[2] - a[2] * n[1], a[2] * n[0] - a[0] * n[2], a[0] * n[1] - a[1] * n[0]], l = Math.hypot(...t); for (let c = 0; c < 3; c++) t[c] /= l
  const b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]]; o[0] = o[1] = o[2] = 0
  for (let i = 0; i < rays; i++) { const [u, v] = ham(i, rays), r = Math.sqrt(u), h = v * Math.PI * 2, x = r * Math.cos(h), y = r * Math.sin(h), z = Math.sqrt(1 - u); radiance(vol, p[0], p[1], p[2], [t[0] * x + b[0] * y + n[0] * z, t[1] * x + b[1] * y + n[1] * z, t[2] * x + b[2] * y + n[2] * z], tmp); for (let c = 0; c < 3; c++) o[c] += tmp[c] / rays }
  for (const q of L.lamps || []) {
    const cx = (q[0] + q[2]) / 2, cy = (q[1] + q[3]) / 2; if (Math.hypot(cx - p[0], cy - p[1]) > 20) continue
    const area = (q[2] - q[0]) * (q[3] - q[1]), g = LOOKS[q[5] === 'r' ? 'lampr' : 'lamp'].glow
    for (let i = 0; i < 4; i++) { const f = (i + 0.5) / 4, e = [q[0] + (q[2] - q[0]) * f - p[0], q[1] + (q[3] - q[1]) * f - p[1], q[4] - 0.03 - p[2]], d = Math.hypot(...e); for (let c = 0; c < 3; c++) e[c] /= d; const w = (e[0] * n[0] + e[1] * n[1] + e[2] * n[2]) * e[2]; if (w > 0 && !cast(p[0], p[1], p[2], e[0], e[1], e[2], d - 0.02, true)) for (let c = 0; c < 3; c++) o[c] += g[c] * LAMP * area * w / (Math.PI * Math.max(d * d, 0.3)) / 4 }
  }
}

if (!isMainThread) {
  const { P, N, vol, out, view } = workerData, o = [0, 0, 0]
  parentPort.on('message', ({ a, b, pass, rays, kind }) => {
    if (kind === 'env') { for (let i = a; i < b; i++) { const v = (Math.floor(i / 512) + 0.5) / 256, u = (i % 512 + 0.5) / 512, el = (v - 0.5) * Math.PI, az = (u - 0.5) * 2 * Math.PI, d = [Math.cos(az) * Math.cos(el), -Math.sin(az) * Math.cos(el), Math.sin(el)]; radiance(vol, ...view, d, o); if (d[0] * S[0] + d[1] * S[1] + d[2] * S[2] > 0.9996 && !cast(...view, ...d, 400, true)) { o[0] += 14; o[1] += 13; o[2] += 11 } out.set(o, i * 3) } } else
    for (let i = a; i < b; i++) { gather(pass ? vol : null, [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]], rays, o); out.set(o, i * 3) }
    parentPort.postMessage(0)
  })
} else {
  /* 取样点：顶点往所在小块的中间缩一点、再离开表面一点，墙根处才不会取到墙里面 */
  const g = mesh(L), pos = [], nor = []
  for (const q of g) for (let i = 0; i < q.p.length / 3; i++) { const s = q.s[i], p = [q.p[i * 3], q.p[i * 3 + 1], q.p[i * 3 + 2]], n = [q.n[i * 3], q.n[i * 3 + 1], q.n[i * 3 + 2]]; const du = s[0] / s[2] - p[s[3]], dv = s[1] / s[2] - p[s[4]], l = Math.max(Math.hypot(du, dv), 1e-6), k = Math.min(0.5, 0.09 / l); p[s[3]] += du * k; p[s[4]] += dv * k; for (let c = 0; c < 3; c++) p[c] += n[c] * 0.03; if (inside(p)) for (let c = 0; c < 3; c++) p[c] += n[c] * 0.15; pos.push(...p); nor.push(...n) }
  const nv = pos.length / 3, AX = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0], [0, 1, 0]], cell = []      // three 的 +z 是地图的 -y
  const spot = (x, y, z) => { for (const h of [1.2, 0.8, 1.7, 0.4]) if (!inside([x, y, z + h])) return z + h; return null }, floors = (x, y) => { const l = []; for (const c of L.colliders) if (c.look !== 'rail' && Math.abs(x - c.c[0]) <= c.h[0] && Math.abs(y - c.c[1]) <= c.h[1]) l.push(c.c[2] + c.h[2]); return l }
  for (const up of [0, 1]) for (let y = 0; y < SY; y++) for (let x = 0; x < SX; x++) {
    let f = L.floorAt(x + 0.5, y + 0.5), z = null
    if (Number.isFinite(f)) { if (up) { const h = floors(x + 0.5, y + 0.5).filter((v) => v > 4.9 && v < 6.3).sort((a, b) => a - b)[0]; if (h !== undefined) f = h; else if (L.zones.every((q) => !(q.in && x + 0.5 > q.r[0] && x + 0.5 < q.r[2] && y + 0.5 > q.r[1] && y + 0.5 < q.r[3]))) f += 2.4 } z = spot(x + 0.5, y + 0.5, f) }
    if (z === null) { cell.push(-1); continue }
    cell.push(pos.length / 3 - nv); for (const n of AX) { pos.push(x + 0.5, y + 0.5, z); nor.push(...n) }
  }
  const n = pos.length / 3, shared = (len) => new Float32Array(new SharedArrayBuffer(len * 4)), P = shared(n * 3), N = shared(n * 3), vol = shared(SX * SY * GZ * 24), out = shared(Math.max(n, 512 * 256) * 3), view = L.eye || [63.6, 55, 5.4]; P.set(pos); N.set(nor)
  console.log('顶点', nv, '探针', (n - nv) / 6)
  const W = Array.from({ length: Math.min(4, os.cpus().length) }, () => new Worker(new URL(import.meta.url), { workerData: { args: [id, dir], P, N, vol, out, view } }))
  const run = (total, msg, step = 1024) => new Promise((ok) => { let next = 0, busy = 0; const feed = (w) => { if (next >= total) { if (!busy) ok(); return } const a = next, b = next = Math.min(total, a + step); busy++; w.postMessage({ a, b, ...msg }) }; for (const w of W) { w.removeAllListeners('message'); w.on('message', () => { busy--; feed(w) }); feed(w) } })
  for (const [pass, rays] of PASS.entries()) {
    const t = Date.now(); await run(n, { pass, rays }); console.log('第', pass + 1, '遍', ((Date.now() - t) / 1000).toFixed(1), '秒')
    // 把结果摊进一米的格子，下一遍里当作反弹光
    vol.fill(0); for (let i = 0; i < nv; i++) { const a = [0, 1, 2].reduce((m, c) => (Math.abs(N[i * 3 + c]) > Math.abs(N[i * 3 + m]) ? c : m), 0), sg = N[i * 3 + a] > 0 ? 0 : 1, j = V(P[i * 3] + (a === 0 ? N[i * 3] * 0.27 : 0), P[i * 3 + 1] + (a === 1 ? N[i * 3 + 1] * 0.27 : 0), P[i * 3 + 2] + (a === 2 ? N[i * 3 + 2] * 0.27 : 0), a * 2 + sg); for (let c = 0; c < 3; c++) vol[j + c] += out[i * 3 + c]; vol[j + 3]++ }
  }
  const enc = (v) => Math.min(255, Math.round(Math.sqrt(Math.max(0, v) / 3) * 255)), to = `public/next/map/${id}/`; mkdirSync(to, { recursive: true })
  writeFileSync(to + 'irr.bin', Uint8Array.from({ length: nv * 3 }, (_, i) => enc(out[i])))
  // 墙里的格子没有光：取最近的有效格子，人贴墙时插值才不会变暗
  const pr = new Uint8Array(cell.length * 18), M = SX * SY
  for (let u = 0; u < 2; u++) for (let y = 0; y < SY; y++) for (let x = 0; x < SX; x++) { let k = cell[u * M + y * SX + x]; for (let r = 1; k < 0 && r < 60; r++) for (let j = -r; j <= r && k < 0; j++) for (let i = -r; i <= r && k < 0; i++) if (Math.max(Math.abs(i), Math.abs(j)) === r && x + i >= 0 && x + i < SX && y + j >= 0 && y + j < SY) k = cell[u * M + (y + j) * SX + x + i]; for (let i = 0; i < 18; i++) pr[(u * M + y * SX + x) * 18 + i] = enc(out[(nv + k) * 3 + i]) }
  writeFileSync(to + 'probes.bin', pr)
  await run(512 * 256, { kind: 'env', pass: 1 }, 4096)
  const raw = os.tmpdir() + `/env-${id}.rgb`; writeFileSync(raw, Uint8Array.from({ length: 512 * 256 * 3 }, (_, i) => Math.min(255, Math.round(Math.sqrt(out[i] / 16) * 255))))
  execFileSync('python3', ['-c', `from PIL import Image; Image.frombytes('RGB', (512, 256), open('${raw}', 'rb').read()).save('${to}env.webp', quality=95, method=6)`]); rmSync(raw)
  for (const q of ['hi', 'lo']) copyFileSync(`${dir}/sky.${q}.webp`, `${to}sky.${q}.webp`)
  const mean = (a, b) => { const l = []; for (let i = a; i < b; i++) l.push((out[i * 3] + out[i * 3 + 1] + out[i * 3 + 2]) / 3); l.sort((x, y) => x - y); return [0.1, 0.5, 0.9].map((q) => l[Math.floor(l.length * q)].toFixed(3)) }
  void mean; console.log('写好', to); process.exit(0)
}
