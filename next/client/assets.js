/* 资源加载：几何 GLB（meshopt）+ 按画质档分级的 WebP 贴图 */
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { SSR, SUN_DIR, U, patch, setOpen } from './shading.js'
import { Arsenal, LOOK } from './arsenal.js'
import { hasPlants, plants } from './plants.js'
import { litter } from './litter.js'
import { loadGrey } from './greybox.js'
import { W, snowKind } from './snow.js'
import { hasVista, loadVista } from './vista.js'

// 资源目录相对页面的位置，写在 <html data-base> 上（public/next/ → …/next/）
let base = document.documentElement.dataset.base || ''
export const url = (p) => new URL(base + p, document.baseURI).href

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
const glb = async (p) => { const g = await gltf.parseAsync(await get(p, 'arrayBuffer'), ''); lighten(g.scene); return g }
/* 贴图传进显存后，内存里解码好的那一份就没用了，立刻释放：高画质一张地图能省下五百多兆 */
const release = (t) => { t.onUpdate = null; t.image?.close?.() }
export function texturesOf(root) { const all = new Set(); root.traverse((o) => { if (o.isMesh) for (const m of [o.material].flat()) for (const k in m) if (m[k]?.isTexture) all.add(m[k]) }); return all }
function lighten(root) {
  const all = texturesOf(root), n = new Map(); for (const t of all) n.set(t.source, (n.get(t.source) || 0) + 1)
  for (const t of all) if (n.get(t.source) === 1) t.onUpdate = release                      // 几张贴图共用一份图片时，另一张可能还没上传
}
async function texture(p, { srgb = false, repeat = true, aniso = 1, mip = true } = {}) {
  const bmp = await createImageBitmap(await get(p, 'blob'), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const t = new THREE.Texture(bmp)
  t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  if (!mip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter }
  t.anisotropy = aniso; t.needsUpdate = true; t.onUpdate = release
  return t
}

/* 与地图无关的资源：角色、手臂、枪 */
export async function loadAssets(q, onProgress, from = base, guns = ['nx4', 'p9']) {
  base = from
  if (globalThis.__nxFiles) q.tex = 'hi'
  const track = progress(onProgress), arsenal = new Arsenal(glb, q)
  const [enemy, arms, clips, spatter, spray, holes] = await Promise.all([
    track(glb(`enemy.${q.tex}.glb`)), track(glb(`arms.${q.tex}.glb`)), track(get('clips.json', 'json')), ...['spatter', 'spray'].map((n) => track(texture(`blood/${n}.${q.tex}.webp`, { repeat: false, aniso: n === 'spatter' ? q.aniso : 1 }).then((t) => { t.format = THREE.RGFormat; t.onUpdate = release; return t }))), track(texture(`fx/holes.${q.tex}.webp`, { repeat: false, aniso: q.aniso })),
    ...guns.map((g) => track(arsenal.load(g, 'fp'))), ...Object.keys(LOOK).map((g) => track(arsenal.load(g, 'tp'))),
  ])
  return { enemy, arms, arsenal, clips, blood: { spatter, spray }, holes }
}

/* 其他敌人外形：进菜单后在后台下载，到一个用一个 */
export const CAST = { ct: [null, 'ranger', 'breaker', 'scout', 'warden'], t: ['raider', 'drifter', 'boss', 'viper'] }      // 警：头盔、制服、蓝臂章；匪：便装、胸挂、红臂带。null 是基本款
export const loadSkin = (id, q) => glb(`cast/${id}.${q.tex}.glb`).then((g) => { g.side = CAST.t.includes(id) ? 't' : 'ct'; g.bare = id === 'breaker'; return g })      // 警方里只有他挽着袖子

let bush
/* 一张地图的全部画面资源；贴图池各图共用，按文件名去重 */
export async function loadMap(id, layout, q, probes, onProgress) {
  if (layout.grey) return loadGrey(id, layout, q, probes, onProgress, { get, texture, envTexture, buildSky, tiles })
  const { size, view, spawnY } = layout
  const dir = `map/${id}/`, hi = q.tex === 'hi', track = progress(onProgress)
  const defs = await get(dir + 'materials.json', 'json')
  for (const n in TWEAK) if (defs[n]) Object.assign(defs[n], TWEAK[n])
  if (id === 'yard') for (const n in YARD) Object.assign(defs[n], YARD[n])
  for (const n in defs) if (GLASS.test(n)) { delete defs[n].diff; delete defs[n].nor; delete defs[n].arm }
  const names = new Map(), snowy = layout.snowy ? {} : null
  for (const d of Object.values(defs)) { if (d.diff) names.set(d.diff, true); if (d.nor) names.set(d.nor, false); if (d.arm) names.set(d.arm, false) }
  const tex = {}
  const [map, lm, bytes, sky, env, open] = await Promise.all([
    track(glb(dir + (hi ? 'map.glb' : 'map.lo.glb'))), track(texture(dir + (hi ? 'lm.webp' : 'lm.lo.webp'), { repeat: false, mip: false })), track(get(dir + 'probes.bin', 'arrayBuffer')),
    track(texture(`${dir}sky.${q.tex}.webp`, { mip: false })), track(get(dir + 'env.webp', 'blob').then(envTexture)), q.post && view.wet ? track(get(dir + 'open.bin', 'arrayBuffer')) : null,      // 低画质不画水洼，也就没有水花
    ...[...names].map(([n, srgb]) => track(texture(`map/${q.tex}/${n}.webp`, { srgb, aniso: q.aniso }).then((t) => { tex[n] = t }))),
    ...(snowy ? [['nsTrail', `${dir}trail.${q.tex}.webp`, { repeat: false }], ['nsPad', `${dir}pad.${q.tex}.webp`, { repeat: false }], ['nsGrav', `map/${q.tex}/tex_gravel.webp`, {}], ['nsSnow', `map/${q.tex}/ns_snow.webp`, {}], ['nsIceN', `map/${q.tex}/ns_ice.webp`, {}], ['nsIceI', `map/${q.tex}/ns_icein.webp`, {}], ['lm', `${dir}gr.${q.tex}.webp`, { repeat: false, mip: false }]].map(([k, p, o]) => track(texture(p, { aniso: q.aniso, ...o }).then((t) => { snowy[k] = t }))) : []),
    ...(snowy ? ['cave', 'hall'].map((k) => track(get(`${dir}env.${k}.webp`, 'blob').then(envTexture).then((t) => { (snowy.envs ||= {})[k] = t }))) : []),
  ])
  sky.wrapT = THREE.ClampToEdgeWrapping
  const dome = buildSky(sky, view, q.post, !!snowy), far = hasVista(id) ? await loadVista(id, q, { get, texture, glb }, dome.material.uniforms, SKY, track) : null, group = buildMap(map.scene, defs, tex, lm, q, size, dome.material.uniforms, snowy, far && id)
  if (far) { group.add(far); group.userData.cull = far.userData.cull }
  if (snowy) { for (const k in snowy) if (W[k]) W[k].value = snowy[k]; W.nsBox.value.set(1 / size[0], 1 / size[1]); W.nsPadC.value.set(...layout.snowy.pad); (layout.snowy.rooms || []).forEach(([box, paint, foot], i) => { W.nsRoom.value[i].set(...box); W.nsPaint.value[i].set(...paint); W.nsFoot.value[i] = foot }); W.nsDoor.value.forEach((v, i) => v.set(...(layout.snowy.doors[i] || [0, 0, 0, 0]))); group.userData.snow = { envs: snowy.envs, ...layout.snowy } }
  if (id === 'yard') { const u = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0b0a09 })); u.position.y = -0.03; u.userData.noCast = true; group.add(u) }      // 垫住地砖之间的细缝
  probes.set(new Uint8Array(bytes), size, snowy ? Array.from({ length: size[0] * size[1] }, (_, i) => { const y = layout.floorAt(i % size[0] + 0.5, Math.floor(i / size[0]) + 0.5); return Number.isFinite(y) ? y + 1.9 : 1e9 }) : spawnY); setOpen(open, size)
  if (hasPlants(id)) { const f = plants(id, await (bush ||= glb('bush.glb')), q, probes); f.position.copy(group.position).negate(); group.add(f) }
  if (!snowy) { const f = litter(id, layout, q, probes); f.position.copy(group.position).negate(); group.add(f); group.updateMatrixWorld(true) }
  const free = () => { group.traverse((o) => { if (o.isMesh) { if (o.name === 'litter') o.material.map?.dispose(); o.geometry.dispose(); o.material.dispose() } }); dome.geometry.dispose(); dome.material.dispose(); for (const t of [...Object.values(tex), lm, sky, ...(far?.userData.textures || []), ...Object.values(snowy || {}).filter((t) => t.isTexture)]) { t.dispose(); t.image.close?.() } }
  const used = texturesOf(group); used.add(lm).add(sky); for (const t of far?.userData.textures || []) used.add(t); for (const t of Object.values(snowy || {})) if (t.isTexture) used.add(t); for (const t of Object.values(tex)) if (!used.has(t)) release(t)
  return { map: group, sky: dome, env, view, size, free, textures: [...used].filter((t) => t.onUpdate === release) }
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
const GLASS = /windows_glass|facade_glass|camera_01_glass|^(station|veh)_glass/
/* 雪山每种材质用哪一种着色，见 snow.js */
const kindOf = (n) => n === 'snow_ground' ? 'ground' : n === 'snowcap' ? 'cap' : n === 'ice_floor' ? 'icefloor' : /^ice_/.test(n) ? 'ice' : n === 'rock_hill' ? 'hill' : n.startsWith('rk_') ? 'rock' : n === 'floor_conc' ? 'floor' : n === 'conc_panel' || n === 'conc_dark' ? 'wall' : /^(decal|lamp|fabric)|_glass$/.test(n) ? '' : 'cover'
/* 有了远景以后，地图里原来那些平涂的远景和旧货轮就不要了：x、z 是地图角落为原点的坐标 */
const OLD = {
  harbor: (n, x, y, z) => (x > 33.6 && z > 1.5) || (n === 'rubber' && x > 43 && z > -0.7 && y > 0.4 && y < 4.4),
  oldtown: (n, x, y, z) => z > 3.4 && y < 6.4 && /^(roof_clay|plaster_white2|plaster_yellow)$/.test(n),
}
function trim(o, drop) {
  const g = o.geometry, P = g.attributes.position, ix = g.index, v = new THREE.Vector3(), bad = Uint8Array.from({ length: P.count }, (_, i) => (v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld), drop(o.material.name, v.x, v.y, v.z) ? 1 : 0)), l = []
  for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i), b = ix.getX(i + 1), c = ix.getX(i + 2); if (!(bad[a] && bad[b] && bad[c])) l.push(a, b, c) }
  if (l.length < ix.count) g.setIndex(P.count > 65535 ? new THREE.BufferAttribute(new Uint32Array(l), 1) : new THREE.BufferAttribute(new Uint16Array(l), 1))
  return l.length
}
function buildMap(root, defs, tex, lm, q, [sx, sz], skyU, snowy, vista) {
  const cache = {}
  const group = new THREE.Group()
  const harbor = !!defs.ground_quay, oldtown = !!defs.fountain_water
  group.position.set(-sx / 2, 0, sz / 2)                  // Blender 原点在地图角落，游戏原点在中心
  root.updateMatrixWorld(true)
  const meshes = []
  root.traverse((o) => { if (o.isMesh && o.material.name !== 'shrub_03') meshes.push(o) })
  for (const o of meshes) {
    if (vista && (/^haze/.test(o.material.name) || (OLD[vista] && o.material.name !== 'decal_ship' && !trim(o, OLD[vista])))) continue
    const g = o.geometry, name = o.material.name, isLm = !!g.attributes.uv1, key = name + (isLm ? '|l' : '|v')
    if (isLm) { g.setAttribute('uv1x', g.attributes.uv1); g.deleteAttribute('uv1') }
    if (g.attributes.color) { g.setAttribute('irr', g.attributes.color); g.deleteAttribute('color') }
    if (/_doors$/.test(name) && g.attributes.irr) even(g)
    const d = defs[name]
    if (/water/.test(name)) cache[key] ||= pool(skyU, q.ssr, 27 - sx / 2, sz / 2 - 24)
    if (!cache[key]) {
      if (name === 'decal_ship') cache[key] = new THREE.MeshBasicMaterial({ map: tex[d.diff], color: new THREE.Color(0.3, 0.32, 0.34), transparent: true, depthWrite: false })      // 船名有一半烘焙在船壳里，光照不可用
      if (name.startsWith('haze')) cache[key] = distant(skyU, d.c, name === 'haze_far', harbor)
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
      const kind = snowy ? kindOf(name) : '', own = kind === 'ground' || kind === 'icefloor' || kind === 'cap'
      if (snowy && name.startsWith('lamp_') && d.e) { m.emissive.setRGB(...d.e); m.color.setRGB(0.1, 0.1, 0.1) }
      if (kind === 'hill' || kind === 'ground') m.side = THREE.FrontSide
      if (name === 'bulb') { m.emissive.setRGB(1, 0.62, 0.28); m.emissiveIntensity = 7 }
      if (/lamp_02_bulb/.test(name)) { m.emissive.setRGB(1, 0.75, 0.45); m.emissiveIntensity = 2 }
      patch(m, isLm ? 'lightmap' : 'vertex', { taps: q.taps, lm: isLm ? (own ? snowy.lm : lm) : null, gore: !/_glass$/.test(name) && !GLASS.test(name), extra: kind ? snowKind(kind, q) : null, surface: q.post && isLm && !own && !m.transparent && !GLASS.test(name), glass: q.post && /facade.*glass|windows_glass/.test(name), wet: q.post && isLm && !kind && /^(ground|floor|street|cobble|pave|sidewalk)/.test(name) && !/lamp/.test(name), slab: q.post && isLm && /^(ground_(asphalt|quay)|floor_hangar)$/.test(name) ? (name === 'ground_quay' ? 5 : name === 'floor_hangar' ? 4 : 0) : -1, bay: harbor && name === 'ground_asphalt', ssr: q.ssr })
    }
    o.material = cache[key]
    for (const part of tiles(g, o.matrixWorld)) {
      const mesh = new THREE.Mesh(part, cache[key])
      mesh.applyMatrix4(o.matrixWorld); mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.name = name; if (/water|haze/.test(name)) mesh.userData.noCast = true
      group.add(mesh)
    }
  }
  // 码头岸线和货轮水线，和 map_harbor.py 里的数对应；老城的海在 12 米下的山脚
  if (harbor) group.userData.sea = { y: -2.4, wall: sz / 2 + 0.03, hull: { x: 37.74 - sx / 2, z: sz / 2 + 8.35, l: 17.4, b: 6.65 }, skyU, SKY }
  if (oldtown) { group.userData.sea = { y: -12, wall: sz / 2 + 16, skyU, SKY }; const f = falls(skyU, SKY, 27, -24); f.updateMatrix(); group.add(f) }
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
function buildSky(map, { sun, sky }, mark, abyss) {      // abyss：站在悬崖边往下看得见的地方，贴图只画到地平线下十度，再往下接一片云海
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: true,
    uniforms: { map: { value: map }, sun: { value: SUN_DIR }, sunC: { value: new THREE.Vector4(...sun.slice(1), sun[0]) }, skyK: { value: new THREE.Vector3(...sky) }, nxNoise: U.nxNoise, nxTime: U.nxTime },
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 d; ${SKY}
      ${abyss ? `uniform sampler2D nxNoise; uniform float nxTime;
      float puff(vec2 p){ float t = nxTime * 0.0016; return texture2D(nxNoise, p * 0.31 + t).r * 0.46 + texture2D(nxNoise, p * 0.83 - t * 0.8 + 0.4).g * 0.27 + texture2D(nxNoise, p * 2.1 + t * 1.3 + 0.2).r * 0.17 + texture2D(nxNoise, p * 5.3 + 0.7).g * 0.10; }` : ''}
      #include <common>
      void main(){ vec3 n = normalize(d), c = nxSky(n, 0.0);
        ${abyss ? `float dn = -n.y; if (dn > 0.09) { vec2 p = (n.xz / dn * 58.0 + cameraPosition.xz) * 0.006, l = normalize(sun.xz); float h = puff(p), e = puff(p + l * 0.022), f = smoothstep(0.30, 0.68, h);
          vec3 b = vec3(0.0); for (int i = 0; i < 6; i++) { float a = float(i) * 1.047; b += nxSky(vec3(cos(a) * 0.991, -0.13, sin(a) * 0.991), 0.0) / 6.0; } b = mix(b * vec3(0.62, 0.74, 0.92), b * 1.06, f) * (1.0 + clamp((h - e) * 2.6, -0.30, 0.22)); c = mix(c, b, smoothstep(0.10, 0.165, dn)); }` : ''}
        float s = max(dot(n, sun), 0.0);
        c += sunC.rgb * (smoothstep(0.99985, 0.99995, s) * 60.0 + pow(s, 900.0) * 3.0);
        gl_FragColor = vec4(c, ${mark ? '0.0' : '1.0'});                    // 有后期时用 alpha 0 标记天空，供阳光光束使用
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), m)
  s.frustumCulled = false; s.renderOrder = 5              // 不透明的东西画完再画天空，被挡住的部分就不用算；排在敌人描边（6）之前
  return s
}

