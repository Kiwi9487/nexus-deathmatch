/* 权威模拟：输入 = 每个玩家每个 tick 一条指令，输出 = 新状态 + 事件。
 * 同样的初始状态和指令序列必然得到同样的结果，因此以后可以原样搬到服务器上跑。 */
import { AIM, BODY, BTN, CLIMB, DT, HISTORY_TICKS, HOP, MATCH, MOVE, RUN, SLIDE, WEIGHT } from './constants.js'
import { DEFAULT_LOADOUT, WEAPONS, damageAt, gunAt, gunOf, validLoadout, withKnife } from './weapons.js'
import { createDuel } from './duel.js'
import { createRounds } from './rounds.js'
import { RAD, approach, clamp, dirFrom, lerp, rand, rayCapsule, raySphere, wrap } from './math.js'
import { separate } from './crowd.js'

export function createState(seed = 1) {
  return { tick: 0, seed, phase: 'countdown', phaseT: MATCH.countdown, timeLeft: MATCH.timeSec, winner: null, players: [] }
}

export function addPlayer(state, id, name, isBot = false, load = DEFAULT_LOADOUT) {
  const p = {
    id, name, isBot, pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, pitch: 0, ground: true, crouch: 0,
    hp: BODY.hp, armor: BODY.armor, alive: false, respawnT: 0, pickT: 0, free: false, invuln: 0,
    load: withKnife(load), cur: load[0] ? 0 : 1, last: 2, gun: load[0] || load[1], mags: withKnife(load).map((g) => WEAPONS[g]?.mag || 0), spare: withKnife(load).map((g) => WEAPONS[g]?.spare || 0),   // 主武器、副武器、近战：弹匣里剩几发、身上还带几发；last 是上一次拿的那一格
    mag: WEAPONS[load[0] || load[1]].mag, reloadT: 0, cool: 0, equipT: 0, ads: 0, shot: 0, sinceShot: 9, bloom: 0, recP: 0, recY: 0, holdP: 0, holdY: 0, trig: false, want: 0, burst: 0,
    jumpHeld: false, stepD: 0, killer: null, swing: null, slash: 0, slashT: 0, slashB: 0,      // swing：正在挥的一刀 { k 0 轻 1 重, i 连击第几下, n 编号, t 过了多久, hit 刀到了没有 }
    run: 0, low: 0, dash: RUN.dashT, slide: 0, lie: 0, slideCd: 0, duckHeld: false, leap: false, climb: null,      // run：0 走 1 奔跑 2 冲刺；low：枪放低了多少
    spin: 0, rev: 0, heat: 0, over: 0, hot: null, work: false,      // 机枪：spin 开转了多少，rev 射速升了多少，heat 热量，over 过热还要停几秒，hot 热量属于哪把枪；work：打完一发还没上膛
    kills: 0, deaths: 0, streak: 0, best: 0, shots: 0, hits: 0, heads: 0, lastSeq: 0,
  }
  state.players.push(p)
  return p
}

/* 一步的长度（米）：脚步声、镜头晃动共用；k 是速度占全速的比例 */
export const stride = (k) => (k > 1.05 ? 2.05 + (k - 1) * 1.4 : k > 0.62 ? 2.05 : 1.35)

export const eyeHeight = (p) => lerp(BODY.eyeStand, BODY.eyeCrouch, p.crouch)

/* 命中盒：头、躯干、腿，随姿势变：蹲下变矮，奔跑前倾（low），滑铲后仰、双腿在前（lie） */
export function hitboxes(p) {
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), k = lerp(1, 0.74, p.crouch), lie = p.lie || 0, low = Math.min(p.low || 0, 2) * (1 - lie), [x, y, z] = p.pos
  const at = (f, h, f1, h1) => { const g = lerp(f, f1, lie); return [x + fx * g, y + lerp(h, h1, lie), z + fz * g] }
  return {
    head: { c: at(0.13 + low * 0.10, 1.66 * k + 0.01 - low * 0.045, 0.04, 1.10), r: 0.135 },
    body: { a: at(0.02 + low * 0.04, 0.98 * k, 0.02, 0.36), b: at(0.07 + low * 0.07, 1.36 * k - low * 0.03, 0.0, 0.80), r: 0.215 },
    legs: { a: at(0, 0.14, 0.78, 0.13), b: at(0, 0.84 * k, 0.10, 0.28), r: 0.17 },
  }
}

export function rayPlayer(o, d, p) {
  const h = hitboxes(p)
  const th = raySphere(o, d, h.head.c, h.head.r), tb = rayCapsule(o, d, h.body.a, h.body.b, h.body.r), tl = rayCapsule(o, d, h.legs.a, h.legs.b, h.legs.r)
  const t = Math.min(th, tb, tl)
  // 头和躯干相邻：只要头部命中点不比躯干靠后太多，就算爆头，避免颈部边缘误判
  return { t, zone: th < Infinity && th - t < 0.06 ? 'head' : t === tb ? 'body' : 'legs' }
}

