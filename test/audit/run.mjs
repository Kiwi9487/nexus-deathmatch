/* 自动审查：替人把游戏玩一遍、看一遍，只把有问题的地方说出来。
 *   npm run audit                 全部检查，约两分钟
 *   npm run audit -- --only hands,ui      只跑几项：rules minds map:<地图> hands ui high win
 *   npm run audit -- --all        连已知的老问题也列出来
 *   npm run audit -- --accept     把现在的结果记成“已知问题”（只在确认是老问题或有意为之时用）
 * 只报新出现的或变严重的；老问题记在 known.json，修好后会自动提示可以划掉。有新问题时退出码是 1。 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { CI, ROOT, browser, has, load, open, opts, places, serve, sh } from './lib.mjs'

const HERE = import.meta.dirname, OUT = path.resolve(opts.arg('out', path.join(os.tmpdir(), 'audit'))), KNOWN = path.join(HERE, 'known.json'), known = fs.existsSync(KNOWN) ? JSON.parse(fs.readFileSync(KNOWN, 'utf8')) : {}
const code = (f) => fs.readFileSync(path.join(HERE, f), 'utf8'), P = (p) => p.map((v) => v.toFixed(1)).join(', ')
/* 比已知的明显更糟才算新问题；tol 是正常波动 */
const fresh = (f) => !(f.k in known) || f.v > known[f.k] * 1.15 + (f.tol ?? 1)
const name = async (map) => { try { (await load('src/config.js')).settings.lang = 'zh'; return (await load('next/client/strings.js')).s('maps')[map][0] } catch { return map } }

