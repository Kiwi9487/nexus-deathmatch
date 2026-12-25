/* 资源加载：几何 GLB（meshopt）+ 按画质档分级的 WebP 贴图 */
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { SSR, SUN_DIR, U, patch } from './shading.js'
import { Arsenal, LOOK } from './arsenal.js'
import { hasPlants, plants } from './plants.js'
import { litter } from './litter.js'

// 资源与页面同目录（public/next/ → …/next/）
let base = ''
const url = (p) => new URL(base + p, document.baseURI).href

/* 图片地址：在线版直接用网址，单文件版从内嵌数据生成 */
const blobs = {}
export function imageUrl(p) { const pack = globalThis.__nxFiles; return pack ? (blobs[p] ||= URL.createObjectURL(new Blob([Uint8Array.from(atob(pack[p]), (c) => c.charCodeAt(0))], { type: 'image/webp' }))) : url(p) }

/* 计数进度：同时跟踪一批下载 */
function progress(cb) { let done = 0, total = 0; return (p) => { total++; return p.then((v) => { done++; cb(done / total); return v }) } }
async function get(p, kind) {
  const pack = globalThis.__nxFiles                  // 单文件试玩版把资源内嵌在页面里
  if (pack) return new Response(Uint8Array.from(atob(pack[p]), (c) => c.charCodeAt(0)))[kind]()
  const r = await fetch(url(p)); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r[kind]()
}
export const fetchAsset = (p, kind = 'arrayBuffer') => get(p, kind)
const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const glb = async (p) => gltf.parseAsync(await get(p, 'arrayBuffer'), '')
async function texture(p, { srgb = false, repeat = true, aniso = 1, mip = true } = {}) {
  const bmp = await createImageBitmap(await get(p, 'blob'), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const t = new THREE.Texture(bmp)
  t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  if (!mip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter }
  t.anisotropy = aniso; t.needsUpdate = true
  return t
}

/* 与地图无关的资源：角色、手臂、枪 */
export async function loadAssets(q, onProgress, from = '', guns = ['nx4', 'p9']) {
  base = from
  if (globalThis.__nxFiles) q.tex = 'hi'
  const track = progress(onProgress), arsenal = new Arsenal(glb, q)
  const [enemy, arms, clips] = await Promise.all([
    track(glb(`enemy.${q.tex}.glb`)), track(glb(`arms.${q.tex}.glb`)), track(get('clips.json', 'json')),
    ...guns.map((g) => track(arsenal.load(g, 'fp'))), ...Object.keys(LOOK).map((g) => track(arsenal.load(g, 'tp'))),
  ])
  return { enemy, arms, arsenal, clips }
}

/* 其他敌人外形：进菜单后在后台下载，到一个用一个 */
export const CAST = ['ranger', 'breaker', 'scout', 'warden']
export const loadSkin = (id, q) => glb(`cast/${id}.${q.tex}.glb`).then((g) => { g.bare = id === 'breaker'; return g })      // 只有他挽着袖子

let bush
/* 一张地图的全部画面资源；贴图池各图共用，按文件名去重 */
export async function loadMap(id, layout, q, probes, onProgress) {
  const { size, view, spawnY } = layout
  const dir = `map/${id}/`, hi = q.tex === 'hi', track = progress(onProgress)
  const defs = await get(dir + 'materials.json', 'json')
  for (const n in TWEAK) if (defs[n]) Object.assign(defs[n], TWEAK[n])
  if (id === 'yard') for (const n in YARD) Object.assign(defs[n], YARD[n])
  for (const n in defs) if (GLASS.test(n)) { delete defs[n].diff; delete defs[n].nor; delete defs[n].arm }
  const names = new Map()
  for (const d of Object.values(defs)) { if (d.diff) names.set(d.diff, true); if (d.nor) names.set(d.nor, false); if (d.arm) names.set(d.arm, false) }
  const tex = {}
  const [map, lm, bytes, sky, env] = await Promise.all([
    track(glb(dir + (hi ? 'map.glb' : 'map.lo.glb'))), track(texture(dir + (hi ? 'lm.webp' : 'lm.lo.webp'), { repeat: false, mip: false })), track(get(dir + 'probes.bin', 'arrayBuffer')),
    track(texture(`${dir}sky.${q.tex}.webp`, { mip: false })), track(get(dir + 'env.webp', 'blob').then(envTexture)),
    ...[...names].map(([n, srgb]) => track(texture(`map/${q.tex}/${n}.webp`, { srgb, aniso: q.aniso }).then((t) => { tex[n] = t }))),
  ])
  sky.wrapT = THREE.ClampToEdgeWrapping
  const dome = buildSky(sky, view, q.post), group = buildMap(map.scene, defs, tex, lm, q, size, dome.material.uniforms)
  if (id === 'yard') { const u = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0b0a09 })); u.position.y = -0.03; u.userData.noCast = true; group.add(u) }      // 垫住地砖之间的细缝
  probes.set(new Uint8Array(bytes), size, spawnY)
  if (hasPlants(id)) { const f = plants(id, await (bush ||= glb('bush.glb')), q, probes); f.position.copy(group.position).negate(); group.add(f) }
  { const f = litter(id, layout, q, probes); f.position.copy(group.position).negate(); group.add(f); group.updateMatrixWorld(true) }
  const free = () => { group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose() } }); dome.geometry.dispose(); dome.material.dispose(); for (const t of [...Object.values(tex), lm, sky]) { t.dispose(); t.image.close?.() } }
  return { map: group, sky: dome, env, view, size, free }
}

