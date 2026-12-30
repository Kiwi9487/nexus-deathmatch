/* 一队 AI 的脑子：定打法、分路线、等人、进点、装包、守包、回防、拆包，还有买枪和报点。
 * 只知道这一队看见和听见的事；单个 AI 怎么走路、怎么开枪仍然在 bot.js。
 * bot 每个 tick 问一次 job(p)，得到「去哪、朝哪看、到了做什么」。 */
import { DT } from './constants.js'
import { FULL, KEEP, suggest } from './economy.js'
import { ARMOR, PRICE, RULES, isAtk } from './rounds.js'
import { WEAPONS, ammoOf } from './weapons.js'
import { clamp, rand } from './math.js'

const D2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]), dist = (a, b) => D2(a, b) + Math.abs(a[1] - b[1]) * 2
/* 各档水平：plan 会不会配合（等人、分两路、回防），eye 报点记多久，save 会不会保枪，over 听到一点动静就一窝蜂跑过去的概率，slow 听到呼叫到动身的秒数 */
const SKILL = { easy: { plan: 0.4, eye: 3, save: 0, over: 0.4, slow: 2.4 }, normal: { plan: 0.75, eye: 4.5, save: 0.5, over: 0.2, slow: 1.5 }, hard: { plan: 0.92, eye: 6, save: 0.9, over: 0.05, slow: 0.8 }, elite: { plan: 1, eye: 8, save: 1, over: 0, slow: 0.4 } }

