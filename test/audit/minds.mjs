/* AI 像不像人：不看代码怎么写，也不信它自己的内部状态，只看表现出来的动作。
 * 敌人出现在它的屏幕里，准星有没有转过去；近处有人开枪，会不会转头；会不会发呆；开打 10 秒后是不是总挤在同一个地方。 */
import { load, has } from './lib.mjs'

const RAD = Math.PI / 180, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), LEVELS = ['easy', 'normal', 'hard', 'elite']
/* 敌人在屏幕里露面满这么多秒才算数，一闪而过的不算 */
const LOOK = +(process.env.LOOK || 0.5)
const KEYS = ['seen', 'miss', 'near', 'nearMiss', 'heard', 'turned', 'chance', 'idle', 'alive']

function watch(S, W) {
  const P = S.state.players, live = new Map(), st = P.map(() => ({ ear: null, still: 0, yaw: 0, x: 0, z: 0 })), out = { ...Object.fromEntries(KEYS.map((k) => [k, 0])), times: [], at: '' }
  const eye = (p) => [p.pos[0], p.pos[1] + 1.6 - 0.5 * (p.crouch || 0), p.pos[2]], foe = (a, b) => a !== b && (a.team === undefined || a.team !== b.team)
  /* 屏幕横向约 100 度、纵向约 64 度。头或胸口有一处露出来就算看得见 */
  const sees = (a, b) => { const e = eye(a), dx = b.pos[0] - e[0], dz = b.pos[2] - e[2], d = Math.hypot(dx, dz), off = Math.abs(wrap(Math.atan2(-dx, -dz) - a.yaw)); if (d > 90 || d < 1 || off > 50 * RAD || Math.abs(Math.atan2(b.pos[1] + 1.2 - e[1], d) - a.pitch) > 32 * RAD) return null
    for (const h of [1.55, 1.1]) { const t = [dx, b.pos[1] + h - 0.5 * (b.crouch || 0) - e[1], dz], l = Math.hypot(...t); if (W.raycast(e, t.map((v) => v / l), l).t >= l - 0.4) return { d, off } } return null }
  const end = (k, e) => { live.delete(k); if (e.vis < LOOK || e.busy && e.react === null) return; out.seen++; if (e.d >= 12 && e.d < 25) out.near++; if (e.react === null) { out.miss++; if (e.d >= 12 && e.d < 25) out.nearMiss++; if (e.vis > (out.worst || 0)) { out.worst = e.vis; out.at = `在 ${e.pos}，${e.d.toFixed(0)} 米外的敌人在屏幕里 ${e.vis.toFixed(1)} 秒` } } else out.times.push(e.react) }
  return {
    step(i, ev) {
      for (const e of ev) { if (e.t === 'kill') for (const [k, v] of live) if (k.split('>').includes(String(e.id))) end(k, v)
        if (e.t === 'shot') { const by = P[e.id - 1]; for (const [j, p] of P.entries()) if (j && p.alive && by && foe(p, by) && !st[j].ear && ![...live.keys()].some((k) => k.startsWith(p.id + '>'))) { const dx = by.pos[0] - p.pos[0], dz = by.pos[2] - p.pos[2], off = Math.abs(wrap(Math.atan2(-dx, -dz) - p.yaw)); if (Math.hypot(dx, dz) < 20 && off > 1) st[j].ear = { to: Math.atan2(-dx, -dz), un: 2 * p.yaw - Math.atan2(-dx, -dz), off, t: 0, m: 0, y: 0 } } } }
      if (i % 4) return; const D = 1 / 16
      for (const [j, p] of P.entries()) { if (!j) continue; const s = st[j]; if (!p.alive) { Object.assign(s, { still: 0, ear: null }); continue } out.alive += D
        // 镜像方向也数一遍：本来就爱东张西望的，两边一样多，扣掉才是真的听见了
        if (s.ear) { s.ear.t += D; const lim = Math.max(0.5, s.ear.off * 0.5); if (Math.abs(wrap(s.ear.to - p.yaw)) < lim) s.ear.y ||= 1; if (Math.abs(wrap(s.ear.un - p.yaw)) < lim) s.ear.m ||= 1; if (s.ear.t > 1.5) { out.heard++; out.turned += s.ear.y; out.chance += s.ear.m; s.ear = null } }
        const now = P.filter((q) => q.alive && foe(p, q) && !(q.invuln > 0)).map((q) => [q, sees(p, q)]), aim = now.find(([, v]) => v && (v.off < 7 * RAD || v.off < 0.6 / v.d))
        for (const [q, v] of now) { const k = p.id + '>' + q.id; let e = live.get(k); if (v) { if (!e) live.set(k, e = { d: v.d, off: v.off, vis: 0, gap: 0, t: 0, react: null, busy: false, pos: p.pos.map((x) => x.toFixed(0)).join() }); e.vis += D; e.t += D; e.gap = 0
          if (e.react === null && (v.off < 7 * RAD || v.off < 0.6 / v.d) && (e.off > 7 * RAD || p.sinceShot < 0.4)) e.react = e.t; if (aim && aim[0] !== q) e.busy = true } else if (e) { e.t += D; if ((e.gap += D) > 0.5) end(k, e) } }
        const quiet = Math.abs(wrap(p.yaw - s.yaw)) < 0.05 && Math.hypot(p.pos[0] - s.x, p.pos[2] - s.z) < 0.3; if (quiet) { s.still += D; if (s.still > 4) out.idle += D } else Object.assign(s, { still: 0, yaw: p.yaw, x: p.pos[0], z: p.pos[2] }) }
    }, out,
  }
}

