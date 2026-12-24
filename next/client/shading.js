/* 光照模型：阳光实时（静态阴影贴图只画一次 + 角色动态阴影），
 * 环境光来自离线路径追踪烘焙（建筑=光照贴图，道具=顶点，角色/手臂=探针网格）。 */
import * as THREE from 'three'

export const SUN_DIR = new THREE.Vector3(-0.6036, 0.6428, 0.4716).normalize()      // 指向太阳；换地图时原地改写
export const IRR_SCALE = 3.0            // 与烘焙导出脚本的编码上限一致

export const CONTACTS = 5              // 同时有接触阴影的角色数

export const U = {
  nxSunMap: { value: null }, nxDynMap: { value: null }, nxDynMap2: { value: null },
  nxSunMat: { value: new THREE.Matrix4() }, nxDynMat: { value: new THREE.Matrix4() }, nxDynMat2: { value: new THREE.Matrix4() },
  nxDynOn: { value: 0 },
  nxChars: { value: Array.from({ length: CONTACTS }, () => new THREE.Vector4(0, -99, 0, 0)) },
  nxFlash: { value: new THREE.Vector4(0, 0, 0, 0) },
  nxTime: { value: 0 }, nxSunW: { value: SUN_DIR }, nxSunK: { value: new THREE.Vector3(0.00085, 0.00098, 0.0002) },
  nxNoise: { value: null }, nxWet: { value: 0 },
  nxAmb: { value: 1 }, nxFog: { value: new THREE.Vector4(0.6, 0.7, 0.8, 0) },
}

/* 无缝噪声贴图（两组不同频率的分形噪声），打散重复的贴图、划出水洼 */
function noiseTexture(N = 256) {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), sum = [0, 1].map(() => new Float32Array(N * N))
  sum.forEach((o, ch) => {
    for (let f = ch ? 7 : 4, a = 1; f <= 64; f *= 2, a *= ch ? 0.62 : 0.5) {
      const g = Float32Array.from({ length: f * f }, rnd)
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const X = x / N * f, Y = y / N * f, i = X | 0, j = Y | 0, u = (X - i) ** 2 * (3 - 2 * (X - i)), v = (Y - j) ** 2 * (3 - 2 * (Y - j)), q = (a, b) => g[(b % f) * f + a % f]
        o[y * N + x] += a * ((q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v)
      }
    }
  })
  // 按名次重排，让数值均匀分布在 0-1：阈值直接等于覆盖面积
  const d = new Uint8Array(N * N * 4).fill(255)
  sum.forEach((o, ch) => { const r = Uint32Array.from(o.keys()).sort((a, b) => o[a] - o[b]); r.forEach((i, k) => { d[i * 4 + ch] = k / r.length * 255 }) })
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true
  return t
}

const PARS_V = `
varying vec3 nxP;
#ifdef NX_VERTEX_IRR
attribute vec3 irr; varying vec3 nxIrrV;
#endif
#ifdef NX_LIGHTMAP
attribute vec2 uv1x; varying vec2 nxLm;
#endif`
const MAIN_V = `
{ vec4 q = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
q = instanceMatrix * q;
#endif
nxP = (modelMatrix * q).xyz; }
#ifdef NX_VERTEX_IRR
nxIrrV = irr * irr * ${IRR_SCALE.toFixed(1)};
#endif
#ifdef NX_LIGHTMAP
nxLm = uv1x;
#endif`

