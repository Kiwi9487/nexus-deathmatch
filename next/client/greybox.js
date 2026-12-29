/* 白方块地图的画面：网格由 core/maps/blockmesh.js 现场生成，光照读 greybox.mjs 烘好的 irr.bin。
 * 贴图也是现场画的：雪有起伏，墙和地有一米一格的浅线，方便估距离。 */
import * as THREE from 'three'
import { LOOKS, mesh } from '../core/maps/blockmesh.js'
import { patch } from './shading.js'

const S = 512, M = 4                                                     // 一张贴图 512 像素，盖 4 米
function field(seed, oct) {                                             // 首尾相接的噪声
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, o = new Float32Array(S * S)
  for (let k = 0, n = oct[0], a = 1; k < oct[1]; k++, n *= 2, a *= 0.5) {
    const g = Float32Array.from({ length: n * n }, rnd)
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S * n, v = y / S * n, i = Math.floor(u), j = Math.floor(v), f = (t) => t * t * (3 - 2 * t), p = f(u - i), q = f(v - j), at = (a, b) => g[(b % n) * n + a % n]; o[y * S + x] += a * ((at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q - 0.5) }
  }
  return o
}
function tex(data, srgb, aniso) { const t = new THREE.DataTexture(data, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t }
/* kind：0 雪和岩石（只有起伏），1 米格，0.5 半米格 */
function skin(kind, seed, aniso) {
  const h = field(seed, kind ? [8, 5] : [4, 7]), c = new Uint8Array(S * S * 4), n = new Uint8Array(S * S * 4), line = new Float32Array(S * S), px = S / M
  if (kind) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const g = px * kind, e = Math.min(x % g, g - x % g, y % g, g - y % g); line[y * S + x] = Math.max(0, 1 - e / 1.6) }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, q = i * 4, v = 236 + h[i] * (kind ? 26 : 22) - line[i] * 58; c[q] = c[q + 1] = c[q + 2] = Math.max(0, Math.min(255, v)); c[q + 3] = 255
    const H = (a, b) => { const j = ((b + S) % S) * S + (a + S) % S; return h[j] * (kind ? 0.35 : 2.6) - line[j] * 0.5 }, dx = H(x - 1, y) - H(x + 1, y), dy = H(x, y - 1) - H(x, y + 1), l = Math.hypot(dx, dy, 1); n[q] = (dx / l * 0.5 + 0.5) * 255; n[q + 1] = (dy / l * 0.5 + 0.5) * 255; n[q + 2] = (1 / l * 0.5 + 0.5) * 255; n[q + 3] = 255
  }
  return [tex(c, true, aniso), tex(n, false, aniso)]
}

/* 包点的地面标记：一圈虚线框，中间一个大字母 */
function sign(letter) {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.strokeStyle = g.fillStyle = '#ffb35c'
  g.lineWidth = 20; g.beginPath(); g.arc(256, 256, 226, 0, 7); g.stroke(); g.font = '700 330px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; const m = g.measureText(letter); g.fillText(letter, 256, 256 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t
}
function marks(layout, q, probes) {
  const [sx, sz] = layout.size, g = new THREE.Group(), out = Array.from({ length: 6 }, () => new THREE.Vector3()), made = []
  const plane = (x0, y0, x1, y1, map) => {
    const w = x1 - x0, h = y1 - y0, geo = new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), x = (x0 + x1) / 2, y = (y0 + y1) / 2, z = layout.floorAt(x, y); probes.sample(x - sx / 2, sz / 2 - y, out, z)
    const n = geo.attributes.position.count, irr = new Float32Array(n * 3); for (let i = 0; i < n; i++) irr.set(out[2].toArray().map((v) => Math.sqrt(v / 3)), i * 3); geo.setAttribute('irr', new THREE.BufferAttribute(irr, 3))
    const m = patch(new THREE.MeshStandardMaterial({ color: 0xff9a45, map, roughness: 0.8, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), 'vertex', { taps: q.taps })
    const o = new THREE.Mesh(geo, m); o.position.set(x, z + 0.006, -y); o.userData.noCast = true; o.renderOrder = 1; g.add(o); made.push(o)
  }
  for (const [k, [x0, y0, x1, y1]] of Object.entries(layout.sites)) {
    const cut = 1.4, [cx, cy] = layout.mark?.[k] || [(x0 + x1) / 2, (y0 + y1) / 2]; plane(cx - 1.7, cy - 1.7, cx + 1.7, cy + 1.7, sign(k))
    for (const [a, b, along] of [[y0, x0, 1], [y1, x0, 1], [x0, y0, 0], [x1, y0, 0]]) { const end = along ? x1 : y1, n = Math.round((end - b) / cut / 2); for (let i = 0; i < n; i++) { const s = b + (end - b) * (i + 0.25) / n, e = b + (end - b) * (i + 0.75) / n; if (along) plane(s, a - 0.05, e, a + 0.05); else plane(a - 0.05, s, a + 0.05, e) } }
  }
  return g
}

