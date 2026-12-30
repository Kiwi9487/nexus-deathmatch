/* 对局会话：客户端只认识 send / advance / state / events。
 * 现在由本机充当主机；以后换成 WebSocket 或 WebRTC 实现同样的接口即可，画面与手感代码不用改。 */
import { DT, MATCH } from '../core/constants.js'
import { createWorld } from '../core/world.js'
import { createNav } from '../core/nav.js'
import { createBot, crowdOf } from '../core/bot.js'
import { addPlayer, createSim, createState } from '../core/sim.js'
import { WEAPONS, withKnife } from '../core/weapons.js'
import { tell } from '../core/noise.js'
import { NAKED, RULES, setupRounds } from '../core/rounds.js'
import { createTeam } from '../core/tactics.js'
import { setupDuel } from '../core/duel.js'
import { createPair } from '../core/pair.js'
import { RAD, wrap } from '../core/math.js'

/* 接回旧存档：那时还没有刀，也没有这些新字段 */
const renew = (p) => { p.load = withKnife(p.load); p.mags = [p.mags[0] || 0, p.mags[1] || 0, 0]; p.spare ||= p.load.map((g) => WEAPONS[g]?.spare || 0); p.last ??= p.cur ? 0 : 1; for (const k of ['spin', 'rev', 'heat', 'over']) p[k] ??= 0; p.hot ??= null }

export class LocalSession {
  setMap(layout) { this.layout = layout; this.world = createWorld(layout); this.nav = createNav(this.world); this.events = [] }
  /* 5v5 爆破：自己带四个 AI 队友，对面五个 AI。id 1 是自己，2 到 5 是队友，6 到 10 是对手 */
  startRounds({ name, mates, enemies, level, first, atk = 0 }, back = null) {
    const seed = (Math.random() * 2 ** 31) | 0, all = [...mates.map((n) => [n, 0]), ...enemies.map((n) => [n, 1])]
    this.state = createState(seed); setupRounds(this.state, { first, atk })
    this.me = addPlayer(this.state, 1, name, false, NAKED); this.me.team = 0
    all.forEach(([n, t], i) => { addPlayer(this.state, i + 2, n, true, NAKED).team = t })
    for (const p of this.state.players) Object.assign(p, { money: RULES.start, bag: [], use: null, armor: 0 })
    if (back) { Object.assign(this.state, back); this.me = this.state.players[0]; this.state.players.forEach(renew); this.state.rd.bag ||= [null, null] }
    this.sim = createSim(this.world, this.state); this.sim.rules.canReach = this.nav.reach
    this.teams = [0, 1].map((t) => createTeam(this.sim, this.nav, this.layout, t, level, seed + 31 * t))
    this.bots = all.map(([, t], i) => createBot(this.sim, this.nav, i + 2, level, seed + i * 77, this.teams[t]))
    this.events = []; this.acc = 0
  }
  /* 单挑：1v1 或者带一个 AI 队友的 2v2。id 1 是自己，接着是队友，再后面是对手。deck 是上一局没发完的枪，接着发 */
  startDuel({ name, mates, enemies, level, west, deck }, back = null) {
    const seed = (Math.random() * 2 ** 31) | 0, all = [...mates.map((n) => [n, 0]), ...enemies.map((n) => [n, 1])]
    this.state = createState(seed); setupDuel(this.state, { size: enemies.length, west, deck })
    this.me = addPlayer(this.state, 1, name, false, NAKED); this.me.team = 0
    all.forEach(([n, t], i) => { addPlayer(this.state, i + 2, n, true, NAKED).team = t })
    if (back) { Object.assign(this.state, back); this.me = this.state.players[0]; this.state.players.forEach(renew) }
    this.sim = createSim(this.world, this.state)
    this.teams = [0, 1].map((t) => createPair(this.sim, this.nav, this.layout, t, level, seed + 31 * t))
    this.bots = all.map(([, t], i) => createBot(this.sim, this.nav, i + 2, level, seed + i * 77, this.teams[t]))
    this.events = []; this.acc = 0
  }
  /* back：接着打的旧状态；电脑对手的想法不保存，从当前位置重新判断 */
  start({ name, enemies, load, levels }, back = null) {
    const seed = (Math.random() * 2 ** 31) | 0
    this.teams = null; this.state = createState(seed); this.sim = createSim(this.world, this.state)
    this.me = addPlayer(this.state, 1, name, false, load)
    const mix = back?.players.slice(1).map((p) => p.skill || 'normal') || levels || crowdOf(enemies.length, { seed })      // 各种水平的人随机混在一起，接回旧局时保持原来那批人
    this.bots = enemies.map((n, i) => { addPlayer(this.state, i + 2, n, true).skill = mix[i]; return createBot(this.sim, this.nav, i + 2, mix[i], seed + i * 77) })
    if (back) {
      Object.assign(this.state, back); this.me = this.state.players[0]; this.state.players.forEach(renew)
      for (const p of this.state.players) if (p.alive) p.invuln = Math.max(p.invuln, MATCH.invuln); else p.respawnT = Math.min(p.respawnT, 0.05)      // 镜头接不回阵亡画面，直接重生
    } else for (const p of this.state.players) this.sim.spawn(p)
    this.events = []; this.acc = 0
  }
  /* 每个 tick 问客户端要一条指令；返回当前帧在两个 tick 之间的位置 */
  advance(dt, makeCmd, settle) {
    this.acc = Math.min(this.acc + dt, DT * 8)
    while (this.acc >= DT) {
      this.acc -= DT
      for (const p of this.state.players) p.prev = { x: p.pos[0], y: p.pos[1], z: p.pos[2], recP: p.recP, recY: p.recY, crouch: p.crouch, ads: p.ads, low: p.low, yaw: p.yaw, pitch: p.pitch }
      const cmds = { 1: makeCmd() }
      this.teams?.forEach((t) => t.tick())
      this.bots.forEach((b, i) => { cmds[i + 2] = b.think() })
      const ev = this.sim.step(cmds)
      for (const e of ev) if (e.t === 'settle') {                                            // 压住的后坐力并进了视角：上一刻的数值同步改，插值出来的画面才不会跳
        const q = this.state.players[e.id - 1].prev; q.recP -= e.p; q.recY -= e.y; q.pitch += e.p * RAD; q.yaw = wrap(q.yaw + e.y * RAD)
        if (e.id === 1) settle?.(e.p * RAD, e.y * RAD)
      }
      if (this.teams) for (const e of ev) if (e.t === 'kill' || e.t === 'say') this.teams.forEach((t) => t.event(e))
      this.teams?.forEach((t) => { for (const q of t.talk.splice(0)) ev.push({ t: 'reply', id: q.id, k: q.k, at: q.at, n: typeof q.n === 'number' ? q.n : undefined, item: typeof q.n === 'string' ? q.n : undefined }) })      // 队友说的话，两队都有，画面那边按队伍过滤
      // 动静传到每个电脑对手耳朵里：能不能听到、隔不隔墙，都按 noise.js 的规则，和玩家听到的一样
      tell(ev, this.state, this.world, this.bots)
      for (const e of ev) if (e.t === 'hit' && e.by && e.id > 1 && !e.kill) this.bots[e.id - 2].struck(this.state.players[e.by - 1])
      this.events.push(...ev)
    }
    return this.acc / DT
  }
  drain() { const e = this.events; this.events = []; return e }
}
