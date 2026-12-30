/* 单挑模式里一方（一个或两个人）的脑子，和 tactics.js 接口相同，单个 AI 怎么走、怎么开枪仍在 bot.js。
 * 每回合按手里的枪、水平和自己的脾气挑一条路，一站一站往前推，每一站架一会儿；没碰上人就换路或者往对面最可能在的地方找；
 * 时间快到了往中间靠，占领区一开就去抢：该进去的进去站着，队友在里面的就在外面架枪。只知道这一方看见、听见的事。 */
import { DT } from './constants.js'
import { WEAPONS } from './weapons.js'
import { rand } from './math.js'

const D2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2])
/* plan 会不会配合、会不会提前算计时间；eye 报点记多久；stay 每一站架多久；bold 一上来就往前冲的概率；early 占领区开之前几秒就往中间靠；late 占领区开了多久才反应过来 */
const SKILL = {
  easy: { plan: 0.35, eye: 3, stay: [0.3, 2.6], bold: 0.55, early: [-1, 3], late: [0.6, 3] }, normal: { plan: 0.65, eye: 4.5, stay: [0.8, 4], bold: 0.4, early: [1, 6], late: [0.3, 1.4] },
  hard: { plan: 0.9, eye: 6, stay: [0.9, 5], bold: 0.34, early: [4, 10], late: [0.1, 0.6] }, elite: { plan: 1, eye: 7, stay: [0.8, 5.5], bold: 0.32, early: [5, 12], late: [0, 0.3] },
}
/* 哪类枪爱走哪条路：短枪走近距离多、能贴脸的，长枪走直的 */
const TASTE = {
  shotgun: { mid: 2.4, dock: 1.4, south: 1, north: 0.7, back: 0.8 }, smg: { mid: 1.8, dock: 1.2, south: 1.2, north: 1, back: 0.9 }, rifle: { mid: 1, dock: 0.9, south: 1.2, north: 1.3, back: 0.8 },
  heavy: { mid: 0.8, dock: 0.8, south: 1.2, north: 1.4, back: 0.8 }, sniper: { mid: 0.35, dock: 0.9, south: 1.3, north: 1.7, back: 1 }, sidearm: { mid: 1.4, dock: 1.2, south: 1, north: 1, back: 1 },
}

