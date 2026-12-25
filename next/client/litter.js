/* 地上的落叶、纸屑和碎石：被风吹到墙脚和角落里成堆，空地上零星几片。贴图现画，位置由碰撞盒算出，每次都一样 */
import * as THREE from 'three'
import { createWorld } from '../core/world.js'
import { IRR_SCALE, patch } from './shading.js'

// 每张地图：片数、[落叶, 纸屑, 碎石] 的比例
const MIX = { yard: [1500, 0.5, 0.2, 0.3], oldtown: [4500, 0.72, 0.13, 0.15], harbor: [4000, 0.18, 0.32, 0.5] }
const N = 4, S = 128

function atlas(rnd) {
  const c = document.createElement('canvas'); c.width = c.height = N * S; const g = c.getContext('2d'), R = (a, b) => a + (b - a) * rnd()
  for (let i = 0; i < N * N; i++) {
    g.save(); g.translate((i % N + 0.5) * S, ((i / N | 0) + 0.5) * S)
    if (i < 8) {                                                        // 叶子：前四种椭圆带锯齿，后四种掌状
      const h = R(18, 44), l = R(26, 42), pts = [], n = 60; g.fillStyle = `hsl(${h} ${R(38, 62)}% ${l}%)`
      for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2; let r = i < 4 ? 52 / Math.hypot(Math.cos(a) / (0.42 + i * 0.05), Math.sin(a)) * (1 + 0.04 * (k % 2)) : 30 + 24 * Math.abs(Math.cos(a * 2.5 + 0.785)) ** 0.7 + (k % 2) * 3; r *= 1 - 0.1 * rnd(); pts.push([Math.cos(a) * r, Math.sin(a) * r]) }
      g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.clip()
      for (let k = 0; k < 60; k++) { g.fillStyle = `hsla(${h + R(-14, 10)} 45% ${l + R(-16, 14)}% / .28)`; g.beginPath(); g.arc(R(-50, 50), R(-55, 55), R(3, 14), 0, 7); g.fill() }
      g.strokeStyle = `hsla(${h} 30% ${l + 18}% / .8)`; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 56); g.lineTo(0, -50); g.stroke(); g.lineWidth = 1
      for (let k = -4; k < 5; k++) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0, k * 11 + 8); g.lineTo(s * 34, k * 11 - 14); g.stroke() }
    } else if (i < 12) {                                                // 纸：撕过的边、折痕、印着字
      const w = i === 11 ? 18 : R(38, 50), t = i === 10 ? '#a88a62' : `hsl(${R(35, 48)} ${R(8, 22)}% ${R(70, 82)}%)`; g.fillStyle = t; g.beginPath()
      for (let k = 0; k < 40; k++) { const u = k / 10, e = u | 0, f = u - e, j = R(-2.5, 2.5), p = [[-w + 2 * w * f, -52 + j], [w + j, -52 + 104 * f], [w - 2 * w * f, 52 + j], [-w + j, 52 - 104 * f]][e]; k ? g.lineTo(...p) : g.moveTo(...p) }
      g.closePath(); g.fill(); g.clip(); g.fillStyle = 'rgba(40,38,36,.5)'; if (i !== 10) for (let y = -42; y < 44; y += 7) if (rnd() < 0.85) g.fillRect(-w + 6, y, (2 * w - 12) * R(0.5, 1), 2)
      for (let k = 0; k < 5; k++) { g.strokeStyle = k % 2 ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.22)'; g.lineWidth = R(1, 4); g.beginPath(); g.moveTo(-60, R(-60, 60)); g.lineTo(60, R(-60, 60)); g.stroke() }
      for (let k = 0; k < 9; k++) { g.fillStyle = 'rgba(90,70,45,.16)'; g.beginPath(); g.arc(R(-45, 45), R(-50, 50), R(6, 22), 0, 7); g.fill() }
    } else for (let k = 0; k < 16; k++) {                               // 一小撮碎石
      const x = R(-1, 1) * 46, y = R(-1, 1) * 46, r = R(2.5, 9) * (1 - Math.hypot(x, y) / 90), l = R(30, 58); g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.ellipse(x + 2, y + 2, r, r * 0.8, 0, 0, 7); g.fill()
      g.fillStyle = `hsl(${R(24, 40)} 10% ${l}%)`; g.beginPath(); for (let q = 0; q < 7; q++) { const a = q / 7 * 6.28, d = r * R(0.75, 1.1); g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8) } g.closePath(); g.fill()
    }
    g.restore()
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t
}

