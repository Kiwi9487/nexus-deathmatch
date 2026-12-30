/* 远景：玩家走不到的街区、山、对岸、船。远处的楼和地形、树按方位切成八块，看不到的整块跳过；另有一份会往场地里投影的近景。
 * 所有面共用一个贴图数组（图层号存在顶点颜色的 alpha 里），光照离线烘好：天光和反弹光一张，阳光照到多少一张。
 * 几何和贴图怎么来的见 next/tools/art/vistakit.py、vistatex.py，图层顺序和 vistatex.py 的 LAYERS 一致。 */
import * as THREE from 'three'
import { IRR_SCALE, U, noise } from './shading.js'

const COLS = 6
const L = ['brick', 'stuccoA', 'stuccoB', 'stuccoC', 'office', 'tower', 'flats', 'panel', 'shed', 'box', 'flatroof', 'clay', 'concrete', 'steel', 'quay', 'riprap', 'scrub', 'cliff', 'stone', 'broad', 'cypress', 'umbrella', 'fir', 'canopy', 'hull', 'deckhouse', 'shop', 'slate', 'bush', 'field']
const SIZE = { broad: [7, 7], cypress: [3, 9], umbrella: [13, 7.5], fir: [7, 14], bush: [5, 3] }      // 树的宽和高（米）
const id = (n) => L.indexOf(n) + '.0'
/* 每张图的空气：k 远处发白的快慢，far 融进天边的距离 */
const AIR = { harbor: [0.72, 1600], oldtown: [0.58, 2000], yard: [0.9, 1500] }
export const hasVista = (map) => map in AIR

/* 拼在一起的小图拆成贴图数组，每层能各自无缝重复 */
let arrays
async function sheet(blob, srgb, aniso) {
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), S = bmp.width / COLS, n = L.length, c = document.createElement('canvas'); c.width = c.height = S
  const g = c.getContext('2d', { willReadFrequently: true }), d = new Uint8Array(S * S * 4 * n)
  for (let i = 0; i < n; i++) { g.setTransform(1, 0, 0, -1, 0, S); g.drawImage(bmp, i % COLS * S, Math.floor(i / COLS) * S, S, S, 0, 0, S, S); d.set(g.getImageData(0, 0, S, S).data, S * S * 4 * i) }
  bmp.close?.(); const t = new THREE.DataArrayTexture(d, S, S, n); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true
  t.onUpdate = () => { t.onUpdate = null; t.image.data = null }      // 传进显存后释放内存里的那份
  return t
}