/* 喷泉水面：水帘落点一圈白沫，波纹从落点往外荡，倒映雕像和天空；看得见一点池底 */
function pool(skyU, ssr, cx, cz) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { ...skyU, nxTime: U.nxTime, nxPrev: U.nxPrev, nxPrevVP: U.nxPrevVP, nxPrevOn: U.nxPrevOn, nxNoise: U.nxNoise, nxSunMap: U.nxSunMap, nxSunMat: U.nxSunMat },
    vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec3 w; uniform float nxTime; uniform sampler2D nxNoise; uniform highp sampler2DShadow nxSunMap; uniform mat4 nxSunMat; ${SKY} ${ssr ? SSR(ssr) : ''}
      #include <common>
      float shade(vec3 p){ vec3 s = (nxSunMat * vec4(p, 1.0)).xyz * 0.5 + 0.5; return texture(nxSunMap, s); }
      void main(){
        vec3 v = w - cameraPosition; float dist = length(v); v /= dist; vec2 c0 = w.xz - vec2(${cx.toFixed(2)}, ${cz.toFixed(2)}); float r = length(c0), up = step(1.3, w.y); vec2 e = c0 / max(r, 0.01);
        // 16 股水落下的位置各荡出一圈圈波纹
        vec2 g = vec2(0.0); float a0 = atan(c0.y, c0.x), foam = 0.0;
        if (up < 0.5) for (int i = -2; i <= 2; i++) { float k = floor(a0 / 0.3927) + 0.5 + float(i), a = k * 0.3927, id = fract(sin(k < 0.0 ? k + 16.0 : k) * 43.7); vec2 q = c0 - vec2(cos(a), sin(a)) * 1.56; float l = length(q), ph = l * 38.0 - nxTime * (15.0 + id * 4.0) + id * 6.28;
          g += q / max(l, 0.02) * cos(ph) * 0.20 * exp(-l * 3.4) * smoothstep(0.0, 0.05, l); foam += exp(-l * l * 95.0); }
        else g += e * cos(r * 26.0 - nxTime * 6.0) * 0.05;
        vec4 n1 = texture2D(nxNoise, w.xz * 0.55 + nxTime * vec2(0.021, 0.013)), n2 = texture2D(nxNoise, w.xz * 1.3 - nxTime * vec2(0.017, 0.031)); g += (n1.rg - 0.5) * 0.12 + (n2.gr - 0.5) * 0.10; g /= 1.0 + dist * 0.05;
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y)), rr = reflect(v, n); rr.y = abs(rr.y) + 0.015; rr = normalize(rr);
        float f = 0.02 + 0.98 * pow(1.0 - max(dot(-v, n), 0.0), 5.0), sh = shade(w + vec3(0.0, 0.02, 0.0)); vec3 sky = nxSky(rr, 0.0), top = nxSky(vec3(0.0, 1.0, 0.0), 0.0);
        ${ssr ? 'vec4 mr = nxMirror(w, rr, 0.5); sky = mix(sky, mr.rgb, mr.a);' : ''}
        // 折射后看到的池底石面，水越厚越青；阳光在池底晃动的亮纹
        vec3 d = refract(v, n, 0.75); vec2 b = w.xz + d.xz / max(-d.y, 0.3) * 0.34; float st = texture2D(nxNoise, b * 0.8).r, ca = 1.0 - abs(texture2D(nxNoise, b * 0.9 + nxTime * 0.03).r + texture2D(nxNoise, b * 1.1 - nxTime * 0.026).g - 1.0) * 3.2;
        vec3 floorC = vec3(0.20, 0.19, 0.155) * (0.6 + 0.7 * st) * exp(-vec3(1.15, 0.55, 0.62) * 0.75), lit = top * 1.7 + sunC.rgb * sunC.w * 0.30 * sun.y * sh * (0.8 + 0.7 * pow(max(ca, 0.0), 3.0)); vec3 c = mix(floorC * lit, sky, f);
        vec3 H = normalize(sun - v); c += sunC.rgb * sunC.w * sh * pow(max(dot(n, H), 0.0), 900.0) * 6.0 * (0.1 + f);
        float bub = texture2D(nxNoise, w.xz * 5.0 + nxTime * vec2(0.31, -0.23)).r * 0.55 + texture2D(nxNoise, w.xz * 9.0 - nxTime * vec2(0.4, 0.27)).g * 0.45, fo = smoothstep(0.78 - foam * 0.55, 1.02 - foam * 0.45, bub) * min(foam * 2.5, 1.0) * 0.85; c = mix(c, vec3(0.75) * (top * 1.6 + sunC.rgb * sunC.w * 0.28 * sun.y * sh), fo);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}