export async function loadGrey(id, layout, q, probes, onProgress, { get, texture, envTexture, buildSky, tiles }) {
  const dir = `map/${id}/`, [sx, sz] = layout.size; let done = 0; const step = (p) => p.then((v) => { onProgress(++done / 6); return v })
  const [irr, bytes, sky, env] = await Promise.all([step(get(dir + 'irr.bin', 'arrayBuffer')), step(get(dir + 'probes.bin', 'arrayBuffer')), step(texture(`${dir}sky.${q.tex}.webp`, { mip: false })), step(get(dir + 'env.webp', 'blob').then(envTexture))])
  sky.wrapT = THREE.ClampToEdgeWrapping; probes.set(new Uint8Array(bytes), layout.size, layout.spawnY)
  const group = new THREE.Group(), dome = buildSky(sky, layout.view, q.post), E = new Uint8Array(irr), skins = [skin(0, 5, q.aniso), skin(1, 9, q.aniso), skin(0.5, 13, q.aniso)], mats = {}; onProgress(5 / 6)
  group.position.set(-sx / 2, 0, sz / 2); let at = 0
  for (const g of mesh(layout)) {
    const n = g.p.length / 3, P = new Float32Array(n * 3), N = new Float32Array(n * 3), L = LOOKS[g.look], geo = new THREE.BufferGeometry()
    for (let i = 0; i < n * 3; i += 3) { P[i] = g.p[i]; P[i + 1] = g.p[i + 2]; P[i + 2] = -g.p[i + 1]; N[i] = g.n[i]; N[i + 1] = g.n[i + 2]; N[i + 2] = -g.n[i + 1] }
    const U = g.uv.map((v) => v / M); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(U, 2)); geo.setAttribute('irr', new THREE.BufferAttribute(E.slice(at * 3, (at + n) * 3), 3, true)); geo.setIndex(new THREE.BufferAttribute(g.i, 1)); at += n
    const soft = g.look === 'snow' || g.look === 'rock', [map, normalMap] = skins[soft ? 0 : L.tile < 1 ? 2 : 1]
    const m = mats[g.look] = L.glow ? new THREE.MeshBasicMaterial({ color: new THREE.Color(...L.glow).multiplyScalar(7) }) : patch(new THREE.MeshStandardMaterial({ name: g.look, color: new THREE.Color(...L.c), roughness: L.r, metalness: 0, map, normalMap, normalScale: new THREE.Vector2(soft ? 0.9 : 0.6, soft ? 0.9 : 0.6), envMapIntensity: soft ? 0.25 : 0.6 }), 'vertex', { taps: q.taps, gore: true })
    m.userData.plain = true
    for (const part of tiles(geo, group.matrixWorld)) { const o = new THREE.Mesh(part, m); o.name = g.look; o.matrixAutoUpdate = false; if (L.glow) o.userData.noCast = true; group.add(o) }
  }
  group.add(marks(layout, q, probes)); group.updateMatrixWorld(true)
  const free = () => { group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose() } }); for (const [a, b] of skins) { a.dispose(); b.dispose() } dome.geometry.dispose(); dome.material.dispose(); sky.dispose(); sky.image?.close?.() }
  onProgress(1); return { map: group, sky: dome, env, view: layout.view, size: layout.size, free, textures: [sky] }
}
