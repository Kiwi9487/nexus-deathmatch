/* 感官：把「世界里发生的事」变成「这个人注意到了什么」。眼睛看屏幕、耳朵听脚步和枪声、抽空扫一眼小地图、听队友报点。
 * 每个人的屏幕和耳机都一样，差别在于：多久注意到、能不能听出方向和远近、多久看一次小地图、同时能顾几件事。
 * 所有结论都记成 contact（我觉得某处有敌人）：{ who, pos, t, sure, src, n }，判断和走位只能用这些，不能直接读敌人的真实位置。 */
import { DT } from './constants.js'
import { clamp, lerp, rand, wrap } from './math.js'
import { eyeHeight, hitboxes } from './sim.js'

const RAD = Math.PI / 180
/* 屏幕的一半有多宽、多高（弧度），所有档位都一样 */
export const SCREEN = { w: 50 * RAD, h: 32 * RAD }
/* react 正盯着那里时从出现到认出来的秒数；edge 在屏幕边上时慢几倍；small 四十米外时慢几倍；tunnel 正在打别人时，注意到第二个人慢几倍；
 * miss 走神没看见、要多等一会儿的概率；keep 人躲到墙后还记得盯着那里多久
 * ear 听见一步算多少「确定」（到 1 才当回事）；angle 听声音方向的误差（度）；range 远近的误差（比例）
 * map 隔多久看一眼小地图；call 队友报点听进去的概率；num 同时记得住几处敌人；fade 记多久 */
export const SENSE = {
  easy: { react: [0.32, 0.5], edge: 1.9, small: 1.5, tunnel: 2.2, miss: 0.09, keep: 0.2, ear: 0.34, angle: 26, range: 0.5, map: [9, 22], call: 0.45, num: 1, fade: 5 },
  normal: { react: [0.28, 0.42], edge: 1.8, small: 1.5, tunnel: 1.8, miss: 0.07, keep: 0.28, ear: 0.55, angle: 14, range: 0.33, map: [5, 11], call: 0.75, num: 2, fade: 8 },
  hard: { react: [0.22, 0.34], edge: 1.45, small: 1.3, tunnel: 1.45, miss: 0.03, keep: 0.38, ear: 0.85, angle: 7, range: 0.2, map: [2.6, 6], call: 0.93, num: 3, fade: 12 },
  elite: { react: [0.17, 0.27], edge: 1.25, small: 1.18, tunnel: 1.25, miss: 0.01, keep: 0.45, ear: 1.1, angle: 4, range: 0.12, map: [1.6, 3.8], call: 1, num: 5, fade: 16 },
}

