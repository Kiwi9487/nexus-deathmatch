import { chromium } from 'playwright-core'
import { spawn } from 'child_process'
import path from 'path'
const say = (k, m) => console.log(`::${k}::${String(m).replace(/%/g, '%25').replace(/\r?\n/g, '%0A').slice(0, 3000)}`), K = process.env.KIT, args = ['--use-angle=d3d11-warp', '--ignore-gpu-blocklist', '--disable-gpu-watchdog']
if (process.env.MICRO) { const b = await chromium.launch({ channel: 'chrome', args }), p = await b.newPage(); await p.goto('file:///' + path.resolve(K, 'micro.html').replace(/\\/g, '/')); say('notice', 'micro ' + JSON.stringify(await p.evaluate(() => run()))); await b.close(); process.exit(0) }
spawn('npx', ['vite', '--port', '5173', '--strictPort'], { shell: true, stdio: 'inherit' }); await new Promise((r) => setTimeout(r, 6000))
for (const [map, q] of process.env.CASES.split(' ').map((c) => c.split(':'))) {
  const b = await chromium.launch({ channel: 'chrome', args }), err = []
  try {
    const p = await b.newPage({ viewport: { width: +process.env.W || 1280, height: +process.env.H || 720 } }); p.on('console', (m) => { if (m.type() === 'error' || /X\d{4}/.test(m.text())) err.push(m.text().slice(0, 600)) }); p.on('pageerror', (e) => err.push(e.message))
    await p.addInitScript({ path: path.join(K, 'page.js') }); await p.addInitScript((m) => localStorage.setItem('nexus-next-settings', JSON.stringify({ map: m, lang: 'zh', opt: { res: 100, adapt: false } })), map)
    await p.goto('http://localhost:5173/?q=' + q, { timeout: 200000 }); await p.waitForFunction(() => window.__nx?.game.state === 'menu' || window.LOST, null, { timeout: 420000 }); await p.evaluate(() => { __nx.frozen = true })
    const primed = await p.evaluate(async () => { const st = __nx.stage, t = Date.now(); let idle = 0; while (idle < 15 && Date.now() - t < 240000) { const had = st.primer.list.length; if (had) { st.r.setRenderTarget(st.post?.main || null); st.primer.run(6) } idle = had ? 0 : idle + 1; await new Promise((r) => setTimeout(r, had ? 0 : 1000)) } return { sec: Math.round((Date.now() - t) / 1000), skins: new Set(__nx.chars.map((c) => c.next || c.skin)).size, left: st.primer.list.length } })
    const r = await p.evaluate(async () => {
      setup(7); const st = __nx.stage, g = st.r.getContext(), main = st.post?.main || {}, depth = st.post?.depth, one = () => { const a = performance.now(); __nx.step(0.0001); sync(); return performance.now() - a }, mid = (t) => Math.round(t.sort((x, y) => x - y)[t.length >> 1] * 10) / 10
      const old = (on) => { if (!st.post) return; main.resolveStencilBuffer = on; st.post.depth = on ? function () { main.resolveDepthBuffer = true } : depth }
      const ab = async (n) => { const A = [], B = []; for (let i = 0; i < n; i++) { old(true); one(); A.push(one()); old(false); one(); B.push(one()); await new Promise((r) => setTimeout(r)) } return { old: mid(A), now: mid(B) } }
      const o = { size: [g.drawingBufferWidth, g.drawingBufferHeight] }; o.live = await ab(4)
      __nx.step(0.0001); const px = () => { const c = document.getElementById('stage'); return c.toDataURL('image/png') }
      old(true); __nx.step(0); __nx.step(0); const a = px(); old(false); __nx.step(0); __nx.step(0); o.same = a === px()
      const de = g.drawElements, da = g.drawArrays, di = g.drawElementsInstanced; g.drawElements = g.drawArrays = g.drawElementsInstanced = () => {}; o.noDraw = await ab(8); g.drawElements = de; g.drawArrays = da; g.drawElementsInstanced = di
      hits(); die(); foe(); __nx.step(0.016); sync(); o.lost = g.isContextLost(); o.err = g.getError(); o.programs = st.r.info.programs.length; o.bad = st.r.info.programs.filter((p) => p.diagnostics && !p.diagnostics.runnable).map((p) => p.name); return o }); r.primed = primed
    say(r.lost || r.err || r.bad.length ? 'error' : 'notice', `${process.env.NAME} ${map}:${q} ` + JSON.stringify(r)); await p.screenshot({ path: `shot-${process.env.NAME}-${map}-${q}.jpg`, type: 'jpeg', quality: 88, timeout: 120000 }).catch(() => {})
  } catch (e) { say('error', `${process.env.NAME} ${map}:${q} FAIL ` + e.message) }
  if (err.length) say('notice', [...new Set(err)].slice(0, 8).join('\n')); await b.close().catch(() => {})
}
process.exit(0)
