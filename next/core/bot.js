/* AI 只产生输入指令，和真人走同一条通道；换成联机玩家时模拟代码不用改。
 * 各档位的差别不只是枪法：反应、视野、听力、急停、压枪、找掩体、架枪和选枪都不同。 */
import { AIM, BTN, DT } from './constants.js'
import { weave } from './crowd.js'
import { WEAPONS, gunOf } from './weapons.js'
import { RAD, clamp, lerp, rand, wrap } from './math.js'
import { eyeHeight, hitboxes } from './sim.js'
import { RULES } from './rounds.js'

/* react 反应秒数；view 视野半角；err0/err1 刚瞄上/稳定后的误差（度）；settle 稳定所需秒数；comp 压枪比例；
 * stop 开枪前急停的概率；cover 残血或换弹时找掩体的概率；hold 架枪概率；hear 听力倍率；chase 追击记忆秒数；
 * run 会不会一路奔跑；slide 滑铲突进、滑进掩体的概率 */
const dist2 = (a, p) => (a.pos[0] - p.pos[0]) ** 2 + (a.pos[2] - p.pos[2]) ** 2

export const LEVEL = {
  easy: { react: [0.62, 0.95], view: 0.8, turn: 4.5, err0: 7, err1: 3.4, settle: 1.6, comp: 0.25, head: 0, burst: [2, 4], rest: [0.45, 0.9], strafe: 0.15, stop: 0.35, cover: 0, hold: 0, hear: 0.4, chase: 1.5, walk: 0.45, crouch: 0, lead: 0, run: 0.35, slide: 0.03,
    guns: ['nx4', 'f7', 's9', 'm11', 'u45', 'p90', 'b5', 'g12', 'a12', 'h6', 'h2', 'p9', 'f18'] },
  normal: { react: [0.32, 0.5], view: 1.05, turn: 8, err0: 4, err1: 1.7, settle: 0.9, comp: 0.62, head: 0.12, burst: [3, 6], rest: [0.2, 0.45], strafe: 0.6, stop: 0.75, cover: 0.35, hold: 0.12, hear: 0.8, chase: 4, walk: 0.12, crouch: 0.2, lead: 0.5, run: 0.75, slide: 0.15,
    guns: ['nx4', 'nx4', 'nx4', 'kv7', 'kv7', 'kv7', 'f7', 'g5', 's9', 'u45', 'p90', 'm11', 'b5', 'd8', 'g12', 'l7', 'm91', 'h6', 'h2'] },
  hard: { react: [0.2, 0.3], view: 1.3, turn: 13, err0: 2.2, err1: 0.75, settle: 0.5, comp: 0.88, head: 0.42, burst: [3, 7], rest: [0.12, 0.28], strafe: 0.85, stop: 0.95, cover: 0.75, hold: 0.3, hear: 1.1, chase: 7, walk: 0.1, crouch: 0.35, lead: 0.85, run: 0.95, slide: 0.4,
    guns: ['kv7', 'kv7', 'kv7', 'nx4', 'nx4', 'nx4', 'g5', 'f7', 'd8', 'x50', 'l7', 'm91', 's20', 's9', 'u45', 'p90'] },
  elite: { react: [0.13, 0.19], view: 1.55, turn: 19, err0: 1.1, err1: 0.3, settle: 0.28, comp: 0.97, head: 0.8, burst: [2, 5], rest: [0.08, 0.18], strafe: 0.95, stop: 1, cover: 1, hold: 0.4, hear: 1.35, chase: 10, walk: 0.15, crouch: 0.2, lead: 1, run: 1, slide: 0.6,
    guns: ['kv7', 'kv7', 'kv7', 'kv7', 'nx4', 'nx4', 'g5', 'x50', 's20', 'd8'] },
}
/* 5v5 一回合只有一条命，还有队友报点，同样的枪法会显得强很多，所以各档都放低；同一档里每个人也有高有低 */
const TEAM = {
  easy: { react: [0.8, 1.3], err0: 9, err1: 4.4, settle: 2.1, turn: 4, stop: 0.25, view: 0.75, hear: 0.35 },
  normal: { react: [0.5, 0.85], err0: 6, err1: 2.8, settle: 1.4, turn: 6, comp: 0.5, head: 0.05, stop: 0.6, strafe: 0.45, view: 0.95, hear: 0.6, burst: [3, 5], rest: [0.28, 0.6], cover: 0.25 },
  hard: { react: [0.32, 0.52], err0: 3.6, err1: 1.6, settle: 0.9, turn: 9, comp: 0.74, head: 0.18, view: 1.15, hear: 0.9, rest: [0.18, 0.4], cover: 0.6 },
  elite: { react: [0.2, 0.3], err0: 2, err1: 0.75, settle: 0.45, turn: 14, comp: 0.9, head: 0.5, hear: 1.15 },
}
/* 真人的习惯。corner 走路时会不会查角落；gap 两次转头之间隔多久；idle 无缘无故乱看；fidget 站着时闲不住的程度；
 * hop 赶路时乱跳；panic 突然撞见人会慌；lapse 走神、反应慢半拍；wait 丢了目标后停下来架一会儿；greedy 弹匣还剩多少比例就忍不住换弹 */
