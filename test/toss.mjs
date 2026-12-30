/* 丢出去的东西：抛物线、碰撞、落地。不需要浏览器。node test/toss.mjs
 * 枪模型改过大小或换过以后，第一项不过就重跑 node next/tools/toss-shapes.mjs */
import assert from 'node:assert/strict'
import { MAPS } from '../next/core/maps/index.js'
import { BOMB_MAPS } from '../next/core/maps/bomb.js'
import { createNav } from '../next/core/nav.js'
import { createWorld } from '../next/core/world.js'
import { GRAIN, SHAPES } from '../next/core/toss-shapes.js'
import { TOSS, advance, landing, lay, rot, sunk, toss } from '../next/core/toss.js'
import { WEAPONS } from '../next/core/weapons.js'
import { vertices } from '../next/tools/toss-shapes.mjs'

let n = 0
const test = async (name, f) => { await f(); n++; console.log('✅', name) }
const flat = (mat = 'concrete', more = []) => createWorld({ size: [60, 60], spawns: [[30, 30, 0]], colliders: [{ c: [30, 30, -1], h: [30, 30, 1], mat }, ...more] })
const throwIt = (id, pitch, { world = flat(), seed = 9, vel = [0, 0, 0], yaw = 1, from = [0, 1.62, 0] } = {}) => { const g = {}, st = { seed }; toss(g, id, { yaw, pitch, vel }, from, st, world); const at = landing(g, id, world), hits = []; let top = 0; while (!g.still) { const h = advance(g, id, world); if (h) hits.push(h); top = Math.max(top, g.c[1]) } return { g, at, hits, top, far: Math.hypot(g.pos[0] - from[0], g.pos[2] - from[2]) } }
const mean = (f) => { let s = 0; for (let i = 0; i < 12; i++) s += f(11 + i * 97); return s / 12 }
const GUNS = Object.keys(WEAPONS).filter((k) => WEAPONS[k].mag)