/* 个别材质在实时画面里需要与离线预览不同的处理 */
const TWEAK = {
  dark_void: { c: [0.09, 0.085, 0.08] },
  wooden_military_crate: { c: [0.85, 1.0, 1.1] },
  ship_white: { diff: 'metal_plate_02_diff', nor: 'metal_plate_02_nor', c: [1.05, 1.2, 1.38], r: 0.5 },
  plaster_white2: { diff: undefined, nor: undefined, arm: undefined, r: 0.92, c: [0.55, 0.51, 0.44] },            // 遮阳伞：素帆布
  paint_hull: { c: [0.8, 0.9, 1.0] }, paint_boot: { c: [2.3, 2.0, 1.9] },
}
const YARD = {
  plaster_worn: { diff: 'concrete_floor_02_diff', nor: 'concrete_floor_02_nor', arm: 'concrete_floor_02_arm', c: [0.95, 0.8, 0.62] },
  container_paint2: { diff: 'concrete_floor_02_diff', nor: undefined, arm: undefined, r: 0.55, c: [0.98, 0.31, 0.17] },
  plaster_teal: { c: [0.72, 0.92, 0.9] },
  Barrel_01: { c: [0.80, 0.86, 0.95] }, barrel_03: { c: [0.82, 0.88, 0.92] },
}
const GLASS = /windows_glass|facade_glass|camera_01_glass/
function buildMap(root, defs, tex, lm, q, [sx, sz], skyU) {
  const cache = {}
  const group = new THREE.Group()
  const harbor = !!defs.ground_quay
  group.position.set(-sx / 2, 0, sz / 2)                  // Blender 原点在地图角落，游戏原点在中心
  root.updateMatrixWorld(true)
  const meshes = []
  root.traverse((o) => { if (o.isMesh && o.material.name !== 'shrub_03') meshes.push(o) })
  for (const o of meshes) {
    const g = o.geometry, name = o.material.name, isLm = !!g.attributes.uv1, key = name + (isLm ? '|l' : '|v')
    if (isLm) { g.setAttribute('uv1x', g.attributes.uv1); g.deleteAttribute('uv1') }
    if (g.attributes.color) { g.setAttribute('irr', g.attributes.color); g.deleteAttribute('color') }
    if (/_doors$/.test(name) && g.attributes.irr) even(g)
    const d = defs[name]
    if (/water/.test(name)) cache[key] ||= water(skyU, name === 'fountain_water', q.ssr)
    if (!cache[key]) {
      if (name === 'decal_ship') cache[key] = new THREE.MeshBasicMaterial({ map: tex[d.diff], color: new THREE.Color(0.3, 0.32, 0.34), transparent: true, depthWrite: false })      // 船名有一半烘焙在船壳里，光照不可用
      if (name.startsWith('haze')) cache[key] = new THREE.MeshBasicMaterial({ color: new THREE.Color(...d.c), side: THREE.DoubleSide })
    }
    if (!cache[key]) {
      const m = cache[key] = new THREE.MeshStandardMaterial({ name, color: new THREE.Color(...d.c), metalness: d.m, roughness: d.r, side: THREE.DoubleSide })
      if (d.diff) m.map = tex[d.diff]
      if (d.nor) m.normalMap = tex[d.nor]
      if (d.arm) { m.roughnessMap = tex[d.arm]; if (d.m) m.metalnessMap = tex[d.arm] }
      if (d.alpha === 'MASK') m.alphaTest = 0.45
      if (name.startsWith('decal')) { m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = name === 'decal_ship' ? -900 : -4 }
      if (GLASS.test(name)) { m.color.set(0x0d1214); m.metalness = 0; m.roughness = 0.07; m.envMapIntensity = 1.6 }
      else if (/_glass$/.test(name)) { m.transparent = true; m.opacity = 0.35; m.roughness = 0.15 }
      if (name === 'bulb') { m.emissive.setRGB(1, 0.62, 0.28); m.emissiveIntensity = 7 }
      if (/lamp_02_bulb/.test(name)) { m.emissive.setRGB(1, 0.75, 0.45); m.emissiveIntensity = 2 }
      patch(m, isLm ? 'lightmap' : 'vertex', { taps: q.taps, lm: isLm ? lm : null, surface: q.post && isLm && !m.transparent && !GLASS.test(name), glass: q.post && /facade.*glass|windows_glass/.test(name), wet: q.post && isLm && /^(ground|floor|street|cobble|pave|sidewalk)/.test(name) && !/lamp/.test(name), slab: q.post && isLm && /^(ground_(asphalt|quay)|floor_hangar)$/.test(name) ? (name === 'ground_quay' ? 5 : name === 'floor_hangar' ? 4 : 0) : -1, bay: harbor && name === 'ground_asphalt', ssr: q.ssr })
    }
    o.material = cache[key]
    for (const part of tiles(g, o.matrixWorld)) {
      const mesh = new THREE.Mesh(part, cache[key])
      mesh.applyMatrix4(o.matrixWorld); mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.name = name; if (/water|haze/.test(name)) mesh.userData.noCast = true
      group.add(mesh)
    }
  }
  group.updateMatrixWorld(true)
  return group
}

