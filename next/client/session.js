/* 对局会话：客户端只认识 send / advance / state / events。
 * 现在由本机充当主机；以后换成 WebSocket 或 WebRTC 实现同样的接口即可，画面与手感代码不用改。 */
import { DT, MATCH, SOUND } from '../core/constants.js'
import { createWorld } from '../core/world.js'
import { createNav } from '../core/nav.js'
import { createBot, crowdOf } from '../core/bot.js'
import { addPlayer, createSim, createState } from '../core/sim.js'
import { WEAPONS, withKnife } from '../core/weapons.js'
import { NAKED, RULES, setupRounds } from '../core/rounds.js'
import { createTeam } from '../core/tactics.js'
import { RAD, wrap } from '../core/math.js'

/* 接回旧存档：那时还没有刀，也没有这些新字段 */
const renew = (p) => { p.load = withKnife(p.load); p.mags = [p.mags[0] || 0, p.mags[1] || 0, 0]; p.last ??= p.cur ? 0 : 1 }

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
    this.sim = createSim(this.world, this.state)
    this.teams = [0, 1].map((t) => createTeam(this.sim, this.nav, this.layout, t, level, seed + 31 * t))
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
      this.listen(ev)
      this.events.push(...ev)
    }
    return this.acc / DT
  }
  /* 每个 AI 听见、感觉到什么：和真人耳机里的一样，隔墙也听得到，队友的动静不当成敌人 */
  listen(ev) {
    const P = this.state.players, mate = (a, b) => this.teams && P[a - 1].team === P[b - 1]?.team
    for (const e of ev) {
      const [pos, far, kind] = e.t === 'shot' ? [e.from, WEAPONS[e.gun].loud * SOUND.gun, 'shot'] : e.t === 'step' && e.loud ? [e.pos, SOUND.step, 'step'] : e.t === 'land' && !(e.v < 3) ? [e.pos, SOUND.land, 'step'] : e.t === 'slide' ? [e.pos, SOUND.slide, 'step'] : e.t === 'reload' ? [P[e.id - 1].pos, SOUND.reload, 'reload'] : []
      if (pos) this.bots.forEach((b, i) => { if (e.id !== i + 2 && !mate(e.id, i + 2)) b.hear(pos, far, { who: e.id, kind }) })
      if (e.t === 'hit' && e.by && e.id > 1 && !e.kill) this.bots[e.id - 2].struck(P[e.by - 1])
    }
  }
  drain() { const e = this.events; this.events = []; return e }
}
