/* 握枪和检视的量具，由 grasp.mjs 注入 lab.html 页面。三件事：
 *   field：把每个零件量成“离表面多少毫米”的立体格子，里面为正、外面为负；
 *   grasp：手掌贴上去，手指一节一节合拢到碰到为止，得到这只手的姿势；
 *   clips：逐帧看画面，找出手和枪相交、而且镜头真的看得到的地方。 */
const MM = 1000, V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }, gauss = () => { let u = 0; for (let i = 0; i < 4; i++) u += rnd(); return u - 2 }
window.setup = async (id) => { await a.arsenal.load(id, 'fp'); vm.equip(id); Object.assign(G, { gun: id, mag: 9, reloadT: 0, equipT: 0, low: 0, ads: 0, pos: [-1, 0, -7.5] }); st.camera.fov = 70.5; st.camera.position.set(-1, 1.62, -7.5); st.camera.lookAt(3, 1.5, 0); st.camera.updateMatrixWorld(); st.vcam.fov = 54; st.vcam.updateProjectionMatrix(); vm.insp.reset(); vm.inspect = 0; vm.cyc = 9; for (let i = 0; i < 40; i++) vm.update(G, { dx: 0, dy: 0 }, st.camera, 1 / 60, i / 60) }

/* ---------- 距离场 ---------- */
const FLD = window.FLD = {}
function edt(D, N) {      // 到最近的 0 有多远（格子数的平方）
  const [X, Y, Z] = N, m = Math.max(X, Y, Z), f = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1)
  const run = (o, s, n) => {
    let any = false; for (let i = 0; i < n; i++) { f[i] = D[o + i * s]; if (f[i] < 1e9) any = true } if (!any) return
    let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20
    for (let q = 1; q < n; q++) { let r; do { r = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]) } while (r <= z[k] && --k > -1); k++; v[k] = q; z[k] = r; z[k + 1] = 1e20 }
    k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; D[o + q * s] = (q - v[k]) ** 2 + f[v[k]] }
  }
  for (let y = 0; y < Y; y++) for (let k = 0; k < Z; k++) run(X * (y + Y * k), 1, X)
  for (let x = 0; x < X; x++) for (let k = 0; k < Z; k++) run(x + X * Y * k, X, Y)
  for (let x = 0; x < X; x++) for (let y = 0; y < Y; y++) run(x + X * y, X * Y, Z)
  return D
}
window.field = (part, key, h = 0.0015) => {
  if (FLD[key]) return FLD[key]
  part.updateMatrixWorld(true); const inv = part.matrixWorld.clone().invert(), lo = [9, 9, 9], hi = [-9, -9, -9], tris = [], q = V3()
  part.traverse((o) => { if (!o.isMesh || /glass/.test(o.name)) return; const g = o.geometry, P = g.attributes.position, I = g.index, m = inv.clone().multiply(o.matrixWorld), v = []; for (let i = 0; i < P.count; i++) v.push(V3().fromBufferAttribute(P, i).applyMatrix4(m)); const n = I ? I.count : P.count, at = (i) => v[I ? I.getX(i) : i]; for (let i = 0; i < n; i += 3) { const t = [at(i), at(i + 1), at(i + 2)]; tris.push(t); for (const p of t) p.toArray().forEach((x, k) => { lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x) }) } })
  if (!tris.length) return null
  const PAD = Math.ceil(0.024 / h), O = lo.map((x) => x - PAD * h), N = hi.map((x, k) => Math.ceil((x - O[k]) / h) + PAD), [X, Y, Z] = N, T = X * Y * Z, S = new Float32Array(T).fill(1e10)
  for (const [a, b, c] of tris) { const L = Math.max(a.distanceTo(b), b.distanceTo(c), a.distanceTo(c)), n = Math.max(1, Math.ceil(L / (h * 0.7))); for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, w = j / n; q.set(a.x + (b.x - a.x) * u + (c.x - a.x) * w, a.y + (b.y - a.y) * u + (c.y - a.y) * w, a.z + (b.z - a.z) * u + (c.z - a.z) * w); S[Math.round((q.x - O[0]) / h) + X * (Math.round((q.y - O[1]) / h) + Y * Math.round((q.z - O[2]) / h))] = 0 } }
  // 小孔、细缝当成实心：手指伸不进去的地方就是里面
  const r2 = (0.0033 / h) ** 2; edt(S, N); const F = new Float32Array(T).fill(1e10), st = new Int32Array(T); let n = 0; st[n++] = 0; F[0] = 0
  while (n) { const i = st[--n], x = i % X, y = ((i / X) | 0) % Y, z = (i / (X * Y)) | 0; const go = (j) => { if (F[j] && S[j] > r2) { F[j] = 0; st[n++] = j } }; if (x) go(i - 1); if (x < X - 1) go(i + 1); if (y) go(i - X); if (y < Y - 1) go(i + X); if (z) go(i - X * Y); if (z < Z - 1) go(i + X * Y) }
  edt(F, N); const out = new Float32Array(T), ins = new Float32Array(T); for (let i = 0; i < T; i++) { const solid = F[i] > r2; out[i] = solid ? 0 : 1e10; ins[i] = solid ? 1e10 : 0 }
  edt(out, N); edt(ins, N); const D = new Float32Array(T); for (let i = 0; i < T; i++) D[i] = (out[i] ? 0.5 - Math.sqrt(out[i]) : Math.sqrt(ins[i]) - 0.5) * h * MM
  return FLD[key] = { O, N, D, h, box: [lo, hi] }
}
/* 某点在里面多深（毫米，负数是离表面还有多远） */
window.sd = (f, x, y, z) => {
  const [X, Y, Z] = f.N, h = f.h; let u = (x - f.O[0]) / h, v = (y - f.O[1]) / h, w = (z - f.O[2]) / h, ex = 0
  if (u < 0) { ex += u * u; u = 0 } else if (u > X - 1.001) { ex += (u - X + 1) ** 2; u = X - 1.001 } if (v < 0) { ex += v * v; v = 0 } else if (v > Y - 1.001) { ex += (v - Y + 1) ** 2; v = Y - 1.001 } if (w < 0) { ex += w * w; w = 0 } else if (w > Z - 1.001) { ex += (w - Z + 1) ** 2; w = Z - 1.001 }
  const i = u | 0, j = v | 0, k = w | 0, a = u - i, b = v - j, c = w - k, D = f.D, o = i + X * (j + Y * k), XY = X * Y
  const l = (q) => { const p = D[q] + (D[q + 1] - D[q]) * a, r = D[q + X] + (D[q + X + 1] - D[q + X]) * a; return p + (r - p) * b }, A = l(o), B = l(o + XY)
  return A + (B - A) * c - Math.sqrt(ex) * h * MM
}
const SKIP = /glass|trigger/
/* 现在各零件的位置（枪的坐标），只留靠近的 */
window.solids = (id, at) => Object.entries(vm.parts).filter(([k, p]) => !SKIP.test(k) && p.children.length && p.visible).map(([k, p]) => { p.position.set(0, 0, 0); p.quaternion.identity(); return [k, p] }).map(([k, p]) => ({ k, f: field(p, id + ':' + k), m: at?.[k] ? at[k].clone().invert() : null })).filter((s) => s.f)
const depth = (S, p, t) => { let d = -99; for (const s of S) { let q = p; if (s.m) q = t.copy(p).applyMatrix4(s.m); const v = sd(s.f, q.x, q.y, q.z); if (v > d) d = v } return d }

