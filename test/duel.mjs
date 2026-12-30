/* 单挑模式（1v1、2v2）的规则测试：不需要浏览器。node test/duel.mjs */
import assert from 'node:assert/strict'
import { DUEL_MAPS } from '../next/core/maps/duel.js'
import { createWorld } from '../next/core/world.js'
import { createNav } from '../next/core/nav.js'
import { addPlayer, createSim, createState } from '../next/core/sim.js'
import { BODY, BTN } from '../next/core/constants.js'
import { DUEL, deal, setupDuel } from '../next/core/duel.js'
import { createPair } from '../next/core/pair.js'
import { createBot } from '../next/core/bot.js'
import { NAKED } from '../next/core/rounds.js'
import { tell } from '../next/core/noise.js'
import { WEAPONS } from '../next/core/weapons.js'
import { LocalSession } from '../next/client/session.js'

const layout = DUEL_MAPS.yard, world = createWorld(layout), nav = createNav(world)
let n = 0
const test = (name, f) => { f(); n++; console.log('✅', name) }
/* size 对 size 个站着不动的人，0 队先在西边 */
function fresh(size = 1, west = 0) {
  const state = createState(9); setupDuel(state, { size, west }); for (let i = 1; i <= size * 2; i++) addPlayer(state, i, 'P' + i, false, NAKED).team = i > size ? 1 : 0
  const sim = createSim(world, state), P = (id) => state.players[id - 1]
  const run = (sec, cmd = {}) => { const ev = []; for (let i = 0, k = Math.max(1, Math.round(sec * 64)); i < k; i++) { const c = {}; for (const p of state.players) c[p.id] = { seq: state.tick + 1, buttons: 0, yaw: p.yaw, pitch: 0, ...cmd[p.id] }; ev.push(...sim.step(c)) } return ev }
  run(0.02); const live = () => { state.phaseT = 0.01; return run(0.1) }, late = () => { live(); state.timeLeft = 0.01; return run(0.05) }
  const put = (id, x, y) => { const p = P(id); p.pos = [x - 15, world.groundAt(x - 15, 12 - y, 1.2, 0.2), 12 - y]; p.vel = [0, 0, 0]; p.ground = true }, kill = (id) => { const p = P(id); p.hp = 0; p.alive = false }
  return { state, sim, P, run, live, late, put, kill, rd: state.rd }
}
const has = (ev, t) => ev.find((e) => e.t === t), IN = [15, 10.2], OUT = [3, 12]

