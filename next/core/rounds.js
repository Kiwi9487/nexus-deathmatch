/* 5v5 爆破的规则：回合、经济、买枪、装弹拆弹、掉落的枪。
 * 只改 state（纯数据），由 sim.js 每个 tick 调用；死斗用不到这个文件。
 * team 是固定的两队（0 是玩家这边），rd.atk 是本回合进攻的那一队，换边只改这个数。 */
import { BODY, BTN, DT } from './constants.js'
import { kindOf } from './economy.js'
import { WEAPONS, withKnife } from './weapons.js'
import { clamp, lerp, rand } from './math.js'
import { TOSS, advance, landing, lay, toss } from './toss.js'

export const RULES = {
  // 秒，和无畏契约一致。first：开局、换边和加时的第一回合；after：分出胜负到下一回合开始，这段时间还能走动、开枪、捡枪；ready：真人都准备好以后还剩几秒
  buy: 30, first: 45, ready: 2, round: 100, fuse: 45, plant: 4, defuse: 7, after: 7,
  start: 800, cap: 9000, win: 3000, loss: [1900, 2400, 2900], alive: 1000, kill: 200, planted: 300, extra: 5000,      // 钱；alive：输了却躲着活下来，只有这么多；extra 是加时每回合的钱
  reach: 1.5, grab: 1.6, blast: [9, 24],                                              // 拆弹、捡东西的距离；爆炸在 9 米内必死，24 米外没事
}
export const PRICE = {
  p9: 0, s2: 300, f18: 450, m8: 500, e50: 700, r44: 800,
  m11: 1100, u45: 1300, s9: 1600, p90: 2350, g12: 850, a12: 1850,
  b5: 2050, f7: 2050, d8: 2250, nx4: 2900, kv7: 2900, g5: 3100,
  l7: 950, m91: 2400, x50: 4700, s20: 5000, h2: 1600, h6: 3200, light: 400, heavy: 1000,
}
export const ARMOR = { light: 25, heavy: 50 }
/* 快捷消息有哪些 */
export const SAY = ['go', 'a', 'b', 'follow', 'hold', 'back', 'help', 'wait', 'enemy', 'quiet', 'bag', 'gun', 'save', 'free', 'nice', 'thanks', 'sorry', 'yes', 'no']
export const NAKED = [null, 'p9']
/* 这回合输了、又什么都没留下，下回合至少有多少钱 */
export const nextMin = (state, p) => Math.min(RULES.cap, p.money + RULES.loss[Math.min(state.rd.loss[p.team], RULES.loss.length - 1)])
export const sideOf = (state, team) => (state.rd.atk === team ? 'atk' : 'def')
export const isAtk = (state, p) => p.team === state.rd.atk
export const total = (first) => (first - 1) * 2                                      // 常规时间一共几回合

export function setupRounds(state, { first = 13, atk = 0 } = {}) {
  state.mode = 'bomb'; state.phase = 'buy'; state.phaseT = RULES.first; state.timeLeft = RULES.round
  state.rd = { bag: [null, null], n: 0, first, atk, score: [0, 0], loss: [0, 0], log: [], win: null, why: null, uid: 1, drops: [], order: [null, null], swapped: false, bomb: { st: 'none', id: 0, pos: [0, 0, 0], site: null, t: 0, half: false, wait: 0 } }
  return state.rd
}

