// 注入页面：固定随机数，搭同样的场面
(() => {
  let s = 1; const rnd = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  Math.random = rnd; window.seed = (n) => { s = n }
  HTMLCanvasElement.prototype.requestPointerLock = async function () { Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => this }); document.dispatchEvent(new Event('pointerlockchange')) }
  addEventListener('webglcontextlost', () => { window.LOST = 1 }, true)
  const gl = () => __nx.stage.r.getContext(), px = new Uint8Array(4)
  window.sync = () => { const g = gl(); g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px) }
  window.grabShot = () => { const c = document.getElementById('stage'); return c.toDataURL('image/png') }
  window.setup = (n) => {
    const x = __nx; x.frozen = true; seed(n); x.start(); x.ses.bots.forEach((b) => { b.think = () => ({ seq: 0, buttons: 0 }) }); x.ses.state.phase = 'live'
    const m = x.ses.me, P = x.ses.state.players, w = x.ses.world, f = [-Math.sin(x.look.yaw), -Math.cos(x.look.yaw)]
    P.slice(1).forEach((q, i) => { const d = 3 + i * 2, o = (i % 2 ? 1 : -1) * (0.8 + i * 0.4), X = m.pos[0] + f[0] * d - f[1] * o, Z = m.pos[2] + f[1] * d + f[0] * o; q.pos = [X, w.groundAt(X, Z, m.pos[1] + 0.5), Z]; q.alive = true; q.yaw = i })
    for (let i = 0; i < 10; i++) x.step(0.02); return P.length
  }
  window.hits = () => { const x = __nx, m = x.ses.me, q = x.ses.state.players[1], f = [-Math.sin(x.look.yaw), -Math.cos(x.look.yaw)]
    for (let i = 0; i < 4; i++) { x.ses.events.push({ t: 'hit', id: q.id, by: m.id, zone: i ? 'body' : 'head', dmg: 20, at: [q.pos[0], q.pos[1] + 1.2, q.pos[2]], dir: [f[0], -0.2, f[1]], kill: false }); x.ses.events.push({ t: 'hit', id: m.id, by: q.id, zone: 'body', dmg: 10, at: [m.pos[0], m.pos[1] + 1.2, m.pos[2]], dir: [-f[0], -0.2, -f[1]], kill: false }); x.step(0.05); x.step(0.05) } m.hp = 25; for (let i = 0; i < 4; i++) x.step(0.05) }
  window.die = () => { const x = __nx, m = x.ses.me, q = x.ses.state.players[1]; m.alive = false; m.hp = 0; m.respawnT = 3; m.killer = q.id; x.ses.events.push({ t: 'kill', id: m.id, by: q.id, zone: 'body', at: m.pos, dir: [0, 0, 1], gun: 'nx4' }); for (let i = 0; i < 40; i++) x.step(0.033) }
})()
