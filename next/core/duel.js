/* 单挑模式（1v1、2v2）的规则：回合、系统发枪、超时后的占领区。
 * 和 rounds.js 接口相同，由 sim.js 每个 tick 调用；没有钱、没有商店、没有炸弹。
 * 每回合所有人拿到完全一样的两把枪；一队倒光就输掉这回合。40 秒没分出胜负，地图中间出现占领区：站住三秒，或者打倒对面，都算赢；还没结果就比两队剩下的血量。
 * rd.atk 固定是 1：一直由对面扮匪、我们扮警，换场地不换衣服。rd.west 是这回合从西边出发的那一队。 */
import { BODY, DT } from './constants.js'
import { WEAPONS, withKnife } from './weapons.js'
import { rand } from './math.js'

export const DUEL = {
  first: 6, round: 40, over: 15, hold: 3,         // 先赢几回合；一回合几秒；占领区开多久；要站住几秒
  ready: 5, opening: 7, after: 4,                 // 开打前看枪、准备的时间，第一回合长一点；分出胜负后停多久
  swap: 2,                                        // 每两回合换一次场地
}
const MAIN = Object.values(WEAPONS).filter((w) => w.slot === 0).map((w) => w.id), SIDE = Object.values(WEAPONS).filter((w) => w.slot === 1).map((w) => w.id)
const shuffle = (r, l) => { l = [...l]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rand(r) * (i + 1)); [l[i], l[j]] = [l[j], l[i]] } return l }
/* 发枪：洗一副牌，发完再洗，所以每把枪都会轮到；连着两回合尽量不是同一类。null 是手枪局 */
export function deal(r, deck, lastCls) {
  if (!deck.main.length) deck.main = shuffle(r, [...MAIN, null, null]); if (!deck.side.length) deck.side = shuffle(r, SIDE)
  let i = deck.main.findIndex((g) => (g ? WEAPONS[g].cls : 'none') !== lastCls); if (i < 0) i = 0
  return [deck.main.splice(i, 1)[0], deck.side.shift()]
}

/* deck：上一局没发完的牌，接着发，打几局下来 24 把枪都用得到 */
export function setupDuel(state, { size = 1, deck = null, west = 0 } = {}) {
  state.mode = 'duel'; state.phase = 'buy'; state.phaseT = DUEL.opening; state.timeLeft = DUEL.round
  state.rd = { n: 0, size, first: DUEL.first, atk: 1, west, score: [0, 0], log: [], win: null, why: null, uid: 1, drops: [], order: [null, null], bag: [null, null], swapped: false, load: [null, null], deck: deck || { main: [], side: [] }, bomb: { st: 'none', id: 0, pos: [0, -99, 0], site: null, t: 0 }, zone: null }
  return state.rd
}

