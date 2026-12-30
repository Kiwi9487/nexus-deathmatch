/* 枪上还能单独活动的零件：折叠枪托、消音器、两脚架、击锤、退壳杆……
 * 高清枪模里它们和机身是同一块网格，这里按包围盒把三角面分出来（毫米），共用同一份顶点，不多占显存。
 * box：[从哪个部件拆, 左, 下, 前, 右, 上, 后]，三个顶点都落在盒子里的三角面归它；末尾加个 1 表示只要整块都在盒子里的（挨着别的零件时用）。at：转轴。c：拿在手里时绕着转的中心。 */
import * as THREE from 'three'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
export const JOINT = {
  r44: {
    crane: { at: [-0.010, -0.036], axis: [0, -0.008], swing: 95, add: true }, rims: { box: [['mag', -23, -31, 24.9, 23, 14, 28]] }, rod: { box: [['body', -3.6, -16, -112, 3.6, -7, -41]] },
    ham: { box: [['bolt', -99, -99, -99, 99, 99, 999]], at: [0, -0.016, 0.074] },
  },
  s9: { can: { box: [['body', -21, -21, -295, 21, 21, -143]], c: [0, 0, -0.22] }, stock: { box: [['body', -30, -140, 171, 30, 60, 320], ['body', -17, -2, 115, -5, 10, 300], ['body', 5, -2, 115, 17, 10, 300]], slide: true } },
  p9: { can: { box: [['body', -17, -34, -229, 17, 0, -92.5]], c: [0, -0.017, -0.16], stub: [0, -0.017, -0.098, 0.0062, 0.016] } },
  m11: { can: { box: [['body', -18, -18, -217, 18, 18, -119.5]], c: [0, 0, -0.17], stub: [0, 0, -0.123, 0.0062, 0.012] } },
  f7: { stock: { box: [['body', -40, -160, 114, 40, 60, 330]], at: [-0.021, 0, 0.112] } },
  g5: { stock: { box: [['body', -40, -160, 129, 40, 60, 330]], at: [-0.021, 0, 0.124] } },
  s20: { legs: { box: [['body', -30, -60, -471, -7, -20.5, -299], ['body', 7, -60, -471, 30, -20.5, -299]], at: [0, -0.030, -0.306] } },
  x50: { legs: { box: [['body', -30, -70, -535, 30, -36, -336]], at: [0, -0.046, -0.350] } },
  k9: { ham: { at: [0, -0.033, 0.094] } },
  m8: { ham: { box: [['body', -3, -33, 85, 3, -15.5, 105]], at: [0, -0.027, 0.090] } },
  s2: { ham: { box: [['bolt', -18.4, -5, 40, -11, 31, 72]], at: [0, 0.002, 0.052] }, ham2: { box: [['bolt', 11, -5, 40, 18.4, 31, 72]], at: [0, 0.002, 0.052] }, one: { box: [['mag', -23.5, -12, -65, -1.9, 12, -4]], on: 'brk', axis: [0, 0, 1], c: [-0.0125, 0, -0.034] } },
  g12: { one: { box: [['body', -42, -29.5, 4.5, -20, 31.5, 25.6, 1]], axis: [-1, 0, 0], c: [-0.031, 0, 0.0155] } },
}

