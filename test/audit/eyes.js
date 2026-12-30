/* 注入到游戏页面里的“手”和“眼”。只用 __nx 露出来的东西，不改游戏代码。
 * 手：BFS 把一张地图里真人能跑、跳、翻到的地方都走一遍；眼：拿画面上看得见的网格当标准，看镜头有没有穿过去。 */
window.EYE = (() => {
  const n = window.__nx, DT = 1 / 64, B = { FWD: 0, JUMP: 0, SPRINT: 0 }
  /* 地图上看得见的三角面，装进 1 米的格子里 */
  let G
  const SOFT = /leaf|leaves|plant|bush|ivy|grass|flower|litter|water|foam|decal|cable|wire|rope|glow|beam|snowfall|mist|smoke|bulb|cloth_/i
  function mesh() {
    if (G) return G
    const V = n.stage.camera.position.constructor, M = n.stage.camera.matrixWorld.constructor, T = [], name = [], of = [], S = 1; n.stage.map.updateMatrixWorld(true)
    n.stage.map.traverse((o) => {
      if (!o.isMesh || !o.visible) return; const id = `${o.name || ''} ${o.material.name || ''}`.trim(); if (SOFT.test(id) || o.material.transparent || o.material.alphaTest > 0) return
      const P = o.geometry.attributes.position, I = o.geometry.index, k = I ? I.count : P.count, c = o.isInstancedMesh ? o.count : 1, m = new M(), v = new V(); let ni = name.indexOf(id); if (ni < 0) ni = name.push(id) - 1
      for (let q = 0; q < c; q++) { if (o.isInstancedMesh) { o.getMatrixAt(q, m); m.premultiply(o.matrixWorld) } else m.copy(o.matrixWorld)
        const W = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); W[i * 3] = v.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z }
        for (let i = 0; i < k; i++) { const j = (I ? I.getX(i) : i) * 3; T.push(W[j], W[j + 1], W[j + 2]) } for (let i = 0; i < k / 3; i++) of.push(ni) }
    })
    const t = Float32Array.from(T), cell = new Map(), key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512
    for (let i = 0; i < of.length; i++) { const a = i * 9, lo = [0, 1, 2].map((c) => Math.floor(Math.min(t[a + c], t[a + 3 + c], t[a + 6 + c]) / S)), hi = [0, 1, 2].map((c) => Math.floor(Math.max(t[a + c], t[a + 3 + c], t[a + 6 + c]) / S)); if (hi[0] - lo[0] > 60 || hi[2] - lo[2] > 60 && hi[1] < 0) continue
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const q = key(x, y, z); let l = cell.get(q); if (!l) cell.set(q, l = []); l.push(i) } }
    return G = { t, of, name, cell, key, S, count: of.length }
  }
  /* 线段 a→b 碰到的第一个看得见的面 */
  function hit(a, b) {
    const { t, of, name, cell, key, S } = mesh(), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], lo = [0, 1, 2].map((c) => Math.floor(Math.min(a[c], b[c]) / S)), hi = [0, 1, 2].map((c) => Math.floor(Math.max(a[c], b[c]) / S)); let best = null, bu = 1.0001
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const l = cell.get(key(x, y, z)); if (l) for (const i of l) {
      const k = i * 9, e0 = t[k + 3] - t[k], e1 = t[k + 4] - t[k + 1], e2 = t[k + 5] - t[k + 2], f0 = t[k + 6] - t[k], f1 = t[k + 7] - t[k + 1], f2 = t[k + 8] - t[k + 2]
      const p0 = d[1] * f2 - d[2] * f1, p1 = d[2] * f0 - d[0] * f2, p2 = d[0] * f1 - d[1] * f0, D = e0 * p0 + e1 * p1 + e2 * p2; if (Math.abs(D) < 1e-12) continue
      const s0 = a[0] - t[k], s1 = a[1] - t[k + 1], s2 = a[2] - t[k + 2], u = (s0 * p0 + s1 * p1 + s2 * p2) / D; if (u < 0 || u > 1) continue
      const q0 = s1 * e2 - s2 * e1, q1 = s2 * e0 - s0 * e2, q2 = s0 * e1 - s1 * e0, v = (d[0] * q0 + d[1] * q1 + d[2] * q2) / D; if (v < 0 || u + v > 1) continue
      const w = (f0 * q0 + f1 * q1 + f2 * q2) / D; if (w >= 0 && w < bu) { bu = w; best = { u: w, name: name[of[i]], n: [e1 * f2 - e2 * f1, e2 * f0 - e0 * f2, e0 * f1 - e1 * f0] } }
    } }
    if (best) { const l = Math.hypot(...best.n) || 1; best.n = best.n.map((v) => v / l); best.at = a.map((v, i) => v + d[i] * best.u) } return best
  }
  /* 只留玩家一个人，对局不会自己结束 */
  let zero
  function alone(btn) {
    Object.assign(B, btn); const S = n.ses; if (n.game.state !== 'play') n.start(); S.bots = []; for (const p of S.state.players.slice(1)) Object.assign(p, { alive: false, respawnT: 1e9, killer: null }); S.state.phase = 'live'; S.state.timeLeft = 599; if (S.state.rd) S.state.rd.t = 1e9
    const me = S.me; me.alive = true; me.hp = 100; me.invuln = 1e9; for (let i = 0; i < 30; i++) tick({ buttons: 0, yaw: me.yaw }); zero = structuredClone({ ...me, prev: undefined }); return S
  }
  const put = (pos, yaw = 0) => { const me = n.ses.me, z = structuredClone(zero); Object.assign(me, z); me.pos = [...pos]; me.vel = [0, 0, 0]; me.yaw = yaw; me.prev = null }
  let seq = 1e6
  const tick = (c) => { const S = n.ses; S.acc = 0; S.advance(DT, () => ({ seq: ++seq, pitch: 0, back: 0, ...c })); const e = S.events; S.events = []; if (S.state.phase !== 'live') S.state.phase = 'live'; S.state.timeLeft = 599; if (S.state.rd) { const r = S.state.rd; r.log.length = 0; r.score = [0, 0]; r.t = 1e9; S.state.phaseT = 1e9 } return e }
  const eye = (p) => [p.pos[0], p.pos[1] + 1.62 - 0.55 * (p.crouch || 0) - 0.5 * (p.lie || 0), p.pos[2]]
  /* 把能到的地方都走一遍。每到一个新格子，朝八个方向各试一次走路和一次跑跳 */
  function explore({ secs = 25, cell = 1 } = {}) {
    const S = n.ses, me = S.me, t0 = performance.now(), seen = new Map(), Q = [], thru = new Map(), climbs = [], snaps = new Map(), backs = new Map(), stuck = []; let ticks = 0
    const id = (p) => `${Math.round(p[0] / cell)},${Math.round(p[1] / 0.6)},${Math.round(p[2] / cell)}`, add = (p) => { const k = id(p); if (!seen.has(k)) { seen.set(k, [...p]); Q.push([...p]) } }
    for (const s of S.world.spawns) add([s.x, s.y ?? S.world.groundAt(s.x, s.z, 9), s.z])
    let qi = 0
    while (qi < Q.length && performance.now() - t0 < secs * 1000) {
      const from = Q[qi++]; let far = 0
      for (let d = 0; d < 8; d++) for (const hop of [0, 1]) {
        const yaw = d * Math.PI / 4 + (qi % 5) * 0.13; put(from, yaw); let a = eye(me); const path = []
        for (let i = 0; i < (hop ? 70 : 34); i++) {
          const y0 = me.pos[1], x0 = me.pos[0], z0 = me.pos[2], vy = me.vel[1], air = !me.ground, was = !!me.climb, buttons = B.FWD | (hop ? B.SPRINT : 0) | (hop && (i > 12 && i < 18 || i > 34 && i < 40) ? B.JUMP : 0)
          const ev = tick({ buttons, yaw }); ticks++; const b = eye(me), h = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 1e-4 && hit(a, b)
          if (h) { const k = h.at.map((v) => Math.round(v / 2)).join() + h.name, o = thru.get(k); if (!o) thru.set(k, { name: h.name, at: h.at, n: h.n, from, yaw, hop, i, c: 1, up: h.n[1] }); else o.c++ }
          for (const e of ev) if (e.t === 'climb') climbs.push({ from, yaw, i, up: e.up, at: e.pos, air, vy, y: y0, over: !!me.climb?.hop })
          const dy = me.pos[1] - y0; if (!was && !me.climb && Math.abs(dy - me.vel[1] * DT) > 0.12) { const k = me.pos.map((v) => Math.round(v / 1.5)).join(); if (!snaps.has(k)) snaps.set(k, { from, yaw, hop, i, dy, at: [...me.pos] }) }
          // 一直按着前进，却被往回或往旁边猛推一下：画面上就是闪了一下
          const back = (me.pos[0] - x0) * Math.sin(yaw) + (me.pos[2] - z0) * Math.cos(yaw), side = Math.hypot(me.pos[0] - x0, me.pos[2] - z0); if (!was && !me.climb && (back > 0.06 || side > 0.3)) { const k = me.pos.map((v) => Math.round(v / 1.5)).join(), o = backs.get(k); if (!o) backs.set(k, { from, yaw, hop, i, d: Math.max(back, side), at: [...me.pos], c: 1 }); else { o.c++; o.d = Math.max(o.d, back, side) } }
          a = b; if (me.ground && !me.climb && i % 4 === 3) add(me.pos)
        }
        far = Math.max(far, Math.hypot(me.pos[0] - from[0], me.pos[2] - from[2]))
      }
      if (far < 0.4) stuck.push(from)
    }
    return { cells: seen.size, done: qi, ticks, ms: performance.now() - t0, tris: mesh().count, thru: [...thru.values()].sort((a, b) => b.c - a.c), climbs, snaps: [...snaps.values()], backs: [...backs.values()].sort((a, b) => b.d - a.d), stuck, top: Math.max(...[...seen.values()].map((p) => p[1])) }
  }
  return { mesh, hit, alone, explore, put, tick, eye }
})()
/* 用真的键盘事件在真的客户端里重演一段，逐帧记下镜头。只跳过出图，其余和玩家看到的一样 */
window.EYE.ride = (o, { frames = 75, dt = 1 / 60, draw = null } = {}) => {
  const n = __nx, V = n.stage.camera.position.constructor, key = (t, code) => dispatchEvent(new KeyboardEvent(t, { code, key: code, bubbles: true })), real = n.stage.render, out = []
  EYE.put(o.from, o.yaw); n.look.yaw = o.yaw; n.look.pitch = o.pitch || 0; for (const c of ['KeyW', 'ShiftLeft', 'Space']) key('keyup', c)
  if (!draw) n.stage.render = () => {}
  for (let i = 0; i < 12; i++) n.step(dt)
  const f = new V(), g = new V()
  for (let i = 0; i < frames; i++) {
    if (i === 0) { key('keydown', 'KeyW'); if (o.hop) key('keydown', 'ShiftLeft') }
    if (i === 3) key('keyup', 'ShiftLeft'); if (o.hop && (i === 12 || i === 33)) key('keydown', 'Space'); if (o.hop && (i === 17 || i === 38)) key('keyup', 'Space')
    n.step(dt); const c = n.stage.camera, me = n.ses.me; c.getWorldDirection(f); g.setFromMatrixPosition(n.vm.gun.matrixWorld)
    out.push({ y: c.position.y, x: c.position.x, z: c.position.z, pitch: Math.asin(f.y), roll: c.rotation.z, fov: c.fov, climb: me.climb ? 1 : 0, feet: me.pos[1], v: Math.hypot(me.vel[0], me.vel[2]) }); draw?.(i)
  }
  for (const c of ['KeyW', 'Space']) key('keyup', c); n.stage.render = real; return out
}
/* 看进模型内部：封闭的模型永远只露正面。把每个面按正反面涂色再画一遍，露出反面的地方就是被切开、缺了一块或镜头钻进去了 */
window.EYE.inside = (() => {
  const n = __nx; let mats
  const make = () => { let S; n.chars[0].root.traverse((o) => { if (!S && o.isMesh && o.material.isShaderMaterial) S = o.material.constructor }); if (!S) n.stage.scene.traverse((o) => { if (!S && o.isMesh && o.material?.isShaderMaterial) S = o.material.constructor })
    const mk = (c) => new S({ side: 2, toneMapped: false, vertexShader: '#include <common>\n#include <skinning_pars_vertex>\nvoid main(){\n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\n#include <project_vertex>\n}', fragmentShader: `void main(){ gl_FragColor = ${c}; }` })
    return { solid: mk('gl_FrontFacing ? vec4(0.0, 1.0, 0.0, 1.0) : vec4(1.0, 0.0, 0.0, 1.0)'), open: mk('vec4(0.0, 0.0, 1.0, 1.0)') } }
  /* roots 只看这几个物体；hand 为真时再叠上第一人称的手和枪 */
  return (roots, hand = true) => {
    mats ||= make(); const { r, scene, view, camera, vcam } = n.stage, g = r.getContext(), undo = [], set = (o, k, v) => { undo.push([o, k, o[k]]); o[k] = v }, keep = new Set(roots)
    const paint = (root) => root.traverse((o) => { if (!o.isMesh || !o.visible) return; const m = o.material; if (m.transparent || m.blending === 2 || o.renderOrder === 6 || /glass|flash|lens|reticle/i.test(o.name + m.name)) return set(o, 'visible', false); set(o, 'material', m.alphaTest > 0 ? mats.open : mats.solid) })
    for (const o of scene.children) if (o.visible && !keep.has(o)) set(o, 'visible', false); set(scene, 'background', null); set(view, 'background', null); for (const o of roots) paint(o)
    camera.updateMatrixWorld(); vcam.position.copy(camera.position); vcam.quaternion.copy(camera.quaternion); vcam.updateMatrixWorld(); const cc = r.getClearColor(new n.chars[0].rimU.value.constructor()), tm = r.toneMapping; r.toneMapping = 0; r.setRenderTarget(null); r.clear(); r.render(scene, camera); if (hand) { paint(view); r.clearDepth(); r.render(view, vcam) }
    const W = g.drawingBufferWidth, H = g.drawingBufferHeight, px = new Uint8Array(W * H * 4); g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, px); r.toneMapping = tm; for (const [o, k, v] of undo.reverse()) o[k] = v
    let red = 0, all = 0, x = 0, y = 0; for (let i = 0; i < px.length; i += 4) { if (px[i] > 200 && px[i + 1] < 60 && px[i + 2] < 60) { red++; x += (i / 4) % W; y += (i / 4 / W) | 0 } else if (px[i + 1] > 200 || px[i + 2] > 200) all++ }
    if (window.EYE.keep) { const c = document.createElement('canvas'); c.width = W; c.height = H; const x2 = c.getContext('2d'), im = x2.createImageData(W, H); for (let j = 0; j < H; j++) im.data.set(px.subarray((H - 1 - j) * W * 4, (H - j) * W * 4), j * W * 4); x2.putImageData(im, 0, 0); window.EYE.last = c.toDataURL('image/png') }
    return { red: red / (W * H), all: (all + red) / (W * H), at: red ? [x / red / W, 1 - y / red / H] : null }
  }
})()
/* 手和枪有没有穿在一起：把枪的每个部件填成实心的 3 毫米小格，再量手和手臂的皮肤陷进去多深 */
window.EYE.hands = (() => {
  const n = __nx, H = 0.003, vox = {}; let skin
  function solid(part, id) {
    if (vox[id]) return vox[id]; const V = n.stage.camera.position.constructor, tri = [], lo = [9, 9, 9], hi = [-9, -9, -9]; part.updateMatrixWorld(true); const inv = part.matrixWorld.clone().invert()
    part.traverse((o) => { if (!o.isMesh || /glass|lens|reticle/i.test(o.name + o.material.name)) return; const P = o.geometry.attributes.position, I = o.geometry.index, m = inv.clone().multiply(o.matrixWorld), v = []; for (let i = 0; i < P.count; i++) { const q = new V().fromBufferAttribute(P, i).applyMatrix4(m); v.push(q); q.toArray().forEach((x, k) => { lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x) }) } for (let i = 0; i < I.count; i += 3) tri.push([v[I.getX(i)], v[I.getX(i + 1)], v[I.getX(i + 2)]]) })
    if (!tri.length) return vox[id] = null
    const O = lo.map((x) => x - 2 * H), N = hi.map((x, k) => Math.ceil((x - O[k]) / H) + 2), [X, Y, Z] = N, D = new Int16Array(X * Y * Z).fill(-1), at = (x, y, z) => x + X * (y + Y * z)
    for (const [a, b, c] of tri) { const k = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), a.distanceTo(c)) / (H * 0.6))); for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) { const u = i / k, w = j / k; D[at(Math.floor((a.x + (b.x - a.x) * u + (c.x - a.x) * w - O[0]) / H), Math.floor((a.y + (b.y - a.y) * u + (c.y - a.y) * w - O[1]) / H), Math.floor((a.z + (b.z - a.z) * u + (c.z - a.z) * w - O[2]) / H))] = 1 } }
    const st = [1, -1, X, -X, X * Y, -X * Y], S = [0]; D[0] = 0; while (S.length) { const i = S.pop(), x = i % X, y = ((i / X) | 0) % Y, z = (i / (X * Y)) | 0, ok = [x < X - 1, x > 0, y < Y - 1, y > 0, z < Z - 1, z > 0]; for (let k = 0; k < 6; k++) if (ok[k] && D[i + st[k]] === -1) { D[i + st[k]] = 0; S.push(i + st[k]) } }      // 从外面灌水，灌不到的就是实心
    let F = []; for (let i = 0; i < D.length; i++) if (D[i]) D[i] = 999; for (let i = 0; i < D.length; i++) if (!D[i]) for (const s of st) if (D[i + s] === 999) { D[i + s] = 1; F.push(i + s) }
    while (F.length) { const G = []; for (const i of F) for (const s of st) if (D[i + s] > D[i] + 1) { D[i + s] = D[i] + 1; G.push(i + s) } F = G }
    return vox[id] = { O, N, D }
  }
  const deep = (v, p) => { const x = Math.floor((p.x - v.O[0]) / H), y = Math.floor((p.y - v.O[1]) / H), z = Math.floor((p.z - v.O[2]) / H); return x < 0 || y < 0 || z < 0 || x >= v.N[0] || y >= v.N[1] || z >= v.N[2] ? 0 : v.D[x + v.N[0] * (y + v.N[1] * z)] * H * 1000 }
  /* 皮肤上的点，按左右手、手掌手指还是手臂分组 */
  const points = () => { if (skin) return skin; skin = []; n.vm.arms.traverse((o) => { if (!o.isSkinnedMesh) return; const S = o.geometry.attributes.skinIndex, W = o.geometry.attributes.skinWeight; for (let i = 0; i < S.count; i += 2) { let b = 0, m = -1; for (let k = 0; k < 4; k++) { const w = W.getComponent(i, k); if (w > m) { m = w; b = S.getComponent(i, k) } } const q = o.skeleton.bones[b].name.replace(/^Bip01_?/, '').replace(/[_ ]/g, ''), g = /Finger|Hand/.test(q) ? 'hand' : /Forearm|UpperArm/i.test(q) ? 'arm' : null; if (g) skin.push({ o, i, g: q[0] + g, on: '', x: 0, y: 0, z: 0, cut: 0, t: 0, d: 0 }) } }); return skin }
  /* 量一帧。握住东西时皮肤也会陷一点，那是正常的；陷在里面还在往前滑，才是从枪里穿过去。所以累计每个点在实心里滑了多远 */
  function now(id, t) {
    const vm = n.vm, V = n.stage.camera.position.constructor, q = new V(), r = new V(), best = new V(); vm.root.updateMatrixWorld(true)
    const parts = Object.entries(vm.parts).filter(([k, p]) => !/glass|trigger/.test(k) && p.visible && p.parent?.visible !== false).map(([k, p]) => [k, solid(p, id + k), p.matrixWorld.clone().invert()]).filter((e) => e[1])
    const vc = n.stage.vcam; vc.position.copy(n.stage.camera.position); vc.quaternion.copy(n.stage.camera.quaternion); vc.updateMatrixWorld()
    const vp = vc.projectionMatrix.clone().multiply(vc.matrixWorldInverse), out = (w) => { const e = vp.elements, W = e[3] * w.x + e[7] * w.y + e[11] * w.z + e[15]; if (W <= 0.01) return true; const X = (e[0] * w.x + e[4] * w.y + e[8] * w.z + e[12]) / W, Y = (e[1] * w.x + e[5] * w.y + e[9] * w.z + e[13]) / W; return Math.abs(X) > 1.05 || Math.abs(Y) > 1.05 }      // 画面外的肩膀、上臂玩家看不见，不算
    for (const p of points()) { p.o.getVertexPosition(p.i, q); q.applyMatrix4(p.o.matrixWorld); if (out(q)) { p.on = ''; p.run = 0; continue } let d = 0, on = ''; for (const [k, v, m] of parts) { const e = deep(v, r.copy(q).applyMatrix4(m)); if (e > d) { d = e; on = k; best.copy(r) } }
      if (d > 5 && on === p.on) { const l = Math.hypot(best.x - p.x, best.y - p.y, best.z - p.z) * 1000; p.run += l; if (p.run > p.cut) { p.cut = p.run; p.t = t; p.part = on } p.d = Math.max(p.d, d) } else p.run = 0
      p.on = d > 5 ? on : ''; p.x = best.x; p.y = best.y; p.z = best.z }
  }
  /* 把一把枪的某个动作从头放到尾。act：reload、empty、inspect。返回手和手臂在枪里穿过了多远（毫米） */
  function play(id, act, hz = 30) {
    const vm = n.vm, cam = n.stage.camera, s = { gun: id, mag: 9, pos: [...n.ses.me.pos], vel: [0, 0, 0], yaw: 0, pitch: 0, crouch: 0, ads: 0, ground: true, reloadT: 0, equipT: 0, low: 0 }, up = (dt, t) => { vm.update(s, { dx: 0, dy: 0 }, cam, dt, t); vm.cues.length = 0 }
    for (let i = 0; i < 50; i++) up(1 / 60, i / 60); for (const p of points()) Object.assign(p, { on: '', run: 0, cut: 0, t: 0, d: 0 }); now(id, 0); let T = 0, t = 0
    if (act === 'inspect') { if (!vm.insp) return { rows: {}, T: 0 }; vm.startInspect(); T = 14 } else { vm.onReload(act === 'empty'); s.mag = act === 'empty' ? 0 : 5; T = vm.w.shell ? vm.w.shell.start + vm.w.shell.each : vm.w.reload }
    for (let f = 0; t < T && (act !== 'inspect' || !f || vm.insp.on); f++) { t += 1 / 60; if (act !== 'inspect') s.reloadT = Math.max(0, T - t); up(1 / 60, t); if (f % Math.round(60 / hz) === 0) now(id, t) }
    const rows = {}; for (const p of points()) if (p.cut > 12) { const x = rows[p.g] ||= { cut: 0, c: 0 }; x.c++; if (p.cut > x.cut) Object.assign(x, { cut: p.cut, t: p.t, on: p.part, d: p.d }) } return { rows, T: t }
  }
  const load = (id) => n.vm.kit?.arsenal?.load(id, 'fp') ?? n.vm.arsenal.load(id, 'fp')
  return { now, play, load }
})()
/* 给一条发现拍照：把那一刻重摆出来，用游戏自己的画面渲染 */
window.EYE.snap = async (o) => {
  const n = __nx, vm = n.vm, cam = n.stage.camera
  if (o.kind === 'thru') { const e = [o.from[0], o.from[1] + 1.62, o.from[2]], d = o.at.map((v, i) => v - e[i]), l = Math.hypot(...d) || 1, k = Math.max(0, l - 3) / l; if (l < 1.2) { d[1] += 0.01 } cam.position.set(...e.map((v, i) => v + d[i] * k)); cam.lookAt(...o.at); cam.updateMatrixWorld(); return n.stage.render(1, { showView: false }) }
  if (o.kind === 'down') { const sp = n.ses.world.spawns[0]; EYE.put([sp.x, sp.y ?? 0, sp.z], sp.yaw); n.look.yaw = sp.yaw; n.look.pitch = o.pitch; for (let i = 0; i < 12; i++) n.step(1 / 60); return }
  if (o.kind === 'hands') {
    await EYE.hands.load(o.gun); const sp = n.ses.world.spawns[0]; EYE.put([sp.x, sp.y ?? 0, sp.z], sp.yaw); cam.position.set(sp.x, (sp.y ?? 0) + 1.62, sp.z); cam.rotation.set(0, sp.yaw, 0, 'YXZ'); cam.updateMatrixWorld()
    const s = { gun: o.gun, mag: 9, pos: [...n.ses.me.pos], vel: [0, 0, 0], yaw: 0, pitch: 0, crouch: 0, ads: 0, ground: true, reloadT: 0, equipT: 0, low: 0 }, up = (t) => { vm.update(s, { dx: 0, dy: 0 }, cam, 1 / 60, t); vm.cues.length = 0 }
    for (let i = 0; i < 50; i++) up(i / 60); if (o.act === 'inspect') vm.startInspect(); else { vm.onReload(o.act === 'empty'); s.mag = o.act === 'empty' ? 0 : 5 } const T = vm.w.shell ? vm.w.shell.start + vm.w.shell.each : vm.w.reload
    for (let t = 1 / 60; t <= o.t + 1e-6; t += 1 / 60) { if (o.act !== 'inspect') s.reloadT = Math.max(0, T - t); up(t) } n.stage.render(1, { showView: true }); return
  }
}
/* 画面和规则是不是同一个世界：随机取两个能站人的位置，比较“眼睛看得见”和“子弹、AI 视线过得去” */
window.EYE.sights = (N = 6000) => {
  const n = __nx, W = n.ses.world, v = n.ses.nav.v || n.ses.nav, S = v.free ? v.free.map((i) => [v.X(i), v.h[i], v.Z(i)]) : W.spawns.map((s) => [s.x, s.y || 0, s.z]), pick = () => S[Math.random() * S.length | 0], ghost = new Map(), thru = new Map(); let both = 0, g = 0, t = 0
  for (let i = 0; i < N; i++) {
    const p = pick(), q = pick(), a = [p[0], p[1] + 1.55, p[2]], b = [q[0], q[1] + 1.3, q[2]], d = b.map((x, k) => x - a[k]), l = Math.hypot(...d); if (l < 3 || l > 70) continue
    const u = d.map((x) => x / l), c = W.raycast(a, u, l), clear = c.t >= l - 0.1, h = EYE.hit(a, b); if (clear && !h) both++
    if (!clear && !h) { g++; const at = a.map((x, k) => x + u[k] * c.t), k = at.map((x) => Math.round(x / 3)).join(), o = ghost.get(k) || { at, c: 0, mat: c.mat, from: a, to: b }; o.c++; ghost.set(k, o) }
    if (clear && h) { t++; const k = h.at.map((x) => Math.round(x / 3)).join() + h.name, o = thru.get(k) || { at: h.at, c: 0, name: h.name, from: a, to: b }; o.c++; thru.set(k, o) }
  }
  const top = (m) => [...m.values()].sort((x, y) => y.c - x.c).slice(0, 8)
  return { both, ghost: g, thru: t, gs: top(ghost), ts: top(thru) }
}
/* 让人倒下，再盯着尸体看几秒：会不会抽动、有没有扎进墙里地里、镜头会不会穿墙 */
window.EYE.deaths = (spots, { secs = 5 } = {}) => {
  const n = __nx, S = n.ses, real = n.stage.render, dt = 1 / 60, rows = []; n.stage.render = () => {}; const foe = S.state.players[1], me = S.me, c = n.chars[0], body = n.body
  for (const [k, { at, yaw }] of spots.entries()) for (const self of [true, false]) {
    const who = self ? me : foe, doll = self ? body : c, zone = ['head', 'body', 'legs'][k % 3], a = yaw + k, dir = [Math.sin(a), -0.1, Math.cos(a)]
    EYE.put(at, yaw); S.events.push({ t: 'spawn', id: self ? me.id : foe.id }); n.look.yaw = yaw; if (!self) { foe.alive = true; foe.pos = [...at]; foe.vel = [0, 0, 0]; foe.yaw = yaw; foe.prev = null; me.pos = [at[0], at[1] + 40, at[2]] } else { foe.alive = true; foe.pos = [at[0] - dir[0] * 6, at[1], at[2] - dir[2] * 6]; foe.prev = null }
    for (let i = 0; i < 10; i++) { if (!self) me.pos = [at[0] + 3, at[1], at[2] + 3]; n.step(dt) }
    who.hp = 0; who.alive = false; who.respawnT = 1e9; if (self) me.killer = foe.id; S.events.push({ t: 'kill', id: who.id, by: self ? foe.id : me.id, zone, at: [...who.pos], dir, gun: 'nx4' })
    let old = null, cam = null, twitch = 0, jump = 0, deep = 0, where = '', wall = '', gone = secs, seen = false
    for (let i = 0; i < secs * 60; i++) {
      n.step(dt); if (!doll.dead) continue; const P = doll.P, now = Object.fromEntries(Object.entries(P).map(([q, o]) => [q, o.p.toArray()])); if (doll.root.visible) seen = true; else if (seen && gone === secs) gone = i * dt
      if (old) for (const q in now) { const v = Math.hypot(...now[q].map((x, j) => x - old[q][j])) / dt; if (!Number.isFinite(v)) twitch = 99; else if (i > 150 && doll.root.visible && v > 0.25) twitch += dt; else if (v > 14) jump = Math.max(jump, v) } old = now
      if (i === Math.min(170, secs * 60 - 2)) for (const [x, y] of [['chest', 'neck'], ['neck', 'head'], ['chest', 'pel'], ['pel', 'lk'], ['pel', 'rk'], ['lk', 'lf'], ['rk', 'rf'], ['ls', 'le'], ['rs', 're'], ['le', 'lh'], ['re', 'rh']]) { const h = EYE.hit(now[x], now[y]); if (h) { deep++; where ||= `${x}-${y} 穿过 ${h.name.split(' ')[0]}` } }
      if (self) { const p = n.stage.camera.position.toArray(); if (cam && i > 1) { const h = i * dt < 1.1 && EYE.hit(cam, p); if (h) wall ||= `${(i * dt).toFixed(1)} 秒穿过 ${h.name.split(' ')[0]}` } cam = p }
    }
    rows.push({ at, self, zone, yaw, twitch: +twitch.toFixed(2), jump: +jump.toFixed(0), deep, where, wall, gone: +gone.toFixed(1) })
    if (!self) { foe.alive = false; foe.respawnT = 1e9 } else { me.alive = true; me.hp = 100 }
  }
  n.stage.render = real; return rows
}
/* 真的打一局：按键乱按、转头找人、开火、换弹、换枪，AI 照常打。隔几帧才出一次图，省时间 */
window.EYE.play = (secs = 20, every = 12) => {
  const n = __nx, real = n.stage.render, key = (t, code) => dispatchEvent(new KeyboardEvent(t, { code, key: code, bubbles: true })), stage = document.getElementById('stage'), mouse = (t, button = 0) => stage.dispatchEvent(new MouseEvent(t, { button, bubbles: true })), held = new Set(), R = Math.random
  if (n.game.state !== 'play') n.start(); let f = 0, bad = '', args, deaths = 0, was = true; n.stage.render = (...a) => { args = a; if (f % every === 0) real.apply(n.stage, a) }
  // 高刷新率屏幕：开局第一帧可能还没推进过一次规则
  n.step(1 / 240); n.step(1 / 240); const KEYS = ['KeyW', 'KeyW', 'KeyW', 'KeyA', 'KeyD', 'KeyS', 'ShiftLeft', 'Space', 'KeyC', 'KeyR', 'KeyY', 'KeyF', 'KeyG', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'KeyQ', 'KeyE']
  for (; f < secs * 60; f++) {
    if (f % 9 === 0) { const k = KEYS[R() * KEYS.length | 0]; if (held.has(k)) { key('keyup', k); held.delete(k) } else { key('keydown', k); held.add(k); if (!/KeyW|KeyA|KeyD|ShiftLeft|KeyC/.test(k)) setTimeout(() => 0) } if (held.size > 4) for (const h of [...held].slice(0, 2)) { key('keyup', h); held.delete(h) } }
    const me = n.ses.me, foes = n.ses.state.players.filter((p) => p !== me && p.alive && (p.team === undefined || p.team !== me.team)), q = foes.sort((a, b) => Math.hypot(a.pos[0] - me.pos[0], a.pos[2] - me.pos[2]) - Math.hypot(b.pos[0] - me.pos[0], b.pos[2] - me.pos[2]))[0]
    if (q && f % 200 > 60) { const w = Math.atan2(-(q.pos[0] - me.pos[0]), -(q.pos[2] - me.pos[2])); n.look.yaw += Math.atan2(Math.sin(w - n.look.yaw), Math.cos(w - n.look.yaw)) * 0.12; n.look.pitch *= 0.9 } else n.look.pitch = Math.sin(f / 50) * 1.2
    if (f % 50 === 20) mouse('mousedown'); if (f % 50 === 38) mouse('mouseup')
    if (n.game.state === 'play') n.step(1 / 60); else if (n.game.state === 'pause') { bad ||= '打着打着自己停在暂停页'; break } else break
    if (!me.alive && was) deaths++; was = me.alive; const c = n.stage.camera.position; if (!Number.isFinite(c.x + c.y + c.z)) bad ||= '镜头位置变成了无效数字'
  }
  for (const h of held) key('keyup', h); mouse('mouseup'); n.stage.render = real; if (args) real.apply(n.stage, args)
  const cv = new OffscreenCanvas(64, 36), x2 = cv.getContext('2d'); x2.drawImage(n.stage.r.domElement, 0, 0, 64, 36); const px = x2.getImageData(0, 0, 64, 36).data, tones = new Set(); let light = 0; for (let k = 0; k < px.length; k += 4) { light += (px[k] + px[k + 1] + px[k + 2]) / 3 / 2304; tones.add((px[k] >> 4) * 256 + (px[k + 1] >> 4) * 16 + (px[k + 2] >> 4)) }
  const g = n.stage.r.getContext(), TEX = new Set([35678, 35679, 35680, 35682, 36289, 36292, 36293, 36298, 36299, 36300, 36303, 36306, 36307, 36308, 36311]), heavy = [], broken = []
  for (const p of n.stage.r.info.programs) { if (p.diagnostics && !p.diagnostics.runnable) broken.push(p.name); let c = 0; const N = g.getProgramParameter(p.program, g.ACTIVE_UNIFORMS) || 0; for (let i = 0; i < N; i++) { const a = g.getActiveUniform(p.program, i); if (TEX.has(a.type)) c += a.size } heavy.push([c, p.name]) }
  heavy.sort((a, b) => b[0] - a[0]); const i = n.stage.r.info
  return { bad, deaths, light, colors: tones.size, lost: g.isContextLost(), err: g.getError(), broken, tex: heavy[0], calls: i.render.calls, tris: i.render.triangles, programs: i.programs.length, state: n.game.state, secs: f / 60 }
}
/* 敌人描边看不看得清：同一个画面，描边开和关各画一次，比较差多少 */
window.EYE.outline = () => {
  const n = __nx, S = n.ses, me = S.me, foe = S.state.players[1], c = n.chars[0], real = n.stage.render, g = n.stage.r.getContext(), out = []; let args; const grab = () => { n.stage.r.setRenderTarget(null); const W = g.drawingBufferWidth, H = g.drawingBufferHeight, p = new Uint8Array(W * H * 4); g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, p); return p }
  for (const d of [8, 16]) { let spot = null; for (let i = 0; i < 400 && !spot; i++) { const s = S.world.spawns[i % S.world.spawns.length], a = i * 0.7, q = [s.x - Math.sin(a) * d, 0, s.z - Math.cos(a) * d]; q[1] = S.world.groundAt(q[0], q[2], (s.y || 0) + 1); const e = [s.x, (s.y || 0) + 1.6, s.z]; if (Math.abs(q[1] - (s.y || 0)) < 0.6 && !S.world.blocked(q[0], q[2], q[1] + 0.3, q[1] + 1.8, 0.4) && [0.4, 1, 1.6].every((h) => !EYE.hit(e, [q[0], q[1] + h, q[2]]))) spot = { s, a, q } }
    if (!spot) continue; EYE.put([spot.s.x, spot.s.y || 0, spot.s.z], spot.a); n.look.yaw = spot.a; n.look.pitch = -0.04; S.events.push({ t: 'spawn', id: foe.id }); Object.assign(foe, { alive: true, pos: [...spot.q], vel: [0, 0, 0], yaw: spot.a + 2.5, prev: null, invuln: 0 }); n.stage.render = () => {}; for (let i = 0; i < 40; i++) n.step(1 / 60); n.look.yaw = spot.a; n.stage.render = (...a) => { args = a }; n.step(1 / 60); n.stage.render = real
    const hide = [], w = c.rimU.value.w; real.apply(n.stage, args); const on = grab(); c.rimU.value.w = 0; for (const l of c.line || []) if (l[1].visible) { hide.push(l[1]); l[1].visible = false } real.apply(n.stage, args); const off = grab(); c.rimU.value.w = w; for (const h of hide) h.visible = true
    let strong = 0; for (let i = 0; i < on.length; i += 4) if (Math.abs(on[i] - off[i]) + Math.abs(on[i + 1] - off[i + 1]) + Math.abs(on[i + 2] - off[i + 2]) > 110) strong++
    const tall = 1.8 / d / (2 * Math.tan(n.stage.camera.fov * Math.PI / 360)) * g.drawingBufferHeight; out.push({ d, k: +(strong / tall).toFixed(2) }); foe.alive = false; foe.respawnT = 1e9 }
  return out
}
