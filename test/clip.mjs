/* 自动跑图：让一个“探路的人”用真实的移动规则跑遍整张地图（走、跑、跳、滑铲、攀爬，专挑没去过的地方），每一刻都查两件事：
 *   穿模：眼睛、胸口、小腿走过的线段有没有穿过地图上看得见的面
 *   瞬移：一刻之内挪动的距离有没有超过身体能达到的速度
 * 用法：node test/clip.mjs [地图，默认全部] [秒数，默认每张 25] [随机种子]。发现问题就列出位置并以 1 退出。 */
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { BODY, BTN, DT, MOVE } from '../next/core/constants.js'
import { MAPS as DM } from '../next/core/maps/index.js'
import { DUEL_MAPS } from '../next/core/maps/duel.js'
import { createWorld } from '../next/core/world.js'
import { addPlayer, createSim, createState, eyeHeight } from '../next/core/sim.js'

const MAPS = { ...DM, ...DUEL_MAPS }
/* 这些本来就能穿：远景、水、贴花、灯泡、枝叶、电线，和垂下来的软布 */
const SOFT = /haze|water|decal|poster|shrub|leaf|glass|cloth|void|rubber|bulb/
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [only = 'all', secs = 25, seed = 1] = process.argv.slice(2); let bad = 0
  for (const id of Object.keys(MAPS)) if (only === 'all' || only === id) { const r = await check(id, MAPS[id], await meshOf(id, MAPS[id].size), +secs, +seed); report(id, r); bad += r.jumps.length + r.list.length }
  process.exit(bad ? 1 : 0)
}