export function createTeam(sim, nav, layout, team, level = 'normal', seed = 5) {
  const { state, world } = sim, rd = state.rd, tac = layout.tac, S = SKILL[level], r = { seed }, R = (a, b) => a + rand(r) * (b - a), pick = (l) => l[Math.floor(rand(r) * l.length)], [sx, sz] = layout.size
  const W = (p) => [p[0] - sx / 2, p[2] ?? layout.floorAt(p[0], p[1]), sz / 2 - p[1]], shuffle = (l) => { l = [...l]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rand(r) * (i + 1)); [l[i], l[j]] = [l[j], l[i]] } return l }
  const sees = (a, b, ha = 1.55, hb = 1.2) => { const o = [a[0], a[1] + ha, a[2]], d = [b[0] - o[0], b[1] + hb - o[1], b[2] - o[2]], l = Math.hypot(...d) || 1; return world.raycast(o, d.map((v) => v / l), l).t >= l - 0.15 }
  /* 守着 spot，敌人从 from 过来：沿他的路线找第一个能看见的地方，枪口就架在那里 */
  const angle = (spot, from) => { let a = null; for (const q of [from, ...nav.path(from, spot)]) { if (a) { const n = Math.max(1, Math.ceil(D2(a, q) / 1.5)); for (let i = 1; i <= n; i++) { const m = a.map((v, k) => v + (q[k] - v) * i / n); if (D2(m, spot) > 2.5 && sees(spot, m)) return m } } else if (sees(spot, q)) return q; a = q } return from }
  const routes = Object.fromEntries(Object.entries(tac.routes).map(([k, v]) => [k, { site: v.site, via: v.via.map(W), wait: v.wait.map(W), in: v.in.map(W) }]))
  const LANES = { A: [], B: [] }; for (const k in tac.routes) LANES[tac.routes[k].site].push(k)      // 每个点有哪几条进攻路线，照地图写的分
  /* 侧路和中路：出门以后和别人不同路的那条是侧路，几条线共用同一个口子的算中路。打法按这个分人，不会人人都挤中路 */
  const SIDEWAY = {}, CENTER = {}; for (const s of ['A', 'B']) { const lone = (k) => Math.min(...Object.keys(tac.routes).filter((q) => tac.routes[q].site !== s).map((q) => D2(routes[k].via[0], routes[q].via[0]))), l = [...LANES[s]].sort((a, b) => lone(b) - lone(a)); SIDEWAY[s] = l.slice(0, 1); CENTER[s] = l.slice(1) }
  const holds = Object.fromEntries(Object.entries(tac.hold).map(([k, l]) => [k, l.map((h) => { const p = W(h.p), f = W(h.look); return { p, from: f, look: angle(p, f) } })]))
  const posts = Object.fromEntries(Object.entries(tac.post).map(([k, l]) => [k, l.map((h) => ({ p: W(h.p), from: W(h.look) }))])), plants = Object.fromEntries(Object.entries(tac.plant).map(([k, l]) => [k, l.map(W)])), back = Object.fromEntries(Object.entries(tac.retake).map(([k, l]) => [k, l.map(W)]))
  const heart = Object.fromEntries(Object.entries(layout.sites).map(([k, [a, b, c, d]]) => [k, W([(a + c) / 2, (b + d) / 2])])), other = (s) => (s === 'A' ? 'B' : 'A'), zoneOf = (p) => { const x = p[0] + sx / 2, y = sz / 2 - p[2]; let best = null; for (const z of layout.zones) if (x >= z.r[0] - 0.6 && x <= z.r[2] + 0.6 && y >= z.r[1] - 0.6 && y <= z.r[3] + 0.6 && (!best || Math.abs(z.z - p[1]) < Math.abs(best.z - p[1]))) best = z; return best?.id }

  /* 往前压的位置：架住对面过来的那条路 */
  const fronts = Object.fromEntries(['A', 'B'].map((k) => [k, posts[k].filter((q) => !sim.rules.siteAt(q.p)).slice(0, 2).map((q) => { const l = Object.values(routes).filter((v) => v.site === k).sort((a, b) => dist(a.wait[0], q.p) - dist(b.wait[0], q.p))[0]; return { p: q.p, look: angle(q.p, l.via.at(-2) || l.via.at(-1)) } })]))
  fronts.mid = holds.mid.slice(-1)
  /* 点里要清的角落 */
  const clear = Object.fromEntries(['A', 'B'].map((k) => [k, [...Object.values(routes).filter((v) => v.site === k).flatMap((v) => v.in), ...holds[k].map((h) => h.p)]]))

  let round = 0, N = 0, now = 0, site = 'A', style = 'default', stage = 'go', since = 0, jobs = {}, intel = {}, wins = { A: 1, B: 1 }, quiet = 0, said = {}, seenBomb = null, noisy = 0, planAt = 0, decided = false, lost = 0, won = null, setup = '', calls = {}, porter = 0, porterAt = 0, begged = {}
  const mood = {}, fav = {}
  let todo = [], tips = [], heard = {}, hush = false, thrift = 0, mind = {}
  const talk = []
  const mates = () => state.players.filter((p) => p.team === team && p.alive), bots = () => mates().filter((p) => p.isBot), foes = () => state.players.filter((p) => p.team !== team && p.alive)
  const say = (p, k, v = {}, gap = 6) => { if (!p || now < quiet || now - (said[k + (v.at || '')] ?? -99) < gap) return; said[k + (v.at || '')] = now; quiet = now + 1.1; talk.push({ id: p.id, k, ...v }) }
  const known = (age = S.eye) => [...Object.values(intel), ...tips].filter((i) => now - i.t < age)
  /* 没有被真人叫走的 AI */
  const loose = () => bots().filter((p) => !jobs[p.id]?.told), told = (k) => bots().filter((p) => jobs[p.id]?.told && (!k || jobs[p.id].k === k))
  const set = (p, k, goal, more = {}) => { const o = jobs[p.id]; jobs[p.id] = { k, goal, ...more, key: (o?.key || 0) + 1 } }
  const go = (s) => { stage = s; since = now }

  /* ---------- 开局安排 ---------- */
  function start() {
    round = rd.n; porter = 0; porterAt = now + R(2, 9); begged = {}; jobs = {}; intel = {}; said = {}; quiet = 0; seenBomb = null; todo = []; tips = []; hush = false; thrift = 0; noisy = 0; lost = 0; won = null; calls = {}; decided = false; go('go')
    for (const p of state.players) if (p.team === team && !mood[p.id]) mood[p.id] = { nerve: rand(r), lone: rand(r) }      // 每个人有自己的脾气，一整局不变
    site = rand(r) < clamp(wins.A / (wins.A + wins.B), 0.38, 0.62) ? 'A' : 'B'
    isAtk(state, { team }) ? attack() : defend()
  }
  /* 按权重抽一个，上回合用过的少抽到 */
  const draw = (table, prev) => { const l = Object.entries(table).map(([k, v]) => [k, k === prev ? v * 0.25 : v]); let x = rand(r) * l.reduce((a, q) => a + q[1], 0); for (const [k, v] of l) if ((x -= v) <= 0) return k; return l[0][0] }
  /* 进攻的几种打法。每项是 [走哪条线, 任务]：main 主攻，fake 佯攻，lurk 单摸，info 先占地盘再定打哪边。
   * 线路：S 主攻点的侧路，M 从中路去主攻点，T 从中路去主攻点的另一条，O 另一个点的侧路，N 从中路去另一个点。写在前面的先分人
   * d212 两边各两人、中路一人的标准开局；d131 中路为主；d311 重兵压一侧控图；wrap 侧路中路夹击；pick 小队找机会先杀一个再打 */
  const PLAYS = {
    d212: [['S', 'info'], ['O', 'info'], ['M', 'info'], ['S', 'info'], ['O', 'info']],
    d131: [['M', 'info'], ['S', 'info'], ['O', 'info'], ['N', 'info'], ['T', 'info']],
    d311: [['S', 'info'], ['S', 'info'], ['M', 'info'], ['O', 'info'], ['S', 'info']],
    wrap: [['S', 'main'], ['M', 'main'], ['S', 'main'], ['O', 'lurk'], ['T', 'main']],
    flank: [['S', 'main'], ['S', 'main'], ['S', 'main'], ['N', 'lurk'], ['S', 'main']],
    center: [['M', 'main'], ['T', 'main'], ['M', 'main'], ['O', 'lurk'], ['T', 'main']],
    fake: [['S', 'main'], ['O', 'fake'], ['M', 'main'], ['N', 'fake'], ['S', 'main']],
    rush: [['S', 'main'], ['S', 'main'], ['S', 'main'], ['S', 'main'], ['M', 'lurk']],
    burst: [['M', 'main'], ['M', 'main'], ['T', 'main'], ['T', 'main'], ['S', 'lurk']],
    loose: [['S', 'info'], ['O', 'info'], ['M', 'info'], ['N', 'info'], ['O', 'info']],
  }
  const QUICK = ['rush', 'burst'], ROAM = ['d212', 'd131', 'd311', 'loose'], hurtAt = {}      // hurtAt：前几回合在哪条线上开局就倒人，下回合少走
  function attack() {
    const men = bots(); if (rd.bomb.st === 'loose' && rd.bomb.fresh && !porter && men.length && !human()) porter = pick(men).id      // 全是 AI 的队伍自己定谁带包；有真人就等真人
    const bag = rd.bomb.st === 'held' ? rd.bomb.id : porter, poor = ['eco', 'half'].includes(rd.kind?.[team]), forced = ['A', 'B'].includes(rd.order[team]?.k)
    style = rand(r) > S.plan ? draw({ loose: 3, rush: 2.5, burst: 1.5, d212: 2 }, style) : draw(forced ? { wrap: 4, flank: 2.5, center: 1.5, rush: 1.5 } : poor ? { rush: 2, burst: 2, flank: 2.5, d212: 2, wrap: 1.5 } : { d212: 4.5, d311: 2.5, d131: 1.6, wrap: 2.6, flank: 1.6, center: 1.1, fake: 2.2, rush: 1, burst: 0.7 }, style)
    const o = other(site), cool = (l) => [...shuffle(l)].sort((a, b) => (hurtAt[a] || 0) - (hurtAt[b] || 0)), [M, T] = cool(CENTER[site]), lanes = { S: SIDEWAY[site][0], M, T: T || M, O: SIDEWAY[o][0], N: cool(CENTER[o])[0] }
    for (const k in hurtAt) hurtAt[k] *= 0.6
    // 爱单走的人去单摸；带包的人跟着主攻，不走最前面
    const order = shuffle(men).sort((a, b) => (bag === a.id ? 1 : 0) - (bag === b.id ? 1 : 0)), slots = PLAYS[style].slice(0, Math.max(order.length, 1)), used = {}
    const solo = slots.findIndex((q) => q[1] === 'lurk'); if (solo >= 0) { const k = order.reduce((a, p, i) => (bag !== p.id && mood[p.id].lone > mood[order[a].id].lone ? i : a), 0), p = order.splice(k, 1)[0]; order.splice(Math.min(solo, order.length), 0, p) }
    const c = order.findIndex((p) => p.id === bag); if (c >= 0 && slots[c] && ['lurk', 'fake'].includes(slots[c][1])) { const m = slots.findLastIndex((q) => q[1] === 'main'); if (m >= 0) [slots[c], slots[m]] = [slots[m], slots[c]] }
    order.forEach((p, i) => { const [l, part] = slots[i], name = lanes[l], n = used[name] = (used[name] ?? -1) + 1; route(p, name, n, part) })
    planAt = { rush: 0, burst: R(0, 4), wrap: R(12, 34), flank: R(8, 26), center: R(10, 28), fake: R(16, 30), d212: R(24, 52), d131: R(22, 46), d311: R(18, 44), loose: R(14, 34) }[style]
  }
  /* n 是这条路上的第几个人：后面的人隔开几步再走；via 每次都偏一点，路上可能停下来架一会儿 */
  function route(p, name, n, part = 'main', soon = false) {
    const q = routes[name], fast = QUICK.includes(style) && part === 'main', m = mood[p.id]
    set(p, 'route', q.wait[(n + (p.id % 2)) % q.wait.length], { name, i: n, part, via: q.via.map((v) => sway(v, 2)), lag: fast ? n * R(0.3, 0.8) : (soon ? 0 : R(0, 2.4)) + n * R(1.1, 2.6), stop: fast ? 0 : R(0.1, 0.55) + (part === 'lurk' ? 0.3 : 0) - m.nerve * 0.2, look: q.in[n % q.in.length], run: fast || part !== 'lurk', sneak: part === 'lurk' })
  }
  const sway = (v, l) => { for (let i = 0; i < 4; i++) { const n = nav.nearest(v[0] + R(-l, l), v[2] + R(-l, l), v[1]); if (n < 0) continue; const q = [nav.X(n), nav.h[n], nav.Z(n)]; if (Math.abs(q[1] - v[1]) < 0.7 && sees(v, q, 1.2, 1.2)) return q } return v }
  function defend() {
    const men = shuffle(bots())
    setup = draw({ '2-1-2': 4, '1-2-2': 2.4, '2-2-1': 2.4, '3-0-2': 1.2, '2-0-3': 1.2, '1-1-3': 0.9, '3-1-1': 0.9 }, setup)
    const plan = { A: ['A', 'A', 'mid', 'B', 'A'], B: ['B', 'B', 'mid', 'A', 'B'], '2-1-2': ['A', 'B', 'mid', 'B', 'A'], '1-2-2': ['A', 'B', 'mid', 'mid', 'B'], '2-2-1': ['B', 'A', 'mid', 'mid', 'A'], '3-0-2': ['A', 'B', 'A', 'B', 'A'], '2-0-3': ['B', 'A', 'B', 'A', 'B'], '1-1-3': ['B', 'A', 'B', 'mid', 'B'], '3-1-1': ['A', 'B', 'A', 'mid', 'A'] }[setup]
    const used = {}, pool = Object.fromEntries(Object.entries(holds).map(([k, l]) => [k, shuffle(l)])), front = Object.fromEntries(Object.entries(fronts).map(([k, l]) => [k, shuffle(l)])); let bold = 0
    men.forEach((p, i) => {
      const s = plan[i], h = pool[s][used[s] = (used[s] ?? -1) + 1] || pool[s][0], out = front[s]?.length && bold < 2 && rand(r) < S.plan * (0.12 + mood[p.id].nerve * 0.38)
      if (out) { const f = front[s].pop(); bold++; set(p, 'hold', f.p, { look: f.look, site: s, run: true, until: R(7, 24), front: true, lag: R(0, 1.5) }) }      // 胆子大的先往前压，抢个信息再退回来
      else set(p, 'hold', h.p, { look: h.look, site: s, run: true, until: R(12, 38), lag: R(0, 2.2) })
    })
  }

  /* ---------- 每 1/8 秒想一次 ---------- */
  function tick() {
    now += DT; N++
    if (rd.n !== round && rd.n) start()
    if (!round || N % 8) return
    for (const q of todo.filter((q) => now >= q.t)) { todo.splice(todo.indexOf(q), 1); q.f() }
    if (told().length === 0 && ['follow', 'hold'].includes(rd.order[team]?.k) && !todo.length) rd.order[team] = null
    if (state.phase === 'after') return
    for (const id in intel) if (!state.players.find((p) => p.id === +id)?.alive) delete intel[id]
    if (isAtk(state, { team })) bagging()
    if (state.phase !== 'live') return
    if (rd.bomb.st === 'live') return isAtk(state, { team }) ? guard() : retake()
    isAtk(state, { team }) ? push() : watch()
  }
  /* ---------- 炸弹归谁拿 ---------- */
  const human = () => mates().find((p) => !p.isBot), closest = (at) => [...bots()].sort((a, b) => dist(a.pos, at) - dist(b.pos, at))[0]
  /* 开局的包先留给真人：他走远了、开打好一会儿还没拿，或者他说「你们拿」，AI 才去拿。路上掉的包，真人就在旁边也先让给他 */
  function leaveIt() {
    const h = human(), B = rd.bomb; if (!h || rd.bag[team]?.k === 'ai') return false
    return B.fresh ? state.phase === 'buy' || (state.timeLeft > RULES.round - 9 && D2(h.pos, B.pos) < 11) : D2(h.pos, B.pos) < 5
  }
  function bagging() {
    const B = rd.bomb, q = rd.bag[team], h = human()
    if (q?.k === 'ai' && B.st === 'held') rd.bag[team] = null
    if (q?.k === 'ai' && B.st === 'loose' && state.phase === 'buy' && !porter) { porter = closest(B.pos)?.id || 0; porterAt = now + R(0.4, 1.2); say(state.players.find((p) => p.id === porter), 'grab', {}, 0) }
    if (q?.k === 'me') {                                                      // 真人要包：带包的 AI 走过去丢给他
      const c = bots().find((p) => p.id === B.id && B.st === 'held')
      if (!c || !h) { rd.bag[team] = null; for (const p of bots()) if (jobs[p.id]?.k === 'bring') state.phase === 'live' && stage === 'hit' ? into(p, site) : join(p, {}) } else if (jobs[c.id]?.k !== 'bring') { set(c, 'bring', h.pos, { who: h.id, run: true, lag: 0 }); say(c, 'roger', {}, 0) }
    }
  }
  /* ---------- 买枪阶段站哪 ---------- */
  const inside = (p) => sim.rules.inside(team, p[0], p[2]), spotted = []
  /* 顺着要走的路，走到自己区域的边上为止；防守的人能直接站到要守的地方 */
  function ready(p, j) {
    const at = [...p.pos], to = j.via?.[0] || j.goal; let end = at, a = at, back = R(0.6, 4.5) * (1 - mood[p.id].nerve * 0.6); const trail = [at]
    out: for (const q of nav.path(at, to)) { const n = Math.max(1, Math.ceil(D2(a, q) / 0.5)); for (let i = 1; i <= n; i++) { const m = a.map((v, k) => v + (q[k] - v) * i / n); if (!inside(m)) break out; trail.push(m) } a = q }
    if (inside(to) && D2(trail.at(-1), to) < 1.5) end = to
    else { for (let i = trail.length - 1; i >= 0; i--) { if ((back -= 0.5) > 0 && i) continue; end = trail[i]; break } }
    const free = (q) => inside(q) && !spotted.some((s) => s.id !== p.id && s.n === round && D2(s.at, q) < 1.1)
    if (end !== to || !free(end)) for (let i = 0; i < 14; i++) { const l = 0.5 + i * 0.2, n = nav.nearest(end[0] + R(-l, l), end[2] + R(-l, l), end[1]); if (n < 0) continue; const q = [nav.X(n), nav.h[n], nav.Z(n)]; if (Math.abs(q[1] - end[1]) < 0.7 && free(q)) { end = q; break } }
    spotted.push({ id: p.id, n: round, at: end }); if (spotted.length > 30) spotted.shift()
    const steps = [], T = state.phaseT; if (rand(r) < 0.6) for (let i = 0; i < 6; i++) { const n = nav.nearest(at[0] + R(-5, 5), at[2] + R(-5, 5), at[1]); if (n < 0) continue; const q = [nav.X(n), nav.h[n], nav.Z(n)]; if (inside(q) && Math.abs(q[1] - at[1]) < 0.7 && D2(q, at) > 1.5) { steps.push({ at: q, t: now + R(1, 6) }); break } }      // 有的人先在附近溜达两步
    steps.push({ at: end, t: now + R(steps.length ? 6 : 1.5, Math.max(8, T * 0.55)) }); return { steps, from: at, to, run: rand(r) < 0.6 }
  }
  /* ---------- 听懂真人的快捷消息 ---------- */
  const later = (t, f) => todo.push({ t: now + t, f }), reply = (p, k, v = {}) => p?.alive && talk.push({ id: p.id, k, ...v })
  const busy = (p) => p.use || p.sinceShot < 1.6 || (p.hp < 35 && state.phase === 'live') || known(1.4).some((i) => D2(i.pos, p.pos) < 26 && sees(p.pos, i.pos)) || ['plant', 'defuse'].includes(jobs[p.id]?.k)
  /* 收到以后自己安排：近的先答应，正忙的答应不了；每个人隔的时间不一样，一般只有一两个人出声 */
  function call(h, men, act, { most = 5, talkers = rand(r) < 0.45 ? 2 : 1, skip = false } = {}) {
    let said = 0, n = 0; const list = [...men].sort((a, b) => dist(a.pos, h.pos) - dist(b.pos, h.pos))
    for (const p of list) {
      if (n >= most) break; const t = R(0.5, 1.1) + said * R(0.5, 0.9) + S.slow * R(0, 0.35)
      if (busy(p) || rand(r) > 0.82 + S.plan * 0.18) { if (busy(p) && said < talkers && n === 0 && !skip && rand(r) < 0.7) { said++; later(t, () => reply(p, 'no')) } continue }
      const i = n++; if (said < talkers && !skip) { said++; later(t, () => reply(p, 'roger')) } later(t + R(0.1, 0.6), () => p.alive && act(p, i))
    }
    if (!n && !said && !skip && list[0]) later(R(0.8, 1.6), () => reply(list[0], 'no')); return n
  }
  const order = (h, k) => { rd.order[team] = k ? { k, by: h.id } : null }
  /* 不再听指挥，回到全队的安排里 */
  function release(p) {
    delete jobs[p.id]
    if (state.phase === 'buy') { isAtk(state, { team }) ? route(p, pick(LANES[site]), 0) : set(p, 'hold', ...post(p, pick(['A', 'B']))) } else if (rd.bomb.st === 'live') isAtk(state, { team }) ? set(p, 'post', near(rd.bomb.pos, p.id), { look: pick(back[site]), run: true }) : set(p, 'take', near(rd.bomb.pos, p.id), { look: rd.bomb.pos, hunt: true, run: true, site })
    else if (isAtk(state, { team })) stage === 'hit' ? into(p, site) : join(p, {}); else set(p, 'hold', ...post(p, D2(p.pos, heart.A) < D2(p.pos, heart.B) ? 'A' : 'B'))
  }
  const post = (p, s) => { const taken = bots().map((m) => jobs[m.id]?.goal), l = holds[s].filter((h) => !taken.includes(h.p)), h = [...(l.length ? l : holds[s])].sort((a, b) => dist(a.p, p.pos) - dist(b.p, p.pos))[0]; return [h.p, { look: h.look, site: s, run: true, until: R(18, 40) }] }
  function listen(h, k, at) {
    const men = bots(), atk = isAtk(state, { team }), buying = state.phase === 'buy', again = now - (heard[k] ?? -99) < 7; heard[k] = now
    if (state.phase === 'after' && !['nice', 'thanks', 'sorry'].includes(k)) return
    const skip = again && rand(r) < 0.8, spotAt = at && nav.nearest(at[0], at[2], at[1]) >= 0 ? near(at, 0) : null, few = (n) => men.filter((p) => !jobs[p.id]?.told || jobs[p.id].k !== 'follow').slice(0, n)
    if (k === 'a' || k === 'b') {
      const s = k.toUpperCase(); order(h, s); if (rd.bomb.st === 'live') return call(h, men, () => {}, { skip })
      site = s; if (atk) { decided = true; if (buying) return call(h, men, (p, i) => { route(p, LANES[s][i % LANES[s].length], Math.floor(i / LANES[s].length)) }, { skip }); go('go'); planAt = R(6, 13); const used = {}; return call(h, men, (p) => join(p, used), { skip }) }
      return call(h, men, (p) => { if (jobs[p.id]?.site !== s) set(p, 'hold', ...post(p, s)) }, { most: Math.max(1, men.length - 1), skip })
    }
    if (k === 'go') {
      order(h, null); for (const p of told()) release(p)
      if (atk && rd.bomb.st !== 'live') { decided = true; const s = sim.rules.siteAt(h.pos) || (D2(h.pos, heart.A) < D2(h.pos, heart.B) ? 'A' : 'B'); if (Math.min(D2(h.pos, heart.A), D2(h.pos, heart.B)) < 32) site = s; return call(h, men, (p) => { if (stage !== 'hit') { go('hit'); lost = 0 } into(p, site, R(0, 0.8)) }, { skip }) }
      if (rd.bomb.st === 'live' && !atk) { go('take'); return call(h, men, (p, i) => set(p, 'take', near(rd.bomb.pos, i), { look: rd.bomb.pos, hunt: true, run: true, site }), { skip }) }
      return call(h, men, (p, i) => { const to = spotAt || near(h.pos, i); set(p, 'take', to, { look: at || to, hunt: true, run: true, site: jobs[p.id]?.site }) }, { most: 2, skip })
    }
    if (k === 'follow') { order(h, 'follow'); return call(h, men, (p, i) => set(p, 'follow', h.pos, { who: h.id, i, run: true, told: true }), { most: buying || again || men.length < 4 ? 5 : 3, skip }) }
    if (k === 'hold') { order(h, 'hold'); const c = spotAt || [...h.pos]; return call(h, men, (p, i) => { const g = near(c, i), foe = known(20).sort((a, b) => D2(a.pos, g) - D2(b.pos, g))[0], from = foe?.pos || (atk ? pick(back[D2(g, heart.A) < D2(g, heart.B) ? 'A' : 'B']) : W(layout.teams.atk[0])); set(p, 'stay', g, { look: angle(g, from), run: true, told: true, site: D2(g, heart.A) < D2(g, heart.B) ? 'A' : 'B' }) }, { most: again ? 4 : 2, skip }) }
    if (k === 'back') {
      order(h, null); if (atk && rd.bomb.st !== 'live') { go('go'); decided = true; planAt = R(7, 13); lost = 0 }
      return call(h, men.filter((p) => D2(p.pos, h.pos) < 40), (p, i) => { if (atk && rd.bomb.st !== 'live') { delete jobs[p.id]; join(p, {}); jobs[p.id].run = true } else flank(p, D2(p.pos, heart.A) < D2(p.pos, heart.B) ? 'A' : 'B', i) }, { skip })
    }
    if (k === 'wait') return call(h, men.filter((p) => D2(p.pos, h.pos) < 45), (p) => { const j = jobs[p.id]; if (j) { j.dwell = R(4, 7); j.eyes = j.look || null } if (stage === 'go') planAt += 2 }, { skip })
    if (k === 'help') {
      const to = [...h.pos], foe = known(6).sort((a, b) => D2(a.pos, to) - D2(b.pos, to))[0]; order(h, null)
      return call(h, few(9), (p, i) => { const was = jobs[p.id]; set(p, 'take', near(to, i), { look: foe?.pos || at || to, hunt: true, run: true, site: was?.site }) }, { most: men.length > 3 ? 2 : 3, skip })
    }
    if (k === 'enemy') { if (!at || buying) return; tips = tips.filter((q) => now - q.t < 8); if (tips.length < 4) tips.push({ pos: [...at], t: now }); if (!skip && rand(r) < 0.4) { const p = men.filter((p) => !busy(p))[0]; later(R(0.6, 1.4), () => reply(p, 'roger')) } return }
    if (k === 'quiet') { hush = true; order(h, 'quiet'); return call(h, men, () => {}, { skip }) }
    if (k === 'bag') { const own = rd.bomb.st === 'held' && rd.bomb.id !== h.id; if (atk && ['loose', 'held'].includes(rd.bomb.st) && rd.bomb.id !== h.id) rd.bag[team] = { k: own ? 'me' : 'ai', by: h.id }; return }
    if (k === 'gun') {
      if (!buying) { if (!skip) later(R(0.8, 1.6), () => reply(men.find((p) => !busy(p)), 'no')); return } h.ask ||= rand(r) < 0.5 ? 'nx4' : 'kv7'
      later(R(4, 6), () => { if (h.ask && state.phase === 'buy' && !skip) reply(pick(bots()), 'no') }); return
    }
    if (k === 'save') { if (buying) { thrift = 1; return call(h, men, () => {}, { skip }) } go('save'); return call(h, men, (p, i) => set(p, 'save', holds[other(site)][i % holds[other(site)].length].p, { look: heart[site], run: true, told: true }), { skip }) }
    if (k === 'free') { order(h, null); hush = false; thrift = 0; for (const p of told()) later(R(0.3, 1.2), () => p.alive && release(p)); if (!skip && rand(r) < 0.5) later(R(0.5, 1.2), () => reply(pick(men), 'roger')); return }
    const back2 = { thanks: 'np', nice: 'thanks', sorry: 'np' }[k]; if (back2 && !skip && men.length && rand(r) < 0.55) later(R(0.6, 1.8), () => reply(pick(men), back2))
  }
  /* 半路改去 site：挑一条走过去近的路，已经有人走的路没那么想走 */
  const walkTo = nav.lanes ||= Object.fromEntries(Object.entries(routes).map(([k, v]) => [k, nav.field(v.wait[0])]))
  function join(p, used, lag = 0) {
    const old = jobs[p.id]; if (old?.k === 'route' && routes[old.name].site === site) { old.part = 'main'; used[old.name] = (used[old.name] ?? -1) + 1; return }
    const n = LANES[site].map((k) => [k, walkTo[k](p.pos) + (used[k] ?? 0) * 12 + R(0, 8)]).sort((a, b) => a[1] - b[1])[0][0]
    route(p, n, used[n] = (used[n] ?? -1) + 1, 'main', true); jobs[p.id].via = []; jobs[p.id].lag = lag
  }

  /* 进攻：先占地盘、摸情况，再决定打哪边；进点时一个接一个，不挤在一起 */
  function push() {
    const men = loose(), B = rd.bomb, left = state.timeLeft, t = now - since, carrier = state.players.find((p) => p.id === B.id && B.st === 'held')
    if (carrier?.isBot && jobs[carrier.id]?.told) tryPlant(carrier, men); if (!men.length) return
    if (B.st === 'loose') {                                                  // 包掉了：离得最近的去捡
      const p = [...men].sort((a, b) => dist(a.pos, B.pos) - dist(b.pos, B.pos))[0], on = men.find((p) => jobs[p.id]?.k === 'grab')
      if (p && !on && !leaveIt()) { set(p, 'grab', B.pos, { run: true }); say(p, 'grab') }
    } else for (const p of men) if (jobs[p.id]?.k === 'grab') stage === 'hit' ? into(p, site) : join(p, {})
    if (carrier && !carrier.isBot) { const s = sim.rules.siteAt(carrier.pos); if (s && (s !== site || stage === 'go')) { site = s; hit(men) } }      // 玩家带着包进了点，大家陆续跟过去
    if (stage === 'go') {
      const heat = (s) => known(7).filter((i) => D2(i.pos, heart[s]) < 24).length, part = (k) => men.filter((p) => jobs[p.id]?.part === k)
      if (!decided && ROAM.includes(style)) {
        // 谁那边先开张就趁势打谁那边；否则到点了挑人少的一边
        if (won && t > 7 && rand(r) < 0.5 * S.plan) { site = D2(won, heart.A) < D2(won, heart.B) ? 'A' : 'B'; settle(men); planAt = Math.min(planAt, t + R(2, 7)) } else if ((t > planAt * 0.7 && men.filter((p) => jobs[p.id]?.there).length >= men.length / 2) || t > planAt + 6 || left < 50) { const trip = (s) => men.reduce((v, p) => v + Math.min(...LANES[s].map((k) => walkTo[k](p.pos))), 0) / men.length / 22, held = state.players.find((p) => p.id === B.id)?.pos || men[0].pos, bag = (s) => Math.min(...LANES[s].map((k) => walkTo[k](held))) / 45, a = heat('A') + trip('A') + bag('A') + R(0, 1.6), b = heat('B') + trip('B') + bag('B') + R(0, 1.6); if (!['A', 'B'].includes(rd.order[team]?.k)) site = a < b ? 'A' : 'B'; settle(men) }
        won = null
      }
      // 佯攻的人先动手，主攻等对面调走
      if (style === 'fake' && t > planAt * 0.55 && !said.fake) { said.fake = now; part('fake').forEach((p, i) => { into(p, other(site), i * R(0.6, 1.6)); jobs[p.id].part = 'fake'; jobs[p.id].quit = now + R(5, 10) }) }
      if (heat(site) >= 3 && now - (said.switch ?? -99) > 20 && left > 50) { const was = said.switch; said.switch = now; if (was === undefined && rand(r) < S.plan * 0.4) { site = other(site); say(men[0], 'switch', { at: site }); settle(men); planAt = t + R(8, 16); return } }
      const main = part('main'), ready = main.filter((p) => jobs[p.id].there).length
      if (left < 40 || (t > planAt && (!main.length || ready >= Math.ceil(main.length * 0.6))) || t > planAt + 16) hit(men)
    } else {
      for (const p of men) { const j = jobs[p.id]; if (j?.k === 'route' && now > (j.enter ?? 0)) into(p, site) }
      if (carrier?.isBot) tryPlant(carrier, men)
      // 打不进去：剩下的人退出来换一边
      if (lost >= 2 && men.length >= 2 && left > 48 && !said.back && t > 5 && !men.some((p) => jobs[p.id]?.k === 'plant')) { said.back = now; if (rand(r) < S.plan * 0.45) { site = other(site); go('go'); decided = true; planAt = R(8, 15); lost = 0; settle(men); say(men[0], 'switch', { at: site }) } }
    }
    for (const p of men) { const j = jobs[p.id]; if (j?.quit && now > j.quit) { if (rand(r) < 0.6) join(p, {}, R(0, 1.5)); else j.quit = 0 } }
  }
  /* 定下打哪边：顺路的人主攻，远处的人里留一个单摸，其余分批过来 */
  function settle(men) {
    decided = true; const used = {}, far = [], near = []; for (const p of men) { const j = jobs[p.id]; (j?.name && routes[j.name].site === site ? near : far).push(p) }
    for (const p of near) if (jobs[p.id].k === 'route') { jobs[p.id].part = 'main'; used[jobs[p.id].name] = (used[jobs[p.id].name] ?? 0) + 1 }
    let alone = 0; const back = (p) => Math.min(...LANES[site].map((k) => walkTo[k](p.pos)))      // 已经走远了的人不折回来，就在那边牵制
    far.sort((a, b) => back(b) + mood[b.id].lone * 15 - back(a) - mood[a.id].lone * 15).forEach((p, i) => { if (rd.bomb.id !== p.id && men.length - alone > 2 && alone < 2 && rand(r) < (back(p) > 45 ? 0.9 : alone ? 0.1 : 0.6)) { alone++; if (jobs[p.id]) jobs[p.id].part = 'lurk'; return } join(p, used, R(0, 1.2) + i * R(0.6, 2.2)) })
  }
  /* 进点：每个人进去的时间错开，单摸的人晚一点从别的方向来 */
  function hit(men) {
    go('hit'); lost = 0; say(men[0], 'hit', { at: site }); let i = 0
    const c = rd.bomb.id, line = men.filter((p) => jobs[p.id]?.k === 'route').sort((a, b) => (a.id === c) - (b.id === c) || dist(a.pos, heart[site]) - dist(b.pos, heart[site]))
    for (const p of line) { const j = jobs[p.id], fast = QUICK.includes(style); if (j.part === 'lurk') j.enter = now + R(5, 16); else if (routes[j.name].site === site || state.timeLeft < 45) j.enter = now + (i++) * (fast ? R(0.2, 0.7) : R(0.6, 1.9)); else { join(p, {}, R(0, 2)); jobs[p.id].enter = now + R(4, 9) } }
  }
  /* 进到点里后，每个人清不同的角落 */
  function into(p, s, lag = 0) {
    const j = jobs[p.id], q = j?.name && routes[j.name].site === s ? routes[j.name] : null, taken = bots().filter((m) => m !== p && jobs[m.id]?.k === 'site').map((m) => jobs[m.id].goal)
    const g = [...(q ? q.in : []), ...clear[s]].map((c) => [c, dist(p.pos, c) * 0.5 + taken.filter((m) => D2(m, c) < 6).length * 14 + R(0, 9)]).sort((a, b) => a[1] - b[1])[0][0]
    set(p, 'site', g, { look: pick(back[s]), name: j?.name, i: j?.i, part: j?.part, lag, run: rand(r) < 0.35 + mood[p.id].nerve * 0.4, hunt: true })
  }
  function tryPlant(p, men) {
    const s = sim.rules.siteAt(p.pos) || (dist(p.pos, heart[site]) < 16 || stage === 'hit' ? site : null); if (!s || jobs[p.id]?.k === 'plant') return
    const close = known(1.6).filter((i) => D2(i.pos, p.pos) < 20).length, rush = state.timeLeft < 22
    if (D2(p.pos, heart[s]) < 20 && (!close || rush)) { const g = plants[s].map((c) => [c, dist(p.pos, c) + (men.some((m) => m !== p && D2(m.pos, c) < 9) ? 0 : 2) + R(0, 5)]).sort((a, b) => a[1] - b[1])[0][0]; set(p, 'plant', g, { use: true, run: rush }); say(p, 'plant') }
  }

  /* 装好以后：找几个看得见包的位置架着，听到拆包就压过去 */
  function guard() {
    const B = rd.bomb, men = loose()
    if (stage !== 'post') {
      go('post'); site = B.site; wins[site] = Math.min(1.6, wins[site] + 0.15); wins[other(site)] = Math.max(0.8, wins[other(site)] - 0.05); const src = back[site], pool = [...posts[site], ...plants[site].map((p) => ({ p })), ...LANES[site].flatMap((k) => routes[k].in.slice(0, 1)).map((p) => ({ p }))].map((q) => ({ ...q, ok: sees(q.p, B.pos, 1.5, 0.3) })), took = []
      for (const p of men) { const q = pool.filter((c) => !took.includes(c)).map((c) => [c, dist(p.pos, c.p) - (c.ok ? 9 : 0) + took.filter((m) => D2(m.p, c.p) < 7).length * 8 + R(0, 8)]).sort((a, b) => a[1] - b[1])[0]?.[0]; if (!q) continue; took.push(q); const f = src[took.length % src.length]; set(p, 'post', q.p, { look: angle(q.p, f), run: true, lag: R(0, 0.8) }) }
      say(men[0], 'planted', { at: site })
    }
    const thief = state.players.find((p) => p.use?.k === 'defuse')
    if (thief && !noisy) { noisy = 1; const near = [...men].sort((a, b) => dist(a.pos, B.pos) - dist(b.pos, B.pos)); near.forEach((p, i) => { if (i < 2 || !sees(p.pos, B.pos, 1.5, 0.5)) set(p, 'peek', B.pos, { look: B.pos, run: true, hunt: true, lag: S.slow * R(0.2, 1) + i * 0.4 }); else if (jobs[p.id]) jobs[p.id].look = B.pos }); say(men[0], 'defusing', {}, 4) }
    if (!thief) noisy = 0
  }

  /* 防守：各看一路；哪边压力大就调人过去，但是一个一个来，另一个点总留人 */
  function shift(s, most = 1) {
    const men = loose(), away = men.filter((p) => { const j = jobs[p.id]; return j && j.site !== s && j.k !== 'follow' }).sort((a, b) => (jobs[b.id].site === 'mid') - (jobs[a.id].site === 'mid') || dist(a.pos, heart[s]) - dist(b.pos, heart[s])), taken = men.map((p) => jobs[p.id]?.goal), pool = shuffle(holds[s]).filter((h) => !taken.includes(h.p)), list = away.slice(0, most)
    list.forEach((p, i) => { const h = pool[i] || pick(holds[s]); set(p, 'hold', h.p, { look: h.look, site: s, run: true, until: R(18, 40), lag: S.slow * R(0.4, 1.4) + i * R(0.8, 2.4) }) }); return list.length
  }
  function watch() {
    const men = loose(); if (!men.length) return
    const load = { A: 0, B: 0 }; for (const i of known()) { const a = D2(i.pos, heart.A), b = D2(i.pos, heart.B); if (Math.min(a, b) < 34) load[a < b ? 'A' : 'B'] += i.bomb ? 2 : i.soft ? 0.6 : 1 }
    for (const s of ['A', 'B']) {
      const n = calls[s] || 0, gap = now - (said['go' + s] ?? -99); if (load[s] >= 1 && !said.over && stage === 'go') { said.over = now; if (rand(r) < S.over) { shift(s, 3); calls[s] = n + 3; continue } }      // 沉不住气的队伍：第一声动静就全跑过去
      if (load[s] < 2 || load[other(s)] >= load[s] || gap < 5 || n >= (load[s] >= 4 ? 3 : load[s] >= 3 ? 2 : 1)) continue
      said['go' + s] = now; if (rand(r) > 0.35 + S.plan * 0.55) continue                                  // 有时候会判断错，不理会
      const keep = men.filter((p) => jobs[p.id]?.site === other(s)).length, m = shift(s, keep + men.filter((p) => jobs[p.id]?.site === 'mid').length > 1 ? 1 : 0); calls[s] = n + m; if (m) say(men.find((p) => jobs[p.id]?.site === s) || men[0], 'help', { at: s })
    }
    // 包点已经被冲垮：附近的人先退到两个口子外面，凑够人再从不同方向打回来
    if (stage === 'go') for (const s of ['A', 'B']) {
      const on = men.filter((p) => D2(p.pos, heart[s]) < 17).length, in2 = known(4).filter((i) => D2(i.pos, heart[s]) < 17).length
      if (in2 >= 2 && in2 > on + 1 && rand(r) < S.plan) { go('regroup'); site = s; men.forEach((p, i) => { if (D2(p.pos, heart[s]) > 12) flank(p, s, i, S.slow * R(0.2, 1.2) + (jobs[p.id]?.site === other(s) ? R(0.5, 3) : 0)) }); break }
    }
    if (stage === 'regroup') {
      const wait = men.filter((p) => jobs[p.id]?.k === 'back')
      if ((wait.filter((p) => jobs[p.id].there).length >= Math.min(2, wait.length) && now - since > 5) || state.timeLeft < 22 || now - since > 14) { go('push'); sweep(men, heart[site], R(0, 0.6)) }
      return
    }
    // 站久了换个位置，免得每回合都在同一处被预瞄；往前压的人到时间就退回来
    for (const p of men) { const j = jobs[p.id]; if (j?.k === 'hold' && j.there && now - j.there > j.until) { const pool = (!j.front && rand(r) < 0.12 + mood[p.id].nerve * 0.2 && fronts[j.site]) || holds[j.site], h = pick(pool); if (men.some((q) => q !== p && jobs[q.id]?.goal === h.p)) { j.until += 4; continue } set(p, 'hold', h.p, { look: h.look, site: j.site, front: pool !== holds[j.site], run: j.front, until: R(9, 28) }) } }
  }
  /* 从哪个口子进：近的优先，但大家分开走 */
  function flank(p, s, i, lag = 0) { const g = back[s].map((q, k) => [q, dist(p.pos, q) + bots().filter((m) => m !== p && jobs[m.id]?.k === 'back' && D2(jobs[m.id].goal, q) < 6).length * 13 + R(0, 7)]).sort((a, b) => a[1] - b[1])[0][0]; set(p, 'back', near(g, i), { look: heart[s], site: s, run: true, lag }) }
  /* 打回来：一个人直奔目标，其余人各占一个能看到那里的角 */
  function sweep(men, at, lag = 0) {
    const pool = [...clear[site]].map((c) => ({ c, ok: D2(c, at) < 16 })), took = []
    ;[...men].sort((a, b) => dist(a.pos, at) - dist(b.pos, at)).forEach((p, i) => { const q = pool.filter((k) => !took.includes(k)).map((k) => [k, dist(p.pos, k.c) - (k.ok ? 5 : 0) + took.filter((m) => D2(m.c, k.c) < 5).length * 9 + R(0, 7)]).sort((a, b) => a[1] - b[1])[0]?.[0]; if (q) took.push(q); set(p, 'take', i && q ? q.c : near(at, i), { look: at, hunt: true, run: mood[p.id].nerve > 0.3, site, lag: lag + i * R(0.4, 1.5) }) })
  }
  /* 回防：分头到位再一起进，留够拆包的时间；没希望就保枪 */
  function retake() {
    const B = rd.bomb, men = loose(), enemy = foes().length, all = mates().length
    if (stage !== 'back' && stage !== 'take' && stage !== 'save') {
      go('back'); site = B.site
      men.forEach((p, i) => { if (dist(p.pos, B.pos) < 15) set(p, 'take', near(B.pos, i), { look: B.pos, hunt: true, run: false }); else flank(p, site, i, S.slow * R(0, 1)) }); say(men[0], 'retake', { at: site })
    }
    const need = (p) => D2(p.pos, B.pos) / 5 + (B.half ? RULES.defuse / 2 : RULES.defuse) + 0.5
    if (stage !== 'save' && all === men.length && S.save && men.every((p) => need(p) > B.t || (enemy - all >= 3 && B.t < 22 && p.load[0])) && enemy && rand(r) < S.save * 0.2) { go('save'); say(men[0], 'save'); const far = holds[other(site)]; men.forEach((p, i) => set(p, 'save', far[i % far.length].p, { look: heart[site], run: true })) }
    if (stage === 'save') { for (const p of men) if (!jobs[p.id]) set(p, 'save', holds[other(site)][0].p, { look: heart[site], run: true }); return }
    if (stage === 'back' && (men.every((p) => jobs[p.id]?.k !== 'back' || jobs[p.id].there) || B.t < 24 || now - since > 10)) { go('take'); sweep(men.filter((p) => jobs[p.id]?.k !== 'defuse'), B.pos) }
    if (stage === 'take' && !men.some((p) => jobs[p.id]?.k === 'defuse') && !mates().some((p) => p.use)) {
      const quietNow = !known(2.5).some((i) => D2(i.pos, B.pos) < 22), p = [...men].sort((a, b) => dist(a.pos, B.pos) - dist(b.pos, B.pos))[0]
      if (p && (D2(p.pos, B.pos) < 7 || !enemy) && (quietNow || !enemy || B.t < need(p) + 2.5)) { set(p, 'defuse', B.pos, { use: true, run: !enemy, stick: B.t < need(p) + 2 }); say(p, 'defuse') } else if (p && B.t < need(p) + 6 && jobs[p.id].there) set(p, 'defuse', B.pos, { use: true, run: true, stick: B.t < need(p) + 2 })
    }
    for (const p of men) if (jobs[p.id]?.k === 'defuse' && !jobs[p.id].stick && B.t < need(p) + 1) jobs[p.id].stick = true
  }
  /* c 附近的第 i 个落脚点：同一层、和 c 之间没有墙 */
  const near = (c, i) => { for (const l of [3, 2, 1.3]) { const a = i * 2.2 + R(-0.4, 0.4), n = nav.nearest(c[0] + Math.cos(a) * l, c[2] + Math.sin(a) * l, c[1]); if (n < 0) continue; const q = [nav.X(n), nav.h[n], nav.Z(n)]; if (Math.abs(q[1] - c[1]) < 0.7 && sees(c, q, 1.4, 1.2)) return q } return c }

  /* ---------- 给单个 AI 的回答 ---------- */
  function job(p) {
    const j = jobs[p.id]; if (!j) return null
    if (j.k === 'grab') { j.goal = rd.bomb.pos; j.bag = true }
    if (j.k === 'bring') { const w = state.players.find((q) => q.id === j.who); if (w) { if (D2(j.goal, w.pos) > 2) j.key++; j.goal = [...w.pos]; j.toss = D2(p.pos, w.pos) < 3.6 && Math.abs(p.pos[1] - w.pos[1]) < 1; j.look = w.pos; if (j.toss) return { ...j, wait: true } } return j }
    if (hush && j.run && known(3).some((i) => D2(i.pos, p.pos) < 30)) hush = false
    j.quiet = hush && !['site', 'take', 'defuse', 'peek'].includes(j.k)
    if (state.phase === 'buy' && j.k !== 'follow' && !j.told) {
      const B = rd.bomb; if (porter === p.id && B.st === 'loose' && now > porterAt) return { k: 'grab', goal: B.pos, bag: true, run: true, key: 9000 }
      const q = j.prep ||= ready(p, j), i = q.steps.findLastIndex((s) => now > s.t); return { k: 'prep', goal: i < 0 ? q.from : q.steps[i].at, look: q.to, run: q.run, key: 9001 + i + j.key * 10 }
    }
    if (j.k === 'follow') { const w = state.players.find((q) => q.id === j.who); if (!w?.alive) { rd.order[team] = null; release(p); return jobs[p.id] } if (!j.at || D2(j.at, w.pos) > 2.4) { j.at = [...w.pos]; const a = w.yaw + Math.PI + (j.i - 1.5) * 0.7, l = 2.2 + (j.i % 2) * 1.4, n = nav.nearest(w.pos[0] - Math.sin(a) * -l, w.pos[2] - Math.cos(a) * -l, w.pos[1]); j.goal = n < 0 ? j.at : [nav.X(n), nav.h[n], nav.Z(n)]; j.there = 0; j.key++ } j.yaw = w.yaw + (j.i - 1.5) * 0.5 }
    if (j.via?.length && D2(p.pos, j.via[0]) < 2.6) { const at = j.via.shift(); j.key++; if (j.stop && rand(r) < j.stop && stage === 'go') { j.dwell = R(0.8, 4.2); j.eyes = j.via[0] || j.goal } void at }
    if (j.lag > 0) { if (state.phase === 'live') j.lag -= DT; return { ...j, wait: true, look: j.k === 'route' ? j.via?.[0] || j.look : j.look } }
    if (j.dwell > 0) { j.dwell -= DT; return { ...j, wait: true, look: j.eyes } }      // 路上停下来架一会儿
    if (!j.via?.length && D2(p.pos, j.goal) < 1.1 && Math.abs(p.pos[1] - j.goal[1]) < 1.3) j.there ||= now
    return j
  }
  /* 地上的枪值不值得换：没有主武器时什么都要；有的话，要明显更好，或者正好是自己顺手的那一把 */
  const value = (p, g) => (g ? PRICE[g] + (fav[p.id] === g ? 700 : 0) + ({ x50: -900, s20: -900 }[g] || 0) * (level === 'easy' ? 2 : 1) : 0)
  const left = (gun, n) => clamp(n / WEAPONS[gun].mag, 0, 1)      // 子弹不到一匣的枪打折，打空的一文不值
  function worth(p, g) { const w = WEAPONS[g.gun], own = p.load[w.slot], k = left(g.gun, g.mag + (g.spare ?? w.spare)); if (k < 0.3) return 0; const d = value(p, g.gun) * k - (own ? value(p, own) * left(own, ammoOf(p, w.slot)) : 0); return w.slot ? (p.load[0] && ammoOf(p, 0) ? 0 : p.load[1] && d < 250 ? 0 : 1 + d) : p.load[0] ? (d >= 500 ? d : 0) : 4000 + d }
  /* 附近最想要的那把。刚打死的人身边、路过的地方都会看一眼；离得越远越不值得绕路 */
  function loot(p, skip) {
    if (state.phase === 'buy' || (rd.bomb.st === 'live' && !isAtk(state, p) && rd.bomb.t < 22) || (rd.bomb.id === p.id && state.timeLeft < 35)) return null; const far = state.phase === 'after' ? 22 : p.load[0] && ammoOf(p, 0) ? 9 : 14; let best = null, bs = 0
    for (const g of rd.drops) { const d = D2(g.pos, p.pos); if (d > far || Math.abs(g.pos[1] - p.pos[1]) > 2.5 || g.wait > 0 || g.off || skip?.(g) || sim.rules.wanted(p, g)) continue; const v = worth(p, g); if (!v || v - d * 90 <= bs || (d > 4 && !sees(p.pos, g.pos, 1.5, 0.2))) continue; bs = v - d * 90; best = g }
    return best
  }
  /* 这一队最近看见的敌人，给小地图用 */
  const seen = (age) => Object.entries(intel).filter(([, i]) => now - i.t < age).map(([id, i]) => ({ id: +id, pos: i.pos, age: now - i.t }))
  /* 队友刚喊过的敌人位置：每个人听一次，听没听进去由他自己定 */
  const ears = {}, news = (p, f) => { for (const id in intel) { const i = intel[id]; if (i.said && now - i.said < 2 && i.by !== p.id && ears[p.id + ':' + id] !== i.said) { ears[p.id + ':' + id] = i.said; f({ id: +id, pos: i.pos, fell: i.fell }) } } }
  /* 听见脚步的人报给全队：只知道大概方位，不当成亲眼看见 */
  const echo = (p, c) => { const q = intel[c.who]; if (!q || now - q.t > 2) intel[c.who] = { ...q, pos: [...c.pos], t: now, soft: true, by: p.id, said: rand(r) < S.plan * 0.6 ? now : q?.said } }
  /* 看见敌人：报给全队 */
  function spot(p, q) {
    const old = intel[q.id], bomb = rd.bomb.st === 'held' && rd.bomb.id === q.id; intel[q.id] = { pos: [...q.pos], t: now, bomb, by: p.id, said: old && !old.soft && now - old.t < 6 ? old.said : now }
    if (old && !old.soft && now - old.t < 6) return
    const z = zoneOf(q.pos), n = known(3).filter((i) => zoneOf(i.pos) === z).length; if (z) say(p, bomb ? 'bomb' : n > 1 ? 'many' : 'one', { at: z, n }, 5)
  }
  /* 队友倒下：凶手的大概位置全队都知道 */
  function event(e) {
    if (e.t === 'say') { const h = state.players.find((p) => p.id === e.id); if (h?.team === team) listen(h, e.k, e.at); return }
    if (e.t !== 'kill') return
    { const d = state.players.find((p) => p.id === e.id); if (d?.team === team) { lost++; const n = jobs[d.id]?.name; if (n && 100 - state.timeLeft < 30) hurtAt[n] = (hurtAt[n] || 0) + 1 } else if (d) won = [...d.pos] }
    { const j = jobs[e.by]; if (j?.k === 'hold' && j.there && rand(r) < S.plan * 0.7) j.until = Math.min(j.until, now - j.there + R(0.8, 3.5)) }      // 开过枪、位置暴露了：换个地方架
    const v = state.players.find((p) => p.id === e.id), k = state.players.find((p) => p.id === e.by); if (v?.team === team && k && k.team !== team) { intel[k.id] = { pos: [...k.pos], t: now, said: now, fell: [...v.pos] }; say(bots()[0], 'down', { at: zoneOf(v.pos) }, 7) }
  }

  /* ---------- 买枪 ---------- */
  const GUN = { easy: ['nx4', 'p90', 's9', 'b5', 'kv7', 'a12', 'h2', 'f7', 'm91', 'h6'], normal: ['nx4', 'kv7', 'f7', 'kv7', 'nx4', 'g5', 'b5', 'p90'], hard: ['kv7', 'nx4', 'kv7', 'nx4', 'g5'], elite: ['kv7', 'kv7', 'nx4', 'kv7', 'nx4'] }[level], CHEAP = ['f7', 'b5', 's9', 'u45', 'm11', 'h2', 'g12'], SIDE = ['r44', 'm8', 'f18', 'e50', 's2']
  // fav：每个人有自己顺手的枪，不会全队买一样的
  /* 返回要买的东西，一次一样；没什么可买就是 null */
  /* 每回合先看全队是什么局（economy.js），再按自己的水平去买。
   * 菜鸟各买各的：有钱就想买最贵的，常忘了护甲；老手大多跟着队里走；高手和职业五个人步调一致，还会挑专门打省钱局的枪 */
  function shop(p) {
    let m = mind[p.id]
    if (m?.n !== rd.n) {
      const k = rd.kind?.[team] || 'full', foe = rd.kind?.[1 - team], follow = k === 'pistol' || rand(r) < S.plan, own = p.money >= FULL ? 'full' : 'force', side = pick(SIDE), smg = pick(CHEAP); let rifle = rand(r) < 0.75 ? (fav[p.id] ||= pick(GUN)) : pick(GUN), kind = follow ? k : own
      if (level === 'easy') { rifle = fav[p.id] ||= pick(GUN); if (rand(r) < 0.25) rifle = pick(GUN) } else if (kind === 'full' && p.money >= PRICE.x50 + PRICE.light && (p.id * 7 + rd.n) % 5 === 0 && !mates().some((q) => ['x50', 's20'].includes(q.load[0]))) rifle = 'x50'
      else if (kind === 'full' && ['eco', 'bonus'].includes(foe) && S.save > 0.6 && rand(r) < 0.35) rifle = smg      // 对面没钱：便宜的近战枪更划算，丢了也不心疼
      m = mind[p.id] = { n: rd.n, kind, o: { rifle, smg, side, more: true }, bare: level === 'easy' && rand(r) < 0.45, left: 3 }
      if (follow && S.plan > 0.5 && !said.eco && ['eco', 'half', 'force', 'bonus', 'full'].includes(k) && rand(r) < 0.4) { said.eco = now; say(p, k === 'half' ? 'eco' : k === 'full' && rd.n > 3 && rand(r) < 0.5 ? 'fullbuy' : k === 'full' ? 'roger' : k, {}, 30) }
    }
    if (m.left-- <= 0) return null
    const kind = thrift && rd.n !== 1 && p.money < 6500 ? 'eco' : m.kind, l = suggest(state, p, kind, m.o); return l.find((k) => !(m.bare && k in ARMOR) && !(k === m.last)) ? (m.last = l.find((k) => !(m.bare && k in ARMOR))) : null
  }
  /* 替队友买：有人开口要枪，自己买完还有富余就给他买。真人先，AI 之间也会互相帮 */
  function gift(p) {
    // 全起的时候队里有人买不起：高手会自己掏钱给他补一把，不用等他开口
    if (S.save > 0.6 && rd.kind?.[team] === 'full' && p.load[0] && p.armor && state.phaseT < 22) { const q = mates().find((m) => m !== p && m.isBot && m.alive && !(PRICE[m.load[0]] >= KEEP) && m.money < PRICE.nx4 && begged[m.id] !== 'ok'); if (q && p.money >= PRICE.nx4 + 1200) { begged[q.id] = 'ok'; return `give:${q.id}:${pick(['nx4', 'kv7'])}` } }
    for (const q of mates().filter((m) => m !== p && m.ask).sort((a, b) => a.isBot - b.isBot)) {
      const c = PRICE[q.ask]; if (begged[q.id] === q.ask + 'ok' || p.money - c < (p.load[0] || rd.n === 1 ? 0 : 2900) || (q.isBot && p.money - c < 1500)) continue
      begged[q.id] = q.ask + 'ok'; say(p, 'gift', { n: q.ask }, 0); return `give:${q.id}:${q.ask}`
    }
    return null
  }
  /* 自己买不起、队里又有人很有钱：开口要一把 */
  function wish(p) { if (p.load[0] || begged[p.id] || rd.n === 1) return null; begged[p.id] = 1; if (rand(r) > 0.4 + S.plan * 0.5 || !mates().some((q) => q !== p && q.money > 5200 && (q.load[0] || q.money > 7500))) return null; const g = pick(['nx4', 'kv7', 'f7']); say(p, 'need', { n: g }, 0); return 'ask:' + g }
  /* 追一个跑掉的敌人时，最多两个人去，其余的人守住自己的位置 */
  const chase = (p, at) => bots().filter((q) => q !== p && dist(q.pos, at) < dist(p.pos, at)).length < 2
  return { tick, job, chase, loot, worth, seen, news, echo, spot, event, shop, gift, wish, talk, get plan() { return { site, style, stage, jobs, intel } }, skill: S }
}