export function createRounds(world, state, { place, hold, refill, hurt }) {
  const rd = state.rd, { sites, teams, size } = world.bomb, X = (x) => x - size[0] / 2, Z = (y) => size[1] / 2 - y
  const box = Object.fromEntries(Object.entries(sites).map(([k, [x0, y0, x1, y1]]) => [k, [X(x0), Z(y1), X(x1), Z(y0)]]))
  const alive = (t) => state.players.filter((p) => p.team === t && p.alive)
  /* 每一笔收入记下来历，回合结束和买枪时给玩家看 */
  const pay = (p, n, why) => { p.money = clamp(p.money + n, 0, RULES.cap); (p.earn ||= {})[why] = (p.earn[why] || 0) + n }
  const siteAt = (pos) => { for (const k in box) { const b = box[k]; if (pos[0] >= b[0] && pos[0] <= b[2] && pos[2] >= b[1] && pos[2] <= b[3]) return k } return null }
  const near = (p, pos, r) => Math.hypot(p.pos[0] - pos[0], p.pos[2] - pos[2]) < r && Math.abs(p.pos[1] - pos[1]) < 1.3

  function strip(p) { p.load = withKnife(NAKED); p.mags = [0, WEAPONS.p9.mag, 0]; p.armor = 0; p.cur = 1 }
  /* 手里那件没了以后换成什么：主武器、手枪、刀 */
  const best = (p) => (p.load[0] ? 0 : p.load[1] ? 1 : 2), carries = (p) => rd.bomb.st === 'held' && rd.bomb.id === p.id

  /* ---------- 买枪阶段的活动范围 ---------- */
  const pens = Object.fromEntries(['atk', 'def'].map((k) => { const l = world.bomb.buyArea?.[k], t = teams[k]; return [k, (l || [[Math.min(...t.map((s) => s[0])) - 5, Math.min(...t.map((s) => s[1])) - 5, Math.max(...t.map((s) => s[0])) + 5, Math.max(...t.map((s) => s[1])) + 5]]).map(([x0, y0, x1, y1]) => [X(x0), Z(y1), X(x1), Z(y0)])] }))
  const inside = (team, x, z) => pens[sideOf(state, team)].some((b) => x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3])
  /* 走到边上就停住，可以贴着滑；at 是这一步之前的位置 */
  function pen(p, at) {
    if (state.phase !== 'buy' || inside(p.team, p.pos[0], p.pos[2]) || !inside(p.team, at[0], at[2])) return
    if (p.climb) { p.climb = null; p.pos = [...at]; p.vel = [0, 0, 0]; p.ground = false; return }
    if (inside(p.team, p.pos[0], at[2])) { p.pos[2] = at[2]; p.vel[2] = 0 } else if (inside(p.team, at[0], p.pos[2])) { p.pos[0] = at[0]; p.vel[0] = 0 } else { p.pos[0] = at[0]; p.pos[2] = at[2]; p.vel[0] = p.vel[2] = 0 }
  }
  const eyeOf = (p) => [p.pos[0], p.pos[1] + lerp(BODY.eyeStand, BODY.eyeCrouch, p.crouch || 0), p.pos[2]]
  /* 开局炸弹放在哪：地图写了就照地图，没写就放在出生点中间 */
  function bombAt() { const t = teams.atk, [x, y] = world.bomb.bombAt || [0, 1].map((i) => t.reduce((a, s) => a + s[i], 0) / t.length); return [X(x), world.groundAt(X(x), Z(y), world.navY, 0.1), Z(y)] }

  function begin(ev) {
    const T = total(rd.first), over = rd.n >= T
    rd.swapped = false
    if (rd.n && (rd.n === T / 2 || over)) { rd.atk = 1 - rd.atk; rd.loss = [0, 0]; rd.swapped = true; for (const p of state.players) { strip(p); p.earn = {}; p.money = over ? RULES.extra : RULES.start } }
    rd.n++; rd.win = rd.why = null; rd.drops = []; rd.order = [null, null]; rd.bag = [null, null]
    state.phase = 'buy'; state.phaseT = (rd.n - 1) % (T / 2) && !over ? RULES.buy : RULES.first; state.timeLeft = RULES.round
    for (const t of [0, 1]) {
      const spots = teams[sideOf(state, t)], start = Math.floor(rand(state) * spots.length)
      state.players.filter((p) => p.team === t).forEach((p, i) => {
        if (!p.alive || rd.n === 1) strip(p)
        const s = spots[(i + start) % spots.length], x = X(s[0]), z = Z(s[1]), y = world.groundAt(x, z, world.navY, BODY.radius), armor = p.armor
        place(p, { x, y, z, yaw: sideOf(state, t) === 'atk' ? -Math.PI / 2 : Math.PI / 2 })
        p.armor = armor; p.invuln = 0; p.cur = best(p); hold(p, p.cur, true); p.last = p.cur ? 2 : 1; p.ask = null; p.clear = false; p.bag = []; p.use = null; p.ready = false; p.got = 0; p.streak = 0; p.near = 0
      })
    }
    const at = bombAt(); rd.bomb = lay({ st: 'loose', id: 0, site: null, half: false, wait: 0, fresh: true }, 'c4', at, at[0] * 3)      // fresh：开局放在地上，还没人碰过
    rd.kind = [kindOf(state, 0), kindOf(state, 1)]      // 双方这回合大概是什么局：按开始买枪那一刻的钱算，对方的只当作估计
    ev.push({ t: 'round', n: rd.n, swapped: rd.swapped })
    for (const p of state.players) ev.push({ t: 'spawn', id: p.id })
  }

  function finish(team, why, ev) {
    if (state.phase !== 'live') return
    const planted = rd.bomb.st !== 'loose' && rd.bomb.st !== 'held'
    state.phase = 'after'; state.phaseT = RULES.after; rd.win = team; rd.why = why; rd.score[team]++; rd.log.push([team, why])
    const lose = 1 - team; rd.loss[team] = 0; rd.loss[lose]++
    for (const p of state.players) { p.use = null; p.ask = null; if (p.team === team) pay(p, RULES.win, 'win') }
    ev.push({ t: 'over', team, why }); if (why !== 'boom') settle(planted)
  }
  /* 输的一方：连输越多补得越多。没装上包却活着的进攻方、包炸了却活着的防守方，算保枪，只给 1000。爆炸伤害结算完才知道谁活着 */
  function settle(planted) {
    const lose = 1 - rd.win, n = RULES.loss[Math.min(rd.loss[lose], RULES.loss.length) - 1]
    for (const p of state.players) if (p.team === lose) { const kept = p.alive && (lose === rd.atk ? !planted : rd.why === 'boom'); pay(p, kept ? RULES.alive : n, kept ? 'saved' : 'loss') }
  }

  /* ---------- 买枪 ---------- */
  const undo = (p, f) => { const i = p.bag.findIndex(f); if (i < 0) return false; const [b] = p.bag.splice(i, 1); p.money += b.cost; if (b.slot === undefined) p.armor = b.old; return b }
  function buy(p, what, ev) {
    if (typeof what !== 'string' || state.phase !== 'buy') return
    if (what.startsWith('ask:')) { const k = what.slice(4); if (PRICE[k] === undefined) return; p.ask = p.ask === k ? null : k; if (p.ask) ev.push({ t: 'ask', id: p.id, item: k }); return }
    if (what.startsWith('give:')) { const [, id, k] = what.split(':'); return give(p, state.players.find((q) => q.id === +id), k, ev) }
    const sell = what.startsWith('sell:'), item = sell ? what.slice(5) : what, cost = PRICE[item]
    if (cost === undefined) return
    if (item in ARMOR) {
      const old = p.bag.find((b) => b.slot === undefined)
      if (sell) { if (old?.item === item) { undo(p, (b) => b === old); ev.push({ t: 'sold', id: p.id, item }) } return }
      if (p.armor >= ARMOR[item] || p.money + (old?.cost || 0) < cost) return ev.push({ t: 'deny', id: p.id })
      if (old) undo(p, (b) => b === old)
      p.bag.push({ item, cost, old: p.armor }); p.money -= cost; p.armor = ARMOR[item]; return ev.push({ t: 'buy', id: p.id, item })
    }
    const slot = WEAPONS[item].slot, had = p.load[slot], old = p.bag.find((b) => b.slot === slot)
    if (sell) {
      if (old?.item !== item) return
      undo(p, (b) => b === old); p.load[slot] = old.old; p.mags[slot] = old.old ? WEAPONS[old.old].mag : 0
      hold(p, best(p), true); return ev.push({ t: 'sold', id: p.id, item })
    }
    if (had === item) return
    if (p.money + (old?.cost || 0) < cost) return ev.push({ t: 'deny', id: p.id })
    let before = had, out = 0
    if (old) { undo(p, (b) => b === old); before = old.old } else if (slot === 0 && had) { const o = leave(p, had, p.cur === 0 ? p.mag : p.mags[0], { force: 0.3 }); if (p.cur === 0) out = o.uid; before = null }      // 换下来的旧枪留在脚边，队友可以拿
    if (cost) { p.bag.push({ item, cost, slot, old: before }); p.money -= cost }
    equip(p, item); ev.push({ t: 'buy', id: p.id, item, out })
  }
  function equip(p, item, mag = WEAPONS[item].mag) { const k = WEAPONS[item].slot; p.load[k] = item; if (p.cur !== k) hold(p, k); p.mags[k] = mag; hold(p, k, true); if (p.ask === item) p.ask = null }
  /* 给队友买：钱是自己的，枪直接到他手里，买了不能退。他这回合自己买的那把会退钱给他 */
  function give(p, q, item, ev) {
    const cost = PRICE[item]; if (!q || q === p || q.team !== p.team || !q.alive || cost === undefined) return
    if (p.money < cost || (item in ARMOR ? q.armor >= ARMOR[item] : q.load[WEAPONS[item].slot] === item)) return ev.push({ t: 'deny', id: p.id })
    const slot = item in ARMOR ? undefined : WEAPONS[item].slot, old = q.bag.find((b) => b.slot === slot); if (old) undo(q, (b) => b === old)
    p.money -= cost; if (slot === undefined) { q.armor = ARMOR[item]; if (q.ask === item) q.ask = null } else { const had = old ? old.old : q.load[slot]; if (had && slot === 0) leave(q, had, WEAPONS[had].mag, { force: 0.3 }); equip(q, item) }
    ev.push({ t: 'gift', id: p.id, to: q.id, item })
  }

  /* ---------- 掉落与拾取 ---------- */
  /* 从手里出去，之后每个 tick 由 toss.js 推进。how：force 是正常扔的几成，换下来的旧枪只是放到脚边；limp 是倒下时松手 */
  function leave(p, gun, mag, how) { const g = { uid: rd.uid++, gun, mag, from: p.id, wait: 0.7, age: 0, limp: !!how.limp }; toss(g, gun, p, eyeOf(p), state, world, how); rd.drops.push(g); if (rd.drops.length > 24) rd.drops.shift(); return g }
  /* 丢掉手里拿的那一件：主武器、手枪或炸弹；刀丢不掉。顺着视线扔，抬头扔得高，低头就在脚边 */
  function drop(p, ev) {
    const k = p.cur; if (p.use) return
    if (k < 2 && p.load[k]) {
      const i = p.bag.findIndex((b) => b.slot === k); if (i >= 0) p.bag.splice(i, 1)      // 送给队友的枪不能再退钱
      const g = leave(p, p.load[k], p.mag, { force: 1 }); p.load[k] = null; hold(p, best(p)); p.equipT += TOSS.hand; p.mags[k] = 0; ev.push({ t: 'drop', id: p.id, gun: g.gun, uid: g.uid, pos: g.pos })
      if (state.phase === 'buy') { const at = landing(g, g.gun, world), q = alive(p.team).filter((m) => m !== p && m.isBot && !m.load[k]).sort((a, b) => far(a, { pos: at }) - far(b, { pos: at }))[0]; if (q && far(q, { pos: at }) < 4) g.to = q.id }      // 买枪时丢给 AI 队友，他正缺这样的枪：飞到身上就接住，落在脚边就捡起来
    } else if (k === 3 && carries(p)) cast(p, ev)
  }
  function caught(g, ev) {
    const q = state.players.find((m) => m.id === g.to); if (!q?.alive || q.load[WEAPONS[g.gun].slot] || state.phase !== 'buy') { g.to = 0; return }
    const d = far(q, g), h = g.pos[1] - q.pos[1]; if (d < (g.still ? 3.1 : 0.75) && h > -1.3 && h < 1.7 && g.t > 0.1) take(q, g, ev); else if (g.still) g.to = 0
  }
  function cast(p, ev) { Object.assign(rd.bomb, { st: 'loose', id: 0, wait: 0.5, fresh: false, home: p.ground ? [...p.pos] : null, by: p.id, limp: false }); toss(rd.bomb, 'c4', p, eyeOf(p), state, world); p.clear = false; if (p.cur === 3) { hold(p, p.last < 2 && p.load[p.last] ? p.last : best(p)); p.equipT += TOSS.hand } ev.push({ t: 'bombdrop', id: p.id, pos: rd.bomb.pos }) }
  /* 往前推进一个 tick；碰出声响时报一个事件 */
  function fly(g, id, from, ev) {
    if (g.still) return void advance(g, id, world)
    const h = advance(g, id, world); if (h) ev.push({ t: 'thud', id: from, item: id, v: h.v, slide: h.slide, mat: h.mat, n: h.n, limp: !!g.limp, pos: [...g.pos] })
    return g.still
  }
  const far = (p, g) => Math.hypot(p.pos[0] - g.pos[0], p.pos[2] - g.pos[2])
  function take(p, g, ev) {
    const k = WEAPONS[g.gun].slot, i = p.bag.findIndex((b) => b.slot === k); if (i >= 0) p.bag.splice(i, 1)
    const held = p.cur === k; let out = 0; rd.drops.splice(rd.drops.indexOf(g), 1); if (p.load[k]) { const o = leave(p, p.load[k], held ? p.mag : p.mags[k], { force: 0.22 }); if (held) out = o.uid }      // out：换下来的那把刚才就拿在手里
    equip(p, g.gun, g.mag); ev.push({ t: 'take', id: p.id, gun: g.gun, out })
  }

  /* 真人队友就在枪旁边、而且更近：让他先挑几秒。他已经有主武器、又站着不拿，就不等了 */
  const wanted = (p, g) => g.age < (g.from && state.players.find((q) => q.id === g.from)?.team === p.team ? 9 : 5) && state.players.some((q) => q !== p && !q.isBot && q.alive && q.team === p.team && far(q, g) < (q.load[0] ? 2.5 : 5) && far(q, g) < far(p, g))

  /* 够得着的枪：脚边的，或者两米多以内正看着的 */
  function reachable(p) {
    const e = [p.pos[0], p.pos[1] + lerp(BODY.eyeStand, BODY.eyeCrouch, p.crouch), p.pos[2]], f = [-Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), -Math.cos(p.yaw) * Math.cos(p.pitch)]; let g = null, bs = 9
    for (const q of rd.drops) {
      if (q.wait > 0) continue
      const d = [q.pos[0] - e[0], q.pos[1] + 0.12 - e[1], q.pos[2] - e[2]], l = Math.hypot(...d) || 1, c = (d[0] * f[0] + d[1] * f[1] + d[2] * f[2]) / l, foot = near(p, q.pos, RULES.grab), aim = c > 0.94 && l < 3.1
      if (!foot && !aim) continue
      const v = far(p, q) - (aim ? 2.5 * (c - 0.6) : 0); if (v >= bs) continue
      if (!foot || far(p, q) > 1) { const u = d.map((k) => k / l); if (world.raycast(e, u, l).t < l - 0.25) continue }      // 隔着墙的不算
      bs = v; g = q
    }
    return g
  }

  /* 地上的炸弹够不够得着：走到跟前，或者两米多以内看着它 */
  function bagNear(p) {
    const B = rd.bomb; if (B.st !== 'loose' || !isAtk(state, p) || Math.abs(p.pos[1] - B.pos[1]) > 1.5) return false; const l = Math.hypot(p.pos[0] - B.pos[0], p.pos[2] - B.pos[2]); if (l < RULES.grab) return true
    const e = [p.pos[0], p.pos[1] + BODY.eyeStand, p.pos[2]], d = [B.pos[0] - e[0], B.pos[1] + 0.12 - e[1], B.pos[2] - e[2]], n = Math.hypot(...d); return n < 3.1 && (-Math.sin(p.yaw) * Math.cos(p.pitch) * d[0] + Math.sin(p.pitch) * d[1] - Math.cos(p.yaw) * Math.cos(p.pitch) * d[2]) / n > 0.94 && world.raycast(e, d.map((v) => v / n), n).t > n - 0.25
  }
  /* 每个活着的玩家每个 tick 一次；返回 true 表示正忙着装弹或拆弹，不能走也不能开枪 */
  function act(p, c, ev) {
    if (c.ready) p.ready = !p.ready
    if (c.say && SAY.includes(c.say.k) && state.tick - (p.said ?? -99) > 20) { p.said = state.tick; if (c.say.k === 'bag' && carries(p)) { cast(p, ev); rd.bag[p.team] = { k: 'ai', by: p.id } } ev.push({ t: 'say', id: p.id, k: c.say.k, at: c.say.at }) }      // 快捷消息：队友怎么反应在 tactics.js
    if (c.buy) buy(p, c.buy, ev)
    const b = c.buttons, use = !!(b & BTN.USE), press = use && !p.useHeld, tap = !use && p.useHeld && p.useT < 0.25, B = rd.bomb; p.useT = use ? (press ? 0 : p.useT + DT) : p.useT || 0; p.useHeld = use
    if (b & BTN.DROP && !p.dropHeld) drop(p, ev); p.dropHeld = !!(b & BTN.DROP)
    const bag = bagNear(p); if (!bag) p.clear = true; p.nearBag = bag && B.wait <= 0      // 刚丢出去、还在飞的不提示
    // 真人走上去就拿起炸弹（刚丢下的、出生时就在脚边的，要先离开一下，或者按拾取）；AI 要等全队的安排
    if (bag && B.wait <= 0 && state.phase !== 'after' && (press || tap || (p.isBot ? c.bag && near(p, B.pos, RULES.grab) : p.clear && near(p, B.pos, 1.1)))) { Object.assign(B, { st: 'held', id: p.id, fresh: false }); p.nearBag = false; ev.push({ t: 'bombtake', id: p.id }); return false }
    const g = reachable(p), grab = () => { p.near = g ? g.uid : 0; if (!g || !(press || tap || (!p.load[WEAPONS[g.gun].slot] && g.from !== p.id && state.phase === 'live' && near(p, g.pos, 1.1) && !(p.isBot && wanted(p, g))))) return false; take(p, g, ev); return true }
    if (state.phase === 'buy') { grab(); return false }
    if (state.phase !== 'live') { p.use = null; if (state.phase === 'after') grab(); return false }
    const key = !!(b & BTN.PLANT), plant = (key || b & BTN.FIRE) && p.cur === 3 && !p.equipT && carries(p) && siteAt(p.pos), defuse = (use || key) && B.st === 'live' && !isAtk(state, p) && near(p, B.pos, RULES.reach)
    if (p.ground && !p.climb && (plant || defuse)) {
      const k = plant ? 'plant' : 'defuse'
      if (p.use?.k !== k) { p.use = { k, t: k === 'defuse' && B.half ? RULES.defuse / 2 : 0 }; p.reloadT = 0; ev.push({ t: k + 'ing', id: p.id, pos: [...p.pos] }) }
      p.use.t += DT
      if (k === 'plant' && p.use.t >= RULES.plant) {
        Object.assign(B, { st: 'live', id: 0, pos: [p.pos[0] - Math.sin(p.yaw) * 0.35, p.pos[1], p.pos[2] - Math.cos(p.yaw) * 0.35], yaw: p.yaw, site: plant, t: RULES.fuse, half: false, by: p.id, beep: 0 }); p.use = null; hold(p, best(p))
        for (const q of state.players) if (isAtk(state, q)) pay(q, RULES.planted, 'plant')
        ev.push({ t: 'planted', id: p.id, site: plant, pos: B.pos })
      } else if (k === 'defuse') {
        if (p.use.t >= RULES.defuse / 2) B.half = true
        if (p.use.t >= RULES.defuse) { B.st = 'safe'; p.use = null; ev.push({ t: 'defused', id: p.id, pos: B.pos }); finish(p.team, 'defuse', ev) }
      }
      return !!p.use
    }
    if (p.use) { ev.push({ t: 'stop', id: p.id }); p.use = null }
    grab()
    return false
  }

  function boom(ev) {
    const B = rd.bomb, [a, b] = RULES.blast; B.st = 'gone'; ev.push({ t: 'boom', pos: B.pos })
    finish(rd.atk, 'boom', ev)
    for (const p of state.players) {
      if (!p.alive) continue
      const d = Math.hypot(p.pos[0] - B.pos[0], p.pos[1] - B.pos[1], p.pos[2] - B.pos[2]), k = clamp(1 - (d - a) / (b - a), 0, 1); if (!k) continue
      const n = d || 1; hurt(p, null, { zone: 'body', dmg: 190 * k * k, at: [p.pos[0], p.pos[1] + 1, p.pos[2]], dir: [(p.pos[0] - B.pos[0]) / n, 0.3, (p.pos[2] - B.pos[2]) / n] }, ev)
    }
    settle(true)
  }

  /* 每个 tick 结算一次 */
  function tick(ev) {
    if (!rd.n) return begin(ev)
    state.phaseT = Math.max(0, state.phaseT - DT)
    for (const g of [...rd.drops]) {
      g.age += DT; if (g.wait > 0) g.wait -= DT; if (!g.q) lay(g, g.gun, g.pos, g.uid * 2.4)
      if (fly(g, g.gun, g.from, ev) && api.canReach) g.off = !api.canReach(g.pos)      // 落在谁也上不去的地方，AI 就不惦记了
      if (g.to) caught(g, ev)
    }
    const B = rd.bomb, D = 1 - rd.atk; if (B.wait > 0) B.wait -= DT
    if (B.st === 'held') { const c = state.players.find((p) => p.id === B.id); if (c?.alive) B.pos = [...c.pos]; else { B.st = 'loose'; B.id = 0; B.home = [B.pos[0], Math.max(-1, world.groundAt(B.pos[0], B.pos[2], B.pos[1] + 0.5, 0.1)), B.pos[2]]; B.limp = true; if (c) toss(B, 'c4', c, eyeOf(c), state, world, { limp: true }); else lay(B, 'c4', B.home); ev.push({ t: 'bombdrop', id: 0, from: c?.id, pos: B.pos }) } }
    else if (B.st === 'loose') { if (!B.q) lay(B, 'c4', B.pos, B.pos[0] * 3); if (fly(B, 'c4', B.by || 0, ev) && B.home && api.canReach && !api.canReach(B.pos)) lay(B, 'c4', B.home, B.pos[0] * 3) }      // 包卡在谁也拿不到的地方：回到丢它的人脚下，不然这回合没法打
    if (state.phase === 'buy') {
      const men = state.players.filter((p) => !p.isBot)
      if (men.length && men.every((p) => p.ready) && state.phaseT > RULES.ready) state.phaseT = RULES.ready
      if (state.phaseT <= 0) { state.phase = 'live'; for (const p of state.players) { p.ask = null; if (p.alive) { refill(p); p.reloadT = 0 } p.earn = {} } ev.push({ t: 'go' }) }
    } else if (state.phase === 'live') {
      if (B.st === 'live') {
        B.t -= DT; B.beep = (B.beep || 0) - DT; if (B.beep <= 0) { B.beep = clamp(B.t / RULES.fuse, 0.12, 1); ev.push({ t: 'tick', pos: B.pos, k: 1 - B.t / RULES.fuse }) }
        if (B.t <= 0) return boom(ev)
        if (!alive(D).length) finish(rd.atk, 'kill', ev)
      } else {
        state.timeLeft = Math.max(0, state.timeLeft - DT)
        if (!alive(rd.atk).length) finish(D, 'kill', ev); else if (!alive(D).length) finish(rd.atk, 'kill', ev)
        else if (state.timeLeft <= 0) finish(D, 'time', ev)
      }
    } else if (state.phase === 'after' && state.phaseT <= 0) {
      const [a, b] = rd.score, top = a > b ? 0 : 1
      if (rd.score[top] >= rd.first && Math.abs(a - b) >= 2) { state.phase = 'end'; state.winner = top; ev.push({ t: 'end', team: top }) } else begin(ev)
    }
  }

  /* 有人倒下：最好的那把枪掉在原地，进攻方的包也会在下一个 tick 掉下 */
  function killed(v, by) {
    const k = v.load[0] ? 0 : 1; if (v.load[k]) leave(v, v.load[k], v.cur === k ? v.mag : v.mags[k], { limp: true })
    v.use = null; if (by && by.team !== v.team) { by.got = (by.got || 0) + 1; if (state.phase === 'live') pay(by, RULES.kill, 'kill') }
  }
  const api = { wanted, tick, act, killed, siteAt, box, pen, pens, inside, carries, canReach: null }      // canReach 由会话按寻路网格填上；没有就当哪里都够得着
  return api
}
