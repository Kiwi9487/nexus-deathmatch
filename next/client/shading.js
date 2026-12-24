/* 光照模型：阳光实时（静态阴影贴图只画一次 + 角色动态阴影），
 * 环境光来自离线路径追踪烘焙（建筑=光照贴图，道具=顶点，角色/手臂=探针网格）。 */
import * as THREE from 'three'

export const SUN_DIR = new THREE.Vector3(-0.6036, 0.6428, 0.4716).normalize()
export const IRR_SCALE = 3.0            // 与烘焙导出脚本的编码上限一致

export const CONTACTS = 5              // 同时有接触阴影的角色数

export const U = {
  nxSunMap: { value: null }, nxDynMap: { value: null }, nxDynMap2: { value: null },
  nxSunMat: { value: new THREE.Matrix4() }, nxDynMat: { value: new THREE.Matrix4() }, nxDynMat2: { value: new THREE.Matrix4() },
  nxDynOn: { value: 0 },
  nxChars: { value: Array.from({ length: CONTACTS }, () => new THREE.Vector4(0, -99, 0, 0)) },
  nxFlash: { value: new THREE.Vector4(0, 0, 0, 0) },
  nxTime: { value: 0 },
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
float nxTap(highp sampler2DShadow m, vec3 s, float r, float a){
  #if NX_TAPS > 1
  float v = 0.0;
  for (int i = 0; i < NX_TAPS; i++) {
    float f = sqrt((float(i) + 0.5) / float(NX_TAPS)) * r, t = float(i) * 2.39996 + a;
    v += texture(m, vec3(s.xy + vec2(cos(t), sin(t)) * f, s.z));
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
  float v = nxTap(nxSunMap, vec3(s.xy, s.z - 0.0002), 0.00085, a);
  #ifndef NX_NODYN
  if (nxDynOn > 0.5) {
    // 近处一张细的（自己和身边的人），远处一张粗的
    vec3 d = (nxDynMat * vec4(p, 1.0)).xyz * 0.5 + 0.5;
    if (all(greaterThan(d.xy, vec2(0.01))) && all(lessThan(d.xy, vec2(0.99)))) { if (d.z < 1.0) v = min(v, nxTap(nxDynMap, vec3(d.xy, d.z - 0.0012), 0.0045, a)); }
    else { d = (nxDynMat2 * vec4(p, 1.0)).xyz * 0.5 + 0.5; if (all(greaterThan(d.xy, vec2(0.005))) && all(lessThan(d.xy, vec2(0.995))) && d.z < 1.0) v = min(v, nxTap(nxDynMap2, vec3(d.xy, d.z - 0.0008), 0.0016, a)); }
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
  return e;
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
  radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * nxOcc;
#endif`

const END = `
#include <lights_fragment_end>
if (nxFlash.w > 0.0) {
  vec3 l = nxFlash.xyz - nxP; float d2 = dot(l, l);
  reflectedLight.directDiffuse += material.diffuseColor * vec3(1.0, 0.72, 0.42) * nxFlash.w * (0.25 + 0.75 * max(dot(nxWN, l * inversesqrt(d2)), 0.0)) / (d2 + 0.25);
}`

/* 给标准材质装上样板的光照。mode: 'lightmap' | 'vertex' | 'probe' */
export function patch(mat, mode, { taps = 1, lm = null, probe = null, rim = null, spec = 2.4, solo = false } = {}) {
  mat.defines = { ...mat.defines, NX_TAPS: taps, NX_SPEC: spec.toFixed(2), [{ lightmap: 'NX_LIGHTMAP', vertex: 'NX_VERTEX_IRR', probe: 'NX_PROBE' }[mode]]: '' }
  if (rim) mat.defines.NX_RIM = ''
  if (solo) mat.defines.NX_NODYN = ''                       // 第一人称模型不接收自己身体的影子
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U)
    if (lm) s.uniforms.nxLmMap = { value: lm }
    if (probe) s.uniforms.nxProbe = probe
    if (rim) s.uniforms.nxRim = rim
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + PARS_V).replace('#include <project_vertex>', '#include <project_vertex>' + MAIN_V)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>' + PARS_F + (rim ? '\nuniform vec4 nxRim;' : ''))
      .replace('#include <lights_fragment_begin>', `
        vec3 nxWN = inverseTransformDirection(normal, viewMatrix);
        vec3 nxGN = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
        const vec3 nxSunW = vec3(${SUN_DIR.toArray().map((v) => v.toFixed(5)).join(',')});
        ${DIR}`)
      .replace('#include <lights_fragment_maps>', MAPS)
      .replace('#include <lights_fragment_end>', END + (rim ? `
        { float f = pow(1.0 - clamp(dot(nonPerturbedNormal, geometryViewDir), 0.0, 1.0), 3.0); totalEmissiveRadiance += nxRim.rgb * nxRim.a * f; }` : ''))
  }
  mat.customProgramCacheKey = () => mode + taps + spec + (rim ? 'r' : '') + (solo ? 's' : '')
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
    this.cam = sunCamera(23, 20, 90)
    this.cam.position.copy(SUN_DIR).multiplyScalar(45); this.cam.lookAt(0, 0, 0); this.cam.updateMatrixWorld()
    this.dcam = sunCamera(3.4, 3.4, 40); this.dcam2 = sunCamera(15, 15, 90)
    U.nxSunMap.value = this.stat.depthTexture; U.nxDynMap.value = this.dyn.depthTexture; U.nxDynMap2.value = this.dyn2.depthTexture
    U.nxSunMat.value.copy(viewProj(this.cam))
    this.over = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false })
  }
  renderStatic(scene) {
    const swapped = []
    scene.traverse((o) => {
      if (!o.isMesh) return
      swapped.push([o, o.material])
      const m = o.material
      o.material = m.alphaTest ? new THREE.MeshBasicMaterial({ map: m.map, alphaTest: m.alphaTest, side: THREE.DoubleSide, colorWrite: false }) : this.over
      if (m.transparent) o.visible = false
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
  constructor(bytes) {
    this.d = new Float32Array(bytes.length)
    for (let i = 0; i < bytes.length; i++) { const v = bytes[i] / 255; this.d[i] = v * v * IRR_SCALE }
  }
  sample(x, z, out) {
    const gx = Math.min(28.999, Math.max(0, x + 14.5)), gy = Math.min(22.999, Math.max(0, 11.5 - z))
    const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0, D = this.d
    for (let f = 0; f < 6; f++) for (let c = 0; c < 3; c++) {
      const i = (y0 * 30 + x0) * 18 + f * 3 + c
      const v = (D[i] * (1 - fx) + D[i + 18] * fx) * (1 - fy) + (D[i + 540] * (1 - fx) + D[i + 558] * fx) * fy
      out[f].setComponent(c, v)
    }
  }
}
export const probeUniform = () => ({ value: Array.from({ length: 6 }, () => new THREE.Vector3(0.4, 0.4, 0.4)) })