export function createSenses(sim, r, level, { enemy, me }) {
  const W = sim.world, S = SENSE[level], R = (a, b) => a + rand(r) * (b - a), N = () => (rand(r) + rand(r) + rand(r) - 1.5) / 0.75
  let see = {}, list = {}, now = 0, mapT = R(...S.map)
  const clear = (o, t) => { const d = [t[0] - o[0], t[1] - o[1], t[2] - o[2]], l = Math.hypot(...d) || 1; return W.raycast(o, [d[0] / l, d[1] / l, d[2] / l], l).t >= l - 0.1 }

  /* 这一刻屏幕里露出来的敌人，以及每个人注意到了多少。look：{ foe 正在打的人, blind 手停着在看小地图, hint 觉得敌人在哪个方向 } */
  function eyes(p, secs, { foe = null, blind = false, hint = null, still = 0 } = {}) {
    const o = [p.pos[0], p.pos[1] + eyeHeight(p), p.pos[2]], out = []
    for (const q of sim.state.players) {
      if (!q.alive || !enemy(q)) { delete see[q.id]; continue }
      const dx = q.pos[0] - o[0], dz = q.pos[2] - o[2], d = Math.hypot(dx, dz), yaw = Math.atan2(-dx, -dz), off = Math.abs(wrap(yaw - p.yaw)); let e = see[q.id], on = false
      if ((off < SCREEN.w && Math.abs(Math.atan2(q.pos[1] + 1.2 - o[1], d) - p.pitch) < SCREEN.h) || d < 1.3) { const hb = hitboxes(q); on = clear(o, hb.head.c) || clear(o, hb.body.b) || (d < 25 && clear(o, hb.legs.b)) }
      if (on) {
        if (!e) { e = see[q.id] = { ev: 0, gap: 0, need: R(...S.react) * (0.92 + rand(r) * 0.16) + (rand(r) < S.miss ? R(0.25, 0.7) : 0), t: 0 } }
        e.gap = 0; e.t += secs; e.pos = [...q.pos]; e.vel = [...q.vel]; e.d = d
        const move = Math.hypot(q.vel[0], q.vel[2]) > 1.5, shooting = q.sinceShot < 0.25
        const k = lerp(1, S.edge, clamp((off / RAD - 8) / 40, 0, 1)) * lerp(1, S.small, clamp((d - 14) / 30, 0, 1)) * (foe && foe !== q ? S.tunnel : 1) * (blind ? 1.5 : 1) * (shooting ? 0.7 : move ? 0.9 : 1.15) * (hint !== null && Math.abs(wrap(yaw - hint)) < 0.35 ? 0.75 : 1) * (still > 0.8 && off < 0.3 ? 0.82 : 1)
        e.ev += secs / (e.need * k)
      } else if (e) { e.gap += secs; if (e.gap > S.keep) { e.ev -= secs * 1.4; if (e.ev <= 0 || e.gap > 1.5) { delete see[q.id]; continue } } }
      if (!e) continue
      if (on && e.ev >= 1) { e.ev = Math.min(e.ev, 1.6); e.known = true; note({ who: q.id, pos: [...q.pos], sure: 1, src: 'see' }) }
      if (e.known && e.gap <= S.keep) out.push({ q, d, off, on, gap: e.gap, ghost: on ? null : [e.pos[0] + e.vel[0] * Math.min(e.gap, 0.25), e.pos[1], e.pos[2] + e.vel[2] * Math.min(e.gap, 0.25)] }); else if (e.known && e.gap > S.keep) e.known = false
    }
    return out
  }

  /* 听见声音。range 是这种声音能传多远；who 是谁发出的，同一个人的连续几步会越听越准 */
  function hear(pos, range, { who = -1, kind = 'shot', busy = false, k = null, wall = null } = {}) {
    const p = me(); if (!p?.alive) return
    const dx = pos[0] - p.pos[0], dy = pos[1] - p.pos[1], dz = pos[2] - p.pos[2], d = Math.hypot(dx, dz); if (d > range || Math.abs(dy) > 12) return
    const soft = kind !== 'shot', loud = k ?? 1 - d / range; if (kind === 'draw' && S.ear < 0.8) return; if (soft && (busy || p.sinceShot < 0.35) && loud < 0.75) return                 // 自己在开枪，盖住了脚步
    wall ??= !clear([p.pos[0], p.pos[1] + 1.5, p.pos[2]], [pos[0], pos[1] + 1.2, pos[2]]); const key = who, c = list[key]
    if (c && c.src === 'see' && now - c.t < 0.6) return
    const fresh = !c || now - c.t > 4, h = fresh ? { who, first: now, ev: 0, ea: N(), er: N(), n: 0 } : c
    h.ev += soft ? S.ear * (0.35 + loud) * (wall ? 0.85 : 1) : 0.6 + S.ear; h.n++; h.ea *= 0.88; h.er *= 0.9                              // 多听几步，方向和远近都会更准
    const a = Math.atan2(-dx, -dz) + h.ea * S.angle * RAD * (wall ? 1.25 : 1), l = d * clamp(1 + h.er * S.range * (soft ? 1 : 1.2), 0.35, 1.9)
    Object.assign(h, { pos: [p.pos[0] - Math.sin(a) * l, p.pos[1] + dy * (S.angle < 10 ? 1 : 0.5), p.pos[2] - Math.cos(a) * l], t: now, src: kind, sure: clamp(h.ev, 0, 0.95), wall }); list[key] = h
    if (h.ev >= 1 && !h.told) { h.told = true; h.at = now }
  }
  /* 记一笔别处来的消息：看见、队友报点、小地图、被打的方向 */
  function note({ who, pos, sure = 0.8, src, age = 0 }) {
    const c = list[who], t = now - age; if (c && c.t > t && c.sure >= 0.7) return c
    const again = c && now - c.t < 3 && c.told; return list[who] = { who, pos: [...pos], t, src, sure, ev: 2, n: (c?.n || 0) + 1, first: again ? c.first : now, at: again ? c.at : now, told: true, ea: 0, er: 0 }
  }
  const forget = (who) => { delete list[who] }
  /* 目前觉得敌人在哪些地方，最要紧的排前面 */
  function contacts(p, age = S.fade) {
    return Object.values(list).filter((c) => c.told && now - c.t < age).map((c) => ({ ...c, age: now - c.t, d: Math.hypot(c.pos[0] - p.pos[0], c.pos[2] - p.pos[2]) })).sort((a, b) => a.d + a.age * 5 - b.d - b.age * 5).slice(0, S.num)
  }
  /* 该看小地图了没有。read 是小地图上现在有什么：队友最近看见的敌人 */
  function map(read, calm) {
    if ((mapT -= DT * (calm ? 1 : 0.35)) > 0) return false
    mapT = R(...S.map); for (const i of read) note({ who: i.id, pos: [i.pos[0] + R(-1, 1), i.pos[1], i.pos[2] + R(-1, 1)], sure: 0.85, src: 'map', age: i.age }); return true
  }
  const glance = (t) => { mapT = Math.min(mapT, t) }
  function tick() { now += DT; for (const k in list) if (now - list[k].t > S.fade) delete list[k] }
  return { eyes, hear, note, forget, contacts, map, glance, tick, reset() { see = {}; list = {}; mapT = R(...S.map) }, S, get now() { return now }, list: () => list }
}
