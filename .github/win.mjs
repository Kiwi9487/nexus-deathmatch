import { chromium } from 'playwright-core'
import { spawn } from 'child_process'
const say = (k, m) => console.log(`::${k}::${String(m).replace(/%/g, '%25').replace(/\r?\n/g, '%0A').slice(0, 3000)}`)
const srv = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { shell: true, stdio: 'inherit' }); await new Promise(r => setTimeout(r, 8000))
for (const [map, q] of process.env.CASES.split(' ').map(c => c.split(':'))) {
  const out = [], b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11-warp', '--ignore-gpu-blocklist', '--enable-logging=stderr', '--disable-gpu-watchdog', '--disable-gpu-shader-disk-cache'], logger: { isEnabled: () => true, log: (n, s, m) => { if (/X\d{4}|D3D|HLSL|gpu_process|context lost|exit_code|shader/i.test(String(m)) && !/--use-angle/.test(String(m))) out.push(String(m).slice(0, 900)) } } })
  try {
    const p = await b.newPage({ viewport: { width: 640, height: 360 } }); p.on('console', m => { if (m.type() === 'error' || /warning X|error X/.test(m.text())) out.push('[c] ' + m.text().slice(0, 1200)) }); p.on('pageerror', e => out.push('[pe] ' + e.message))
    await p.addInitScript(m => { HTMLCanvasElement.prototype.requestPointerLock = async function () { Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => this }); document.dispatchEvent(new Event('pointerlockchange')) }; addEventListener('webglcontextlost', () => { window.LOST = 1 }, true); localStorage.setItem('nexus-next-settings', JSON.stringify({ map: m, mode: 'dm', loadout: ['h6', 'p9'], lang: 'zh', opt: { res: 100, adapt: false } })) }, map)
    const t0 = Date.now(); await p.goto('http://localhost:5173/?q=' + q, { timeout: 200000 }); await p.waitForFunction(() => window.__nx?.game.state === 'menu' || window.LOST, null, { timeout: 420000 })
    const r = await p.evaluate(() => { const n = __nx; n.frozen = true; n.start(); const g = n.stage.r.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'); n.ses.bots.forEach(b => { b.think = () => ({ seq: 0, buttons: 0 }) }); n.ses.state.phase = 'live'; const m = n.ses.me, P = n.ses.state.players
      const f = [-Math.sin(n.look.yaw), -Math.cos(n.look.yaw)], q = P[1], w = n.ses.world; q.pos = [m.pos[0] + f[0] * 3, m.pos[1], m.pos[2] + f[1] * 3]; q.alive = true; n.step(.02)
      for (let i = 0; i < 4; i++) { n.ses.events.push({ t: 'hit', id: q.id, by: m.id, zone: i ? 'body' : 'head', dmg: 20, at: [q.pos[0], q.pos[1] + 1.2, q.pos[2]], dir: [f[0], -.2, f[1]], kill: false }); n.ses.events.push({ t: 'hit', id: m.id, by: q.id, zone: 'body', dmg: 10, at: [m.pos[0], m.pos[1] + 1.2, m.pos[2]], dir: [-f[0], -.2, -f[1]], kill: false }); n.step(.05); n.step(.05) }
      m.hp = 25; q.alive = false; n.ses.events.push({ t: 'kill', id: q.id, by: m.id, zone: 'body', at: q.pos, dir: [f[0], 0, f[1]], gun: 'nx4' }); for (let i = 0; i < 6; i++) n.step(.1)
      m.hp = 100; for (let i = 0; i < 14; i++) { m.gun = 'h6'; m.heat = 1; m.over = 2; q.alive = true; q.gun = 'h6'; q.heat = 1; q.over = 2; q.spin = 1; q.rev = 1; n.step(.1) }
      const glow = n.vm.glow.value; const bad = n.stage.r.info.programs.filter(p => p.diagnostics && !p.diagnostics.runnable).map(p => p.name); return { gpu: x && g.getParameter(x.UNMASKED_RENDERER_WEBGL), lost: g.isContextLost(), err: g.getError(), glow, gun: m.gun, programs: n.stage.r.info.programs.length, bad, marks: n.blood?.m?.length, state: n.game.state } })
    say(r.lost || r.err || r.bad.length ? 'error' : 'notice', `${map}:${q} ${Math.round((Date.now() - t0) / 1000)}s ` + JSON.stringify(r)); await p.screenshot({ path: `shot-${map}-${q}.jpg`, type: 'jpeg', quality: 85, timeout: 120000 }).catch(e => out.push('shot ' + e.message.slice(0, 200)))
  } catch (e) { say('error', `${map}:${q} FAIL ` + e.message) }
  say('notice', `${map}:${q} log ${out.length}\n` + [...new Set(out)].slice(0, 14).join('\n')); await b.close().catch(() => {})
}
process.exit(0)
