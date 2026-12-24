/* 资源加载：几何 GLB（meshopt）+ 按画质档分级的 WebP 贴图 */
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { Probes, SUN_DIR, patch } from './shading.js'
import { Arsenal, LOOK } from './arsenal.js'

// 资源与页面同目录（public/next/ → …/next/）
let base = ''
const url = (p) => new URL(base + p, document.baseURI).href

/* 图片地址：在线版直接用网址，单文件版从内嵌数据生成 */
const blobs = {}
export function imageUrl(p) { const pack = globalThis.__nxFiles; return pack ? (blobs[p] ||= URL.createObjectURL(new Blob([Uint8Array.from(atob(pack[p]), (c) => c.charCodeAt(0))], { type: 'image/webp' }))) : url(p) }

export async function loadAssets(q, onProgress, from = '', guns = ['nx4', 'p9']) {
  base = from
  let done = 0, total = 0
  const track = (p) => { total++; return p.then((v) => { done++; onProgress(done / total); return v }) }
  const get = async (p, kind) => {
    const pack = globalThis.__nxFiles                  // 单文件试玩版把资源内嵌在页面里
    if (pack) return new Response(Uint8Array.from(atob(pack[p]), (c) => c.charCodeAt(0)))[kind]()
    const r = await fetch(url(p)); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r[kind]()
  }
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const glb = async (p) => gltf.parseAsync(await get(p, 'arrayBuffer'), '')
  const texture = async (p, { srgb = false, repeat = true, aniso = q.aniso } = {}) => {
    const bmp = await createImageBitmap(await get(p, 'blob'), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
    const t = new THREE.Texture(bmp)
    t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
    t.anisotropy = aniso; t.needsUpdate = true
    return t
  }
  if (globalThis.__nxFiles) q.tex = 'hi'
  const hi = q.tex === 'hi'
  const defs = await get('map/materials.json', 'json')
  for (const n in TWEAK) Object.assign(defs[n], TWEAK[n])
  for (const n in defs) if (GLASS.test(n)) { delete defs[n].diff; delete defs[n].nor; delete defs[n].arm }
  const names = new Map()
  for (const d of Object.values(defs)) { if (d.diff) names.set(d.diff, true); if (d.nor) names.set(d.nor, false); if (d.arm) names.set(d.arm, false) }
  const tex = {}
  const jobs = [...names].map(([n, srgb]) => track(texture(`map/${q.tex}/${n}.webp`, { srgb }).then((t) => { tex[n] = t })))
  const arsenal = new Arsenal(glb, q)
  const [map, enemy, arms, clips, lm, probes, sky, env] = await Promise.all([
    track(glb('map/map.glb')), track(glb(`enemy.${q.tex}.glb`)), track(glb(`arms.${q.tex}.glb`)),
    track(get('clips.json', 'json')), track(texture(hi ? 'map/lm.webp' : 'map/lm.lo.webp', { repeat: false, aniso: 1 })),
    track(get('map/probes.bin', 'arrayBuffer')), track(texture(`sky.${q.tex}.webp`, { aniso: 1 })), track(get('map/env.webp', 'blob').then(envTexture)), ...jobs, ...guns.map((g) => track(arsenal.load(g, 'fp'))), ...Object.keys(LOOK).map((g) => track(arsenal.load(g, 'tp'))),
  ])
  lm.generateMipmaps = false; lm.minFilter = THREE.LinearFilter
  sky.generateMipmaps = false; sky.minFilter = THREE.LinearFilter; sky.wrapT = THREE.ClampToEdgeWrapping
  return { map: buildMap(map.scene, defs, tex, lm, q), enemy, arms, arsenal, clips, probes: new Probes(new Uint8Array(probes)), sky: buildSky(sky), env }
}

/* 个别材质在实时画面里需要与离线预览不同的处理 */
const TWEAK = {
  dark_void: { c: [0.09, 0.085, 0.08] },
  plaster_worn: { diff: 'concrete_floor_02_diff', nor: 'concrete_floor_02_nor', arm: 'concrete_floor_02_arm', c: [0.95, 0.8, 0.62] },
  container_paint2: { diff: 'concrete_floor_02_diff', nor: undefined, arm: undefined, r: 0.55, c: [1.25, 0.30, 0.13] },
  wooden_military_crate: { c: [0.85, 1.0, 1.1] },
  plaster_teal: { c: [0.72, 0.92, 0.9] },
}
const GLASS = /windows_glass|facade_glass|camera_01_glass/
function buildMap(root, defs, tex, lm, q) {
  const cache = {}
  const group = new THREE.Group()
  group.position.set(-15, 0, 12)                  // Blender 原点在地图角落，游戏原点在中心
  root.updateMatrixWorld(true)
  const meshes = []
  root.traverse((o) => { if (o.isMesh) meshes.push(o) })
  for (const o of meshes) {
    const g = o.geometry, name = o.material.name, isLm = !!g.attributes.uv1, key = name + (isLm ? '|l' : '|v')
    if (isLm) { g.setAttribute('uv1x', g.attributes.uv1); g.deleteAttribute('uv1') }
    if (g.attributes.color) { g.setAttribute('irr', g.attributes.color); g.deleteAttribute('color') }
    const d = defs[name]
    if (!cache[key]) {
      const m = cache[key] = new THREE.MeshStandardMaterial({ name, color: new THREE.Color(...d.c), metalness: d.m, roughness: d.r, side: THREE.DoubleSide })
      if (d.diff) m.map = tex[d.diff]
      if (d.nor) m.normalMap = tex[d.nor]
      if (d.arm) { m.roughnessMap = tex[d.arm]; if (d.m) m.metalnessMap = tex[d.arm] }
      if (d.alpha === 'MASK') m.alphaTest = 0.45
      if (name.startsWith('decal')) { m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -2 }
      if (GLASS.test(name)) { m.color.set(0x0d1214); m.metalness = 0; m.roughness = 0.07; m.envMapIntensity = 1.6 }
      else if (/_glass$/.test(name)) { m.transparent = true; m.opacity = 0.35; m.roughness = 0.15 }
      if (name === 'bulb') { m.emissive.setRGB(1, 0.62, 0.28); m.emissiveIntensity = 7 }
      if (/lamp_02_bulb/.test(name)) { m.emissive.setRGB(1, 0.75, 0.45); m.emissiveIntensity = 2 }
      patch(m, isLm ? 'lightmap' : 'vertex', { taps: q.taps, lm: isLm ? lm : null })
    }
    o.material = cache[key]
    const mesh = new THREE.Mesh(g, cache[key])
    mesh.applyMatrix4(o.matrixWorld); mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.name = name
    group.add(mesh)
  }
  group.updateMatrixWorld(true)
  return group
}

/* 院子全景：8 位平方根编码 → 半浮点线性 */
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

/* 天空：把 HDR 里的太阳转到阳光方向上 */
function buildSky(map) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: true,
    uniforms: { map: { value: map }, sun: { value: SUN_DIR } },
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 d; uniform sampler2D map; uniform vec3 sun;
      #include <common>
      void main(){ vec3 n = normalize(d);
        float az = atan(-n.z, n.x) + ${((145.8 - 218) * Math.PI / 180).toFixed(4)};              // Blender 方位角
        vec2 uv = vec2(fract(1.0 - az / 6.2831853), 0.0);
        float v = asin(clamp(n.y, -1.0, 1.0)) / 3.14159265 + 0.5;
        uv.y = clamp((1.0 - v) / 0.55957, 0.0, 1.0);
        vec3 c = textureLod(map, uv, 0.0).rgb; c *= c * 4.0 * 1.7;
        float s = max(dot(n, sun), 0.0);
        c += vec3(1.0, 0.86, 0.68) * (smoothstep(0.99985, 0.99995, s) * 60.0 + pow(s, 900.0) * 3.0);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), m)
  s.frustumCulled = false; s.renderOrder = -10
  return s
}
