/* 不开浏览器的检查：规则测试、声音名字、文案，以及 AI 在每张地图上真的跑一阵。 */
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, has, load, read, sh } from './lib.mjs'

/* 已有的规则测试，照跑 */
export async function core(file) {
  const r = await sh('node', [file]), bad = []
  if (r.code) { const e = (r.err.match(/(AssertionError[^\n]*|\w*Error: [^\n]*)/) || [])[0] || r.err.slice(-300), done = r.out.trim().split('\n').filter((l) => l.startsWith('✅')).at(-1); bad.push({ k: file, m: `${e}（最后通过的是：${done || '无'}）` }) }
  return { bad, info: (r.out.match(/\d+ 项通过/) || ['没跑完'])[0] }
}

/* 代码里要播的声音，声音库里必须有。漏了不会报错，只会没有声音 */
export async function sounds() {
  const index = JSON.parse(read('public/next/snd/index.json')), bad = [], src = fs.readdirSync(path.join(ROOT, 'next/client')).filter((f) => f.endsWith('.js')).map((f) => [f, read('next/client/' + f)])
  const own = fs.readdirSync(path.join(ROOT, 'public/next/snd')).filter((f) => f.endsWith('.json') && f !== 'index.json').map((f) => JSON.parse(read('public/next/snd/' + f)))      // 脚步、雪山、丢东西这些音轨自带索引
  const have = new Set([...Object.values(index), ...own].flatMap((o) => Object.keys(o))), want = new Map(), add = (n, f) => want.set(n, f)
  for (const [f, s] of src) {
    for (const m of s.matchAll(/\bplay\(([^;{]{0,90}?)(?:,\s*[{a-z(]|\))/g)) for (const q of m[1].matchAll(/'([a-zA-Z]\w*)'(?!\s*\+|\s*[=!]==?|\])/g)) if (!/[=!]==?\s*$/.test(m[1].slice(0, q.index))) add(q[1], f)
    if (f === 'audio.js') for (const m of s.matchAll(/_load\('(\w+)'\)/g)) if (!index[m[1]] && !has(`public/next/snd/${m[1]}.json`)) bad.push({ k: 'bank ' + m[1], m: `声音库 index.json 里没有“${m[1]}”这一组` })
  }
  for (const [n, f] of want) if (!have.has(n) && ![...have].some((h) => h.startsWith(n) && /^[\d_]/.test(h.slice(n.length)))) bad      // 'kill' + 段数 这类拼出来的名字，有同名系列就算有
   .push({ k: 'sound ' + n, m: `${f} 会播放“${n}”，声音库里没有，游戏里会没声音` })
  for (const b of Object.keys(index)) if (!has(`public/next/snd/${b}.mp3`)) bad.push({ k: 'file ' + b, m: `声音文件 ${b}.mp3 不存在` })
  const { MAPS } = await load('next/core/maps/index.js')
  for (const [id, m] of Object.entries(MAPS)) { for (const [n] of m.sound.beds) if (!have.has('bed_' + n)) bad.push({ k: `bed ${id} ${n}`, m: `${id} 的环境声 bed_${n} 不存在` }); for (const [n] of m.sound.calls) if (!have.has(n)) bad.push({ k: `call ${id} ${n}`, m: `${id} 的声音 ${n} 不存在` }) }
  return { bad, info: `${want.size} 个声音名` }
}

/* 十来个 AI 在每张死斗地图上打 60 秒：穿过彼此、卡住、掉出地图 */
export async function bots() {
  const { MAPS } = await load('next/core/maps/index.js'), { LocalSession } = await load('next/client/session.js'), { BTN } = await load('next/core/constants.js'), bad = [], info = []
  const rnd = Math.random
  for (const [id, map] of Object.entries(MAPS)) {
    let a = 11; Math.random = () => { a = (a * 48271) % 2147483647; return a / 2147483647 }
    const S = new LocalSession(); S.setMap(map); S.start({ name: 'A', enemies: Array.from({ length: Math.max(...map.enemies) }, (_, i) => 'B' + i), level: 'hard', load: ['nx4', 'p9'] })
    S.state.phase = 'live'; const P = S.state.players, idle = () => ({ seq: 1, buttons: 0, yaw: 0, pitch: 0 }), at = P.map(() => ({ x: 0, z: 0, t: 0 })), want = []; let over = 0, stuck = 0, out = ''
    S.bots.forEach((b, j) => { const f = b.think; b.think = () => { const c = f(); want[j + 1] = c.buttons & (BTN.FWD | BTN.BACK | BTN.LEFT | BTN.RIGHT); return c } })
    for (let i = 0; i < 64 * 60 && S.state.phase === 'live'; i++) {
      S.advance(1 / 64, idle); S.drain(); P[0].invuln = 9
      for (const [j, p] of P.entries()) {
        if (!p.alive) { at[j].t = 0; continue }
        if (!p.pos.every(Number.isFinite) || p.pos[1] < -3 || Math.abs(p.pos[0]) > map.size[0] / 2 + 1 || Math.abs(p.pos[2]) > map.size[1] / 2 + 1) out ||= p.pos.map((v) => +v.toFixed(1)).join()
        for (const q of P.slice(j + 1)) if (q.alive && Math.abs(p.pos[1] - q.pos[1]) < 1.2 && Math.hypot(p.pos[0] - q.pos[0], p.pos[2] - q.pos[2]) < 0.5) over++
        if (!j) continue; const o = at[j], v = Math.hypot(p.pos[0] - o.x, p.pos[2] - o.z) * 64; o.x = p.pos[0]; o.z = p.pos[2]; if (want[j] && v < 0.3 && !p.climb) stuck = Math.max(stuck, o.t += 1 / 64); else o.t = 0
      }
    }
    over /= 64; info.push(`${id} 重叠 ${over.toFixed(1)} 秒、最久卡住 ${stuck.toFixed(1)} 秒`)
    if (out) bad.push({ k: `out ${id}`, m: `${id}：有人掉出地图，位置 ${out}` })
    if (over > 1) bad.push({ k: `overlap ${id}`, m: `${id}：人物互相穿过，一分钟里累计 ${over.toFixed(1)} 秒（上限 1 秒）` })
    if (stuck > 2) bad.push({ k: `stuck ${id}`, m: `${id}：有 AI 原地顶着走不动 ${stuck.toFixed(1)} 秒` })
  }
  Math.random = rnd; return { bad, info: info.join('，') }
}
