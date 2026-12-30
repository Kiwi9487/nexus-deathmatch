/* 给画面里看得见、但没有碰撞的部件补上碰撞盒：先用 test/clip.mjs 的自动跑图找出穿得过去的部件，
 * 再按部件的网格切成小块、合并成贴合外形的盒子，写进 next/core/maps/fit.js。地图重新导出后要重跑一遍；ADD=<随机种子> 保留已有的、只补新的。
 * 用法：node next/tools/fit-colliders.mjs <地图> [轮数，默认 3] [每轮秒数，默认 16] */
import fs from 'node:fs'
import { MAPS } from '../core/maps/index.js'
import { DUEL_MAPS } from '../core/maps/duel.js'
import snow from '../core/maps/snow.js'
import { createWorld } from '../core/world.js'
import { FIT } from '../core/maps/fit.js'
import { check, meshOf } from '../../test/clip.mjs'

const [id, rounds = 3, secs = 16] = process.argv.slice(2), L = { ...MAPS, ...DUEL_MAPS, snow }[id], [sx, sz] = L.size, mesh = await meshOf(id, L.size)
const S = 0.3, MIN = 0.03, near = (a, b) => Math.abs(a - b) < 0.045, own = FIT[id] || [], base = L.colliders.slice(0, L.colliders.length - own.length), W0 = L.clip ? createWorld(L) : null, inPen = (x, z, r) => !W0 || [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([a, b]) => W0.pen.inside(x + a, z + b))
const ROCK = /^(rk_|rock_|ice_wall)/      // 岩壁、冰洞：形状不规则，用竖直的护栏把人挡在外面，子弹仍然打在原来的面上
const MAT = (m) => /wood|plank|crate/.test(m) ? 'wood' : /brick|stone|concrete|trim|copper|carved/.test(m) ? 'stone' : /plaster|roof/.test(m) ? 'plaster' : /awning/.test(m) ? 'cloth' : 'metal'
const solid = base.filter((b) => !b.yaw && b.mat !== 'rail' && b.mat !== 'water').map(({ c, h }) => ({ lo: [c[0] - h[0] - sx / 2, c[2] - h[2], sz / 2 - c[1] - h[1]], hi: [c[0] + h[0] - sx / 2, c[2] + h[2], sz / 2 - c[1] + h[1]] }))
let done = new Set(), out = process.env.ADD ? [...own] : []
for (let k = 0; k < rounds; k++) {      // 隔一轮专挑高处跑
  const r = await check(id, { ...L, colliders: [...base, ...out.map(([x, y, z, a, b, c, mat, grab]) => ({ c: [x, y, z], h: [a, b, c], mat, fit: !grab && mat !== 'rail' }))] }, mesh, +secs, k + (+process.env.ADD || 11), k % 2), add = r.list.filter((o) => !done.has(o.part.id))
  console.log(`第 ${k + 1} 轮：到过 ${r.seen} 处，瞬移 ${r.jumps.length} 次，穿过 ${r.list.length} 个部件，其中新的 ${add.length} 个`)
  for (const o of r.list) if (done.has(o.part.id)) console.log('  补过还能穿：', o.part.mat, o.part.lo.map((v) => +v.toFixed(2)).join(' '), '~', o.part.hi.map((v) => +v.toFixed(2)).join(' '), o.n, '次，站在', o.pos)
  for (const o of add) { done.add(o.part.id); out.push(...(W0 && ROCK.test(o.part.mat) ? columns(o.part) : boxes(o.part))) }
  if (!add.length && k) break
}
FIT[id] = out
fs.writeFileSync(process.env.OUT || new URL('../core/maps/fit.js', import.meta.url), `/* 由 next/tools/fit-colliders.mjs 生成，不要手改：画面里看得见、但原布局里没有碰撞的部件（顶棚、横梁、屋檐、路灯等）。\n * 每项是 [中心 x, y, 高, 半宽 x, y, 高, 材质, 屋顶为 1（手能撑上去）]，坐标和地图布局一样 */\nexport const FIT = {\n${Object.entries(FIT).map(([k, v]) => `  ${k}: [\n${v.map((b) => `    ${JSON.stringify(b).replace(/,/g, ', ').replace(/"/g, "'")},\n`).join('')}  ],\n`).join('')}}\n`)
console.log(id, '共', out.length, '个盒子')