export function createPair(sim, nav, layout, team, level = 'normal', seed = 5) {
  const { state, world } = sim, rd = state.rd, S = SKILL[level], r = { seed: seed * 7 + 3 }, R = (a, b) => a + rand(r) * (b - a), [sx, sz] = layout.size, D = layout.duel, heart = sim.rules.heart
  const at = ([x, y]) => { const n = nav.nearest(x - sx / 2, sz / 2 - y, 0); return [nav.X(n), nav.h[n], nav.Z(n)] }, lanes = Object.fromEntries(Object.entries(D.lanes).map(([k, l]) => [k, l.map(at)])), homes = { west: at(D.west[0]), east: at(D.east[0]) }
  const eye = (p, h = 1.55) => [p[0], p[1] + h, p[2]], sees = (a, b) => { const o = eye(a), d = eye(b, 1.2).map((v, i) => v - o[i]), l = Math.hypot(...d) || 1; return world.raycast(o, d.map((v) => v / l), l).t >= l - 0.15 }
  /* 占领区里能站的地方，和外面能看见它、又靠近掩体的地方 */
  const floor = nav.free.map((i) => [nav.X(i), nav.h[i], nav.Z(i)]), near = (l) => l.filter((q) => Math.abs(q[1] - heart[1]) < 0.4), inner = near(floor).filter((q) => Math.abs(q[0] - heart[0]) < D.zone[2] - 0.4 && Math.abs(q[2] - heart[2]) < D.zone[2] - 0.4), outer = near(floor).filter((q) => { const d = D2(q, heart); return d > 4 && d < 9 && sees(q, heart) })
  const cover = (q) => { let n = 0; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; if (world.raycast([q[0], q[1] + 1.1, q[2]], [Math.sin(a), 0, Math.cos(a)], 1.4).t < 1.4) n++ } return n }
  const pick = (l) => l[Math.floor(rand(r) * l.length)], best = (l, f, n = 10) => { let b = null, s = -1e9; for (let i = 0; i < n && l.length; i++) { const q = pick(l), v = f(q); if (v > s) { s = v; b = q } } return b }

  let round = 0, now = 0, N = 0, jobs = {}, intel = {}, tips = [], todo = [], said = {}, quiet = 0, zoneAt = 0, order = null
  const mood = {}, used = {}, talk = [], ears = {}
  const mates = () => state.players.filter((p) => p.team === team && p.alive), bots = () => mates().filter((p) => p.isBot), human = () => mates().find((p) => !p.isBot), foes = () => state.players.filter((p) => p.team !== team && p.alive)
  const known = (age = S.eye) => [...Object.values(intel), ...tips].filter((i) => now - i.t < age).sort((a, b) => b.t - a.t)
  const later = (t, f) => todo.push({ t: now + t, f }), say = (p, k, gap = 6) => { if (!p || rd.size < 2 || now < quiet || now - (said[k] ?? -99) < gap) return; said[k] = now; quiet = now + 1.1; talk.push({ id: p.id, k }) }, reply = (p, k) => { if (p?.alive && now >= quiet) { quiet = now + 0.9; talk.push({ id: p.id, k }) } }
  const set = (p, k, goal, more = {}) => { jobs[p.id] = { k, goal, look: null, ...more, key: (jobs[p.id]?.key || 0) + 1, born: now, here: 0 } }
  const west = () => rd.west === team, foeHome = () => (west() ? homes.east : homes.west), path = (k) => (west() ? lanes[k] : [...lanes[k]].reverse())

  /* 挑一条路：看枪，看脾气；刚走过的少走，队友走的那条也少走 */
  function choose(p, skip = []) {
    const t = TASTE[WEAPONS[p.load[0] || p.load[1]]?.cls] || TASTE.rifle, l = Object.keys(lanes).map((k) => [k, t[k] ** (0.3 + S.plan) * (skip.includes(k) ? 0.12 : 1) * (used[p.id] === k ? 0.45 : 1) * (0.55 + mood[p.id].way[k])])
    let x = rand(r) * l.reduce((a, q) => a + q[1], 0); for (const [k, v] of l) if ((x -= v) <= 0) return k; return l[0][0]
  }
  /* 往第 i 站走，到了朝下一站的方向架着 */
  function leg(p, lane, i, more = {}) {
    const l = path(lane), g = l[Math.min(i, l.length - 1)], a = R(0, 6.283), n = nav.nearest(g[0] + Math.cos(a) * R(0, 0.9), g[2] + Math.sin(a) * R(0, 0.9), g[1]), goal = n < 0 || !sees(g, [nav.X(n), nav.h[n], nav.Z(n)]) ? g : [nav.X(n), nav.h[n], nav.Z(n)]
    set(p, 'route', goal, { lane, i, look: l[i + 1] || foeHome(), run: true, stay: i ? R(...S.stay) * mood[p.id].calm : 0, ...more })
  }
  function start() {
    round = rd.n; jobs = {}; intel = {}; tips = []; todo = []; said = {}; order = rd.order[team] = null; zoneAt = 0; const taken = []
    for (const p of state.players) if (p.team === team && !mood[p.id]) mood[p.id] = { calm: R(0.6, 1.5), way: Object.fromEntries(Object.keys(lanes).map((k) => [k, rand(r)])) }
    for (const p of bots()) { const k = choose(p, rand(r) < S.plan ? taken : []); used[p.id] = k; taken.push(k); leg(p, k, 0, { bold: rand(r) < S.bold }); jobs[p.id].lag = R(0, 0.5) * (1.4 - S.plan) }
  }
  /* 这一站守够了、或者一直没动静：往前推；推到头了就去找人 */
  function push(p, j) {
    const l = path(j.lane), foe = known()[0], hurt = p.hp < 45, ahead = foes().length < mates().length
    if (foe && !hurt && rand(r) < (ahead ? 0.75 : 0.4)) return set(p, 'take', near1(foe.pos), { look: foe.pos, hunt: true, run: true, lane: j.lane, i: j.i })
    if (j.i < l.length - 2 && !(hurt && rand(r) < 0.6)) return leg(p, j.lane, j.i + 1, { bold: j.bold && rand(r) < 0.6 })
    if (rand(r) < 0.45) { const k = choose(p, [j.lane]), m = path(k), i = m.reduce((a, q, n) => (D2(q, p.pos) < D2(m[a], p.pos) ? n : a), 0); return leg(p, k, Math.min(Math.max(1, i), m.length - 2)) }
    set(p, 'take', near1(rand(r) < 0.6 ? foeHome() : pick(floor)), { look: foeHome(), hunt: true, run: rand(r) < 0.5, lane: j.lane, i: Math.min(j.i, l.length - 2) })
  }
  const near1 = (q) => { const n = nav.nearest(q[0] + R(-1.5, 1.5), q[2] + R(-1.5, 1.5), q[1]); return n < 0 ? [...q] : [nav.X(n), nav.h[n], nav.Z(n)] }
  /* 抢占领区。里面已经有队友，或者血比对面多、占着的不是对面，就在外面找地方架枪；别的情况都得进去 */
  function zone() {
    const z = rd.zone, men = bots(), inside = mates().filter((p) => sim.rules.inZone(p)), foe = z.by === 'both' || z.by === 1 - team || (z.team === 1 - team && z.k > 0)
    for (const p of men) {
      const j = jobs[p.id]; if (j.told && now - j.born < 5 && !foe) continue
      if (!mood[p.id].woke || mood[p.id].woke !== rd.n) { if (now - zoneAt < (mood[p.id].late ??= R(...S.late))) continue; mood[p.id].woke = rd.n; mood[p.id].late = undefined; mood[p.id].wait = rand(r) < S.plan * 0.45 ? R(1.5, 6) : 0 }
      const other = inside.some((q) => q !== p), out = !foe && (other || now - zoneAt < mood[p.id].wait) && z.t > 3.5
      if (out ? j.k !== 'post' : j.k !== 'zone') {
        const from = known(4)[0]?.pos || foeHome()
        if (out) { const g = best(outer, (q) => cover(q) * 0.5 - D2(q, p.pos) * 0.25 - (sees(from, q) ? 1 : 0), 14); set(p, 'post', g || heart, { look: eye(heart, 0), run: true }) } else { const g = best(inner, (q) => cover(q) * 0.6 - D2(q, p.pos) * 0.1 - (other ? 0 : sees(from, q) ? 1.5 : 0), 14); set(p, 'zone', g || heart, { look: from, run: true, stick: foe }); if (rand(r) < S.plan) say(p, 'go', 8) }
      } else if (j.k === 'zone' && j.stick !== foe) { j.stick = foe }
    }
  }
  function tick() {
    now += DT; N++; if (rd.n !== round && rd.n) start(); if (!round || N % 8) return
    for (const q of todo.filter((q) => now >= q.t)) { todo.splice(todo.indexOf(q), 1); q.f() }
    for (const id in intel) if (!state.players[id - 1]?.alive) delete intel[id]
    if (state.phase !== 'live') return
    if (rd.zone) { zoneAt ||= now; return zone() }
    for (const p of bots()) {
      const j = jobs[p.id]; if (!j) continue; if (j.k === 'follow') { if (!human()) push(p, { lane: choose(p), i: 0 }); continue }
      if (j.told && now - j.born < (j.until || 9)) continue
      // 时间快到了：会算计的人提前往中间靠，抢一个看得见占领区的位置
      if (!j.pre && state.timeLeft < (mood[p.id].early ??= R(...S.early))) { mood[p.id].early = undefined; const g = best(outer, (q) => cover(q) * 0.5 - D2(q, p.pos) * 0.3, 14); if (g && rand(r) < 0.4 + S.plan * 0.6) { set(p, 'post', g, { look: eye(heart, 0), run: true, pre: true }); continue } j.pre = true }
      if (j.pre) continue
      const l = D2(p.pos, j.goal); if (l < 1.2) j.here ||= now; if (j.here && now - j.here > (j.bold ? 0.15 : j.stay ?? R(0.5, 2)) || now - j.born > 16) push(p, j)
    }
  }
  function job(p) {
    const j = jobs[p.id]; if (!j) return null
    if (j.lag > 0) { if (state.phase === 'live') j.lag -= DT; return { ...j, wait: true } }
    if (j.k === 'follow') { const h = human(); if (h && (!j.at || D2(j.at, h.pos) > 2)) { j.at = [...h.pos]; j.goal = near1([h.pos[0] + Math.sin(h.yaw) * 2, h.pos[1], h.pos[2] + Math.cos(h.yaw) * 2]); j.yaw = h.yaw; j.key++ } }
    j.there = !!j.here && D2(p.pos, j.goal) < 1.5; return j
  }
  /* 听不听由他自己判断：正占着点、残血还叫他冲、占领区开着却叫他后撤，这种话水平越高越不照做；合理的话偶尔也会没听进去 */
  function agrees(p, k) {
    const z = rd.zone, hurt = p.hp < 40, alone = mates().length < 2, losing = z && (z.by === 1 - team || (z.team === 1 - team && z.k > 0)), mine = z && sim.rules.inZone(p), end = z || state.timeLeft < 8
    const silly = { follow: mine || losing, hold: losing, back: end, go: hurt && foes().length >= mates().length, help: mine && z.k > 0, wait: end || alone }[k]
    return rand(r) < (silly ? 0.45 * (1 - S.plan) + 0.04 : 0.8 + S.plan * 0.15)
  }
  /* 真人队友用圆盘喊的话 */
  function listen(h, k, spot) {
    const p = bots()[0]; if (!p || state.phase === 'after') return; const slow = R(0.4, 1.1) * (1.6 - S.plan * 0.6), go = (f) => { later(slow, () => { if (p.alive) f() }); later(slow + R(0.1, 0.5), () => reply(p, 'roger')) }
    if (k === 'enemy') { if (spot) tips = [{ pos: [...spot], t: now }]; return void (rand(r) < 0.5 && later(slow, () => reply(p, 'roger'))) }
    if (['follow', 'hold', 'back', 'go', 'help', 'wait'].includes(k) && !agrees(p, k)) return void (rand(r) < 0.75 && later(slow, () => reply(p, 'no')))
    order = rd.order[team] = ['follow', 'hold'].includes(k) ? { k, by: h.id } : null; const foe = known(6)[0]?.pos
    if (k === 'follow') return go(() => set(p, 'follow', [...h.pos], { run: true, told: true }))
    if (k === 'hold') return go(() => set(p, 'stay', near1(spot || h.pos), { look: foe || foeHome(), run: true, told: true, until: 14 }))
    if (k === 'back') return go(() => set(p, 'stay', near1(west() ? homes.west : homes.east), { look: heart, run: true, told: true, until: 8 }))
    if (k === 'go' || k === 'help') return go(() => set(p, 'take', near1(k === 'go' && spot || h.pos), { look: foe || foeHome(), hunt: true, run: true, told: true, until: 5 }))
    if (k === 'free') return go(() => { const j = jobs[p.id]; if (j) j.told = false; leg(p, choose(p), 1) })
    if (k === 'wait') return go(() => set(p, 'stay', [...p.pos], { look: foe || foeHome(), told: true, until: 5 }))
    if (k === 'nice' || k === 'thanks') later(slow, () => reply(p, k === 'thanks' ? 'np' : 'thanks'))
  }
  function event(e) {
    if (e.t === 'say') { const h = state.players[e.id - 1]; if (h?.team === team && !h.isBot) listen(h, e.k, e.at); return }
    if (e.t !== 'kill') return; const v = state.players[e.id - 1], k = state.players[e.by - 1]
    if (v?.team === team && k && k.team !== team) intel[k.id] = { pos: [...k.pos], t: now, said: now, fell: [...v.pos] }
  }
  function spot(p, q) { const o = intel[q.id]; intel[q.id] = { pos: [...q.pos], t: now, by: p.id, said: o && !o.soft && now - o.t < 6 ? o.said : now }; if ((!o || now - o.t > 6) && p.isBot) say(p, 'one', 7) }
  const echo = (p, c) => { const q = intel[c.who]; if (!q || now - q.t > 2) intel[c.who] = { ...q, pos: [...c.pos], t: now, soft: true, by: p.id, said: rand(r) < S.plan * 0.6 ? now : q?.said } }
  const seen = (age) => Object.entries(intel).filter(([, i]) => now - i.t < age).map(([id, i]) => ({ id: +id, pos: i.pos, age: now - i.t }))
  const news = (p, f) => { for (const id in intel) { const i = intel[id]; if (i.said && now - i.said < 2 && i.by !== p.id && ears[p.id + ':' + id] !== i.said) { ears[p.id + ':' + id] = i.said; f({ id: +id, pos: i.pos, fell: i.fell }) } } }
  /* 地上的枪：大家的枪都一样，手里的快没子弹了才去捡，挑近的、还有子弹的 */
  const total = (p, k) => (p.load[k] ? (k === p.cur ? p.mag : p.mags[k]) + (p.spare?.[k] ?? 99) : 0)
  function worth(p, g) { const w = WEAPONS[g.gun], n = g.mag + (g.spare ?? 0); return p.load[w.slot] && total(p, w.slot) > w.mag * 0.4 || n <= total(p, w.slot) || (w.slot && total(p, 0) > 0) ? 0 : n / w.mag }
  function loot(p, skip) {
    if (state.phase !== 'live' || (rd.zone && sim.rules.inZone(p))) return null; let best = null, bs = 12
    for (const g of rd.drops) { const d = D2(g.pos, p.pos); if (d < bs && g.wait <= 0 && !g.off && !skip?.(g) && Math.abs(g.pos[1] - p.pos[1]) < 2.5 && worth(p, g) && !sim.rules.wanted(p, g)) { bs = d; best = g } }
    return best
  }
  const none = () => null
  return { tick, job, chase: (p, to) => !rd.zone || D2(to, heart) < 7, loot, worth, seen, news, echo, spot, event, shop: none, gift: none, wish: none, talk, get plan() { return { jobs, intel } }, skill: S }
}
