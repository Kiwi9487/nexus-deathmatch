/* 核心模拟测试：不需要浏览器。node test/core.mjs */
import { MAPS } from '../next/core/maps/index.js'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createWorld } from '../next/core/world.js'
import { createNav } from '../next/core/nav.js'
import { weave } from '../next/core/crowd.js'
import { createBot } from '../next/core/bot.js'
import { addPlayer, createSim, createState, eyeHeight, restore, snapshot, spreadDeg } from '../next/core/sim.js'
import { AIM, BTN, DT, MATCH, MOVE } from '../next/core/constants.js'
import { DEFAULT_LOADOUT, WEAPONS, damageAt, validLoadout } from '../next/core/weapons.js'
import { NAKED, PRICE } from '../next/core/rounds.js'
import { RAD } from '../next/core/math.js'
import { heard, noiseOf, tell } from '../next/core/noise.js'
import { LocalSession } from '../next/client/session.js'

const RIFLE = WEAPONS.nx4
const layout = MAPS.yard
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
    while (Math.hypot(a.vel[0], a.vel[2]) > RIFLE.speed * AIM.accurateSpeed && t < 64) { sim.step({ 1: { seq: 99 + t, buttons: btn, yaw: -Math.PI / 2, pitch: 0 } }); t++ }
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
test('每把枪：射速、弹匣、伤害都按表执行', () => {
  for (const w of Object.values(WEAPONS).filter((w) => w.mag)) {
    const { sim, a, b } = fresh(); place(a, -2, 9.5, Math.PI); place(b, 13, -10); a.load = w.slot ? ['nx4', w.id] : [w.id, 'p9']; a.cur = w.slot; a.gun = w.id; a.mag = w.mag; a.mags = a.load.map((g) => WEAPONS[g].mag)
    const at = []; for (let i = 0; i < 64 * 14 && at.length < w.mag; i++) { a.recP = a.recY = a.heat = 0; if (a.spin === 1) a.rev = 1; if (sim.step({ 1: { seq: i + 1, buttons: w.mode === 'auto' || i % 2 ? BTN.FIRE : 0, yaw: Math.PI, pitch: 0 } }).some((e) => e.t === 'shot')) at.push(i) }
    assert.equal(at.length, w.mag, w.id); const rate = (at.at(-1) - at[0]) * DT / (w.mag - 1); assert.ok(Math.abs(rate - w.interval) < DT * 1.1, `${w.id} 间隔 ${rate.toFixed(3)} 应为 ${w.interval.toFixed(3)}`)
    assert.ok(damageAt(w, 5, 'head') > damageAt(w, 5, 'body') && damageAt(w, 5, 'body') > damageAt(w, 5, 'legs')); assert.ok(damageAt(w, 60, 'body') <= damageAt(w, 5, 'body'))
  }
})
test('霰弹枪贴脸一枪倒，十五米外不行；重狙打身体一枪倒', () => {
  const shoot = (id, d) => { const { sim, a, b } = fresh(); a.load = [id, 'p9']; a.gun = id; a.mag = WEAPONS[id].mag; place(a, 5, 9.5, 0); place(b, 5, 9.5 - d, Math.PI); a.ads = 1; const ev = run(sim, 2, (i) => ({ 1: { seq: i + 1, buttons: BTN.ADS | (i ? BTN.FIRE : 0), yaw: 0, pitch: Math.atan2(-0.42, d) } })); return ev.filter((e) => e.t === 'hit').reduce((x, e) => x + e.dmg, 0) }
  assert.ok(shoot('g12', 2) >= 150, 'g12 近'); assert.ok(shoot('g12', 14) < 100, 'g12 远'); assert.ok(shoot('x50', 14) >= 150, 'x50')
})
test('换枪、重选武器：弹药各自保留，重选立即生效，非法组合被忽略', () => {
  const { sim, a, b } = fresh(); place(b, 13, -10); a.mag = 11
  run(sim, 1, () => ({ 1: { seq: 1, buttons: 0, yaw: 0, pitch: 0, slot: 1 } })); assert.equal(a.gun, 'k9'); assert.equal(a.mag, WEAPONS.k9.mag); assert.ok(a.equipT > 0)
  run(sim, 1, () => ({ 1: { seq: 2, buttons: 0, yaw: 0, pitch: 0, slot: 0 } })); assert.equal(a.gun, 'nx4'); assert.equal(a.mag, 11)
  const ev = run(sim, 1, () => ({ 1: { seq: 3, buttons: 0, yaw: 0, pitch: 0, load: ['x50', 'p9'] } })); assert.equal(a.gun, 'x50'); assert.equal(a.mag, 5); assert.equal(ev.filter((e) => e.t === 'draw').length, 1)
  run(sim, 1, () => ({ 1: { seq: 4, buttons: 0, yaw: 0, pitch: 0, load: ['p9', 'nx4'] } })); assert.equal(a.gun, 'x50'); assert.ok(!validLoadout(['p9', 'nx4']) && !validLoadout(['nope', 'p9']))
})
/* 拿刀对着 d 米外的人挥 n 秒；turn 是对方朝向（0 背对我） */
const slash = (d, turn, btn, secs = 3, pre = () => {}) => {
  const { sim, a, b } = fresh(); place(a, -2, 9.5, 0); place(b, -2, 9.5 - d, turn); pre(a, b)
  const ev = run(sim, 1, () => ({ 1: { seq: 1, buttons: 0, yaw: 0, pitch: 0, slot: 2 } })); assert.equal(a.gun, 'knife'); a.equipT = 0
  for (let i = 0; i < 64 * secs && b.alive; i++) ev.push(...sim.step({ 1: { seq: i + 2, buttons: btn, yaw: 0, pitch: 0 }, 2: { seq: i + 2, buttons: 0, yaw: turn, pitch: 0 } }).map((e) => ({ ...e, at0: i * DT })))
  return { a, b, ev, hits: ev.filter((e) => e.t === 'hit') }
}
test('刀：正面轻击三下、重击两下，背后轻击两下、重击一下；按住会连着挥，击杀记在刀上', () => {
  for (const [turn, btn, n, dmg] of [[Math.PI, BTN.FIRE, 3, 50], [Math.PI, BTN.ADS, 2, 75], [0, BTN.FIRE, 2, 100], [0, BTN.ADS, 1, 150]]) {
    const { a, b, ev, hits } = slash(1.2, turn, btn); assert.equal(hits.length, n); assert.ok(hits.every((h) => h.dmg === dmg)); assert.ok(!b.alive); assert.equal(a.kills, 1); assert.equal(ev.find((e) => e.t === 'kill').gun, 'knife')
    const w = WEAPONS.knife[btn === BTN.FIRE ? 'light' : 'heavy']; assert.ok(Math.abs(hits[0].at0 - w.hit) < 0.04, `刀到得太早或太晚 ${hits[0].at0}`); if (n > 1) assert.ok(Math.abs(hits[1].at0 - hits[0].at0 - w.every) < 0.04)
  }
})
test('刀：够不着、隔着墙、对面跳开都砍不到，砍在墙上会有刀痕；侧身不算背后', () => {
  assert.equal(slash(3, Math.PI, BTN.FIRE).hits.length, 0); assert.equal(slash(2.05, Math.PI, BTN.FIRE).hits.length > 0, true)
  assert.equal(slash(1.2, Math.PI / 2, BTN.FIRE).hits[0].dmg, 50); assert.equal(slash(1.2, Math.PI / 4, BTN.FIRE).hits[0].dmg, 100)
  const w = world.raycast([-2, 1.5, 9.5], [0, 0, 1], 30); const { sim, a, b } = fresh(); place(b, 13, -10); place(a, -2, 9.5 + w.t - 0.6, Math.PI); run(sim, 1, () => ({ 1: { seq: 1, buttons: 0, yaw: Math.PI, pitch: 0, slot: 2 } })); a.equipT = 0
  const cut = run(sim, 20, (i) => ({ 1: { seq: i + 2, buttons: i ? 0 : BTN.FIRE, yaw: Math.PI, pitch: 0 } })).find((e) => e.t === 'cut'); assert.ok(cut?.n && cut.mat, '没有砍到墙')
})
test('刀：换枪会打断正在挥的一刀；拿刀跑得比拿枪快；拿着刀换弹、开镜都没有反应', () => {
  const { sim, a, b } = fresh(); place(b, 13, -10); place(a, -8, 3, -Math.PI / 2); const go = (n, buttons, slot) => run(sim, n, (i) => ({ 1: { seq: i + 1, buttons, yaw: -Math.PI / 2, pitch: 0, slot } }))
  go(1, 0, 2); a.equipT = 0; go(3, BTN.FIRE); assert.ok(a.swing); go(1, 0, 0); assert.equal(a.swing, null); assert.equal(a.gun, 'nx4')
  go(1, 0, 2); const ev = go(36, BTN.FWD | BTN.RELOAD); assert.ok(!ev.some((e) => e.t === 'reload')); assert.ok(Math.hypot(a.vel[0], a.vel[2]) > RIFLE.speed * 1.08); go(30, BTN.ADS); assert.equal(a.ads, 0)
})
/* 站着不动打 n 发，像真人一样只拉鼠标：comp 是压掉多少后坐力；返回每发出手时的散布，和松开后准星离目标最远多少度 */
const spray = (id, { n = 99, comp = 1, btn = 0 } = {}) => {
  const { sim, a, b } = fresh(); place(b, 13, -10); place(a, -2, 9.5, 0); a.load = [id, 'p9']; a.gun = id; a.mag = WEAPONS[id].mag
  let yaw = 0, pitch = 0, off = 0, end = -1; const cone = [], seen = [], view = () => [a.pitch / RAD + a.recP, a.yaw / RAD + a.recY]
  for (let i = 0; i < 64 * 14 && (end < 0 || i < end + 64); i++) {
    const k = [a.recP, a.recY], on = i > 30 && cone.length < Math.min(n, WEAPONS[id].mag); if (!on && cone.length && end < 0) end = i
    const c = spreadDeg(a), ev = sim.step({ 1: { seq: i + 1, buttons: btn | (on ? BTN.FIRE : 0), yaw, pitch } })
    for (const e of ev) if (e.t === 'shot') { cone.push(c); seen.push(view()) } else if (e.t === 'settle') { pitch += e.p * RAD; yaw += e.y * RAD }
    if (end < 0) { pitch -= (a.recP - k[0]) * comp * RAD; yaw -= (a.recY - k[1]) * comp * RAD } else if (i > end + 2) off = Math.max(off, Math.hypot(...view()))
  }
  return { cone, off, rest: Math.hypot(...view()), up: Math.max(...seen.map((v) => v[0])) }
}
test('回稳：压住了的连射，松开后准星留在原地；没压的自己回到起点；压一半的也回到起点附近', () => {
  for (const id of ['nx4', 'kv7', 's9', 'h6']) {
    const full = spray(id, { n: 12 }), none = spray(id, { n: 12, comp: 0 }), half = spray(id, { n: 12, comp: 0.5 })
    assert.ok(full.off < 1.2 && full.rest < 0.1, `${id} 压满后偏了 ${full.off.toFixed(2)}，最后停在 ${full.rest.toFixed(2)}`)
    assert.ok(none.up > 4 && none.rest < 0.1, `${id} 不压没回到起点 ${none.rest.toFixed(2)}`); assert.ok(half.rest < 0.1, `${id} 压一半 ${half.rest.toFixed(2)}`)
  }
})
test('连射散布：前三发紧，之后逐发变大到上限；轻机枪相反，越打越准，蹲下更准', () => {
  for (const id of ['nx4', 'kv7', 's9']) {
    const w = WEAPONS[id], c = spray(id).cone, cap = w.spreadHip + w.bloomMax
    assert.ok(c[2] < w.spreadHip + 0.2, `${id} 第三发 ${c[2].toFixed(2)}`); assert.ok(c[14] > cap * 0.9 && Math.max(...c) <= cap + 1e-9, `${id} 第十五发 ${c[14].toFixed(2)} 上限 ${cap.toFixed(2)}`)
  }
  const stand = spray('h6', { n: 30 }).cone, low = spray('h6', { n: 30, btn: BTN.CROUCH }).cone
  assert.ok(stand[29] < stand[0] - 0.2 && low[29] < stand[29] * 0.6, `轻机枪 ${stand[0].toFixed(2)} 到 ${stand[29].toFixed(2)}，蹲下 ${low[29].toFixed(2)}`)
})
test('新枪各有定位：带镜步枪多远都爆头必杀，左轮三十米内爆头必杀；双管贴脸一枪倒；连狙和老式栓狙身体两枪；弹鼓机枪越打越准', () => {
  const HP = 150, W = WEAPONS, body = (id, d) => Math.ceil(HP / damageAt(W[id], d, 'body'))
  for (const [id, d] of [['r44', 29], ['g5', 60], ['kv7', 60]]) assert.ok(damageAt(W[id], d, 'head') >= HP, id)
  assert.ok(damageAt(W.s2, 2, 'body') * W.s2.pellets >= HP && damageAt(W.s2, 15, 'body') * W.s2.pellets < HP / 2); for (const id of ['m91', 's20', 'l7']) assert.equal(body(id, 60), 2, id)
  const c = spray('h2', { n: 30 }).cone; assert.ok(c[29] < c[0] - 0.2, `${c[0]} 到 ${c[29]}`)
  // 同类枪站定打身体的耗时要接近，没有一把全面压过别的
  const ttk = (id, d) => (body(id, d) - 1) * W[id].interval; for (const [l, d] of [[['s9', 'm11', 'u45', 'p90'], 6], [['nx4', 'kv7', 'f7', 'g5'], 12]]) { const t = l.map((id) => ttk(id, d)); assert.ok(Math.max(...t) < Math.min(...t) * 1.45, `${l} ${t.map((x) => x.toFixed(2))}`) }
})
test('标配手枪：总共 24 把枪，只有它不要钱、开局就拿着；瞄准键按一下打出一次三连发，按住不会连着打，也不会举枪', () => {
  const guns = Object.values(WEAPONS).filter((w) => w.slot < 2), k = WEAPONS.k9
  assert.equal(guns.length, 24); assert.deepEqual(guns.filter((w) => !PRICE[w.id]).map((w) => w.id), ['k9']); assert.equal(DEFAULT_LOADOUT[1], 'k9'); assert.equal(NAKED[1], 'k9')
  const go = (f, { mag = 12, d = 3, equip = 0, secs = 1.5 } = {}) => { const { sim, a, b } = fresh(); place(a, 5, 9.5, 0); place(b, 5, 9.5 - d, Math.PI); a.load = ['nx4', 'k9', 'knife']; a.cur = 1; a.gun = 'k9'; a.mag = mag; a.mags = [30, mag, 0]; a.equipT = equip; let ads = 0; const ev = run(sim, secs * 64, (i) => { ads = Math.max(ads, a.ads); b.vel = [0, 0, 0]; return { 1: { seq: i + 1, buttons: f(i), yaw: 0, pitch: Math.atan2(-0.42, d) } } }); return { a, ads, shots: ev.filter((e) => e.t === 'shot'), dmg: ev.filter((e) => e.t === 'hit').reduce((x, e) => x + e.dmg, 0) } }
  const one = go((i) => (i === 5 ? BTN.ADS : 0)), hold = go((i) => (i >= 5 ? BTN.ADS : 0)); for (const r of [one, hold]) { assert.equal(r.shots.length, 1); assert.equal(r.shots[0].more.length, 2); assert.ok(r.shots[0].both); assert.equal(r.a.mag, 9); assert.equal(r.ads, 0) }
  assert.ok(one.dmg >= k.dmg[0][3] * 2, `三米外三连发 ${one.dmg}`)
  assert.equal(go((i) => (i % 2 ? BTN.ADS : 0)).shots.length, Math.floor((1.5 - DT) / k.alt.every) + 1, '点得再快也有间隔')      // 0、0.45、0.9、1.35 秒
  assert.equal(go((i) => (i === 5 ? BTN.ADS : 0), { mag: 2, secs: 0.2 }).shots[0].more.length, 1, '只剩两发就打两发')
  assert.equal(go((i) => (i % 14 === 5 ? BTN.FIRE : 0)).shots.every((e) => !e.more && !e.both), true)
  const r = go(() => BTN.ADS, { equip: 0.5 }); assert.ok(r.shots.length <= 1); const { sim, a, b } = fresh(); place(b, 13, -10); const ev = run(sim, 80, (i) => ({ 1: { seq: i + 1, buttons: BTN.ADS, yaw: 0, pitch: 0, slot: i === 20 ? 1 : undefined } })); assert.equal(a.gun, 'k9'); assert.equal(ev.filter((e) => e.t === 'shot').length, 0, '举着步枪切过来，不松手不会走火')
})
/* 全速跑 secs 秒，返回最高速度 */
const top = (gun, buttons, secs = 1.2) => { const { sim, a, b } = fresh(); place(b, 13, -10); place(a, -13, 3.2, -Math.PI / 2); a.load = [WEAPONS[gun].slot ? 'nx4' : gun, WEAPONS[gun].slot === 1 ? gun : 'p9', 'knife']; a.cur = WEAPONS[gun].slot; a.gun = gun; a.mag = WEAPONS[gun].mag; let v = 0; const ev = []; for (let i = 0; i < secs * 64; i++) { ev.push(...sim.step({ 1: { seq: i + 1, buttons, yaw: -Math.PI / 2, pitch: 0 } })); v = Math.max(v, Math.hypot(a.vel[0], a.vel[2])) } return { v, ev, a } }
test('枪越重跑得越慢：机枪、狙击枪、霰弹枪、步枪、冲锋枪、手枪、刀依次变快；冲刺明显快过奔跑，重枪冲刺的时间短', () => {
  const order = ['heavy', 'sniper', 'shotgun', 'rifle', 'smg', 'sidearm', 'melee'], by = order.map((c) => Object.values(WEAPONS).filter((w) => w.cls === c).map((w) => w.speed))
  for (let i = 1; i < by.length; i++) assert.ok(Math.max(...by[i - 1]) <= Math.min(...by[i]), `${order[i - 1]} 应当不快于 ${order[i]}`)
  const F = BTN.FWD, R = F | BTN.SPRINT, D = R | BTN.DASH
  for (const g of ['h6', 'nx4', 'p9']) { const [a, b, c] = [F, R, D].map((k) => top(g, k).v); assert.ok(b > a * 1.1 && c > b * 1.22, `${g} ${a.toFixed(2)} ${b.toFixed(2)} ${c.toFixed(2)}`) }
  const last = (g) => { const { sim, a, b } = fresh(); place(b, 13, -10); a.load = [g, 'p9', 'knife']; a.gun = g; let n = 0; for (let i = 0; i < 64 * 5; i++) { place(a, -8, 3.2, -Math.PI / 2); sim.step({ 1: { seq: i + 1, buttons: D, yaw: -Math.PI / 2, pitch: 0 } }); if (a.run === 2) n++; else if (n) break } return n * DT }
  assert.ok(last('h6') < last('nx4') * 0.75, `机枪能冲 ${last('h6')} 秒，步枪 ${last('nx4')} 秒`)
})
test('静步和蹲着走没有脚步声；奔跑、冲刺一档比一档响；隔着墙听得近', () => {
  const steps = (k) => top('nx4', k, 1.6), far = (r) => r.ev.map((e) => noiseOf(e, { players: [r.a] })).filter((n) => n?.kind === 'step').map((n) => n.far)
  const own = (r) => r.ev.filter((e) => e.t === 'step').length, F = BTN.FWD
  for (const k of [F | BTN.WALK, F | BTN.CROUCH, F | BTN.WALK | BTN.SPRINT]) { const r = steps(k); assert.ok(own(r) > 0); assert.equal(far(r).length, 0) }
  const [a, b, c] = [F, F | BTN.SPRINT, F | BTN.SPRINT | BTN.DASH].map((k) => far(steps(k)).at(-1)); assert.ok(a < b && b < c, `${a} ${b} ${c}`)
  const n = { kind: 'step', far: 26, pos: [-2, 0, 9.5] }; assert.ok(heard(n, [-2, 1.6, 6.5], world).k > 0.8); assert.equal(heard(n, [-2, 1.6, 50], world).k, 0)
  const cut = world.spawns.flatMap((p) => world.spawns.filter((q) => q !== p).map((q) => heard({ ...n, pos: [p.x, p.y, p.z] }, [q.x, q.y + 1.6, q.z], world))).filter((h) => h.wall); assert.ok(cut.length && cut.every((h) => Math.abs(h.far - 26 * 0.65) < 1e-9))
})
test('狙击枪：打完一枪自动退镜上膛，按着开镜键会自己开回去；连狙不用拉栓', () => {
  for (const id of ['l7', 'm91', 'x50', 's20']) {
    const { sim, a, b } = fresh(); place(b, 13, -10); place(a, -2, 9.5, 0); a.load = [id, 'p9', 'knife']; a.gun = id; a.mag = WEAPONS[id].mag; let low = 1, shots = 0, bolts = 0, at = 0
    for (let i = 0; i < 64 * 4 && shots < 2; i++) for (const e of sim.step({ 1: { seq: i + 1, buttons: BTN.ADS | (i > 40 && i % 2 ? BTN.FIRE : 0), yaw: 0, pitch: 0 } }).concat({ t: 'tick' })) { if (e.t === 'shot') { shots++; assert.equal(a.ads, 1, id) } else if (e.t === 'bolt') { bolts++; at = a.sinceShot } else if (e.t === 'tick' && shots === 1) low = Math.min(low, a.ads) }
    assert.equal(shots, 2, id); if (id === 's20') { assert.equal(bolts, 0); assert.equal(low, 1) } else { assert.equal(bolts, 1, id); assert.equal(low, 0, `${id} 没有退镜`); assert.ok(Math.abs(at - WEAPONS[id].work[0]) < DT * 1.5) }
  }
})
test('机枪：先开转再出子弹，从慢到快；一直扫会过热停火，切枪也照样降温，点射不会过热', () => {
  for (const id of ['h6', 'h2']) {
    const w = WEAPONS[id], hold = (n, on, slot) => { const { sim, a, b } = fresh(); place(b, 13, -10); place(a, -2, 9.5, 0); a.load = [id, 'p9', 'knife']; a.hot = id; a.gun = id; a.mag = w.mag; const at = [], ev = []; for (let i = 0; i < n * 64; i++) for (const e of sim.step({ 1: { seq: i + 1, buttons: on(i, a) ? BTN.FIRE : 0, yaw: 0, pitch: 0, slot: slot?.(i, a) } })) { ev.push({ ...e, at: i * DT }); if (e.t === 'shot') at.push(i * DT) } return { at, ev, a } }
    const r = hold(9, () => true), hot = r.ev.find((e) => e.t === 'overheat'), k = r.at.filter((t) => t <= hot.at)
    assert.ok(Math.abs(k[0] - w.spin.up) < 0.05, `${id} 第一发 ${k[0]}`); assert.ok(k[1] - k[0] > (k.at(-1) - k.at(-2)) * 1.4, `${id} 没有从慢到快`); assert.ok(Math.abs((k.at(-1) - k.at(-11)) / 10 - w.interval) < 0.004, `${id} 全速 ${((k.at(-1) - k.at(-11)) / 10).toFixed(4)}`)
    const next = r.at.find((t) => t > hot.at); assert.ok(!next || next - hot.at > w.heat.lock, `${id} 过热后还在开火`)
    assert.ok(!hold(9, (i) => i % 96 < 48).ev.some((e) => e.t === 'overheat'), `${id} 点射也过热`)
    const s = hold(9, (i, a) => !a.over && a.cur === 0, (i, a) => (a.over ? 1 : undefined)); assert.ok(s.ev.some((e) => e.t === 'cooled')); assert.ok(s.a.heat < 0.05)
    console.log(`   ${id} 第一发 ${k[0].toFixed(2)} 秒，${k.length} 发、${hot.at.toFixed(1)} 秒后过热`)
  }
})
test('重狙：一直按着开镜，拉完栓能开枪时镜已经开全，没有散布', () => {
  for (const c of spray('x50', { n: 4, btn: BTN.ADS }).cone) assert.equal(c, 0)
})
test('移动精度按枪种分：滑着打冲锋枪、手枪比步枪准，机枪和狙击要停下来；步枪滑铲只比全速跑略准', () => {
  const at = (id, slide) => { const { a } = fresh(); a.gun = id; a.vel = [WEAPONS[id].speed * (slide ? 1.5 : 1), 0, 0]; a.slide = slide ? 0.5 : 0; a.crouch = slide ? 1 : 0; return spreadDeg(a) }
  for (const id of ['nx4', 'kv7', 'b5', 'd8', 'f7', 'g5']) assert.ok(at(id, true) < at(id, false) && at(id, true) > at(id, false) * 0.75 && at(id, true) > at('s9', true) * 1.8 && at(id, true) > at('p9', true) * 1.5, `${id} 滑铲 ${at(id, true).toFixed(2)} 全速 ${at(id, false).toFixed(2)}`)
  for (const id of ['g12', 'a12', 's2']) assert.ok(at(id, true) > WEAPONS[id].spreadHip, `${id} 滑铲不该比站着还集中`)
  for (const id of ['h6', 'l7', 'x50', 'h2', 'm91', 's20']) assert.ok(at(id, true) > at('kv7', true) * 1.3, id)
})
test('逐发装填：一发一发压，中途可以打断开枪', () => {
  const { sim, a, b } = fresh(); place(b, 13, -10); a.load = ['g12', 'p9']; a.gun = 'g12'; a.mag = 1
  const ev = run(sim, 100, (i) => ({ 1: { seq: i + 1, buttons: i ? 0 : BTN.RELOAD, yaw: 0, pitch: 0 } })), k = ev.filter((e) => e.t === 'shell').length; assert.ok(k >= 1 && a.mag === 1 + k && a.reloadT > 0)
  assert.equal(run(sim, 3, (i) => ({ 1: { seq: 200 + i, buttons: BTN.FIRE, yaw: 0, pitch: 0 } })).filter((e) => e.t === 'shot').length, 1)
})
const duel = (secs, seed, snapAt) => {
  let s = createState(seed), sim = createSim(world, s); s.phase = 'live'
  addPlayer(s, 1, 'A', true); addPlayer(s, 2, 'B', true)
  const bots = [createBot(sim, nav, 1, 'hard', 3), createBot(sim, nav, 2, 'normal', 4)], cmds = [], log = []
  for (let i = 0; i < secs * 64; i++) { const c = { 1: bots[0].think(), 2: bots[1].think() }; cmds.push(c); const ev = sim.step(c); log.push(...ev.map((e) => e.t)); tell(ev, sim.state, sim.world, bots) 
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
  let weak = 0, strong = 0
  for (const seed of [21, 22, 23]) {
    const { s, log } = duel(240, seed), c = (k) => log.filter((x) => x === k).length
    console.log('   击杀', s.players.map((p) => `${p.name}:${p.kills}`).join(' '), '开枪', c('shot'), '命中率', s.players.map((p) => (p.hits / p.shots * 100).toFixed(0) + '%').join(' '), '爆头', s.players.map((p) => p.heads).join('/'))
    weak += s.players[1].kills; strong += s.players[0].kills; assert.ok(s.players[0].kills > 5); assert.equal(s.players[0].deaths, s.players[1].kills)
  }
  assert.ok(strong >= 33, `强的一方三局只有 ${strong} 次击杀`)      // 单局起伏很大（16 局里最少 10 次），看三局合计
  assert.ok(weak >= 9, `弱的一方三局只有 ${weak} 次击杀`)
})
test('复活：3 秒自动，半秒后能提前按；无敌 1 秒，一开枪就结束，AI 也一样', () => {
  const { s, sim, a, b } = fresh(); let q = 0; const wait = (f) => { b.pos = [...world.spawns[0].x !== undefined ? [world.spawns[0].x, world.spawns[0].y, world.spawns[0].z] : b.pos]; b.alive = false; b.free = false; b.respawnT = MATCH.respawn; let t = 0; while (!b.alive && t < 400) { sim.step({ 1: { seq: ++q, buttons: 0, yaw: 0, pitch: 0 }, 2: { seq: q, buttons: f(t * DT), yaw: 0, pitch: 0 } }); t++ } return t * DT }
  const auto = wait(() => 0), early = wait((t) => (t > 1 && t < 1.1 ? BTN.FIRE : 0)), mash = wait((t) => (Math.floor(t * 20) & 1 ? BTN.FIRE : 0))
  assert.ok(Math.abs(auto - 3) < 0.05, `自动复活 ${auto}`); assert.ok(early > 1 && early < 1.1, `提前复活 ${early}`); assert.ok(mash >= MATCH.skip && mash < 0.75, `连点 ${mash}`)
  wait(() => 0); assert.equal(b.invuln, MATCH.invuln); let t = 0; while (b.invuln > 0 && t < 200) { sim.step({ 2: { seq: ++q, buttons: 0, yaw: 0, pitch: 0 } }); t++ } assert.ok(Math.abs(t * DT - 1) < 0.05, `无敌 ${t * DT}`)
  wait(() => 0); b.equipT = 0; run(sim, 3, () => ({ 2: { seq: ++q, buttons: 0, yaw: 0, pitch: 0 } })); run(sim, 6, () => ({ 2: { seq: ++q, buttons: BTN.FIRE, yaw: 0, pitch: 0 } })); assert.equal(b.invuln, 0); void s; void a
  const took = Array.from({ length: 12 }, (_, i) => { const st = createState(i + 1); st.phase = 'live'; const m = createSim(world, st); addPlayer(st, 1, 'A', true); addPlayer(st, 2, 'B', true); const bot = createBot(m, nav, 1, 'normal', i + 3), p = st.players[0]; m.spawn(p); m.step({ 1: bot.think() }); p.alive = false; p.free = false; p.respawnT = MATCH.respawn; let k = 0; while (!p.alive && k < 300) { m.step({ 1: bot.think() }); k++ } return k * DT })
  assert.ok(Math.min(...took) > 0.8 && Math.max(...took) < 3.1 && Math.max(...took) - Math.min(...took) > 0.8, `AI 复活太整齐 ${took.map((v) => v.toFixed(1))}`)
})
test('敌人水平逐级变强', () => {
  const fight = (x, y, seed) => {
    const s = createState(seed), sim = createSim(world, s); s.phase = 'live'; s.timeLeft = 1e9; addPlayer(s, 1, 'A', true); addPlayer(s, 2, 'B', true)
    const bots = [createBot(sim, nav, 1, x, seed), createBot(sim, nav, 2, y, seed + 5)]
    for (let i = 0; i < 200 * 64 && s.phase === 'live'; i++) tell(sim.step({ 1: bots[0].think(), 2: bots[1].think() }), sim.state, sim.world, bots)
    return s.players.map((p) => p.kills)
  }
  for (const [x, y, need] of [['easy', 'normal', 2], ['normal', 'hard', 2], ['hard', 'elite', 1.5]]) {
    const r = [3, 14, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49].map((k) => fight(x, y, k)).reduce((m, v) => [m[0] + v[0], m[1] + v[1]]); console.log(`   ${x} ${r[0]} : ${r[1]} ${y}`); assert.ok(r[1] >= r[0] * need, `${x} 对 ${y} 差距不够`)
  }
})
test('多人混战：四种水平、多种枪同场，不报错不出界', () => {
  const s = createState(5), sim = createSim(world, s), ids = Object.keys(WEAPONS), side = ids.filter((g) => WEAPONS[g].slot === 1), main = ids.filter((g) => !WEAPONS[g].slot); s.phase = 'live'; s.timeLeft = 1e9
  const lv = ['easy', 'normal', 'hard', 'elite', 'normal', 'hard', 'easy', 'elite', 'normal', 'hard'], bots = lv.map((l, i) => { const p = addPlayer(s, i + 1, 'P' + i, true); p.load = [main[i % main.length], side[i % 2]]; p.gun = p.load[i === 4 ? 1 : 0]; p.mag = WEAPONS[p.gun].mag; return createBot(sim, nav, i + 1, l, i) }), used = new Set()
  for (let i = 0; i < 90 * 64 && s.phase === 'live'; i++) {
    const ev = sim.step(Object.fromEntries(bots.map((b, k) => [k + 1, b.think()]))); tell(ev, sim.state, sim.world, bots); for (const e of ev) if (e.t === 'shot') used.add(e.gun)
    for (const p of s.players) if (p.alive) assert.ok(Math.abs(p.pos[0]) < world.size[0] / 2 && Math.abs(p.pos[2]) < world.size[1] / 2 && p.pos[1] > -0.01, `出界 ${p.pos}`)
  }
  console.log('   击杀', s.players.map((p) => p.kills).join(' '), '用过', used.size, '把枪'); assert.ok(s.players.reduce((a, p) => a + p.kills, 0) > 15)
})
for (const [id, map] of Object.entries(MAPS)) test(`地图 ${id}：出生点能站人、彼此连通、不被直视，满员混战不出界`, () => {
  const w = createWorld(map), v = createNav(w), eye = (p) => [p.x, p.y + 1.6, p.z]
  assert.ok(w.spawns.length >= Math.max(...map.enemies) + 1, '出生点不够')
  let seen = 0
  for (const a of w.spawns) {
    assert.ok(a.y > -0.01 && !w.blocked(a.x, a.z, a.y + 0.05, a.y + 1.8, 0.36), `出生点卡住 ${a.x},${a.z}`)
    for (const b of w.spawns) {
      if (a === b) continue
      const path = v.path([a.x, a.y, a.z], [b.x, b.y, b.z]), end = path.at(-1); assert.ok(end && Math.hypot(end[0] - b.x, end[2] - b.z) < 0.8, `走不到 ${a.x},${a.z} 到 ${b.x},${b.z}`)
      const o = eye(a), e = eye(b), d = Math.hypot(e[0] - o[0], e[1] - o[1], e[2] - o[2]); if (w.raycast(o, [(e[0] - o[0]) / d, (e[1] - o[1]) / d, (e[2] - o[2]) / d], d).t >= d - 0.01) seen++
    }
  }
  const pairs = w.spawns.length * (w.spawns.length - 1)
  const s = createState(9), sim = createSim(w, s), k = Math.max(...map.enemies) + 1, bots = []; s.phase = 'live'; s.timeLeft = 1e9
  for (let i = 0; i < k; i++) { addPlayer(s, i + 1, 'P' + i, true); bots.push(createBot(sim, v, i + 1, ['normal', 'hard', 'elite'][i % 3], i)) }
  const still = s.players.map(() => 0); let worst = 0, hops = 0
  for (let i = 0; i < 100 * 64 && s.phase === 'live'; i++) {
    const ev = sim.step(Object.fromEntries(bots.map((b, j) => [j + 1, b.think()]))); tell(ev, sim.state, sim.world, bots); for (const e of ev) if (e.t === 'climb' && s.players[e.id - 1].climb?.hop) hops++
    s.players.forEach((p, j) => { if (!p.alive) { still[j] = 0; return } assert.ok(Math.abs(p.pos[0]) < w.size[0] / 2 && Math.abs(p.pos[2]) < w.size[1] / 2 && p.pos[1] > -0.01, `出界 ${p.pos}`); still[j] = Math.hypot(p.vel[0], p.vel[2]) < 0.05 ? still[j] + 1 : 0; worst = Math.max(worst, still[j]) })
  }
  const kills = s.players.reduce((q, p) => q + p.kills, 0)
  console.log(`   ${k} 人 ${(s.tick / 64) | 0} 秒 击杀 ${kills}，出生点互相看得见 ${(seen / pairs * 100).toFixed(0)}%，最长站住不动 ${(worst / 64).toFixed(1)} 秒，翻栏杆翻窗 ${hops} 次`)
  assert.ok(seen / pairs < (w.size[0] > 40 ? 0.26 : 0.7), '出生点太暴露'); assert.ok(kills > k); assert.ok(worst < 64 * 12, '有人卡住')
})
test('老城的碰撞和画面对得上：海面没有空气墙，栏杆缝能过子弹，雨棚挡头，木屋顶翻得上去，二楼的拱窗和栏杆翻得出去', () => {
  const w = createWorld(MAPS.oldtown), ray = (o, d) => { const l = Math.hypot(...d); return w.raycast(o, d.map((v) => v / l), 90) }
  assert.equal(ray([0, 1.6, 18], [0.1, 0, 1]).n, null, '朝海里平射打在了空气上')
  assert.equal(ray([0.6, 1.6, 22.4], [0, -0.7, 1]).n, null, '海堤外面有看不见的地面')
  let gap = 0; for (let i = 0; i < 200; i++) if (ray([5 + i * 0.015, 0.5, 20], [0, 0, 1]).n === null) gap++
  assert.ok(gap > 80 && gap < 160, `栏杆空隙 ${gap / 200}`)
  assert.ok(w.blocked(5, 22.75, 0.4, 1.7, 0.2), '栏杆挡不住人')
  const act = (x, y, z, yaw, ticks, f) => { const s = createState(3); s.phase = 'live'; const sim = createSim(w, s), a = addPlayer(s, 1, 'A'); addPlayer(s, 2, 'B'); sim.spawn(a); a.equipT = 0; a.pos = [x, y, z]; a.vel = [0, 0, 0]; let top = y; for (let i = 0; i < ticks; i++) { sim.step({ 1: { seq: i + 1, buttons: f(i), yaw, pitch: 0 } }); top = Math.max(top, a.pos[1]) } return { p: a.pos, top } }
  assert.ok(act(-6.8, 0, 15.75, 0, 60, () => BTN.JUMP).top < 0.6, '在摊位里起跳，头穿过了雨棚')
  for (const [dx, dz, yaw] of [[0, 3.4, 0], [0, -3.4, Math.PI], [3.4, 0, Math.PI / 2], [-3.4, 0, -Math.PI / 2]]) assert.ok(act(-5.4 + dx, 0, 11.4 + dz, yaw, 110, (i) => BTN.FWD | (i % 40 < 20 ? BTN.JUMP : 0)).p[1] > 2.6, `翻不上木屋顶 ${dx},${dz}`)
  assert.ok(act(1.4, 0.5, -1, -Math.PI / 2, 90, () => BTN.FWD).p[1] < 0.2, '走不出喷泉')
  const hop = (i) => BTN.FWD | (i % 32 < 16 ? BTN.JUMP : 0)
  for (let z = -8.5; z < 13; z += 3) for (const o of [-0.4, 0, 0.4]) for (const t of [0, 0.35]) assert.ok(act(-12.6, 4.29, z + o, -Math.PI / 2 + t, 110, hop).p[0] > -10.6, `敞廊的栏杆翻不出去 ${z} ${o} ${t}`)
  for (const [x, y, z, yaw] of [[-16.6, 4.29, -5.5, Math.PI / 2], [-16.6, 4.29, 0.6, Math.PI / 2], [-16.6, 4.29, 9.5, Math.PI / 2], [15.4, 3.6, 3.5, Math.PI / 2], [15.4, 3.6, 0.5, Math.PI / 2]]) assert.ok(act(x, y, z, yaw, 110, hop).p[1] < y - 1, `窗洞翻不出去 ${x},${z}`)
  assert.ok(act(0, 0, 21.8, Math.PI, 200, hop).p[2] < 23, '翻进了海里')
})
test('港口：站在集装箱上走、跑、跳，头都不会穿进顶棚；从任何距离跳向边沿，身体都不会一下子闪开', () => {
  const w = createWorld(MAPS.harbor), roof = 5.02
  const act = (pos, yaw, n, f, each) => { const s = createState(3); s.phase = 'live'; const sim = createSim(w, s), a = addPlayer(s, 1, 'A'); addPlayer(s, 2, 'B'); sim.spawn(a); a.pos = [...pos]; a.vel = [0, 0, 0]; for (let i = 0; i < n; i++) { const q = [...a.pos], c = a.climb; sim.step({ 1: { seq: i + 1, buttons: f(i), yaw, pitch: 0 } }); each(a, q, c) } }
  for (let k = 0; k < 8; k++) for (const b of [0, BTN.SPRINT]) act([-8.68, 3.64, -19.7], k * Math.PI / 4, 160, (i) => (i > 20 ? BTN.FWD | b : 0) | (i % 40 < 6 ? BTN.JUMP : 0), (a) => { if (a.pos[1] > 3.3 && a.pos[2] > -22.9 && a.pos[2] < -16.4) assert.ok(a.pos[1] + eyeHeight(a) < roof, `头穿进了顶棚 ${a.pos}`) })
  for (let k = 0; k < 300; k++) { const q = w.spawns[k % w.spawns.length]; act([q.x, q.y, q.z], k * 0.83, 260, (i) => BTN.FWD | BTN.SPRINT | ((i * 7 + k * 13) % 61 < 9 ? BTN.JUMP : 0), (a, q, c) => { if (!c && !a.climb) assert.ok(Math.hypot(a.pos[0] - q[0], a.pos[2] - q[2]) < 0.25, `闪了一下 ${q} ${a.pos}`) }) }
})
test('翻过栏杆、窗台、矮墙之后，不管落在哪里都走得出来，也出不了地图', () => {
  for (const [id, map] of Object.entries(MAPS)) {
    const w = createWorld(map), v = createNav(w), s = createState(3), sim = createSim(w, s), a = addPlayer(s, 1, 'A'), b = addPlayer(s, 2, 'B'), fall = new Map(); s.phase = 'live'; s.timeLeft = 1e9; let over = 0
    const run = (pos, yaw) => { sim.spawn(a); a.equipT = 0; a.pos = [...pos]; a.vel = [0, 0, 0]; a.climb = null; b.pos = [0, -50, 0]; for (let i = 0; i < 170; i++) { for (const e of sim.step({ 1: { seq: s.tick + 1, buttons: i > 125 ? 0 : BTN.FWD | (i % 32 < 16 ? BTN.JUMP : 0), yaw, pitch: 0 } })) if (e.t === 'climb' && a.climb?.hop) over++; b.pos = [0, -50, 0]; b.vel = [0, 0, 0] } return [...a.pos] }
    const back = (p) => { const j = v.nearest(p[0], p[2], p[1]); return j >= 0 && Math.hypot(v.X(j) - p[0], v.Z(j) - p[2]) < 0.6 && Math.abs(v.h[j] - p[1]) < 0.5 }
    v.free.forEach((i, q) => { if (q % 7) return; const p = run([v.X(i), v.h[i], v.Z(i)], (q % 16) * Math.PI / 8); assert.ok(Math.abs(p[0]) < w.size[0] / 2 && Math.abs(p[2]) < w.size[1] / 2 && p[1] > -0.01, `${id} 出界 ${p}`); if (!back(p)) fall.set(p.map(Math.round).join(), p) })
    for (const p of fall.values()) { let ok = false; for (let k = 0; k < 16 && !ok; k++) ok = back(run(p, k * Math.PI / 8)); assert.ok(ok, `${id} 困在 ${p}`) }
    assert.ok(over > 10, `${id} 只翻过 ${over} 次`); console.log(`   ${id} 翻过 ${over} 次，落在路网外 ${fall.size} 处，都走得出来`)
  }
})
const dist = (a, b) => Math.hypot(a.pos[0] - b.pos[0], a.pos[2] - b.pos[2])
test('人挡人：走过去会停住，站着的人不会被推走；滑铲、跳到头上都穿不过去', () => {
  const E = -Math.PI / 2, go = (btn) => (i) => ({ 1: { seq: i + 1, buttons: btn, yaw: E, pitch: 0 }, 2: { seq: i + 1, buttons: 0, yaw: E, pitch: 0 } })
  for (const [name, btn, gap] of [['走', BTN.FWD, 2], ['跑', BTN.FWD | BTN.SPRINT, 4]]) {
    const { sim, a, b } = fresh(); place(a, -8, 3, E); place(b, -8 + gap, 3, E); let min = 9; run(sim, 128, (i) => { min = Math.min(min, dist(a, b)); return go(btn)(i) })
    assert.ok(min > 0.6, `${name}着穿过去了：${min.toFixed(2)} 米`); assert.ok(a.pos[0] < b.pos[0], '不能走到身后'); assert.ok(b.pos[0] - (-8 + gap) < 0.7, `站着的人被推走 ${(b.pos[0] + 8 - gap).toFixed(2)} 米`)
  }
  { const { sim, a, b } = fresh(); place(a, -8, 3, E); place(b, -3.5, 3.05, E); let feet = 9, slid = 0; run(sim, 150, (i) => { if (a.lie > 0.5) { slid++; feet = Math.min(feet, Math.hypot(a.pos[0] + 0.52 - b.pos[0], a.pos[2] - b.pos[2])) } return go(BTN.FWD | BTN.SPRINT | (i > 24 ? BTN.CROUCH : 0))(i) }); assert.ok(slid > 5 && feet > 0.4, `滑铲的腿穿过去了：${feet.toFixed(2)} 米`) }
  { const { sim, a, b } = fresh(); place(b, -5, 3, E); place(a, -4.9, 3, E); a.pos[1] = 2.6; a.ground = false; let low = 9; run(sim, 96, (i) => { if (dist(a, b) < 0.5) low = Math.min(low, a.pos[1]); return go(0)(i) }); assert.ok(low > 0.6 && a.ground && dist(a, b) > 0.6, `落在头上没有滑下来：${low.toFixed(2)} / ${dist(a, b).toFixed(2)}`) }
  { const { sim, a, b } = fresh(); place(a, -5, 3, E); place(b, -5, 3, E); run(sim, 40, go(0)); assert.ok(dist(a, b) > 0.6, '重合的人应该分开') }
})
test('AI 互相让路：两队人对着穿过 1.3 米宽的门，都能过去，不顶牛也不穿模', () => {
  const box = (x0, y0, x1, y1) => ({ c: [(x0 + x1) / 2, (y0 + y1) / 2, 1.5], h: [(x1 - x0) / 2, (y1 - y0) / 2, 1.5], mat: 'brick' })
  const room = { size: [20, 12], spawns: [[2, 6, 0], [18, 6, 0]], colliders: [{ c: [10, 6, -0.5], h: [10, 6, 0.5], mat: 'stone' }, box(9.8, 0, 10.2, 5.35), box(9.8, 6.65, 10.2, 12)] }
  const W = createWorld(room), N = createNav(W), s = createState(3), sim = createSim(W, s); s.phase = 'live'
  for (let i = 0; i < 8; i++) { const p = addPlayer(s, i + 1, 'P' + i), L = i < 4; sim.spawn(p); p.pos = [(L ? -1 : 1) * (4 + (i % 4) * 0.8), 0, (i % 2) - 0.5]; p.yaw = L ? -Math.PI / 2 : Math.PI / 2 }
  const paths = s.players.map((p) => N.path(p.pos, [-Math.sign(p.pos[0]) * 7, 0, -4 + (p.id % 4) * 2.4])), mem = s.players.map(() => ({})), done = new Set(); let min = 9, t = 0; assert.ok(paths.every((l) => l.length), '没有路')
  for (; t < 64 * 20 && done.size < 8; t++) {
    const cm = {}
    s.players.forEach((p, i) => {
      const path = paths[i]; if (path[0] && Math.hypot(path[0][0] - p.pos[0], path[0][2] - p.pos[2]) < 0.45) path.shift(); const n = path[0]; if (!n) { done.add(i); cm[p.id] = { seq: t + 1, buttons: 0, yaw: p.yaw, pitch: 0 }; return }
      const yaw = Math.atan2(-(n[0] - p.pos[0]), -(n[2] - p.pos[2])); cm[p.id] = { seq: t + 1, buttons: weave(p, s.players, path, BTN.FWD, yaw, W, mem[i]), yaw, pitch: 0 }
    })
    sim.step(cm); for (const a of s.players) for (const b of s.players) if (a.id < b.id) min = Math.min(min, dist(a, b))
  }
  console.log(`   8 人对穿用了 ${(t / 64).toFixed(1)} 秒，最近 ${min.toFixed(2)} 米`)
  assert.equal(done.size, 8, `${8 - done.size} 个人堵在门口`); assert.ok(min > 0.55, `穿模 ${min.toFixed(2)}`)
})
test('崩溃后接回对局：比分、时间、位置都在，对局能继续打完', () => {
  const setup = { name: 'A', enemies: ['B', 'C', 'D'], level: 'hard', load: ['kv7', 'r44'] }, idle = () => ({ seq: 1, buttons: 0, yaw: 0, pitch: 0 })
  const old = new LocalSession(); old.setMap(layout); old.start(setup)
  for (let i = 0; i < 64 * 40; i++) old.advance(DT, idle)
  old.me.kills = 12; const json = snapshot(old.state)
  const now = new LocalSession(); now.setMap(layout); now.start({ ...setup, load: ['nx4', 'p9'] }, restore(json))
  assert.equal(now.me, now.state.players[0]); assert.equal(now.me.kills, 12); assert.equal(now.state.timeLeft, old.state.timeLeft); assert.deepEqual(now.me.load, ['kv7', 'r44', 'knife'])
  now.state.players.forEach((p, i) => { assert.equal(p.kills, old.state.players[i].kills); assert.deepEqual(p.pos, old.state.players[i].pos) })
  let end = false; for (let i = 0; i < 64 * 500 && !end; i++) { now.advance(DT, idle); end = now.drain().some((e) => e.t === 'end') }
  assert.ok(end, '接回后对局没有结束'); assert.ok(now.state.players.slice(1).some((p) => p.kills > 0))
})
test('着色器里读阴影贴图只用 texture：在 Windows 上，顶点着色器用 textureLod 读会让 Chrome 的显卡进程退出', () => {
  const dir = new URL('../next/client/', import.meta.url)
  for (const f of fs.readdirSync(dir)) if (f.endsWith('.js')) {
    const src = fs.readFileSync(new URL(f, dir), 'utf8'), maps = [...src.matchAll(/sampler2DShadow\s+(\w+)/g)].map((m) => m[1])
    for (const m of new Set([...maps, 'nxSunMap', 'nxDynMap', 'nxDynMap2', 'nxSelfMap'])) assert.ok(!new RegExp(`textureLod\\w*\\(\\s*${m}\\b`).test(src), `${f} 用 textureLod 读 ${m}`)
  }
})
console.log(`\n${n} 项通过`)