/* ---------- 手 ---------- */
const HD = {}
const hand = (side) => HD[side] ||= (() => {
  const R = vm.rig, s = side.toUpperCase(), P0 = R.by[s + 'Hand'].p0, verts = [], sleeve = [], seen = new Set()
  vm.arms.updateMatrixWorld(true); const inv = vm.arms.matrixWorld.clone().invert()
  vm.arms.traverse((o) => {
    if (!o.isSkinnedMesh) return; const g = o.geometry, S = g.attributes.skinIndex, W = g.attributes.skinWeight, P = g.attributes.position, q = V3(), names = o.skeleton.bones.map((b) => b.name.replace(/^Bip01_?/, '').replace(/[_ ]/g, ''))
    for (let i = 0; i < P.count; i++) {
      const w = []; let top = 0, nm = ''; for (let k = 0; k < 4; k++) { const x = W.getComponent(i, k); if (x < 0.02) continue; const n = names[S.getComponent(i, k)]; w.push([n, x]); if (x > top) { top = x; nm = n } }
      const fore = nm === s + 'Forearm', hd = nm.startsWith(s + 'Hand') || nm.startsWith(s + 'Finger'); if (!fore && !hd) continue
      q.fromBufferAttribute(P, i); const key = q.toArray().map((x) => Math.round(x * 2000)).join(); if (seen.has(key)) continue; seen.add(key)
      // 顶点相对每块骨头的位置，按骨头初始朝向摆好
      const rel = (n) => { const b = R.by[n], k = names.indexOf(n); return q.clone().applyMatrix4(o.bindMatrix).applyMatrix4(o.skeleton.boneInverses[k]).multiply(V3().setFromMatrixScale(b.o.matrixWorld)).applyQuaternion(b.q0) }
      if (fore) { sleeve.push({ p: rel(nm) }); continue }
      const use = w.filter(([n]) => n.startsWith(s + 'Hand') || n.startsWith(s + 'Finger')), sum = use.reduce((a, b) => a + b[1], 0); verts.push({ w: use.map(([n, x]) => [n.slice(1), x / sum, rel(n)]), b: nm.slice(1) })
    }
  })
  return { s, P0, verts, sleeve, h: R.hands[s], j: Object.fromEntries(['Hand', ...[0, 1, 2, 3, 4].flatMap((i) => ['', 1, 2].map((k) => 'Finger' + i + k))].map((n) => [n, R.by[s + n].p0])) }
})()
/* 摆出一只手，返回每块骨头的位置和转动（枪的坐标） */
const _q = new THREE.Quaternion(), _q1 = new THREE.Quaternion()
const basis = (x, y) => { const a = V3().copy(x).normalize(), c = V3().crossVectors(a, y).normalize(), b = V3().crossVectors(c, a); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, b, c)) }
function wrist(H, pose) { return { D: basis(V3(...pose.f), V3(...pose.n)).multiply(H.h.q0i), p: V3(...pose.p) } }
function chain(H, W, i, ang, spread, out) {
  const sg = H.s === 'R' ? 1 : -1; let par = ['Hand', W.p, W.D], t = 0
  for (let k = 0; k < 3; k++) {
    const n = 'Finger' + i + (k || ''), p = H.j[n].clone().sub(H.j[par[0]]).applyQuaternion(par[2]).add(par[1]); let D
    if (i) { t += ang[k]; D = W.D.clone().multiply(_q.setFromAxisAngle(H.h.n, spread * sg)).multiply(_q1.setFromAxisAngle(H.h.flex, t)) }
    else if (!k) D = W.D.clone().multiply(_q.setFromAxisAngle(H.h.n, ang[1] * sg)).multiply(_q1.setFromAxisAngle(H.h.flex, ang[0])).multiply(_q.setFromAxisAngle(H.h.f, ang[2] * sg))
    else D = par[2].clone().multiply(_q.setFromAxisAngle(H.h.n, -ang[3] * sg))
    out[n] = { p, D }; par = [n, p, D]
  }
}
const place = (H, B, v, o, t) => { o.set(0, 0, 0); for (const [n, w, r] of v.w) { const b = B[n]; if (b) o.addScaledVector(t.copy(r).applyQuaternion(b.D).add(b.p), w); else o.addScaledVector(t.copy(r).add(H.j[n]).sub(H.P0).applyQuaternion(B.Hand.D).add(B.Hand.p), w) } return o }
const LIM = [1.35, 1.75, 1.15], RATE = [1, 1.15, 0.8], TOL = 0.7
const _o = V3(), _t = V3(), _u = V3()
const groups = (H) => H.g ||= (() => { const g = {}; for (const v of H.verts) (g[v.b.startsWith('Finger') ? v.b : 'Hand'] ||= []).push(v); return g })()
/* 手掌肉里面的点：细铁条整根穿过手掌时，手掌表面的点碰不到它，要从里面量 */
const flesh = (H) => H.core ||= (() => {
  const c = V3().crossVectors(H.h.f, H.h.n).normalize(), G = {}, h = 0.007, out = [], w = (v) => v.w[0][2].clone().add(H.j[v.w[0][0]]).sub(H.P0)
  for (const v of groups(H).Hand) { const q = w(v), i = Math.round(q.dot(H.h.f) / h), j = Math.round(q.dot(c) / h), z = q.dot(H.h.n), g = G[i + ',' + j] ||= [i, j, 9, -9]; g[2] = Math.min(g[2], z); g[3] = Math.max(g[3], z) }
  for (const [i, j, lo, hi] of Object.values(G)) for (let z = lo + 0.004; z < hi - 0.004; z += 0.005) out.push(V3().addScaledVector(H.h.f, i * h).addScaledVector(c, j * h).addScaledVector(H.h.n, z))
  return out
})()
const most = (H, B, vs, S, st = 1) => { let d = -99; for (let i = 0; i < vs.length; i += st) { const x = depth(S, place(H, B, vs[i], _o, _t), _u); if (x > d) d = x } return d }

/* 一根手指从张开合到碰上为止 */
function close(H, W, i, S, spread, lim, fine) {
  const g = groups(H), B = { Hand: W }, a = [-0.12, 0.10, 0.06], live = [1, 1, 1], st = fine ? 0.02 : 0.05, sk = fine ? 1 : 2, n = (k) => 'Finger' + i + (k || '')
  const test = () => { chain(H, W, i, a, spread, B); return [0, 1, 2].map((k) => (g[n(k)] ? most(H, B, g[n(k)], S, sk) : -99)) }
  let d = test(); const open = Math.max(...d); if (open > TOL + 0.8) { a[0] = -0.3; d = test() }
  const bad = Math.max(0, Math.max(...d) - TOL)
  for (let it = 0; it < 140 && (live[0] || live[1] || live[2]); it++) {
    const was = a.slice(); for (let k = 0; k < 3; k++) if (live[k]) { a[k] += RATE[k] * st; if (a[k] >= lim[k]) { a[k] = lim[k]; live[k] = 0 } }
    const e = test(); let hit = -1; for (let k = 0; k < 3; k++) if (e[k] > TOL && e[k] > d[k] - 0.01) hit = k
    if (hit >= 0) { for (let k = 0; k < 3; k++) a[k] = was[k]; for (let k = 0; k <= hit; k++) live[k] = 0; d = test() } else d = e
  }
  return { a, d, bad, B }
}
/* 拇指：贴着表面，别翘起来，也别戳进去 */
function thumbOf(H, W, S, x0, n, goal, others) {
  const g = groups(H), B = { Hand: W }, vs = ['Finger0', 'Finger01', 'Finger02'].map((k) => g[k] || [])
  const cost = (x) => { if (x[0] < -0.2 || x[0] > 1.5 || x[1] < -0.45 || x[1] > 1.3 || Math.abs(x[2] - 0.3) > 1 || x[3] < -0.1 || x[3] > 1.1) return 1e6; chain(H, W, 0, x, 0, B); const d = vs.map((v) => most(H, B, v, S, 2)); let c = 0; for (const e of d) c += Math.max(0, e - TOL) ** 1.5 * 9; c += Math.max(0, -d[2] - 0.5) * 1.3 + Math.max(0, -d[1] - 5) * 0.6
    if (goal) c += B.Finger02.p.distanceTo(goal) * MM * 0.5; for (const o of others || []) { const e = B.Finger02.p.distanceTo(o) * MM; if (e < 15) c += (15 - e) * 3 }
    return c + ((x[0] - x0[0]) ** 2 + (x[1] - x0[1]) ** 2 + (x[2] - x0[2]) ** 2 * 0.7 + (x[3] - x0[3]) ** 2) * 9 }
  const starts = [x0]; for (const x of [0, 0.4, 0.8, 1.2]) for (const y of [-0.3, 0.1, 0.5, 0.9, 1.2]) for (const e of [0.1, 0.6]) for (const w of [-0.4, 0.3, 1.0]) starts.push([x, y, w, e]); const top = starts.map((x) => [cost(x), x]).sort((p, q) => p[0] - q[0]).slice(0, 3)
  let b = null, fb = 1e9; for (const [, t0] of top) { const [x, f] = climb(t0); if (f < fb) { fb = f; b = x } } return { a: b, c: fb }
  function climb(b) { let fb = cost(b), s = 1; for (let i = 0; i < n; i++) { const c = b.map((x) => x + gauss() * 0.28 * s), f = cost(c); if (f < fb) { fb = f; b = c } else s = Math.max(0.1, s * 0.975) } return [b, fb] }
}
/* 手腕到肘的走向：和游戏里同一套算法 */
window.armOf = (side, pose, M) => {
  const L = vm.rig.arm[side.toUpperCase()], A = V3(0, -1.6, 0.1), q = vm.arms.quaternion, S = L.A.p0.clone().add(V3(0, 0, pose.shrug || 0)).applyQuaternion(q).add(A), T = V3(...pose.p).applyMatrix4(M), d = T.clone().sub(S), over = d.length() - (L.l1 + L.l2) * 0.975
  if (over > 0) S.addScaledVector(d.clone().normalize(), over); d.copy(T).sub(S); const len = d.length(); d.normalize()
  const pole = (side === 'r' ? V3(-0.65, -1, -0.25) : V3(0.55, -1, -0.1)).applyQuaternion(q).applyAxisAngle(d, (pose.pole || 0) * Math.PI / 180), sd = pole.addScaledVector(d, -pole.dot(d)).normalize(), cos = (L.l1 ** 2 + len * len - L.l2 ** 2) / (2 * L.l1 * len), an = Math.acos(Math.max(-1, Math.min(1, cos)))
  const E = S.clone().addScaledVector(d, Math.cos(an) * L.l1).addScaledVector(sd, Math.sin(an) * L.l1), inv = M.clone().invert(); return { E: E.applyMatrix4(inv), H: V3(...pose.p), S: S.applyMatrix4(inv), over: Math.max(0, over) }
}
const rot = (v, r) => V3(...v).applyEuler(new THREE.Euler(r[0], r[1], r[2])).normalize().toArray()