const HABIT = {
  easy: { corner: 0.22, gap: [1, 2.8], idle: 0.4, fidget: 0.9, hop: 0.5, panic: 0.6, lapse: 0.2, wait: 0.25, greedy: 0.85, low: 0.16 },
  normal: { corner: 0.55, gap: [0.6, 1.6], idle: 0.16, fidget: 0.65, hop: 0.3, panic: 0.28, lapse: 0.1, wait: 0.5, greedy: 0.7, low: 0.05 },
  hard: { corner: 0.8, gap: [0.35, 1], idle: 0.07, fidget: 0.5, hop: 0.18, panic: 0.08, lapse: 0.04, wait: 0.6, greedy: 0.5, low: 0 },
  elite: { corner: 0.92, gap: [0.2, 0.7], idle: 0.04, fidget: 0.45, hop: 0.15, panic: 0.02, lapse: 0.015, wait: 0.6, greedy: 0.4, low: 0 },
}
function team5(level, r) { const L = { ...LEVEL[level], ...TEAM[level] }, k = 0.85 + rand(r) * 0.35, q = 0.85 + rand(r) * 0.35; return { ...L, err0: L.err0 * k, err1: L.err1 * k, react: L.react.map((v) => v * q) } }
/* 每类枪的舒适距离：远了就靠近，近了就拉开 */
const SIDE = ['p9', 'p9', 'p9', 'r44', 'r44', 'm8', 'e50']
const REACH = { shotgun: [0, 6], smg: [2, 14], rifle: [4, 40], heavy: [5, 32], sniper: [10, 90], sidearm: [2, 16], melee: [0, 1.5], item: [0, 99] }

/* 给每张地图挑一批落脚点，量好各自的视野、居高临下的程度和暴露程度，所有敌人共用 */
function survey(W, nav) {
  const r = { seed: 7 }, pick = (l, n) => Array.from({ length: Math.min(n, l.length) }, () => l[Math.floor(rand(r) * l.length)]), up = (i) => nav.h[i] > 1.6
  const refs = pick(nav.free, 70).map((i) => [nav.X(i), nav.h[i] + 1.2, nav.Z(i)])
  const rate = (i) => {
    const x = nav.X(i), y = nav.h[i], z = nav.Z(i), o = [x, y + 1.55, z]; let view = 0, above = 0, open = 0
    for (const t of refs) { const d = [t[0] - x, t[1] - o[1], t[2] - z], l = Math.hypot(...d); if (l > 2 && W.raycast(o, d.map((k) => k / l), l).t >= l - 0.1) { view++; if (y - t[1] > 0.3) above++ } }
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; if (W.raycast([x, y + 1, z], [Math.sin(a), 0, Math.cos(a)], 6).t >= 6) open++ }
    return { x, y, z, view: Math.min(1, view / refs.length * 2.2), above: Math.min(1, above / refs.length * 3), open: open / 8 }
  }
  return { low: pick(nav.free.filter((i) => !up(i)), 160).map(rate), high: pick(nav.free.filter(up), 60).map(rate) }
}