const JOBS = {
  async rules() {
    const R = await import('./rules.mjs'), out = [], put = (r) => out.push(...r.bad.map((b) => ({ v: 1, ...b, k: '规则 ' + b.k })))
    for (const f of ['test/core.mjs', 'test/rounds.mjs', 'test/duel.mjs']) if (has(f)) put(await R.core(f)); put(await R.sounds()); put(await R.bots()); return out
  },
  async minds() { const M = await import('./minds.mjs'); return M.judge(await M.minds()) },

  /* 一张地图：开局、描边、走遍、攀爬镜头、低头、视线、尸体、真打 20 秒 */
  async map(id, url) {
    const [map, mode] = id.split('/'), b = await browser(), out = [], w = await name(map), pics = [], { BTN } = await load('next/core/constants.js')
    const p = await open(b, url, { map, mode, tier: 'low' }), part = async (what, f, ...a) => { const t = Date.now(); try { const r = await p.evaluate(f, ...a); if (opts.flag('time')) console.error(`${id} ${what} ${((Date.now() - t) / 1000).toFixed(1)} 秒`); return r } catch (e) { out.push({ k: `检查中断 ${what} ${map}`, v: 1, m: `${w}：“${what}”检查时游戏报错 ${String(e.message).split('\n').slice(0, 2).join(' ').slice(0, 260)}` }) } }
    if (!p.ready) { out.push({ k: `打不开 ${id}`, v: 1, m: `${w} 打不开，停在载入画面。${p.bad[0] || ''}` }); await b.close(); return out }
    await p.evaluate(code('eyes.js')); await part('准备', (B) => { EYE.alone(B) }, BTN)
    const x = await part('走遍', (secs) => EYE.explore({ secs }), CI ? 150 : 90)
    if (x) {
      if (x.done < x.cells * 0.9) out.push({ k: `没走完 ${map}`, v: 1, m: `${w}：时间不够，只走了 ${Math.round(x.done / x.cells * 100)}%` })
      for (const [n, l] of Object.entries(Object.groupBy(x.thru, (t) => t.name.split(' ').at(-1)))) { const t = l[0]; out.push({ k: `穿过 ${map} ${n}`, v: l.length, tol: 2, m: `${w}：镜头会穿过“${n}”，${l.length} 处，例如 (${P(t.at)})`, g: `穿过 ${map}`, snap: { kind: 'thru', at: t.at, from: t.from, n: t.n } }) }
      const c = await part('攀爬', (l) => { const seen = new Set(), pick = []; for (const c of l) { const k = c.at.map((v) => Math.round(v / 4)).join(); if (c.over || seen.has(k) || c.i > 45) continue; seen.add(k); pick.push(c); if (pick.length >= 24) break }
        const bad = []; for (const c of pick) { const T = EYE.ride({ ...c, hop: c.hop ?? 1 }, { frames: c.i + 45 }), on = T.findIndex((q) => q.climb); if (on < 1) continue; let end = on; while (T[end]?.climb) end++; const rise = T[Math.min(end, T.length - 1)].feet - T[on - 1].feet, dip = T[on - 1].y - Math.min(...T.slice(on, end + 6).map((q) => q.y)), lost = T.slice(on, end).filter((q) => q.v < T[on - 1].v * 0.4).length / 60, jerk = Math.max(...T.slice(on, end + 6).map((q, i) => Math.abs(q.y - T[on + i - 1].y)))
          if (rise < 0.45 && (dip > 0.12 || lost > 0.2)) bad.push({ from: c.from, yaw: c.yaw, at: c.at, rise, dip, lost, jerk, f: on + 6 }) } return { n: pick.length, bad } }, x.climbs)
      if (c?.bad.length) { const q = c.bad.sort((a, b) => b.dip - a.dip)[0]; out.push({ k: `多余攀爬 ${map}`, v: Math.round(c.bad.length / c.n * 100), tol: 10, m: `${w}：跑跳时只差 ${(q.rise * 100).toFixed(0)} 厘米就上去了，却强制攀爬，镜头下沉 ${(q.dip * 100).toFixed(0)} 厘米、停住 ${q.lost.toFixed(1)} 秒。抽查 ${c.n} 处有 ${c.bad.length} 处，例如 (${P(q.at)})` }) }
      const F = x.backs.filter((q) => q.d > 0.25); if (F.length) out.push({ k: `画面闪回 ${map}`, v: F.length, tol: 2, m: `${w}：跑跳时一瞬间被推开 ${(F[0].d * 100).toFixed(0)} 厘米，画面会闪一下，${F.length} 处，例如 (${P(F[0].at)})`, snap: { kind: 'thru', at: F[0].at, from: F[0].from, n: null } })
      const J = x.snaps.filter((q) => Math.abs(q.dy) > 0.45); if (J.length) out.push({ k: `瞬移 ${map}`, v: J.length, tol: 3, m: `${w}：人会掉到地面以下再被弹回来（或突然上下跳 ${Math.max(...J.map((q) => Math.abs(q.dy))).toFixed(1)} 米），${J.length} 处，从 (${P(J[0].from)}) 往前跳就能触发` })
      if (x.stuck.length) out.push({ k: `卡住 ${map}`, v: x.stuck.length, tol: 1, m: `${w}：有 ${x.stuck.length} 个位置进得去出不来，例如 (${P(x.stuck[0])})` })
    }
    const line = await part('描边', () => EYE.outline()); if (line) for (const o of line) if (o.k < 1) out.push({ k: `描边 ${map} ${o.d}`, v: Math.round((1 - o.k) * 100), tol: 15, m: `${w}：${o.d} 米外的敌人描边几乎看不见（清晰度 ${o.k}，正常在 2 以上）` })
    const down = await part('低头', () => { const n = __nx, sp = n.ses.world.spawns[0], real = n.stage.render, key = (t, c) => dispatchEvent(new KeyboardEvent(t, { code: c, key: c, bubbles: true })); let top = { red: 0 }; n.stage.render = () => {}
      for (const [what, k] of [['站着', null], ['走路', 'KeyW'], ['蹲下', 'KeyC']]) for (const pitch of [-0.7, -1, -1.25, -1.5]) { EYE.put([sp.x, sp.y ?? 0, sp.z], sp.yaw); n.look.yaw = sp.yaw; n.look.pitch = pitch; if (k) key('keydown', k); for (let i = 0; i < 24; i++) n.step(1 / 60); const r = EYE.inside([n.body.root, n.body.legs?.root].filter(Boolean)); if (k) key('keyup', k); if (r.red > top.red) top = { ...r, what, pitch } } n.stage.render = real; return top })
    if (down?.red > 0.002) out.push({ k: '低头穿帮', v: Math.round(down.red * 1000), tol: 4, m: `低头 ${Math.round(-down.pitch * 57.3)} 度（${down.what}）会看进自己身体里面，占画面 ${(down.red * 100).toFixed(1)}%`, snap: { kind: 'down', pitch: down.pitch } })
    const s = await part('视线', () => EYE.sights()); if (s) for (const [l, what, all] of [[s.gs, '看不见的东西挡子弹', s.ghost], [s.ts, '看着挡住了、子弹却能穿过去', s.thru]]) { const q = l[0]; if (all / s.both > 0.004) out.push({ k: `${what} ${map}`, v: Math.round(all / s.both * 1000), tol: 4, m: `${w}：${what}，占 ${(all / s.both * 100).toFixed(1)}% 的视线，最多的在 (${P(q.at)}) ${q.mat || q.name.split(' ').at(-1)}`, snap: { kind: 'thru', at: q.at, from: q.from, n: null } }) }
    if (out.some((f) => f.snap && fresh(f))) pics.push(...await shots(p, out.filter((f) => f.snap && fresh(f)).sort((a, b) => b.v - a.v).slice(0, 3), map))
    const d = await part('尸体', () => { const v = __nx.ses.nav, l = [], N = v.free?.length; for (let i = 0; i < 12; i++) if (N) { const j = v.free[Math.floor(N * (i + 0.5) / 12)]; l.push({ at: [v.X(j), v.h[j], v.Z(j)], yaw: i }) } return EYE.deaths(l) })
    if (d?.length) { const t = d.filter((r) => r.twitch > 0.4 || r.jump > 40), h = d.filter((r) => r.deep), c = d.filter((r) => r.wall), at = (r) => `(${P(r.at)})`
      if (t.length) out.push({ k: `尸体抽动 ${map}`, v: t.length, tol: 2, m: `${w}：${d.length} 次阵亡有 ${t.length} 次尸体倒地后还在抽动，例如 ${at(t[0])}` }); if (h.length) out.push({ k: `尸体穿墙 ${map}`, v: h.length, tol: 2, m: `${w}：${d.length} 次阵亡有 ${h.length} 次手脚插进墙或地里，例如 ${at(h[0])} ${h[0].where}` }); if (c.length) out.push({ k: `阵亡镜头 ${map}`, v: c.length, tol: 2, m: `${w}：${c.length} 次阵亡时自己的镜头穿过了墙，例如 ${at(c[0])} ${c[0].wall}` }) }
    // 另开一页真打，前面的摆拍不影响它
    await p.context().close(); { const t = Date.now(); await play(b, url, id, w, 'low', 15, out); if (opts.flag('time')) console.error(`${id} 真打 ${((Date.now() - t) / 1000).toFixed(1)} 秒`) } await b.close(); out.pics = pics; return out
  },
  /* 每把枪的换弹、空仓换弹、检视：手有没有从枪里穿过去 */
  async hands(half, url) {
    const b = await browser(), out = [], { BTN } = await load('next/core/constants.js'), { WEAPONS } = await load('next/core/weapons.js'), ids = Object.keys(WEAPONS).filter((g) => WEAPONS[g].mag).filter((_, i) => i % 2 === +half), p = await open(b, url, { map: 'harbor', tier: 'low', view: { width: 960, height: 540 } })
    if (!p.ready) { await b.close(); return out } await p.evaluate(code('eyes.js')); await p.evaluate((B) => { EYE.alone(B) }, BTN); const SAY = { reload: '换弹', empty: '空仓换弹', inspect: '检视' }, PART = { Lhand: '左手', Rhand: '右手', Larm: '左臂', Rarm: '右臂' }
    for (const g of ids) for (const a of WEAPONS[g].shell ? ['reload', 'inspect'] : ['reload', 'empty', 'inspect']) { let r; try { r = await p.evaluate(async ([g, a]) => { await EYE.hands.load(g); return EYE.hands.play(g, a) }, [g, a]) } catch (e) { out.push({ k: `动作报错 ${g} ${a}`, v: 1, m: `${g} ${SAY[a]}时报错 ${e.message.slice(0, 200)}` }); continue }
      const w = Object.entries(r.rows).sort((x, y) => y[1].cut - x[1].cut)[0]; if (w && w[1].cut > 30) out.push({ k: `穿模 ${g} ${a}`, v: Math.round(w[1].cut), tol: 12, m: `${WEAPONS[g].name || g} ${SAY[a]}第 ${w[1].t.toFixed(1)} 秒，${PART[w[0]]}从${{ body: '枪身', mag: '弹匣', slide: '套筒', bolt: '枪机', charge: '拉机柄', cyl: '转轮', cylinder: '转轮', pump: '护木', scope: '瞄准镜' }[w[1].on] || w[1].on}里穿过 ${(w[1].cut / 10).toFixed(0)} 厘米`, g: `穿模 ${a}`, snap: { kind: 'hands', gun: g, act: a, t: w[1].t } }) }
    const see = out.filter((f) => f.snap && fresh(f)).sort((x, y) => y.v - x.v).slice(0, 4); if (see.length) out.pics = await shots(p, see, 'hands' + half); if (p.bad.length) out.push(...errors(p.bad, '枪械动作')); await b.close(); return out
  },
  /* 界面：电脑中文、手机西语（字最长）、电脑英语 */
  async ui(_, url) {
    const b = await browser(), out = [], S = new Map(), modes = [...new Set((await places()).map((p) => p.mode))]
    for (const mode of modes) for (const [who, o] of [['电脑中文', { lang: 'zh', view: { width: 1280, height: 720 } }], ['手机西语', { lang: 'es', touch: true, view: { width: 740, height: 360 } }], ['小窗口英语', { lang: 'en', view: { width: 1024, height: 640 } }]]) {
      if (mode === 'bomb' && who === '电脑中文') continue; const p = await open(b, url, { map: { dm: 'harbor', bomb: 'snow', duel: 'yard' }[mode], mode, tier: 'low', opt: { res: 25 }, ...o }); if (!p.ready) { await p.context().close(); continue }
      await p.evaluate(code('screens.js')); const r = await p.evaluate(() => { const real = __nx.stage.render; __nx.stage.render = () => {}; return SCREENS().finally(() => { __nx.stage.render = real }) })
      for (const f of r.all) { const k = `界面 ${mode} ${f.k}`; if (!S.has(k)) S.set(k, { k, v: 1, m: `${who}，${f.where}：${f.m}` }) } for (const f of r.broke) out.push({ k: `界面打不开 ${mode} ${f.name}`, v: 1, m: `${who}，“${f.name}”页面报错：${f.m}` }); out.push(...errors(p.bad, `${mode} 界面`)); await p.context().close() }
    await b.close(); return [...out, ...S.values()]
  },
  /* 高画质：能不能打开、着色器能不能编译、贴图单元够不够。一次只开一张，否则内存不够 */
  async high(_, url) {
    const out = []; for (const { map, mode } of await places()) { const b = await browser(); await play(b, url, `${map}/${mode}`, await name(map), 'high', 3, out); await b.close() } return out
  },
}
/* Windows 的显卡接口另跑一遍，只在 Windows 上有意义 */
JOBS.win = async (_, url) => { const out = []; for (const { map, mode } of await places()) for (const tier of ['low', 'high']) { const b = await browser(); await play(b, url, `${map}/${mode}`, await name(map), tier, 12, out); for (const l of [...new Set(b.gpuLog)].slice(0, 3)) out.push({ k: `Windows 着色器 ${l.match(/X\d{4}/)?.[0] || '显卡进程'}`, v: 1, m: `${await name(map)} ${tier}：${l.slice(0, 300)}` }); await b.close() } return out }