/* 找一只手的握法。o：seed 起始姿势，S 要避开的零件，want 要握住的零件，Ms 这段时间枪的位置，kind：full 整只手握住、pinch 两三根手指捏住、flat 手掌贴着 */
window.grasp = (side, o) => {
  const H = hand(side), { seed: sd0, S, kind = 'full', Ms, n = 260, reach = [24, 24, 24, 0.42], trig } = o, W0 = o.want ? S.filter((s) => o.want.includes(s.k)) : S, want = W0.length ? W0 : S, g = groups(H), palm = g.Hand.filter((_, i) => i % 3 === 0), lim = o.lim || LIM
  const facing = palm.filter((v) => { const r = v.w[0][2].clone().add(H.j[v.w[0][0]]).sub(H.P0); return r.dot(H.h.n) > 0.004 && r.dot(H.h.f) > 0.025 })
  const act = kind === 'full' ? [1, 2, 3, 4] : kind === 'flat' ? [1, 2, 3, 4] : [1, 2, 3], wt = kind === 'full' ? [5, 6, 5, 4] : kind === 'flat' ? [2, 2, 2, 2] : [8, 6, 2, 0]
  const tg = o.thumbAt ? V3(...o.thumbAt(sd0)) : null, place0 = (H, W) => H.j.Finger0.clone().sub(H.P0).applyQuaternion(W.D).add(W.p)
  const pt = o.soft || 1
  const make = (x) => ({ ...sd0, p: sd0.p.map((v, i) => v + x[i] / MM), f: rot(sd0.f, x.slice(3, 6)), n: rot(sd0.n, x.slice(3, 6)), pole: (sd0.pole || 0) + x[6] })
  const fingers = (W, fine) => [1, 2, 3, 4].map((i) => {
    const sp = sd0.spread?.[i - 1] || 0; if (i === 1 && trig) return { a: trig, d: [-9, -9, -9], bad: 0 }
    if (!act.includes(i)) return null; return close(H, W, i, S, sp, kind === 'flat' ? [0.5, 0.6, 0.4] : lim, fine) })
  const cost = (x, fine) => {
    const ps = make(x), W = wrist(H, ps), B = { Hand: W }; let c = 0, dp = []
    for (const v of palm) { const e = depth(S, place(H, B, v, _o, _t), _u); if (e > pt) c += Math.min(e - pt, 12) ** 1.4 * (o.firm || 0.35) }
    if (o.core) for (const v of flesh(H)) { const e = depth(S, _o.copy(v).applyQuaternion(W.D).add(W.p), _u) + 1.5; if (e > 0) c += Math.min(e, 10) * o.core }
    for (const v of facing) dp.push(depth(want, place(H, B, v, _o, _t), _u)); dp.sort((a, b) => b - a); const near = dp.slice(0, Math.ceil(dp.length * 0.35)).reduce((s, d) => s + Math.max(0, -d - 0.5), 0) / Math.ceil(dp.length * 0.35)
    c += Math.min(near, 60) * (kind === 'full' ? 2.2 : kind === 'flat' ? 4 : 0)
    const F = fingers(W, fine); F.forEach((f, j) => { if (!f) return; c += f.bad ** 1.3 * 5; if (j === 0 && trig) return; let gp = 99; for (const k of [1, 2]) { const vs = g['Finger' + (j + 1) + k]; let d = -99; for (let i = 0; i < vs.length; i += 2) d = Math.max(d, depth(want, place(H, f.B, vs[i], _o, _t), _u)); gp = Math.min(gp, Math.max(0, -d - 0.3)); if (k === 2) c += Math.min(30, Math.max(0, -d - 0.3)) * wt[j] * 0.35 } c += Math.min(gp, 40) * wt[j] * 0.6 })
    // 手指要真的包过去：伸得笔直或往后翘都不算握住
    F.forEach((f, j) => { if (!f || (j === 0 && trig)) return; const u = f.a[0] + f.a[1]; c += Math.max(0, 0.12 - f.a[0]) * 45; if (kind === 'full') c += Math.max(0, 1.35 - u) * 14 + Math.max(0, u - 2.7) * 8; if (kind === 'pinch' && j < 2) c += Math.max(0, 0.8 - u) * 10 })
    for (let j = 1; j < 4; j++) if (F[j] && F[j - 1] && !(j === 1 && trig)) c += Math.max(0, Math.abs(F[j].a[0] + F[j].a[1] - F[j - 1].a[0] - F[j - 1].a[1]) - 0.35) * 8
    // 手腕别折过头，袖子别插进枪里
    for (const M of Ms || []) {
      const A = armOf(side, ps, M), fd = A.H.clone().sub(A.E).normalize(), f = V3(...ps.f), ang = f.angleTo(fd) * 57.3, nn = V3(...ps.n), latv = V3().crossVectors(f, nn).normalize(), lat = Math.abs(Math.asin(Math.max(-1, Math.min(1, fd.dot(latv))))) * 57.3; let k = Math.max(0, ang - 38) ** 1.5 * 0.10 + Math.max(0, lat - 24) ** 1.5 * 0.12
      const dir = A.E.clone().sub(A.H).normalize(); for (let s = 0.05; s < 0.24; s += 0.035) { const r = 28 + Math.min(1, (s - 0.05) / 0.06) * 16, e = depth(S, _o.copy(A.H).addScaledVector(dir, s), _u) + r; if (e > 0) k += Math.min(e, 45) ** 1.3 * (s < 0.12 ? 0.5 : 0.35) }
      c += (k + A.over * 60) / Ms.length
    }
    // 虎口要让拇指绕得过去，够得到该搭的地方
    if (tg) { const b0 = place0(H, W); c += Math.max(0, b0.distanceTo(tg) * MM - 68) * 3; for (const u of [0.35, 0.6]) c += Math.max(0, depth(S, _o.copy(b0).lerp(tg, u), _u) + 8) * 2.5 }
    c += (x[0] ** 2 + x[1] ** 2 + x[2] ** 2) * 0.006 + (x[3] ** 2 + x[4] ** 2 + x[5] ** 2) * 14 + (x[6] / 40) ** 2 * 2
    for (let i = 0; i < 3; i++) if (Math.abs(x[i]) > reach[i]) c += 1e3; for (let i = 3; i < 6; i++) if (Math.abs(x[i]) > reach[3]) c += 1e3; if (Math.abs(x[6]) > 65) c += 1e3
    return c
  }
  /* 手腕定下来以后再放拇指。goal：拇指尖该搭的地方；捏东西时对着食指 */
  const finish = (x, f) => { const ps = make(x), W = wrist(H, ps), F = fingers(W, true); let goal = null; if (tg) goal = tg; else if (kind === 'pinch' && F[0]?.B) goal = F[0].B.Finger12.p.clone(); const T = thumbOf(H, W, S, sd0.thumb, 150, goal, null); return { ps, F, T, f, total: f + Math.min(T.c, 120) * 0.8 } }
  let best = [0, 0, 0, 0, 0, 0, 0], fb = cost(best), win = null, wc = 1e9; const start = fb, sig = [8, 8, 8, 0.13, 0.13, 0.13, 18]
  for (let r = 0; r < (o.runs || 3); r++) { let b = r ? best.map((v, i) => v + gauss() * sig[i] * 0.9) : best, f = cost(b), s = 1; for (let i = 0; i < n; i++) { const m = rnd() < 0.5, c = b.map((v, j) => (rnd() < (m ? 0.35 : 1) ? v + gauss() * sig[j] * s : v)), q = cost(c); if (q < f) { f = q; b = c; s = Math.min(1.2, s * 1.1) } else s = Math.max(0.08, s * 0.982) } if (f < fb) { fb = f; best = b } const q = finish(b, f); if (q.total < wc) { wc = q.total; win = q } }
  const { ps, F, T } = win, low = [1.0, 1.25, 0.75]; fb = win.f
  const r3 = (a) => a.map((v) => Math.round(v * 1000) / 1000), r4 = (a) => a.map((v) => Math.round(v * 1e4) / 1e4)
  return { pose: { p: r4(ps.p), f: r3(ps.f), n: r3(ps.n), fingers: F.map((f, j) => r3(f ? f.a : F[2]?.a.map((v, k) => Math.max(v, low[k] * 0.9)) || low)), thumb: r3(T.a), spread: r3(sd0.spread || [0, 0, 0, 0]), pole: Math.round(ps.pole) }, from: Math.round(start), cost: Math.round(fb * 10) / 10, thumb: Math.round(T.c * 10) / 10, gap: F.map((f) => (f ? Math.round(Math.max(...f.d) * 10) / 10 : null)) }
}