/* brain：5v5 里由全队共用的脑子（tactics.js）决定去哪；没有就是死斗，自己找地方打 */
export function createBot(sim, nav, id, level = 'normal', seed = 99, brain = null) {
  const r = { seed }, L = brain ? team5(level, r) : LEVEL[level], R = (a, b) => a + rand(r) * (b - a), W = sim.world
  const spots = nav.spots ||= survey(sim.world, nav), crowd = {}             // crowd：绕人、让路时记住的东西
  let seq = 0, path = [], goal = null, repath = 0, seenT = 0, lostT = 9, last = null, foe = null, aimHead = false, need = 0.4, load = null
  let eX = 0, eY = 0, errT = 0, burst = 0, pause = 0, side = 1, sideT = 0, yaw = 0, pitch = 0, vy = 0, vp = 0, wasAlive = false, stuck = 0, jump = 0, held = 0, hide = null, hideT = 0, camp = 0, stopping = true, duck = false, sweep = 0, slowT = 0, tap = 0, hp = 100, slip = 0, quick = false, ty = 0, tp = 0, task = 0, shopT = 0, still = 0
  const H = brain ? HABIT[level] : null, self = { fidget: 0.4 + rand(r) * 1.2, hop: rand(r) < 0.45 ? 0 : rand(r) * 2, corner: 0.75 + rand(r) * 0.4, greedy: 0.8 + rand(r) * 0.35, knife: rand(r) < 0.75, a: rand(r) * 99, b: rand(r) * 99 }
  let look = null, lookT = 0, act = '', actT = 3, actB = 0, panic = false, hold = 0, hopT = 4, eyesT = 0, toy = 0, toyT = 0, stab = false, shopped = false, again = 0
  /* 每个人偏好的走线：一张平滑的随机起伏 */
  const taste = brain ? (x, z) => 0.55 + 0.3 * Math.sin(x * 0.55 + self.a + Math.sin(z * 0.31 + self.b)) + 0.25 * Math.sin(z * 0.62 + self.b + Math.sin(x * 0.27 + self.a)) : undefined
  const enemy = brain ? (q) => q.team !== me().team : (q) => q.id !== id
  return { think, hear, get debug() { return { foe: foe?.id, hide, last, lostT, path, slip, camp, seenT, burst, pause, hold, panic, look } } }

  function me() { return sim.state.players.find((p) => p.id === id) }
  /* 听到枪声或脚步：只知道大概位置，水平越高越准 */
  function hear(pos, dist) {
    const p = me()
    if (!p?.alive || seenT > 0) return
    if (brain && lostT < 1.5 && last) return
    const d = Math.hypot(pos[0] - p.pos[0], pos[2] - p.pos[2]), e = lerp(3.5, 0.8, clamp(L.hear, 0, 1)) * (0.4 + d * 0.05)
    if (d < dist * L.hear) { last = [pos[0] + R(-e, e), pos[1], pos[2] + R(-e, e)]; lostT = 0; repath = Math.min(repath, 0.15); camp = 0 }
  }
  function clear(o, t) { const d = [t[0] - o[0], t[1] - o[1], t[2] - o[2]], l = Math.hypot(...d) || 1; return W.raycast(o, [d[0] / l, d[1] / l, d[2] / l], l).t >= l - 0.1 }
  function sees(p, q) {
    const o = [p.pos[0], p.pos[1] + eyeHeight(p), p.pos[2]], dx = q.pos[0] - o[0], dz = q.pos[2] - o[2], l = Math.hypot(dx, dz)
    if (Math.abs(wrap(Math.atan2(-dx, -dz) - p.yaw)) > (seenT > 0 && q === foe ? Math.max(1.4, L.view) : L.view) && l > 2) return false
    const hb = hitboxes(q)
    return clear(o, hb.head.c) || clear(o, hb.body.b) || ((!brain || L.comp > 0.8) && clear(o, hb.legs.b))
  }
  /* 附近找一处对方看不到的位置 */
  function findCover(p, from) {
    const eye = [from[0], from[1] + 1.6, from[2]]; let best = null, bs = 1e9
    for (let i = 0; i < 26; i++) {
      const a = R(0, 6.283), d = R(1.5, 9), c = nav.nearest(p.pos[0] + Math.cos(a) * d, p.pos[2] + Math.sin(a) * d, p.pos[1]); if (c < 0) continue
      const t = [nav.X(c), nav.h[c], nav.Z(c)]; if (clear(eye, [t[0], t[1] + 1.4, t[2]])) continue
      const s = Math.hypot(t[0] - p.pos[0], t[2] - p.pos[2]) - Math.hypot(t[0] - from[0], t[2] - from[2]) * 0.35; if (s < bs) { bs = s; best = t }
    }
    return best
  }
  /* 下一步去哪：先随机想到几处（楼上楼下都会想到），再按自己的处境打分，挑最划算的。
   * 看得远对步枪、狙击是好事，对霰弹枪是坏事；残血时不愿意暴露；知道敌人大概在哪就找能看到那里的位置；太远的懒得去。
   * 水平越低越想不周全，分数里的随机成分越大。 */
  function roam() {
    const p = me(), w = WEAPONS[load[load.slot]], reach = REACH[w.cls][1], taste = { sniper: 1.5, rifle: 0.8, heavy: 0.9, sidearm: 0.1, smg: -0.5, shotgun: -1.1 }[w.cls], hurt = p.hp < 45 ? 1 : 0, know = last && lostT < 14
    let best = null, bs = -1e9
    for (let i = 0; i < 9; i++) {
      const l = i % 3 === 2 && spots.high.length ? spots.high : spots.low, c = l[Math.floor(rand(r) * l.length)], d = Math.hypot(c.x - p.pos[0], c.z - p.pos[2]) + Math.abs(c.y - p.pos[1]) * 2.5
      let v = (c.view * 2.2 + c.above * 1.3) * taste - c.open * (0.35 + hurt * 1.6) - d * 0.022 - (d < 5 ? 0.8 : 0) + R(-1, 1) * lerp(1.7, 0.35, L.comp)
      if (know) { const k = Math.hypot(c.x - last[0], c.z - last[2]); if (k > REACH[w.cls][0] && k < reach && clear([c.x, c.y + 1.5, c.z], [last[0], last[1] + 1.2, last[2]])) v += (0.5 + (c.y - last[1] > 1.5 ? 0.45 : 0)) * (hurt ? -1 : 1) * L.comp }
      if (v > bs) { bs = v; best = c }
    }
    return [best.x, best.y, best.z]
  }
  function upstairs(p) { return p.pos[1] > 1.6 }
  function reset(p) {
    yaw = p.yaw; pitch = 0; path = []; last = null; lostT = 9; seenT = 0; repath = 0; vy = vp = 0; goal = null; hide = null; camp = 0; burst = 0; hp = p.hp
    shopT = R(0.8, 7); shopped = false; toy = 0; toyT = R(0.5, 4); task = 0; look = null; lookT = 0; actB = 0; actT = R(0.5, 4); panic = false; hold = 0; hopT = R(1, 6); eyesT = R(0, 2); still = 0; stab = false; if (brain) { load = [...p.load]; load.slot = p.load[0] ? 0 : p.load[1] ? 1 : 2; return }
    const g = L.guns[Math.floor(rand(r) * L.guns.length)]
    load = WEAPONS[g].slot ? [p.load[0], g] : [g, SIDE[Math.floor(rand(r) * SIDE.length)]]
    load.slot = WEAPONS[g].slot
  }

  function think() {
    const p = me(), s = sim.state
    seq++
    if (!p?.alive) { wasAlive = false; return { seq, buttons: seq & 1 ? BTN.JUMP : 0, yaw, pitch } }
    if (!wasAlive) { wasAlive = true; reset(p) }
    yaw = p.yaw; pitch = p.pitch                               // 压住的后坐力会并进视角，以模拟里的为准
    const w = gunOf(p), [rMin, rMax] = w.reach || REACH[w.cls]
    if (brain) load.slot = p.load[0] ? 0 : p.load[1] ? 1 : 2
    let b = 0, slot = load.slot
    if (seq % 4 === 0) {
      let best = null, bd = 1e9
      for (const q of s.players) if (q.alive && enemy(q) && sees(p, q)) { brain?.spot(p, q); const d = Math.hypot(q.pos[0] - p.pos[0], q.pos[2] - p.pos[2]) * (q === foe ? 0.7 : 1); if (d < bd) { bd = d; best = q } }
      if (best !== foe) {
        if (best) { aimHead = rand(r) < L.head * (w.cls === 'shotgun' || w.scope === 2 ? 0.2 : 1); need = R(...L.react) * (last && lostT < 2 ? 0.75 : 1); const e = L.err0; eX = R(-e, e); eY = R(-e, e) * 0.5; if (still > 0.8) { need *= brain ? lerp(0.85, 0.55, L.comp) : lerp(0.8, 0.55, L.comp); eX *= 0.6; eY *= 0.6 }
          if (brain) {                                                                     // 眼角扫到的、离得远的，发现得慢；没防备时撞见人可能会慌
            const dx = best.pos[0] - p.pos[0], dz = best.pos[2] - p.pos[2], off = Math.abs(wrap(Math.atan2(-dx, -dz) - yaw)), far = Math.hypot(dx, dz)
            need *= 1 + off * 0.45 + clamp((far - 22) / 60, 0, 0.4); if (rand(r) < H.lapse) need += R(0.25, 0.8)
            panic = rand(r) < H.panic * (off > 0.5 || far < 8 ? 1.4 : 0.6) * (lostT < 3 ? 0.4 : 1); look = null; hold = 0
          } stopping = rand(r) < L.stop; duck = rand(r) < L.crouch
          if (p.run && bd < 13 && rand(r) < L.slide * (REACH[w.cls][1] < 20 ? 1.3 : 0.6)) slip = 0.12 }                              // 跑动中撞见人：滑铲压低身位抢近身
        foe = best
      }
    }
    // 突然被打：水平越高，越快找到子弹来的方向
    if (p.hp < hp && !foe && p.hp > 0) { const k = s.players.filter((q) => q.alive && enemy(q)).sort((a, c) => dist2(a, p) - dist2(c, p))[0]; if (k && rand(r) < 0.25 + L.hear * 0.5) { const e = brain ? 1 + Math.sqrt(dist2(k, p)) * 0.12 : 0; last = [k.pos[0] + R(-e, e), k.pos[1], k.pos[2] + R(-e, e)]; lostT = 0; repath = 0; if (brain && rand(r) < H.panic) panic = true } }
    hp = p.hp
    if (foe?.alive) { seenT += DT; lostT = 0; last = [...foe.pos] } else { seenT = Math.max(0, seenT - DT * 2); lostT += DT; foe = null }
    if (s.phase === 'buy') { last = null; lostT = 9; foe = null; hide = null }
    if (s.phase !== 'live') seenT = 0                          // 倒计时里不许预瞄，开战后双方同时开始反应
    const danger = lostT < 2.5 && last, weak = p.hp < 40 || p.reloadT > 0 || p.mag === 0
    hideT -= DT
    if (danger && weak && hideT <= 0) { hideT = 2.2; hide = rand(r) < L.cover ? findCover(p, last) : null; if (hide) { path = nav.path(p.pos, hide, taste); repath = 3; quick = rand(r) < L.run } }
    if (hide && (!weak || hideT <= 0)) { hide = null; path = [] }

    ty = yaw; tp = 0
    const J = brain?.job(p); if (!foe) still = J?.there && Math.hypot(p.vel[0], p.vel[2]) < 0.5 ? still + DT : 0      // 架好了角度等人：反应更快，准星也已经在位
    if (foe && !(J?.stick && J.use && dist2(p, { pos: J.goal }) < 1.4)) {
      const hb = hitboxes(foe), t = aimHead ? hb.head.c : brain ? hb.body.a.map((v, i) => v + (hb.body.b[i] - v) * 0.62) : hb.body.b, e = p.pos[1] + eyeHeight(p)
      const lead = 0.06 * L.lead, dx = t[0] + foe.vel[0] * lead - p.pos[0], dy = t[1] - e, dz = t[2] + foe.vel[2] * lead - p.pos[2], dist = Math.hypot(dx, dz)
      // 误差随盯住目标的时间收敛；对方横移越快越难跟
      const run = Math.hypot(foe.vel[0], foe.vel[2]) / 5.6, m = lerp(L.err0, L.err1, clamp((seenT - need * 0.5) / L.settle, 0, 1)) * (1 + run * 0.5) * (panic ? 1.35 : 1)
      errT -= DT
      if (errT <= 0) { errT = R(0.22, 0.45); eX = R(-m, m); eY = R(-m, m) * 0.55 }
      const ex = clamp(eX, -m, m), ey = clamp(eY, -m, m)
      ty = Math.atan2(-dx, -dz) + ex * RAD - p.recY * RAD * L.comp
      tp = Math.atan2(dy, dist) + ey * RAD - p.recP * RAD * L.comp
      const off = Math.hypot(wrap(Math.atan2(-dx, -dz) - yaw - p.recY * RAD), Math.atan2(dy, dist) - pitch - p.recP * RAD) * dist
      const ready = seenT > need, tol = w.pellets > 1 ? 0.6 + dist * 0.04 : w.scope ? 0.24 : (aimHead ? 0.26 : 0.4) + 0.02 * dist * (2 - L.comp)
      pause -= DT; sideT -= DT; tap -= DT
      if (sideT <= 0) { sideT = R(0.3, 0.85); side = rand(r) > L.strafe ? 0 : brain && side && rand(r) < 0.75 ? -side : rand(r) < 0.5 ? -1 : 1 }
      const fast = Math.hypot(p.vel[0], p.vel[2]) > w.speed * AIM.accurateSpeed, scoped = !w.scope || dist < 4 || p.ads > 0.97
      if (ready && off < tol && pause <= 0 && p.mag > 0 && scoped) {
        if (burst <= 0) { burst = Math.round(R(...L.burst) * (panic ? 3 : dist < 7 ? 2 : dist > 25 ? 0.6 : 1)); held = p.mag }
        if (fast && dist > 4 && stopping && !panic && w.cls !== 'shotgun') b |= brake(p)                                                   // 急停后再开枪
        else if (w.mode === 'auto' && !(w.burst && p.ads > 0)) { b |= BTN.FIRE; if (held - p.mag >= burst) { burst = 0; pause = R(...L.rest) } }
        else if (tap <= 0) { b |= BTN.FIRE; tap = w.burst ? R(0.3, 0.55 - L.comp * 0.15) : Math.max(w.interval, 0.1) * (w.mode === 'semi' ? R(1.05, 1.7 - L.comp * 0.5) : 1) }
      } else if (dist > rMax && !hide) b |= BTN.FWD | (side > 0 ? BTN.RIGHT : side < 0 ? BTN.LEFT : 0)
      else if (dist < rMin) b |= BTN.BACK
      else if (side) b |= side > 0 ? BTN.RIGHT : BTN.LEFT
      if (w.cls === 'shotgun' && dist > 5) b = (b & ~BTN.BACK) | BTN.FWD
      if (w.scope ? dist > 4 : dist > 11 && ready && !(panic && dist < 20)) b |= BTN.ADS
      if (duck && burst > 0 && dist > 6) b |= BTN.CROUCH
      if (p.mag === 0 && !w.shell && w.slot === 0 && p.load[1] && dist < 12 && L.comp > 0.5) slot = 1                                          // 打空就切手枪
      if (hide) b = (b & ~(BTN.FWD | BTN.BACK | BTN.LEFT | BTN.RIGHT | BTN.CROUCH)) | steer(p, yaw)
      // 刀：枪都打空了又贴着脸，或者摸到了没发现自己的人身后，就上前捅；高手更懂得从背后用重击
      { const back = (-Math.sin(foe.yaw) * dx - Math.cos(foe.yaw) * dz) / (dist || 1) > 0.5, dry = p.mag === 0 && p.cur !== 2 && (p.cur === 1 || !p.load[1] || (self.knife && dist < 3)) || (p.cur === 2 && !p.mags[0] && !p.mags[1])
        if (seenT <= DT * 1.5) stab = back && self.knife && dist < 8 && rand(r) < (p.cur === 2 ? 0.85 : 0.5); else if (stab && (!back && dist > 4.5 || dist > 9)) stab = false
        if (stab || (dry && dist < 4.5)) { slot = 2; if (p.cur === 2) { b = b & ~(BTN.BACK | BTN.ADS | BTN.FIRE | BTN.CROUCH) | (dist > 1.1 ? BTN.FWD : 0); if (dist < 1.8 && off < 0.5 && (tap <= 0 || p.swing)) { b |= p.cool > 0 ? 0 : back && L.comp > 0.5 ? BTN.ADS : BTN.FIRE; tap = R(0, 0.35) * (1 - L.comp) } } } }
    } else {
      if (brain && seenT > 0 && burst >= 0 && !hold && last) hold = rand(r) < H.wait && p.hp > 25 ? R(0.7, 2.6) : -1      // 人不见了：先架住那个口子等一等，还是直接追
      burst = 0; tap = 0; if (lostT > 1.2) panic = false
      if (p.cur === load.slot && !p.reloadT && (brain ? p.mag < w.mag * Math.min(0.97, H.greedy * self.greedy) && lostT > (p.mag < w.mag * 0.3 ? 0.3 : lerp(0.35, 1.6, L.comp)) : p.mag < w.mag * (L.comp > 0.5 ? 0.6 : 0.25) && lostT > lerp(0.2, 0.9, L.comp))) b |= BTN.RELOAD
      const hunt = last && lostT < L.chase && !hide && (!brain || (J?.hunt && !J.there && Math.hypot(last[0] - p.pos[0], last[2] - p.pos[2]) < 14 && brain.chase(p, last)))
      repath -= DT; camp -= DT; slowT -= DT
      if (brain) b = duty(p, w, J, b, hunt)
      else if (camp > 0 && !hunt) {                                                                                                    // 架住一个角度
        sweep += DT; ty = goal ? goal[3] + Math.sin(sweep * 0.8) * 0.25 : yaw
        if (w.scope) b |= BTN.ADS
      } else {
        if (repath <= 0 || !path.length) {
          if (!hunt && !hide) {
            if (goal && !path.length && rand(r) < L.hold * (w.scope ? 2 : 1) * (upstairs(p) ? 1.8 : 1)) { camp = R(1.5, 4); goal[3] = open(p) } else goal = null
            if (!goal) goal = roam()
            if (slowT <= 0) slowT = rand(r) < L.walk ? R(2, 5) : -1
            quick = rand(r) < L.run
          }
          if (camp <= 0) path = nav.path(p.pos, hide || (hunt ? last : goal))
          repath = hunt ? 1 : 7
          if (hunt && !path.length) last = null
        }
        b = walk(p, b, hunt)
      }
    }
    // 没有敌人的时候：买枪时换着把玩手里的东西，刚开打那几秒拿着刀跑得快些；要装包、要丢包就把包拿在手上
    if (brain && !foe) {
      if (J?.toss || (J?.use && J.k === 'plant' && dist2(p, { pos: J.goal }) < 9)) { slot = 3; if (p.cur === 3 && !p.equipT) b |= J.toss ? BTN.DROP : BTN.PLANT } else if (s.phase === 'buy') { if ((toyT -= DT) < 0) { toyT = R(1.2, 6); toy = rand(r) < 0.45 ? load.slot : rand(r) < 0.6 ? 2 : 1 } if (p.load[toy]) slot = toy } else if (self.knife && s.phase === 'live' && s.timeLeft > RULES.round - 5 - self.fidget * 3 && lostT > 5 && path.length && !p.climb) slot = 2
    } else if (!brain && !foe && self.knife && L.comp > 0.3 && s.phase === 'live' && lostT > 2.5 && (p.cur === 2 || p.mag > w.mag * 0.6) && camp <= 0 && path.length > 3 && quick) slot = 2      // 死斗里四下没人时也拿刀赶路
    if (!foe) b = weave(p, s.players, path, b, yaw, W, crowd); else crowd.wait = 0
    slip -= DT; if (slip > 0) b |= BTN.CROUCH
    jump -= DT; if (jump > 0) b |= BTN.JUMP
    // 视角：带惯性的跟踪，看起来像人手在甩枪
    const k = L.turn * (foe ? 1 : 0.6), c = 2 * Math.sqrt(k * 12) * (brain && foe ? 0.78 : 1), cap = lerp(5, 14, clamp(L.turn / 19, 0, 1))
    vy += (wrap(ty - yaw) * k * 12 - vy * c) * DT; vp += ((tp - pitch) * k * 12 - vp * c) * DT
    yaw = wrap(yaw + clamp(vy, -cap, cap) * DT); pitch = clamp(pitch + clamp(vp, -cap * 0.7, cap * 0.7) * DT, -1.4, 1.4)
    const cmd = { seq, buttons: b, yaw, pitch, slot, load: [load[0], load[1]] }
    if (J?.bag) cmd.bag = true
    if (brain && s.phase === 'buy' && (shopT -= DT) < 0) { if (!shopped) { cmd.buy = brain.shop(p); shopped = !cmd.buy } if (shopped) cmd.buy = brain.wish(p) || brain.gift(p); shopT = shopped ? R(1.2, 3.5) : R(0.3, 0.9) }
    return cmd
  }
  /* 眼前的拐角：两条相邻视线的远近突然变了，那里就可能藏着人。挑一个离行进方向近、又没太远的 */
  function corner(p, base) {
    const o = [p.pos[0], p.pos[1] + eyeHeight(p), p.pos[2]]; let was = 0, best = null, bs = -9
    for (let i = 0; i <= 14; i++) {
      const a = base - 1.12 + i * 0.16, d = [-Math.sin(a), 0, -Math.cos(a)], t = W.raycast(o, d, 32).t
      if (i && Math.abs(t - was) > 3.5) { const n = Math.min(t, was) + 1.2, k = t > was ? a : a - 0.16; if (n > 2.5 && n < 26) { const v = R(0, 1.3) - Math.abs(k - base) * 0.7 - Math.abs(n - 9) * 0.05; if (v > bs) { bs = v; best = [o[0] - Math.sin(k) * n, o[1], o[2] - Math.cos(k) * n] } } }
      was = t
    }
    return best
  }
  /* 走路或架枪时眼睛往哪放：大部分时间看前面，隔一会儿去查一个角，偶尔乱看 */
  function eyes(p, base, wide) {
    lookT -= DT
    if (lookT <= 0) {
      const k = rand(r)
      if (look) { look = null; lookT = R(...H.gap) * (wide ? 2 : 1) } else if (k < H.corner * self.corner) { look = corner(p, base); lookT = look ? R(0.35, 1) : R(0.2, 0.5) } else if (k > 1 - H.idle) { const a = base + R(-1, 1); look = [p.pos[0] - Math.sin(a) * 8, p.pos[1] + eyeHeight(p) + R(-1, 0.6), p.pos[2] - Math.cos(a) * 8]; lookT = R(0.2, 0.7) } else lookT = R(...H.gap)
    }
    if (!look) return
    const a = Math.atan2(-(look[0] - p.pos[0]), -(look[2] - p.pos[2])), l = Math.hypot(look[0] - p.pos[0], look[2] - p.pos[2])
    if (l < 1.6 || Math.abs(wrap(a - base)) > 1.15) { look = null; return }
    ty = a; tp = Math.atan2(look[1] - p.pos[1] - eyeHeight(p), l)
  }
  /* 站着时的小动作：挪半步、蹲一下、看看枪；新手更闲不住 */
  function fidget(p, w, b) {
    actT -= DT
    if (actT <= 0) {
      if (actB && again) { actB = actB & BTN.LEFT ? BTN.RIGHT : BTN.LEFT; actT = again; again = 0 } else if (actB) { actB = 0; actT = R(1.5, 7) / (H.fidget * self.fidget + 0.2) } else {
        const k = rand(r), calm = lostT > 7
        if (k < 0.5) { actB = rand(r) < 0.5 ? BTN.LEFT : BTN.RIGHT; actT = R(0.08, 0.3); if (rand(r) < 0.35) actB |= BTN.WALK; else if (rand(r) < 0.7) again = actT * R(0.9, 1.1) } else if (k < 0.75) { actB = BTN.CROUCH; actT = rand(r) < 0.4 ? R(0.12, 0.3) : R(0.6, 3.5) } else if (k < 0.85 && calm) { actB = BTN.INSPECT; actT = 0.1 } else if (k < 0.92 && calm && rand(r) < H.hop * self.hop) { actB = BTN.JUMP; actT = 0.1 } else actT = R(0.5, 2)
      }
    }
    return b | actB
  }
  /* 沿着 path 走：转向、奔跑、攀爬、卡住时重来 */
  function walk(p, b, hunt) {
    const n = path[0]
    if (n) {
      const d = Math.hypot(n[0] - p.pos[0], n[2] - p.pos[2]); if (d < 0.45) path.shift()
      const far = path[1] && d < 2.2 ? path[1] : n
      // 追击时盯着最后看到的位置；高水平会提前瞄向下一个拐角
      const see = last && lostT < (L.hold ? 3 : 1), to = see ? last : L.lead > 0.7 && path[1] ? path[1] : far
      ty = Math.atan2(-(to[0] - p.pos[0]), -(to[2] - p.pos[2]))
      tp = clamp(Math.atan2(to[1] - p.pos[1], Math.max(2, Math.hypot(to[0] - p.pos[0], to[2] - p.pos[2]))), -0.7, 0.7) * L.comp   // 上下楼时看向楼梯口
      if (brain) { tp -= H.low; if (!see && n[1] - p.pos[1] < 0.6) eyes(p, ty) }
      b |= steer(p, yaw)
      if (hunt && L.hear > 0.7 && lostT > 1 && d < 3) b |= BTN.WALK
      if (slowT > 0 && !hunt && !hide) b |= BTN.WALK
      const rise = n[1] - p.pos[1]
      if ((n[3] && p.pos[1] > n[1] - 0.4 && d < 2.1) || (rise > 0.6 && (d < 1.7 || p.climb))) {                                                                                   // 路线要翻上箱子、矮墙：对准边沿，跳起来攀上去
        const to = Math.atan2(-(n[0] - p.pos[0]), -(n[2] - p.pos[2])), off = Math.abs(wrap(to - yaw)), v = Math.hypot(p.vel[0], p.vel[2]), drift = v > 1 && (-Math.sin(to) * p.vel[0] - Math.cos(to) * p.vel[2]) / v < 0.93
        ty = to; b &= ~(BTN.WALK | BTN.LEFT | BTN.RIGHT | BTN.FWD | BTN.BACK); if (off < 0.3 || p.climb || !p.ground) b |= BTN.FWD; if (off < 0.2 && !drift && p.ground && !p.jumpHeld) b |= BTN.JUMP
      } else if (quick && !(b & BTN.WALK) && b & BTN.FWD && !p.reloadT && (hide || !last || lostT > 1.5 || Math.hypot(last[0] - p.pos[0], last[2] - p.pos[2]) > 12)) {
        // 赶路用跑的；逃去掩体或者路还远就冲刺，快到掩体时滑进去
        const left = path.reduce((a, q, i) => a + (i ? Math.hypot(q[0] - path[i - 1][0], q[2] - path[i - 1][2]) : d), 0)
        if (left > 3.5 || hide) b |= BTN.SPRINT | (hide || (left > 14 && L.comp > 0.8) ? BTN.DASH : 0)
        if (hide && p.run && left < 4.5 && left > 2 && rand(r) < L.slide * 0.12) slip = 0.12
      }
      // 赶路时顺手跳两下：只在前面又直又空、附近没有敌人的时候
      if (brain && b & BTN.SPRINT && lostT > 8 && self.hop && (hopT -= DT) < 0) { hopT = R(3, 14) / (H.hop * self.hop + 0.15); if (d > 3.5 && W.raycast([p.pos[0], p.pos[1] + 0.7, p.pos[2]], [-Math.sin(yaw), 0, -Math.cos(yaw)], 7).t >= 7) b |= BTN.JUMP }
      stuck = Math.hypot(p.vel[0], p.vel[2]) < 0.4 && !p.equipT && !p.climb ? stuck + DT : 0
      if (stuck > 0.6) { path = []; repath = 0; goal = null; last = null; hide = null; stuck = 0; jump = 0.1 }
    }
    return b
  }
  /* 5v5：照全队的安排做事。到了就架住角度；要装弹拆弹就按住；没到就走过去 */
  function duty(p, w, J, b, hunt) {
    if (!J) return b
    const loot = !J.use && !hide && lostT > 2 ? brain.loot(p) : null, to = hide || (hunt ? last : loot || J.via?.[0] || J.goal), l = Math.hypot(to[0] - p.pos[0], to[2] - p.pos[2]), here = !hunt && !hide && !loot && !J.via?.length && l < (J.use ? 0.5 : 0.8) && Math.abs(to[1] - p.pos[1]) < 1.2
    const defuse = J.k === 'defuse' && l < 1.1 && !hide
    if (J.wait || here || defuse) {
      path = []; repath = 0
      if (J.use) { tp = -0.6; return b & ~BTN.RELOAD | (J.k === 'plant' ? BTN.PLANT : BTN.USE) | BTN.CROUCH }
      const q = last && lostT < 4 ? last : J.look, buy = sim.state.phase === 'buy'
      if (q) { ty = Math.atan2(-(q[0] - p.pos[0]), -(q[2] - p.pos[2])); tp = clamp(Math.atan2(q[1] + 1.4 - p.pos[1] - eyeHeight(p), Math.max(2, Math.hypot(q[0] - p.pos[0], q[2] - p.pos[2]))), -0.6, 0.6) } else if (J.yaw !== undefined) ty = J.yaw
      if (buy) idle(p); else if (lostT > 2.5) eyes(p, ty, true)
      if (!J.use) b = fidget(p, w, b)
      sweep += DT; ty += Math.sin(sweep * 0.7 + self.a) * 0.03 + Math.sin(sweep * 1.9 + self.b) * 0.012; if (w.scope && !J.wait && (J.k === 'hold' || J.k === 'post')) b |= BTN.ADS
      return b
    }
    if (hold > 0 && last && !hide && !J.stick && !loot) {                                       // 停在原地，枪口对着敌人消失的地方
      hold -= DT; if (hold <= 0) hold = -1
      ty = Math.atan2(-(last[0] - p.pos[0]), -(last[2] - p.pos[2])); tp = clamp(Math.atan2(last[1] + 1.4 - p.pos[1] - eyeHeight(p), Math.max(2, Math.hypot(last[0] - p.pos[0], last[2] - p.pos[2]))), -0.6, 0.6)
      return fidget(p, w, b)
    }
    if (task !== J.key + (loot ? 0.5 : 0) + (hunt ? 0.25 : 0)) { task = J.key + (loot ? 0.5 : 0) + (hunt ? 0.25 : 0); path = []; repath = 0; quick = J.run && (L.run >= 0.7 || rand(r) < L.run) }
    if (repath <= 0 || !path.length) { path = nav.path(p.pos, to, taste); repath = hunt ? 1 : 5 + R(0, 2); if (!path.length) path = [[...to]] }
    b = walk(p, b, hunt)
    if (J.sneak && !hunt && !loot && Math.hypot(J.goal[0] - p.pos[0], J.goal[2] - p.pos[2]) < 22) b = b & ~BTN.SPRINT & ~BTN.DASH | BTN.WALK
    // 前面有队友朝同一个方向走：让开几步，别贴着他的背
    if (p.ground && !p.climb && !J.use) { const v = Math.hypot(p.vel[0], p.vel[2]); if (v > 1.5) for (const q of sim.state.players) { if (q === p || !q.alive || q.team !== p.team) continue; const dx = q.pos[0] - p.pos[0], dz = q.pos[2] - p.pos[2], d = Math.hypot(dx, dz); if (d < 4.5 && Math.abs(q.pos[1] - p.pos[1]) < 1.2 && (dx * p.vel[0] + dz * p.vel[2]) / (d * v || 1) > 0.7 && (q.vel[0] * p.vel[0] + q.vel[2] * p.vel[2]) / v > 1.5) { b &= ~BTN.SPRINT & ~BTN.DASH; if (d < 3) b |= BTN.WALK; break } } }
    // 和队友挤在一起时错开一点
    if (p.ground && !p.climb) for (const q of sim.state.players) if (q !== p && q.alive && q.team === p.team && q.id < id && dist2(p, q) < 1.1) { b = b & ~BTN.SPRINT & ~BTN.DASH | (seq & 64 ? BTN.LEFT : BTN.RIGHT); break }
    return b
  }
  /* 买枪阶段：看看队友、看看出口，谁也不会整整齐齐朝着一个方向站着 */
  function idle(p) {
    if ((eyesT -= DT) < 0) { eyesT = R(0.6, 3.2); const m = sim.state.players.filter((q) => q !== p && q.team === p.team && q.alive), q = rand(r) < 0.45 && m.length ? m[Math.floor(rand(r) * m.length)].pos : null, a = q ? 0 : ty + R(-1.3, 1.3); look = q ? [q[0], q[1] + R(0.9, 1.6), q[2]] : rand(r) < 0.4 ? null : [p.pos[0] - Math.sin(a) * 6, p.pos[1] + 1.6 + R(-1, 0.5), p.pos[2] - Math.cos(a) * 6] }
    if (look) { ty = Math.atan2(-(look[0] - p.pos[0]), -(look[2] - p.pos[2])); tp = clamp(Math.atan2(look[1] - p.pos[1] - eyeHeight(p), Math.max(1, Math.hypot(look[0] - p.pos[0], look[2] - p.pos[2]))), -0.6, 0.5) }
  }
  function steer(p, yaw) {
    const n = path[0]; if (!n) return 0
    const rel = wrap(Math.atan2(-(n[0] - p.pos[0]), -(n[2] - p.pos[2])) - yaw)
    return (Math.cos(rel) > 0.38 ? BTN.FWD : Math.cos(rel) < -0.38 ? BTN.BACK : 0) | (Math.sin(rel) > 0.38 ? BTN.LEFT : Math.sin(rel) < -0.38 ? BTN.RIGHT : 0)
  }
  /* 视野最开阔的方向，架枪时朝那边 */
  function open(p) {
    let best = yaw, bd = 0
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8 + R(-0.1, 0.1), d = W.raycast([p.pos[0], p.pos[1] + 1.5, p.pos[2]], [-Math.sin(a), 0, -Math.cos(a)], 40).t; if (d > bd) { bd = d; best = a } }
    return best
  }
  function brake(p) {
    const f = -Math.sin(yaw) * p.vel[0] - Math.cos(yaw) * p.vel[2], r2 = Math.cos(yaw) * p.vel[0] - Math.sin(yaw) * p.vel[2]
    let b = 0
    if (Math.abs(f) > 0.8) b |= f > 0 ? BTN.BACK : BTN.FWD
    if (Math.abs(r2) > 0.8) b |= r2 > 0 ? BTN.LEFT : BTN.RIGHT
    return b
  }
}