const VERT = (tree) => `
varying vec3 vP, vN; varying vec2 vU, vL; varying vec4 vC; attribute vec4 color; attribute vec2 uv1;
void main(){
  vec4 p = modelMatrix * vec4(position, 1.0); vU = uv; vL = uv1; vC = color; vN = normalize(mat3(modelMatrix) * normal);
  ${tree ? `float k = floor(color.a * 255.0 + 0.5); vec2 z = ${Object.entries(SIZE).map(([n, [w, h]]) => `k == ${id(n)} ? vec2(${w.toFixed(1)}, ${h.toFixed(1)}) : `).join('')}vec2(1.0); z *= uv1.x * 4.0;
  vec3 to = p.xyz - cameraPosition, r = normalize(vec3(-to.z, 0.0, to.x)); p.xyz += r * (uv.x - 0.5) * z.x + vec3(0.0, uv.y * z.y, 0.0); vN = -normalize(vec3(to.x, 0.0, to.z)); if (uv1.y > 0.5) vU.x = 1.0 - uv.x;` : ''}
  vP = p.xyz; gl_Position = projectionMatrix * viewMatrix * p;
}`
const FRAG = (SKY, tree, air) => `
varying vec3 vP, vN; varying vec2 vU, vL; varying vec4 vC;
uniform highp sampler2DArray tC, tN; uniform sampler2D tL, tS, nxNoise; uniform vec4 nxFog; uniform float nxAmb, nxLit; ${SKY}
#include <common>
float hs(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
void main(){
  float k = floor(vC.a * 255.0 + 0.5); vec3 v = vP - cameraPosition; float dist = length(v); v /= dist;
  vec4 c4 = texture(tC, vec3(vU, k)); vec3 q = texture(tN, vec3(vU, k)).xyz, N = normalize(vN); float m = q.z, A = 1.0;
  vec3 up = nxSky(vec3(0.0, 1.0, 0.0), 0.0), T = abs(N.y) > 0.995 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), N)), B = cross(N, T), c = c4.rgb, S = sunC.rgb * sunC.w * 0.3183;
  ${tree ? `
  float px = length(fwidth(vU)) * 256.0; A = smoothstep(0.5 - 0.5 * min(px, 1.0) - 0.1, 0.5 + 0.1, m * (1.0 + min(px, 3.0) * 0.18)); if (A < 0.05) discard;
  vec2 e = q.xy * 2.0 - 1.0; if (vL.y > 0.5) e.x = -e.x; vec3 n = normalize(T * (e.x + (vL.y > 0.5 ? 1.0 - vU.x - 0.5 : vU.x - 0.5) * 0.9) + B * (e.y * 0.8 + 0.25 + (vU.y - 0.4) * 0.7) + N * 0.75);
  c *= vC.rgb / 0.8; float w = dot(n, sun), th = pow(max(dot(v, sun), 0.0), 4.0), low = 0.45 + 0.55 * smoothstep(0.0, 0.7, vU.y);
  vec3 o = c * (up * nxAmb * (0.55 + 0.45 * n.y) * 1.5 * low + S * (clamp((w + 0.25) / 1.25, 0.0, 1.0) * 0.85 + th * 0.55 * vec3(1.0, 1.15, 0.5)) * low);
  ` : `
  float ti = clamp(1.0 - abs(m - 0.5) * 2.0, 0.0, 1.0), gl = smoothstep(0.62, 0.95, m), wallK = 1.0 - abs(N.y); vec3 n = normalize(T * (q.x * 2.0 - 1.0) + B * (q.y * 2.0 - 1.0) + N * sqrt(max(0.05, 1.0 - dot(q.xy * 2.0 - 1.0, q.xy * 2.0 - 1.0))));
  if (k == ${id('scrub')}) {      // 山坡：缓处是草和灌木，成片的树林，陡处露出岩石；三种按坡度和噪声混合
    vec2 z = vP.xz; float n1 = texture2D(nxNoise, z * 0.0062).r, n2 = texture2D(nxNoise, z * 0.031 + 0.3).g, n3 = texture2D(nxNoise, z * 0.0017 + 0.7).r, urb = 1.0 - smoothstep(0.45, 0.95, vC.r), rock = 1.0 - smoothstep(0.66, 0.80, N.y + (n2 - 0.5) * 0.22), wood = smoothstep(0.40, 0.62, n1 * 0.55 + n2 * 0.25 + n3 * 0.2 + (vC.g - 0.9) * 0.5) * (1.0 - rock) * (1.0 - 0.8 * urb);
    vec3 f = texture(tC, vec3(z / 60.0, ${id('field')})).rgb, w = texture(tC, vec3(z / 34.0, ${id('canopy')})).rgb, wn = texture(tN, vec3(z / 34.0, ${id('canopy')})).xyz * 2.0 - 1.0; vec2 cu = abs(N.x) > abs(N.z) ? vP.zy : vP.xy; vec3 r = texture(tC, vec3(cu / 26.0, ${id('cliff')})).rgb, rn = texture(tN, vec3(cu / 26.0, ${id('cliff')})).xyz * 2.0 - 1.0;
    c = mix(mix(c, f, smoothstep(0.35, 0.65, n2)), texture(tC, vec3(z / 11.0, ${id('quay')})).rgb * vec3(1.5, 1.42, 1.3), urb * smoothstep(0.25, 0.5, n2 + n1 * 0.4)); c = mix(c, w * vec3(0.92, 0.95, 0.85), wood); c = mix(c, r * vec3(1.05, 1.0, 0.92), rock) * vec3(1.0, vC.gb) * (0.75 + 0.5 * n3);
    n = normalize(N + vec3(wn.x, 0.0, -wn.y) * 0.75 * wood + (T * rn.x + B * rn.y) * 0.8 * rock); ti = 0.0; gl = 0.0;
  }
  c *= mix(vec3(1.0), vC.rgb, ti);
  { vec2 z = abs(N.y) > 0.6 ? vP.xz : vec2(dot(vP, T), vP.y); float a = texture2D(nxNoise, z * 0.021).r, b = texture2D(nxNoise, vec2(z.x * 0.31, z.y * 0.021)).g, d = texture2D(nxNoise, z * 0.13 + 0.4).r;      // 大片深浅不匀，墙面有雨水冲的竖痕
    c *= 1.0 + (a * 0.6 + d * 0.4 - 0.5) * 0.34 * (1.0 - gl); c *= 1.0 - 0.34 * smoothstep(0.52, 0.9, b * 0.7 + a * 0.3) * wallK * (1.0 - gl); }
  vec3 E = texture2D(tL, vL).rgb; E *= E * ${IRR_SCALE.toFixed(1)} * nxAmb * 1.2; float gn = max(dot(N, sun), 0.0), s = texture2D(tS, vL).r / max(gn, 0.12);
  E *= clamp(1.0 + dot(n - N, vec3(0.0, 0.55, 0.0) + N * 0.9), 0.4, 1.5); float nl = max(dot(n, sun), 0.0) * min(s, 1.0) * smoothstep(0.0, 0.06, gn);
  vec3 o = c * (E + S * nl), r = reflect(v, n); float nv = max(dot(-v, n), 0.0), f5 = pow(1.0 - nv, 5.0), oc = clamp(dot(E, vec3(0.5)) / max(dot(up, vec3(0.5)) * nxAmb, 0.05), 0.0, 1.0);
  o += c * S * pow(max(dot(normalize(sun - v), n), 0.0), 40.0) * 1.2 * min(s, 1.0) * step(0.001, gn) * (k == ${id('hull')} || k == ${id('steel')} || k == ${id('box')} || k == ${id('deckhouse')} ? 1.0 : 0.15);
  if (gl > 0.0) {      // 玻璃：每块略有倾斜，映着天；有几间亮着灯
    vec3 cell = vec3(floor(vU * vec2(4.0, 3.0)), floor(dot(floor(vP.xz / 23.0), vec2(1.0, 17.0)))); vec3 g = normalize(N + T * (hs(cell) - 0.5) * 0.05 + B * (hs(cell + 3.1) - 0.5) * 0.05), rr = reflect(v, g); float fr = 0.06 + 0.94 * pow(1.0 - max(dot(-v, g), 0.0), 5.0);
    vec3 sk = rr.y > 0.0 ? nxSky(normalize(rr), 0.0) : mix(nxSky(normalize(vec3(rr.x, 0.03, rr.z)), 0.0), up * 0.12, (1.0 - smoothstep(-0.12, 0.0, rr.y))); sk = min(sk, vec3(6.0)) * (0.35 + 0.65 * oc) + S * 30.0 * smoothstep(0.9975, 0.9996, dot(rr, sun)) * min(s, 1.0);
    vec3 room = vec3(0.012, 0.014, 0.017) + E * 0.018 + step(hs(cell + 7.7), nxLit * mix(0.45, 0.8, smoothstep(0.1, 0.4, nxLit))) * vec3(1.0, 0.60, 0.27) * (0.55 + 0.6 * hs(cell + 1.3)) * smoothstep(-0.12, 0.4, nxLit); o = mix(o, room * (1.0 - fr) + sk * fr * 1.15, gl);
  } else o += nxSky(normalize(vec3(r.x, abs(r.y) + 0.12, r.z)), 0.0) * f5 * 0.22 * oc;
  `}
  // 空气透视：先蒙上一层本地的空气色，再慢慢融进它身后的天边
  float sg = pow(max(dot(v, sun), 0.0), 6.0); vec3 hz = nxSky(normalize(vec3(v.x, max(v.y, 0.0) * 0.6 + 0.035, v.z)), 0.0), fog = mix(nxFog.rgb * (0.85 + 0.6 * sg), hz, smoothstep(120.0, 520.0, dist));
  float a1 = 1.0 - exp(-dist * nxFog.w * ${air[0].toFixed(2)} * (0.62 + 0.38 * exp(-max(vP.y, 0.0) * 0.012))), a2 = smoothstep(${(air[1] * 0.35).toFixed(1)}, ${air[1].toFixed(1)}, dist); o = mix(o, fog, clamp(a1 + a2 * (1.0 - a1), 0.0, 0.97));
  gl_FragColor = vec4(min(o, vec3(30.0)), A);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

function hull(mesh, tree) {
  const P = mesh.geometry.attributes.position, v = new THREE.Vector3(), N = 12, best = Array.from({ length: N }, () => [-1e9, 0, 0]); let lo = 1e9, hi = -1e9
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrix); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); for (let k = 0; k < N; k++) { const a = k / N * Math.PI * 2, d = v.x * Math.cos(a) + v.z * Math.sin(a); if (d > best[k][0]) best[k] = [d, v.x, v.z] } }
  return best.flatMap(([, x, z], k) => { const a = k / N * Math.PI * 2, g = tree ? 9 : 1; return [lo, hi + (tree ? 18 : 0)].map((y) => new THREE.Vector3(x + Math.cos(a) * g, y, z + Math.sin(a) * g)) })
}
/* get、texture、glb 由 assets.js 传进来；skyU、SKY 和天空球共用，保证山和天在天边的颜色对得上 */
export async function loadVista(map, q, { get, texture, glb }, skyU, SKY, track = (p) => p) {
  const dir = `map/${map}/`, hi = q.tex === 'hi'
  arrays ||= Promise.all([['c', true], ['n', false]].map(([n, s]) => get(`vista/${n}.${q.tex}.webp`, 'blob').then((b) => sheet(b, s, hi ? Math.min(8, q.aniso) : 1))))
  const [g, lm, sun, [tC, tN]] = await Promise.all([track(glb(dir + 'vista.glb')), track(texture(dir + 'vista.lm.webp', { repeat: false, mip: false })), track(texture(dir + 'vista.sun.webp', { repeat: false, mip: false })), track(arrays)])
  noise()
  const uniforms = { ...skyU, tC: { value: tC }, tN: { value: tN }, tL: { value: lm }, tS: { value: sun }, nxNoise: U.nxNoise, nxFog: U.nxFog, nxAmb: U.nxAmb, nxLit: U.nxLit }, group = new THREE.Group(), mats = {}, parts = []
  const mat = (tree) => (mats[tree] ||= new THREE.ShaderMaterial({ name: 'vista' + (tree ? '_tree' : ''), uniforms, vertexShader: VERT(tree), fragmentShader: FRAG(SKY, tree, AIR[map]), alphaToCoverage: tree }))
  g.scene.updateMatrixWorld(true)
  g.scene.traverse((o) => {
    if (!o.isMesh) return
    const n = o.material.name, mesh = new THREE.Mesh(o.geometry, mat(n === 'tree')); mesh.applyMatrix4(o.matrixWorld); mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.name = 'vista_' + n; mesh.renderOrder = n === 'near' ? 0.5 : 1; mesh.userData.noCast = n !== 'near'; mesh.userData.vista = true; if (n !== 'near') { mesh.frustumCulled = false; parts.push([mesh, hull(mesh, n === 'tree')]) } group.add(mesh)
  })
  group.name = 'vista'; group.userData.textures = [lm, sun]
  /* 扇形的一块又长又斜，用包围球几乎剔不掉；改用轮廓上的 24 个点对着视锥判断 */
  const F = new THREE.Frustum(), M = new THREE.Matrix4(); let own = null
  group.userData.cull = (cam) => {
    if (!own) { group.updateWorldMatrix(true, true); own = parts.map(([m, h]) => h.map((p) => p.clone().applyMatrix4(group.matrixWorld))) }
    F.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
    parts.forEach(([m], i) => { m.visible = F.planes.every((q) => own[i].some((p) => q.distanceToPoint(p) > 0)) })
  }
  return group
}