/* 右手拇指搭到握把左侧：从左边往右找表面 */
window.leftOf = (S, y, z) => { for (let x = -0.09; x < 0; x += 0.001) if (depth(S, _o.set(x, y, z), _u) > -7) return [x, y, z]; return [0, y, z] }
/* 已经摆好的一只手（连袖口）也当成障碍：另一只手不能插进它 */
window.limb = (side, key) => {
  const s = side.toUpperCase(), g = new THREE.Group(), inv = vm.gun.matrixWorld.clone().invert(), q = V3(), pos = []; vm.root.updateMatrixWorld(true)
  vm.arms.traverse((o) => { if (!o.isSkinnedMesh) return; const S = o.geometry.attributes.skinIndex, W = o.geometry.attributes.skinWeight, n = o.geometry.attributes.position.count, on = new Uint8Array(n), nm = o.skeleton.bones.map((b) => b.name.replace(/^Bip01_?/, '').replace(/[_ ]/g, '')); for (let i = 0; i < n; i++) { let b = 0, m = -1; for (let k = 0; k < 4; k++) { const w = W.getComponent(i, k); if (w > m) { m = w; b = S.getComponent(i, k) } } on[i] = new RegExp('^' + s + '(Hand|Finger)').test(nm[b]) ? 1 : 0 }
    const I = o.geometry.index, at = (i) => (o.getVertexPosition(i, q), q.applyMatrix4(o.matrixWorld).applyMatrix4(inv).toArray()); for (let i = 0; i < I.count; i += 3) { const t = [I.getX(i), I.getX(i + 1), I.getX(i + 2)]; if (on[t[0]] && on[t[1]] && on[t[2]]) for (const x of t) pos.push(...at(x)) } })
  const m = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))); g.add(m); delete FLD[key]; return { k: 'hand', f: field(g, key, 0.002), m: null }
}

