/* 5v5 爆破的规则：回合、经济、买枪、装弹拆弹、掉落的枪。
 * 只改 state（纯数据），由 sim.js 每个 tick 调用；死斗用不到这个文件。
 * team 是固定的两队（0 是玩家这边），rd.atk 是本回合进攻的那一队，换边只改这个数。 */
import { BODY, BTN, DT } from './constants.js'
import { WEAPONS } from './weapons.js'
import { clamp, lerp, rand } from './math.js'

export const RULES = {
  buy: 15, ready: 2, round: 100, fuse: 40, plant: 4, defuse: 7, after: 5,              // 秒；ready：真人都准备好以后还剩几秒
  start: 800, cap: 9000, win: 3000, loss: [1900, 2400, 2900], kill: 200, planted: 300, extra: 5000,      // 钱；extra 是加时每回合的钱
  reach: 1.5, grab: 1.6, blast: [9, 24],                                              // 拆弹、捡东西的距离；爆炸在 9 米内必死，24 米外没事
}
export const PRICE = {
  p9: 0, s2: 300, f18: 450, m8: 500, e50: 700, r44: 800,
  m11: 1100, u45: 1300, s9: 1600, p90: 2350, g12: 850, a12: 1850,
  b5: 2050, f7: 2050, d8: 2250, nx4: 2900, kv7: 2900, g5: 3100,
  l7: 950, m91: 2400, x50: 4700, s20: 5000, h2: 1600, h6: 3200, light: 400, heavy: 1000,
}
export const ARMOR = { light: 25, heavy: 50 }
export const NAKED = [null, 'p9']
export const sideOf = (state, team) => (state.rd.atk === team ? 'atk' : 'def')
export const isAtk = (state, p) => p.team === state.rd.atk
export const total = (first) => (first - 1) * 2                                      // 常规时间一共几回合

export function setupRounds(state, { first = 13, atk = 0 } = {}) {
  state.mode = 'bomb'; state.phase = 'buy'; state.phaseT = RULES.buy; state.timeLeft = RULES.round
  state.rd = { n: 0, first, atk, score: [0, 0], loss: [0, 0], log: [], win: null, why: null, uid: 1, drops: [], order: [null, null], swapped: false, bomb: { st: 'none', id: 0, pos: [0, 0, 0], site: null, t: 0, half: false, wait: 0 } }
  return state.rd
}

