/* AI 只产生输入指令，和真人走同一条通道；换成联机玩家时模拟代码不用改。
 * 分成四层：感官（senses.js，注意到了什么）、眼睛（gaze.js，往哪看）、手（hand.js，鼠标怎么动）、这里（脑子和脚：判断、走位、开火）。
 * 各档位不只是枪法不同：反应、视野、听力、急停、压枪、会不会查角落、会不会停下来听、什么时候换弹，都像那个水平的真人。 */
import { AIM, BTN, DT, MATCH } from './constants.js'
import { weave } from './crowd.js'
import { createGaze, flat, toward } from './gaze.js'
import { createHand } from './hand.js'
import { createSenses } from './senses.js'
import { WEAPONS, ammoOf, gunOf } from './weapons.js'
import { RAD, clamp, lerp, rand, wrap } from './math.js'
import { eyeHeight, hitboxes } from './sim.js'
import { RULES } from './rounds.js'

const dist2 = (a, p) => (a.pos[0] - p.pos[0]) ** 2 + (a.pos[2] - p.pos[2]) ** 2
/* 枪法和判断：
 * comp 综合水平 0–1；head 瞄头的概率；burst、rest 一次打几发、停多久；strafe 对枪时横移；stop 会急停；
 * push 对枪时傻乎乎往前走；cover 残血找掩体；hold 架枪；walk 静步；soft 觉得附近有敌人时改成静步的概率；crouch 蹲着打；lead 提前量和提前看弯；run 奔跑；slide 滑铲；tol 准星差多远（米）就敢开火
 * 习惯：
 * corner 查拐角；sense 会判断敌人从哪露头；gap 看前方的点隔多久换一次；idle 走神乱看；glance 看小地图多久；listen 听到动静会停下来听；doubt 进门前犹豫；
 * fidget 站着闲不住；hop 赶路乱跳；panic 突然撞见人会慌；mull 听到动静以后想多久才有动作；act 想完以后会怎么做的倾向（见 decide）；keen 守点时多久动一下；greedy 弹匣剩多少就忍不住换弹；pick 看得上地上的枪 */