/* 食指：搭在扳机上，或伸直贴着枪身右侧。goal 是指尖的位置 */
window.indexOf = (side, pose, S, goal, x0) => {
  const H = hand(side), W = wrist(H, pose), B = { Hand: W }, g = groups(H), vs = ['Finger1', 'Finger11', 'Finger12'].map((k) => g[k]), tip = g.Finger12, c0 = V3(), t = V3(...goal)
  const cost = (x) => { chain(H, W, 1, x, x[3], B); let c = 0; for (const v of vs) c += Math.max(0, most(H, B, v, S, 2) - TOL) ** 1.5 * 8; c0.set(0, 0, 0); for (const v of tip) c0.add(place(H, B, v, _o, _t)); c0.divideScalar(tip.length); c += c0.distanceTo(t) * MM * 0.8; for (let i = 0; i < 3; i++) c += Math.max(0, -0.15 - x[i]) * 200 + Math.max(0, x[i] - LIM[i]) * 200; return c + Math.max(0, Math.abs(x[3]) - 0.28) * 300 + x[3] ** 2 * 6 + Math.max(0, x[2] - x[1]) * 10 }
  let best = null, fb = 1e9; for (const s0 of [x0, [0.1, 0.2, 0.1], [0.5, 0.9, 0.5]]) { let b = [...s0.slice(0, 3), 0], f = cost(b), s = 1; for (let i = 0; i < 260; i++) { const c = b.map((x) => x + gauss() * 0.22 * s), q = cost(c); if (q < f) { f = q; b = c } else s = Math.max(0.06, s * 0.985) } if (f < fb) { fb = f; best = b } }
  return { a: best.map((x) => Math.round(x * 1000) / 1000), c: Math.round(fb * 10) / 10 }
}
/* 平时握着的右手：掌根在握把后面，虎口顶住后侧，四指从右边绕到前面，拇指在左边 */
window.holdGrip = (id, base, S, M, n) => {
  const L = vm.L, inv = vm.gun.matrixWorld.clone().invert(), b = new THREE.Box3().setFromObject(vm.parts.trigger || vm.parts.body).applyMatrix4(inv), c = b.getCenter(V3()), gy = c.y + (L.pistol ? 0.004 : 0.008), SB = S.filter((s) => s.k !== 'mag')
  // 握把前沿、后沿在哪：在扳机护圈下面，从扳机往后找，进到实心里再出来
  const y1 = c.y - 0.045; let z0 = c.z, back; for (let k = 0; k < 3; k++) { while (z0 < c.z + 0.12 && depth(SB, _o.set(0, y1, z0), _u) < 1) z0 += 0.001; back = z0; while (back < z0 + 0.062 && depth(SB, _o.set(0, y1, back), _u) > 0) back += 0.001; if (back - z0 > 0.018) break; z0 = back + 0.001 } back -= 0.014      // 护圈那一条很细，跳过去才是握把
  const at = () => leftOf(S, gy + 0.004, back - 0.034); let best = null; const ring = L.cycle?.kind === 'lever' // 杠杆的握环是细铁条，手掌要让在它右边，只有手指穿过去
  for (const [yaw, dx, dy] of [[0.30, 0.012, 0], [0.50, 0.002, 0], [0.45, 0.004, -0.014], [0.20, 0.018, -0.006], ...(ring ? [[0.7, 0.036, -0.004], [0.9, 0.044, -0.01], [0.6, 0.040, 0.004]] : [])]) {
    const f = V3(Math.sin(yaw), -0.28, -Math.cos(yaw)).normalize(), nn = V3(-Math.cos(yaw), 0.05, -Math.sin(yaw)), g = grasp('r', { seed: { ...base, p: [dx, gy - 0.004 + dy, back + 0.056], f: f.toArray(), n: nn.toArray() }, S, Ms: [M], trig: base.fingers[0], n, runs: 1, soft: 1.2, firm: 0.8, reach: [26, 30, 26, 0.4], thumbAt: at, core: ring && 0.6 })
    g.total = g.cost + Math.min(g.thumb, 200) * 1.3; if (!best || g.total < best.total) best = g
  }
  const g = best, on = indexOf('r', g.pose, SB, [0.004, c.y - 0.004, b.min.z - 0.004], base.fingers[0]), off = indexOf('r', g.pose, SB, [0.030, c.y + 0.016, c.z - 0.035], [0.06, 0.12, 0.10])
  g.pose.fingers[0] = on.a.slice(0, 3); g.pose.spread = [on.a[3], 0, 0, 0]; g.pose.rest = off.a; g.idx = [on.c, off.c]; g.at = [back, gy].map((x) => Math.round(x * MM)); return g
}
/* ---------- 一段检视里用到的所有手型 ---------- */
const load = (f) => import('/next/client/' + f + '.js')
const back = (h, m) => { const inv = m.clone().invert(), q = new THREE.Quaternion().setFromRotationMatrix(inv); return { ...h, p: V3(...h.p).applyMatrix4(inv).toArray(), f: V3(...h.f).applyQuaternion(q).toArray(), n: V3(...h.n).applyQuaternion(q).toArray() } }
const carry = (h, m) => back(h, m.clone().invert())
/* 某一刻每个零件在哪 */
const PN = { swing: 'arm', cyl: 'mag', lever: 'charge', brk: 'charge', rack: 'charge' }
window.around = (id, X) => {
  const at = {}; for (const n in X) if (X[n] && n !== 'rnd') at[n === 'rack' && !vm.parts.charge ? 'bolt' : PN[n] || n] = X[n]; if (X.brk) { at.mag = X.brk; at.one ||= X.brk } if (X.cyl) { at.rims = X.rims || X.cyl; at.rod = X.rims || X.cyl }
  const S = solids(id, at); if (X.rnd) { const o = vm.round(vm.insp.clip.round || 0); o.position.set(0, 0, 0); o.quaternion.identity(); const f = field(o, 'round' + (vm.insp.clip.round || 0), 0.001); if (f) S.push({ k: 'rnd', f, m: X.rnd.clone().invert() }) } return S
}
/* 放一遍动作，记下这些时刻枪的位置和零件 */
window.record = (ts) => {
  const out = new Map(), want = [...new Set(ts)].sort((a, b) => a - b), I = vm.insp; I.reset(); vm.inspect = 0; vm.startInspect(); let t = 0
  for (const T of want) { while (t < T - 1e-6) { vm.update(G, { dx: 0, dy: 0 }, st.camera, 1 / 60, t); t += 1 / 60 } const tt = Math.max(I.t, 0.001), sp = I.fn.spin?.(tt)[0] || 0; out.set(T, { t: tt, M: vm.gun.matrix.clone(), X: I.tracks(vm, tt), spun: Math.abs(sp) > 1 }) }
  return out
}
window.fitkeys = async (id, n = 160, only = null) => {
  const { CLIPS, HANDS } = await load('inspect-clips'), { FIT } = await load('inspect-fit'); await setup(id); const C = CLIPS[id], F = FIT[id] ||= {}, I = vm.insp, log = [], jobs = []
  for (const side of ['l', 'r']) { const K = C[side] || [], seen = new Set(); K.forEach(([t, key], i) => { if (key === 'hold' || seen.has(key)) return; seen.add(key); let e = i; while (K[e + 1]?.[1] === key) e++; jobs.push({ side, key, t0: t, t1: K[e][0] }) }) }
  const todo = jobs.filter((j) => !only || only.includes(j.key)); for (const j of todo) delete F[j.side + ':' + j.key]
  const R = record(todo.flatMap((j) => [j.t0, (j.t0 + j.t1) / 2, j.t1])); I.reset(); vm.inspect = 0; for (let i = 0; i < 30; i++) vm.update(G, { dx: 0, dy: 0 }, st.camera, 1 / 60, i / 60)
  const rh = limb('r', id + ':rh'); I.clip = C; I.id = id
  for (const j of todo) {
    const h = I.seed(vm, j.side, j.key); if (!h.grab || h.on === 'cam') continue
    const a = R.get(h.when ? (j.t0 + j.t1) / 2 : j.t0), on = h.on && a.X[h.on], S = around(id, a.X).filter((s) => !h.free || h.grab[1].includes(s.k)), g0 = on ? carry(h, on) : h, Ms = [j.t0, (j.t0 + j.t1) / 2, j.t1].map((t) => R.get(t)).filter((r) => !r.spun).map((r) => (on ? r.M.clone().multiply(r.X[h.on]).multiply(on.clone().invert()) : r.M))
    const holdR = !C.r || (() => { let k = 0; while (k < C.r.length - 1 && C.r[k + 1][0] <= j.t0) k++; return C.r[k][1] === 'hold' && (C.r[k + 1]?.[1] ?? 'hold') === 'hold' })(); if (j.side === 'l' && holdR && !h.free) S.push(rh)
    if (h.grab[0] === 'thumb') { const H = hand(j.side), W = wrist(H, h), T = thumbOf(H, W, S.filter((s) => s.k !== 'ham'), h.thumb, 260, V3(...h.grab[1]), null); F[j.side + ':' + j.key] = { thumb: T.a.map((x) => Math.round(x * 1e3) / 1e3) }; log.push(`${j.side}:${j.key} 拇${Math.round(T.c)}`); continue }
    const r = grasp(j.side, { seed: g0, S, want: h.grab[1], kind: h.grab[0], Ms, n, reach: h.reach || [30, 30, 30, 0.6], core: j.side === 'r' && C.boltC && j.key !== 'knob' && 0.6 }), ps = on ? back(r.pose, on) : r.pose, q = (v, d) => v.map((x) => Math.round(x * d) / d)
    F[j.side + ':' + j.key] = { p: q(ps.p, 1e4), f: q(ps.f, 1e3), n: q(ps.n, 1e3), fingers: ps.fingers, thumb: ps.thumb, spread: ps.spread, pole: ps.pole }; log.push(`${j.side}:${j.key} ${r.from}→${r.cost} 拇${r.thumb} ${r.gap}`)
  }
  return { fit: F, log }
}
/* 一只手（连小臂）现在插进枪里多少 */
const bury = (side, pose, S, M, core) => {
  const H = hand(side), W = wrist(H, pose), B = { Hand: W }; for (let i = 0; i < 5; i++) chain(H, W, i, i ? pose.fingers[i - 1] : pose.thumb, i ? pose.spread?.[i - 1] || 0 : 0, B)
  let c = 0; for (let i = 0; i < H.verts.length; i += 5) c += Math.max(0, depth(S, place(H, B, H.verts[i], _o, _t), _u) - 1.2)
  if (core) for (const v of flesh(H)) c += Math.max(0, depth(S, _o.copy(v).applyQuaternion(W.D).add(W.p), _u) + 1.5) * core
  if (M) { const A = armOf(side, pose, M), dir = A.E.clone().sub(A.H).normalize(); for (let s = 0.05; s < 0.26; s += 0.03) c += Math.max(0, depth(S, _o.copy(A.H).addScaledVector(dir, s), _u) + 30 + Math.min(1, (s - 0.05) / 0.06) * 14) * 1.2 } return c
}
/* 从一个手型走到下一个，中途往哪边绕才不穿过枪 */
window.fitarcs = async (id, only = null) => {
  const { CLIPS } = await load('inspect-clips'), { FIT } = await load('inspect-fit'); await setup(id); const C = CLIPS[id], F = FIT[id] ||= {}, I = vm.insp, log = [], U = [0.12, 0.26, 0.4, 0.54, 0.68, 0.82, 0.93], jobs = []
  for (const side of ['l', 'r']) (C[side] || []).forEach((b, i, K) => { const a = K[i - 1]; if (!a || a[1] === b[1] || b[2] || (only && !only.includes(side + '>' + i))) return; jobs.push({ side, i, ts: U.map((u) => a[0] + (b[0] - a[0]) * u) }) })
  const R = record(jobs.flatMap((j) => j.ts)); I.reset(); for (let i = 0; i < 30; i++) vm.update(G, { dx: 0, dy: 0 }, st.camera, 1 / 60, i / 60); I.clip = C; I.id = id; const base = { r: vm.grip, l: vm.support }
  for (const j of jobs) {
    const key = j.side + '>' + j.i, fr = j.ts.map((t) => R.get(t)).filter((r) => !r.spun); if (!fr.length) continue; for (const r of fr) r.S ||= around(id, r.X)
    const cost = (o) => { F[key] = o; let c = 0; for (const r of fr) c += bury(j.side, I.plan(vm, r.M, base, r.t, r.X, null)[j.side].pose, r.S, r.M, j.side === 'r' && C.boltC && 0.5); return c / fr.length + Math.hypot(...o) * 260 }
    const L = j.side === 'l' ? -1 : 1, c0 = [[0.02 * L, -0.01, 0.005], [0.05 * L, -0.035, 0.015], [0.09 * L, -0.02, 0.02], [0.10 * L, 0.03, 0.02], [0.05 * L, 0.05, 0.02], [0.05 * L, -0.09, 0.02], [0, -0.07, 0.03], [0.04 * L, 0, 0.06], [0.13 * L, -0.05, 0.05], [0.07 * L, 0.02, -0.04]]
    let b = null, fb = 1e9; for (const o of c0) { const q = cost(o); if (q < fb) { fb = q; b = o } } const f0 = fb; let s = 0.022; for (let i = 0; i < 45; i++) { const o = b.map((v) => v + gauss() * s), q = Math.hypot(...o) < 0.17 ? cost(o) : 1e9; if (q < fb) { fb = q; b = o } else s = Math.max(0.005, s * 0.96) }
    F[key] = b.map((v) => Math.round(v * 1e3) / 1e3); log.push(`${key} ${Math.round(f0)}→${Math.round(fb)}`)
  }
  return { fit: F, log }
}

