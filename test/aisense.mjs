/* AI 的感知体检：不看比分，只看「屏幕里出现了敌人，多久有反应」「该听见的有没有听见」「都走哪条路」「站着不动多久」。
 * node test/aisense.mjs [bomb|dm] [水平,水平] [局数]   加 --check 时达不到标准就报错退出 */
import { MAPS } from '../next/core/maps/index.js'
import { BOMB_MAPS } from '../next/core/maps/bomb.js'
import { LocalSession } from '../next/client/session.js'
import { createBot } from '../next/core/bot.js'
import { WEAPONS } from '../next/core/weapons.js'
import { eyeHeight, hitboxes } from '../next/core/sim.js'
import { DT } from '../next/core/constants.js'

const arg = process.argv.slice(2).filter((a) => a[0] !== '-'), mode = arg[0] || 'bomb', levels = (arg[1] || 'easy,normal,hard,elite').split(','), games = +(arg[2] || 2)
const RAD = Math.PI / 180, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), med = (l, k = 0.5) => (l.length ? [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * k))] : NaN)
const HALF_W = 50 * RAD, HALF_H = 32 * RAD                                     // 屏幕能看见的范围：横向约 100 度

export function measure(level, seed) {
  let sd = seed; const rnd = Math.random; Math.random = () => (sd = (sd * 16807) % 2147483647) / 2147483647
  const s = new LocalSession(); let me
  if (mode === 'bomb') { s.setMap(BOMB_MAPS.snow); s.startRounds({ name: 'ME', mates: ['a', 'b', 'c', 'd'], enemies: ['e', 'f', 'g', 'h', 'i'], level, first: 4 }); me = createBot(s.sim, s.nav, 1, level, 99 + seed, s.teams[0]) }
  else { s.setMap(MAPS[process.env.MAP || 'harbor']); s.start({ name: 'ME', enemies: [...'abcdefg'], load: ['kv7', 'p9'], levels: Array(7).fill(level) }); me = createBot(s.sim, s.nav, 1, level, 99 + seed) }
  s.me.isBot = true; const st = s.state, bots = [me, ...s.bots], W = s.world, o = { ep: [], still: 0, frozen: 0, alive: 0, does: {}, heard: { step: [0, 0], shot: [0, 0] }, lanes: {}, idleAt: 0, plan: {}, pitch: [], kills: 0, back: 0, wait: [] }
  const clear = (a, b) => { const d = b.map((v, i) => v - a[i]), l = Math.hypot(...d) || 1; return W.raycast(a, d.map((v) => v / l), l).t >= l - 0.1 }
  const foe = (p, q) => p !== q && (mode !== 'bomb' || p.team !== q.team), live = new Map(), mem = {}
  const end = (k, e) => { live.delete(k); if (e.vis >= 0.4) o.ep.push(e) }
  let t = 0; const T = mode === 'bomb' ? 64 * 60 * 25 : 64 * 200
  while (st.phase !== 'end' && t++ < T) {
    s.advance(DT + 1e-9, () => me.think()); if (s.teams) s.teams.forEach((x) => { x.talk.length = 0 })
    for (const e of s.drain()) {
      if (e.t === 'kill') { o.kills++; for (const [k, v] of live) if (k.endsWith('>' + e.id) || k.startsWith(e.id + '>')) end(k, v); const by = st.players[e.by - 1], v = st.players[e.id - 1]; if (by && v) { const a = Math.abs(wrap(Math.atan2(-(by.pos[0] - v.pos[0]), -(by.pos[2] - v.pos[2])) - v.yaw)); if (a > HALF_W) o.back++ } }
      if (e.t === 'go' && mode === 'bomb') { const p = s.teams[st.rd.atk].plan; o.plan[p.style] = (o.plan[p.style] || 0) + 1; o.first = t; for (const q of st.players) mem[q.id] = null }
      if (me.hear && (e.t === 'step' || e.t === 'shot')) { const q = st.players[e.id - 1]; if (!q || (e.t === 'step' && !e.loud)) continue; const far = e.t === 'step' ? 13 : Math.min(50, (WEAPONS[e.gun].loud || 30) * 1.6); for (const p of st.players) if (p.alive && foe(p, q)) { const d = Math.hypot(p.pos[0] - q.pos[0], p.pos[2] - q.pos[2]), D = bots[p.id - 1].debug; if (d < far && !D.on) { o.heard[e.t][1]++; const c = D.contacts?.[q.id]; if (c && c.told && Math.hypot(c.pos[0] - q.pos[0], c.pos[2] - q.pos[2]) < Math.max(8, d * 0.6)) { o.heard[e.t][0]++; const k = D.tip?.k || (c.t - c.first < 1.5 ? '还没想' : '不管'); o.does[k] = (o.does[k] || 0) + 1 } } } }
    }
    if (st.phase !== 'live') { live.clear(); continue }
    if (t % 2) continue
    for (const p of st.players) {
      if (!p.alive) continue; const D = bots[p.id - 1].debug, eye = [p.pos[0], p.pos[1] + eyeHeight(p), p.pos[2]], v = Math.hypot(p.vel[0], p.vel[2]), m = mem[p.id] ||= { yaw: p.yaw, still: 0 }
      o.alive += 2 * DT; if (v < 0.4) o.still += 2 * DT
      m.turn = (m.turn || 0) * 0.99 + Math.abs(wrap(p.yaw - m.yaw)); m.yaw = p.yaw; if (v < 0.4 && !D.on && m.turn < 0.04) o.frozen += 2 * DT      // 人不动、准星也不动
      if (!D.on && t % 16 === 0) o.pitch.push(p.pitch / RAD)
      for (const q of st.players) {
        if (!q.alive || !foe(p, q)) continue; const k = p.id + '>' + q.id, dx = q.pos[0] - eye[0], dz = q.pos[2] - eye[2], dist = Math.hypot(dx, dz), off = Math.abs(wrap(Math.atan2(-dx, -dz) - p.yaw)); let e = live.get(k)
        const hb = off < HALF_W && Math.abs(Math.atan2(q.pos[1] + 1.2 - eye[1], dist) - p.pitch) < HALF_H ? hitboxes(q) : null, see = hb && (clear(eye, hb.head.c) || clear(eye, hb.body.b))
        if (see) { e ||= { d: dist, off, vis: 0, gap: 0, react: null, fire: null, turn: null, busy: D.on && D.foe !== q.id }; e.vis += 2 * DT; e.gap = 0; e.t = (e.t || 0) + 2 * DT; if (D.on && D.foe === q.id) e.react ??= e.t; else if (D.on) e.busy = true; if (off < 5 * RAD && e.off > 9 * RAD) e.turn ??= e.t; if (p.sinceShot < 0.05) e.fire ??= e.t; live.set(k, e) }
        else if (e) { e.gap += 2 * DT; e.t += 2 * DT; if (e.gap > 0.5) end(k, e) }
      }
    }
  }
  Math.random = rnd; return o
}
const pct = (a, b) => (b ? Math.round(a / b * 100) + '%' : '-'), f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '-')
for (const level of levels) {
  const all = []; for (let i = 0; i < games; i++) all.push(measure(level, 31 + i * 57)); const S = (f) => all.reduce((a, o) => a + f(o), 0), ep = all.flatMap((o) => o.ep).filter((e) => !e.busy), one = ep.filter((e) => e.vis >= 1)
  console.log(`${mode} ${level}  死 ${S((o) => o.kills)}  屏幕里有敌人的次数 ${ep.length}`)
  for (const [n, a, b] of [['0-12m', 0, 12], ['12-25m', 12, 25], ['25m+', 25, 99]]) { const l = ep.filter((e) => e.d >= a && e.d < b), r = l.filter((e) => e.react !== null), l1 = one.filter((e) => e.d >= a && e.d < b); console.log(`  ${n.padEnd(7)} ${l.length} 次  没反应 ${pct(l.length - r.length, l.length)}  看得见满一秒仍没反应 ${pct(l1.filter((e) => e.react === null || e.react > 1).length, l1.length)} (${l1.length})  反应 中位 ${f2(med(r.map((e) => e.react)))}s 九成 ${f2(med(r.map((e) => e.react), 0.9))}s  开火 ${f2(med(l.filter((e) => e.fire !== null).map((e) => e.fire)))}s`) }
  console.log(`  听见 13 米内跑步 ${pct(S((o) => o.heard.step[0]), S((o) => o.heard.step[1]))}  枪声 ${pct(S((o) => o.heard.shot[0]), S((o) => o.heard.shot[1]))}  站着 ${pct(S((o) => o.still), S((o) => o.alive))}  人和准星都不动 ${pct(S((o) => o.frozen), S((o) => o.alive))}  背后被杀 ${pct(S((o) => o.back), S((o) => o.kills))}  俯仰中位 ${f2(med(all.flatMap((o) => o.pitch)))}°  听见以后 ${((d) => { const n = Object.values(d).reduce((a, v) => a + v, 0) || 1; return Object.entries(d).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + Math.round(v / n * 100) + '%').join(' ') })(all.reduce((a, o) => { for (const k in o.does) a[k] = (a[k] || 0) + o.does[k]; return a }, {}))}  打法 ${JSON.stringify(all.reduce((a, o) => { for (const k in o.plan) a[k] = (a[k] || 0) + o.plan[k]; return a }, {}))}`)
  // 达标线：看得见满一秒还没反应的比例、听见 13 米内跑步和枪声的比例、人和准星都不动的时间
  if (process.argv.includes('--check')) {
    const lim = { easy: 0.12, normal: 0.05, hard: 0.02, elite: 0.01 }[level], n = one.filter((e) => e.d < 25), bad = n.filter((e) => e.react === null).length / Math.max(1, n.length), step = S((o) => o.heard.step[0]) / S((o) => o.heard.step[1]), shot = S((o) => o.heard.shot[0]) / S((o) => o.heard.shot[1]), ice = S((o) => o.frozen) / S((o) => o.alive)
    for (const [ok, t] of [[bad <= lim, `25 米内看得见满一秒没反应 ${pct(bad, 1)}，上限 ${pct(lim, 1)}`], [step >= 0.5, `近处跑步只听见 ${pct(step, 1)}`], [shot >= 0.7, `枪声只听见 ${pct(shot, 1)}`], [ice <= 0.04, `人和准星都不动 ${pct(ice, 1)}`]]) if (!ok) { console.log('  ❌ ' + t); process.exitCode = 1 }
  }
}
