/* 权威模拟：输入 = 每个玩家每个 tick 一条指令，输出 = 新状态 + 事件。
 * 同样的初始状态和指令序列必然得到同样的结果，因此以后可以原样搬到服务器上跑。 */
import { AIM, BODY, BTN, DT, HISTORY_TICKS, MATCH, MOVE } from './constants.js'
import { DEFAULT_LOADOUT, WEAPONS, damageAt, gunOf, validLoadout } from './weapons.js'
import { RAD, approach, clamp, dirFrom, lerp, rand, rayCapsule, raySphere } from './math.js'

export function createState(seed = 1) {
  return { tick: 0, seed, phase: 'countdown', phaseT: MATCH.countdown, timeLeft: MATCH.timeSec, winner: null, players: [] }
}

export function addPlayer(state, id, name, isBot = false, load = DEFAULT_LOADOUT) {
  const p = {
    id, name, isBot, pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, pitch: 0, ground: true, crouch: 0,
    hp: BODY.hp, armor: BODY.armor, alive: false, respawnT: 0, free: false, invuln: 0,
    load: [...load], cur: 0, gun: load[0], mags: load.map((g) => WEAPONS[g].mag),   // 主武器、副武器
    mag: WEAPONS[load[0]].mag, reloadT: 0, cool: 0, equipT: 0, ads: 0, shot: 0, sinceShot: 9, bloom: 0, recP: 0, recY: 0, trig: false, want: 0, burst: 0,
    jumpHeld: false, stepD: 0, killer: null,
    kills: 0, deaths: 0, streak: 0, best: 0, shots: 0, hits: 0, heads: 0, lastSeq: 0,
  }
  state.players.push(p)
  return p
}

export const eyeHeight = (p) => lerp(BODY.eyeStand, BODY.eyeCrouch, p.crouch)

/* 命中盒：头、躯干、腿，随蹲姿变矮。head 略向前，贴合模型站姿 */
export function hitboxes(pos, yaw, crouch) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), k = lerp(1, 0.74, crouch), [x, y, z] = pos
  return {
    head: { c: [x + fx * 0.13, y + 1.66 * k + 0.01, z + fz * 0.13], r: 0.135 },
    body: { a: [x + fx * 0.02, y + 0.98 * k, z + fz * 0.02], b: [x + fx * 0.07, y + 1.36 * k, z + fz * 0.07], r: 0.215 },
    legs: { a: [x, y + 0.14, z], b: [x, y + 0.84 * k, z], r: 0.17 },
  }
}

export function rayPlayer(o, d, pos, yaw, crouch) {
  const h = hitboxes(pos, yaw, crouch)
  const th = raySphere(o, d, h.head.c, h.head.r), tb = rayCapsule(o, d, h.body.a, h.body.b, h.body.r), tl = rayCapsule(o, d, h.legs.a, h.legs.b, h.legs.r)
  const t = Math.min(th, tb, tl)
  // 头和躯干相邻：只要头部命中点不比躯干靠后太多，就算爆头，避免颈部边缘误判
  return { t, zone: th < Infinity && th - t < 0.06 ? 'head' : t === tb ? 'body' : 'legs' }
}

export function spreadDeg(p) {
  const w = gunOf(p), sp = Math.hypot(p.vel[0], p.vel[2]) / w.speed
  let s = lerp(w.spreadHip, w.spreadAds, p.ads) * lerp(1, w.spreadCrouch, p.crouch)
  if (sp > AIM.accurateSpeed) s += lerp(w.spreadWalk, w.spreadMove, clamp((sp - AIM.accurateSpeed) / (1 - AIM.accurateSpeed), 0, 1)) * lerp(1, 0.8, p.ads)
  if (!p.ground) s += w.spreadAir
  return Math.max(0, s + p.bloom)
}