export function spreadDeg(p) {
  const w = gunOf(p), sp = Math.hypot(p.vel[0], p.vel[2]) / w.speed
  let s = Math.max(0, lerp(w.spreadHip, w.spreadAds, p.ads) + p.bloom) * (p.slide > 0 ? 1 : lerp(1, w.spreadCrouch, p.crouch))      // 滑铲压低了身位，但没有蹲稳的好处
  if (p.slide > 0) s += w.spreadSlide * lerp(1, 0.8, p.ads)
  else if (sp > AIM.accurateSpeed) s += lerp(w.spreadWalk, w.spreadMove, clamp((sp - AIM.accurateSpeed) / (1 - AIM.accurateSpeed), 0, 1)) * lerp(1, 0.8, p.ads)
  if (!p.ground) s += w.spreadAir
  if (w.heat && p.heat > w.heat.warn) s += (p.heat - w.heat.warn) / (1 - w.heat.warn) * 0.7      // 枪管太热，子弹开始飘
  return s
}

/* 机枪此刻的射速是全速的几成 */
export const pace = (p, w) => (w.spin ? lerp(lerp(w.spin.from, w.spin.ads, p.ads), 1, p.rev || 0) : 1)

/* 玩家往后坐力的反方向拉了多少（度）：累计起来，最多抵掉现有的后坐力；往回推则减少 */
const pull = (held, rec, d) => { const h = (held || 0) - d / RAD; return rec > 0 ? clamp(h, 0, rec) : clamp(h, rec, 0) }

