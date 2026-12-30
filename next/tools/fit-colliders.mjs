/* 给画面里看得见、但没有碰撞的部件补上碰撞盒：先用 test/clip.mjs 的自动跑图找出穿得过去的部件，
 * 再按部件的网格切成小块、合并成贴合外形的盒子，写进 next/core/maps/fit.js。地图重新导出后要重跑一遍；ADD=<随机种子> 保留已有的、只补新的。
 * 用法：node next/tools/fit-colliders.mjs <地图> [轮数，默认 3] [每轮秒数，默认 16] */
import fs from 'node:fs'
import { MAPS as DM } from '../core/maps/index.js'
import { DUEL_MAPS } from '../core/maps/duel.js'
import { FIT } from '../core/maps/fit.js'
import { check, meshOf } from '../../test/clip.mjs'

const MAPS = { ...DM, ...DUEL_MAPS }
const [id, rounds = 3, secs = 16] = process.argv.slice(2), L = MAPS[id], [sx, sz] = L.size, mesh = await meshOf(id, L.size)
const S = 0.3, MIN = 0.03, near = (a, b) => Math.abs(a - b) < 0.045, own = FIT[id] || [], base = L.colliders.slice(0, L.colliders.length - own.length)
const MAT = (m) => /wood|plank|crate/.test(m) ? 'wood' : /brick|stone|concrete|trim|copper|carved/.test(m) ? 'stone' : /plaster|roof/.test(m) ? 'plaster' : /awning/.test(m) ? 'cloth' : 'metal'
const solid = base.filter((b) => !b.yaw && b.mat !== 'rail' && b.mat !== 'water').map(({ c, h }) => ({ lo: [c[0] - h[0] - sx / 2, c[2] - h[2], sz / 2 - c[1] - h[1]], hi: [c[0] + h[0] - sx / 2, c[2] + h[2], sz / 2 - c[1] + h[1]] }))
let done = new Set(), out = process.env.ADD ? [...own] : []
for (let k = 0; k < rounds; k++) {      // 隔一轮专挑高处跑
  const r = await check(id, { ...L, colliders: [...base, ...out.map(([x, y, z, a, b, c, mat, grab]) => ({ c: [x, y, z], h: [a, b, c], mat, fit: !grab }))] }, mesh, +secs, k + (+process.env.ADD || 11), k % 2), add = r.list.filter((o) => !done.has(o.part.id))
  console.log(`第 ${k + 1} 轮：到过 ${r.seen} 处，瞬移 ${r.jumps.length} 次，穿过 ${r.list.length} 个部件，其中新的 ${add.length} 个`)
  for (const o of r.list) if (done.has(o.part.id)) console.log('  补过还能穿：', o.part.mat, o.part.lo.map((v) => +v.toFixed(2)).join(' '), '~', o.part.hi.map((v) => +v.toFixed(2)).join(' '), o.n, '次，站在', o.pos)
  for (const o of add) { done.add(o.part.id); out.push(...boxes(o.part)) }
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
  let B = [...cell.values()].filter((b) => b.lo[1] < L.climbY + 5 && !solid.some((c) => [0, 1, 2].every((a) => b.lo[a] > c.lo[a] - 0.04 && b.hi[a] < c.hi[a] + 0.04)))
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
function clip(P, a, v, s) {
  const out = []
  for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], dp = (p[a] - v) * s, dq = (q[a] - v) * s; if (dp >= 0) out.push(p); if ((dp > 0 && dq < 0) || (dp < 0 && dq > 0)) { const t = dp / (dp - dq); out.push([0, 1, 2].map((k) => p[k] + (q[k] - p[k]) * t)) } }
  return out
}