export async function minds({ only, secs = 60, levels = LEVELS, seed = 5 } = {}) {
  const { MAPS } = await load('next/core/maps/index.js'), { LocalSession } = await load('next/client/session.js'), rows = [], idle = () => ({ seq: 1, buttons: 0, yaw: 0, pitch: 0 }), real = Math.random
  let a = seed; Math.random = () => { a = (a * 48271) % 2147483647; return a / 2147483647 }
  const bomb = has('next/core/maps/bomb.js') ? (await load('next/core/maps/bomb.js')).BOMB_MAPS : {}
  for (const lv of levels) for (const mode of ['dm', 'bomb']) {
    if (only && only !== mode) continue; if (mode === 'bomb' && !Object.keys(bomb).length) continue
    const sum = { ...Object.fromEntries(KEYS.map((k) => [k, 0])), times: [], at: '', worst: 0 }, spots = [], add = (id, o) => { for (const k of KEYS) sum[k] += o[k]; sum.times.push(...o.times); if (o.worst > sum.worst) { sum.worst = o.worst; sum.at = `${id} ${o.at}` } }
    for (const [id, map] of Object.entries(mode === 'dm' ? MAPS : bomb)) {
      if (id === 'yard') continue; const S = new LocalSession(); S.setMap(map)
      if (mode === 'dm') { const N = 7; S.start({ name: 'A', enemies: Array.from({ length: N }, (_, i) => 'B' + i), level: lv, levels: Array(N).fill(lv), load: ['nx4', 'p9'] }); S.state.phase = 'live'; const w = watch(S, S.world); for (let i = 0; i < 64 * secs && S.state.phase === 'live'; i++) { S.advance(1 / 64, idle); w.step(i, S.drain()); S.me.hp = 100 } add(id, w.out) }
      else for (let r = 0; r < 4; r++) {      // 5v5：连打几个回合，记下每个人开打 10 秒后在哪
        S.startRounds({ name: 'A', mates: [...'BCDE'], enemies: [...'FGHIJ'], level: lv, first: 7, atk: r % 2 }); const w = watch(S, S.world); let live = 0
        for (let i = 0; i < 64 * 160 && live < 64 * 90; i++) { S.advance(1 / 64, idle); const ev = S.drain(); if (!/live|plant/.test(S.state.rd.phase ?? S.state.phase)) continue; w.step(i, ev); if (++live === 640) for (const p of S.state.players.slice(1)) if (p.alive) spots.push(`${p.team === S.state.rd.atk ? '攻' : '守'}${Math.round(p.pos[0] / 14)},${Math.round(p.pos[2] / 14)}`) }
        add(id, w.out) }
    }
    const of = (x, y) => +(x / Math.max(1, y)).toFixed(3), T = sum.times.sort((x, y) => x - y), top = spots.length ? Math.max(...Object.values(Object.groupBy(spots, (x) => x)).map((l) => l.length)) / spots.length : 0
    rows.push({ k: `${mode} ${lv}`, seen: sum.seen, miss: of(sum.miss, sum.seen), near: sum.near, nearMiss: of(sum.nearMiss, sum.near), slow: +(T[Math.floor(T.length * 0.9)] || 0).toFixed(2), at: sum.at, ear: of(sum.turned, sum.heard), luck: of(sum.chance, sum.heard), heard: sum.heard, still: of(sum.idle, sum.alive), top: +top.toFixed(2), n: spots.length })
  }
  Math.random = real; return rows
}
/* 及格线：没反应的比例、九成情况下的反应秒数、听见枪声比瞎转多出的比例、发呆的比例 */
const PASS = { easy: [0.15, 2.2, 0.15, 0.08], normal: [0.12, 1.6, 0.3, 0.08], hard: [0.1, 1.2, 0.4, 0.08], elite: [0.08, 1, 0.4, 0.08] }, SAY = { easy: '入门', normal: '标准', hard: '强敌', elite: '顶尖', dm: '死斗', bomb: '5v5' }
export function judge(rows) {
  const out = []
  for (const r of rows) { const [mode, lv] = r.k.split(' '), L = PASS[lv], who = `${SAY[mode]}${SAY[lv]} AI`, pc = (v) => Math.round(v * 100) + '%', hear = r.ear - r.luck
    if (r.seen > 25 && r.miss > L[0]) out.push({ k: `AI 没反应 ${r.k}`, v: r.miss * 100, tol: 6, m: `${who}：敌人在屏幕里露面，${pc(r.miss)} 完全没反应（上限 ${pc(L[0])}，共 ${r.seen} 次）。最久：${r.at}` })
    if (r.slow > L[1]) out.push({ k: `AI 反应慢 ${r.k}`, v: r.slow * 10, tol: 4, m: `${who}：反应慢的那一成要 ${r.slow} 秒以上才转过去（上限 ${L[1]}）` })
    if (r.heard > 30 && hear < L[2]) out.push({ k: `AI 听不见 ${r.k}`, v: (L[2] - hear) * 100, tol: 12, m: `${who}：20 米内开枪，只有 ${pc(r.ear)} 会转头，随便乱转也有 ${pc(r.luck)}` })
    if (r.still > L[3]) out.push({ k: `AI 发呆 ${r.k}`, v: r.still * 100, tol: 4, m: `${who}：${pc(r.still)} 的时间人和准星都一动不动超过 4 秒` })
    if (r.n > 20 && r.top > 0.35) out.push({ k: `AI 扎堆 ${r.k}`, v: r.top * 100, tol: 10, m: `${who}：开打 10 秒后有 ${pc(r.top)} 总在同一块地方` }) }
  return out
}