export function createRounds(world, state, { place, draw, hurt }) {
  const rd = state.rd, { sites, teams, size } = world.bomb, X = (x) => x - size[0] / 2, Z = (y) => size[1] / 2 - y
  const box = Object.fromEntries(Object.entries(sites).map(([k, [x0, y0, x1, y1]]) => [k, [X(x0), Z(y1), X(x1), Z(y0)]]))
  const alive = (t) => state.players.filter((p) => p.team === t && p.alive)
  const pay = (p, n) => { p.money = clamp(p.money + n, 0, RULES.cap) }
  const siteAt = (pos) => { for (const k in box) { const b = box[k]; if (pos[0] >= b[0] && pos[0] <= b[2] && pos[2] >= b[1] && pos[2] <= b[3]) return k } return null }
  const near = (p, pos, r) => Math.hypot(p.pos[0] - pos[0], p.pos[2] - pos[2]) < r && Math.abs(p.pos[1] - pos[1]) < 1.3

  function strip(p) { p.load = [...NAKED]; p.mags = [0, WEAPONS.p9.mag]; p.armor = 0; p.cur = 1 }

  function begin(ev) {
    const T = total(rd.first), over = rd.n >= T
    rd.swapped = false
    if (rd.n && (rd.n === T / 2 || over)) { rd.atk = 1 - rd.atk; rd.loss = [0, 0]; rd.swapped = true; for (const p of state.players) { strip(p); p.money = over ? RULES.extra : RULES.start } }
    rd.n++; rd.win = rd.why = null; rd.drops = []; rd.order = [null, null]
    state.phase = 'buy'; state.phaseT = RULES.buy; state.timeLeft = RULES.round
    for (const t of [0, 1]) {
      const spots = teams[sideOf(state, t)], start = Math.floor(rand(state) * spots.length)
      state.players.filter((p) => p.team === t).forEach((p, i) => {
        if (!p.alive || rd.n === 1) strip(p)
        const s = spots[(i + start) % spots.length], x = X(s[0]), z = Z(s[1]), y = world.groundAt(x, z, world.navY, BODY.radius), armor = p.armor
        place(p, { x, y, z, yaw: sideOf(state, t) === 'atk' ? -Math.PI / 2 : Math.PI / 2 })
        p.armor = armor; p.invuln = 0; p.cur = p.load[0] ? 0 : 1; draw(p); p.bag = []; p.use = null; p.ready = false; p.got = 0; p.streak = 0; p.near = 0
      })
    }
    const a = alive(rd.atk), c = a[Math.floor(rand(state) * a.length)]
    rd.bomb = { st: 'held', id: c?.id || 0, pos: c ? [...c.pos] : [0, 0, 0], site: null, t: 0, half: false, wait: 0 }
    ev.push({ t: 'round', n: rd.n, swapped: rd.swapped })
    for (const p of state.players) ev.push({ t: 'spawn', id: p.id })
  }

  function finish(team, why, ev) {
    if (state.phase !== 'live') return
    state.phase = 'after'; state.phaseT = RULES.after; rd.win = team; rd.why = why; rd.score[team]++; rd.log.push([team, why])
    const lose = 1 - team; rd.loss[team] = 0; rd.loss[lose]++
    for (const p of state.players) { p.use = null; pay(p, p.team === team ? RULES.win : RULES.loss[Math.min(rd.loss[lose], RULES.loss.length) - 1]) }
    ev.push({ t: 'over', team, why })
  }

  /* ---------- 买枪 ---------- */
  const undo = (p, f) => { const i = p.bag.findIndex(f); if (i < 0) return false; const [b] = p.bag.splice(i, 1); p.money += b.cost; if (b.slot === undefined) p.armor = b.old; return b }
  function buy(p, what, ev) {
    if (typeof what !== 'string' || state.phase !== 'buy') return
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
      p.cur = p.load[0] ? 0 : 1; draw(p); return ev.push({ t: 'sold', id: p.id, item })
    }
    if (had === item) return
    if (p.money + (old?.cost || 0) < cost) return ev.push({ t: 'deny', id: p.id })
    let before = had
    if (old) { undo(p, (b) => b === old); before = old.old } else if (slot === 0 && had) { leave(p, had, p.cur === 0 ? p.mag : p.mags[0], 1.2); before = null }      // 换下来的旧枪留在脚边，队友可以拿
    if (cost) { p.bag.push({ item, cost, slot, old: before }); p.money -= cost }
    p.load[slot] = item; p.mags[slot] = WEAPONS[item].mag; p.cur = slot; draw(p); ev.push({ t: 'buy', id: p.id, item })
  }

  /* ---------- 掉落与拾取 ---------- */
  /* 往前方丢出去，撞墙就落在墙边 */
  function throwTo(p, far) {
    const d = [-Math.sin(p.yaw), 0, -Math.cos(p.yaw)], o = [p.pos[0], p.pos[1] + 1, p.pos[2]], l = Math.max(0, Math.min(far, world.raycast(o, d, far + 0.4).t - 0.35)), x = o[0] + d[0] * l, z = o[2] + d[2] * l
    const y = world.groundAt(x, z, p.pos[1] + 1, 0.1); return y < p.pos[1] - 4 ? [...p.pos] : [x, y, z]
  }
  function leave(p, gun, mag, far) { const g = { uid: rd.uid++, gun, mag, pos: throwTo(p, far), from: p.id, wait: 0.7 }; rd.drops.push(g); if (rd.drops.length > 24) rd.drops.shift(); return g }
  function drop(p, ev) {
    if (p.cur === 0 && p.load[0]) {
      const i = p.bag.findIndex((b) => b.slot === 0); if (i >= 0) p.bag.splice(i, 1)      // 送给队友的枪不能再退钱
      const g = leave(p, p.load[0], p.mag, 3.4); p.load[0] = null; p.mags[0] = 0; p.cur = 1; draw(p); ev.push({ t: 'drop', id: p.id, gun: g.gun, pos: g.pos })
      if (state.phase === 'buy') {                                                       // 买枪阶段大家都站着不动：落在队友身边，还没有主武器的队友直接接住
        const q = alive(p.team).filter((k) => k !== p && !k.load[0]).sort((a, b) => far(a, g) - far(b, g))[0]; if (q && far(q, g) < 3.2) take(q, g, ev)
      }
    } else if (rd.bomb.st === 'held' && rd.bomb.id === p.id) { Object.assign(rd.bomb, { st: 'loose', id: 0, pos: throwTo(p, 2.6), wait: 1.2, from: p.id }); ev.push({ t: 'bombdrop', id: p.id, pos: rd.bomb.pos }) }
  }
  const far = (p, g) => Math.hypot(p.pos[0] - g.pos[0], p.pos[2] - g.pos[2])
  function take(p, g, ev) {
    rd.drops.splice(rd.drops.indexOf(g), 1); if (p.load[0]) leave(p, p.load[0], p.cur === 0 ? p.mag : p.mags[0], 0.4)
    if (p.cur === 1) p.mags[1] = p.mag; p.load[0] = g.gun; p.mags[0] = g.mag; p.cur = 0; draw(p); ev.push({ t: 'take', id: p.id, gun: g.gun })
  }

  /* 旁边有真人队友时，AI 不跟他抢地上的枪 */
  const wanted = (p, g) => state.players.some((q) => q !== p && !q.isBot && q.alive && q.team === p.team && far(q, g) < 5)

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

  /* 每个活着的玩家每个 tick 一次；返回 true 表示正忙着装弹或拆弹，不能走也不能开枪 */
  function act(p, c, ev) {
    if (c.order !== undefined) { rd.order[p.team] = c.order ? { k: c.order, by: p.id, at: state.tick, pos: [...p.pos] } : null; ev.push({ t: 'order', id: p.id, k: c.order }) }
    if (c.buy) buy(p, c.buy, ev)
    const b = c.buttons, use = !!(b & BTN.USE), press = use && !p.useHeld, tap = !use && p.useHeld && p.useT < 0.25, B = rd.bomb; p.useT = use ? (press ? 0 : p.useT + DT) : p.useT || 0; p.useHeld = use
    if (b & BTN.DROP && !p.dropHeld) drop(p, ev); p.dropHeld = !!(b & BTN.DROP)
    const g = reachable(p), grab = () => { p.near = g ? g.uid : 0; if (!g || !(press || tap || (!p.load[0] && g.from !== p.id && state.phase === 'live' && near(p, g.pos, 1.1) && !(p.isBot && wanted(p, g))))) return false; const i = p.bag.findIndex((b) => b.slot === 0); if (i >= 0) p.bag.splice(i, 1); take(p, g, ev); return true }
    if (state.phase === 'buy') { if (!grab() && press) p.ready = true; return false }
    if (state.phase !== 'live') { p.use = null; if (state.phase === 'after') grab(); return false }
    const plant = B.st === 'held' && B.id === p.id && siteAt(p.pos), defuse = B.st === 'live' && !isAtk(state, p) && near(p, B.pos, RULES.reach)
    if (use && p.ground && !p.climb && (plant || defuse)) {
      const k = plant ? 'plant' : 'defuse'
      if (p.use?.k !== k) { if (!press && !p.isBot) return false; p.use = { k, t: k === 'defuse' && B.half ? RULES.defuse / 2 : 0 }; p.reloadT = 0; ev.push({ t: k + 'ing', id: p.id, pos: [...p.pos] }) }
      p.use.t += DT
      if (k === 'plant' && p.use.t >= RULES.plant) {
        Object.assign(B, { st: 'live', id: 0, pos: [p.pos[0] - Math.sin(p.yaw) * 0.35, p.pos[1], p.pos[2] - Math.cos(p.yaw) * 0.35], site: plant, t: RULES.fuse, half: false, by: p.id, beep: 0 }); p.use = null
        for (const q of state.players) if (isAtk(state, q)) pay(q, RULES.planted)
        ev.push({ t: 'planted', id: p.id, site: plant, pos: B.pos })
      } else if (k === 'defuse') {
        if (p.use.t >= RULES.defuse / 2) B.half = true
        if (p.use.t >= RULES.defuse) { B.st = 'safe'; p.use = null; ev.push({ t: 'defused', id: p.id, pos: B.pos }); finish(p.team, 'defuse', ev) }
      }
      return !!p.use
    }
    if (p.use) { ev.push({ t: 'stop', id: p.id }); p.use = null }
    if (B.st === 'loose' && isAtk(state, p) && near(p, B.pos, RULES.grab) && !(B.wait > 0 && B.from === p.id)) { Object.assign(B, { st: 'held', id: p.id }); ev.push({ t: 'bombtake', id: p.id }) }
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
  }

  /* 每个 tick 结算一次 */
  function tick(ev) {
    if (!rd.n) return begin(ev)
    state.phaseT = Math.max(0, state.phaseT - DT)
    for (const g of rd.drops) if (g.wait > 0) g.wait -= DT
    const B = rd.bomb, D = 1 - rd.atk; if (B.wait > 0) B.wait -= DT
    if (B.st === 'held') { const c = state.players.find((p) => p.id === B.id); if (c?.alive) B.pos = [...c.pos]; else { B.st = 'loose'; B.id = 0; B.pos = [B.pos[0], Math.max(-1, world.groundAt(B.pos[0], B.pos[2], B.pos[1] + 0.5, 0.1)), B.pos[2]]; ev.push({ t: 'bombdrop', id: 0, pos: B.pos }) } }
    if (state.phase === 'buy') {
      const men = state.players.filter((p) => !p.isBot)
      if (men.length && men.every((p) => p.ready) && state.phaseT > RULES.ready) state.phaseT = RULES.ready
      if (state.phaseT <= 0) { state.phase = 'live'; ev.push({ t: 'go' }) }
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

  /* 有人倒下：主武器掉在原地，进攻方的包也会在下一个 tick 掉下 */
  function killed(v, by) {
    if (v.load[0]) leave(v, v.load[0], v.cur === 0 ? v.mag : v.mags[0], 0.5)
    v.use = null; if (by && by.team !== v.team) { by.got = (by.got || 0) + 1; if (state.phase === 'live') pay(by, RULES.kill) }
  }
  return { wanted, tick, act, killed, siteAt, box }
}
