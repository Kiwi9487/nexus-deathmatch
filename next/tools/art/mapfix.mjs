// 烘焙并导出地图之后跑：node mapfix.mjs <地图>…；改写 map.glb，写 open.bin，之后再跑 maplo.mjs
// 1. 两个部件的面叠在同一平面上时，被压住的那块烘出来是纯黑的，会露出黑条；删掉它
// 2. 同材质完全叠在一起的面会闪，只留大的
// 3. open.bin：每半米一格、一格一位，记下地面露不露天。着色器按光照贴图决定哪里有水洼，水花照这张表就能和画面对上
import fs from 'node:fs'; import sharp from 'sharp'
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import { MAPS as DM } from '../../core/maps/index.js'
import { DUEL_MAPS } from '../../core/maps/duel.js'

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready])
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
const POOL = process.env.POOL || new URL('../../../public/next/map', import.meta.url).pathname
const MAPS = { ...DM, ...DUEL_MAPS }
const CELL = 1.5, BLACK = 26, FLOOR = /^(ground|floor|street|cobble|pave|sidewalk)/, SKIP = /cloth|safety/      // SKIP：薄布和镂空件，两面本来就叠着
const sub = (a, b) => a.map((x, i) => x - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const SPOTS = []; for (let i = 0; i < 7; i++) for (let j = 0; j < 7 - i; j++) { const a = (i + 0.33) / 7, b = (j + 0.33) / 7; SPOTS.push([a, b, 1 - a - b]) }
const mixAt = (v, w) => v[0].map((_, k) => v[0][k] * w[0] + v[1][k] * w[1] + v[2][k] * w[2])
const bary = (f, p) => {
  const u = sub(f.q[1], f.q[0]), v = sub(f.q[2], f.q[0]), w = sub(p, f.q[0]), a = dot(u, u), b = dot(u, v), c = dot(v, v), g = dot(w, u), h = dot(w, v), D = a * c - b * b
  const s = (c * g - b * h) / D, t = (a * h - b * g) / D; return [1 - s - t, s, t]
}

for (const id of process.argv.slice(2)) {
  const doc = await io.read(`${POOL}/${id}/map.glb`), { data, info } = await sharp(`${POOL}/${id}/lm.webp`).raw().toBuffer({ resolveWithObject: true })
  const light = ([u, v]) => { const x = Math.min(info.width - 1, Math.max(0, Math.floor(u * info.width))), y = Math.min(info.height - 1, Math.max(0, Math.floor(v * info.height))), i = (y * info.width + x) * info.channels; return [data[i], data[i + 1], data[i + 2]] }
  const peak = (uv) => Math.max(...light(uv)), faces = [], grid = new Map(), dead = new Map()
  for (const node of doc.getRoot().listNodes()) for (const prim of node.getMesh()?.listPrimitives() || []) {
    const pos = prim.getAttribute('POSITION'), lm = prim.getAttribute('TEXCOORD_1'), ix = prim.getIndices().getArray(), M = node.getWorldMatrix(), name = prim.getMaterial().getName(); if (!lm) continue
    const at = (i) => { const p = pos.getElement(i, []); return [0, 1, 2].map((k) => M[k] * p[0] + M[4 + k] * p[1] + M[8 + k] * p[2] + M[12 + k]) }
    for (let t = 0; t < ix.length; t += 3) {
      const q = [at(ix[t]), at(ix[t + 1]), at(ix[t + 2])], n = cross(sub(q[1], q[0]), sub(q[2], q[0])), A = Math.hypot(...n) / 2; if (A < 0.004) continue
      const u = n.map((x) => x / A / 2), f = { prim, name, t, q, u, A, d: dot(u, q[0]), uv: [0, 1, 2].map((j) => lm.getElement(ix[t + j], [])), lo: [0, 1, 2].map((k) => Math.min(q[0][k], q[1][k], q[2][k])), hi: [0, 1, 2].map((k) => Math.max(q[0][k], q[1][k], q[2][k])) }
      f.m = SPOTS.reduce((s, w) => s + peak(mixAt(f.uv, w)), 0) / SPOTS.length; faces.push(f)
      const [a, b] = [f.lo, f.hi].map((p) => p.map((v) => Math.floor(v / CELL))); for (let x = a[0]; x <= b[0]; x++) for (let y = a[1]; y <= b[1]; y++) for (let z = a[2]; z <= b[2]; z++) { const k = `${x},${y},${z}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(f) }
    }
  }
  const around = (p) => grid.get(p.map((v) => Math.floor(v / CELL)).join()) || [], drop = (f) => { f.gone = true; if (!dead.has(f.prim)) dead.set(f.prim, new Set()); dead.get(f.prim).add(f.t) }
  let black = 0, twin = 0
  for (const f of faces) {
    if (f.m > BLACK || SKIP.test(f.name) || Math.abs(f.lo[0]) > 80) continue
    let n = 0, sum = 0
    for (const w of SPOTS) { const p = mixAt(f.q, w); let best = 0; for (const g of around(p)) if (g !== f && !g.gone && Math.abs(dot(g.u, f.u)) > 0.9995 && Math.abs(dot(f.u, g.q[0]) - f.d) < 0.0025) { const b = bary(g, p); if (b.every((v) => v > -0.01)) best = Math.max(best, peak(mixAt(g.uv, b))) } if (best > f.m + 14) { n++; sum += best } }
    if (n > SPOTS.length * 0.85 && sum / n > f.m + 14) { drop(f); black++ }
  }
  for (const f of faces.filter((x) => !x.gone && !SKIP.test(x.name) && Math.abs(x.lo[0]) < 80).sort((a, b) => a.A - b.A)) {
    if (SPOTS.every((w) => { const p = mixAt(f.q, w); return around(p).some((g) => g !== f && !g.gone && g.prim === f.prim && g.A >= f.A * 0.999 && dot(g.u, f.u) > 0.9995 && Math.abs(dot(f.u, g.q[0]) - f.d) < 0.002 && bary(g, p).every((v) => v > -0.02)) })) { drop(f); twin++ }
  }
  for (const [prim, kill] of dead) { const ix = prim.getIndices(), a = ix.getArray(), keep = []; for (let t = 0; t < a.length; t += 3) if (!kill.has(t)) keep.push(a[t], a[t + 1], a[t + 2]); prim.setIndices(ix.clone().setArray(new a.constructor(keep))) }      // 索引可能几个网格共用，先复制
  if (dead.size) { doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER }); await io.write(`${POOL}/${id}/map.glb`, doc) }

  // 地图模型以西南角为原点，游戏以中心为原点
  const [W, D] = MAPS[id].size, cols = W * 2, bits = new Uint8Array(Math.ceil(cols * D * 2 / 8)), ground = faces.filter((f) => f.u[1] > 0.99 && f.lo[1] < 1.2 && FLOOR.test(f.name)); let open = 0
  for (let j = 0; j < D * 2; j++) for (let i = 0; i < cols; i++) {
    const x = (i + 0.5) / 2, z = (j + 0.5) / 2 - D; let top = null
    for (const f of ground) if (x >= f.lo[0] && x <= f.hi[0] && z >= f.lo[2] && z <= f.hi[2] && (!top || f.lo[1] > top.f.lo[1])) { const w = bary(f, [x, f.q[0][1], z]); if (w.every((v) => v > -0.001)) top = { f, w } }
    if (top && light(mixAt(top.f.uv, top.w)).reduce((s, v) => s + v, 0) / 765 > 0.25) { bits[(j * cols + i) >> 3] |= 1 << ((j * cols + i) & 7); open++ }
  }
  fs.writeFileSync(`${POOL}/${id}/open.bin`, bits); console.log(id, '黑面', black, '重叠面', twin, '露天', (open / cols / D / 2 * 100).toFixed(0) + '%')
}