const errors = (bad, where) => [...new Set(bad)].filter((m) => !/^Failed to load resource/.test(m)).slice(0, 5).map((m) => ({ k: `报错 ${m.replace(/\(?https?:\S+/g, '').replace(/[\d.]+/g, '#').slice(0, 80)}`, v: 1, m: `${where}：${m.replace(/https?:\/\/127\S+\//g, '').slice(0, 220)}` }))
async function play(b, url, id, w, tier, secs, out) {
  const [map, mode] = id.split('/'), at = `${w}${tier === 'high' ? '高画质' : ''}`, p = await open(b, url, { map, mode, tier })
  if (!p.ready) { out.push({ k: `打不开 ${id} ${tier}`, v: 1, m: `${at}打不开。${p.bad[0] || ''}` }); return p.context().close() }
  try { await p.evaluate(code('eyes.js')); const r = await p.evaluate(([s, e]) => EYE.play(s, e), [secs, CI ? 200 : 12]), bad = (k, m) => out.push({ k: `${k} ${id} ${tier}`, v: 1, m: `${at}：${m}` })
    if (r.bad) bad('对局异常', r.bad); if (r.lost) bad('显卡中断', '显卡上下文丢失'); if (r.err) bad('WebGL 报错', `WebGL 报错 ${r.err}`); if (r.broken.length) bad('着色器', `着色器编译失败：${r.broken.join('、')}`); if (r.tex?.[0] > 16) out.push({ k: `贴图单元 ${id} ${tier}`, v: r.tex[0], tol: 0, m: `${at}：“${r.tex[1]}”用了 ${r.tex[0]} 个贴图单元，很多显卡上限是 16，会整块变黑或打不开` })
    if (r.light < 12 || r.colors < 12) bad('黑屏', '画面几乎是纯色或全黑')
  } catch (e) { out.push({ k: `对局报错 ${id} ${tier}`, v: 1, m: `${at}：打到一半报错 ${e.message.split('\n')[0].slice(0, 240)}` }) }
  out.push(...errors(p.bad, at)); await p.context().close()
}
/* 给新问题拍照，最后拼成一张图：看一张就够 */
async function shots(p, list, tag) {
  const l = []; fs.mkdirSync(OUT, { recursive: true }); await p.evaluate(() => { document.getElementById('ui').style.visibility = 'hidden' })
  for (const [i, f] of list.entries()) { try { await p.evaluate((o) => EYE.snap(o), f.snap); const file = path.join(OUT, `${tag}-${i}.png`); await p.screenshot({ path: file }); l.push({ file, m: f.m }) } catch (e) { if (opts.flag('time')) console.error('拍照失败', e.message.slice(0, 200)) } }
  return l
}