/* 门板这类只有几个顶点的大平面：逐顶点光照会拉出斜的明暗折痕，同一块板朝同一面的顶点取平均 */
function even(g) {
  const P = g.attributes.position, L = g.attributes.normal, I = g.attributes.irr, n = P.count, up = Int32Array.from({ length: n }, (_, i) => i), at = new Map(), k = I.itemSize
  const find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i }, join = (a, b) => { up[find(a)] = find(b) }
  const face = (i) => { const x = L.getX(i), y = L.getY(i), z = L.getZ(i), a = Math.abs(x), b = Math.abs(y), c = Math.abs(z); return a > b && a > c ? (x > 0 ? 0 : 1) : b > c ? (y > 0 ? 2 : 3) : z > 0 ? 4 : 5 }
  for (let i = 0; i < n; i++) { const q = `${Math.round(P.getX(i) * 500)},${Math.round(P.getY(i) * 500)},${Math.round(P.getZ(i) * 500)}`; if (at.has(q)) join(i, at.get(q)); else at.set(q, i) }
  for (let i = 0; i < g.index.count; i += 3) { join(g.index.getX(i), g.index.getX(i + 1)); join(g.index.getX(i), g.index.getX(i + 2)) }
  const sum = new Map(); for (let i = 0; i < n; i++) { const q = find(i) * 6 + face(i), s = sum.get(q) || new Float64Array(k + 1); for (let c = 0; c < k; c++) s[c] += I.getComponent(i, c); s[k]++; sum.set(q, s) }
  const o = new Float32Array(n * k); for (let i = 0; i < n; i++) { const s = sum.get(find(i) * 6 + face(i)); for (let c = 0; c < k; c++) o[i * k + c] = I.getComponent(i, c) * 0.15 + s[c] / s[k] * 0.85 }
  g.setAttribute('irr', new THREE.BufferAttribute(o, k))
}

/* 按 16 米方格把大网格的索引拆开（顶点共用），镜头外的部分不用画 */
const TILE = 16
function tiles(g, M) {
  const ix = g.index, n = ix ? ix.count / 3 : 0
  if (n < 1500) return [g]
  const P = g.attributes.position, v = new THREE.Vector3(), of = new Map(), at = new Int32Array(P.count)
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M); at[i] = (Math.floor(v.x / TILE) + 64) * 128 + Math.floor(-v.z / TILE) + 64 }
  for (let i = 0; i < n; i++) { const a = ix.getX(i * 3), k = at[a]; let l = of.get(k); if (!l) of.set(k, l = []); l.push(a, ix.getX(i * 3 + 1), ix.getX(i * 3 + 2)) }
  if (of.size < 2) return [g]
  return [...of.values()].map((l) => {
    const p = new THREE.BufferGeometry(); for (const k in g.attributes) p.setAttribute(k, g.attributes[k])
    p.setIndex(new THREE.BufferAttribute(P.count > 65535 ? new Uint32Array(l) : new Uint16Array(l), 1))
    const b = p.boundingBox = new THREE.Box3(); for (const i of l) b.expandByPoint(v.fromBufferAttribute(P, i)); p.boundingSphere = b.getBoundingSphere(new THREE.Sphere())
    return p
  })
}