/* 整段动作里肘部往哪边摆、肩膀往前送多少：每隔一小会儿试一圈，挑一条既不碰枪、又不来回甩的路线 */
window.fitpoles = async (id) => {
  const { CLIPS } = await load('inspect-clips'), { FIT } = await load('inspect-fit'); await setup(id); const C = CLIPS[id], F = FIT[id] ||= {}, I = vm.insp, out = {}, step = 0.2, ts = []; for (let t = 0.05; t < C.T - 0.05; t += step) ts.push(t); ts.push(C.T - 0.02)
  for (const k of ['lp', 'rp', 'ls', 'rs']) delete F[k]; delete I.fn; I.reset(); const R = record(ts); I.reset(); for (let i = 0; i < 30; i++) vm.update(G, { dx: 0, dy: 0 }, st.camera, 1 / 60, i / 60)
  const rh = limb('r', id + ':rh'); I.clip = C; I.id = id; const base = { r: vm.grip, l: vm.support }, log = []
  for (const side of ['l', 'r']) {
    const AN = []; for (const s of [0, 0.06, 0.12, 0.18, 0.24, 0.30, 0.36]) for (let a = -80; a <= 80; a += 10) AN.push([a, s])
    const b0 = base[side].pole || 0, far = ([a, s]) => Math.abs(a - b0) + s * 80
    const cost = ts.map((t, i) => {
      const r = R.get(t), S = r.S ||= around(id, r.X), pl = I.plan(vm, r.M, base, r.t, r.X, null), ps = pl[side].pose, SS = side === 'l' && pl.r.w < 0.05 ? [...S, rh] : S
      if (r.spun && side === 'r') return AN.map((k) => far(k) * 0.05); if (i === 0 || i === ts.length - 1) return AN.map((k) => far(k) * 5)
      return AN.map((k) => {
        const A = armOf(side, { ...ps, pole: k[0], shrug: k[1] }, r.M), dir = A.E.clone().sub(A.H).normalize(), ang = Math.max(0, V3(...ps.f).angleTo(dir.clone().negate()) * 57.3 - 45); let c = 0
        for (let s = 0.045; s < 0.27; s += 0.022) { const e = depth(SS, _o.copy(A.H).addScaledVector(dir, s), _u) + 31 + Math.min(1, (s - 0.045) / 0.06) * 18; if (e > 0) c += Math.min(56, e) * 2.5 } return c + ang * 0.6 + far(k) * 0.06 + A.over * 400
      })
    })
    let D = cost[0].slice(); const from = []
    for (let i = 1; i < ts.length; i++) { const N = [], P = []; for (let k = 0; k < AN.length; k++) { let b = 1e9, p = 0; for (let q = 0; q < AN.length; q++) { const d = Math.abs(AN[k][0] - AN[q][0]), e = Math.abs(AN[k][1] - AN[q][1]) * 200, v = D[q] + (d * d + e * e) * 0.02 + (d > 40 || e > 25 ? 1e3 : 0); if (v < b) { b = v; p = q } } N.push(b + cost[i][k]); P.push(p) } D = N; from.push(P) }
    let k = D.indexOf(Math.min(...D)); const path = [k]; for (let i = from.length - 1; i >= 0; i--) path.unshift(k = from[i][k]); const left = path.map((k, i) => cost[i][k])
    const line = (c, z) => [[0, z], ...ts.slice(1, -1).map((t, i) => [Math.round(t * 100) / 100, AN[path[i + 1]][c]]), [C.T, z]].filter((r, i, A) => !i || i === A.length - 1 || A[i - 1][1] !== r[1] || A[i + 1][1] !== r[1])
    out[side + 'p'] = line(0, b0); { const q = line(1, 0); if (q.length > 2) out[side + 's'] = q }
    const w = left.indexOf(Math.max(...left)); log.push(`${side}肘 最差 ${Math.round(left[w])} @${ts[w].toFixed(1)} 合计 ${Math.round(left.reduce((a, b) => a + b, 0))}`)
  }
  Object.assign(F, out); return { fit: out, log }
}