/* ---- 单项：在自己的进程里跑，结果写到文件 ---- */
const job = opts.arg('job')
if (job) { const [k, ...a] = job.split(':'), r = await JOBS[k](a.join(':'), opts.arg('url')); fs.writeFileSync(opts.arg('json'), JSON.stringify({ found: [...r], pics: r.pics || [] })); process.exit(0) }

/* ---- 总控 ---- */
const t0 = Date.now(), only = opts.arg('only')?.split(','); fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true })
let dist = opts.arg('dist'); if (!dist) { dist = path.join(OUT, 'dist'); const r = await sh('node', [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', dist, '--emptyOutDir']); if (r.code) { console.log('❌ 打包失败\n' + r.err.slice(-1200)); process.exit(1) } }
// GitHub 的 Linux 机器出一帧要好几秒：那里少出图，高画质交给 Windows 那台查
const srv = await serve(path.resolve(dist)), maps = (await places()).map((p) => `map:${p.map}/${p.mode}`), all = process.platform === 'win32' ? ['win'] : [...maps, 'hands:0', 'hands:1', 'minds', 'ui', ...(CI ? [] : ['high']), 'rules'], list = all.filter((j) => !only || only.some((o) => j.startsWith(o)))
const found = [], pics = [], took = {}; let next = 0
const one = (j) => new Promise((ok) => { const f = path.join(OUT, j.replace(/\W/g, '_') + '.json'), t = Date.now(), pass = process.argv.slice(2).filter((a, i, l) => a !== '--only' && l[i - 1] !== '--only'), c = spawn(process.execPath, [import.meta.filename, ...pass, '--job', j, '--url', srv.url, '--json', f, '--out', OUT], { stdio: ['ignore', 'ignore', 'pipe'] }); let err = ''; c.stderr.on('data', (d) => { err += d; if (opts.flag('time')) process.stderr.write(d) })
  const kill = setTimeout(() => { err += '超过 10 分钟没跑完'; c.kill('SIGKILL') }, 600000)
  c.on('close', () => { clearTimeout(kill); took[j] = Math.round((Date.now() - t) / 1000); if (fs.existsSync(f)) { const r = JSON.parse(fs.readFileSync(f, 'utf8')); found.push(...r.found); pics.push(...r.pics) } else found.push({ k: `检查没跑完 ${j}`, v: 1, m: `“${j}”没跑完：${err.trim().split('\n').slice(-3).join(' ').slice(0, 400)}` }); ok() }) })
await Promise.all(Array.from({ length: Math.min(list.length, +opts.arg('jobs', os.cpus().length)) }, async () => { while (next < list.length) await one(list[next++]) })); srv.close()

const uniq = [...new Map(found.map((f) => [f.k, f])).values()], news = uniq.filter(fresh), old = uniq.filter((f) => !fresh(f)), gone = only || CI ? [] : Object.keys(known).filter((k) => !uniq.some((f) => f.k === k) && (process.platform === 'win32') === k.startsWith('Windows'))
if (opts.flag('accept')) { const K = only ? { ...known } : {}; for (const f of uniq) K[f.k] = f.v; fs.writeFileSync(KNOWN, JSON.stringify(Object.fromEntries(Object.entries(K).sort()), null, 1) + '\n') }
if (pics.length) { const sheet = path.join(OUT, 'sheet.jpg'), b = await browser(), p = await b.newPage({ viewport: { width: 1290, height: 400 } }), esc = (s) => s.replace(/[<&]/g, ' '); await p.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(3,1fr);gap:6px;background:#111;color:#fff;font:15px sans-serif">${pics.slice(0, 9).map((x) => `<div><img style="width:100%" src="data:image/png;base64,${fs.readFileSync(x.file, 'base64')}"><div style="padding:4px 6px">${esc(x.m)}</div></div>`).join('')}`); await p.screenshot({ path: sheet, fullPage: true, type: 'jpeg', quality: 80 }); await b.close() }
/* 同一类的合成一行，只写最严重的一条和总数 */
const show = (l, n) => { const G = Object.values(Object.groupBy(l, (f) => f.g || f.k)).map((q) => q.sort((a, b) => b.v - a.v)).sort((a, b) => a[0].k.localeCompare(b[0].k)); for (const [f, ...more] of G.slice(0, n)) console.log(`- ${f.m}${f.k in known ? `（原来是 ${known[f.k]}，现在 ${f.v}）` : ''}${more.length ? `。同类还有 ${more.length} 条：${more.slice(0, 5).map((x) => x.k.split(' ').slice(x.g.startsWith('穿过') ? 2 : 1, x.g.startsWith('穿过') ? 9 : 2).join(' ') + ' ' + x.v).join('、')}${more.length > 5 ? '…' : ''}` : ''}`); if (G.length > n) console.log(`- ……还有 ${G.length - n} 类`); if (l.length) console.log(`  全部细节：${path.join(OUT, 'report.json')}`) }
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ news, old, gone, took }, null, 1))
console.log(news.length ? `❌ 新问题 ${news.length} 条` : '✅ 没有新问题'); show(news, opts.flag('all') ? 999 : 25)
if (pics.length) console.log(`截图拼在一张里：${path.join(OUT, 'sheet.jpg')}`)
if (old.length) { console.log(`已知未修 ${old.length} 条${opts.flag('all') ? '' : '（加 --all 列出）'}`); if (opts.flag('all')) show(old, 999) }
if (gone.length) console.log(`已知问题里有 ${gone.length} 条这次没再出现，确认修好后用 --accept 更新：${gone.slice(0, 6).join('；')}${gone.length > 6 ? '…' : ''}`)
if (CI) { for (const f of news.slice(0, 9)) console.log(`::error title=自动审查::${f.m.replace(/\s+/g, ' ').slice(0, 400)}`); fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY || '/dev/null', `## 自动审查：${news.length ? `新问题 ${news.length} 条` : '没有新问题'}\n\n${news.map((f) => '- ' + f.m).join('\n')}\n\n已知未修 ${old.length} 条\n`) }
console.log(`用时 ${Math.round((Date.now() - t0) / 1000)} 秒${opts.flag('time') ? ' ' + JSON.stringify(took) : ''}`); process.exitCode = news.length && !opts.flag('accept') ? 1 : 0