const PARS_F = `
varying vec3 nxP;
uniform highp sampler2DShadow nxSunMap;
#ifndef NX_NODYN
uniform highp sampler2DShadow nxDynMap; uniform highp sampler2DShadow nxDynMap2; uniform mat4 nxDynMat2;
#endif
uniform mat4 nxSunMat; uniform mat4 nxDynMat; uniform float nxDynOn;
uniform vec3 nxSunW; uniform vec3 nxSunK; uniform vec4 nxFog; uniform float nxAmb;
uniform vec4 nxChars[${CONTACTS}]; uniform vec4 nxFlash;
#ifdef NX_VERTEX_IRR
varying vec3 nxIrrV;
#endif
#ifdef NX_LIGHTMAP
varying vec2 nxLm; uniform sampler2D nxLmMap;
#endif
#ifdef NX_PROBE
uniform vec3 nxProbe[6];
#endif
float nxIGN(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float nxTap(highp sampler2DShadow m, vec3 s, vec2 r, float a){
  #if NX_TAPS > 1
  float v = 0.0;
  for (int i = 0; i < NX_TAPS; i++) {
    float f = sqrt((float(i) + 0.5) / float(NX_TAPS)) * 1.0, t = float(i) * 2.39996 + a;
    v += texture(m, vec3(s.xy + vec2(cos(t), sin(t)) * f * r, s.z));
  }
  return v / float(NX_TAPS);
  #else
  return texture(m, s);
  #endif
}
float nxSunVis(vec3 n, float ndl){
  float a = nxIGN(gl_FragCoord.xy) * 6.2831853;
  vec3 p = nxP + n * mix(0.035, 0.012, clamp(ndl, 0.0, 1.0));
  vec3 s = (nxSunMat * vec4(p, 1.0)).xyz * 0.5 + 0.5;
  float v = 1.0;
  if (all(greaterThan(s.xy, vec2(0.0))) && all(lessThan(s.xy, vec2(1.0)))) v = nxTap(nxSunMap, vec3(s.xy, s.z - nxSunK.z), nxSunK.xy, a);
  #ifndef NX_NODYN
  if (nxDynOn > 0.5) {
    // 近处一张细的（自己和身边的人），远处一张粗的
    vec3 d = (nxDynMat * vec4(p, 1.0)).xyz * 0.5 + 0.5;
    if (all(greaterThan(d.xy, vec2(0.01))) && all(lessThan(d.xy, vec2(0.99)))) { if (d.z < 1.0) v = min(v, nxTap(nxDynMap, vec3(d.xy, d.z - 0.0012), vec2(0.0045), a)); }
    else { d = (nxDynMat2 * vec4(p, 1.0)).xyz * 0.5 + 0.5; if (all(greaterThan(d.xy, vec2(0.005))) && all(lessThan(d.xy, vec2(0.995))) && d.z < 1.0) v = min(v, nxTap(nxDynMap2, vec3(d.xy, d.z - 0.0008), vec2(0.0016), a)); }
  }
  #endif
  return v;
}
vec3 nxAmbient(vec3 n){
  #if defined(NX_LIGHTMAP)
  vec3 e = texture2D(nxLmMap, nxLm).rgb; e *= e * ${IRR_SCALE.toFixed(1)};
  #elif defined(NX_VERTEX_IRR)
  vec3 e = nxIrrV;
  #elif defined(NX_PROBE)
  vec3 q = n * n;
  vec3 e = q.x * (n.x > 0.0 ? nxProbe[0] : nxProbe[1]) + q.y * (n.y > 0.0 ? nxProbe[2] : nxProbe[3]) + q.z * (n.z > 0.0 ? nxProbe[4] : nxProbe[5]);
  #else
  vec3 e = vec3(0.4);
  #endif
  return e * nxAmb;
}
#ifndef NX_PROBE
float nxContact(){
  float o = 1.0;
  for (int i = 0; i < ${CONTACTS}; i++) {
    vec4 c = nxChars[i]; vec3 d = nxP - c.xyz;
    float k = smoothstep(0.62, 0.05, length(d.xz)) * smoothstep(1.3, 0.0, abs(d.y));
    o *= 1.0 - 0.72 * c.w * k;
  }
  return o;
}
#endif`

/* 墙面和地面的真实痕迹：大面积明暗不匀、墙脚积灰、地面潮湿和水洼 */
const SURFACE = `
#include <normal_fragment_maps>
{
  vec3 g = inverseTransformDirection(nonPerturbedNormal, viewMatrix), a = abs(g);
  vec2 q = a.y > 0.6 ? nxP.xz : (a.x > a.z ? nxP.zy : nxP.xy);
  vec2 n1 = texture2D(nxNoise, q * 0.045).rg, n2 = texture2D(nxNoise, q * 0.31 + 0.37).rg;
  diffuseColor.rgb *= 1.0 + (n1.r * 0.6 + n2.g * 0.4 - 0.5) * 0.36;
  roughnessFactor = clamp(roughnessFactor + (n2.r - 0.5) * 0.16, 0.05, 1.0);
  float foot = (1.0 - smoothstep(0.05, 0.35 + 0.7 * n2.r, nxP.y)) * (1.0 - smoothstep(0.3, 0.7, a.y));
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.60, 0.56, 0.50), foot);
  #ifdef NX_WET
  float open = smoothstep(0.17, 0.33, dot(texture2D(nxLmMap, nxLm).rgb, vec3(0.3333)));      // 屋檐和室内淋不到雨
  float up = smoothstep(0.93, 0.99, g.y), h = n1.g * 0.72 + n2.r * 0.28 + (dot(normal, nonPerturbedNormal) - 0.97) * 0.8, T = 1.0 - nxWet;
  float damp = smoothstep(T - 0.16, T + 0.02, h) * up * open; float pool = nxPool = smoothstep(T, T + 0.035, h) * up * open;
  diffuseColor.rgb *= mix(1.0, 0.5, damp);
  roughnessFactor = mix(mix(roughnessFactor, roughnessFactor * 0.68, damp), 0.035, pool);
  normal = normalize(mix(normal, nonPerturbedNormal, pool * 0.985));
  #endif
}`