test('开局：双方在两头，手里的枪完全一样，满血满甲，互相看不见', () => {
  for (const size of [1, 2]) for (const west of [0, 1]) {
    const g = fresh(size, west); assert.equal(g.state.phase, 'buy'); assert.equal(g.rd.n, 1)
    for (const p of g.state.players) { assert.deepEqual([...p.load], [...g.rd.load, 'knife']); assert.equal(p.hp, BODY.hp); assert.equal(p.armor, BODY.armor); assert.equal(p.pos[0] < 0, p.team === west); assert.equal(p.cur, g.rd.load[0] ? 0 : 1); assert.ok(!world.blocked(p.pos[0], p.pos[2], p.pos[1] + 0.4, p.pos[1] + 1.75, 0.32)) }
    for (const a of g.state.players) for (const b of g.state.players) if (a.team !== b.team) { const o = [a.pos[0], 1.6, a.pos[2]], d = [b.pos[0] - o[0], 0, b.pos[2] - o[2]], l = Math.hypot(...d); assert.ok(world.raycast(o, d.map((v) => v / l), l).t < l - 0.1, '出生点能直接看见对面') }
  }
})
test('视线：全场互相看得见的位置不到三分之一，双方全速往前冲也要一秒多才照面', () => {
  const at = nav.free.map((i) => [nav.X(i), nav.h[i], nav.Z(i)]), see = (a, b) => { const o = [a[0], a[1] + 1.6, a[2]], d = [b[0] - o[0], b[1] + 1.35 - o[1], b[2] - o[2]], l = Math.hypot(...d); return world.raycast(o, d.map((v) => v / l), l).t >= l - 0.1 }
  const r = { x: 7 }, pick = () => at[Math.floor((r.x = (r.x * 48271) % 2147483647) / 2147483647 * at.length)]; let hit = 0; const N = 6000; for (let i = 0; i < N; i++) if (see(pick(), pick())) hit++
  const far = (t) => (c) => Math.min(...layout.duel[t].map(([x, y]) => { const n = nav.nearest(x - 15, 12 - y, 0), a = [nav.X(n), nav.h[n], nav.Z(n)]; let d = 0, q = a; for (const k of nav.path(a, c)) { d += Math.hypot(k[0] - q[0], k[2] - q[2]); q = k } return d || Math.hypot(a[0] - c[0], a[2] - c[2]) }))
  const near = (t) => { const f = far(t); return at.filter((_, i) => i % 3 === 0).map((c) => [c, f(c) / 6.2]).filter(([, s]) => s < 1) }, W = near('west'), E = near('east'); let soon = 0; for (const [a] of W) for (const [b] of E) if (see(a, b)) soon++
  console.log(`   互相看得见 ${(hit / N * 100).toFixed(0)}%；开局 1 秒内能到的位置 ${W.length}×${E.length} 对，看得见的 ${soon} 对`); assert.ok(hit / N < 0.34); assert.equal(soon, 0, '一开局就能对枪')
})
test('开打前出不了自己的区域、伤不到人；倒数完放行', () => {
  const g = fresh(), p = g.P(1); g.run(2, { 1: { buttons: BTN.FWD | BTN.SPRINT | BTN.JUMP, yaw: 0 } }); assert.ok(12 - p.pos[2] < 15.7, `跑出去了 ${12 - p.pos[2]}`)
  assert.ok(has(g.live(), 'go')); g.run(1.2, { 1: { buttons: BTN.FWD | BTN.SPRINT, yaw: 0 } }); assert.ok(12 - p.pos[2] > 16)
})
test('打倒对面就赢这回合；阵亡后不会半路重生，下一回合回满', () => {
  const g = fresh(); g.live(); g.P(1).hp = 40; g.kill(2); const ev = g.run(0.05); assert.deepEqual([has(ev, 'over').team, has(ev, 'over').why], [0, 'kill']); assert.deepEqual([...g.rd.score], [1, 0])
  g.run(DUEL.after - 0.5); assert.equal(g.P(2).alive, false); g.run(0.6); assert.equal(g.rd.n, 2); for (const p of g.state.players) { assert.ok(p.alive); assert.equal(p.hp, BODY.hp) }
  const h = fresh(2); h.live(); h.kill(3); assert.ok(!has(h.run(0.5), 'over'), '还剩一个人'); h.kill(4); assert.equal(has(h.run(0.05), 'over').team, 0)
})
test('每两回合换一次场地', () => {
  const g = fresh(), side = []; for (let i = 0; i < 5; i++) { side.push(g.rd.west); g.live(); g.kill(1 + (i % 2)); g.run(DUEL.after + 0.2) } assert.deepEqual(side, [0, 0, 1, 1, 0])
})
test('超时开占领区：站住三秒就赢，走出去会退，双方都在里面不动，换人占要先退完', () => {
  const g = fresh(); assert.ok(has(g.late(), 'zone')); g.put(1, ...IN); g.run(2); const k = g.rd.zone.k; assert.ok(k > 1.9 && k < 2.1); g.put(1, ...OUT); g.run(1); assert.ok(g.rd.zone.k < 1.1)
  g.put(1, ...IN); g.put(2, 13, 12); const at = g.rd.zone.k; g.run(1); assert.equal(g.rd.zone.by, 'both'); assert.equal(g.rd.zone.k, at)
  g.put(1, ...OUT); g.run(1); assert.equal(g.rd.zone.team, 1); g.run(1); assert.ok(g.rd.zone.k < 2); const ev = g.run(2); assert.deepEqual([has(ev, 'over').team, has(ev, 'over').why], [1, 'zone'])
})
test('占领区也没分出胜负：比剩下的血量，一样多就重打；最后一刻正在占的让他占完', () => {
  const g = fresh(); g.late(); g.P(2).hp = 60; const ev = g.run(DUEL.over + 0.1); assert.deepEqual([has(ev, 'over').team, has(ev, 'over').why], [0, 'hp'])
  const h = fresh(); h.late(); const e2 = h.run(DUEL.over + 0.1); assert.equal(has(e2, 'over').team, null); assert.deepEqual([...h.rd.score], [0, 0]); h.run(DUEL.after + 0.1); assert.equal(h.state.phase, 'buy')
  const q = fresh(); q.late(); q.P(1).hp = 10; q.run(DUEL.over - 1); q.put(1, ...IN); const e3 = q.run(DUEL.hold + 0.3); assert.deepEqual([has(e3, 'over').team, has(e3, 'over').why], [0, 'zone'])
})
test(`先赢 ${DUEL.first} 回合结束整局`, () => {
  const g = fresh(); let ev = []; for (let i = 0; i < DUEL.first; i++) { assert.equal(g.state.phase, 'buy'); g.live(); g.kill(2); ev = g.run(DUEL.after + 0.2) } assert.equal(has(ev, 'end').team, 0); assert.equal(g.state.phase, 'end'); assert.equal(g.state.winner, 0)
})
test('发枪：全部枪都会轮到，不会连着两回合同一类，没发完的牌下一局接着发', () => {
  const r = { seed: 3 }, deck = { main: [], side: [] }, seen = new Set(), all = Object.values(WEAPONS).filter((w) => w.slot < 2).map((w) => w.id); let last = '', same = 0
  for (let i = 0; i < 30; i++) { const l = deal(r, deck, last), c = l[0] ? WEAPONS[l[0]].cls : 'none'; if (c === last) same++; last = c; for (const g of l) if (g) seen.add(g) } assert.ok(same <= 2, `连着同一类 ${same} 次`); for (const g of all) assert.ok(seen.has(g), `${g} 30 回合都没轮到`)
  const s = new LocalSession(); s.setMap(layout); s.startDuel({ name: 'ME', mates: [], enemies: ['a'], level: 'easy', deck }); assert.equal(s.state.rd.deck, deck)
})
test('接回中断的一局：比分、回合和手里的枪都在', () => {
  const s = new LocalSession(); s.setMap(layout); s.startDuel({ name: 'ME', mates: ['m'], enemies: ['a', 'b'], level: 'normal' }); for (let i = 0; i < 64 * 9; i++) s.advance(1 / 64, () => ({ seq: i + 1, buttons: 0, yaw: s.me.yaw, pitch: 0 })); s.state.rd.score[0] = 3
  const back = JSON.parse(JSON.stringify(s.state)), at = back.rd.n + back.phase, q = new LocalSession(); q.setMap(layout); q.startDuel({ name: 'ME', mates: ['m'], enemies: ['a', 'b'], level: 'normal' }, back); assert.equal(q.state.rd.score[0], 3); assert.deepEqual([...q.me.load], [...s.me.load]); for (let i = 0; i < 64 * 60; i++) q.advance(1 / 64, () => ({ seq: 9e5 + i, buttons: 0, yaw: q.me.yaw, pitch: 0 }))
  assert.notEqual(q.state.rd.n + q.state.phase, at, '接回来以后不往下走')
})
/* 两边都是 AI，打 games 局 */
function match(size, level, games, seed = 0) {
  const T = { west: 0, east: 0, why: {}, sec: 0, rounds: 0, done: 0 }
  for (let g = 0; g < games; g++) {
    const s = createState(1000 + seed + g * 17); setupDuel(s, { size, west: g % 2 }); for (let i = 1; i <= size * 2; i++) addPlayer(s, i, 'P' + i, true, NAKED).team = i > size ? 1 : 0
    const sim = createSim(world, s), teams = [0, 1].map((t) => createPair(sim, nav, layout, t, level, seed + g * 31 + t)), bots = s.players.map((p, i) => createBot(sim, nav, p.id, level, seed + g * 77 + i, teams[p.team])); let t0 = 0
    for (let k = 0; k < 64 * 1200 && s.phase !== 'end'; k++) {
      teams.forEach((t) => t.tick()); const ev = sim.step(Object.fromEntries(bots.map((b, i) => [i + 1, b.think()]))); tell(ev, s, world, bots)
      for (const e of ev) { if (e.t === 'kill') teams.forEach((t) => t.event(e)); if (e.t === 'hit' && e.by && !e.kill) bots[e.id - 1].struck(s.players[e.by - 1]); if (e.t === 'go') t0 = s.tick; if (e.t === 'over') { T.rounds++; T.sec += (s.tick - t0) / 64; T.why[e.why] = (T.why[e.why] || 0) + 1; if (e.team !== null) T[s.rd.west === e.team ? 'west' : 'east']++ } }
    }
    if (s.phase === 'end') T.done++
  }
  return T
}
test('AI 自己打完整局：两头胜率接近，回合不拖沓', () => {
  for (const [size, level, games] of [[1, "easy", 8], [1, "hard", 16], [2, "normal", 10]]) {
    const T = match(size, level, games), w = T.west / (T.west + T.east); console.log(`   ${size}v${size} ${level} ${T.rounds} 回合，西边赢 ${(w * 100).toFixed(0)}%，平均 ${(T.sec / T.rounds).toFixed(1)} 秒，${JSON.stringify(T.why)}`)
    assert.equal(T.done, games, '有的局打不完'); assert.ok(w > 0.36 && w < 0.64, '场地不公平'); assert.ok(T.sec / T.rounds > 6 && T.sec / T.rounds < 32)
  }
})
test('AI 会抢占领区：直接从超时开始，绝大多数回合靠占领或打倒对面结束', () => {
  let hp = 0, N = 0, went = 0; for (const level of ['easy', 'normal', 'hard']) for (let i = 0; i < 12; i++) {
    const s = createState(50 + i); setupDuel(s, { size: 1, west: i % 2 }); for (const id of [1, 2]) addPlayer(s, id, 'P' + id, true, NAKED).team = id - 1
    const sim = createSim(world, s), T = [0, 1].map((t) => createPair(sim, nav, layout, t, level, i + t)), B = [1, 2].map((id) => createBot(sim, nav, id, level, i * 9 + id, T[id - 1])); let why = null, been = false
    for (let k = 0; k < 64 * 40 && !why; k++) { T.forEach((t) => t.tick()); const ev = sim.step({ 1: B[0].think(), 2: B[1].think() }); tell(ev, s, world, B); if (s.phase === 'live' && !s.rd.zone) s.timeLeft = 0; if (s.players.some((p) => sim.rules.inZone(p))) been = true; why = ev.find((e) => e.t === 'over')?.why }
    N++; if (why === 'hp' || !why) hp++; if (been) went++
  }
  console.log(`   ${N} 回合里 ${went} 回合有人进占领区，比血量结束 ${hp} 回合`); assert.ok(hp < N * 0.25); assert.ok(went > N * 0.55, "没人去占")      // 剩下的是去的路上就分出了胜负
})
console.log(`\n${n} 项通过`)
