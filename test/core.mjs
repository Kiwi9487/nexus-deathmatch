/* 核心模拟测试：不需要浏览器。node test/core.mjs */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createWorld } from '../next/core/world.js'
import { createNav } from '../next/core/nav.js'
import { createBot } from '../next/core/bot.js'
import { addPlayer, createSim, createState, restore, snapshot, spreadDeg } from '../next/core/sim.js'
import { BTN, DT, MOVE, RIFLE } from '../next/core/constants.js'

const layout = JSON.parse(fs.readFileSync(new URL('../next/core/layout.json', import.meta.url)))
const world = createWorld(layout), nav = createNav(world)
let n = 0
const test = (name, f) => { f(); n++; console.log('✅', name) }
const fresh = (seed = 5) => { const s = createState(seed); s.phase = 'live'; const sim = createSim(world, s); const a = addPlayer(s, 1, 'A'), b = addPlayer(s, 2, 'B'); sim.spawn(a); sim.spawn(b); a.equipT = b.equipT = 0; a.invuln = b.invuln = 0; return { s, sim, a, b } }
const place = (p, x, z, yaw = 0) => { p.pos = [x, world.groundAt(x, z, 1), z]; p.vel = [0, 0, 0]; p.yaw = yaw; p.pitch = 0; p.ground = true }
const run = (sim, ticks, f) => { const ev = []; for (let i = 0; i < ticks; i++) ev.push(...sim.step(f(i))); return ev }

