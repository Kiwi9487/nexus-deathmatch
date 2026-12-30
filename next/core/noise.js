/* 声音的规则：什么动作会出声、传多远、隔着墙还剩多少。
 * 玩家听到的脚步、AI 的听声辨位、小地图上的声圈都用这一份，改一处就全改。
 * 走路（静步）和蹲着走没有声音，对手在多近都听不到；跑起来才有，冲刺最响。
 * 距离是米，指空地上最远能听到的地方。 */
import { WEAPONS } from './weapons.js'
import { eyeHeight } from './sim.js'

export const NOISE = {
  jog: 20, run: 26, dash: 34,               // 脚步：没有加速的普通移动（包括开着镜快走）、奔跑、冲刺
  slide: 28, land: 24, drop: 32, climb: 16, // 滑铲；从跳跃的高度落地；从更高处摔下来；攀爬
  reload: 14, bolt: 14, spin: 24, draw: 8,  // 换弹、拉栓、机枪开转、掏枪
  plant: 24, defuse: 20,                    // 装包按键盘；动手拆包，守包的人听得见，所以可以假拆骗人出来
  thud: 16,                                 // 扔出去的枪或包第一次重重落地；人倒下时脱手的不算
  shot: 2.5,                                // 枪声：每把枪的 loud 乘上它。普通枪 75 米，带消音器的 35 到 45 米，重狙 150 米
}
export const HARD_LAND = 4.2, FALL = 8        // 落地速度低于前者没有声音（跳上高处、下台阶），高于后者算摔落
export const SURFACE = { metal: 1.2, water: 1.25, wood: 1.1, snow: 0.9 }
export const WALL = 0.65, WALL_SHOT = 0.8     // 中间隔着墙：能听到的距离乘上它

/* 一个事件会不会惊动别人：{ id, kind, pos, far } 或者 null */
export function noiseOf(e, state, world = null) {
  const p = state.players[e.id - 1], out = (kind, far, pos = e.pos || p?.pos) => (pos ? { id: e.id, kind, far, pos } : null)
  const floor = () => { const at = e.pos || p.pos; return SURFACE[world?.raycast([at[0], at[1] + 0.3, at[2]], [0, -1, 0], 0.6).mat] || 1 }
  switch (e.t) {
    case 'shot': return out('shot', WEAPONS[e.gun].loud * NOISE.shot, e.from)
    case 'step': return e.loud ? out('step', NOISE[['jog', 'run', 'dash'][e.run || 0]] * floor()) : null
    case 'slide': return out('slide', NOISE.slide * floor())
    case 'land': return e.v < HARD_LAND ? null : out('land', (e.v > FALL ? NOISE.drop : NOISE.land) * floor())
    case 'climb': return out('climb', NOISE.climb)
    case 'reload': case 'shell': case 'magin': return out('reload', NOISE.reload)
    case 'bolt': return out('bolt', NOISE.bolt)
    case 'spin': return out('spin', NOISE.spin)
    case 'draw': return out('draw', NOISE.draw)
    case 'planting': return out('plant', NOISE.plant)
    case 'thud': return p && !e.limp && e.n === 1 && e.v > 2.5 ? out('thud', NOISE.thud * (e.item === 'c4' ? 0.8 : 1) * (SURFACE[e.mat] || 1)) : null
    case 'defusing': return out('defuse', NOISE.defuse)
  }
  return null
}
/* 耳朵在 ear 处的人听到多少：1 是贴在耳边，0 是听不到。far 是算上墙以后还能传多远 */
export function heard(n, ear, world) {
  const dx = n.pos[0] - ear[0], dy = n.pos[1] + 1 - ear[1], dz = n.pos[2] - ear[2], d = Math.hypot(dx, dy, dz)
  if (d >= n.far) return { k: 0, d, far: n.far, wall: false }
  const wall = d > 0.5 && world.raycast(ear, [dx / d, dy / d, dz / d], d).t < d - 0.4, far = n.far * (wall ? (n.kind === 'shot' ? WALL_SHOT : WALL) : 1)
  return { k: Math.max(0, 1 - d / far), d, far, wall }
}
/* 把这一刻的动静告诉每个电脑对手；队友的不用管 */
export function tell(events, state, world, bots) {
  for (const e of events) {
    const n = noiseOf(e, state, world); if (!n) continue
    for (const b of bots) {
      const p = state.players[b.id - 1]; if (e.id === b.id || !p.alive || (p.team !== undefined && p.team === state.players[e.id - 1].team)) continue
      const h = heard(n, [p.pos[0], p.pos[1] + eyeHeight(p), p.pos[2]], world); if (h.k > 0) b.hear(n.pos, h.far, n.kind, { ...h, id: e.id })
    }
  }
}