export const LEVEL = {
  easy: { soft: 0.06, mull: [0.45, 1.3], act: { none: 0.55, face: 0.8, freeze: 0.5, hold: 0.2, push: 0.9, back: 0.12 }, keen: [0.9, 3.4], comp: 0.18, head: 0.04, burst: [5, 15], rest: [0.25, 0.75], strafe: 0.22, stop: 0.18, push: 0.45, cover: 0.08, hold: 0.05, walk: 0.18, crouch: 0.16, lead: 0, run: 0.5, slide: 0.05, tol: 1.15,
    corner: 0.14, sense: 0.12, gap: [0.8, 2.2], idle: 0.17, glance: [0.6, 1.6], listen: 0.18, doubt: 0.14, fidget: 0.9, hop: 0.5, panic: 0.55, greedy: 0.88, pick: 0.6,
    guns: ['nx4', 'f7', 's9', 'm11', 'u45', 'p90', 'b5', 'g12', 'a12', 'h6', 'h2', 'p9', 'f18'] },
  normal: { soft: 0.28, mull: [0.28, 0.8], act: { none: 0.2, face: 0.9, freeze: 0.7, hold: 0.7, push: 0.75, back: 0.3 }, keen: [1.3, 4.4], comp: 0.5, head: 0.14, burst: [4, 11], rest: [0.2, 0.5], strafe: 0.5, stop: 0.6, push: 0.18, cover: 0.32, hold: 0.12, walk: 0.12, crouch: 0.26, lead: 0.4, run: 0.8, slide: 0.15, tol: 0.8,
    corner: 0.45, sense: 0.5, gap: [0.55, 1.5], idle: 0.07, glance: [0.4, 1.1], listen: 0.4, doubt: 0.3, fidget: 0.65, hop: 0.35, panic: 0.26, greedy: 0.72, pick: 0.8,
    guns: ['nx4', 'nx4', 'nx4', 'kv7', 'kv7', 'kv7', 'f7', 'g5', 's9', 'u45', 'p90', 'm11', 'b5', 'd8', 'g12', 'l7', 'm91', 'h6', 'h2'] },
  hard: { soft: 0.6, mull: [0.14, 0.42], act: { none: 0.05, face: 0.8, freeze: 0.55, hold: 1.2, push: 0.6, back: 0.6 }, keen: [1.4, 5], comp: 0.8, head: 0.3, burst: [3, 9], rest: [0.12, 0.32], strafe: 0.82, stop: 0.93, push: 0.06, cover: 0.65, hold: 0.24, walk: 0.1, crouch: 0.3, lead: 0.8, run: 0.95, slide: 0.35, tol: 0.72,
    corner: 0.78, sense: 0.82, gap: [0.35, 0.95], idle: 0.025, glance: [0.3, 0.75], listen: 0.55, doubt: 0.4, fidget: 0.55, hop: 0.25, panic: 0.08, greedy: 0.52, pick: 0.92,
    guns: ['kv7', 'kv7', 'kv7', 'nx4', 'nx4', 'nx4', 'g5', 'f7', 'd8', 'x50', 'l7', 'm91', 's20', 's9', 'u45', 'p90'] },
  elite: { soft: 0.82, mull: [0.08, 0.26], act: { none: 0.02, face: 0.7, freeze: 0.45, hold: 1.4, push: 0.6, back: 0.8 }, keen: [1.3, 4.8], comp: 0.96, head: 0.45, burst: [3, 8], rest: [0.08, 0.2], strafe: 0.95, stop: 1, push: 0.02, cover: 0.9, hold: 0.3, walk: 0.12, crouch: 0.18, lead: 1, run: 1, slide: 0.5, tol: 0.62,
    corner: 0.93, sense: 0.96, gap: [0.25, 0.7], idle: 0.01, glance: [0.25, 0.55], listen: 0.6, doubt: 0.45, fidget: 0.5, hop: 0.2, panic: 0.02, greedy: 0.4, pick: 0.97,
    guns: ['kv7', 'kv7', 'kv7', 'kv7', 'nx4', 'nx4', 'g5', 'x50', 's20', 'd8'] },
}
/* 死斗里混着各种水平的人：高手少，普通人多 */
export const crowdOf = (n, r) => { const base = ['normal', 'hard', 'easy', 'normal', 'elite', 'normal', 'hard', 'easy', 'hard'], l = Array.from({ length: n }, (_, i) => base[i % base.length]); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rand(r) * (i + 1)); [l[i], l[j]] = [l[j], l[i]] } return l }
/* 守点时爱做什么：shift 换个角度，info 往前摸一段抢信息，jiggle 缩回去再探，look 就看着 */
const HABIT = { easy: { shift: 0.35, info: 0.4, jiggle: 0.05, look: 0.2 }, normal: { shift: 0.35, info: 0.22, jiggle: 0.2, look: 0.23 }, hard: { shift: 0.25, info: 0.14, jiggle: 0.4, look: 0.21 }, elite: { shift: 0.24, info: 0.12, jiggle: 0.44, look: 0.2 } }
const DUG = ['hold', 'post', 'stay', 'save']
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
  const r = { seed }, R = (a, b) => a + rand(r) * (b - a), W = sim.world, G = (v, s = 0.15) => v * R(1 - s, 1 + s)
  const L = { ...LEVEL[level], habit: HABIT[level], tol: G(LEVEL[level].tol) }
  const spots = nav.spots ||= survey(sim.world, nav), crowd = {}             // crowd：绕人、让路时记住的东西
  /* 每个人自己的习惯，一整局不变。high 准星平时偏高偏低（米）；stray 看得有多偏；wide 离墙角留多宽 */
  const self = { fidget: R(0.4, 1.6), hop: rand(r) < 0.45 ? 0 : R(0, 2), corner: R(0.8, 1.15), greedy: R(0.8, 1.15), knife: rand(r) < 0.4 + L.comp * 0.5, ads: rand(r), a: R(0, 99), b: R(0, 99),
    high: lerp(R(-0.95, -0.1), R(-0.1, 0.06), Math.sqrt(L.comp)), stray: lerp(0.14, 0.008, Math.sqrt(L.comp)), wide: lerp(R(-0.3, 0.9), R(0.05, 0.3), L.comp) }
  const hand = createHand(r, level, brain ? 1 : lerp(1.4, 2.8, L.comp)), gaze = createGaze(W, nav, r, L, self)
  const senses = createSenses(sim, r, level, { enemy: (q) => enemy(q), me })
  let seq = 0, path = [], goal = null, repath = 0, lostT = 9, last = null, foe = null, shade = null, gone = false, aimHead = false, tip = null, plan = null, plans = {}, play = null, soft = false, load = null, on = false, engaged = 0
  let burst = 0, pause = 0, side = 1, sideT = 0, yaw = 0, pitch = 0, wasAlive = false, rise = 1, stuck = 0, jump = 0, held = 0, hide = null, hideT = 0, camp = 0, stopping = true, duck = false, slowT = 0, tap = 0, hp = 100, slip = 0, quick = false, task = 0, shopT = 0, still = 0
  let act = 0, actT = 3, panic = false, hold = 0, hopT = 4, eyesT = 0, toy = 0, toyT = 0, shopped = false, again = 0, lean = 0, turnT = 0, stab = false
  let listen = 0, doubtT = 0, rock = null, mind = 0, prize = null, prizeT = 0, passed = {}, useT = 0, facing = null, sideKey = 0
  /* 每个人偏好的走线：一张平滑的随机起伏 */
  const taste = (x, z) => 0.55 + 0.3 * Math.sin(x * 0.55 + self.a + Math.sin(z * 0.31 + self.b)) + 0.25 * Math.sin(z * 0.62 + self.b + Math.sin(x * 0.27 + self.a))
  const enemy = brain ? (q) => q.team !== me().team : (q) => q.id !== id
  let aim = null                                                            // 这一刻想看哪：{ ty, tp, key, fast, size, relax } 或者 null（手不动）
  return { id, think, hear, told, struck, level, get debug() { return { foe: foe?.id, on, hide, last, lostT, path, slip, camp, burst, pause, hold, panic, listen, tip, plan, play, look: gaze.kind, prize, rock, contacts: senses.list() } } }

  function me() { return sim.state.players.find((p) => p.id === id) }
  /* 听见声音：能不能听清、听出多远由 senses.js 定 */
  function hear(pos, far, kind = 'shot', { id: who = -1, k, wall } = {}) { senses.hear(pos, far, { who, kind, k, wall, busy: on }) }
  /* 队友报点、队友倒下、队友在旁边开枪：不一定都听得进去 */
  function told(i) { const src = i.fell && me() && flat(i.fell, me().pos) < 16 ? 'trade' : 'call'; if (me()?.alive && rand(r) < senses.S.call * (on ? 0.4 : 1)) { senses.note({ who: i.id, pos: [i.pos[0] + R(-1.5, 1.5), i.pos[1], i.pos[2] + R(-1.5, 1.5)], sure: 0.75, src }); senses.glance(R(0.2, 1.4)) } }
  /* 中弹：屏幕上会标出子弹从哪边来，方向人人都知道，远近要猜 */
  function struck(q) {
    const p = me(); if (!p?.alive || on || !q) return
    const dx = q.pos[0] - p.pos[0], dz = q.pos[2] - p.pos[2], e = lerp(0.42, 0.08, L.comp), a = Math.atan2(-dx, -dz) + R(-e, e), l = Math.hypot(dx, dz) * R(1 - e, 1 + e)
    senses.note({ who: q.id, pos: [p.pos[0] - Math.sin(a) * l, q.pos[1], p.pos[2] - Math.cos(a) * l], sure: 0.9, src: 'hurt' }); listen = 0; hold = 0; rock = null; if (rand(r) < L.panic) panic = true
  }
  function clear(o, t) { const d = [t[0] - o[0], t[1] - o[1], t[2] - o[2]], l = Math.hypot(...d) || 1; return W.raycast(o, [d[0] / l, d[1] / l, d[2] / l], l).t >= l - 0.1 }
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
  /* 死斗里下一步去哪：先随机想到几处（楼上楼下都会想到），再按自己的处境打分，挑最划算的。
   * 看得远对步枪、狙击是好事，对霰弹枪是坏事；残血时不愿意暴露；知道敌人大概在哪就找能看到那里的位置；太远的懒得去。
   * 水平越低越想不周全，分数里的随机成分越大。 */
  function roam() {
    const p = me(), w = WEAPONS[load[load.slot]], reach = REACH[w.cls][1], like = { sniper: 1.5, rifle: 0.8, heavy: 0.9, sidearm: 0.1, smg: -0.5, shotgun: -1.1 }[w.cls], hurt = p.hp < 45 ? 1 : 0, know = last && lostT < 14 ? last : null
    let best = null, bs = -1e9
    for (let i = 0; i < 9; i++) {
      const l = i % 3 === 2 && spots.high.length ? spots.high : spots.low, c = l[Math.floor(rand(r) * l.length)], d = Math.hypot(c.x - p.pos[0], c.z - p.pos[2]) + Math.abs(c.y - p.pos[1]) * 2.5
      let v = (c.view * 2.2 + c.above * 1.3) * like - c.open * (0.35 + hurt * 1.6) - d * 0.022 - (d < 5 ? 0.8 : 0) + R(-1, 1) * lerp(1.7, 0.35, L.comp)
      if (know) { const k = Math.hypot(c.x - know[0], c.z - know[2]); v -= k * 0.02 * (hurt ? -1 : 1); if (k > REACH[w.cls][0] && k < reach && clear([c.x, c.y + 1.5, c.z], [know[0], know[1] + 1.2, know[2]])) v += (0.5 + (c.y - know[1] > 1.5 ? 0.45 : 0)) * (hurt ? -1 : 1) * L.comp }
      if (v > bs) { bs = v; best = c }
    }
    return [best.x, best.y, best.z]
  }
  function reset(p) {
    yaw = p.yaw; pitch = 0; path = []; last = null; lostT = 9; on = false; shade = null; gone = false; tip = null; plan = null; plans = {}; play = null; soft = false; senses.reset(); foe = null; repath = 0; goal = null; hide = null; camp = 0; burst = 0; hp = p.hp; hand.reset(); gaze.reset(); listen = 0; rock = null; doubtT = R(2, 6); mind = R(3, 10); prize = null; passed = {}; useT = 0; facing = null; lean = 0
    shopT = R(0.8, 7); shopped = false; toy = 0; toyT = R(0.5, 4); task = 0; act = 0; actT = R(0.5, 4); panic = false; hold = 0; hopT = R(1, 6); eyesT = R(0, 2); still = 0; stab = false; if (brain) { load = [...p.load]; load.slot = p.load[0] ? 0 : p.load[1] ? 1 : 2; return }
    const g = L.guns[Math.floor(rand(r) * L.guns.length)]
    load = WEAPONS[g].slot ? [p.load[0], g] : [g, SIDE[Math.floor(rand(r) * SIDE.length)]]
    load.slot = load.main = WEAPONS[g].slot
  }
  /* 想看世界里的一个点 */
  function view(p, q, more = {}) {
    if (!q) { aim = null; return }
    const l = Math.max(0.3, flat(q, p.pos)); aim = { ty: toward(p.pos, q), tp: clamp(Math.atan2(q[1] - p.pos[1] - eyeHeight(p), l), -1.1, 1.1), key: q, ...more }
  }

  function think() {
    const p = me(), s = sim.state
    seq++
    if (!p?.alive) { if (wasAlive) rise = R(0.9, 3.4); wasAlive = false; return { seq, buttons: p && MATCH.respawn - p.respawnT > rise && seq & 1 ? BTN.JUMP : 0, yaw, pitch } }      // 和真人一样，有人急着复活，有人等满时间
    if (!wasAlive) { wasAlive = true; reset(p) }
    yaw = p.yaw; pitch = p.pitch                               // 压住的后坐力会并进视角，以模拟里的为准
    const w = gunOf(p), [rMin, rMax] = w.reach || REACH[w.cls], vy = yaw + p.recY * RAD, vp = pitch + p.recP * RAD
    // 手里该拿哪一把：主武器打光了用手枪，手枪也打光了只剩刀
    { const has = (k) => p.load[k] && ammoOf(p, k) > 0, k = brain ? 0 : load.main; load.slot = has(k) ? k : has(1 - k) ? 1 - k : 2 }
    let b = 0, slot = load.slot; aim = null
    senses.tick(); if (s.phase !== 'live' && s.phase !== 'after') { senses.reset(); on = false; foe = null; last = null; lostT = 9; hide = null; plan = null; tip = null } else if ((seq + id) % 4 === 0) notice(p, w)      // 倒计时里不许预瞄，开战后双方同时开始反应
    hp = p.hp
    if (on) { lostT = 0; engaged += DT; last = shade ? [...shade] : [...foe.pos] } else lostT += DT
    if ((seq + id) % 4 === 2) decide(p, w, brain?.job(p)); if (brain && (seq + id) % 16 === 5) brain.news(p, told)
    if (brain && senses.map(brain.seen(6), !on && lostT > 1.5)) { if (!on && lostT > 3 && !plan) gaze.blank(R(...L.glance)) }
    const danger = lostT < 2.5 && last, weak = p.hp < 40 || p.reloadT > 0 || (p.mag === 0 && w.mag)
    hideT -= DT
    if (danger && weak && hideT <= 0) { hideT = 2.2; hide = rand(r) < L.cover ? findCover(p, last) : null; if (hide) { path = nav.path(p.pos, hide, taste); repath = 3; quick = rand(r) < L.run } }
    if (hide && (!weak || hideT <= 0)) { hide = null; path = [] }

    const J = brain?.job(p); if (!on) still = (J?.there || camp > 0 || listen > 0 || plan?.k === 'hold') && Math.hypot(p.vel[0], p.vel[2]) < 0.5 ? still + DT : 0      // 架好了角度等人：反应更快，准星也已经在位
    if (on && !(J?.stick && J.use && dist2(p, { pos: J.goal }) < 1.4)) {
      const f = fight(p, w, rMin, rMax, vy, vp); b = f.b; if (f.slot !== undefined) slot = f.slot
    } else {
      if (gone) { gone = false; hold = R(0.2, 0.55) + (1 - L.comp) * R(0, 0.3) }                              // 人刚躲到墙后：准星先留在那里，再想下一步
      burst = 0; tap = 0; if (lostT > 1.2) panic = false
      if (p.cur === load.slot && !p.reloadT && w.mag && p.spare[p.cur] > 0 && p.mag < w.mag * Math.min(0.97, L.greedy * self.greedy) && lostT > (p.mag < w.mag * 0.3 ? 0.3 : lerp(0.35, 1.5, L.comp))) b |= BTN.RELOAD
      const hunt = plan?.k === 'push' && !hide && !J?.use && !J?.stick; if (hunt && flat(plan.pos, p.pos) < 1.6) { senses.forget(plan.who); plan = null }
      repath -= DT; camp -= DT; slowT -= DT
      attend(p, J, hunt); if (hold > 0) hold -= DT
      const o = pause5(p, w, b, J); if (o !== null) b = o
      else if (brain) b = duty(p, w, J, b, hunt)
      else if (camp > 0 && !hunt) {                                         // 架住一个角度
        if (goal?.[3]) view(p, gaze.hold(p, goal[3], { calm: lostT > 4 })); if (w.scope) b |= BTN.ADS; b = fidget(p, w, b)
      } else {
        if (!hunt && !hide && lostT > 5 && path.length > 4 && (mind -= DT) < 0) { mind = R(5, 16); if (rand(r) < 0.35) { goal = roam(); path = []; repath = 0; listen = R(0.15, 0.6) } }      // 走到一半改主意，换个地方去
        if (repath <= 0 || !path.length) {
          if (!hunt && !hide) {
            if (goal && !path.length && rand(r) < L.hold * (w.scope ? 2 : 1) * (p.pos[1] > 1.6 ? 1.8 : 1)) { camp = R(1.5, 4); goal[3] = open(p) } else goal = null
            if (!goal) goal = roam()
            if (slowT <= 0) slowT = rand(r) < L.walk * 0.6 ? R(1.5, 4) : -1
            quick = rand(r) < L.run
          }
          if (camp <= 0) path = nav.path(p.pos, hide || (hunt && plan ? plan.pos : goal || roam()), taste)
          repath = hunt ? 1 : 7
          if (hunt && !path.length) plan = null
        }
        b = walk(p, b, hunt)
      }
    }
    // 没有敌人的时候：买枪时换着把玩手里的东西，路还远、又没动静就拿着刀跑；要装包、要丢包就把包拿在手上
    if (!on) {
      if (J?.toss || (J?.use && J.k === 'plant' && dist2(p, { pos: J.goal }) < 9)) { slot = 3; if (p.cur === 3 && !p.equipT) b |= J.toss ? BTN.DROP : BTN.PLANT } else if (s.phase === 'buy') { if ((toyT -= DT) < 0) { toyT = R(1.2, 6); toy = rand(r) < 0.45 ? load.slot : rand(r) < 0.6 ? 2 : 1 } if (p.load[toy]) slot = toy } else if (self.knife && s.phase === 'live' && lostT > 6 && !p.reloadT && !p.climb && path.length && trip() > (p.cur === 2 ? 9 : 24) && (!brain || s.timeLeft > RULES.round - 8 - self.fidget * 5 || J?.site)) slot = 2
      b = weave(p, s.players, path, b, yaw, W, crowd)
    } else crowd.wait = 0
    slip -= DT; if (slip > 0) b |= BTN.CROUCH
    jump -= DT; if (jump > 0) b |= BTN.JUMP
    ;[yaw, pitch] = hand.step(yaw, pitch, p.recY * RAD, p.recP * RAD, aim ? aim.ty : vy, aim ? aim.tp : vp, aim ? { ...aim, shaky: panic ? 1.7 : 1 } : { idle: true })
    const cmd = { seq, buttons: b, yaw, pitch, slot, load: [load[0], load[1]] }
    if (J?.bag) cmd.bag = true
    if (brain && s.phase === 'buy' && (shopT -= DT) < 0) { if (!shopped) { cmd.buy = brain.shop(p); shopped = !cmd.buy } if (shopped) cmd.buy = brain.wish(p) || brain.gift(p); shopT = shopped ? R(1.2, 3.5) : R(0.3, 0.9) }
    return cmd
  }
  function trip() { return path.reduce((a, q, i) => a + (i ? flat(q, path[i - 1]) : 0), 0) }

  /* 注意到的敌人里先打谁：正在打的人优先，其次是近的、离准星近的 */
  function notice(p, w) {
    let best = null, bs = 1e9; const vis = senses.eyes(p, 4 * DT, { foe: on ? foe : null, blind: gaze.kind === 'blank', hint: last && lostT < 5 ? toward(p.pos, last) : null, still })
    for (const v of vis) { const k = (v.d + 6) * (v.q === foe && on ? 0.5 : 1) * (1 + v.off * 0.7) * (v.on ? 1 : 1.5); if (k < bs) { bs = k; best = v } }
    if (!best) { if (on) { on = false; gone = true; foe = null; shade = null } return }
    shade = best.ghost; if (best.on) brain?.spot(p, best.q); if (on && best.q === foe) return
    const was = on, off = best.off, far = best.d; foe = best.q; on = true; engaged = 0; hold = 0; listen = 0; rock = null; prize = null; plan = null; gone = false
    aimHead = rand(r) < L.head * (w.cls === 'shotgun' || w.scope === 2 ? 0.2 : 1); panic = !was && rand(r) < L.panic * (off > 0.5 || far < 8 ? 1.4 : 0.6) * (lostT < 3 ? 0.4 : 1); stopping = rand(r) < L.stop; duck = rand(r) < L.crouch; burst = 0; pause = 0; lean = rand(r) < L.push ? 1 : 0
    if (p.run && far < 13 && rand(r) < L.slide * (REACH[w.cls][1] < 20 ? 1.3 : 0.6)) slip = 0.12                               // 跑动中撞见人：滑铲压低身位抢近身
  }

  /* 觉得某处有敌人（听见、看见又跟丢、队友报点、小地图、中弹）以后怎么办。每条消息想一次，水平越低想得越久、越容易当没听见 */
  function decide(p, w, J) {
    if (on) { tip = null; plan = null; return }
    const now = senses.now; tip = null; if (plan && now > plan.until) { plan = null; path = []; repath = 0 }
    for (const c of senses.contacts(p)) {
      let d = plans[c.who]
      if (!d || d.first !== c.first || (d.k && ((Math.hypot(c.pos[0] - d.from[0], c.pos[2] - d.from[2]) > 8 && now - d.t > 2.5) || (['see', 'trade'].includes(c.src) && d.src !== c.src)))) d = plans[c.who] = { first: c.first, src: c.src, from: c.pos, t: now, wait: R(...L.mull) * (c.src === 'see' ? 0.35 : c.src === 'hurt' || c.src === 'trade' ? 0.4 : c.d < 12 ? 0.6 : 1), k: null }
      if ((d.wait -= 4 * DT) > 0) continue
      if (!d.k) { d.k = choose(p, c, J); d.t = now; start(p, w, c, d.k); if (brain && d.k !== 'none' && !['see', 'map', 'call'].includes(c.src)) brain.echo(p, c) }
      if (d.k === 'none') continue
      if (plan?.who === c.who && plan.k === 'push') plan.pos = c.pos; tip = { ...c, k: d.k }; last = c.pos; lostT = Math.max(0.03, c.age); break
    }
  }
  function choose(p, c, J) {
    const W = { ...L.act }, hurt = p.hp < 45, step = c.src === 'step' || c.src === 'reload', near = clamp((26 - c.d) / 16, 0, 1.2), sure = ['see', 'hurt'].includes(c.src); if (J?.stick || J?.toss) return 'face'
    if (sure) W.none *= 0.04; else W.none *= c.d > 30 ? 2.2 : c.d < 12 ? 0.5 : 1
    W.freeze *= (step ? near * 1.3 : 0.12) * (brain ? 1 : 0.4); W.hold *= (J && (DUG.includes(J.k) || J.there) ? 2.4 : 1) * (hurt ? 1.4 : 1) * (c.d < 34 ? 1 : 0.35) * (brain ? 1 : 0.35)
    const gang = senses.contacts(p, 5).length; W.push *= (hurt ? 0.25 : 1) * (gang > 1 ? 0.6 : 1) * (brain ? (DUG.includes(J?.k) ? 0.35 : J?.hunt ? 1.6 : 0.6) * (c.d > 30 ? 0.15 : 1) * (brain.chase(p, c.pos) ? 1 : 0.15) : 2 * (c.d > 45 ? 0.5 : 1))
    if (c.src === 'trade') { W.push *= lerp(0.6, 5, L.comp) * (hurt ? 0.4 : 1); W.none *= 0.4; W.freeze *= 2 }                    // 队友刚在旁边倒下：会玩的人立刻补枪，趁对面还没换位；新手常常愣住
    W.back *= (hurt ? 2.5 : gang > 1 ? 0.9 : 0.25) * near * (brain ? 1 : 0.5); if (J?.use || J?.bag) { W.push = W.freeze = 0; W.hold *= c.d < 18 ? 1 : 0.2 } if (hide) W.back = 0
    let x = rand(r) * Object.values(W).reduce((a, v) => a + v, 0); for (const k in W) if ((x -= W[k]) <= 0) return k; return 'face'
  }
  function start(p, w, c, k) {
    if (k === 'none') return; camp = 0; soft = rand(r) < L.soft; const now = senses.now; plan = null
    if (c.src === 'shot' && c.d < 24 && rand(r) < 0.45 + 0.5 * L.sense) gaze.snap(p, c.pos, R(0.35, 0.75))
    if (k === 'freeze') { listen = R(0.5, 1.9) * (brain ? 1 : 0.5); gaze.reset() }
    if (k === 'push') { plan = { k, who: c.who, pos: c.pos, until: now + R(3.5, 8) }; path = []; repath = 0; quick = !soft }
    if (k === 'hold') { const at = perch(p, c.pos); plan = { k, who: c.who, pos: c.pos, until: now + R(1.8, 6) * (brain ? 1 : 0.45), at, way: at ? nav.path(p.pos, at) : null } }
    if (k === 'back') { hideT = R(1.6, 3.6); hide = findCover(p, c.pos); if (hide) { path = nav.path(p.pos, hide, taste); repath = 3; quick = rand(r) < L.run } }
  }
  /* 附近哪里最适合架住 from 过来的人：看得到他会露头的口子，身边又有墙可以靠；现在站的地方就行就不动 */
  function perch(p, from) {
    const m = gaze.mouth(p, from); if (!m) return null; const score = (x, y, z) => { if (!clear([x, y + 1.55, z], [m[0], m[1], m[2]])) return -9; const a = Math.atan2(-(m[0] - x), -(m[2] - z)); let v = 0; for (const k of [1, -1]) if (W.raycast([x, y + 1.1, z], [-Math.sin(a + k * 1.57), 0, -Math.cos(a + k * 1.57)], 1.3).t < 1.3) v += 1; const l = Math.hypot(m[0] - x, m[2] - z); return v - (l < 5 ? (5 - l) * 0.4 : 0) - (l > 24 ? 0.5 : 0) }
    let best = null, bs = score(...p.pos) + 0.8
    for (let i = 0; i < 14; i++) { const a = R(0, 6.283), l = R(1, 5.5), n = nav.nearest(p.pos[0] + Math.cos(a) * l, p.pos[2] + Math.sin(a) * l, p.pos[1]); if (n < 0 || Math.abs(nav.h[n] - p.pos[1]) > 0.6) continue; const v = score(nav.X(n), nav.h[n], nav.Z(n)) - l * 0.18 + R(-1, 1) * (1 - L.comp); if (v > bs) { bs = v; best = [nav.X(n), nav.h[n], nav.Z(n)] } }
    return best
  }

  /* 对枪 */
  function fight(p, w, rMin, rMax, vy, vp) {
    let b = 0, slot; const hb = hitboxes(shade ? { ...foe, pos: shade } : foe), t = aimHead && !panic ? hb.head.c : hb.body.a.map((v, i) => v + (hb.body.b[i] - v) * 0.7), e = p.pos[1] + eyeHeight(p)
    const lead = 0.05 * L.lead, dx = t[0] + foe.vel[0] * lead - p.pos[0], dy = t[1] - e, dz = t[2] + foe.vel[2] * lead - p.pos[2], dist = Math.hypot(dx, dz)
    aim = { ty: Math.atan2(-dx, -dz), tp: Math.atan2(dy, dist), key: foe.id * 2 + (aimHead ? 1 : 0), fast: true, size: (aimHead ? 0.12 : 0.2) / Math.max(1, dist) }
    const off = Math.hypot(wrap(aim.ty - vy), aim.tp - vp) * dist, tol = w.pellets > 1 ? 0.6 + dist * 0.04 : (w.scope ? 0.3 : L.tol * (aimHead ? 0.62 : 1)) + 0.014 * dist * (1.6 - L.comp), going = burst > 0
    pause -= DT; sideT -= DT; tap -= DT
    if (sideT <= 0) { sideT = R(0.3, 0.85) * lerp(1.5, 1, L.comp); side = rand(r) > L.strafe ? 0 : side && rand(r) < 0.75 ? -side : rand(r) < 0.5 ? -1 : 1; if (rand(r) < 0.3) lean = rand(r) < L.push ? 1 : 0; if (rand(r) < 0.35) duck = rand(r) < L.crouch }
    const fast = Math.hypot(p.vel[0], p.vel[2]) > w.speed * AIM.accurateSpeed, scoped = !w.scope || dist < 4 || p.ads > 0.97
    if ((off < tol || (going && off < tol * lerp(3, 1.8, L.comp))) && pause <= 0 && p.mag > 0 && scoped) {
      if (burst <= 0) { burst = Math.round(R(...L.burst) * (panic ? 3 : dist < 7 ? 2 : dist > 25 ? 0.6 : 1)); held = p.mag }
      if (fast && dist > 4 && stopping && !panic && w.cls !== 'shotgun') b |= brake(p)                                                   // 急停后再开枪
      else if (w.mode === 'auto' && !(w.burst && p.ads > 0)) { b |= BTN.FIRE; if (held - p.mag >= burst) { burst = 0; pause = R(...L.rest); if (rand(r) < 0.5) aimHead = rand(r) < L.head } }
      else if (tap <= 0) { b |= BTN.FIRE; tap = w.burst ? R(0.3, 0.55 - L.comp * 0.15) : Math.max(w.interval, 0.1) * (w.mode === 'semi' ? R(1.05, 1.7 - L.comp * 0.5) : 1) }
      if (lean && !stopping) b |= BTN.FWD
    } else if (dist > rMax && !hide) b |= BTN.FWD | (side > 0 ? BTN.RIGHT : side < 0 ? BTN.LEFT : 0)
    else if (dist < rMin) b |= BTN.BACK
    else b |= (side > 0 ? BTN.RIGHT : side < 0 ? BTN.LEFT : 0) | (lean ? BTN.FWD : 0)
    if (w.cls === 'shotgun' && dist > 5) b = (b & ~BTN.BACK) | BTN.FWD
    if (w.scope ? dist > 4 : dist > lerp(6 + self.ads * 12, 11, L.comp) && !(panic && dist < 20)) b |= BTN.ADS
    if (duck && burst > 0 && dist > 6) b |= BTN.CROUCH
    if (p.mag === 0 && !w.shell && w.slot === 0 && p.load[1] && ammoOf(p, 1) && dist < 12 && L.comp > 0.4) slot = 1                                          // 打空就切手枪
    // 刀：摸到背后时有人会掏刀，贴脸又打空了也会；被发现就换回枪
    { const back = (-Math.sin(foe.yaw) * dx - Math.cos(foe.yaw) * dz) / (dist || 1) > 0.5, dry = p.mag === 0 && p.cur !== 2 && (p.cur === 1 || !p.load[1] || (self.knife && dist < 3)) || (p.cur === 2 && !ammoOf(p, 0) && !ammoOf(p, 1))
      if (engaged <= DT * 1.5) stab = back && self.knife && dist < 8 && rand(r) < (p.cur === 2 ? 0.85 : 0.5); else if (stab && (!back && dist > 4.5 || dist > 9)) stab = false
      if (stab || (dry && dist < 4.5)) { slot = 2; if (p.cur === 2) { b = b & ~(BTN.BACK | BTN.ADS | BTN.FIRE | BTN.CROUCH) | (dist > 1.1 ? BTN.FWD : 0); if (dist < 1.8 && off < 0.5 && (tap <= 0 || p.swing)) { b |= p.cool > 0 ? 0 : back && L.comp > 0.5 ? BTN.ADS : BTN.FIRE; tap = R(0, 0.35) * (1 - L.comp) } } } }
    if (hide) b = (b & ~(BTN.FWD | BTN.BACK | BTN.LEFT | BTN.RIGHT | BTN.CROUCH)) | steer(p, yaw)
    return { b, slot }
  }

  function attend(p, J, hunt) {
    listen -= DT; doubtT -= DT
    // 知道前面有人：快到口子时犹豫一下，探半个身子出去又缩回来
    if (!rock && doubtT < 0 && path.length > 1 && !hide && !hunt && !J?.use && tip && p.ground && !p.climb && flat(path[0], p.pos) < 1.6 && tip.d < 22) { doubtT = R(4, 10); if (rand(r) < L.doubt) rock = { t: 0, out: R(0.14, 0.26), back: R(0.18, 0.3), stay: R(0.2, 1.1), n: rand(r) < L.comp * 0.5 ? 2 : 1 } }
  }
  /* 停住想一想：在听，或者在门口试探。返回 null 表示没有在停 */
  function pause5(p, w, b, J) {
    const where = lostT < 9 ? last : null, stop = sim.state.phase === 'live' && !hide && !J?.use && !J?.toss && !J?.bag
    if (rock && stop) {
      rock.t += DT; const T = rock.out + rock.back; if (where) view(p, gaze.mouth(p, where), { relax: 1.4 })
      if (rock.t < rock.out) return b | steer(p, yaw)
      if (rock.t < T) { const k = steer(p, yaw); return b | (k & BTN.FWD ? BTN.BACK : 0) | (k & BTN.BACK ? BTN.FWD : 0) | (k & BTN.LEFT ? BTN.RIGHT : 0) | (k & BTN.RIGHT ? BTN.LEFT : 0) }
      if (rock.t < T + rock.stay) return b
      if (--rock.n > 0) { rock.t = 0; return b } rock = null; return b
    }
    rock = null
    if (hold > 0 && last && stop) { view(p, gaze.look([last[0], last[1] + 1.45, last[2]], 'gone'), { relax: 1.1 }); return b }
    if (listen > 0 && stop) { if (where) view(p, gaze.mouth(p, where), { relax: 1.4 }); return b }
    if (plan?.k === 'hold' && stop) {                                       // 换到能架住口子的地方，等他出来
      view(p, gaze.mouth(p, plan.pos), { relax: 1.3 }); const n = plan.way?.[0]; if (!n) return fidget(p, w, b)
      if (flat(n, p.pos) < 0.4) plan.way.shift(); path = [n]; b |= steer(p, yaw); path = []; repath = 0; return soft ? b | BTN.WALK : b
    }
    return null
  }

  /* 站着时的小动作：挪半步、蹲一下、看看枪；新手更闲不住 */
  function fidget(p, w, b) {
    actT -= DT
    if (actT <= 0) {
      if (act && again) { act = act & BTN.LEFT ? BTN.RIGHT : BTN.LEFT; actT = again; again = 0 } else if (act) { act = 0; actT = R(0.8, 4) / (L.fidget * self.fidget + 0.35) } else {
        const k = rand(r), calm = lostT > 7
        if (k < 0.5) { act = rand(r) < 0.5 ? BTN.LEFT : BTN.RIGHT; actT = R(0.08, 0.3); if (rand(r) < 0.35) act |= BTN.WALK; else if (rand(r) < 0.7) again = actT * R(0.9, 1.1) } else if (k < 0.75) { act = BTN.CROUCH; actT = rand(r) < 0.4 ? R(0.12, 0.3) : R(0.6, 3.5) } else if (k < 0.85 && calm) { act = BTN.INSPECT; actT = 0.1 } else if (k < 0.92 && calm && rand(r) < L.hop * self.hop) { act = BTN.JUMP; actT = 0.1 } else actT = R(0.5, 2)
      }
    }
    return b | act
  }
  /* 沿着 path 走：转向、奔跑、攀爬、卡住时重来。往哪看由眼睛决定，脚自己会配合 */
  function walk(p, b, hunt) {
    const n = path[0]
    if (n) {
      const d = Math.hypot(n[0] - p.pos[0], n[2] - p.pos[2]); if (d < 0.45) path.shift()
      const rise = n[1] - p.pos[1], where = last && lostT < 7 ? last : null, near = where && flat(where, p.pos) < 34
      const v = Math.hypot(p.vel[0], p.vel[2]), go = v > 1.5 ? Math.atan2(-p.vel[0], -p.vel[2]) : toward(p.pos, n)
      view(p, gaze.walk(p, path, go, { danger: near ? where : null, calm: lostT > 5 && !near, run: p.run === 2 }), { relax: near || hunt ? 1.25 : 1.9 })
      b |= steer(p, yaw)
      if (soft && where && !hide && flat(where, p.pos) < 24) b |= BTN.WALK                                       // 觉得对面就在附近：放轻脚步，不让他听见
      if (slowT > 0 && !hunt && !hide) b |= BTN.WALK
      if ((n[3] && p.pos[1] > n[1] - 0.4 && d < 2.1) || (rise > 0.6 && (d < 1.7 || p.climb))) {                                                                                   // 路线要翻上箱子、矮墙：对准边沿，跳起来攀上去
        const to = Math.atan2(-(n[0] - p.pos[0]), -(n[2] - p.pos[2])), off = Math.abs(wrap(to - yaw)), drift = v > 1 && (-Math.sin(to) * p.vel[0] - Math.cos(to) * p.vel[2]) / v < 0.93
        aim = { ty: to, tp: clamp(rise * 0.25, 0, 0.5), key: n, size: 0.05, relax: 1.1, fast: true }; b &= ~(BTN.WALK | BTN.LEFT | BTN.RIGHT | BTN.FWD | BTN.BACK); if (off < 0.3 || p.climb || !p.ground) b |= BTN.FWD; if (off < 0.2 && !drift && p.ground && !p.jumpHeld) b |= BTN.JUMP
      } else if (quick && !(b & BTN.WALK) && b & BTN.FWD && !p.reloadT && (hide || !last || lostT > 1.5 && !hunt || Math.hypot(last[0] - p.pos[0], last[2] - p.pos[2]) > 12)) {
        // 赶路用跑的；逃去掩体或者路还远就冲刺，快到掩体时滑进去
        const left = d + trip()
        if (left > 3.5 || hide) b |= BTN.SPRINT | (hide || (left > 14 && L.comp > 0.6) ? BTN.DASH : 0)
        if (hide && p.run && left < 4.5 && left > 2 && rand(r) < L.slide * 0.12) slip = 0.12
      }
      // 赶路时顺手跳两下：只在前面又直又空、附近没有敌人的时候
      if (b & BTN.SPRINT && lostT > 8 && self.hop && (hopT -= DT) < 0) { hopT = R(3, 14) / (L.hop * self.hop + 0.15); if (d > 3.5 && W.raycast([p.pos[0], p.pos[1] + 0.7, p.pos[2]], [-Math.sin(go), 0, -Math.cos(go)], 7).t >= 7) b |= BTN.JUMP }
      stuck = v < 0.4 && !p.equipT && !p.climb ? stuck + DT : 0
      if (stuck > 0.6) { path = []; repath = 0; goal = null; plan = null; play = null; hide = null; stuck = 0; jump = 0.1; prize = null; if (prizeT) passed[prizeT] = 1 }
    }
    return b
  }
  /* 地上的枪：看得上就过去，低头看一眼，按拾取。换不换由每个人自己定一次，不会来回犹豫 */
  function looting(p, J) {
    if (prize) { prize = sim.state.rd.drops.includes(prize) && !(lostT < 1.2 && last) && brain.worth(p, prize) > 0 ? prize : null; if (!prize) { path = []; repath = 0 } }
    if (!prize && seq % 16 === 0 && !J?.use && !J?.toss && !J?.bag && !J?.stick && !hide && (lostT > 1.5 || !last)) { const g = brain.loot(p, (q) => passed[q.uid]); if (g) { prizeT = g.uid; if (p.load[WEAPONS[g.gun].slot] && rand(r) > L.pick) passed[g.uid] = 1; else { prize = g; path = []; repath = 0; useT = R(0.12, 0.45) } } }
    return prize
  }
  /* 5v5：照全队的安排做事。到了就架住角度；要装弹拆弹就按住；没到就走过去 */
  function duty(p, w, J, b, hunt) {
    if (!J) return b
    const g = looting(p, J), base = play && play.key === J.key ? play.at : J.goal, to = hide || (hunt && plan ? plan.pos : g?.pos || J.via?.[0] || base), l = Math.hypot(to[0] - p.pos[0], to[2] - p.pos[2]), here = !hunt && !hide && !g && !J.via?.length && l < (J.use ? 0.5 : play?.tight ? 0.35 : 0.8) && Math.abs(to[1] - p.pos[1]) < 1.2, buy = sim.state.phase === 'buy'
    if (g && !hunt && !hide && l < 1.35) {                                      // 到枪跟前了：看着它，按一下
      view(p, gaze.look([g.pos[0], g.pos[1] + 0.1, g.pos[2]], 'gun'), { relax: 1.2, size: 0.12 }); path = []; repath = 0; useT -= DT
      if (useT < 0) { b |= BTN.USE; if (useT < -0.1) useT = 0.3 } return b
    }
    const defuse = J.k === 'defuse' && l < 1.1 && !hide
    if (J.wait || here || defuse) {
      path = []; repath = 0
      if (J.use) { const B = J.k === 'defuse' ? J.goal : [p.pos[0] - Math.sin(yaw) * 0.6, p.pos[1], p.pos[2] - Math.cos(yaw) * 0.6]; view(p, gaze.look([B[0], B[1] + 0.2, B[2]], 'bomb')); return b & ~BTN.RELOAD | (J.k === 'plant' ? BTN.PLANT : BTN.USE) | BTN.CROUCH }
      if (buy) idle(p, J); else {
        const q = last && lostT < 4 ? last : J.look
        if (q && last && lostT < 4) view(p, gaze.mouth(p, last), { relax: 1.3 }); else if (q) view(p, gaze.hold(p, q, { calm: lostT > 3 && !tip })); else view(p, gaze.hold(p, [p.pos[0] - Math.sin(J.yaw ?? facing ?? yaw) * 9, p.pos[1], p.pos[2] - Math.cos(J.yaw ?? facing ?? yaw) * 9], { calm: lostT > 3 }))
      }
      if (facing === null || J.yaw !== undefined) facing = J.yaw ?? yaw
      if (!buy && !J.wait && !J.use) stance(p, J)
      b = fidget(p, w, b); if (w.scope && !J.wait && (J.k === 'hold' || J.k === 'post')) b |= BTN.ADS
      return b
    }
    facing = null
    const key = J.key + (g ? 0.5 : 0) + (hunt ? 0.25 : 0) + (play?.key === J.key ? play.n * 1e-4 : 0)
    if (task !== key) { task = key; path = []; repath = 0; quick = J.run && (L.run >= 0.7 || rand(r) < L.run) }
    if (repath <= 0 || !path.length) { path = nav.path(p.pos, to, taste); repath = hunt ? 1 : 5 + R(0, 2); if (!path.length) path = [[...to]] }
    b = walk(p, b, hunt)
    if (play?.key === J.key && play.n && !hunt && !hide) b = b & ~BTN.SPRINT & ~BTN.DASH | (play.walk ? BTN.WALK : 0)
    if (J.sneak && !hunt && !g && Math.hypot(J.goal[0] - p.pos[0], J.goal[2] - p.pos[2]) < 22) b = b & ~BTN.SPRINT & ~BTN.DASH | BTN.WALK
    if (J.quiet && !hunt) b = b & ~BTN.SPRINT & ~BTN.DASH | BTN.WALK
    // 前面有队友朝同一个方向走：让开几步，别贴着他的背
    if (p.ground && !p.climb && !J.use) { const v = Math.hypot(p.vel[0], p.vel[2]); if (v > 1.5) for (const q of sim.state.players) { if (q === p || !q.alive || q.team !== p.team) continue; const dx = q.pos[0] - p.pos[0], dz = q.pos[2] - p.pos[2], d = Math.hypot(dx, dz); if (d < 4.5 && Math.abs(q.pos[1] - p.pos[1]) < 1.2 && (dx * p.vel[0] + dz * p.vel[2]) / (d * v || 1) > 0.7 && (q.vel[0] * p.vel[0] + q.vel[2] * p.vel[2]) / v > 1.5) { b &= ~BTN.SPRINT & ~BTN.DASH; if (d < 3) b |= BTN.WALK; break } } }
    // 和队友挤在一起时错开一点
    if (p.ground && !p.climb) for (const q of sim.state.players) if (q !== p && q.alive && q.team === p.team && q.id < id && dist2(p, q) < 1.1) { b = b & ~BTN.SPRINT & ~BTN.DASH | (seq & 64 ? BTN.LEFT : BTN.RIGHT); break }
    return b
  }
  /* 守在一个地方时不会一直站着：换个角度、缩回去再探、往前摸一段抢信息。每隔一会儿挑一样，爱做什么看水平 */
  function stance(p, J) {
    if (play?.key !== J.key) { play = { key: J.key, at: J.goal, n: 0, t: R(...L.keen), site: J.look ? around(J.goal, J.look) : null, again: 0 }; return }
    if (!play.site || tip || (play.t -= DT) > 0) return
    const S = play.site, go = (at, t, more = {}) => { Object.assign(play, { at, t, tight: false, walk: rand(r) < 0.25 + L.comp * 0.75, back: null, ...more }); play.n++ }
    if (play.back) return go(play.back, play.again-- > 0 ? R(0.25, 0.9) : R(...L.keen), { tight: true, back: play.again > 0 ? play.at : null })
    let x = rand(r), k = 'look'; for (const q in L.habit) if ((x -= L.habit[q]) <= 0) { k = q; break } if (J.k === 'post' && k === 'info') k = 'jiggle'
    if (k === 'shift' && S.spots.length) return go(S.spots[Math.floor(rand(r) * S.spots.length)], R(...L.keen))
    if (k === 'info' && S.info) return go(S.info, R(0.7, 2.6), { back: rand(r) < 0.5 || !S.spots.length ? J.goal : S.spots[Math.floor(rand(r) * S.spots.length)], again: 0 })
    if (k === 'jiggle') { const c = S.cover.find((c) => flat(c, p.pos) < 2.2); if (c) return go(c, R(0.2, 1.1), { back: [...p.pos], tight: true, again: rand(r) < 0.45 ? 2 : 0, walk: rand(r) < L.comp }) }
    play.t = R(...L.keen) * 0.7
  }
  /* 一个站位附近：还能从哪几处看住同一个口子、哪里可以缩回去、往前走到哪能多看一眼 */
  function around(at, look) {
    const key = [at, look].map((q) => q.map((v) => v.toFixed(1)).join()).join('|'), all = nav.sites ||= {}; if (all[key]) return all[key]
    const q = { seed: 11 + key.length }, S = all[key] = { spots: [], cover: [], info: null }, eye = (c) => [c[0], c[1] + 1.55, c[2]], aimAt = [look[0], look[1] + 1.3, look[2]]
    for (let i = 0; i < 70; i++) {
      const a = rand(q) * 6.283, l = 0.8 + rand(q) * 5.5, n = nav.nearest(at[0] + Math.cos(a) * l, at[2] + Math.sin(a) * l, at[1]); if (n < 0 || Math.abs(nav.h[n] - at[1]) > 0.7) continue
      const c = [nav.X(n), nav.h[n], nav.Z(n)]; if (!clear(eye(at), eye(c)) && flat(c, at) > 3) continue
      if (clear(eye(c), aimAt)) { if (S.spots.length < 5 && flat(c, look) > 5 && flat(c, at) > 1.4 && S.spots.every((o) => flat(o, c) > 1.5)) S.spots.push(c) } else if (S.cover.length < 14 && [at, ...S.spots].some((o) => flat(o, c) < 2.1)) S.cover.push(c)
    }
    let left = 6 + rand(q) * 4, a = at; for (const c of nav.path(at, look)) { const d = flat(a, c); if (d >= left) { const k = left / d, n = nav.nearest(a[0] + (c[0] - a[0]) * k, a[2] + (c[2] - a[2]) * k, a[1] + (c[1] - a[1]) * k); if (n >= 0) S.info = [nav.X(n), nav.h[n], nav.Z(n)]; break } left -= d; a = c }
    return S
  }
  /* 买枪阶段：低头买东西时手不动，买完看看队友、看看出口，谁也不会整整齐齐朝着一个方向站着 */
  function idle(p, J) {
    if (!shopped) { aim = null; return }
    if ((eyesT -= DT) < 0) {
      eyesT = R(0.7, 3.6); const m = sim.state.players.filter((q) => q !== p && q.team === p.team && q.alive && clear([p.pos[0], p.pos[1] + 1.5, p.pos[2]], [q.pos[0], q.pos[1] + 1.4, q.pos[2]])), k = rand(r), out = J.look ? toward(p.pos, J.look) : p.yaw, a = out + R(-1.3, 1.3), h = p.pos[1] + 1.55
      turnT = k < 0.35 && m.length ? m[Math.floor(rand(r) * m.length)] : k < 0.5 ? null : k < 0.75 ? [p.pos[0] - Math.sin(out) * 9, h + self.high, p.pos[2] - Math.cos(out) * 9] : [p.pos[0] - Math.sin(a) * 6, h + R(-1.2, 0.6), p.pos[2] - Math.cos(a) * 6]
    }
    view(p, turnT?.pos ? gaze.look([turnT.pos[0], turnT.pos[1] + 1.4, turnT.pos[2]], 'mate') : turnT || null, { relax: 2 })
  }
  /* 朝下一个路点走要按哪几个键。左右键带一点粘性，不会一下一下地抖 */
  function steer(p, yaw) {
    const n = path[0]; if (!n) { sideKey = 0; return 0 }
    const rel = wrap(Math.atan2(-(n[0] - p.pos[0]), -(n[2] - p.pos[2])) - yaw), c = Math.cos(rel), s = Math.sin(rel)
    sideKey = Math.abs(s) > 0.38 ? Math.sign(s) : Math.abs(s) < 0.14 || Math.sign(s) !== sideKey ? 0 : sideKey
    return (c > 0.38 ? BTN.FWD : c < -0.38 ? BTN.BACK : 0) | (sideKey > 0 ? BTN.LEFT : sideKey < 0 ? BTN.RIGHT : 0)
  }
  /* 视野最开阔的方向，架枪时朝那边 */
  function open(p) {
    let best = yaw, bd = 0
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8 + R(-0.1, 0.1), d = W.raycast([p.pos[0], p.pos[1] + 1.5, p.pos[2]], [-Math.sin(a), 0, -Math.cos(a)], 40).t; if (d > bd) { bd = d; best = a } }
    const d = Math.min(bd, 14); return [p.pos[0] - Math.sin(best) * d, p.pos[1], p.pos[2] - Math.cos(best) * d]
  }
  function brake(p) {
    const f = -Math.sin(yaw) * p.vel[0] - Math.cos(yaw) * p.vel[2], r2 = Math.cos(yaw) * p.vel[0] - Math.sin(yaw) * p.vel[2]
    let b = 0
    if (Math.abs(f) > 0.8) b |= f > 0 ? BTN.BACK : BTN.FWD
    if (Math.abs(r2) > 0.8) b |= r2 > 0 ? BTN.LEFT : BTN.RIGHT
    return b
  }
}
