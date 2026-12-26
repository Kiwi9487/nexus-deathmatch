/* 5v5 爆破的规则测试：不需要浏览器。node test/rounds.mjs */
import assert from 'node:assert/strict'
import { BOMB_MAPS } from '../next/core/maps/bomb.js'
import { createWorld } from '../next/core/world.js'
import { addPlayer, createSim, createState } from '../next/core/sim.js'
import { BTN } from '../next/core/constants.js'
import { ARMOR, NAKED, PRICE, RULES, setupRounds, total } from '../next/core/rounds.js'
import { LocalSession } from '../next/client/session.js'

const layout = BOMB_MAPS.snow, world = createWorld(layout)
let n = 0
const test = (name, f) => { f(); n++; console.log('✅', name) }
/* 十个站着不动的人，1–5 是 0 队，6–10 是 1 队；cmd 里只写要动的人 */
function fresh({ first = 7, atk = 0 } = {}) {
  const state = createState(9); setupRounds(state, { first, atk })
  for (let i = 1; i <= 10; i++) Object.assign(addPlayer(state, i, 'P' + i, false, NAKED), { team: i > 5 ? 1 : 0, money: RULES.start, bag: [], use: null, armor: 0 })
  const sim = createSim(world, state), P = (id) => state.players[id - 1]
  const run = (sec, cmd = {}) => { const ev = []; for (let i = 0, k = Math.max(1, Math.round(sec * 64)); i < k; i++) { const c = {}; for (const p of state.players) c[p.id] = { seq: state.tick + 1, buttons: 0, yaw: p.yaw, pitch: 0, ...(typeof cmd === 'function' ? cmd(i) : cmd)[p.id] }; ev.push(...sim.step(c)) } return ev }
  run(0.02); const live = () => { state.phaseT = 0.01; return run(0.1) }
  const put = (id, x, y, z = layout.floorAt(x, y)) => { const p = P(id); p.pos = [x - layout.size[0] / 2, z, layout.size[1] / 2 - y]; p.vel = [0, 0, 0]; p.ground = true }
  const kill = (id) => { const p = P(id); p.hp = 0; p.alive = false }
  return { state, sim, P, run, live, put, kill, rd: state.rd }
}
const has = (ev, t) => ev.some((e) => e.t === t)
const use = (id) => ({ [id]: { buttons: BTN.USE } })