const DIR = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  `getDirectionalLightInfo( directionalLight, directLight );
   directLight.color *= nxSunVis(nxGN, dot(nxGN, nxSunW));`)

const MAPS = `
#if defined( RE_IndirectDiffuse )
  vec3 nxE = nxAmbient(nxWN);
  #ifndef NX_PROBE
  // 烘焙只存了几何法线的结果，用细节法线把凹凸感补回来
  nxE *= clamp(1.0 + dot(nxWN - nxGN, vec3(0.0, 0.55, 0.0) + nxGN * 0.9), 0.35, 1.5) * nxContact();
  #endif
  irradiance += nxE * (PI * 1.2);
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  float nxOcc = clamp(dot(nxE, vec3(0.3, 0.5, 0.2)) * NX_SPEC, 0.02, 1.0);
  vec3 nxR = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
  #ifdef NX_WET
  nxR = mix(nxR, vec3(dot(nxR, vec3(0.3, 0.55, 0.15))) * vec3(0.92, 0.98, 1.06), nxPool * 0.75);      // 全景只在一处拍，水洼里别映出不在场的颜色
  #endif
  radiance += nxR * nxOcc;
#endif`

const END = `
#include <lights_fragment_end>
if (nxFlash.w > 0.0) {
  vec3 l = nxFlash.xyz - nxP; float d2 = dot(l, l);
  reflectedLight.directDiffuse += material.diffuseColor * vec3(1.0, 0.72, 0.42) * nxFlash.w * (0.25 + 0.75 * max(dot(nxWN, l * inversesqrt(d2)), 0.0)) / (d2 + 0.25);
}`

/* 空气透视：远处的东西慢慢融进地平线的颜色，朝太阳方向更亮 */
export const HAZE = `
{ vec3 q = nxP - cameraPosition; float d = length(q), k = 1.0 - exp(-d * nxFog.w);
  outgoingLight = mix(outgoingLight, nxFog.rgb * (1.0 + 0.9 * pow(max(dot(q / d, nxSunW), 0.0), 8.0)), k); }
`

/* 给标准材质装上样板的光照。mode: 'lightmap' | 'vertex' | 'probe' */
export function patch(mat, mode, { taps = 1, lm = null, probe = null, rim = null, spec = 2.4, solo = false, surface = false, wet = false } = {}) {
  mat.defines = { ...mat.defines, NX_TAPS: taps, NX_SPEC: spec.toFixed(2), [{ lightmap: 'NX_LIGHTMAP', vertex: 'NX_VERTEX_IRR', probe: 'NX_PROBE' }[mode]]: '' }
  if (rim) mat.defines.NX_RIM = ''
  if (wet) mat.defines.NX_WET = ''
  if (surface) U.nxNoise.value ||= noiseTexture()
  if (solo) mat.defines.NX_NODYN = ''                       // 第一人称模型不接收自己身体的影子
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U)
    if (lm) s.uniforms.nxLmMap = { value: lm }
    if (probe) s.uniforms.nxProbe = probe
    if (rim) s.uniforms.nxRim = rim
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + PARS_V).replace('#include <project_vertex>', '#include <project_vertex>' + MAIN_V)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>' + PARS_F + (rim ? '\nuniform vec4 nxRim;' : '') + (surface ? '\nuniform sampler2D nxNoise; uniform float nxWet; float nxPool = 0.0;' : ''))
      .replace('#include <normal_fragment_maps>', surface ? SURFACE : '#include <normal_fragment_maps>')
      .replace('#include <lights_fragment_begin>', `
        vec3 nxWN = inverseTransformDirection(normal, viewMatrix);
        vec3 nxGN = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
        ${DIR}`)
      .replace('#include <lights_fragment_maps>', MAPS)
      .replace('#include <opaque_fragment>', solo ? '#include <opaque_fragment>' : HAZE + '#include <opaque_fragment>')
      .replace('#include <lights_fragment_end>', END + (rim ? `
        { float f = pow(1.0 - clamp(dot(nonPerturbedNormal, geometryViewDir), 0.0, 1.0), 3.0); totalEmissiveRadiance += nxRim.rgb * nxRim.a * f; }` : ''))
  }
  mat.customProgramCacheKey = () => mode + taps + spec + (rim ? 'r' : '') + (solo ? 's' : '') + (surface ? 'f' : '') + (wet ? 'w' : '')
  return mat
}

/* ---------- 阴影 ---------- */
function shadowTarget(size) {
  const t = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, generateMipmaps: false })
  t.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType)
  t.depthTexture.compareFunction = THREE.LessEqualCompare
  t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.LinearFilter
  return t
}
function sunCamera(halfW, halfH, depth) {
  const c = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0, depth)
  c.up.set(0, 1, 0)
  return c
}
const viewProj = (c) => new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)

