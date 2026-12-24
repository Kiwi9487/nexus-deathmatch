/* AI 只产生输入指令，和真人走同一条通道；换成联机玩家时模拟代码不用改 */
import { BTN, DT, RIFLE } from './constants.js'
import { RAD, clamp, rand, wrap } from './math.js'
import { eyeHeight, hitboxes } from './sim.js'

const LEVEL = {
  easy: { react: 0.5, turn: 6, err: 2.8, track: 0.5, head: 0.03, burst: [2, 4], strafe: 0.25 },
  normal: { react: 0.34, turn: 9, err: 1.8, track: 0.7, head: 0.12, burst: [3, 6], strafe: 0.55 },
  hard: { react: 0.2, turn: 15, err: 1.0, track: 0.88, head: 0.38, burst: [3, 8], strafe: 0.8 },
}

export function createBot(sim, nav, id, level = 'normal', seed = 99) {
  const L = LEVEL[level], r = { seed }, R = (a, b) => a + rand(r) * (b - a)
  let seq = 0, path = [], goal = null, repath = 0, seenT = 0, lostT = 9, last = null, foe = null, aimHead = false
  let errX = 0, errY = 0, errT = 0, burst = 0, pause = 0, side = 1, sideT = 0, stop = 0, yaw = 0, pitch = 0, vy = 0, vp = 0, wasAlive = false, stuck = 0, look = 0, jump = 0, hold = 0
  return { think, hear }

  function me() { return sim.state.players.find((p) => p.id === id) }
  /* 听到枪声或脚步：只知道大概位置 */
  function hear(pos, dist) {
    const p = me()
    if (!p?.alive || seenT > 0) return
    const d = Math.hypot(pos[0] - p.pos[0], pos[2] - p.pos[2])
    if (d < dist) { last = [pos[0] + R(-1.5, 1.5), pos[1], pos[2] + R(-1.5, 1.5)]; lostT = 0; repath = 0 }
  }
  function sees(p, q) {
    const o = [p.pos[0], p.pos[1] + eyeHeight(p), p.pos[2]], hb = hitboxes(q.pos, q.yaw, q.crouch)
    for (const t of [hb.head.c, hb.body.b, hb.legs.b]) {
      const d = [t[0] - o[0], t[1] - o[1], t[2] - o[2]], l = Math.hypot(...d)
      if (Math.abs(wrap(Math.atan2(-d[0], -d[2]) - p.yaw)) > (seenT > 0 ? 1.7 : 1.05) && l > 2.5) continue
      if (sim.world.raycast(o, [d[0] / l, d[1] / l, d[2] / l], l).t >= l - 0.1) return true
    }
    return false
  }
  function think() {
    const p = me(), s = sim.state
    seq++
    if (!p?.alive) { wasAlive = false; return { seq, buttons: 0, yaw, pitch } }
    if (!wasAlive) { wasAlive = true; yaw = p.yaw; pitch = 0; path = []; last = null; lostT = 9; seenT = 0; repath = 0; vy = vp = 0; goal = null }
    let b = 0
    if (seq % 4 === 0) {
      let best = null, bd = 1e9
      for (const q of s.players) if (q.id !== id && q.alive && sees(p, q)) { const d = Math.hypot(q.pos[0] - p.pos[0], q.pos[2] - p.pos[2]); if (d < bd) { bd = d; best = q } }
      if (best) { if (foe !== best) { aimHead = rand(r) < L.head } foe = best } else foe = null
    }
    if (foe?.alive) { seenT += DT; lostT = 0; last = [...foe.pos] } else { seenT = Math.max(0, seenT - DT * 2); lostT += DT; foe = null }
    if (s.phase !== 'live') seenT = 0                          // 倒计时里不许预瞄，开战后双方同时开始反应

    let ty = yaw, tp = 0, want = null
    if (foe) {
      errT -= DT
      if (errT <= 0) { errT = R(0.25, 0.5); const m = L.err * (seenT < 0.5 ? 1.8 : 1); errX = R(-m, m); errY = R(-m, m) * 0.6 }
      const hb = hitboxes(foe.pos, foe.yaw, foe.crouch), t = aimHead ? hb.head.c : hb.body.b, e = p.pos[1] + eyeHeight(p)
      const lead = 0.05 * L.track, dx = t[0] + foe.vel[0] * lead - p.pos[0], dy = t[1] - e, dz = t[2] + foe.vel[2] * lead - p.pos[2], dist = Math.hypot(dx, dz)
      ty = Math.atan2(-dx, -dz) + errX * RAD - p.recY * RAD * L.track
      tp = Math.atan2(dy, dist) + errY * RAD - p.recP * RAD * L.track
      const off = Math.hypot(wrap(Math.atan2(-dx, -dz) - yaw - p.recY * RAD), Math.atan2(dy, dist) - pitch - p.recP * RAD) * dist
      const ready = seenT > L.react
      pause -= DT; sideT -= DT; stop -= DT
      if (sideT <= 0) { sideT = R(0.35, 0.9); side = rand(r) < 0.5 ? -1 : 1; if (rand(r) > L.strafe) side = 0 }
      const fast = Math.hypot(p.vel[0], p.vel[2]) > RIFLE.speed * RIFLE.accurateSpeed
      if (ready && off < 0.42 + 0.02 * dist && pause <= 0 && p.mag > 0) {
        if (burst <= 0) { burst = Math.round(R(...L.burst) * (dist < 7 ? 2 : 1)); hold = p.mag }
        if (fast && dist > 5) b |= brake(p)                     // 急停后再开枪
        else { b |= BTN.FIRE; if (hold - p.mag >= burst) { burst = 0; pause = R(0.18, 0.42) } }
      } else if (side) b |= side > 0 ? BTN.RIGHT : BTN.LEFT
      if (dist > 11 && ready) b |= BTN.ADS
      if (dist > 9 && burst > 0 && aimHead) b |= BTN.CROUCH
    } else {
      burst = 0
      if (p.mag < 12 && lostT > 0.7 && !p.reloadT) b |= BTN.RELOAD
      const hunt = last && lostT < 6
      want = hunt ? last : goal
      repath -= DT
      if (!want || repath <= 0 || !path.length) {
        if (!hunt) { const i = nav.free[Math.floor(rand(r) * nav.free.length)]; goal = [nav.X(i), nav.h[i], nav.Z(i)]; want = goal }
        path = nav.path(p.pos, want); repath = hunt ? 1.2 : 7
        if (hunt && !path.length) last = null
      }
      const n = path[0]
      if (n) {
        const dx = n[0] - p.pos[0], dz = n[2] - p.pos[2], d = Math.hypot(dx, dz)
        if (d < 0.45) path.shift()
        const dir = Math.atan2(-dx, -dz)
        const far = path[1] && d < 2 ? path[1] : n
        ty = hunt && lostT < 2.5 ? Math.atan2(-(last[0] - p.pos[0]), -(last[2] - p.pos[2])) : Math.atan2(-(far[0] - p.pos[0]), -(far[2] - p.pos[2]))
        look -= DT
        const rel = wrap(dir - yaw)
        if (Math.cos(rel) > 0.38) b |= BTN.FWD; else if (Math.cos(rel) < -0.38) b |= BTN.BACK
        if (Math.sin(rel) > 0.38) b |= BTN.LEFT; else if (Math.sin(rel) < -0.38) b |= BTN.RIGHT
        if (hunt && lostT > 1 && d < 3) b |= BTN.WALK
        stuck = Math.hypot(p.vel[0], p.vel[2]) < 0.4 ? stuck + DT : 0
        if (stuck > 0.6) { path = []; repath = 0; goal = null; last = null; stuck = 0; jump = 0.1 }
      }
    }
    jump -= DT; if (jump > 0) b |= BTN.JUMP
    // 视角：带惯性的跟踪，看起来像人手在甩枪
    const k = L.turn * (foe ? 1 : 0.55), c = 2 * Math.sqrt(k * 12)
    vy += (wrap(ty - yaw) * k * 12 - vy * c) * DT; vp += ((tp - pitch) * k * 12 - vp * c) * DT
    yaw = wrap(yaw + clamp(vy, -11, 11) * DT); pitch = clamp(pitch + clamp(vp, -8, 8) * DT, -1.4, 1.4)
    return { seq, buttons: b, yaw, pitch }
  }
  function brake(p) {
    const f = -Math.sin(yaw) * p.vel[0] - Math.cos(yaw) * p.vel[2], r2 = Math.cos(yaw) * p.vel[0] - Math.sin(yaw) * p.vel[2]
    let b = 0
    if (Math.abs(f) > 0.8) b |= f > 0 ? BTN.BACK : BTN.FWD
    if (Math.abs(r2) > 0.8) b |= r2 > 0 ? BTN.LEFT : BTN.RIGHT
    return b
  }
}