export function litter(id, layout, q, probes) {
  let seed = 4321; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), R = (a, b) => a + (b - a) * rnd(), nrm = () => (rnd() + rnd() + rnd() - 1.5) * 1.4
  const w = createWorld(layout), [W, D] = layout.size, [count, leaf, paper] = MIX[id], group = new THREE.Group(), cells = new Map(), top = layout.spawnY || 1.2
  const spot = (x, z) => { if (Math.abs(x) > W / 2 - 0.3 || Math.abs(z) > D / 2 - 0.3) return null; const y = w.groundAt(x, z, top); return y > -0.5 && y < top && !w.blocked(x, z, y + 0.04, y + 0.5, 0.07) ? y : null }
  const put = (x, z, y, pile) => {
    // 四周高低不平（台阶边、路缘）的地方不放，免得悬空
    for (const [a, b] of [[0.09, 0], [-0.09, 0], [0, 0.09], [0, -0.09]]) if (Math.abs(w.groundAt(x + a, z + b, top) - y) > 0.02) return
    const r = rnd(), k = r < leaf ? 0 : r < leaf + paper ? 1 : 2, tile = k === 0 ? R(0, 8) | 0 : k === 1 ? R(8, 12) | 0 : R(12, 16) | 0, s = k === 0 ? R(0.04, 0.075) : k === 1 ? R(0.05, 0.13) : R(0.06, 0.13)
    const key = Math.floor(x / 16) + ',' + Math.floor(z / 16); if (!cells.has(key)) cells.set(key, { p: [], n: [], u: [], i: [], f: [] }); const c = cells.get(key), base = c.p.length / 3, a = R(0, 6.28), ca = Math.cos(a), sa = Math.sin(a)
    const curl = k === 2 ? 0 : R(0.05, k ? 0.3 : 0.55) * (rnd() < 0.3 ? -0.4 : 1), tx = k === 2 ? 0 : R(-0.12, 0.12), lift = 0.006 + (pile && k < 2 ? R(0, 0.02) : 0) + Math.max(0, -curl) * s; probes.sample(x, z, V, y + 0.1); E.copy(V[2]).multiplyScalar(0.7); for (const j of [0, 1, 4, 5]) E.addScaledVector(V[j], 0.08)
    const e = E.toArray().map((v) => Math.sqrt(Math.min(1, v / IRR_SCALE)))
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const u = i - 1, v = j - 1, px = u * s, pz = v * s, h = lift + (curl * u * u + tx * u + Math.abs(tx)) * s, nx = -(2 * curl * u + tx), l = Math.hypot(nx, 1)
      c.p.push(x + px * ca - pz * sa, y + h, z + px * sa + pz * ca); c.n.push(nx / l * ca, 1 / l, nx / l * sa); c.u.push((tile % N + (i + 0.04) / 2.08) / N, 1 - ((tile / N | 0) + (j + 0.04) / 2.08) / N); c.f.push(...e)
      if (i < 2 && j < 2) { const o = base + j * 3 + i; c.i.push(o, o + 3, o + 1, o + 1, o + 3, o + 4) }
    }
  }
  const V = Array.from({ length: 6 }, () => new THREE.Vector3()), E = new THREE.Vector3()
  for (let n = 0, tries = 0; n < count && tries < count * 14; tries++) {
    const x = R(-W / 2, W / 2), z = R(-D / 2, D / 2), y = spot(x, z); if (y === null) continue
    if (w.blocked(x, z, y + 0.1, y + 0.5, 0.45)) { const m = R(5, 26) | 0, sp = R(0.18, 0.5); for (let i = 0; i < m; i++, n++) { const a = x + nrm() * sp, b = z + nrm() * sp, h = spot(a, b); if (h !== null) put(a, b, h, true) } } else if (rnd() < 0.22) { put(x, z, y, false); n++ }
  }
  const mat = patch(new THREE.MeshStandardMaterial({ map: atlas(rnd), roughness: 0.9, alphaTest: 0.45, side: THREE.DoubleSide }), 'vertex', { taps: Math.min(q.taps, 5), spec: 1.0 })
  for (const c of cells.values()) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(c.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(c.u, 2)); g.setAttribute('irr', new THREE.Float32BufferAttribute(c.f, 3)); g.setIndex(c.i)
    const m = new THREE.Mesh(g, mat); m.name = 'litter'; group.add(m)
  }
  return group
}
