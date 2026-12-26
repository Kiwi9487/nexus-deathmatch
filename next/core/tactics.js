/* 一队 AI 的脑子：定打法、分路线、等人、进点、装包、守包、回防、拆包，还有买枪和报点。
 * 只知道这一队看见和听见的事；单个 AI 怎么走路、怎么开枪仍然在 bot.js。
 * bot 每个 tick 问一次 job(p)，得到「去哪、朝哪看、到了做什么」。 */
import { DT } from './constants.js'
import { ARMOR, PRICE, RULES, isAtk, total } from './rounds.js'
import { clamp, rand } from './math.js'

const D2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]), dist = (a, b) => D2(a, b) + Math.abs(a[1] - b[1]) * 2
/* 各档水平：plan 会不会配合（等人、分两路、回防），eye 报点记多久，save 会不会保枪 */
const SKILL = { easy: { plan: 0.25, eye: 3, save: 0 }, normal: { plan: 0.7, eye: 5, save: 0.5 }, hard: { plan: 0.95, eye: 7, save: 0.9 }, elite: { plan: 1, eye: 9, save: 1 } }

export function createTeam(sim, nav, layout, team, level = 'normal', seed = 5) {
  const { state, world } = sim, rd = state.rd, tac = layout.tac, S = SKILL[level], r = { seed }, R = (a, b) => a + rand(r) * (b - a), pick = (l) => l[Math.floor(rand(r) * l.length)], [sx, sz] = layout.size
  const W = (p) => [p[0] - sx / 2, p[2] ?? layout.floorAt(p[0], p[1]), sz / 2 - p[1]], shuffle = (l) => { l = [...l]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rand(r) * (i + 1)); [l[i], l[j]] = [l[j], l[i]] } return l }
  const sees = (a, b, ha = 1.55, hb = 1.2) => { const o = [a[0], a[1] + ha, a[2]], d = [b[0] - o[0], b[1] + hb - o[1], b[2] - o[2]], l = Math.hypot(...d) || 1; return world.raycast(o, d.map((v) => v / l), l).t >= l - 0.15 }
  /* 守着 spot，敌人从 from 过来：沿他的路线找第一个能看见的地方，枪口就架在那里 */
  const angle = (spot, from) => { let a = null; for (const q of [from, ...nav.path(from, spot)]) { if (a) { const n = Math.max(1, Math.ceil(D2(a, q) / 1.5)); for (let i = 1; i <= n; i++) { const m = a.map((v, k) => v + (q[k] - v) * i / n); if (D2(m, spot) > 2.5 && sees(spot, m)) return m } } else if (sees(spot, q)) return q; a = q } return from }
  const routes = Object.fromEntries(Object.entries(tac.routes).map(([k, v]) => [k, { site: v.site, via: v.via.map(W), wait: v.wait.map(W), in: v.in.map(W) }]))
  const holds = Object.fromEntries(Object.entries(tac.hold).map(([k, l]) => [k, l.map((h) => { const p = W(h.p), f = W(h.look); return { p, from: f, look: angle(p, f) } })]))
  const posts = Object.fromEntries(Object.entries(tac.post).map(([k, l]) => [k, l.map((h) => ({ p: W(h.p), from: W(h.look) }))])), plants = Object.fromEntries(Object.entries(tac.plant).map(([k, l]) => [k, l.map(W)])), back = Object.fromEntries(Object.entries(tac.retake).map(([k, l]) => [k, l.map(W)]))
  const heart = Object.fromEntries(Object.entries(layout.sites).map(([k, [a, b, c, d]]) => [k, W([(a + c) / 2, (b + d) / 2])])), other = (s) => (s === 'A' ? 'B' : 'A'), zoneOf = (p) => { const x = p[0] + sx / 2, y = sz / 2 - p[2]; let best = null; for (const z of layout.zones) if (x >= z.r[0] - 0.6 && x <= z.r[2] + 0.6 && y >= z.r[1] - 0.6 && y <= z.r[3] + 0.6 && (!best || Math.abs(z.z - p[1]) < Math.abs(best.z - p[1]))) best = z; return best?.id }

  let round = 0, N = 0, now = 0, site = 'A', style = 'default', stage = 'go', since = 0, jobs = {}, intel = {}, wins = { A: 1, B: 1 }, quiet = 0, said = {}, armed = false, seenBomb = null, noisy = 0
  const talk = []
  const mates = () => state.players.filter((p) => p.team === team && p.alive), bots = () => mates().filter((p) => p.isBot), foes = () => state.players.filter((p) => p.team !== team && p.alive)
  const say = (p, k, v = {}, gap = 6) => { if (!p || now < quiet || now - (said[k + (v.at || '')] ?? -99) < gap) return; said[k + (v.at || '')] = now; quiet = now + 1.1; talk.push({ id: p.id, k, ...v }) }
  const known = (age = S.eye) => Object.values(intel).filter((i) => now - i.t < age)
  const set = (p, k, goal, more = {}) => { const o = jobs[p.id]; jobs[p.id] = { k, goal, ...more, key: (o?.key || 0) + 1 } }
  const go = (s) => { stage = s; since = now }

  /* ---------- 开局安排 ---------- */
  function start() {
    round = rd.n; jobs = {}; intel = {}; said = {}; quiet = 0; armed = false; seenBomb = null; noisy = 0; go('go')
    const o = rd.order[team]; site = o?.k === 'A' || o?.k === 'B' ? o.k : rand(r) < wins.A / (wins.A + wins.B) ? 'A' : 'B'
    isAtk(state, { team }) ? attack() : defend()
  }
  function attack() {
    const men = bots(), poor = men.reduce((a, p) => a + p.money, 0) / Math.max(1, men.length) < 1500, k = rand(r)
    style = rand(r) > S.plan ? 'loose' : poor ? (k < 0.6 ? 'rush' : 'split') : k < 0.24 ? 'rush' : k < 0.58 ? 'split' : 'default'
    const mine = shuffle(site === 'A' ? ['cliff', 'pipe'] : ['tunnel', 'shaft']), side = site === 'A' ? 'window' : 'boiler', away = pick(site === 'A' ? ['tunnel', 'shaft'] : ['cliff', 'pipe'])
    const plan = { rush: [0, 0, 0, 0, 0], split: [0, 1, 0, 1, 2], default: [0, 1, 0, 3, 1], loose: [0, 1, 0, 1, 2] }[style], list = [mine[0], mine[1], side, away]
    // 带包的人走人多的那一路，不走在最前面
    const order = shuffle(men).sort((a, b) => (rd.bomb.id === a.id ? 1 : 0) - (rd.bomb.id === b.id ? 1 : 0)), slots = [...plan]; if (order.length && rd.bomb.id === order.at(-1)?.id) { slots.length = order.length; const i = slots.indexOf(0); if (i >= 0) { slots.splice(i, 1); slots.push(0) } }
    const used = {}
    order.forEach((p, i) => { const name = list[slots[i] ?? 0]; route(p, name, used[name] = (used[name] ?? -1) + 1, i) })
  }
  function route(p, name, i, wait = 0) { const q = routes[name]; set(p, 'route', q.wait[i % q.wait.length], { name, i, via: [...q.via], lag: style === 'rush' ? 0 : wait * 0.35, look: q.in[i % q.in.length], run: true }) }
  function defend() {
    const men = shuffle(bots()), o = rd.order[team]?.k
    const plan = o === 'A' ? ['A', 'A', 'A', 'mid', 'B'] : o === 'B' ? ['B', 'B', 'B', 'mid', 'A'] : pick([['A', 'B', 'A', 'B', 'mid'], ['A', 'B', 'mid', 'B', 'A'], ['A', 'B', 'A', 'B', 'B'], ['A', 'B', 'A', 'B', 'A']]);
    const used = {}, pool = Object.fromEntries(Object.entries(holds).map(([k, l]) => [k, shuffle(l)]))
    men.forEach((p, i) => { const s = plan[i], h = pool[s][used[s] = (used[s] ?? -1) + 1] || pool[s][0]; set(p, 'hold', h.p, { look: h.look, site: s, run: true, until: R(16, 34) }) })
  }

  /* ---------- 每 1/8 秒想一次 ---------- */
  function tick() {
    now += DT; N++
    if (rd.n !== round && rd.n) start()
    if (!round || N % 8) return
    const o = rd.order[team]
    if (o && o.at !== armed) { armed = o.at; obey(o) }
    if (state.phase === 'after') return
    for (const id in intel) if (!state.players.find((p) => p.id === +id)?.alive) delete intel[id]
    if (state.phase !== 'live') return
    if (rd.bomb.st === 'live') return isAtk(state, { team }) ? guard() : retake()
    isAtk(state, { team }) ? push() : watch()
  }
  function obey(o) {
    const men = bots(), who = state.players.find((p) => p.id === o.by), first = men[0]
    if (o.k === 'A' || o.k === 'B') { site = o.k; if (rd.bomb.st === 'live') return; if (state.phase === 'buy') { isAtk(state, { team }) ? attack() : defend() } else if (isAtk(state, { team })) { go('go'); const l = site === 'A' ? ['cliff', 'pipe'] : ['tunnel', 'shaft'], used = {}; for (const p of men) { const n = l.reduce((a, b) => (dist(p.pos, routes[a].wait[0]) <= dist(p.pos, routes[b].wait[0]) ? a : b)); set(p, 'route', routes[n].wait[(used[n] = (used[n] ?? -1) + 1) % routes[n].wait.length], { name: n, i: used[n], via: [], lag: 0, look: routes[n].in[0], run: true }) } } else shift(site, 0) }
    else if (o.k === 'follow') men.forEach((p, i) => set(p, 'follow', who.pos, { who: who.id, i, run: true }))
    else if (o.k === 'stay') men.forEach((p) => set(p, 'stay', [...p.pos], { look: null }))
    if (o.k) say(first, 'roger', {}, 0)
  }
  const ordered = (k) => rd.order[team]?.k === k

  /* 进攻：到位、等齐、一起进点、装包 */
  function push() {
    const men = bots(), B = rd.bomb, left = state.timeLeft, carrier = state.players.find((p) => p.id === B.id && B.st === 'held')
    if (B.st === 'loose') {                                                  // 包掉了：离得最近的去捡
      const p = men.filter((p) => jobs[p.id]?.k !== 'grab').concat(men.filter((p) => jobs[p.id]?.k === 'grab')).sort((a, b) => dist(a.pos, B.pos) - dist(b.pos, B.pos))[0], on = men.find((p) => jobs[p.id]?.k === 'grab')
      if (p && !on && !mates().some((q) => !q.isBot && dist(q.pos, B.pos) < 5)) { set(p, 'grab', B.pos, { run: true }); say(p, 'grab') }
    } else for (const p of men) if (jobs[p.id]?.k === 'grab') into(p, stage === 'hit' ? site : null)
    if (ordered('follow') || ordered('stay')) { if (carrier?.isBot) tryPlant(carrier, men); return }
    if (carrier && !carrier.isBot) { const s = sim.rules.siteAt(carrier.pos); if (s && s !== site) { site = s; go('hit'); for (const p of men) into(p, s) } }      // 玩家带着包进了另一个点，大家跟过去
    const strike = men.filter((p) => { const j = jobs[p.id]; return j?.k === 'route' && routes[j.name].site === site }), ready = strike.filter((p) => jobs[p.id].there).length
    if (stage === 'go') {
      const hot = known(4).filter((i) => D2(i.pos, heart[site]) < 22).length
      if (hot >= 3 && !said.switch && rand(r) < S.plan * 0.5 && left > 45) { said.switch = now; site = other(site); say(men[0], 'switch', { at: site }); const l = site === 'A' ? ['cliff', 'pipe'] : ['tunnel', 'shaft'], used = {}; for (const p of men) if (jobs[p.id]?.k === 'route' && routes[jobs[p.id].name].site !== site) { const n = pick(l); route(p, n, used[n] = (used[n] ?? -1) + 1); jobs[p.id].via = jobs[p.id].via.slice(-1) } return }
      if (hot >= 3) said.switch = now
      const t = now - since, wait = { rush: 0, loose: 0, split: 14, default: 26 }[style] * S.plan
      if (left < 42 || (strike.length ? ready >= Math.ceil(strike.length * 0.75) && t > wait : t > 20)) { go('hit'); say(men[0], 'hit', { at: site }); for (const p of men) if (jobs[p.id]?.k === 'route' && (routes[jobs[p.id].name].site === site || left < 60 || rand(r) < 0.6)) into(p, site) }
    } else {
      for (const p of men) if (jobs[p.id]?.k === 'route' && (left < 45 || now - since > 14)) into(p, site)
      if (carrier?.isBot) tryPlant(carrier, men)
    }
  }
  function into(p, s) {
    if (!s) { const n = pick(site === 'A' ? ['cliff', 'pipe'] : ['tunnel', 'shaft']); route(p, n, 0); jobs[p.id].via = []; return }
    const j = jobs[p.id], q = j?.name && routes[j.name].site === s ? routes[j.name] : null, spots = q ? q.in : Object.values(routes).filter((v) => v.site === s).flatMap((v) => v.in), g = q ? spots[(j.i || 0) % spots.length] : pick(spots)
    set(p, 'site', g, { look: back[s][0], name: j?.name, i: j?.i, run: false, hunt: true })
  }
  function tryPlant(p, men) {
    const s = sim.rules.siteAt(p.pos) || (dist(p.pos, heart[site]) < 16 || stage === 'hit' ? site : null); if (!s || jobs[p.id]?.k === 'plant') return
    const close = known(1.6).filter((i) => D2(i.pos, p.pos) < 20).length, rush = state.timeLeft < 22
    if (D2(p.pos, heart[s]) < 20 && (!close || rush)) { const g = plants[s].reduce((a, b) => (dist(p.pos, a) + (men.some((m) => m !== p && D2(m.pos, a) < 9) ? 0 : 2) <= dist(p.pos, b) + (men.some((m) => m !== p && D2(m.pos, b) < 9) ? 0 : 2) ? a : b)); set(p, 'plant', g, { use: true, run: rush }); say(p, 'plant') }
  }

  /* 装好以后：找几个看得见包的位置架着，听到拆包就压过去 */
  function guard() {
    const B = rd.bomb, men = bots()
    if (stage !== 'post') {
      go('post'); site = B.site; wins[site] = Math.min(3, wins[site] + 0.4); const src = back[site], pool = [...posts[site], ...plants[site].map((p) => ({ p })), ...routes[site === 'A' ? 'pipe' : 'shaft'].in.map((p) => ({ p }))].map((q) => ({ ...q, ok: sees(q.p, B.pos, 1.5, 0.3) })), used = new Set()
      for (const p of men) { const q = pool.filter((c) => !used.has(c)).sort((a, b) => dist(p.pos, a.p) - (a.ok ? 9 : 0) - dist(p.pos, b.p) + (b.ok ? 9 : 0))[0]; if (!q) continue; used.add(q); const f = src[used.size % src.length]; set(p, ordered('follow') ? 'follow' : 'post', ordered('follow') ? jobs[p.id].goal : q.p, { ...(ordered('follow') ? jobs[p.id] : {}), look: angle(q.p, f), run: true }) }
      say(men[0], 'planted', { at: site })
    }
    const thief = state.players.find((p) => p.use?.k === 'defuse')
    if (thief && !noisy) { noisy = 1; for (const p of men) if (jobs[p.id].k !== 'stay' || dist(p.pos, B.pos) < 12) set(p, 'peek', B.pos, { look: B.pos, run: true, hunt: true }); say(men[0], 'defusing', {}, 4) }
    if (!thief) noisy = 0
  }

  /* 防守：各看一路；哪边压力大就往哪边调人 */
  function shift(s, keep = 1) {
    const men = bots(), away = men.filter((p) => { const j = jobs[p.id]; return j && j.site !== s && j.k !== 'follow' }).sort((a, b) => dist(a.pos, heart[s]) - dist(b.pos, heart[s])), n = Math.max(0, away.length - keep), pool = shuffle(holds[s])
    away.slice(0, n).forEach((p, i) => { const h = pool[(i + 1) % pool.length]; set(p, 'hold', h.p, { look: h.look, site: s, run: true, until: 1e9 }) }); return n
  }
  function watch() {
    const men = bots(); if (ordered('follow') || ordered('stay')) return
    const load = { A: 0, B: 0 }; for (const i of known()) { const a = D2(i.pos, heart.A), b = D2(i.pos, heart.B); if (Math.min(a, b) < 34) load[a < b ? 'A' : 'B'] += i.bomb ? 2 : 1 }
    for (const s of ['A', 'B']) if (load[s] >= 3 && load[other(s)] < 2 && now - (said['go' + s] ?? -99) > 9 && rand(r) < S.plan) { said['go' + s] = now; const n = shift(s, load[s] > 3 || men.length < 4 ? 0 : 1); if (n) say(men.find((p) => jobs[p.id]?.site === s) || men[0], 'help', { at: s }) }
    // 中路的人先补过去：看见两个人往同一个点来就动，不用等到确认是主攻
    for (const s of ['A', 'B']) if (load[s] >= 2 && load[other(s)] < 2) { const p = men.find((p) => jobs[p.id]?.site === 'mid'); if (p && rand(r) < S.plan * 0.3) { const h = pick(holds[s]); set(p, 'hold', h.p, { look: h.look, site: s, run: true, until: R(14, 30) }) } }
    // 包点已经被冲垮：别一个个送，先在外面会合再一起打回来
    for (const s of ['A', 'B']) {
      const on = men.filter((p) => D2(p.pos, heart[s]) < 17).length, in2 = known(4).filter((i) => D2(i.pos, heart[s]) < 17).length
      if (stage === 'go' && in2 >= 2 && in2 > on + 1 && rand(r) < S.plan) { go('regroup'); site = s; men.forEach((p, i) => { if (D2(p.pos, heart[s]) > 12) { const g = back[s].reduce((a, b) => (dist(p.pos, a) <= dist(p.pos, b) ? a : b)); set(p, 'back', near(g, i), { look: heart[s], site: s, run: true }) } }) }
    }
    if (stage === 'regroup') {
      if ((men.every((p) => jobs[p.id]?.k !== 'back' || jobs[p.id].there) && now - since > 6) || state.timeLeft < 22 || now - since > 16) { go('push'); men.forEach((p, i) => set(p, 'take', near(plants[site][i % plants[site].length], i), { look: heart[site], hunt: true, run: true, site })) }
      return
    }
    // 站久了换个位置，免得每回合都在同一处被预瞄
    for (const p of men) { const j = jobs[p.id]; if (j?.k === 'hold' && j.there && now - j.there > j.until) { const h = pick(holds[j.site]); if (men.some((q) => q !== p && jobs[q.id]?.goal === h.p)) { j.until += 6; continue } set(p, 'hold', h.p, { look: h.look, site: j.site, run: false, until: R(14, 30) }) } }
  }
  /* 回防：先会合再一起进，留够拆包的时间；没希望就保枪 */
  function retake() {
    const B = rd.bomb, men = bots(), enemy = foes().length, all = mates().length
    if (stage !== 'back' && stage !== 'take' && stage !== 'save') {
      go('back'); site = B.site; wins[site] += 0
      men.forEach((p, i) => { if (ordered('follow')) return; if (dist(p.pos, B.pos) < 15) set(p, 'take', near(B.pos, i), { look: B.pos, hunt: true, run: false }); else { const q = back[site]; const g = q.reduce((a, b) => (dist(p.pos, a) <= dist(p.pos, b) ? a : b)); set(p, 'back', near(g, i), { look: heart[site], run: true }) } }); say(men[0], 'retake', { at: site })
    }
    const need = (p) => D2(p.pos, B.pos) / 5 + (B.half ? RULES.defuse / 2 : RULES.defuse) + 0.5, run = men.filter((p) => jobs[p.id]?.k !== 'defuse')
    if (stage !== 'save' && all === men.length && S.save && men.every((p) => need(p) > B.t || (enemy - all >= 3 && B.t < 22 && p.load[0])) && enemy && rand(r) < S.save * 0.2) { go('save'); say(men[0], 'save'); const far = holds[other(site)]; men.forEach((p, i) => set(p, 'save', far[i % far.length].p, { look: heart[site], run: true })) }
    if (stage === 'save') return
    if (stage === 'back' && (men.every((p) => jobs[p.id]?.k !== 'back' || jobs[p.id].there) || B.t < 24 || now - since > 9)) { go('take'); run.forEach((p, i) => { if (!ordered('follow')) set(p, 'take', near(B.pos, i), { look: B.pos, hunt: true, run: true }) }) }
    if (stage === 'take' && !men.some((p) => jobs[p.id]?.k === 'defuse') && !mates().some((p) => p.use)) {
      const quietNow = !known(2.5).some((i) => D2(i.pos, B.pos) < 22), p = [...men].sort((a, b) => dist(a.pos, B.pos) - dist(b.pos, B.pos))[0]
      if (p && (D2(p.pos, B.pos) < 7 || !enemy) && (quietNow || !enemy || B.t < need(p) + 2.5)) { set(p, 'defuse', B.pos, { use: true, run: !enemy, stick: B.t < need(p) + 2 }); say(p, 'defuse') }
    }
    for (const p of men) if (jobs[p.id]?.k === 'defuse' && !jobs[p.id].stick && B.t < need(p) + 1) jobs[p.id].stick = true
  }
  /* c 附近的第 i 个落脚点：同一层、和 c 之间没有墙 */
  const near = (c, i) => { for (const l of [3, 2, 1.3]) { const a = i * 2.2 + R(-0.4, 0.4), n = nav.nearest(c[0] + Math.cos(a) * l, c[2] + Math.sin(a) * l, c[1]); if (n < 0) continue; const q = [nav.X(n), nav.h[n], nav.Z(n)]; if (Math.abs(q[1] - c[1]) < 0.7 && sees(c, q, 1.4, 1.2)) return q } return c }

  /* ---------- 给单个 AI 的回答 ---------- */
  function job(p) {
    const j = jobs[p.id]; if (!j) return null
    if (j.k === 'grab') j.goal = rd.bomb.pos
    if (j.k === 'follow') { const w = state.players.find((q) => q.id === j.who); if (!w?.alive) { rd.order[team] = null; delete jobs[p.id]; isAtk(state, p) ? into(p, site) : set(p, 'hold', holds[site][0].p, { look: holds[site][0].look, site, run: true, until: 20 }); return jobs[p.id] } if (!j.at || D2(j.at, w.pos) > 2.4) { j.at = [...w.pos]; const a = w.yaw + Math.PI + (j.i - 1.5) * 0.7, l = 2.2 + (j.i % 2) * 1.4, n = nav.nearest(w.pos[0] - Math.sin(a) * -l, w.pos[2] - Math.cos(a) * -l, w.pos[1]); j.goal = n < 0 ? j.at : [nav.X(n), nav.h[n], nav.Z(n)]; j.there = 0; j.key++ } j.yaw = w.yaw + (j.i - 1.5) * 0.5 }
    if (j.via?.length && D2(p.pos, j.via[0]) < 2.6) { j.via.shift(); j.key++ }
    if (j.lag > 0) { j.lag -= DT; return { ...j, wait: true } }
    if (!j.via?.length && D2(p.pos, j.goal) < 1.1 && Math.abs(p.pos[1] - j.goal[1]) < 1.3) j.there ||= now
    return j
  }
  /* 路上捡枪：没有主武器、附近又有掉落的 */
  const loot = (p) => { if (p.load[0] || rd.bomb.id === p.id) return null; let b = null; for (const g of rd.drops) if (D2(g.pos, p.pos) < 9 && Math.abs(g.pos[1] - p.pos[1]) < 1 && (!b || D2(g.pos, p.pos) < D2(b.pos, p.pos))) b = g; return b?.pos }
  /* 这一队最近看见的敌人，给小地图用 */
  const seen = (age) => known(age).map((i) => ({ pos: i.pos, age: now - i.t }))
  /* 看见敌人：报给全队 */
  function spot(p, q) {
    const old = intel[q.id], bomb = rd.bomb.st === 'held' && rd.bomb.id === q.id; intel[q.id] = { pos: [...q.pos], t: now, bomb }
    if (old && now - old.t < 6) return
    const z = zoneOf(q.pos), n = known(3).filter((i) => zoneOf(i.pos) === z).length; if (z) say(p, bomb ? 'bomb' : n > 1 ? 'many' : 'one', { at: z, n }, 5)
  }
  /* 队友倒下：凶手的大概位置全队都知道 */
  function event(e) {
    if (e.t !== 'kill') return
    const v = state.players.find((p) => p.id === e.id), k = state.players.find((p) => p.id === e.by); if (v?.team === team && k && k.team !== team) { intel[k.id] = { pos: [...k.pos], t: now }; say(bots()[0], 'down', { at: zoneOf(v.pos) }, 7) }
  }

  /* ---------- 买枪 ---------- */
  const GUN = { easy: ['nx4', 's9', 'b5', 'kv7', 'a12'], normal: ['nx4', 'kv7', 'kv7', 'nx4', 'b5'], hard: ['kv7', 'nx4', 'kv7', 'nx4', 'nx4'], elite: ['kv7', 'kv7', 'nx4', 'kv7', 'nx4'] }[level]
  /* 返回要买的东西，一次一样；没什么可买就是 null */
  function shop(p) {
    const T = total(rd.first), last = rd.n === T / 2 || rd.n === T || rd.score.some((s) => s === rd.first - 1), pistol = rd.n === 1 || rd.n === T / 2 + 1, m = p.money, gun = p.load[0], has = gun ? PRICE[gun] : 0, taste = GUN[(p.id + rd.n) % GUN.length]
    if (pistol) return p.armor < ARMOR.light ? 'light' : null
    if (has >= 2000) return p.armor < 40 && m >= PRICE.heavy ? 'heavy' : p.armor < 20 && m >= PRICE.light ? 'light' : null
    const next = m + RULES.loss[Math.min(rd.loss[team], 2)]
    if (m >= 5900 && (p.id * 7 + rd.n) % 9 === 0 && level !== 'easy') return 'x50'
    if (m >= PRICE[taste] + PRICE.light) return taste
    if (last || (rd.loss[team] === 0 && m >= 1900) || next < 3300 || rand(r) > S.plan) { if (gun) return p.armor < 20 && m >= PRICE.light ? 'light' : null; for (const g of ['b5', 's9', 'g12']) if (m >= PRICE[g] + PRICE.light) return g; return p.armor < 20 && m >= PRICE.light && last ? 'light' : p.load[1] === 'p9' && last && m >= 800 ? 'r44' : null }
    return null
  }
  return { tick, job, loot, seen, spot, event, shop, talk, get plan() { return { site, style, stage, jobs, intel } }, skill: S }
}