/* 地图中央的全景：8 位平方根编码 → 半浮点线性 */
export const ENV_MAX = 16
async function envTexture(blob) {
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height
  const g = c.getContext('2d'); g.drawImage(bmp, 0, 0)
  const d = g.getImageData(0, 0, c.width, c.height).data, o = new Uint16Array(d.length)
  for (let i = 0; i < d.length; i++) o[i] = THREE.DataUtils.toHalfFloat(i % 4 === 3 ? 1 : (d[i] / 255) ** 2 * ENV_MAX)
  const t = new THREE.DataTexture(o, c.width, c.height, THREE.RGBAFormat, THREE.HalfFloatType)
  t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true
  return t
}

/* 天空：把 HDR 里的太阳转到阳光方向上。海面反射用同一段取色 */
const SKY = `
uniform sampler2D map; uniform vec3 sun; uniform vec4 sunC; uniform vec3 skyK;
vec3 nxSky(vec3 n, float lod){
  float az = atan(-n.z, n.x) + skyK.z;              // Blender 方位角
  float v = asin(clamp(n.y, -1.0, 1.0)) / 3.14159265 + 0.5;
  vec3 c = textureLod(map, vec2(fract(1.0 - az / 6.2831853), clamp((1.0 - v) / 0.55957, 0.0, 1.0)), lod).rgb;
  return c * c * skyK.y * skyK.x;
}`
function buildSky(map, { sun, sky }, mark) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: true,
    uniforms: { map: { value: map }, sun: { value: SUN_DIR }, sunC: { value: new THREE.Vector4(...sun.slice(1), sun[0]) }, skyK: { value: new THREE.Vector3(...sky) } },
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 d; ${SKY}
      #include <common>
      void main(){ vec3 n = normalize(d), c = nxSky(n, 0.0);
        float s = max(dot(n, sun), 0.0);
        c += sunC.rgb * (smoothstep(0.99985, 0.99995, s) * 60.0 + pow(s, 900.0) * 3.0);
        gl_FragColor = vec4(c, ${mark ? '0.0' : '1.0'});                    // 有后期时用 alpha 0 标记天空，供阳光光束使用
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), m)
  s.frustumCulled = false; s.renderOrder = -10
  return s
}

/* 水面：几层流动的波纹法线 + 菲涅耳反射天空 + 阳光碎光，远处融进地平线 */
function water(skyU, pool, ssr) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, toneMapped: true, uniforms: { ...skyU, nxTime: U.nxTime, nxFog: U.nxFog, nxPrev: U.nxPrev, nxPrevVP: U.nxPrevVP, nxPrevOn: U.nxPrevOn },
    vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec3 w; uniform float nxTime; uniform vec4 nxFog; ${SKY} ${ssr ? SSR(ssr) : ''}
      #include <common>
      float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      vec3 nd(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f); float a = h2(i), b = h2(i + vec2(1, 0)), c = h2(i + vec2(0, 1)), d = h2(i + vec2(1, 1));
        return vec3(a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y, du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx)); }
      void main(){
        vec3 v = w - cameraPosition; float dist = length(v); v /= dist;
        float k = ${pool ? '3.2' : '1.0'}, t = nxTime * ${pool ? '1.6' : '1.0'}; vec2 g = vec2(0.0), p = w.xz * k; mat2 m = mat2(0.8, 0.6, -0.6, 0.8); float a = ${pool ? '0.05' : '0.16'}, q = 0.32;
        for (int i = 0; i < 6; i++) { float fade = 1.0 / (1.0 + dist * q * 0.035); g += nd(p * q + vec2(t * 0.35, t * 0.22) * (1.0 + float(i) * 0.35)).yz * m * a * fade; p = m * p; q *= 1.9; a *= 0.82; }
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y)); if (dot(n, v) > 0.0) n = normalize(n - v * dot(n, v) * 1.02);
        vec3 r = reflect(v, n); r.y = abs(r.y) + 0.015; r = normalize(r);
        float f = 0.02 + 0.98 * pow(1.0 - max(dot(-v, n), 0.0), 5.0), s = max(dot(r, sun), 0.0);
        vec3 deep = ${pool ? 'vec3(0.05, 0.085, 0.085)' : 'vec3(0.012, 0.042, 0.052)'} * (0.5 + sunC.w * 0.12), m0 = nxSky(r, 1.0);
        ${ssr ? 'vec4 mr = nxMirror(w, r, h2(gl_FragCoord.xy)); m0 = mix(m0, mr.rgb, mr.a);' : ''}
        vec3 c = mix(deep, m0, f);
        c += sunC.rgb * sunC.w * f * (pow(s, 420.0) * 22.0 + pow(s, 60.0) * 0.8);
        c = mix(c, nxFog.rgb * (1.0 + 0.9 * pow(max(dot(v, sun), 0.0), 8.0)), 1.0 - exp(-max(dist - 60.0, 0.0) * 0.0035));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}