export async function meshOf(id, [sx, sz]) {
  const buf = fs.readFileSync(new URL(`../public/next/map/${id}/map.glb`, import.meta.url))
  globalThis.self ||= globalThis
  const g = await new Promise((ok, no) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), '', ok, no))
  g.scene.position.set(-sx / 2, 0, sz / 2); g.scene.updateMatrixWorld(true); const T = [], M = []
  g.scene.traverse((o) => {
    if (!o.isMesh || SOFT.test(o.material.name)) return
    const P = o.geometry.attributes.position, I = o.geometry.index, v = o.position.clone(), n = I ? I.count : P.count
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, I ? I.getX(i) : i).applyMatrix4(o.matrixWorld); T.push(v.x, v.y, v.z) }
    for (let i = 0; i < n / 3; i++) M.push(o.material.name)
  })
  return grid(new Float32Array(T), M)
}
/* 三角形按 0.5 米的格子存，线段只查经过的格子 */
function grid(T, M) {
  const C = 0.5, cells = new Map(), key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512, f = (v) => Math.floor(v / C)
  for (let t = 0; t < M.length; t++) {
    const a = t * 9, lo = [0, 1, 2].map((k) => Math.min(T[a + k], T[a + 3 + k], T[a + 6 + k])), hi = [0, 1, 2].map((k) => Math.max(T[a + k], T[a + 3 + k], T[a + 6 + k]))
    if (lo.some((v, k) => v > (k === 1 ? 12 : 90)) || hi.some((v, k) => v < (k === 1 ? -3 : -90))) continue
    const u = [1, 2].map((q) => [0, 1, 2].map((k) => T[a + q * 3 + k] - T[a + k])), n = [u[0][1] * u[1][2] - u[0][2] * u[1][1], u[0][2] * u[1][0] - u[0][0] * u[1][2], u[0][0] * u[1][1] - u[0][1] * u[1][0]], d = n[0] * T[a] + n[1] * T[a + 1] + n[2] * T[a + 2], r = (Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2])) * C / 2
    for (let x = Math.max(-200, f(lo[0])); x <= Math.min(200, f(hi[0])); x++) for (let y = Math.max(-6, f(lo[1])); y <= Math.min(24, f(hi[1])); y++) for (let z = Math.max(-200, f(lo[2])); z <= Math.min(200, f(hi[2])); z++) {
      if (Math.abs(n[0] * (x + 0.5) * C + n[1] * (y + 0.5) * C + n[2] * (z + 0.5) * C - d) > r + 1e-6) continue
      const k = key(x, y, z); let c = cells.get(k); if (!c) cells.set(k, c = []); c.push(t)
    }
  }
  const part = parts(T, M)
  /* 线段 a→b 穿过的第一个面：返回 [比例, 材质, 三角形]，没有就是 null */
  const cross = (a, b) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; let best = null
    const L = [0, 1, 2].map((k) => f(Math.min(a[k], b[k]))), H = [0, 1, 2].map((k) => f(Math.max(a[k], b[k])))
    for (let x = L[0]; x <= H[0]; x++) for (let y = L[1]; y <= H[1]; y++) for (let z = L[2]; z <= H[2]; z++) for (const t of cells.get(key(x, y, z)) || []) {
      const i = t * 9, e1 = [T[i + 3] - T[i], T[i + 4] - T[i + 1], T[i + 5] - T[i + 2]], e2 = [T[i + 6] - T[i], T[i + 7] - T[i + 1], T[i + 8] - T[i + 2]]
      const px = d[1] * e2[2] - d[2] * e2[1], py = d[2] * e2[0] - d[0] * e2[2], pz = d[0] * e2[1] - d[1] * e2[0], det = e1[0] * px + e1[1] * py + e1[2] * pz
      if (Math.abs(det) < 1e-12) continue
      const sx = a[0] - T[i], sy = a[1] - T[i + 1], sz = a[2] - T[i + 2], u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) continue
      const qx = sy * e1[2] - sz * e1[1], qy = sz * e1[0] - sx * e1[2], qz = sx * e1[1] - sy * e1[0], v = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (v < 0 || u + v > 1) continue
      const s = (e2[0] * qx + e2[1] * qy + e2[2] * qz) / det; if (s >= 0 && s <= 1 && (!best || s < best[0])) best = [s, M[t], t]
    }
    return best
  }
  return { cross, part, tris: T, mats: M }
}
/* 每个三角形属于哪个相连的部件，以及部件的范围 */
function parts(T, M) {
  const at = new Map(), up = new Int32Array(M.length).map((_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i }, box = new Map()
  for (let t = 0; t < M.length; t++) for (let k = 0; k < 9; k += 3) { const q = M[t] + Math.round(T[t * 9 + k] * 200) + ',' + Math.round(T[t * 9 + k + 1] * 200) + ',' + Math.round(T[t * 9 + k + 2] * 200), o = at.get(q); if (o === undefined) at.set(q, t); else up[find(t)] = find(o) }
  for (let t = 0; t < M.length; t++) { const r = find(t); let b = box.get(r); if (!b) box.set(r, b = { id: r, mat: M[t], n: 0, lo: [9e9, 9e9, 9e9], hi: [-9e9, -9e9, -9e9] }); b.n++; for (let k = 0; k < 9; k++) { const v = T[t * 9 + k], a = k % 3; if (v < b.lo[a]) b.lo[a] = v; if (v > b.hi[a]) b.hi[a] = v } }
  return (t) => box.get(find(t))
}

export async function check(id, L, mesh, secs = 25, seed = 1, up = 0) {
  const hit = mesh.cross, W = createWorld(L), s = createState(seed), p = addPlayer(s, 1, 'a', true), sim = createSim(W, s); let sd = seed * 7919 + 13
  const R = () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return sd / 0x7fffffff }
  s.phase = 'live'
  const been = new Map(), jumps = [], through = new Map(), at = (q) => q.map((v) => v.toFixed(2)).join(' ')
  const keep = () => { const k = p.pos.map((v, i) => Math.floor(v / (i === 1 ? 0.6 : 0.8))).join(); const c = been.get(k); if (!c) been.set(k, { n: 0, snap: structuredClone(p) }); return k }
  for (const q of W.spawns) { sim.spawn(p); p.pos = [q.x, q.y, q.z]; p.vel = [0, 0, 0]; keep() }
  const T0 = Date.now(); let ticks = 0, far = 0, high = [0]
  while (Date.now() - T0 < secs * 1000) {
    // 挑一个去得最少的地方接着探
    let c = null, k = 0; for (const v of been.values()) { const w = Math.exp(up * v.snap.pos[1]) / (1 + v.n) ** 2; k += w; if (R() * k < w) c = v }
    c.n++; Object.assign(p, structuredClone(c.snap)); let yaw = R() * 6.283, b = BTN.FWD
    for (let i = 0; i < 110; i++) {
      if (i % 18 === 0) { if (R() < 0.35) yaw += (R() - 0.5) * 2.4; b = (R() < 0.92 ? BTN.FWD : R() < 0.5 ? BTN.LEFT : BTN.BACK) | (R() < 0.6 ? BTN.SPRINT : 0) | (R() < 0.3 ? BTN.DASH : 0) | (R() < 0.12 ? BTN.CROUCH : 0) | (R() < 0.2 ? BTN.RIGHT : 0) }
      const a = [...p.pos], e = eyeHeight(p), climb = !!p.climb, sp = Math.hypot(...p.vel)
      p.hp = 100; s.timeLeft = 300; s.tick = 1
      sim.step({ 1: { seq: ++ticks, buttons: b | (R() < 0.12 ? BTN.JUMP : 0), yaw, pitch: 0 } })
      const q = p.pos, h = Math.hypot(q[0] - a[0], q[2] - a[2]), up = q[1] - a[1]
      if (!climb && !p.climb && h > Math.max(sp, 3) * DT + 0.12) { jumps.push([h, `${at(a)} → ${at(q)}${p.ground ? '' : ' 空中'}`]); far = Math.max(far, h) }
      if (up > MOVE.stepH + 0.05 && !climb) jumps.push([up, `${at(a)} → ${at(q)} 向上`])
      for (const [n, y0, y1] of [['眼睛', e, eyeHeight(p)], ['胸口', e * 0.72, eyeHeight(p) * 0.72], ['小腿', 0.42, 0.42]]) {
        const f = hit([a[0], a[1] + y0, a[2]], [q[0], q[1] + y1, q[2]]); if (!f) continue
const q0 = mesh.part(f[2]), o = through.get(q0.id) || { n: 0, who: new Set(), part: q0, pos: at(q), climb: 0 }; o.n++; o.who.add(n); if (climb) o.climb++; through.set(q0.id, o)
      }
      if (p.ground && !p.climb) { if (q[1] > high[0]) high = [q[1], at(q)]; keep() }
    }
  }
  const list = [...through.values()].sort((a, b) => b.n - a.n); jumps.sort((a, b) => b[0] - a[0])
  return { ticks, high, seen: been.size, jumps, far, list }
}
function report(id, { ticks, high, seen, jumps, far, list }) {
  console.log(`${id}：走了 ${(ticks / 64 / 60).toFixed(0)} 分钟，到过 ${seen} 处，最高站到 ${high[1]}`)
  console.log(`  瞬移 ${jumps.length} 次${jumps.length ? '，最远 ' + far.toFixed(2) + ' 米' : ''}`); for (const j of jumps.slice(0, 6)) console.log('   ', j[0].toFixed(2), j[1])
  console.log(`  穿过看得见的面 ${list.length} 处`); for (const o of list.slice(0, +process.env.TOP || 40)) console.log(`    ${o.part.mat} [${o.part.lo.map((v) => v.toFixed(2)).join(' ')} ~ ${o.part.hi.map((v) => v.toFixed(2)).join(' ')}] ${o.n} 次，${[...o.who].join('、')}，站在 ${o.pos}${o.climb ? '，攀爬中 ' + o.climb : ''}`)
}
