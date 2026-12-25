/* 角色网格加工：把每个三角形细分成四个并沿法线鼓成圆弧，近看时头盔、手臂和膝盖不再有棱角 */
import * as THREE from 'three'

/* 贴图接缝处同一位置有多个顶点，先把法线合在一起，细分后才不会裂开 */
function smoothNormals(P, N, n) {
  const at = new Map(), of = new Int32Array(n), S = []
  for (let i = 0; i < n; i++) { const k = `${Math.round(P.getX(i) * 8192)},${Math.round(P.getY(i) * 8192)},${Math.round(P.getZ(i) * 8192)}`; let j = at.get(k); if (j === undefined) { j = S.length / 3; at.set(k, j); S.push(0, 0, 0) } of[i] = j; S[j * 3] += N.getX(i); S[j * 3 + 1] += N.getY(i); S[j * 3 + 2] += N.getZ(i) }
  for (let j = 0; j < S.length; j += 3) { const l = Math.hypot(S[j], S[j + 1], S[j + 2]) || 1; S[j] /= l; S[j + 1] /= l; S[j + 2] /= l }
  return { of, S }
}

export function refine(g, k = 0.7) {
  const P = g.attributes.position, N = g.attributes.normal, n = P.count, I = g.index.array, edge = new Map(), pair = [], out = new Uint32Array(I.length * 4), { of, S } = smoothNormals(P, N, n)
  const mid = (a, b) => { const e = a < b ? a * 65536 + b : b * 65536 + a; let m = edge.get(e); if (m === undefined) { m = n + pair.length; edge.set(e, m); pair.push([a, b]) } return m }
  for (let i = 0, o = 0; i < I.length; i += 3) { const a = I[i], b = I[i + 1], c = I[i + 2], x = mid(a, b), y = mid(b, c), z = mid(c, a); out.set([a, x, z, x, b, y, z, y, c, x, y, z], o); o += 12 }
  const r = new THREE.BufferGeometry(), T = n + pair.length, get = (A, i, c) => A.getComponent(i, c)
  for (const name in g.attributes) {
    const A = g.attributes[name], s = A.itemSize
    if (name === 'skinIndex' || name === 'skinWeight') continue
    const D = new Float32Array(T * s)
    for (let i = 0; i < n; i++) for (let c = 0; c < s; c++) D[i * s + c] = get(A, i, c)
    pair.forEach(([a, b], i) => { for (let c = 0; c < s; c++) D[(n + i) * s + c] = (get(A, a, c) + get(A, b, c)) / 2 })
    if (name === 'normal') for (let i = n; i < T; i++) { const l = Math.hypot(D[i * 3], D[i * 3 + 1], D[i * 3 + 2]) || 1; for (let c = 0; c < 3; c++) D[i * 3 + c] /= l }
    if (name === 'position') pair.forEach(([a, b], i) => {
      const m = (n + i) * 3, q = [0, 0, 0]
      for (const v of [a, b]) { const j = of[v] * 3, h = (D[m] - get(P, v, 0)) * S[j] + (D[m + 1] - get(P, v, 1)) * S[j + 1] + (D[m + 2] - get(P, v, 2)) * S[j + 2]; for (let c = 0; c < 3; c++) q[c] -= h * S[j + c] / 2 }
      for (let c = 0; c < 3; c++) D[m + c] += q[c] * k
    })
    r.setAttribute(name, new THREE.BufferAttribute(D, s))
  }
  const J = g.attributes.skinIndex, W = g.attributes.skinWeight
  if (J) {
    const j = new Uint8Array(T * 4), w = new Float32Array(T * 4)
    for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) { j[i * 4 + c] = get(J, i, c); w[i * 4 + c] = get(W, i, c) }
    pair.forEach(([a, b], i) => {
      const m = new Map(); for (const v of [a, b]) for (let c = 0; c < 4; c++) { const x = get(W, v, c); if (x) m.set(get(J, v, c), (m.get(get(J, v, c)) || 0) + x) }
      const l = [...m].sort((x, y) => y[1] - x[1]).slice(0, 4), t = l.reduce((x, y) => x + y[1], 0); l.forEach(([x, y], c) => { j[(n + i) * 4 + c] = x; w[(n + i) * 4 + c] = y / t })
    })
    r.setAttribute('skinIndex', new THREE.BufferAttribute(j, 4)); r.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4))
  }
  r.setIndex(new THREE.BufferAttribute(T > 65535 ? out : new Uint16Array(out), 1))
  return r
}