await test('每把枪的碰撞外形和它现在的模型对得上', async () => {
  for (const id of GUNS) {
    assert.ok(SHAPES[id], id + ' 没有碰撞外形'); const V = await vertices(id), P = SHAPES[id].pts
    for (let i = 0; i < 60; i++) { const y = 1 - (i + 0.5) / 30, r = Math.sqrt(1 - y * y), a = i * 2.39996, d = [Math.cos(a) * r, y, Math.sin(a) * r], top = (L) => L.reduce((m, p) => Math.max(m, p[0] * d[0] + p[1] * d[1] + p[2] * d[2]), -9), k = top(V) - top(P) - GRAIN; assert.ok(Math.abs(k) < 0.02, `${id} 的外形差了 ${(k * 100).toFixed(1)} 厘米，重跑 next/tools/toss-shapes.mjs`) }
  }
})
await test('视角决定抛物线：低头落在脚边，平视几米远，抬头飞得更高更远', () => {
  for (const id of ['nx4', 'p9', 'c4']) { const f = (pitch) => mean((seed) => throwIt(id, pitch, { seed }).far), t = (pitch) => mean((seed) => throwIt(id, pitch, { seed }).top); const [down, level, up] = [f(-1.2), f(0), f(0.5)]; assert.ok(down < 2 && level > down + 1.5 && up > level + 0.4 && up < 9, `${id} ${[down, level, up].map((x) => x.toFixed(1))}`); assert.ok(t(0.9) > t(0) + 1) }
  assert.ok(mean((seed) => throwIt('nx4', 0, { seed, vel: [-Math.sin(1) * 5, 0, -Math.cos(1) * 5] }).far) > mean((seed) => throwIt('nx4', 0, { seed }).far) + 1.5, '跑着扔要带上自己的速度')
  const g = throwIt('nx4', 0.2, { yaw: 1 }).g; assert.ok(Math.abs(Math.atan2(-g.pos[0], -g.pos[2]) - 1) < 0.35, '往看的方向飞')
})
await test('枪越沉扔得越近', () => { const f = (id) => mean((seed) => throwIt(id, 0, { seed }).far); assert.ok(f('x50') < f('nx4') && f('h6') < f('s9')); assert.ok(TOSS.speed.item < TOSS.speed.rifle) })
await test('枪侧面着地躺平，包平放；落地声的力度跟着高度走', () => {
  let lie = 0; for (const id of GUNS) for (let i = 0; i < 4; i++) { const { g, hits } = throwIt(id, 0.1, { seed: 5 + i * 31 }); if (Math.abs(rot(g.q, [1, 0, 0])[1]) > 0.85) lie++; assert.ok(hits.length && hits.length < 16 && hits[0].v > 2) } assert.ok(lie / GUNS.length / 4 > 0.9, `只有 ${lie} 次躺平`)
  const v = (p) => mean((seed) => Math.max(...throwIt('c4', p, { seed }).hits.map((h) => h.v))); assert.ok(v(1) > v(-0.8) + 1)
})
await test('面前有墙：弹回来，不会穿过去；贴着墙扔也不会', () => {
  for (const [gap, thick] of [[1.6, 0.1], [0.32, 0.05]]) { const w = flat('concrete', [{ c: [30, 30 + gap + thick, 1.5], h: [8, thick, 1.5], mat: 'brick' }]); for (const id of ['nx4', 'p9', 'x50', 'c4']) for (let i = 0; i < 20; i++) { const { g } = throwIt(id, 0.1, { world: w, yaw: 0, seed: 3 + i * 53 }); assert.ok(g.pos[2] > -gap - 0.02 && sunk(g, id, w) < 0.02, `${id} 穿墙 ${g.pos}`) } }
})
const all = { ...MAPS, ...BOMB_MAPS }
for (const [k, layout] of Object.entries(all)) await test(`${layout.name || k}：随便站在哪、朝哪扔，都不陷进地里、不掉出地图，都能停稳，几乎都捡得到`, () => {
  const w = createWorld(layout), nav = createNav(w); let s = 77, lost = 0, slow = 0; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, N = 160, st = { seed: 5 }
  for (let i = 0; i < N; i++) {
    const f = nav.free[Math.floor(R() * nav.free.length)], id = i % 3 ? GUNS[i % GUNS.length] : 'c4', g = {}, at = [nav.X(f), nav.h[f], nav.Z(f)], a = R() * 6.28, v = R() * 7
    toss(g, id, { yaw: R() * 6.28, pitch: R() * 2.6 - 1.3, vel: [Math.cos(a) * v, 0, Math.sin(a) * v] }, [at[0], at[1] + 1.6, at[2]], st, w); while (!g.still) advance(g, id, w)
    assert.ok(sunk(g, id, w) < 0.02, `${id} 陷进去 ${sunk(g, id, w).toFixed(3)} 米，从 ${at} 扔出`); assert.ok(g.pos[1] > w.groundAt(g.c[0], g.c[2], g.c[1] + 0.05, 0.02) - 0.3 && g.pos[1] > -8, `${id} 掉出去了 ${g.pos}`); if (g.t > 5) slow++; if (!nav.reach(g.pos)) lost++
  }
  assert.ok(slow < N * 0.04, `${slow} 次五秒还没停稳`); assert.ok(lost < N * 0.06, `${lost} 次落在够不着的地方`)
})
await test('存档接回来：飞到一半的和旧存档里没有姿态的都能接着算', () => {
  const w = flat(), st = { seed: 4 }, g = {}; toss(g, 'nx4', { yaw: 0, pitch: 0.3, vel: [0, 0, 0] }, [0, 1.6, 0], st, w); for (let i = 0; i < 12; i++) advance(g, 'nx4', w)
  const k = JSON.parse(JSON.stringify(g)); while (!g.still) advance(g, 'nx4', w); while (!k.still) advance(k, 'nx4', w); assert.deepEqual(k.pos, g.pos); const o = lay({}, 'nx4', [1, 0, 2], 0.4); assert.ok(o.still && sunk(o, 'nx4', w) < 0.005); assert.deepEqual(o.pos, [1, 0, 2])
})
console.log(`\n${n} 项通过`)