export function createDuel(world, state, { place, hold }) {
  const rd = state.rd, D = world.duel, [sx, sz] = world.size, X = (x) => x - sx / 2, Z = (y) => sz / 2 - y
  const alive = (t) => state.players.filter((p) => p.team === t && p.alive), endOf = (t) => (rd.west === t ? 'west' : 'east')
  const pens = Object.fromEntries(['west', 'east'].map((k) => [k, D.pens[k].map(([x0, y0, x1, y1]) => [X(x0), Z(y1), X(x1), Z(y0)])]))
  const heart = [X(D.zone[0]), world.groundAt(X(D.zone[0]), Z(D.zone[1]), 1.2, 0.1), Z(D.zone[1])], half = D.zone[2]
  const inZone = (p) => p.alive && Math.abs(p.pos[0] - heart[0]) < half && Math.abs(p.pos[2] - heart[2]) < half && Math.abs(p.pos[1] - heart[1]) < 1.6
  const inside = (team, x, z) => pens[endOf(team)].some((b) => x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3])
  const best = (p) => (p.load[0] ? 0 : p.load[1] ? 1 : 2)

  /* 开打前只能在自己的出发区里活动，走到边上就停住，可以贴着滑 */
  function pen(p, at) {
    if (state.phase !== 'buy' || inside(p.team, p.pos[0], p.pos[2]) || !inside(p.team, at[0], at[2])) return
    if (p.climb) { p.climb = null; p.pos = [...at]; p.vel = [0, 0, 0]; p.ground = false; return }
    if (inside(p.team, p.pos[0], at[2])) { p.pos[2] = at[2]; p.vel[2] = 0 } else if (inside(p.team, at[0], p.pos[2])) { p.pos[0] = at[0]; p.vel[0] = 0 } else { p.pos[0] = at[0]; p.pos[2] = at[2]; p.vel[0] = p.vel[2] = 0 }
  }

  function begin(ev) {
    rd.swapped = rd.n > 0 && rd.n % DUEL.swap === 0; if (rd.swapped) rd.west = 1 - rd.west
    rd.n++; rd.win = rd.why = null; rd.drops = []; rd.zone = null; rd.load = deal(state, rd.deck, rd.load[0] ? WEAPONS[rd.load[0]].cls : rd.n > 1 ? 'none' : ''); state.phase = 'buy'; state.phaseT = rd.n === 1 ? DUEL.opening : DUEL.ready; state.timeLeft = DUEL.round
    for (const t of [0, 1]) {
      const spots = D[endOf(t)], at = Math.floor(rand(state) * spots.length)
      state.players.filter((p) => p.team === t).forEach((p, i) => {
        const [bx, by] = spots[(i + at) % spots.length], x = X(bx), z = Z(by), y = world.groundAt(x, z, world.navY, BODY.radius)
        p.load = withKnife(rd.load); place(p, { x, y, z, yaw: endOf(t) === 'west' ? -Math.PI / 2 : Math.PI / 2 })
        p.invuln = 0; p.cur = best(p); hold(p, p.cur, true); p.last = p.cur ? 2 : 1; p.use = null; p.ready = false; p.streak = 0; p.near = 0; p.got = 0
      })
    }
    ev.push({ t: 'round', n: rd.n, swapped: rd.swapped }); for (const p of state.players) ev.push({ t: 'spawn', id: p.id })
  }

  /* team 是 null：两边血量也一样，这回合不算 */
  function finish(team, why, ev) {
    if (state.phase !== 'live') return
    state.phase = 'after'; state.phaseT = DUEL.after; rd.win = team; rd.why = why; if (team !== null) { rd.score[team]++; rd.log.push([team, why]) }
    ev.push({ t: 'over', team, why })
  }
  const health = (t) => alive(t).reduce((a, p) => a + Math.ceil(p.hp) + Math.ceil(p.armor), 0)

  function overtime(ev) {
    const z = rd.zone, on = [0, 1].map((t) => alive(t).filter(inZone).length); z.t = Math.max(0, z.t - DT)
    z.by = on[0] && on[1] ? 'both' : on[0] ? 0 : on[1] ? 1 : null
    // 只有一队在里面才走进度；换人占从头来，走出去慢慢退
    if (z.by === 0 || z.by === 1) { if (z.team !== z.by) { z.k -= DT * 2; if (z.k <= 0) { z.k = 0; z.team = z.by; ev.push({ t: 'taking', team: z.by }) } } else z.k += DT } else if (z.by === null) z.k = Math.max(0, z.k - DT)
    if (z.k >= DUEL.hold) return finish(z.team, 'zone', ev)
    if (z.t <= 0 && (z.by === null || z.by !== z.team)) { const [a, b] = [health(0), health(1)]; finish(a === b ? null : a > b ? 0 : 1, 'hp', ev) }      // 时间到了但正有人占着：让他占完
  }

  function tick(ev) {
    if (!rd.n) return begin(ev)
    state.phaseT = Math.max(0, state.phaseT - DT)
    if (state.phase === 'buy') { if (state.phaseT <= 0) { state.phase = 'live'; ev.push({ t: 'go' }) } } else if (state.phase === 'live') {
      const a = alive(0).length, b = alive(1).length
      if (!a || !b) return finish(a ? 0 : b ? 1 : null, 'kill', ev)
      if (rd.zone) return overtime(ev)
      state.timeLeft = Math.max(0, state.timeLeft - DT)
      if (state.timeLeft <= 0) { rd.zone = { pos: heart, half, t: DUEL.over, k: 0, team: null, by: null }; ev.push({ t: 'zone', pos: heart }) }
    } else if (state.phase === 'after' && state.phaseT <= 0) {
      const top = rd.score[0] > rd.score[1] ? 0 : 1
      if (rd.score[top] >= rd.first) { state.phase = 'end'; state.winner = top; ev.push({ t: 'end', team: top }) } else begin(ev)
    }
  }
  /* 倒下的人手里的枪掉在脚边。大家的枪都一样，不用捡 */
  function killed(v, by) {
    const g = v.load[v.cur] && v.cur < 2 ? v.load[v.cur] : v.load[0] || v.load[1], y = world.groundAt(v.pos[0], v.pos[2], v.pos[1] + 0.5, 0.1), a = v.yaw + 0.8, x = v.pos[0] - Math.sin(a) * 0.5, z = v.pos[2] - Math.cos(a) * 0.5
    if (g) rd.drops.push({ uid: rd.uid++, gun: g, mag: 0, pos: world.blocked(x, z, v.pos[1] + 0.2, v.pos[1] + 0.8, 0.1) ? [v.pos[0], y, v.pos[2]] : [x, world.groundAt(x, z, v.pos[1] + 0.5, 0.1), z], from: v.id, wait: 0, age: 0 })
    v.use = null; if (by && by.team !== v.team) by.got = (by.got || 0) + 1
  }
  /* 快捷消息和 5v5 一样由 chat.js 处理 */
  function act(p, c, ev) { if (c.say && typeof c.say.k === 'string' && state.tick - (p.said ?? -99) > 20) { p.said = state.tick; ev.push({ t: 'say', id: p.id, k: c.say.k, at: c.say.at }) } return false }
  return { duel: true, tick, act, killed, pen, pens, inside, inZone, heart, wanted: () => false, siteAt: () => null, box: {}, carries: () => false }
}