test('开局：双方在自己的出生区，手枪和 800 块，进攻方有一个人带包', () => {
  const g = fresh(); assert.equal(g.state.phase, 'buy'); assert.equal(g.rd.n, 1)
  for (const p of g.state.players) { assert.equal(p.money, 800); assert.deepEqual([...p.load], [null, 'p9']); assert.ok(p.team === 0 ? p.pos[0] < -45 : p.pos[0] > 45) }
  assert.equal(g.P(g.rd.bomb.id).team, 0)
})
test('买枪阶段不能走动，时间到了才放行', () => {
  const g = fresh(), all = Object.fromEntries(g.state.players.map((p) => [p.id, { buttons: BTN.FWD }])), x = g.P(1).pos[2]; g.run(1, all); assert.ok(Math.abs(g.P(1).pos[2] - x) < 0.01); g.live(); assert.equal(g.state.phase, 'live'); g.run(1, all); assert.ok(x - g.P(1).pos[2] > 2)
})
test('买枪：扣钱、换枪退旧枪的钱、右键退货、钱不够买不了', () => {
  const g = fresh(), p = g.P(1); p.money = 4000
  g.run(0.02, (i) => (i ? {} : { 1: { buy: 'nx4' } })); assert.equal(p.money, 1100); assert.equal(p.load[0], 'nx4')
  g.run(0.02, (i) => (i ? {} : { 1: { buy: 's9' } })); assert.equal(p.money, 4000 - PRICE.s9); assert.equal(p.load[0], 's9')
  g.run(0.02, (i) => (i ? {} : { 1: { buy: 'sell:s9' } })); assert.equal(p.money, 4000); assert.equal(p.load[0], null)
  assert.ok(has(g.run(0.02, (i) => (i ? {} : { 1: { buy: 'x50' } })), 'deny')); assert.equal(p.money, 4000)
  g.run(0.02, (i) => (i ? {} : { 1: { buy: 'light' } })); assert.equal(p.armor, ARMOR.light); g.run(0.02, (i) => (i ? {} : { 1: { buy: 'heavy' } })); assert.equal(p.armor, ARMOR.heavy); assert.equal(p.money, 3000)
  g.live(); g.run(0.02, (i) => (i ? {} : { 1: { buy: 'nx4' } })); assert.equal(p.load[0], null, '开打以后不能买')
})
test('丢枪给队友：身边没有主武器的队友直接拿到', () => {
  const g = fresh(), p = g.P(1); p.money = 9000; g.run(0.02, (i) => (i ? {} : { 1: { buy: 'kv7' } })); const a = g.P(2); a.pos = [p.pos[0] + 1.6, p.pos[1], p.pos[2]]
  g.run(0.05, { 1: { buttons: BTN.DROP } }); assert.equal(p.load[0], null); assert.equal(g.state.players.filter((q) => q.load[0] === 'kv7').length, 1)
})
const planted = (g, site = 'A') => { g.live(); const id = g.rd.bomb.id, [x, y] = layout.tac.plant[site][0]; g.put(id, x, y); g.run(0.05); const ev = g.run(RULES.plant + 0.1, use(id)); assert.ok(has(ev, 'planted'), site + ' 点装不上'); g.run(0.1); return id }
test('装弹：只能在包点里，松手就中断，装好后开始倒计时并给进攻方加钱', () => {
  const g = fresh(); g.live(); const id = g.rd.bomb.id; g.run(1, use(id)); assert.equal(g.P(id).use, null)
  const h = fresh(), k = h.rd.bomb.id; h.live(); h.put(k, ...layout.tac.plant.B[0]); h.run(0.05); h.run(2, use(k)); assert.equal(h.P(k).use.k, 'plant'); assert.ok(has(h.run(0.1), 'stop')); assert.equal(h.rd.bomb.st, 'held')
  for (const s of ['A', 'B']) { const q = fresh(); planted(q, s); assert.equal(q.rd.bomb.site, s); assert.ok(q.rd.bomb.t > 39); assert.equal(q.P(1).money, 800 + RULES.planted) }
})
test('拆弹：7 秒，拆过一半再来只要一半；拆完防守方赢', () => {
  const g = fresh(); planted(g); const B = g.rd.bomb.pos; g.P(6).pos = [B[0] + 0.9, B[1], B[2]]; g.run(0.05)
  g.run(RULES.defuse / 2 + 0.1, use(6)); g.run(0.1); assert.equal(g.rd.bomb.half, true); assert.equal(g.state.phase, 'live')
  const ev = g.run(RULES.defuse / 2 + 0.1, use(6)); assert.ok(has(ev, 'defused')); assert.deepEqual(g.rd.score, [0, 1]); assert.equal(g.rd.why, 'defuse')
})
test('爆炸：到点就炸，近处的人倒下、远处的人没事，进攻方赢', () => {
  const g = fresh(); planted(g); const B = g.rd.bomb.pos; g.P(6).pos = [B[0] + 3, B[1], B[2]]; g.rd.bomb.t = 0.2; const ev = g.run(0.3)
  assert.ok(has(ev, 'boom')); assert.equal(g.P(6).alive, false); assert.equal(g.P(7).hp, 100); assert.deepEqual(g.rd.score, [1, 0])
})
test('胜负：全灭、时间到；装好包以后进攻方全灭不算输', () => {
  const g = fresh(); g.live(); for (let i = 6; i <= 10; i++) g.kill(i); g.run(0.05); assert.equal(g.rd.why, 'kill'); assert.equal(g.rd.win, 0)
  const t = fresh(); t.live(); t.state.timeLeft = 0.05; t.run(0.1); assert.equal(t.rd.why, 'time'); assert.equal(t.rd.win, 1)
  const q = fresh(); planted(q); for (let i = 1; i <= 5; i++) q.kill(i); q.run(0.2); assert.equal(q.state.phase, 'live')
})
test('带包的人倒下，包掉在原地，队友走过去就捡起来，对手捡不了', () => {
  const g = fresh(); g.live(); const id = g.rd.bomb.id, o = id === 1 ? 2 : 1; g.put(id, 47, 48.5); g.run(0.05); const at = [...g.P(id).pos]; g.kill(id); g.run(0.05); assert.equal(g.rd.bomb.st, 'loose')
  g.P(6).pos = [...at]; g.run(0.1); assert.equal(g.rd.bomb.st, 'loose'); g.P(6).pos[0] += 8; g.P(o).pos = [...at]; g.run(0.1); assert.equal(g.rd.bomb.id, o)
})
/* 让 team 赢下这一回合，并走到下一回合开头 */
const win = (g, team) => { g.live(); for (const p of g.state.players) if (p.team !== team) g.kill(p.id); g.run(0.05); g.state.phaseT = 0.01; return g.run(0.1) }
test('活下来的人保留枪，倒下的人重新买；连输补助一档比一档多', () => {
  const g = fresh(); g.P(1).money = 9000; g.P(6).money = 2900; g.run(0.02, (i) => (i ? {} : { 1: { buy: 'nx4' }, 6: { buy: 'nx4' } })); win(g, 0)
  assert.equal(g.rd.n, 2); assert.equal(g.P(1).load[0], 'nx4'); assert.equal(g.P(6).load[0], null); assert.ok(g.P(6).alive); assert.equal(g.P(6).money, RULES.loss[0]); win(g, 0); assert.equal(g.P(6).money, RULES.loss[0] + RULES.loss[1])
})
test('打完一半换边：攻守互换，钱和枪都重置', () => {
  const g = fresh(), half = total(7) / 2; for (let i = 0; i < half; i++) win(g, i % 2); assert.equal(g.rd.n, half + 1); assert.equal(g.rd.atk, 1)
  for (const p of g.state.players) { assert.equal(p.money, RULES.start); assert.equal(p.load[0], null); assert.ok(p.team === 1 ? p.pos[0] < -45 : p.pos[0] > 45) } assert.equal(g.P(g.rd.bomb.id).team, 1)
})
test('先到 7 分获胜；6:6 进加时，领先两分才算赢', () => {
  const g = fresh(); for (let i = 0; i < 7; i++) win(g, 0); assert.equal(g.state.phase, 'end'); assert.equal(g.state.winner, 0); assert.deepEqual(g.rd.score, [7, 0])
  const o = fresh(); for (let i = 0; i < 12; i++) win(o, i % 2); assert.equal(o.state.phase, 'buy'); assert.equal(o.P(1).money, RULES.extra); win(o, 0); assert.equal(o.state.phase, 'buy'); win(o, 1); win(o, 1); assert.equal(o.state.phase, 'buy'); win(o, 1); assert.equal(o.state.phase, 'end'); assert.equal(o.state.winner, 1)
})
test('AI 自己打完整一局：不卡死，不掉出地图，两边都有人得分手段', () => {
  let sd = 21; const old = Math.random; Math.random = () => (sd = (sd * 16807) % 2147483647) / 2147483647
  const s = new LocalSession(); s.setMap(layout); s.startRounds({ name: 'ME', mates: ['a', 'b', 'c', 'd'], enemies: ['e', 'f', 'g', 'h', 'i'], level: 'hard', first: 4 }); let t = 0, kills = 0, low = 0, plants = 0
  while (s.state.phase !== 'end' && t++ < 64 * 60 * 30) { s.advance(1 / 64 + 1e-9, () => ({ seq: t, buttons: BTN.USE, yaw: 0, pitch: 0, back: 0 })); for (const e of s.drain()) { if (e.t === 'kill') kills++; if (e.t === 'planted') plants++ } for (const p of s.state.players) low = Math.min(low, p.pos[1]); for (const x of s.teams) x.talk.length = 0 }
  Math.random = old; assert.equal(s.state.phase, 'end'); assert.ok(kills > 20 && plants > 0 && low > -1.5, `${kills} ${plants} ${low}`)
})
console.log(`\n${n} 项通过`)
