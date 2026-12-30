/* 地上的枪：松手、飞出去、落地、够不够得着、捡起来。普通模式（rounds.js）和单挑（duel.js）用同一套，丢枪、捡枪、弹药在哪个模式里都一样。
 * 一把枪带着自己剩下的子弹：mag 是弹匣里的，spare 是备弹，换到谁手里都还是这么多。飞行和碰撞在 toss.js。 */
import { BODY, BTN, DT } from './constants.js'
import { WEAPONS } from './weapons.js'
import { lerp } from './math.js'
import { TOSS, advance, lay, toss } from './toss.js'

export const GRAB = 1.6                        // 脚边多近算够得着
export const best = (p) => (p.load[0] ? 0 : p.load[1] ? 1 : 2)
export const near = (p, pos, r) => Math.hypot(p.pos[0] - pos[0], p.pos[2] - pos[2]) < r && Math.abs(p.pos[1] - pos[1]) < 1.3
export const eyeOf = (p) => [p.pos[0], p.pos[1] + lerp(BODY.eyeStand, BODY.eyeCrouch, p.crouch || 0), p.pos[2]]
export const far = (p, g) => Math.hypot(p.pos[0] - g.pos[0], p.pos[2] - g.pos[2])

/* rd.drops 是地上的枪；lost 在一把枪离手时叫一声（普通模式用它来作废退款） */
export function createLoot(world, state, hold, { lost = () => {} } = {}) {
  const rd = state.rd
  /* 从手里出去，之后每个 tick 由 toss.js 推进。how：force 是正常扔的几成，换下来的旧枪只是放到脚边；limp 是倒下时松手 */
  function leave(p, gun, mag, how) {
    const k = WEAPONS[gun].slot, g = { uid: rd.uid++, gun, mag, spare: p.load[k] === gun ? p.spare?.[k] : undefined, from: p.id, wait: 0.7, age: 0, limp: !!how.limp }
    toss(g, gun, p, eyeOf(p), state, world, how); rd.drops.push(g); if (rd.drops.length > 24) rd.drops.shift(); return g
  }
  /* 把手里的枪顺着视线扔出去，抬头扔得高，低头就在脚边；刀丢不掉 */
  function drop(p, ev) {
    const k = p.cur; if (k > 1 || !p.load[k]) return null
    lost(p, k); const g = leave(p, p.load[k], p.mag, { force: 1 }); p.load[k] = null; hold(p, best(p)); p.equipT += TOSS.hand; p.mags[k] = 0; if (p.spare) p.spare[k] = 0; ev.push({ t: 'drop', id: p.id, gun: g.gun, uid: g.uid, pos: g.pos }); return g
  }
  /* 往前推进一个 tick；碰出声响时报一个事件 */
  function fly(g, id, from, ev) {
    if (g.still) return void advance(g, id, world)
    const h = advance(g, id, world); if (h) ev.push({ t: 'thud', id: from, item: id, v: h.v, slide: h.slide, mat: h.mat, n: h.n, limp: !!g.limp, pos: [...g.pos] })
    return g.still
  }
  /* 所有地上的枪走一个 tick。canReach 落在谁也上不去的地方，AI 就不惦记了 */
  function tick(ev, canReach, each) {
    for (const g of [...rd.drops]) {
      g.age += DT; if (g.wait > 0) g.wait -= DT; if (!g.q) lay(g, g.gun, g.pos, g.uid * 2.4)
      if (fly(g, g.gun, g.from, ev) && canReach) g.off = !canReach(g.pos)
      each?.(g)
    }
  }
  function equip(p, item, mag = WEAPONS[item].mag, spare) { const k = WEAPONS[item].slot; p.load[k] = item; if (p.cur !== k) hold(p, k); p.mags[k] = mag; if (p.spare) p.spare[k] = spare ?? WEAPONS[item].spare; hold(p, k, true) }
  function take(p, g, ev) {
    const k = WEAPONS[g.gun].slot, held = p.cur === k; let out = 0; lost(p, k)
    rd.drops.splice(rd.drops.indexOf(g), 1); if (p.load[k]) { const o = leave(p, p.load[k], held ? p.mag : p.mags[k], { force: 0.22 }); if (held) out = o.uid }      // out：换下来的那把刚才就拿在手里
    equip(p, g.gun, g.mag, g.spare); ev.push({ t: 'take', id: p.id, gun: g.gun, out })
  }

  /* 真人队友就在枪旁边、而且更近：让他先挑几秒。他已经有主武器、又站着不拿，就不等了 */
  const wanted = (p, g) => g.age < (g.from && state.players.find((q) => q.id === g.from)?.team === p.team ? 9 : 5) && state.players.some((q) => q !== p && !q.isBot && q.alive && q.team === p.team && far(q, g) < (q.load[0] ? 2.5 : 5) && far(q, g) < far(p, g))

  /* 够得着的枪：脚边的，或者两米多以内正看着的 */
  function reachable(p) {
    const e = eyeOf(p), f = [-Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), -Math.cos(p.yaw) * Math.cos(p.pitch)]; let g = null, bs = 9
    for (const q of rd.drops) {
      if (q.wait > 0) continue
      const d = [q.pos[0] - e[0], q.pos[1] + 0.12 - e[1], q.pos[2] - e[2]], l = Math.hypot(...d) || 1, c = (d[0] * f[0] + d[1] * f[1] + d[2] * f[2]) / l, foot = near(p, q.pos, GRAB), aim = c > 0.94 && l < 3.1
      if (!foot && !aim) continue
      const v = far(p, q) - (aim ? 2.5 * (c - 0.6) : 0); if (v >= bs) continue
      if (!foot || far(p, q) > 1) { const u = d.map((k) => k / l); if (world.raycast(e, u, l).t < l - 0.25) continue }      // 隔着墙的不算
      bs = v; g = q
    }
    return g
  }
  /* 拾取键：press 刚按下，tap 短按后松开 */
  function useKey(p, b) { const use = !!(b & BTN.USE), press = use && !p.useHeld, tap = !use && p.useHeld && p.useT < 0.25; p.useT = use ? (press ? 0 : p.useT + DT) : p.useT || 0; p.useHeld = use; return { use, press, tap } }
  /* 按了就捡；那一格空着的话，开打以后走上去就自己捡起来 */
  function grab(p, { press, tap }, ev) {
    const g = reachable(p); p.near = g ? g.uid : 0
    if (!g || !(press || tap || (!p.load[WEAPONS[g.gun].slot] && g.from !== p.id && state.phase === 'live' && near(p, g.pos, 1.1) && !(p.isBot && wanted(p, g))))) return false
    take(p, g, ev); return true
  }
  /* 倒下时松手 */
  const spill = (v, k) => v.load[k] && leave(v, v.load[k], v.cur === k ? v.mag : v.mags[k], { limp: true })
  return { leave, drop, fly, tick, equip, take, wanted, reachable, useKey, grab, spill }
}