export class Shadows {
  constructor(renderer, size) {
    this.r = renderer
    this.stat = shadowTarget(size); this.dyn = shadowTarget(size >= 4096 ? 1536 : 1024); this.dyn2 = shadowTarget(size >= 4096 ? 2048 : 1024)
    this.dcam = sunCamera(3.4, 3.4, 40); this.dcam2 = sunCamera(15, 15, 90)
    U.nxSunMap.value = this.stat.depthTexture; U.nxDynMap.value = this.dyn.depthTexture; U.nxDynMap2.value = this.dyn2.depthTexture
    this.over = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false })
  }
  /* 让静态阴影贴图刚好罩住整张地图（含四周建筑），阳光斜射时也不浪费精度 */
  fit([sx, sz]) {
    const c = sunCamera(1, 1, 200), v = new THREE.Vector3(), x = sx / 2 + 1.5, z = sz / 2 + 1.5
    c.position.copy(SUN_DIR).multiplyScalar(100); c.lookAt(0, 0, 0); c.updateMatrixWorld()
    const b = new THREE.Box3()
    for (const a of [-x, x]) for (const y of [0, 10]) for (const d of [-z, z]) b.expandByPoint(v.set(a, y, d).applyMatrix4(c.matrixWorldInverse))
    Object.assign(c, { left: b.min.x, right: b.max.x, bottom: b.min.y, top: b.max.y }); c.updateProjectionMatrix()
    this.cam = c; U.nxSunMat.value.copy(viewProj(c))
    U.nxSunK.value.set(0.039 / (b.max.x - b.min.x), 0.039 / (b.max.y - b.min.y), 0.018 / 200)
  }
  renderStatic(scene) {
    const swapped = []
    scene.traverse((o) => {
      if (!o.isMesh) return
      swapped.push([o, o.material])
      const m = o.material
      o.material = m.alphaTest ? new THREE.MeshBasicMaterial({ map: m.map, alphaTest: m.alphaTest, side: THREE.DoubleSide, colorWrite: false }) : this.over
      if (m.transparent || o.userData.noCast) o.visible = false
    })
    this._draw(this.stat, scene, this.cam)
    for (const [o, m] of swapped) { o.material = m; o.visible = true }
  }
  /* 角色阴影：near 以自己为中心，far 覆盖前方一大片。roots 是要投影的角色 */
  renderDynamic(roots, near, far) {
    U.nxDynOn.value = roots.length ? 1 : 0
    if (!roots.length) return
    const swap = []
    for (const root of roots) root.traverse((o) => { if (o.isMesh) { swap.push([o, o.material, o.visible]); o.material = this.over; if (o.userData.shadowOnly) o.visible = true; if (o.userData.noShadow) o.visible = false } })
    for (const [t, c, at, mat, half] of [[this.dyn, this.dcam, near, U.nxDynMat, 3.4], [this.dyn2, this.dcam2, far, U.nxDynMat2, 15]]) {
      const h = c === this.dcam ? 14 : 40
      c.position.copy(at).addScaledVector(SUN_DIR, h); c.lookAt(at); c.updateMatrixWorld()
      mat.value.copy(viewProj(c))
      this._draw(t, roots.filter((r) => Math.hypot(r.position.x - at.x, r.position.z - at.z) < half * 1.5 + 1), c)
    }
    for (const [o, m, v] of swap) { o.material = m; o.visible = v }
  }
  _draw(target, scene, cam) {
    const r = this.r, prev = r.getRenderTarget(), auto = r.autoClear
    r.autoClear = true
    r.setRenderTarget(target); r.clear(); r.autoClear = false; for (const s of Array.isArray(scene) ? scene : [scene]) r.render(s, cam); r.setRenderTarget(prev); r.autoClear = auto
  }
}

/* ---------- 探针网格 ---------- */
export class Probes {
  set(bytes, [w, h]) {
    this.w = w; this.h = h
    this.d = new Float32Array(bytes.length)
    for (let i = 0; i < bytes.length; i++) { const v = bytes[i] / 255; this.d[i] = v * v * IRR_SCALE }
  }
  sample(x, z, out) {
    const W = this.w, H = this.h, gx = Math.min(W - 1.001, Math.max(0, x + W / 2 - 0.5)), gy = Math.min(H - 1.001, Math.max(0, H / 2 - 0.5 - z))
    const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0, D = this.d, row = W * 18
    for (let f = 0; f < 6; f++) for (let c = 0; c < 3; c++) {
      const i = (y0 * W + x0) * 18 + f * 3 + c
      const v = (D[i] * (1 - fx) + D[i + 18] * fx) * (1 - fy) + (D[i + row] * (1 - fx) + D[i + row + 18] * fx) * fy
      out[f].setComponent(c, v)
    }
  }
}
export const probeUniform = () => ({ value: Array.from({ length: 6 }, () => new THREE.Vector3(0.4, 0.4, 0.4)) })