/* 把一个网格的三角面分成“盒子里”和“剩下的” */
function split(mesh, boxes) {
  const g = mesh.geometry, P = g.attributes.position, I = g.index, n = P.count, tag = new Uint8Array(n), v = V(); mesh.updateMatrix()
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrix).multiplyScalar(1000); for (let b = 0; b < boxes.length; b++) { const q = boxes[b]; if (v.x >= q[0] && v.y >= q[1] && v.z >= q[2] && v.x <= q[3] && v.y <= q[4] && v.z <= q[5]) tag[i] |= 1 << b } }
  if (boxes.some((q) => q[6])) whole(P, I, tag)
  const a = [], r = []; for (let i = 0; i < I.count; i += 3) { const x = I.getX(i), y = I.getX(i + 1), z = I.getX(i + 2); (tag[x] & tag[y] & tag[z] ? a : r).push(x, y, z) }
  const sub = (idx) => { const o = new THREE.BufferGeometry(); for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1)); return o }
  return [sub(a), sub(r), a.length]
}
/* 沿着相连的三角面走，有一个顶点伸到盒子外面的整块都不算 */
function whole(P, I, tag) {
  const at = new Map(), id = new Map(), up = [], bad = [], root = (x) => { while (up[x] !== x) x = up[x] = up[up[x]]; return x }
  const node = (i) => { let k = id.get(i); if (k === undefined) { const s = `${P.getX(i).toFixed(5)},${P.getY(i).toFixed(5)},${P.getZ(i).toFixed(5)}`; k = at.get(s); if (k === undefined) { k = up.length; up.push(k); bad.push(false); at.set(s, k) } id.set(i, k) } return k }
  for (let i = 0; i < I.count; i += 3) { const t = [I.getX(i), I.getX(i + 1), I.getX(i + 2)]; if (!(tag[t[0]] || tag[t[1]] || tag[t[2]])) continue; const [x, y, z] = t.map((v) => root(node(v))), no = bad[x] || bad[y] || bad[z] || !(tag[t[0]] && tag[t[1]] && tag[t[2]]); up[y] = x; up[root(z)] = x; bad[root(x)] = no }
  for (const [i, k] of id) if (bad[root(k)]) tag[i] = 0
}
/* 在换好材质的部件上动手；parts 里多出 can、stock、legs、ham…… */
export function dismantle(id, m, steel, brass) {
  const J = JOINT[id]; if (!J) return
  for (const name in J) {
    const j = J[name]; if (!j.box) continue
    const out = new THREE.Group(), by = {}; for (const [p, ...b] of j.box) (by[p] ||= []).push(b)
    for (const p in by) { const pv = m.parts[p]; for (const c of pv ? [...pv.children] : []) { if (!c.isMesh || !c.geometry.index) continue; const [a, r, n] = split(c, by[p]); if (!n) continue; const o = c.clone(); o.geometry = a; o.frustumCulled = false; out.add(o); c.geometry = r } }
    m.parts[name] = out; m.group.add(out)
    if (j.stub) { const [x, y, z, r, l] = j.stub, s = thread(steel, r, l); s.position.set(x, y, z); m.parts.body.add(s) }
  }
  if (J.crane) {      // 转轮推出来以后看得到的摇臂、退壳杆和弹壳
    const [ax, ay] = J.crane.axis, [px, py] = J.crane.at, arm = new THREE.Mesh(new THREE.BoxGeometry(0.009, Math.hypot(ax - px, ay - py) + 0.008, 0.007), steel); arm.position.set((ax + px) / 2, (ay + py) / 2, -0.0305); arm.rotation.z = Math.atan2(-(ax - px), ay - py); arm.frustumCulled = false; m.parts.arm = new THREE.Group(); m.parts.arm.add(arm); m.group.add(m.parts.arm)
    const g = new THREE.CylinderGeometry(0.0055, 0.0055, 0.040, 14).rotateX(Math.PI / 2); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, s = new THREE.Mesh(g, brass); s.position.set(ax + Math.cos(a) * 0.0137, ay + Math.sin(a) * 0.0137, 0.0045); s.frustumCulled = false; m.parts.rims.add(s) }
    const star = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.0014, 6).rotateX(Math.PI / 2), steel); star.position.set(ax, ay, 0.0252); star.frustumCulled = false; m.parts.rims.add(star)
  }
}
/* 枪口露出来的一小截螺纹 */
function thread(mat, r, l) {
  const p = [], n = Math.round(l / 0.0011); p.push(new THREE.Vector2(r * 0.62, l / 2)); for (let i = 0; i <= n; i++) { const y = l / 2 - i * l / n; p.push(new THREE.Vector2(i % 2 ? r : r * 0.9, y)) } p.push(new THREE.Vector2(r * 0.62, -l / 2))
  const m = new THREE.Mesh(new THREE.LatheGeometry(p, 24).rotateX(-Math.PI / 2), mat); m.frustumCulled = false; return m
}

/* 拿在手里端详的子弹：0 步枪弹、1 手枪弹、2 霰弹、3 大口径。弹尖朝 -Z，中心在原点 */
export function cartridge(kind, brass, copper, red) {
  const o = new THREE.Group(), lathe = (pts, mat) => { const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r / 1000, -z / 1000)), 28).rotateX(Math.PI / 2).scale(1, 1, 1), mat); m.frustumCulled = false; o.add(m) }
  const rifle = (k, L, r, neck, sh) => { lathe([[0, L / 2], [r * 0.45, L / 2], [r * 0.45, L / 2 - 0.3], [r * 0.5, L / 2], [r * 0.98, L / 2], [r, L / 2 - 0.4], [r, L / 2 - 1.2], [r * 0.86, L / 2 - 1.8], [r * 0.86, L / 2 - 2.6], [r, L / 2 - 3.4], [r * 0.95, L / 2 - sh], [neck * 1.08, L / 2 - sh - r * 0.9], [neck * 1.06, L / 2 - sh - r * 2.1], [neck * 0.9, L / 2 - sh - r * 2.1]], brass); const b = L / 2 - sh - r * 2.1, h = b + L / 2; lathe([[neck, b + 0.5], [neck, b - h * 0.25], [neck * 0.86, b - h * 0.55], [neck * 0.55, b - h * 0.82], [neck * 0.2, b - h * 0.97], [0, b - h]], copper) }
  if (kind === 0) rifle(0, 57, 4.8, 2.9, 36); else if (kind === 3) rifle(3, 138, 10.2, 6.6, 78)
  else if (kind === 1) { lathe([[0, 14.8], [2, 14.8], [2.1, 14.4], [2.3, 14.8], [4.8, 14.8], [4.95, 14.3], [4.95, 13.6], [4.4, 13], [4.4, 12.4], [4.95, 11.6], [4.85, -4.2], [4.5, -4.2]], brass); lathe([[4.55, -3.8], [4.5, -7], [3.7, -10.5], [2.2, -13.6], [0.9, -14.7], [0, -14.8]], copper) }
  else { lathe([[0, 31], [2.6, 31], [2.8, 30.5], [3, 31], [10.9, 31], [11.1, 30.4], [11.1, 29.6], [10.3, 29], [10.3, 17], [10, 16.6]], brass); lathe([[10.05, 17], [10.1, -28], [9.6, -30], [8.4, -30.8], [7.4, -29.6], [4, -29.2], [0, -28.8]], red) }
  return o
}