export function createSim(world, state) {
  const history = []                         // 每 tick 的可命中姿态
  return { world, state, step, spawn }

  function spawn(p) {
    let best = null, score = -Infinity
    for (const s of world.spawns) {
      let near = 40
      for (const q of state.players) {
        if (q === p || !q.alive) continue
        const dx = q.pos[0] - s.x, dz = q.pos[2] - s.z, d = Math.hypot(dx, dz) || 1
        const o = [s.x, s.y + 1.6, s.z]
        const clear = world.raycast(o, [dx / d, 0, dz / d], d).t >= d - 0.05
        near = Math.min(near, clear ? d * 0.35 : d)    // 尽量不在敌人视线里重生
      }
      const v = near + rand(state) * 5
      if (v > score) { score = v; best = s }
    }
    Object.assign(p, {
      pos: [best.x, best.y, best.z], vel: [0, 0, 0], yaw: best.yaw, pitch: 0, ground: true, crouch: 0,
      hp: BODY.hp, armor: BODY.armor, alive: true, invuln: MATCH.invuln, reloadT: 0, cool: 0, want: 0, burst: 0,
      ads: 0, shot: 0, sinceShot: 9, bloom: 0, recP: 0, recY: 0, stepD: 0, killer: null,
    })
    refill(p); p.cur = 0; draw(p)
    return best
  }
  function refill(p) { p.mags = p.load.map((g) => WEAPONS[g].mag); p.mag = p.mags[p.cur] }
  function draw(p) { p.gun = p.load[p.cur]; p.mag = p.mags[p.cur]; p.equipT = gunOf(p).equip; p.reloadT = 0; p.cool = 0; p.want = 0; p.burst = 0; p.shot = 0; p.bloom = 0; p.ads = 0 }
  /* 换枪 / 重选武器：死斗里随时可以 */
  function arm(p, c, ev) {
    if (c.load && validLoadout(c.load) && (c.load[0] !== p.load[0] || c.load[1] !== p.load[1])) {
      const k = c.load[p.cur] !== p.load[p.cur] ? p.cur : c.load[0] !== p.load[0] ? 0 : 1
      p.mags[p.cur] = p.mag; p.load.forEach((g, i) => { if (g !== c.load[i]) p.mags[i] = WEAPONS[c.load[i]].mag }); p.load = [...c.load]; p.cur = k; draw(p); ev.push({ t: 'draw', id: p.id, gun: p.gun })
    } else if ((c.slot === 0 || c.slot === 1) && c.slot !== p.cur) { p.mags[p.cur] = p.mag; p.cur = c.slot; draw(p); ev.push({ t: 'draw', id: p.id, gun: p.gun }) }
  }

  function step(cmds) {
    const ev = []
    state.tick++
    if (state.phase === 'countdown') {
      state.phaseT -= DT
      if (state.phaseT <= 0) { state.phase = 'live'; for (const p of state.players) p.invuln = MATCH.invuln; ev.push({ t: 'go' }) }
    } else if (state.phase === 'live') {
      state.timeLeft = Math.max(0, state.timeLeft - DT)
      const top = [...state.players].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)[0]
      if (top && (top.kills >= MATCH.firstTo || state.timeLeft === 0)) { state.phase = 'end'; state.winner = top.id; ev.push({ t: 'end', winner: top.id }) }
    }
    if (state.phase !== 'end') {
      for (const p of state.players) {
        if (!p.alive) {
          const press = !!((cmds[p.id]?.buttons || 0) & (BTN.FIRE | BTN.JUMP)); if (!press) p.free = true      // 阵亡时还按着开火不算
          p.respawnT -= DT; if (press && p.free && p.respawnT < MATCH.respawn - MATCH.skip) p.respawnT = 0
          if (p.respawnT <= 0) { spawn(p); ev.push({ t: 'spawn', id: p.id }) }
          continue
        }
        const c = cmds[p.id]
        if (c) { p.lastSeq = c.seq; control(p, c, ev) }
      }
    }
    history.push(state.players.map((p) => ({ id: p.id, alive: p.alive, pos: [...p.pos], yaw: p.yaw, crouch: p.crouch })))
    if (history.length > HISTORY_TICKS) history.shift()
    return ev
  }

  function control(p, c, ev) {
    p.invuln = Math.max(0, p.invuln - DT)
    if (c.seq && Number.isFinite(c.yaw) && Number.isFinite(c.pitch)) { p.yaw = c.yaw; p.pitch = clamp(c.pitch, -1.54, 1.54) }
    arm(p, c, ev)
    const b = c.buttons, live = state.phase === 'live'
    move(p, live ? b : b & BTN.CROUCH, ev)
    weapon(p, live ? b : b & BTN.INSPECT, c, ev)
  }

  function move(p, b, ev) {
    const { pos, vel } = p
    const wantCrouch = !!(b & BTN.CROUCH)
    const height = () => lerp(BODY.height, BODY.crouchHeight, p.crouch)
    if (wantCrouch) p.crouch = approach(p.crouch, 1, MOVE.crouchRate * DT)
    else if (p.crouch > 0 && !world.blocked(pos[0], pos[2], pos[1] + 1.3, pos[1] + BODY.height, BODY.radius * 0.9)) p.crouch = approach(p.crouch, 0, MOVE.crouchRate * DT)

    const f = (b & BTN.FWD ? 1 : 0) - (b & BTN.BACK ? 1 : 0), r = (b & BTN.RIGHT ? 1 : 0) - (b & BTN.LEFT ? 1 : 0)
    const l = Math.hypot(f, r) || 1, sy = Math.sin(p.yaw), cy = Math.cos(p.yaw)
    const wx = (-sy * f + cy * r) / l, wz = (-cy * f - sy * r) / l
    let sp = gunOf(p).speed * lerp(1, MOVE.adsMul, p.ads)
    if (b & BTN.WALK) sp *= MOVE.walk
    sp *= lerp(1, MOVE.crouch, p.crouch)
    const moving = f || r
    if (p.ground) {
      const tx = moving ? wx * sp : 0, tz = moving ? wz * sp : 0
      const dx = tx - vel[0], dz = tz - vel[2], d = Math.hypot(dx, dz)
      const against = moving && vel[0] * wx + vel[2] * wz < -0.1
      const slowing = !moving || Math.hypot(tx, tz) < Math.hypot(vel[0], vel[2]) - 0.05
      const a = (against ? MOVE.counter : slowing ? MOVE.friction : MOVE.accel) * DT
      const k = d > a ? a / d : 1
      vel[0] += dx * k; vel[2] += dz * k
    } else if (moving) {
      const along = vel[0] * wx + vel[2] * wz, add = clamp(sp * 0.8 - along, 0, MOVE.airAccel * DT)
      vel[0] += wx * add; vel[2] += wz * add
    }
    if (b & BTN.JUMP) {
      if (p.ground && !p.jumpHeld) { vel[1] = MOVE.jumpV; p.ground = false; ev.push({ t: 'jump', id: p.id }) }
      p.jumpHeld = true
    } else p.jumpHeld = false

    const ox = pos[0], oz = pos[2]
    pos[0] += vel[0] * DT; pos[2] += vel[2] * DT
    world.resolve(pos, vel, BODY.radius, height(), MOVE.stepH)

    const reach = p.ground ? MOVE.stepH : 0.02
    const g = world.groundAt(pos[0], pos[2], pos[1] + reach + 1e-4, BODY.radius * 0.7)
    if (p.ground) {
      if (pos[1] - g <= MOVE.stepH + 0.02) pos[1] = g
      else { p.ground = false; vel[1] = 0 }
    }
    if (!p.ground) {
      vel[1] -= MOVE.gravity * DT
      let y = pos[1] + vel[1] * DT
      if (vel[1] > 0) { const top = world.ceilAt(pos[0], pos[2], pos[1] + height() - 0.05, BODY.radius) - height() - 0.005; if (y > top) { y = Math.max(pos[1], top); vel[1] = 0 } }
      const g2 = world.groundAt(pos[0], pos[2], pos[1] + 0.02, BODY.radius * 0.7)
      if (vel[1] <= 0 && y <= g2) {
        ev.push({ t: 'land', id: p.id, v: -vel[1], pos: [...pos] })
        if (vel[1] < -4) { vel[0] *= MOVE.landSlow; vel[2] *= MOVE.landSlow }
        pos[1] = g2; vel[1] = 0; p.ground = true
      } else pos[1] = y
    }
    if (p.ground) {
      p.stepD += Math.hypot(pos[0] - ox, pos[2] - oz)
      const loud = Math.hypot(vel[0], vel[2]) > gunOf(p).speed * 0.62
      if (p.stepD > (loud ? 2.05 : 1.35)) { p.stepD = 0; ev.push({ t: 'step', id: p.id, loud, pos: [...pos] }) }
    }
  }

  function weapon(p, b, c, ev) {
    const w = gunOf(p)
    p.cool = Math.max(0, p.cool - DT); p.equipT = Math.max(0, p.equipT - DT); p.sinceShot += DT; p.want = Math.max(0, p.want - DT)
    if (p.sinceShot > Math.max(w.recoilHold, Math.min(0.2, w.interval * 1.1))) {
      const k = Math.exp(-w.recoilRecover * DT)
      p.recP *= k; p.recY *= k
      if (p.sinceShot > Math.max(0.28, w.interval * 1.6)) p.shot = 0; else if (p.shot > 0 && Math.abs(p.recP) < 0.4) p.shot = Math.max(0, p.shot - 1)
    }
    p.bloom = approach(p.bloom, 0, w.bloomRecover * DT * (p.sinceShot > w.interval * 1.2 ? 1 : 0.12))
    const fire = !!(b & BTN.FIRE), edge = fire && !p.trig, auto = w.mode === 'auto'
    p.trig = fire
    if (edge) p.want = Math.max(AIM.buffer, DT * 1.5)
    if (p.reloadT > 0) {
      const was = p.reloadT; p.reloadT -= DT
      if (w.shell) {                                       // 逐发装填：随时可以打断开枪
        if (edge && p.mag > 0) p.reloadT = 0
        else if (p.reloadT <= 0) { p.mag++; ev.push({ t: 'shell', id: p.id }); p.reloadT = p.mag < w.mag ? w.shell.each : 0; if (!p.reloadT) { p.cool = Math.max(p.cool, 0.3); ev.push({ t: 'magin', id: p.id }) } }
      } else {
        const mark = w.reload - w.reloadCommit
        if (was > mark && p.reloadT <= mark) { p.mag = w.mag; ev.push({ t: 'magin', id: p.id }) }
        if (p.reloadT <= 0) p.reloadT = 0
      }
    }
    const reloading = p.reloadT > (w.shell ? 0 : w.reload - w.reloadCommit), cycling = w.scope === 2 && p.cool > 0.3   // 重狙拉栓时退镜
    p.ads = approach(p.ads, b & BTN.ADS && !p.reloadT && !p.equipT && !cycling ? 1 : 0, DT / w.adsTime)
    if ((b & BTN.RELOAD || (p.mag === 0 && (edge || p.sinceShot > Math.max(0.25, w.interval * 0.9)))) && !p.reloadT && !p.equipT && p.mag < w.mag) {
      if (p.mag === 0 && edge) ev.push({ t: 'dry', id: p.id })
      p.burst = 0; p.reloadT = w.shell ? w.shell.start + w.shell.each : w.reload; ev.push({ t: 'reload', id: p.id, empty: p.mag === 0 })
      return
    }
    if (p.mag <= 0) p.burst = 0
    if (w.burst && p.ads > 0.5 && !p.burst && p.want && p.cool <= 0 && p.mag > 0) p.burst = w.burst.n                    // 开镜三连发
    const go = p.burst > 0 || (w.burst && p.ads > 0.5 ? false : auto ? fire : p.want > 0)
    if (!go || p.cool > 0 || p.equipT > 0 || reloading || p.mag <= 0) return
    p.reloadT = 0; p.invuln = 0; p.want = 0
    shoot(p, w, c, ev)
    if (p.burst > 0 && --p.burst === 0) p.cool += w.burst.gap
  }

  function shoot(p, w, c, ev) {
    p.mag--; p.cool += w.interval; p.shots++
    const cone = spreadDeg(p) * RAD, yaw = p.yaw + p.recY * RAD, pitch = p.pitch + p.recP * RAD
    const o = [p.pos[0], p.pos[1] + eyeHeight(p), p.pos[2]]
    const f = dirFrom(yaw, pitch), rt = [Math.cos(yaw), 0, -Math.sin(yaw)]
    const up = [rt[1] * f[2] - rt[2] * f[1], rt[2] * f[0] - rt[0] * f[2], rt[0] * f[1] - rt[1] * f[0]]
    // 联机时 c.back 是客户端看到的画面落后服务器几个 tick，本地对局恒为 0
    const back = clamp(c.back | 0, 0, history.length - 1), past = back ? history[history.length - 1 - back] : null
    const rays = [], sum = new Map()
    for (let i = 0; i < w.pellets; i++) {
      // 霰弹按圈均匀铺开再加扰动，避免全部扎堆；单发枪偏向中心
      const a = (w.pellets > 1 ? Math.sqrt((i + rand(state)) / w.pellets) : Math.sqrt(rand(state))) * cone, th = w.pellets > 1 ? i * 2.39996 + rand(state) * 1.2 : rand(state) * Math.PI * 2
      const sx = Math.cos(th) * Math.tan(a), sy = Math.sin(th) * Math.tan(a)
      const d = [f[0] + rt[0] * sx + up[0] * sy, f[1] + rt[1] * sx + up[1] * sy, f[2] + rt[2] * sx + up[2] * sy]
      const n = Math.hypot(...d); d[0] /= n; d[1] /= n; d[2] /= n
      const wall = world.raycast(o, d, w.range)
      let t = wall.t, hit = null, zone = null
      for (const q of state.players) {
        if (q === p || !q.alive) continue
        const s = past?.find((h) => h.id === q.id && h.alive) || q
        const r = rayPlayer(o, d, s.pos, s.yaw, s.crouch)
        if (r.t < t) { t = r.t; hit = q; zone = r.zone }
      }
      const end = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t]
      rays.push({ to: end, dir: d, n: hit ? null : wall.n, mat: hit ? 'flesh' : wall.n ? wall.mat : null })
      if (hit) {
        const s = sum.get(hit) || { dmg: 0, zone, at: end, dir: d }
        s.dmg += damageAt(w, t, zone); if (zone === 'head') s.zone = 'head'
        sum.set(hit, s)
      }
    }
    ev.push({ t: 'shot', id: p.id, gun: w.id, from: o, i: p.shot, ...rays[0], more: rays.length > 1 ? rays.slice(1) : undefined })
    const k = lerp(1, w.recoilAds, p.ads) * lerp(1, AIM.recoilCrouch, p.crouch), [rp, ry] = w.pattern[Math.min(p.shot, w.pattern.length - 1)]
    p.recP += rp * k; p.recY += ry * k; p.shot++; p.sinceShot = 0
    p.bloom = w.bloom < 0 ? Math.max(-w.bloomMax, p.bloom + w.bloom) : Math.min(w.bloomMax, p.bloom + w.bloom)
    if (sum.size) { p.hits++; if ([...sum.values()].some((s) => s.zone === 'head')) p.heads++ }
    for (const [q, s] of sum) damage(q, p, s, ev)
  }

  function damage(v, by, { zone, dmg, at, dir }, ev) {
    if (!v.alive) return
    if (v.invuln > 0) { ev.push({ t: 'hit', id: v.id, by: by.id, zone, dmg: 0, at, dir, block: true }); return }
    const soak = Math.min(v.armor, dmg)
    v.armor -= soak; v.hp -= dmg - soak
    const kill = v.hp <= 0
    ev.push({ t: 'hit', id: v.id, by: by.id, zone, dmg, at, dir, kill })
    if (!kill) return
    v.hp = 0; v.alive = false; v.deaths++; v.streak = 0; v.respawnT = MATCH.respawn; v.free = false; v.killer = by.id
    by.kills++; by.streak++; by.best = Math.max(by.best, by.streak)
    by.hp = BODY.hp; by.armor = BODY.armor; refill(by); by.reloadT = 0             // 死斗规则：击杀回满
    ev.push({ t: 'kill', id: v.id, by: by.id, zone, at, dir, gun: by.gun })
  }
}

/* 快照：纯数据，可以直接过网络 */
export const snapshot = (s) => JSON.stringify(s)
export const restore = (j) => JSON.parse(j)