/* 从上层水盘边沿落下的 16 股水：每股上粗下碎，跟着重力越落越快 */
export function falls(skyU, SKYS, cx, cz) {
  const P = [], T = [], I = [], S = 9
  for (let k = 0; k < 16; k++) { const a = (k + 0.5) * Math.PI / 8 - Math.PI, dx = Math.cos(a), dz = Math.sin(a)
    for (let c = 0; c < 2; c++) for (let i = 0; i <= S; i++) { const t = i / S, r = 1.40 + 0.16 * Math.sqrt(t) * 1.0, w = (0.034 + 0.022 * ((k * 7) % 5) / 4) * (1 - 0.3 * t); const sx = c ? dx * w * 0.7 : -dz * w, sz = c ? dz * w * 0.7 : dx * w, y = 2.03 - 1.38 * t
      for (const s of [-1, 1]) { P.push(cx + dx * r + sx * s, y, cz + dz * r + sz * s); T.push(s, t, k) } if (i < S) { const o = P.length / 3 - 2; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2) } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('q', new THREE.Float32BufferAttribute(T, 3)); g.setIndex(I)
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...skyU, nxTime: U.nxTime, nxNoise: U.nxNoise },
    vertexShader: 'attribute vec3 q; varying vec3 u, w; void main(){ u = q; vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec3 u, w; uniform float nxTime; uniform sampler2D nxNoise; ${SKYS}
      #include <common>
      void main(){ float t = sqrt(u.y + 0.02) * 1.15, id = u.z * 0.137, a = texture2D(nxNoise, vec2(u.x * 0.035 + id, t * 0.55 - nxTime * 1.05)).r, b = texture2D(nxNoise, vec2(u.x * 0.09 + id * 3.0, t * 1.3 - nxTime * 2.2)).g, n = a * 0.6 + b * 0.4;
        float edge = 1.0 - abs(u.x + (a - 0.5) * 0.7), body = smoothstep(0.05, 0.6, edge) * smoothstep(0.27 + 0.26 * u.y, 0.60 + 0.12 * u.y, n + 0.20 * (1.0 - u.y));
        vec3 v = normalize(w - cameraPosition), top = nxSky(vec3(0.0, 1.0, 0.0), 0.0); float gl = pow(max(dot(v, sun), 0.0), 6.0);
        vec3 c = top * 1.5 + sunC.rgb * sunC.w * (0.05 + 0.22 * gl + 0.55 * smoothstep(0.66, 0.8, n));
        gl_FragColor = vec4(c, clamp(body * (0.42 + 0.35 * u.y), 0.0, 0.7));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` })
  const mesh = new THREE.Mesh(g, m); mesh.userData.noCast = true; mesh.renderOrder = 4; mesh.name = 'falls'; return mesh
}
/* 天边的城市和山：越靠近海面越淹没在雾里，朝阳的一面被照亮，楼上隐约有一层层窗户 */
function distant(skyU, c, far, city) {
  return new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...skyU, nxNoise: U.nxNoise, base: { value: new THREE.Color(...c) } },
    vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec3 w; uniform vec3 base; uniform sampler2D nxNoise; ${SKY}
      #include <common>
      void main(){ vec3 v = w - cameraPosition; float dist = length(v); v /= dist; vec3 n = normalize(cross(dFdx(w), dFdy(w))); if (dot(n, v) > 0.0) n = -n;
        vec3 hz = nxSky(normalize(vec3(v.x, 0.02, v.z)), 0.0); float h = max(w.y + ${city ? '2.4' : '12.0'}, 0.0), d = max(dot(n, sun), 0.0), id = texture2D(nxNoise, floor(w.xz * 0.05) * 0.137).r, px = fwidth(w.y);
        vec3 col = base * (0.62 + 0.35 * id) + sunC.rgb * sunC.w * 0.028 * d;
        ${city ? 'if (abs(n.y) < 0.5) { float x = abs(n.x) > abs(n.z) ? w.z : w.x, fl = smoothstep(0.30, 0.42, abs(fract(h / 3.4) - 0.5)), cl = smoothstep(0.22, 0.34, abs(fract(x / 3.0) - 0.5)), k = 1.0 - smoothstep(0.7, 2.6, px); col *= 1.0 - 0.26 * (1.0 - fl) * (1.0 - cl * 0.75) * k * step(3.0, h); }' : 'col *= 0.72 + 0.56 * texture2D(nxNoise, vec2(w.x * 0.013, h * 0.045)).r;'}
        float fog = ${city ? (far ? '0.30' : '0.10') : (far ? '0.48' : '0.22')} + 0.30 * exp(-h * 0.075) + 0.20 * pow(max(dot(v, sun), 0.0), 6.0); col = mix(col, hz, clamp(fog, 0.0, 0.94));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` })
}