test('出生点都在可走区域且互相可达', () => {
  for (const s of world.spawns) assert.ok(!world.blocked(s.x, s.z, s.y + 0.4, s.y + 1.75, 0.32), `出生点卡住 ${s.x},${s.z}`)
  for (const s of world.spawns.slice(1)) assert.ok(nav.path([world.spawns[0].x, 0, world.spawns[0].z], [s.x, s.y, s.z]).length > 0, `走不到 ${s.x},${s.z}`)
})
test('急停：反向键比松键停得快，且都在 0.12 秒内停稳', () => {
  const stop = (btn) => {
    const { sim, a, b } = fresh(); place(b, 13, -10); place(a, -8, 3, -Math.PI / 2)
    run(sim, 40, (i) => ({ 1: { seq: i + 1, buttons: BTN.FWD, yaw: -Math.PI / 2, pitch: 0 } }))
    assert.ok(Math.hypot(a.vel[0], a.vel[2]) > RIFLE.speed * 0.97)
    let t = 0
    while (Math.hypot(a.vel[0], a.vel[2]) > RIFLE.speed * RIFLE.accurateSpeed && t < 64) { sim.step({ 1: { seq: 99 + t, buttons: btn, yaw: -Math.PI / 2, pitch: 0 } }); t++ }
    return t * DT
  }
  const c = stop(BTN.BACK), f = stop(0)
  assert.ok(c < f && f <= 0.12, `反向 ${c.toFixed(3)} 松键 ${f.toFixed(3)}`)
})
test('首发精准：站稳开镜散布小于 0.05 度，跑动大于 2 度', () => {
  const { a } = fresh(); a.ads = 1; a.vel = [0, 0, 0]; assert.ok(spreadDeg(a) < 0.05)
  a.ads = 0; a.vel = [RIFLE.speed, 0, 0]; assert.ok(spreadDeg(a) > 2)
})
test('命中：爆头一枪，身体四枪，一次死亡只记一次', () => {
  for (const [pitch, shots, zone] of [[0.0, 1, 'head'], [-0.085, 4, 'body']]) {
    const { sim, a, b, s } = fresh(); place(a, -2, 9.5, 0); place(b, -2, 5, Math.PI)
    s.players.forEach((p) => { p.recP = 0 })
    const ev = []
    for (let i = 0; i < 60 && b.alive; i++) { a.recP = a.recY = a.bloom = 0; ev.push(...sim.step({ 1: { seq: i + 1, buttons: i % 12 === 0 ? BTN.FIRE | BTN.ADS : BTN.ADS, yaw: 0, pitch } })) }
    assert.equal(ev.filter((e) => e.t === 'hit' && e.zone === zone).length, shots, JSON.stringify(ev.filter((e) => e.t === 'hit')))
    assert.equal(b.deaths, 1); assert.equal(a.kills, 1)
  }
})
test('延迟补偿：按开枪者看到的旧位置判定', () => {
  const { sim, a, b } = fresh(); place(a, -2, 9.5, 0); place(b, -2, 5, Math.PI)
  run(sim, 10, (i) => ({ 1: { seq: i + 1, buttons: 0, yaw: 0, pitch: 0 }, 2: { seq: i + 1, buttons: 0, yaw: Math.PI, pitch: 0 } }))
  b.pos[0] += 2
  assert.equal(sim.step({ 1: { seq: 50, buttons: BTN.FIRE, yaw: 0, pitch: 0, back: 3 } }).filter((e) => e.t === 'hit').length, 1)
})
test('换弹：完成前打不出子弹，完成后满弹', () => {
  const { sim, a } = fresh(); a.mag = 3
  run(sim, 1, () => ({ 1: { seq: 1, buttons: BTN.RELOAD, yaw: 0, pitch: 0 } })); assert.ok(a.reloadT > 0)
  const ev = run(sim, 60, (i) => ({ 1: { seq: 2 + i, buttons: BTN.FIRE, yaw: 0, pitch: 0 } })); assert.equal(ev.filter((e) => e.t === 'shot').length, 0)
  run(sim, 100, (i) => ({ 1: { seq: 99 + i, buttons: 0, yaw: 0, pitch: 0 } })); assert.equal(a.mag, RIFLE.mag)
})
test('跳上装卸台、走上台阶', () => {
  const { sim, a, b } = fresh(); place(b, -13, 10); place(a, 3.6, -7.8, -Math.PI / 2)
  run(sim, 90, (i) => ({ 1: { seq: i + 1, buttons: BTN.FWD, yaw: -Math.PI / 2, pitch: 0 } })); assert.ok(a.pos[1] > 0.7, `y=${a.pos[1]} x=${a.pos[0]}`)
  assert.ok(MOVE.jumpV ** 2 / (2 * MOVE.gravity) > 0.8)
})
const duel = (secs, seed, snapAt) => {
  let s = createState(seed), sim = createSim(world, s); s.phase = 'live'
  addPlayer(s, 1, 'A', true); addPlayer(s, 2, 'B', true)
  const bots = [createBot(sim, nav, 1, 'hard', 3), createBot(sim, nav, 2, 'normal', 4)], cmds = [], log = []
  for (let i = 0; i < secs * 64; i++) { const c = { 1: bots[0].think(), 2: bots[1].think() }; cmds.push(c); const ev = sim.step(c); log.push(...ev.map((e) => e.t)); for (const e of ev) if (e.t === 'shot') bots[2 - e.id].hear(e.from, 25) 
    for (const p of s.players) if (p.alive) { assert.ok(Number.isFinite(p.pos[0] + p.pos[1] + p.pos[2])); assert.ok(Math.abs(p.pos[0]) < 15 && Math.abs(p.pos[2]) < 12 && p.pos[1] > -0.01, `出界 ${p.pos}`) } }
  return { s, cmds, log }
}
test('确定性：同样的指令重放，结果逐字节一致；快照可以往返', () => {
  const { s, cmds } = duel(30, 11)
  const s2 = createState(11), sim2 = createSim(world, s2); s2.phase = 'live'; addPlayer(s2, 1, 'A', true); addPlayer(s2, 2, 'B', true)
  for (const c of cmds) sim2.step(c)
  assert.equal(snapshot(s2), snapshot(s)); assert.equal(snapshot(restore(snapshot(s))), snapshot(s))
})
test('AI 对战 4 分钟：双方都有击杀，不出界、不卡死', () => {
  const { s, log } = duel(240, 21), c = (k) => log.filter((x) => x === k).length
  console.log('   击杀', s.players.map((p) => `${p.name}:${p.kills}`).join(' '), '开枪', c('shot'), '命中率', s.players.map((p) => (p.hits / p.shots * 100).toFixed(0) + '%').join(' '), '爆头', s.players.map((p) => p.heads).join('/'))
  assert.ok(s.players.every((p) => p.kills > 2)); assert.equal(s.players[0].deaths, s.players[1].kills)
})
console.log(`\n${n} 项通过`)
