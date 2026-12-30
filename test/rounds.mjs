/* 5v5 爆破的规则测试：不需要浏览器。node test/rounds.mjs */
import { FULL, kindOf, suggest } from '../next/core/economy.js'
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
const use = (id) => ({ [id]: { buttons: BTN.USE } }), key = (id) => ({ [id]: { buttons: BTN.PLANT, slot: 3 } })
/* 让某人直接带上炸弹 */
const carry = (g, id = 1) => { Object.assign(g.rd.bomb, { st: 'held', id, fresh: false }); return id }

test('开局：双方在自己的出生区，手枪和 800 块，炸弹在进攻方脚边的地上', () => {
  const g = fresh(); assert.equal(g.state.phase, 'buy'); assert.equal(g.rd.n, 1)
  for (const p of g.state.players) { assert.equal(p.money, 800); assert.deepEqual([...p.load], [null, 'p9', 'knife']); assert.ok(p.team === 0 ? p.pos[0] < -45 : p.pos[0] > 45) }
  assert.equal(g.rd.bomb.st, 'loose'); assert.ok(Math.hypot(g.rd.bomb.pos[0] - g.P(1).pos[0], g.rd.bomb.pos[2] - g.P(1).pos[2]) < 8)
})
test('开局的炸弹：走上去就拿起，对手和没得到安排的 AI 拿不了；丢下以后要先走开才会再捡', () => {
  const g = fresh(), B = g.rd.bomb, at = [...B.pos], step = (id, dx) => { g.P(id).pos = [at[0] + dx, at[1], at[2]]; g.run(0.05) }
  g.P(2).isBot = true; step(2, 4); step(2, 0.3); assert.equal(B.st, 'loose'); g.run(0.05, { 2: { bag: true } }); assert.equal(B.id, 2); assert.ok(g.rd.bomb.st === 'held')
  const h = fresh(), C = h.rd.bomb; h.P(1).pos = [C.pos[0] + 4, C.pos[1], C.pos[2]]; h.run(0.05); h.P(1).pos = [...C.pos]; h.run(0.05); assert.equal(C.id, 1)
  h.run(0.7, { 1: { slot: 3 } }); assert.equal(h.P(1).gun, 'c4'); h.run(0.05, { 1: { buttons: BTN.DROP } }); assert.equal(C.st, 'loose'); assert.notEqual(h.P(1).cur, 3); h.P(1).pos = [...C.pos]; h.P(1).clear = false; h.run(1); assert.equal(C.st, 'loose'); h.run(0.1, use(1)); assert.equal(C.id, 1)
})
test('买枪阶段可以在自己区域里跑动，出不去；时间到了才放行', () => {
  const g = fresh(), all = Object.fromEntries(g.state.players.map((p) => [p.id, { buttons: BTN.FWD }])), x = g.P(1).pos[0], east = { 1: { buttons: BTN.FWD | BTN.SPRINT | BTN.JUMP, yaw: -Math.PI / 2 } }; void all; g.run(1, east); assert.ok(g.P(1).pos[0] > x + 2); g.run(4, (i) => ({ 1: { ...east[1], buttons: BTN.FWD | BTN.SPRINT | (i % 40 < 4 ? BTN.JUMP : 0) } })); assert.ok(g.sim.rules.inside(0, g.P(1).pos[0], g.P(1).pos[2])); const edge = g.P(1).pos[0]; g.live(); assert.equal(g.state.phase, 'live'); g.run(1, east); assert.ok(g.P(1).pos[0] > edge + 2)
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
  const g = fresh(), p = g.P(1); p.money = 9000; g.run(0.02, (i) => (i ? {} : { 1: { buy: 'kv7' } })); const a = g.P(2); a.isBot = true; a.pos = [p.pos[0] + 1.6, p.pos[1], p.pos[2]]
  g.run(0.05, { 1: { buttons: BTN.DROP } }); assert.equal(p.load[0], null); assert.equal(g.state.players.filter((q) => q.load[0] === 'kv7').length, 1)
})
const planted = (g, site = 'A') => { g.live(); const id = carry(g), [x, y] = layout.tac.plant[site][0]; g.put(id, x, y); g.run(0.05); const ev = g.run(RULES.plant + 0.6, key(id)); assert.ok(has(ev, 'planted'), site + ' 点装不上'); g.run(0.1); return id }
test('装弹：只能在包点里，松手就中断，装好后开始倒计时并给进攻方加钱', () => {
  const g = fresh(); g.live(); const id = carry(g); g.run(1, key(id)); assert.equal(g.P(id).use, null); assert.equal(g.P(id).cur, 3)
  const h = fresh(), k = 1; h.live(); carry(h); h.put(k, ...layout.tac.plant.B[0]); h.run(0.05); h.run(1, use(k)); assert.equal(h.P(k).use, null, 'F 不装弹'); h.run(2, key(k)); assert.equal(h.P(k).use.k, 'plant'); assert.ok(has(h.run(0.1), 'stop')); assert.equal(h.rd.bomb.st, 'held'); h.run(1, { [k]: { buttons: BTN.FIRE } }); assert.equal(h.P(k).use.k, 'plant', '拿着包按开火也能装')
  for (const s of ['A', 'B']) { const q = fresh(); planted(q, s); assert.equal(q.rd.bomb.site, s); assert.ok(q.rd.bomb.t > RULES.fuse - 1); assert.equal(q.P(1).money, 800 + RULES.planted) }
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
  const g = fresh(); g.live(); const id = carry(g), o = 2; g.put(id, 47, 48.5); g.run(0.05); const at = [...g.P(id).pos]; g.kill(id); g.run(0.05); assert.equal(g.rd.bomb.st, 'loose')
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
  for (const p of g.state.players) { assert.equal(p.money, RULES.start); assert.equal(p.load[0], null); assert.ok(p.team === 1 ? p.pos[0] < -45 : p.pos[0] > 45) }
})
test('先到 7 分获胜；6:6 进加时，领先两分才算赢', () => {
  const g = fresh(); for (let i = 0; i < 7; i++) win(g, 0); assert.equal(g.state.phase, 'end'); assert.equal(g.state.winner, 0); assert.deepEqual(g.rd.score, [7, 0])
  const o = fresh(); for (let i = 0; i < 12; i++) win(o, i % 2); assert.equal(o.state.phase, 'buy'); assert.equal(o.P(1).money, RULES.extra); win(o, 0); assert.equal(o.state.phase, 'buy'); win(o, 1); win(o, 1); assert.equal(o.state.phase, 'buy'); win(o, 1); assert.equal(o.state.phase, 'end'); assert.equal(o.state.winner, 1)
})
test('捡枪：脚边的、两米多以内看着的都能捡，买枪阶段和回合刚结束也行；隔着墙不行', () => {
  const lay = (g, x, y, gun = 'kv7') => { const o = { uid: g.rd.uid++, gun, mag: 9, from: 6, wait: 0, pos: [x - layout.size[0] / 2, layout.floorAt(x, y), layout.size[1] / 2 - y] }; g.rd.drops.push(o); return o }
  const tap = (g, yaw = 0, pitch = 0) => { g.run(0.05, { 1: { buttons: BTN.USE, yaw, pitch } }); g.run(0.05, { 1: { yaw, pitch } }) }, east = -Math.PI / 2
  const g = fresh(); g.live(); g.P(1).load[0] = 'nx4'; g.put(1, 20, 48); lay(g, 21.4, 48); g.run(0.05); assert.equal(g.P(1).load[0], 'nx4'); assert.ok(g.P(1).near); tap(g); assert.equal(g.P(1).load[0], 'kv7'); assert.equal(g.rd.drops[0].gun, 'nx4')
  const f = fresh(); f.live(); f.P(1).load[0] = 'nx4'; f.put(1, 20, 48); lay(f, 22.4, 48); tap(f, -east, -0.6); assert.equal(f.P(1).load[0], 'nx4'); tap(f, east, -0.62); assert.equal(f.P(1).load[0], 'kv7')
  const b = fresh(), at = b.P(1).pos; b.P(1).money = 9000; b.run(0.02, { 1: { buy: 'nx4' } }); lay(b, at[0] + layout.size[0] / 2 + 0.8, layout.size[1] / 2 - at[2]); b.rd.bomb.pos = [0, -9, 0]; tap(b); assert.equal(b.P(1).load[0], 'kv7'); assert.ok(!b.P(1).bag.some((x) => x.slot === 0))
  const e = fresh(); e.live(); for (let i = 6; i <= 10; i++) e.kill(i); e.run(0.05); assert.equal(e.state.phase, 'after'); e.P(1).load[0] = 'nx4'; e.put(1, 20, 48); lay(e, 21, 48); tap(e); assert.equal(e.P(1).load[0], 'kv7')
  const w = fresh(); w.live(); w.P(1).load[0] = 'nx4'; w.put(1, 23.4, 47); lay(w, 26.35, 47); tap(w, east, -0.5); assert.equal(w.P(1).load[0], 'nx4')
  const s = fresh(); s.live(); s.P(1).money = 0; const t = s.P(1), dropAll = () => s.run(0.05, { 1: { buttons: BTN.DROP } }); t.load[0] = 'nx4'; t.cur = 0; t.gun = 'nx4'; for (const w of [1, 2, 2]) { dropAll(); s.run(0.05); assert.equal(t.cur, w) } assert.deepEqual([...t.load], [null, null, 'knife'])      // G 依次丢主武器、手枪，刀丢不掉
})
test('子弹有限：丢下、换下的枪带着自己剩下的子弹，击杀不补；下回合开打才补满', () => {
  const g = fresh(), p = g.P(1); p.money = 9000; g.run(0.02, { 1: { buy: 'nx4' } }); g.live(); g.put(1, 20, 48); g.put(6, 40, 48); p.mag = 7; p.spare[0] = 11
  g.run(0.05, { 1: { buttons: BTN.DROP } }); const o = g.rd.drops.at(-1); assert.deepEqual([o.gun, o.mag, o.spare, p.spare[0]], ['nx4', 7, 11, 0]); assert.ok(p.spare[1] > 0)
  o.wait = 0; o.still = true; o.pos = [...g.P(2).pos]; const q = g.P(2); g.run(0.05, { 2: { buttons: BTN.USE } }); g.run(0.05); assert.deepEqual([q.load[0], q.mag, q.spare[0]], ['nx4', 7, 11])
  for (let i = 6; i <= 9; i++) g.kill(i); g.run(0.05); assert.deepEqual([q.mag, q.spare[0]], [7, 11]); g.kill(10); g.run(0.05); g.state.phaseT = 0.01; g.run(0.1); assert.equal(g.state.phase, 'buy'); g.live(); assert.deepEqual([q.load[0], q.mag, q.spare[0]], ['nx4', 30, 90])
})
test('六条进攻路线都走得通，不用绕远', () => {
  const s = new LocalSession(); s.setMap(layout); const at = (q) => [q[0] - layout.size[0] / 2, q[2] ?? layout.floorAt(q[0], q[1]), layout.size[1] / 2 - q[1]]
  for (const [k, r] of Object.entries(layout.tac.routes)) { const l = [layout.bombAt, ...r.via, r.wait[0], r.in[0]].map(at); for (let i = 1; i < l.length; i++) { let c = l[i - 1], d = 0; for (const q of s.nav.path(l[i - 1], l[i])) { d += Math.hypot(q[0] - c[0], q[2] - c[2]); c = q } const line = Math.hypot(l[i][0] - l[i - 1][0], l[i][2] - l[i - 1][2]); assert.ok(d < line * 1.35 + 3, `${k} 第 ${i} 段 ${d.toFixed(0)} 米，直线 ${line.toFixed(0)} 米`) } }
})
test('乱跑乱跳不会掉出地图；万一掉下去，会回到刚才站稳的地方', () => {
  const g = fresh(); g.live(); let sd = 5; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, m = {}; for (let i = 1; i <= 10; i++) { g.P(i).invuln = 1e9; m[i] = { yaw: 0, t: 0, b: 0 } }
  g.put(1, 96, 74); g.put(2, 82, 36, 7.2); g.put(6, 78, 68, 3.5); g.put(7, 52.6, 41.6, 6.2); g.put(8, 99.6, 8.6, 6.6); g.put(3, 68, 23.4, 6); g.put(4, 27, 76); g.put(5, 44, 6)
  for (let k = 0; k < 60; k++) { g.state.timeLeft = 90; g.run(1, () => { const c = {}; for (const i in m) { const a = m[i]; if (a.t-- < 0) { a.t = rnd() * 60; a.yaw += (rnd() - 0.5) * 4; a.b = BTN.FWD | (rnd() < 0.6 ? BTN.SPRINT : 0) | (rnd() < 0.3 ? BTN.CROUCH : 0) } c[i] = { buttons: a.b | (rnd() < 0.2 ? BTN.JUMP : 0), yaw: a.yaw } } return c }); for (const p of g.state.players) assert.ok(p.pos[1] > -0.6 || layout.floorAt(p.pos[0] + layout.size[0] / 2, layout.size[1] / 2 - p.pos[2]) < -0.6, `${p.pos}`) }
  const h = fresh(); h.live(); h.put(1, 20, 48); h.run(0.05); h.P(1).pos = [20 - layout.size[0] / 2, -2.9, 90]; h.P(1).ground = false; h.run(0.5); assert.ok(h.P(1).pos[1] > 1 && Math.abs(h.P(1).pos[0] + layout.size[0] / 2 - 20) < 0.5)
})
test('快捷消息：队友会回话，也真的照做；忙着的、没被叫到的不受影响', () => {
  const s = new LocalSession(); s.setMap(layout); s.startRounds({ name: 'ME', mates: ['a', 'b', 'c', 'd'], enemies: ['e', 'f', 'g', 'h', 'i'], level: 'hard', first: 4 }); s.state.phaseT = 0.1
  const J = () => [2, 3, 4, 5].map((i) => s.teams[0].plan.jobs[i]), go = (secs, say) => { const l = []; for (let i = 0; i < secs * 64; i++) { s.me.hp = 100; s.advance(1 / 64 + 1e-9, () => ({ seq: i + 1, buttons: 0, yaw: 0, pitch: 0, say: i ? undefined : say })); l.push(...s.drain().filter((e) => e.t === 'reply' && s.state.players[e.id - 1].team === 0)) } return l }
  go(3); const a = go(4, { k: 'follow' }); assert.ok(a.some((e) => ['roger', 'no'].includes(e.k))); assert.ok(J().filter((j) => j?.k === 'follow').length >= 2)
  go(2, { k: 'free' }); assert.equal(J().filter((j) => j?.k === 'follow').length, 0)
  go(3, { k: 'hold', at: [...s.me.pos] }); assert.ok(J().some((j) => j?.k === 'stay')); assert.ok(J().some((j) => j && j.k !== 'stay'))
  const n = s.state.tick; s.advance(1 / 64 + 1e-9, () => ({ seq: 1, buttons: 0, yaw: 0, pitch: 0, say: { k: 'x' } })); assert.ok(!s.drain().some((e) => e.t === 'say')); assert.ok(s.state.tick > n)
})
test('AI 自己打完整一局：不卡死，不掉出地图，两边都有人得分手段', () => {
  let sd = 21; const old = Math.random; Math.random = () => (sd = (sd * 16807) % 2147483647) / 2147483647
  const s = new LocalSession(); s.setMap(layout); s.startRounds({ name: 'ME', mates: ['a', 'b', 'c', 'd'], enemies: ['e', 'f', 'g', 'h', 'i'], level: 'hard', first: 4 }); let t = 0, kills = 0, low = 0, plants = 0
  while (s.state.phase !== 'end' && t++ < 64 * 60 * 30) { s.advance(1 / 64 + 1e-9, () => ({ seq: t, buttons: BTN.USE, yaw: 0, pitch: 0, back: 0 })); for (const e of s.drain()) { if (e.t === 'kill') kills++; if (e.t === 'planted') plants++ } for (const p of s.state.players) low = Math.min(low, p.pos[1]); for (const x of s.teams) x.talk.length = 0 }
  Math.random = old; assert.equal(s.state.phase, 'end'); assert.ok(kills > 20 && plants > 0 && low > -1.5, `${kills} ${plants} ${low}`)
})
test('经济照无畏契约：保枪只给 1000，装了包输掉也有 300，每笔收入记得来历', () => {
  const a = fresh(); a.live(); a.kill(1); a.state.timeLeft = 0.01; a.run(0.1); assert.equal(a.rd.why, 'time'); assert.equal(a.P(2).money, RULES.start + RULES.alive); assert.equal(a.P(1).money, RULES.start + RULES.loss[0]); assert.equal(a.P(6).money, RULES.start + RULES.win); assert.deepEqual(a.P(2).earn, { saved: RULES.alive })
  const c = fresh(); planted(c); c.put(7, 5, 5); c.kill(8); c.rd.bomb.t = 0.02; c.run(0.1); assert.equal(c.rd.why, 'boom'); assert.ok(c.P(7).alive); assert.equal(c.P(7).money, RULES.start + RULES.alive); assert.equal(c.P(8).money, RULES.start + RULES.loss[0]); assert.equal(c.P(1).earn.win, RULES.win); assert.equal(c.P(1).earn.plant, RULES.planted)
  assert.equal(RULES.after, 7); assert.equal(RULES.first, 45); assert.equal(RULES.fuse, 45)
})
test('局面判断：手枪局、奖励局、省钱、强起、全起，建议的买法不会花掉下回合的全起', () => {
  const g = fresh(), cash = (t, m) => { for (const p of g.state.players) if (p.team === t) { p.money = m; p.load[0] = null; p.armor = 0; p.bag = [] } }, k = (t) => kindOf(g.state, t)
  assert.equal(k(0), 'pistol'); g.rd.n = 2; g.rd.log = [[0, 'kill']]; g.rd.loss = [0, 1]; cash(0, 3300); cash(1, 2000); assert.equal(k(0), 'bonus'); assert.equal(k(1), 'eco')
  g.rd.n = 4; cash(1, 4500); assert.equal(k(1), 'full'); cash(1, 3000); assert.equal(k(1), 'half'); g.rd.loss = [0, 0]; cash(1, 500); assert.equal(k(1), 'force')
  g.rd.n = 6; cash(1, 2500); assert.equal(k(1), 'force')
  g.rd.n = 4; for (const m of [500, 1200, 2100, 2900, 3600]) { g.rd.loss = [0, 1]; cash(1, m); const p = g.P(6), kind = k(1), cost = suggest(g.state, p, kind).reduce((a, x) => a + PRICE[x], 0); assert.ok(cost <= m); if (kind === 'eco' || kind === 'half') assert.ok(m - cost + RULES.loss[1] >= FULL, `${m} ${kind} ${cost}`) }
  cash(0, 9000); assert.deepEqual(suggest(g.state, g.P(1), 'full').slice(0, 2), ['nx4', 'heavy'])
})
console.log(`\n${n} 项通过`)