export function createSim(world, state) {
  const history = []                         // 每 tick 的可命中姿态
  const make = { bomb: createRounds, duel: createDuel }[state.mode], rules = make ? make(world, state, { place, hold, refill, hurt: damage }) : null      // 按回合打的模式：5v5 爆破（rounds.js）、单挑（duel.js）
  return { world, state, step, spawn, rules }

  function spawn(p) {
    let best = null, score = -Infinity
    for (const s of world.spawns) {
      let near = 26                                         // 离最近的人这么远就够了，不用躲到地图另一头，重生后很快又能打起来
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
    place(p, best); p.cur = 0; p.last = 1; draw(p)
    return best
  }
  function place(p, best) {
    Object.assign(p, {
      pos: [best.x, best.y, best.z], vel: [0, 0, 0], yaw: best.yaw, pitch: 0, ground: true, crouch: 0,
      hp: BODY.hp, armor: BODY.armor, alive: true, invuln: MATCH.invuln, reloadT: 0, cool: 0, want: 0, burst: 0,
      ads: 0, shot: 0, sinceShot: 9, bloom: 0, recP: 0, recY: 0, holdP: 0, holdY: 0, stepD: 0, killer: null,
      run: 0, low: 0, dash: RUN.dashT, slide: 0, lie: 0, slideCd: 0, duckHeld: true, leap: false, climb: null, safe: null, heat: 0, over: 0,
    })
    refill(p)
  }
  function refill(p) { p.kept = null; p.mags = p.load.map((g) => (g ? WEAPONS[g].mag : 0)); p.spare = p.load.map((g) => (g ? WEAPONS[g].spare : 0)); p.mag = p.mags[p.cur] || 0 }      // 5v5 里可能没有主武器
  function draw(p) { p.gun = gunAt(p, p.cur); p.mag = p.mags[p.cur] || 0; p.equipT = gunOf(p).equip; p.reloadT = 0; p.cool = 0; p.want = 0; p.burst = 0; p.shot = 0; p.bloom = 0; p.ads = 0; p.swing = null; p.slash = p.slashT = p.spin = p.rev = 0; p.work = false }
  /* 换到第 k 格。fresh：这一格刚换了东西，即使手里就是它也要重新拿出来 */
  function hold(p, k, fresh = false) { if (k === p.cur && !fresh) return; if (p.cur < 2 && k !== p.cur) p.mags[p.cur] = p.mag; if (k !== p.cur) p.last = p.cur; p.cur = k; draw(p) }
  /* 换枪 / 重选武器：死斗里随时可以 */
  function arm(p, c, ev) {
    if (!rules && c.load && validLoadout(c.load) && (c.load[0] !== p.load[0] || c.load[1] !== p.load[1])) {
      const k = p.cur < 2 && c.load[p.cur] !== p.load[p.cur] ? p.cur : c.load[0] !== p.load[0] ? 0 : 1
      if (p.cur < 2) p.mags[p.cur] = p.mag; const kept = p.kept ||= {}
      c.load.forEach((g, i) => { if (g !== p.load[i]) { kept[p.load[i]] = [p.mags[i], p.spare[i]]; [p.mags[i], p.spare[i]] = kept[g] || [WEAPONS[g].mag, WEAPONS[g].spare] } })      // 换下去的枪记着剩几发，这条命里换回来不会变满
      p.load = withKnife(c.load); if (k !== p.cur) p.last = p.cur; p.cur = k; draw(p); ev.push({ t: 'draw', id: p.id, gun: p.gun })
    } else if (c.slot !== p.cur && !p.use && (c.slot === 3 ? rules?.carries(p) : c.slot >= 0 && c.slot < 3 && p.load[c.slot])) { hold(p, c.slot); ev.push({ t: 'draw', id: p.id, gun: p.gun }) }
  }

  function step(cmds) {
    const ev = []
    state.tick++
    if (rules) rules.tick(ev)
    else if (state.phase === 'countdown') {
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
          if (rules) continue
          const press = !!((cmds[p.id]?.buttons || 0) & (BTN.FIRE | BTN.JUMP)); if (!press) p.free = true      // 阵亡时还按着开火不算
          const c = cmds[p.id]; if (c?.load && validLoadout(c.load)) p.load = withKnife(c.load)                     // 等重生时换好枪，起身就是新的
          if (c?.pick && p.pickT < MATCH.pick && p.respawnT < MATCH.respawn - MATCH.skip - 0.1) p.pickT += DT; else p.respawnT -= DT                               // 正在挑枪，先不自动重生
          if (press && p.free && p.respawnT < MATCH.respawn - MATCH.skip) p.respawnT = 0
          if (p.respawnT <= 0) { spawn(p); ev.push({ t: 'spawn', id: p.id }) }
          continue
        }
        const c = cmds[p.id]
        if (c) { p.lastSeq = c.seq; control(p, c, ev) }
      }
      separate(state.players, world)                       // 人和人不能互相穿过
    }
    history.push(state.players.map((p) => ({ id: p.id, alive: p.alive, pos: [...p.pos], yaw: p.yaw, crouch: p.crouch, low: p.low, lie: p.lie })))
    if (history.length > HISTORY_TICKS) history.shift()
    return ev
  }

  function control(p, c, ev) {
    p.invuln = Math.max(0, p.invuln - DT)
    if (c.seq && Number.isFinite(c.yaw) && Number.isFinite(c.pitch)) {
      const pitch = clamp(c.pitch, -1.54, 1.54)
      p.holdP = pull(p.holdP, p.recP, pitch - p.pitch); p.holdY = pull(p.holdY, p.recY, wrap(c.yaw - p.yaw))
      p.yaw = c.yaw; p.pitch = pitch
    }
    arm(p, c, ev)
    const busy = rules?.act(p, c, ev), b = busy ? BTN.CROUCH : c.buttons, live = rules || state.phase === 'live', at = rules && [...p.pos]      // 装包、拆包时自动蹲下；买枪时也能跑动，只是出不了自己的区域
    move(p, live ? b : b & BTN.CROUCH, ev); duckUnder(p)
    if (rules) rules.pen(p, at)
    cool(p, ev)
    weapon(p, live ? b : b & BTN.INSPECT, c, ev)
  }

  /* 机枪的热量：收起来也照样降温；换成另一把枪就从凉的开始 */
  function cool(p, ev) {
    const g = p.load[0], H = WEAPONS[g]?.heat; if (g !== p.hot) { p.hot = g; p.heat = p.over = 0 } if (!H || !p.heat) return
    if (p.over) { p.over = Math.max(0, p.over - DT); p.heat = lerp(0.25, 1, p.over / H.lock); if (!p.over) ev.push({ t: 'cooled', id: p.id }) } else if (p.cur || p.sinceShot > H.wait) p.heat = Math.max(0, p.heat - H.cool * DT)
  }

  /* 面前有没有够得着的边沿：上面站得下就翻上去，站不下（栏杆、窗台、矮墙）就翻过去 */
  function ledge(p, wx, wz) {
    const [x, y, z] = p.pos, d = BODY.radius + CLIMB.near, top = world.groundAt(x + wx * d, z + wz * d, y + CLIMB.reach, 0.06, true)
    const up = Math.max(0, p.vel[1]), peak = y + up * up / (2 * MOVE.gravity)                                                  // 这一跳还能升到多高
    if (top - y >= CLIMB.min && top <= world.climbY) { const to = stand(p, wx, wz, d, top); if (to) return up && peak + MOVE.stepH > top + 0.03 || !clear(p.pos, to, false) ? null : { to, hop: false } }      // 跳得上去就不用手撑
    // 斜着跳、偏了一点也算：再试试正对着墙的方向，和左右挪半步
    const sx = Math.abs(wx) > Math.abs(wz) ? Math.sign(wx) : 0, sz = sx ? 0 : Math.sign(wz)
    for (const [a, b] of [[wx, wz], [sx, sz]]) for (const s of HOP.side) {
      const u = x - b * s, v = z + a * s, t = world.groundAt(u + a * d, v + b * d, y + CLIMB.reach, 0.06, true)
      if (t - y < CLIMB.min && !world.blocked(u + a * 0.4, v + b * 0.4, Math.max(t, y) + 0.05, y + BODY.height, BODY.radius)) continue      // 抬脚就能过，不用翻
      const top = Math.max(t, ...[0.4, 0.8].map((k) => world.groundAt(u + a * (d + k), v + b * (d + k), y + CLIMB.reach, 0.06, true)))      // 窗台前面摆着箱子：按最高的那一段翻
      for (const h of top > t ? [t, top] : [t]) { const to = world.hurdle(u, y, v, a, b, h); if (to && h > y - MOVE.stepH) { to[1] = h; if (clear(p.pos, to, true)) return { to, hop: true } } }
    }
    return null
  }
  /* 攀爬的路线：k 从 0 到 1，先往上，再往前 */
  function along(a, b, k) {
    const u = Math.min(1, k / 0.72), v = clamp((k - 0.5) / 0.5, 0, 1), uy = 1 - (1 - u) ** 2, uv = v * v * (3 - 2 * v)
    return [lerp(a[0], b[0], uv), lerp(a[1], b[1], uy), lerp(a[2], b[2], uv)]
  }
  /* 这条路线上头和身体都不会穿过东西：攀爬时不算碰撞，所以要先查清楚 */
  function clear(a, b, hop) {
    const r = BODY.radius, foot = MOVE.stepH - 0.03, head = BODY.eyeCrouch + (hop ? 0.02 : 0.06)
    for (let i = 1; i <= 20; i++) {
      const k = i / 20, [x, y, z] = along(a, b, k)
      if (world.blocked(x, z, y + foot, y + (hop && k < 1 ? HOP.tuck : BODY.crouchHeight), r * (hop ? 0.4 : 0.7)) || world.blocked(x, z, y + HOP.tuck, y + head, 0.14)) return false
    }
    return true
  }
  function stand(p, wx, wz, d, top) {
    const [x, y, z] = p.pos, r = BODY.radius
    const t = d + CLIMB.over, tx = x + wx * t, tz = z + wz * t
    const g = world.groundAt(tx, tz, top + 0.55, r * 0.6, true), hi = Math.max(top, g)                                               // 坡屋顶往里会再高一点
    if (g < top - 0.3 || g > world.climbY) return null                                                                         // 栏杆顶、墙头这种站不住的不算
    if (world.blocked(tx, tz, hi + 0.32, hi + BODY.crouchHeight, r * 0.95) || world.blocked(x, z, y + BODY.height, hi + BODY.crouchHeight, r * 0.9)) return null
    if (world.blocked(x + wx * t * 0.5, z + wz * t * 0.5, hi + 0.32, hi + BODY.crouchHeight, r * 0.8)) return null
    return [tx, g, tz]
  }

  /* 头顶不够高：身体自己低下去，头和眼睛不会进到顶棚、横梁里 */
  function duckUnder(p) {
    const c = world.ceilAt(p.pos[0], p.pos[2], p.pos[1] + 1, BODY.radius * 0.5) - p.pos[1] - 0.005
    if (c < BODY.height) p.crouch = Math.max(p.crouch, Math.min(1, (BODY.height - c) / (BODY.height - BODY.crouchHeight)))
  }

  function move(p, b, ev) {
    const { pos, vel } = p, W = gunOf(p), full = W.speed, { tire, heft } = WEIGHT[W.cls]
    const f = (b & BTN.FWD ? 1 : 0) - (b & BTN.BACK ? 1 : 0), r = (b & BTN.RIGHT ? 1 : 0) - (b & BTN.LEFT ? 1 : 0)
    const l = Math.hypot(f, r) || 1, sy = Math.sin(p.yaw), cy = Math.cos(p.yaw)
    const wx = (-sy * f + cy * r) / l, wz = (-cy * f - sy * r) / l, moving = f || r
    const duck = !!(b & BTN.CROUCH), press = duck && !p.duckHeld; p.duckHeld = duck
    const height = () => lerp(BODY.height, BODY.crouchHeight, p.crouch)
    p.slideCd = Math.max(0, p.slideCd - DT)

    // 攀爬：先把身体拉到边沿的高度，再翻上去；这段时间不受碰撞和重力影响
    if (p.climb) {
      const c = p.climb; c.t += DT
      const k = Math.min(1, c.t / c.T)
      const q = along(c.a, c.b, k); pos[0] = q[0]; pos[1] = q[1]; pos[2] = q[2]
      p.crouch = approach(p.crouch, c.hop ? (k < 0.9 ? 1 : 0) : world.blocked(c.b[0], c.b[2], c.b[1] + 1.3, c.b[1] + BODY.height, BODY.radius * 0.9) ? 1 : k < 0.75 ? 0.6 : 0, 5 * DT)
      if (k >= 1 && c.hop) { p.climb = null; p.ground = false; const l = Math.hypot(c.b[0] - c.a[0], c.b[2] - c.a[2]) || 1, o = HOP.out * (b & BTN.SPRINT ? 1.4 : 1); vel[0] = (c.b[0] - c.a[0]) / l * o; vel[1] = 0; vel[2] = (c.b[2] - c.a[2]) / l * o }      // 翻过去之后带着冲劲往下落
      else if (k >= 1) { p.climb = null; p.ground = true; p.stepD = 0; const o = moving ? CLIMB.out * (b & BTN.SPRINT ? 1.8 : 1) : 0; vel[0] = wx * o; vel[1] = 0; vel[2] = wz * o; ev.push({ t: 'land', id: p.id, v: 1, pos: [...pos] }) }
      p.jumpHeld = !!(b & BTN.JUMP); return
    }

    // 奔跑：按着前进才行；开火、开镜、下蹲都会打断
    const speed = Math.hypot(vel[0], vel[2]), busy = b & (BTN.FIRE | BTN.ADS) || p.want > 0 || p.burst > 0 || p.sinceShot < RUN.again
    const can = b & BTN.SPRINT && f > 0 && !busy && !p.slide && !(duck && p.ground) && !(b & BTN.WALK)
    if (!can) p.run = 0
    else if (b & BTN.DASH && p.dash > 0 && !p.reloadT && (p.run === 2 || p.dash > 0.6)) p.run = 2
    else p.run = 1
    p.dash = p.run === 2 ? Math.max(0, p.dash - DT * tire) : Math.min(RUN.dashT, p.dash + DT * RUN.dashBack)

    // 滑铲：跑起来以后按下蹲；在空中按住，落地就滑。冲刺时滑得更快更远
    const fast = speed > full * SLIDE.need && !p.slideCd
    if (p.ground && !p.slide && fast && (press || (duck && p.leap))) {
      const v = Math.max(speed, full * (speed > full * (RUN.sprint + RUN.dash) / 2 ? SLIDE.dash : SLIDE.speed)), k = Math.min(v, SLIDE.jump + 0.6) / speed
      vel[0] *= k; vel[2] *= k; p.slide = SLIDE.time; p.run = 0; ev.push({ t: 'slide', id: p.id, pos: [...pos] })
    } else if (p.slide && (press || b & BTN.RISE)) { p.slide = 0; p.slideCd = SLIDE.rest; p.duckHeld = false }                                    // 再按一次下蹲，或者按奔跑，就提前站起来
    if (p.ground) p.leap = false
    if (p.slide) { p.slide = Math.max(0, p.slide - DT); if (speed < SLIDE.end || !p.ground) p.slide = 0; if (!p.slide) p.slideCd = SLIDE.rest }

    p.lie = approach(p.lie, p.slide ? 1 : 0, 6 * DT)
    if (p.slide || (duck && !p.slideCd) || (duck && speed < full * 0.6)) p.crouch = approach(p.crouch, 1, (p.slide ? SLIDE.rate : MOVE.crouchRate) * DT)
    else if (p.crouch > 0 && !world.blocked(pos[0], pos[2], pos[1] + 1.3, pos[1] + BODY.height, BODY.radius * 0.9)) p.crouch = approach(p.crouch, 0, MOVE.crouchRate * DT)

    let sp = full * lerp(1, W.adsMul, p.ads) * (p.run === 2 ? RUN.dash : p.run ? RUN.sprint : 1); if (p.run) sp = Math.min(sp, RUN.max)
    if (b & BTN.WALK) sp *= MOVE.walk
    if (p.reloadT && p.run) sp *= 0.94
    sp *= lerp(1, MOVE.crouch, p.crouch)
    if (p.slide) {
      if (SLIDE.time - p.slide > SLIDE.glide) { const k = Math.max(0, 1 - SLIDE.drag * DT / Math.max(speed, 0.1)); vel[0] *= k; vel[2] *= k }
      if (moving && speed > 0.1) { const s = Math.hypot(vel[0], vel[2]); vel[0] += wx * SLIDE.steer * DT; vel[2] += wz * SLIDE.steer * DT; const n = Math.hypot(vel[0], vel[2]) || 1, k = Math.min(1, s / n); vel[0] *= k; vel[2] *= k }      // 只能稍微拐一点，不能加速
    } else if (p.ground) {
      const tx = moving ? wx * sp : 0, tz = moving ? wz * sp : 0
      const dx = tx - vel[0], dz = tz - vel[2], d = Math.hypot(dx, dz)
      const against = moving && vel[0] * wx + vel[2] * wz < -0.1
      const slowing = !moving || Math.hypot(tx, tz) < Math.hypot(vel[0], vel[2]) - 0.05
      const a = (against ? MOVE.counter : slowing ? MOVE.friction : p.run ? RUN.accel : MOVE.accel) * heft * DT
      const k = d > a ? a / d : 1
      vel[0] += dx * k; vel[2] += dz * k
    } else if (moving) {
      const along = vel[0] * wx + vel[2] * wz, add = clamp(sp * 0.8 - along, 0, MOVE.airAccel * DT)
      vel[0] += wx * add; vel[2] += wz * add
    }
    if (b & BTN.JUMP) {
      if (p.ground && !p.jumpHeld) {
        if (p.slide) { p.slide = 0; p.slideCd = SLIDE.rest; const v = Math.hypot(vel[0], vel[2]), k = Math.min(1, SLIDE.jump / Math.max(v, 0.1)); vel[0] *= k; vel[2] *= k }
        vel[1] = MOVE.jumpV; p.ground = false; p.leap = true; ev.push({ t: 'jump', id: p.id })
      }
      p.jumpHeld = true
    } else p.jumpHeld = false
    // 腾空时往前够到边沿就翻上去：起跳的那一下，或者空中再按跳跃
    if (!p.ground && f > 0 && (p.leap || b & BTN.JUMP) && vel[1] < MOVE.jumpV * 0.8) {
      const e = ledge(p, wx, wz)
      if (e) {
        const to = e.to; p.climb = { t: 0, T: CLIMB.base + (e.hop ? HOP.per * (to[1] - pos[1]) + HOP.per * Math.hypot(to[0] - pos[0], to[2] - pos[2]) - HOP.per : CLIMB.per * (to[1] - pos[1])), a: [...pos], b: to, hop: e.hop }; vel[0] = vel[1] = vel[2] = 0; p.run = 0; p.lie = 0; p.leap = false
        if (p.reloadT > (W.shell ? 0 : W.reload - W.reloadCommit)) p.reloadT = 0
        ev.push({ t: 'climb', id: p.id, pos: to, up: to[1] - pos[1] }); return
      }
    }

    const ox = pos[0], oz = pos[2], far = Math.hypot(vel[0], vel[2]) * DT + 0.06
    pos[0] += vel[0] * DT; pos[2] += vel[2] * DT
    world.resolve(pos, vel, BODY.radius, height(), MOVE.stepH)
    // 一步被推开一大截、中间还隔着墙：说明是从夹缝里被挤穿了，退回原地
    { const dx = pos[0] - ox, dz = pos[2] - oz, l = Math.hypot(dx, dz); if (l > 0.3 && world.raycast([ox, pos[1] + 0.6, oz], [dx / l, 0, dz / l], l + BODY.radius).t < l + BODY.radius) { pos[0] = ox; pos[2] = oz; vel[0] = vel[2] = 0 } }
    const went = Math.hypot(pos[0] - ox, pos[2] - oz)                                                                          // 夹在两堵墙的窄缝里：分几帧挤出来，画面不会闪一下
    if (went > far) { pos[0] = ox + (pos[0] - ox) * far / went; pos[2] = oz + (pos[2] - oz) * far / went }

    // 脚下能迈上去的高度：走路时直接迈上去；腾空下落时差一点点也算踩上了。不然身体会先进到台子里，再被整个推出来
    let g = world.groundAt(pos[0], pos[2], pos[1] + MOVE.stepH + 1e-4, BODY.radius * 0.7)
    if (g > pos[1] + 0.02 && world.blocked(pos[0], pos[2], g + MOVE.stepH, g + height(), BODY.radius * 0.9)) {      // 迈上去会顶到头：过不去
      pos[0] = ox; pos[2] = oz; vel[0] = vel[2] = 0; g = world.groundAt(ox, oz, pos[1] + (p.ground ? MOVE.stepH : 0.02) + 1e-4, BODY.radius * 0.7)
    }
    if (p.ground) {
      if (pos[1] - g <= MOVE.stepH + 0.02) pos[1] = g
      else { p.ground = false; vel[1] = 0 }
    }
    if (!p.ground) {
      vel[1] -= MOVE.gravity * DT
      let y = pos[1] + vel[1] * DT
      if (vel[1] > 0) { const top = world.ceilAt(pos[0], pos[2], pos[1] + 1, BODY.radius * 0.9) - height() - 0.005; if (y > top) { y = Math.max(pos[1], top); vel[1] = 0 } }
      const g2 = vel[1] <= 0 ? g : -10
      if (vel[1] <= 0 && y <= g2) {
        ev.push({ t: 'land', id: p.id, v: -vel[1], pos: [...pos] })
        if (vel[1] < -4 && !(duck && p.leap && !p.slideCd)) { const k = p.run ? RUN.land : MOVE.landSlow; vel[0] *= k; vel[2] *= k }
        pos[1] = g2; vel[1] = 0; p.ground = true
      } else pos[1] = y
    }
    // 兜底：万一从哪条缝掉到地面以下，送回刚才站稳的地方
    if (pos[1] < -3 && p.safe) { pos[0] = p.safe[0]; pos[1] = p.safe[1]; pos[2] = p.safe[2]; vel[0] = vel[1] = vel[2] = 0; p.ground = true; p.slide = 0 } else if (p.ground) p.safe = [...pos]
    if (p.ground && !p.slide) {
      p.stepD += Math.hypot(pos[0] - ox, pos[2] - oz)
      const now = Math.hypot(vel[0], vel[2]), loud = now > full * 0.62 && !(b & BTN.WALK) && p.crouch < 0.5      // 静步和蹲着走没有脚步声
      if (p.stepD > stride(now / full)) { p.stepD = 0; ev.push({ t: 'step', id: p.id, loud, run: p.run, pos: [...pos] }) }
    }
  }

  function settle(p, ev) { if (p.holdP || p.holdY) { p.pitch += p.holdP * RAD; p.yaw = wrap(p.yaw + p.holdY * RAD); p.recP -= p.holdP; p.recY -= p.holdY; ev.push({ t: 'settle', id: p.id, p: p.holdP, y: p.holdY }); p.holdP = p.holdY = 0 } }
  /* 手里不是枪：只管举起来的时间和收回后坐力 */
  function empty(p, b, w, ev) {
    settle(p, ev)
    p.cool = Math.max(0, p.cool - DT); p.equipT = Math.max(0, p.equipT - DT); p.sinceShot += DT; p.want = p.reloadT = p.burst = p.shot = p.bloom = 0
    const k = Math.exp(-w.recoilRecover * DT), up = p.climb ? 1 : p.run ? p.run : 0; p.recP *= k; p.recY *= k; p.trig = !!(b & BTN.FIRE); p.low = approach(p.low, up, DT / 0.16); p.ads = approach(p.ads, 0, DT / 0.15)
  }

  /* 刀：开火是轻击，瞄准键是重击。按下后过 hit 秒刀才到，那一刻够得着谁就砍到谁；按着不放会接着挥 */
  function melee(p, b, w, c, ev) {
    const g = p.swing, held = b & (BTN.FIRE | BTN.ADS), edge = held & ~(p.slashB || 0); p.slashB = held; empty(p, b, w, ev)
    if (edge) { p.slash = edge; p.slashT = AIM.buffer + DT } else if ((p.slashT -= DT) <= 0) p.slash = 0      // 快挥完时提前按的一下也算数
    if (g) { g.t += DT; if (!g.hit && g.t >= w[g.k ? 'heavy' : 'light'].hit) { g.hit = true; cut(p, w, g, c, ev) } if (g.t > 1.1) p.swing = null }
    const go = held || p.slash; if (!go || p.cool > 0 || p.equipT > 0 || p.climb) return
    const k = go & BTN.ADS ? 1 : 0, A = w[k ? 'heavy' : 'light'], again = g && !g.k && g.t < A.every + 0.35
    p.slash = 0; p.invuln = 0; p.sinceShot = 0; p.cool = A.every
    p.swing = { k, i: k ? 0 : again ? g.i + 1 : 0, n: state.tick, t: 0, hit: false }; ev.push({ t: 'swing', id: p.id, k, i: p.swing.i })
  }
  /* 刀到了：从准星往两边展开几条线，先碰到谁算谁；没碰到人就看有没有划到墙 */
  function cut(p, w, g, c, ev) {
    const A = w[g.k ? 'heavy' : 'light'], o = [p.pos[0], p.pos[1] + eyeHeight(p), p.pos[2]], f = dirFrom(p.yaw, p.pitch), rt = [Math.cos(p.yaw), 0, -Math.sin(p.yaw)], back = clamp(c.back | 0, 0, history.length - 1), past = back ? history[history.length - 1 - back] : null
    let best = null
    for (const u of [0, -0.35, 0.35, -0.7, 0.7, -1, 1]) {
      const d = dirFrom(p.yaw + u * A.fan * RAD, p.pitch), wall = world.raycast(o, d, A.reach)
      for (const q of state.players) {
        if (q === p || !q.alive || (rules && q.team === p.team)) continue
        const s = past?.find((h) => h.id === q.id && h.alive) || q, r = rayPlayer(o, d, s)
        if (r.t < Math.min(wall.t, A.reach) && (!best || r.t < best.r.t)) best = { q, s, r, d }
      }
      if (best) break
    }
    // 血往刀划过去的方向带：第一下向左，第二下向右，第三下斜着往下
    const side = g.k ? 0 : [-0.7, 0.7, -0.45][g.i % 3], dir = [0, 1, 2].map((i) => f[i] * (g.k ? 1 : 0.7) + rt[i] * side); if (!g.k && g.i % 3 === 2) dir[1] -= 0.5; const l = Math.hypot(...dir); dir.forEach((v, i) => { dir[i] = v / l })
    if (!best) { const wall = world.raycast(o, f, A.reach); ev.push({ t: 'cut', id: p.id, k: g.k, i: g.i, to: f.map((v, i) => o[i] + v * wall.t), n: wall.n || null, mat: wall.n ? wall.mat : null, dir }); return }
    // 背后：对方面朝的方向和从我到他的方向夹角在 60 度以内
    const { q, s, r, d } = best, x = s.pos[0] - p.pos[0], z = s.pos[2] - p.pos[2], n = Math.hypot(x, z) || 1, behind = (-Math.sin(s.yaw) * x - Math.cos(s.yaw) * z) / n > 0.5, at = d.map((v, i) => o[i] + v * r.t)
    ev.push({ t: 'cut', id: p.id, k: g.k, i: g.i, to: at, n: null, mat: 'flesh', dir, who: q.id, behind }); p.shots++; p.hits++
    damage(q, p, { zone: r.zone === 'legs' ? 'legs' : 'body', dmg: A.dmg * (behind ? w.back : 1), at, dir }, ev)
  }

  function weapon(p, b, c, ev) {
    const w = gunOf(p); if (w.light) return melee(p, b, w, c, ev); if (!w.mag) return empty(p, b, w, ev)
    p.cool = Math.max(w.spin ? -DT : 0, p.cool - DT); p.equipT = Math.max(0, p.equipT - DT); p.sinceShot += DT; p.want = Math.max(0, p.want - DT); const gap = w.interval / pace(p, w)
    if (p.sinceShot > Math.max(w.recoilHold, Math.min(0.2, gap * 1.1))) {
      // 回稳只收回没压住的部分：压掉的那部分并进视角本身，否则压得越好、松开扳机后准星沉得越低。
      // 画面不会动（视角加多少，后坐力就减多少），客户端收到 settle 后把同样的角度加到自己的视角上
      settle(p, ev)
      const k = Math.exp(-w.recoilRecover * DT)
      p.recP *= k; p.recY *= k
      if (p.sinceShot > Math.max(0.28, gap * 1.6)) p.shot = 0; else if (p.shot > 0 && Math.abs(p.recP) < 0.4) p.shot = Math.max(0, p.shot - 1)
    }
    if (p.sinceShot > gap * 1.2) p.bloom = approach(p.bloom, 0, w.bloomRecover * DT)          // 连射途中不回稳，停下来才收
    const fire = !!(b & BTN.FIRE), edge = fire && !p.trig, auto = w.mode === 'auto'
    p.trig = fire
    if (edge) p.want = Math.max(AIM.buffer, DT * 1.5)
    // 奔跑、攀爬时枪是放低的，要先抬起来；抬枪途中按下的开火会记着
    const up = p.climb ? 1 : p.run ? p.run : 0, raise = RUN.raise[w.cls]
    p.low = up > p.low ? approach(p.low, up, DT / 0.16) : approach(p.low, up, DT / (p.low > 1 ? RUN.raiseDash : raise))
    if (p.low > 0.05 && p.want > 0) p.want = Math.max(p.want, DT * 1.5)
    if (p.reloadT > 0) {
      const was = p.reloadT; p.reloadT -= DT
      if (w.shell) {                                       // 逐发装填：随时可以打断开枪
        if (edge && p.mag > 0) p.reloadT = 0
        else if (p.reloadT <= 0) { p.mag++; p.spare[p.cur]--; ev.push({ t: 'shell', id: p.id }); p.reloadT = p.mag < w.mag && p.spare[p.cur] > 0 ? w.shell.each : 0; if (!p.reloadT) { p.cool = Math.max(p.cool, 0.3); ev.push({ t: 'magin', id: p.id }) } }
      } else {
        const mark = w.reload - w.reloadCommit
        if (was > mark && p.reloadT <= mark) { const n = Math.min(w.mag - p.mag, p.spare[p.cur]); p.mag += n; p.spare[p.cur] -= n; ev.push({ t: 'magin', id: p.id }) }      // 弹匣装好就算换好了，这时切枪也不会白换
        if (p.reloadT <= 0) p.reloadT = 0
      }
    }
    const reloading = p.reloadT > 0, cycling = w.unscope && p.sinceShot > w.unscope && p.cool > w.adsTime + DT * 2   // 每打一发都要退镜上膛；按着开镜键的话，能开下一枪时镜已经开全
    if (p.work && p.sinceShot >= w.work[0]) { p.work = false; if (!p.reloadT) ev.push({ t: 'bolt', id: p.id }) }
    p.ads = approach(p.ads, b & BTN.ADS && !p.reloadT && !p.equipT && !cycling && p.low < 0.5 ? 1 : 0, DT / (cycling ? Math.min(0.15, w.adsTime) : w.adsTime))
    if (edge && p.mag === 0 && !p.reloadT && !p.equipT && !p.climb) ev.push({ t: 'dry', id: p.id })
    if ((b & BTN.RELOAD || (p.mag === 0 && (edge || p.sinceShot > Math.max(0.25, w.interval * 0.9)))) && !p.reloadT && !p.equipT && !p.climb && p.mag < w.mag && p.spare[p.cur] > 0) {
      p.burst = p.spin = p.rev = 0; p.reloadT = w.shell ? w.shell.start + w.shell.each : w.reload; ev.push({ t: 'reload', id: p.id, empty: p.mag === 0 })
      return
    }
    if (p.mag <= 0) p.burst = 0
    if (w.spin) {                                          // 机枪：先开转，转够了才出子弹，射速再慢慢升上去；松手后慢慢停下来，很快再按就不用重头转
      const S = w.spin, on = fire && !p.over && p.low <= 0.05 && !p.equipT && !reloading && p.mag > 0
      if (on && !p.spin) ev.push({ t: 'spin', id: p.id })
      p.spin = approach(p.spin, on ? 1 : 0, DT / (on ? S.up : S.down)); p.rev = approach(p.rev, on && p.spin >= 1 ? 1 : 0, DT / (on ? S.ramp : S.down))
      if (p.spin < 1 || p.over) return
    }
    if (w.burst && p.ads > 0.5 && !p.burst && p.want && p.cool <= 0 && p.mag > 0) p.burst = w.burst.n                    // 开镜三连发
    const go = p.burst > 0 || (w.burst && p.ads > 0.5 ? false : auto ? fire : p.want > 0)
    if (!go || p.low > 0.05 || p.cool > 0 || p.equipT > 0 || reloading || p.mag <= 0) return
    p.reloadT = 0; p.invuln = 0; p.want = 0
    shoot(p, w, c, ev)
    if (p.burst > 0 && --p.burst === 0) p.cool += w.burst.gap
  }

  function shoot(p, w, c, ev) {
    p.mag--; p.cool += w.interval / pace(p, w); p.shots++; p.work = !!w.work && p.mag > 0
    if (w.heat && (p.heat = Math.min(1, p.heat + w.heat.shot)) >= 1) { p.over = w.heat.lock; p.spin = p.rev = 0; ev.push({ t: 'overheat', id: p.id }) }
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
        if (q === p || !q.alive || (rules && q.team === p.team)) continue      // 没有友军伤害，子弹穿过队友
        const s = past?.find((h) => h.id === q.id && h.alive) || q
        const r = rayPlayer(o, d, s)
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
    if (!v.alive || (rules && state.phase === 'buy')) return
    if (v.invuln > 0) { ev.push({ t: 'hit', id: v.id, by: by?.id, zone, dmg: 0, at, dir, block: true }); return }
    const soak = Math.min(v.armor, dmg), crack = soak > 0 && v.armor - soak <= 0      // 这一下把护甲打碎了
    v.armor -= soak; v.hp -= dmg - soak
    const kill = v.hp <= 0
    ev.push({ t: 'hit', id: v.id, by: by?.id, zone, dmg, at, dir, kill, crack })
    if (!kill) return
    v.hp = 0; v.alive = false; v.deaths++; v.streak = 0; v.respawnT = MATCH.respawn; v.free = false; v.pickT = 0; v.killer = by?.id ?? null
    if (by) { by.kills++; by.streak++; by.best = Math.max(by.best, by.streak) }
    if (rules) { rules.killed(v, by); ev.push({ t: 'kill', id: v.id, by: by?.id, zone, at, dir, gun: by?.gun }); return }
    by.hp = BODY.hp; by.armor = BODY.armor; refill(by); by.reloadT = 0             // 死斗规则：击杀回满
    ev.push({ t: 'kill', id: v.id, by: by.id, zone, at, dir, gun: by.gun })
  }
}

/* 快照：纯数据，可以直接过网络 */
export const snapshot = (s) => JSON.stringify(s)
export const restore = (j) => JSON.parse(j)