/* ---------- 换弹：手抓弹匣、拉机柄的样子，和一路上往哪边绕 ---------- */
/* 照真的换弹放一遍，在 [a, b] 这段（动画自己的时间，1.65 是弹匣到位）里每一步都量一次 */
const swap = (id, empty, a, b, each) => {
  const w = vm.w, T = w.shell ? w.shell.start + w.shell.each : w.reload, s = { ...G, mag: 9, reloadT: 0, low: 0, ads: 0 }, up = (t) => vm.update(s, { dx: 0, dy: 0 }, st.camera, 1 / 30, t); vm.insp.reset(); vm.inspect = 0; vm.tilt = 0; vm.cyc = 9
  for (let i = 0; i < 14; i++) up(i / 30); vm.onReload(empty); s.mag = empty ? 0 : 5; const at = (t) => (w.shell ? t : t < w.reloadCommit ? t * 1.65 / w.reloadCommit : 1.65 + (t - w.reloadCommit) * 0.7 / (w.reload - w.reloadCommit)); let c = 0, n = 0
  for (let t = 1 / 30; t < T; t += 1 / 30) { if (at(t) > b + 0.03) break; s.reloadT = T - t; up(t); if (at(t) < a) continue; const X = {}; for (const k in vm.parts) { const o = vm.parts[k]; o.updateMatrix(); X[k] = o.matrix.clone() } const keep = Object.entries(vm.parts).map(([k, o]) => [o, o.position.clone(), o.quaternion.clone()]); const S = solids(id, X); for (const [o, p, q] of keep) { o.position.copy(p); o.quaternion.copy(q) } c += each(S, vm.gun.matrix.clone(), vm.hold, at(t)); n++ }
  s.reloadT = 0; vm.cues.length = 0; for (let i = 0; i < 4; i++) up(i); return n ? c / n : 0
}
const LANE = [[-0.085, -0.035, 0.02], [-0.03, -0.01, 0.01], [-0.12, -0.02, 0.03], [-0.10, -0.10, 0.03], [-0.04, -0.11, 0.03], [-0.13, 0.04, 0.02], [-0.06, 0.06, 0.05], [-0.16, -0.06, 0]]
window.fitreload = async (id, only = null) => {
  const { HANDS } = await load('inspect-clips'), { FIT } = await load('inspect-fit'); await setup(id); const F = FIT[id] ||= {}, L = vm.L, out = {}, log = [], q = (v, d) => v.map((x) => Math.round(x * d) / d), want = (k) => !only || only.includes(k)
  const pose = (r, on) => { const p = on ? back(r.pose, on) : r.pose; return { p: q(p.p, 1e4), f: q(p.f, 1e3), n: q(p.n, 1e3), fingers: p.fingers, thumb: p.thumb, spread: p.spread, pole: p.pole } }
  const box = L.mag && !L.mag.cyl && !L.brk, put = (k, v) => { F[k] = v; out[k] = v }; for (const k of Object.keys(F)) if (/^load/.test(k) && (!only || only.includes(k))) delete F[k]
  if (box && !F['l:mag'] && want('l:mag')) { const Ms = []; swap(id, false, 1.0, 1.3, (S, M) => { Ms.push(M); return 0 }); const h = HANDS.mag(L), g = grasp('l', { seed: { ...h }, S: solids(id), want: ['mag'], Ms: [Ms[0]], n: 200, reach: [34, 34, 34, 0.6] }); put('l:mag', pose(g)); log.push(`l:mag ${g.from}→${g.cost} 拇${g.thumb} ${g.gap}`) }
  if (box && L.rack && !L.rack.travel && want('l:slap')) { const Ms = []; swap(id, true, 1.95, 2.02, (S, M) => { Ms.push(M); return 0 }); const g = grasp('l', { seed: { ...HANDS.pat(L), p: [L.rack.at[0] - 0.012, L.rack.at[1] - 0.004, L.rack.at[2] + 0.055], f: [0.30, 0.10, -0.95], n: [0.98, 0.02, 0.18] }, S: solids(id), want: ['body'], kind: 'flat', Ms: Ms.slice(0, 1), n: 160, reach: [22, 26, 30, 0.5] }); put('l:slap', pose(g)); log.push(`l:slap ${g.from}→${g.cost} ${g.gap}`) }
  const fix = L.shellAt || L.mag?.cyl
  if (fix && want('load:fix')) {      // 捏着子弹往里推：在原来的样子附近挪一挪
    const [a, b] = L.mag?.cyl ? [0.95, 1.5] : [vm.w.shell.start + vm.w.shell.each * 0.45, 9], cost = (x) => { F['load:fix'] = x; return swap(id, false, a, b, (S, M, h) => bury('l', h.l, S, M)) + Math.hypot(x[0], x[1], x[2]) * 700 + Math.hypot(x[3], x[4], x[5]) * 14 }
    let b0 = [0, 0, 0, 0, 0, 0], fb = cost(b0); const f0 = fb; let s = 1; for (let i = 0; i < 70; i++) { const c = b0.map((v, k) => v + gauss() * (k < 3 ? 0.012 : 0.22) * s), v = cost(c); if (v < fb) { fb = v; b0 = c } else s = Math.max(0.2, s * 0.97) } put('load:fix', q(b0, 1e3)); F['load:fix'] = out['load:fix']; log.push(`load:fix ${Math.round(f0)}→${Math.round(fb)}`)
  }
  // 肘和肩：整段换弹用一个固定的让位，先粗后细
  if (want('load:arm')) {
    const run = (x, y) => { F['load:arm'] = x; F['load:pull'] = y; let l = 0, r = 0; for (const e of y ? [true] : box ? [false, true] : [false]) swap(id, e, y ? 1.66 : 0.2, 9, (S, M, h, at) => { for (const side of y ? ['r'] : ['l', 'r']) { if (!y && e && side === 'r' && L.rack?.right && at > 1.7 && at < 2.3) continue; const A = armOf(side, h[side], M), dir = A.E.clone().sub(A.H).normalize(); let c = 0; for (let s = 0.05; s < 0.27; s += 0.03) c += Math.max(0, depth(S, _o.copy(A.H).addScaledVector(dir, s), _u) + 30 + Math.min(1, (s - 0.05) / 0.06) * 14); const ang = Math.max(0, V3(...h[side].f).angleTo(dir.negate()) * 57.3 - 45) * 0.6; if (side === 'l') l += c + ang; else r += c + ang } return 0 }); return [l, r] }
    const b = [vm.support.pole || 0, 0, vm.grip.pole || 0, 0], z = run(b); let L1 = z[0], R1 = z[1], best = b.slice()
    for (const sh of [0, 0.08, 0.16, 0.24]) for (const a of [-60, -40, -20, 0, 20, 40, 60]) { const [l, r] = run([a, sh, a, sh]), pay = sh * 60 * vm.w.reload; if (l + Math.abs(a - b[0]) * 0.2 + pay < L1) { L1 = l + Math.abs(a - b[0]) * 0.2 + pay; best[0] = a; best[1] = sh } if (r + Math.abs(a - b[2]) * 0.2 + pay < R1) { R1 = r + Math.abs(a - b[2]) * 0.2 + pay; best[2] = a; best[3] = sh } }
    delete F['load:pull']; put('load:arm', best); if (box && L.rack?.right) { let y = null, fy = 1e9; for (const sh of [0, 0.08, 0.16, 0.24, 0.32]) for (let a = -80; a <= 80; a += 20) { const v = run(best, [a, sh])[1] + sh * 40 + Math.abs(a) * 0.1; if (v < fy) { fy = v; y = [a, sh] } } put('load:pull', y); log.push(`load:pull ${y} ${Math.round(fy)}`) } log.push(`load:arm 左${Math.round(z[0])}→${Math.round(L1)} 右${Math.round(z[1])}→${Math.round(R1)}`)
  }
  const E = L.rack, R = E?.right, jobs = box ? [['mag', false, 0.05, 0.36, 'l'], ['away', true, 0.08, 0.80, 'l'], ['fore', false, 1.66, 2.16, 'l'], ...(E ? (R ? [['bolt', true, 1.64, 1.92, 'r'], ['grip', true, 2.0, 2.4, 'r']] : [['rack', true, 1.64, 1.92, 'l'], ['home', true, 2.0, 2.4, 'l']]) : [])] : L.mag?.cyl ? [['mag', false, 0.05, 0.40, 'l'], ['feed', false, 0.68, 1.0, 'l'], ['shut', false, 1.46, 1.66, 'l'], ['fore', false, 1.66, 2.14, 'l']] : []
  for (const [k, e, a, b, side] of jobs) {
    if (!want('load>' + k)) continue; const key = 'load>' + k, cost = (o) => { F[key] = o; return swap(id, e, a, b, (S, M, h) => bury(side, h[side], S, M)) + Math.hypot(...o) * 200 }, sg = side === 'l' ? 1 : -1
    let best = null, fb = 1e9, f0; for (const c of LANE) { const o = [c[0] * sg, c[1], c[2]], v = cost(o); f0 ??= v; if (v < fb) { fb = v; best = o } } let s = 0.03; for (let i = 0; i < 26; i++) { const o = best.map((v) => v + gauss() * s), v = Math.hypot(...o) < 0.2 ? cost(o) : 1e9; if (v < fb) { fb = v; best = o } else s = Math.max(0.006, s * 0.94) }
    put(key, q(best, 1e3)); log.push(`${key} ${Math.round(f0)}→${Math.round(fb)}`)
  }
  return { fit: out, log }
}