/* 把部件的三角形切进 S 米的小格，每格记下里面这一小块面的真实范围，再把范围接得上的格子合并 */
function boxes(part) {
  const cell = new Map(), T = mesh.tris
  for (let t = 0; t < mesh.mats.length; t++) {
    if (mesh.part(t) !== part) continue
    const tri = [0, 3, 6].map((k) => [T[t * 9 + k], T[t * 9 + k + 1], T[t * 9 + k + 2]]), lo = [0, 1, 2].map((a) => Math.floor(Math.min(...tri.map((v) => v[a])) / S)), hi = [0, 1, 2].map((a) => Math.floor(Math.max(...tri.map((v) => v[a])) / S))
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
      let P = tri; for (const [a, v, s] of [[0, x, 1], [0, x + 1, -1], [1, y, 1], [1, y + 1, -1], [2, z, 1], [2, z + 1, -1]]) P = clip(P, a, v * S, s)
      if (P.length < 3) continue
      const k = `${x},${y},${z}`, b = cell.get(k) || { lo: [9e9, 9e9, 9e9], hi: [-9e9, -9e9, -9e9] }; for (const v of P) for (let a = 0; a < 3; a++) { b.lo[a] = Math.min(b.lo[a], v[a]); b.hi[a] = Math.max(b.hi[a], v[a]) }
      cell.set(k, b)
    }
  }
  // 原布局已经挡住的、高得谁也碰不到的，都不用补
  let B = [...cell.values()].filter((b) => inPen((b.lo[0] + b.hi[0]) / 2, (b.lo[2] + b.hi[2]) / 2, 0.5) && b.lo[1] < L.climbY + 5 && !solid.some((c) => [0, 1, 2].every((a) => b.lo[a] > c.lo[a] - 0.04 && b.hi[a] < c.hi[a] + 0.04)))
  for (let again = true; again;) {
    again = false
    for (const a of [0, 2, 1, 0]) {
      const [p, q] = [0, 1, 2].filter((k) => k !== a), by = new Map(); B.sort((u, v) => u.lo[a] - v.lo[a])
      const next = []
      for (const b of B) {
        const key = [b.lo[p], b.lo[q]].map((v) => Math.round(v / 0.15)).join(), L = by.get(key) || []; if (!by.has(key)) by.set(key, L)
        const c = L.find((c) => b.lo[a] - c.hi[a] < 0.02 && near(b.lo[p], c.lo[p]) && near(b.hi[p], c.hi[p]) && near(b.lo[q], c.lo[q]) && near(b.hi[q], c.hi[q]))
        if (c) { for (const k of [p, q]) { c.lo[k] = Math.min(c.lo[k], b.lo[k]); c.hi[k] = Math.max(c.hi[k], b.hi[k]) } c.hi[a] = Math.max(c.hi[a], b.hi[a]); again = true } else { L.push(b); next.push(b) }
      }
      B = next
    }
  }
  const r = (v) => +v.toFixed(3)
  return B.filter((b) => b.hi.filter((v, a) => v - b.lo[a] > 0.05).length > 1 || Math.max(...b.hi.map((v, a) => v - b.lo[a])) > 0.25).map(({ lo, hi }) => { const c = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2), h = [0, 1, 2].map((a) => Math.max(MIN, (hi[a] - lo[a]) / 2)); return [r(c[0] + sx / 2), r(sz / 2 - c[2]), r(c[1]), r(h[0]), r(h[2]), r(h[1]), MAT(part.mat), ...(/roof/.test(part.mat) ? [1] : [])] })
}
/* 岩壁：在人身体那段高度（离地 0.45 到 1.5 米，陡坡再高一点；再高的只是门口垂下来的冰棱，不拦人）里有石头的格子，都立一根挡人的柱子 */
function columns(part) {
  const S = 0.25, T = mesh.tris, on = new Map(), low = new Map(), top = (x, z) => W0.land.at((x + 0.5) * S, (z + 0.5) * S), floor = (x, z) => { const k = x + ',' + z; let v = low.get(k); if (v === undefined) { v = 99; for (let a = -4; a <= 4; a += 2) for (let b = -4; b <= 4; b += 2) { const px = (x + a + 0.5) * S, pz = (z + b + 0.5) * S; if (W0.pen.inside(px, pz)) v = Math.min(v, W0.land.at(px, pz)) } low.set(k, v) } return v }
  for (let t = 0; t < mesh.mats.length; t++) {
    if (mesh.part(t) !== part) continue
    const tri = [0, 3, 6].map((k) => [T[t * 9 + k], T[t * 9 + k + 1], T[t * 9 + k + 2]]), lo = [0, 2].map((a) => Math.floor(Math.min(...tri.map((v) => v[a])) / S)), hi = [0, 2].map((a) => Math.floor(Math.max(...tri.map((v) => v[a])) / S))
    for (let x = lo[0]; x <= hi[0]; x++) for (let z = lo[1]; z <= hi[1]; z++) {
      const k = x + ',' + z; if (on.has(k) || !inPen((x + 0.5) * S, (z + 0.5) * S, 0.4)) continue
      const f = floor(x, z); if (f > 90) continue
      let P = tri; for (const [a, v, s] of [[0, x * S, 1], [0, (x + 1) * S, -1], [2, z * S, 1], [2, (z + 1) * S, -1], [1, f + 0.45, 1], [1, Math.min(f + 0.3, top(x, z)) + 1.5, -1]]) P = clip(P, a, v, s)
      if (P.length > 2) on.set(k, f)
    }
  }
  const out = [], used = new Set(), r = (v) => +v.toFixed(3)
  for (const [k, f] of [...on].sort((a, b) => { const [x, z] = a[0].split(',').map(Number), [u, w] = b[0].split(',').map(Number); return z - w || x - u })) {      // 合成长条，再合成块
    if (used.has(k)) continue; const [x, z] = k.split(',').map(Number), free = (u, w) => { const q = u + ',' + w; return on.has(q) && !used.has(q) && Math.abs(on.get(q) - f) < 1.5 }
    let n = 1, m = 1; while (free(x + n, z)) n++; while (Array.from({ length: n }, (_, i) => i).every((i) => free(x + i, z + m))) m++
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) used.add((x + i) + ',' + (z + j))
    out.push([r((x + n / 2) * S + sx / 2), r(sz / 2 - (z + m / 2) * S), r(f + 5), r(n * S / 2), r(m * S / 2), 6, 'rail'])
  }
  return out
}
function clip(P, a, v, s) {
  const out = []
  for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], dp = (p[a] - v) * s, dq = (q[a] - v) * s; if (dp >= 0) out.push(p); if ((dp > 0 && dq < 0) || (dp < 0 && dq > 0)) { const t = dp / (dp - dq); out.push([0, 1, 2].map((k) => p[k] + (q[k] - p[k]) * t)) } }
  return out
}
