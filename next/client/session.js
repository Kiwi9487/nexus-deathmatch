/* 对局会话：客户端只认识 send / advance / state / events。
 * 现在由本机充当主机；以后换成 WebSocket 或 WebRTC 实现同样的接口即可，画面与手感代码不用改。 */
import { DT } from '../core/constants.js'
import { createWorld } from '../core/world.js'
import { createNav } from '../core/nav.js'
import { createBot } from '../core/bot.js'
import { addPlayer, createSim, createState } from '../core/sim.js'
import { WEAPONS } from '../core/weapons.js'
import layout from '../core/layout.json'

export class LocalSession {
  constructor() { this.world = createWorld(layout); this.nav = createNav(this.world); this.events = [] }
  start({ name, enemies, level, load }) {
    const seed = (Math.random() * 2 ** 31) | 0
    this.state = createState(seed); this.sim = createSim(this.world, this.state)
    this.me = addPlayer(this.state, 1, name, false, load)
    this.bots = enemies.map((n, i) => { addPlayer(this.state, i + 2, n, true); return createBot(this.sim, this.nav, i + 2, level, seed + i * 77) })
    for (const p of this.state.players) this.sim.spawn(p)
    this.events = []; this.acc = 0
  }
  /* 每个 tick 问客户端要一条指令；返回当前帧在两个 tick 之间的位置 */
  advance(dt, makeCmd) {
    this.acc = Math.min(this.acc + dt, DT * 8)
    while (this.acc >= DT) {
      this.acc -= DT
      for (const p of this.state.players) p.prev = { x: p.pos[0], y: p.pos[1], z: p.pos[2], recP: p.recP, recY: p.recY, crouch: p.crouch, ads: p.ads, yaw: p.yaw, pitch: p.pitch }
      const cmds = { 1: makeCmd() }
      this.bots.forEach((b, i) => { cmds[i + 2] = b.think() })
      const ev = this.sim.step(cmds)
      for (const e of ev) for (const [i, b] of this.bots.entries()) {
        if (e.id === i + 2) continue
        if (e.t === 'shot') b.hear(e.from, WEAPONS[e.gun].loud); else if (e.t === 'step' && e.loud) b.hear(e.pos, 11); else if (e.t === 'land') b.hear(e.pos, 9)
      }
      this.events.push(...ev)
    }
    return this.acc / DT
  }
  drain() { const e = this.events; this.events = []; return e }
}