/* ---------- 看画面找穿模 ---------- */
const tris = () => window.TRI ||= (() => {
  const out = []; vm.arms.traverse((o) => { if (!o.isSkinnedMesh) return; const g = o.geometry, S = g.attributes.skinIndex, W = g.attributes.skinWeight, n = g.attributes.position.count, nm = o.skeleton.bones.map((b) => b.name.replace(/^Bip01_?/, '').replace(/[_ ]/g, '')), bn = new Array(n), use = [], on = new Int32Array(n).fill(-1)
    for (let i = 0; i < n; i++) { let b = 0, m = -1; for (let k = 0; k < 4; k++) { const w = W.getComponent(i, k); if (w > m) { m = w; b = S.getComponent(i, k) } } bn[i] = nm[b]; if (/Hand|Finger|Forearm/.test(nm[b])) { on[i] = use.length; use.push(i) } }
    const I = g.index, T = []; for (let i = 0; i < I.count; i += 3) { const a = on[I.getX(i)], b = on[I.getX(i + 1)], c = on[I.getX(i + 2)]; if (a >= 0 && b >= 0 && c >= 0) T.push(a, b, c) } out.push({ o, use, T, bn: use.map((i) => bn[i]) }) }); return out })()
let DR = null
window.lookdepth = (W, H) => {
  DR ||= { t: new THREE.WebGLRenderTarget(W, H), m: new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), b: new Uint8Array(W * H * 4) }; DR.m.blending = THREE.NoBlending
  const r = st.r, c = st.vcam, sc = st.view, was = sc.overrideMaterial, hid = []; c.position.copy(st.camera.position); c.quaternion.copy(st.camera.quaternion); c.updateMatrixWorld(); sc.traverse((o) => { if (o.isMesh && o.visible && (/glass/.test(o.name) || o.material?.transparent)) { o.visible = false; hid.push(o) } })
  sc.overrideMaterial = DR.m; r.setRenderTarget(DR.t); r.setClearColor(0xffffff, 1); r.clear(); r.render(sc, c); r.readRenderTargetPixels(DR.t, 0, 0, W, H, DR.b); r.setRenderTarget(null); sc.overrideMaterial = was; for (const o of hid) o.visible = true
  const n = c.near, f = c.far, b = DR.b, u = 256 / 255 ; return (x, y) => { const i = (y * W + x) * 4, d = (b[i] / 255) * (1 / u) * 1 + (b[i + 1] / 255) / (256 * u) + (b[i + 2] / 255) / (65536 * u); const z = Math.min(1, d); return z > 0.99999 ? 1e9 : (n * f) / (f - z * (f - n)) }
}
/* 这一帧画面上，手和枪的交线有多长（像素）、那里陷得多深（毫米） */
window.seen = (id, X) => {
  const W = 960, H = 540, at = lookdepth(W, H), S = around(id, X || {}), c = st.vcam, inv = vm.gun.matrixWorld.clone().invert(), vp = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), q = V3(), w = V3(), res = {}, pt = V3(); vm.root.updateMatrixWorld(true)
  for (const m of tris()) {
    const n = m.use.length, D = new Float32Array(n), P = new Float32Array(n * 3), deep = {}
    for (let i = 0; i < n; i++) { m.o.getVertexPosition(m.use[i], q); q.applyMatrix4(m.o.matrixWorld); P[i * 3] = q.x; P[i * 3 + 1] = q.y; P[i * 3 + 2] = q.z; D[i] = depth(S, w.copy(q).applyMatrix4(inv), _u); const b = m.bn[i]; if (D[i] > (deep[b] ?? 0)) deep[b] = D[i] }
    for (let i = 0; i < m.T.length; i += 3) {
      const a = m.T[i], b = m.T[i + 1], e = m.T[i + 2], hi = Math.max(D[a], D[b], D[e]), lo = Math.min(D[a], D[b], D[e]); if (hi < 0.9 || lo > 0.2) continue
      const cut = []; for (const [x, y] of [[a, b], [b, e], [e, a]]) if ((D[x] > 0.5) !== (D[y] > 0.5)) { const k = (0.5 - D[x]) / (D[y] - D[x]); pt.set(P[x * 3] + (P[y * 3] - P[x * 3]) * k, P[x * 3 + 1] + (P[y * 3 + 1] - P[x * 3 + 1]) * k, P[x * 3 + 2] + (P[y * 3 + 2] - P[x * 3 + 2]) * k); const z = -w.copy(pt).applyMatrix4(c.matrixWorldInverse).z; pt.applyMatrix4(vp); cut.push([(pt.x + 1) * W / 2, (pt.y + 1) * H / 2, z]) }
      if (cut.length < 2) continue; const mx = (cut[0][0] + cut[1][0]) / 2, my = (cut[0][1] + cut[1][1]) / 2, mz = (cut[0][2] + cut[1][2]) / 2; if (mx < 1 || my < 1 || mx > W - 2 || my > H - 2 || mz < 0.02 || at(mx | 0, my | 0) < mz - 0.0035) continue
      const k = m.bn[a], r = res[k] ||= { px: 0, mm: 0, x: 0, y: 0, n: 0 }; r.px += Math.hypot(cut[0][0] - cut[1][0], cut[0][1] - cut[1][1]); r.x += mx; r.y += H - my; r.n++
    }
    for (const k in res) if (deep[k]) res[k].mm = Math.max(res[k].mm, deep[k])
  }
  const o = []; for (const k in res) { const r = res[k]; if (r.mm > 2.2 && r.px > 5) o.push({ k, px: Math.round(r.px), mm: Math.round(r.mm * 10) / 10, x: Math.round(r.x / r.n), y: Math.round(r.y / r.n), s: r.px * Math.min(8, r.mm - 1.5) }) } return o.sort((a, b) => b.s - a.s)
}
window.clips = async (id, fps = 15) => {
  const { CLIPS } = await load('inspect-clips'); await setup(id); const T = CLIPS[id].T, rows = [], I = vm.insp; vm.startInspect(); let t = 0
  const n = Math.round(60 / fps); for (let f = 0; t < T + 0.2; f++) { for (let i = 0; i < n; i++) { vm.update(G, { dx: 0, dy: 0 }, st.camera, 1 / 60, t); t += 1 / 60 } vm.gun.updateMatrixWorld(true); const keep = Object.values(vm.parts).map((p) => [p, p.position.clone(), p.quaternion.clone()]), X = I.on && I.clip ? I.tracks(vm, I.t) : {}, r = seen(id, X); for (const [p, a, b] of keep) { p.position.copy(a); p.quaternion.copy(b) } if (r.length) rows.push([+t.toFixed(2), r]) }
  return rows
}
/* 反过来算：手在镜头里要这样拿着零件（center 是零件中心在镜头里的位置，f、n 是手指、掌心的朝向），零件的轨道该写多少 */
window.partTo = async (id, rows) => {
  const { FIT } = await load('inspect-fit'); await setup(id); const R = record(rows.map((r) => r[0])), I = vm.insp, L = vm.L, J = vm.J, E = 180 / Math.PI, out = []
  const frame = (f, n) => { const z = V3(...f).normalize(), y = V3(...n); y.addScaledVector(z, -y.dot(z)).normalize(); return new THREE.Matrix4().makeBasis(V3().crossVectors(y, z), y, z) }
  I.clip = (await load('inspect-clips')).CLIPS[id]; I.id = id
  for (const [t, part, side, key, at, f, n, d = 0] of rows) {
    const h = I.seed(vm, side, key), M = R.get(t).M, inv = new THREE.Matrix4().extractRotation(M).invert(), rot = inv.multiply(frame(f, n)).multiply(frame(h.f, h.n).invert()), q = new THREE.Quaternion().setFromRotationMatrix(rot), e = new THREE.Euler().setFromQuaternion(q, 'YXZ')
    const c = part === 'rnd' ? V3() : part === 'mag' ? V3(0, L.mag.p[1] * 0.75, L.mag.p[2]) : V3(...J[part].c), ax = part === 'rnd' ? V3() : part === 'mag' ? V3(...L.mag.axis).normalize() : part === 'can' ? V3(0, 0, -1) : V3(...(J[part].axis || [0, 1, 0]))
    const p = V3(...at).applyMatrix4(M.clone().invert()).sub(c).addScaledVector(ax, -d / 100).multiplyScalar(100), k = (x) => Math.round(x * 10) / 10
    out.push(`[${t}, ${part === 'rnd' ? '' : d + ', '}${[p.x, p.y, p.z].map(k).join(', ')}, ${[e.x, e.y, e.z].map((x) => Math.round(x * E)).join(', ')}]`)
  } return out.join('\n')
}
