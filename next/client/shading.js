/* 光照模型：阳光实时（静态阴影贴图只画一次 + 角色动态阴影），
 * 环境光来自离线路径追踪烘焙（建筑=光照贴图，道具=顶点，角色/手臂=探针网格）。 */
import * as THREE from 'three'
import { visible } from './perf.js'

export const SUN_DIR = new THREE.Vector3(-0.6036, 0.6428, 0.4716).normalize()      // 指向太阳；换地图时原地改写
export const IRR_SCALE = 3.0            // 与烘焙导出脚本的编码上限一致

export const CONTACTS = 5              // 同时有接触阴影的角色数

export const U = {
  nxSunMap: { value: null }, nxDynMap: { value: null }, nxDynMap2: { value: null },
  nxSunMat: { value: new THREE.Matrix4() }, nxDynMat: { value: new THREE.Matrix4() }, nxDynMat2: { value: new THREE.Matrix4() },
  nxDynOn: { value: 0 }, nxSelfMap: { value: null }, nxSelfMat: { value: new THREE.Matrix4() },
  nxChars: { value: Array.from({ length: CONTACTS }, () => new THREE.Vector4(0, -99, 0, 0)) },
  nxFlash: { value: new THREE.Vector4(0, 0, 0, 0) },
  nxTime: { value: 0 }, nxSunW: { value: SUN_DIR }, nxSunK: { value: new THREE.Vector3(0.00085, 0.00098, 0.0002) },
  nxBlk: { value: null }, nxNoise: { value: null }, nxWet: { value: 0 }, nxLit: { value: 0 },
  nxPrev: { value: null }, nxPrevVP: { value: new THREE.Matrix4() }, nxPrevOn: { value: 0 },
  nxStage: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, nxStageC: { value: [0, 1, 2].map(() => new THREE.Color()) },      // 主菜单给人物单独打的三盏灯，w 为 0 时关着
  nxGore: { value: null }, nxGoreD: { value: null }, nxGoreT: { value: 0 },      // 血迹：形状图集、查找表、当前时刻（见 blood.js）
  nxAmb: { value: 1 }, nxFog: { value: new THREE.Vector4(0.6, 0.7, 0.8, 0) },
}

export const noise = () => (U.nxNoise.value ||= noiseTexture())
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
  U.noise = { d, N }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true
  return t
}

/* 地面哪里露天，半米一格，由 mapfix.mjs 从光照贴图算出 */
let sky = null
export const setOpen = (bytes, [w, h]) => { sky = bytes && { d: new Uint8Array(bytes), w: w * 2, h: h * 2 } }
/* 这个地方有没有积水：和着色器用同一张噪声贴图、同一份光照，踩水声、水花才和看到的水洼对得上 */
export function puddle(x, z) {
  const wet = U.nxWet.value; if (!wet || !sky) return false
  const c = Math.floor(x * 2 + sky.w / 2), r = Math.floor(z * 2 + sky.h / 2), b = r * sky.w + c; if (c < 0 || r < 0 || c >= sky.w || r >= sky.h || !(sky.d[b >> 3] >> (b & 7) & 1)) return false
  U.nxNoise.value ||= noiseTexture(); const { d, N } = U.noise, at = (u, v, c) => { u = (u - Math.floor(u)) * N - 0.5; v = (v - Math.floor(v)) * N - 0.5; const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, q = (a, b) => d[(((b + N) % N) * N + (a + N) % N) * 4 + c]; return ((q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - g) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * g) / 255 }
  return at(x * 0.045, z * 0.045, 1) * 0.72 + at(x * 0.31 + 0.37, z * 0.31 + 0.37, 0) * 0.28 > 1 - wet + 0.01
}

const PARS_V = `
#ifdef NX_SWAY
uniform float nxTime;
#endif
varying vec3 nxP;
#ifdef NX_VERTEX_IRR
attribute vec3 irr; varying vec3 nxIrrV;
#endif
#ifdef NX_LIGHTMAP
attribute vec2 uv1x; varying vec2 nxLm;
#endif
#ifdef NX_AO
attribute vec4 ao; varying float nxAo;
#endif`
const SWAY = `
#if defined( NX_SWAY ) && defined( USE_INSTANCING )
{ float k = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z, h = max(transformed.y, 0.0); transformed.xz += h * h * 0.16 * vec2(sin(nxTime * 1.3 + k + transformed.x * 5.0), sin(nxTime * 1.7 + k * 2.0 + transformed.z * 6.0)); }
#endif
`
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
#endif
#ifdef NX_AO
nxAo = ao.x;
#endif`

const PARS_F = `
varying vec3 nxP;
uniform highp sampler2DShadow nxSunMap;
#ifndef NX_NODYN
uniform highp sampler2DShadow nxDynMap; uniform highp sampler2DShadow nxDynMap2; uniform mat4 nxDynMat2;
#endif
#ifdef NX_SELF
uniform highp sampler2DShadow nxSelfMap; uniform mat4 nxSelfMat;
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
uniform vec3 nxProbe[6]; uniform vec4 nxProbeAt; uniform vec3 nxProbeG; uniform vec4 nxStage[3]; uniform vec3 nxStageC[3];
#endif
#ifdef NX_AO
varying float nxAo;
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
#ifdef NX_PCSS
#define NX_BLK (NX_TAPS > 8 ? 11 : 7)      // 找遮挡物时方向固定，不抖：抖了细杆子的影子会冒麻点
uniform highp sampler2D nxBlk;
#endif
float nxSunVis(vec3 n, float ndl){
  float a = nxIGN(gl_FragCoord.xy) * 6.2831853;
  vec3 p = nxP + n * mix(0.035, 0.012, clamp(ndl, 0.0, 1.0));
  vec3 s = (nxSunMat * vec4(p, 1.0)).xyz * 0.5 + 0.5;
  float v = 1.0;
  if (all(greaterThan(s.xy, vec2(0.0))) && all(lessThan(s.xy, vec2(1.0)))) {
  #ifdef NX_PCSS
    // 影子离投影物越远越柔：先找遮挡物的平均深度，再决定模糊半径（nxSunK.xy 对应 3.9 厘米，深度范围 200 米）
    float b = 0.0, k = 0.0;
    for (int i = 0; i < NX_BLK; i++) { float f = sqrt((float(i) + 0.5) / float(NX_BLK)), t = float(i) * 2.39996; float d = texture2D(nxBlk, s.xy + vec2(cos(t), sin(t)) * f * nxSunK.xy * 9.0).r; if (d < s.z - 0.0009) { b += d; k += 1.0; } }
    if (k > 0.5) { float w = clamp((s.z - b / k) * 200.0 * 0.016, 0.018, 0.34); v = nxTap(nxSunMap, vec3(s.xy, s.z - nxSunK.z - w * 0.0022 * (2.0 - clamp(ndl, 0.0, 1.0))), nxSunK.xy * (w / 0.039), a); }
  #else
    v = nxTap(nxSunMap, vec3(s.xy, s.z - nxSunK.z), nxSunK.xy, a);
  #endif
  }
  #ifdef NX_SELF
  {
    // 枪和手互相投下的影子：专用的一张小图，每个像素不到一毫米
    vec3 d = (nxSelfMat * vec4(nxP + n * mix(0.006, 0.0022, clamp(ndl, 0.0, 1.0)), 1.0)).xyz * 0.5 + 0.5;
    if (all(greaterThan(d.xy, vec2(0.01))) && all(lessThan(d.xy, vec2(0.99))) && d.z < 1.0) v = min(v, nxTap(nxSelfMap, vec3(d.xy, d.z - 0.0009), vec2(0.0032), a));
  }
  #endif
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
#ifdef NX_PROBE
/* 六个方向的环境光。同一个人身上也有明暗：朝门口、朝亮墙那一侧亮（nxProbeG 是明暗每米变多少），贴近地面朝下的面被自己挡住 */
vec3 nxCube(vec3 n){
  vec3 q = n * n;
  vec3 e = q.x * (n.x > 0.0 ? nxProbe[0] : nxProbe[1]) + q.y * (n.y > 0.0 ? nxProbe[2] : nxProbe[3]) + q.z * (n.z > 0.0 ? nxProbe[4] : nxProbe[5]);
  vec3 d = nxP - nxProbeAt.xyz; return e * mix(1.0, clamp(1.0 + dot(d, nxProbeG), 0.45, 1.7) * (1.0 - 0.55 * smoothstep(-0.55, -1.0, d.y) * smoothstep(0.35, -0.6, n.y)), nxProbeAt.w);
}
#endif
vec3 nxAmbient(vec3 n){
  #if defined(NX_LIGHTMAP)
  vec3 e = texture2D(nxLmMap, nxLm).rgb; e *= e * ${IRR_SCALE.toFixed(1)};
  #elif defined(NX_VERTEX_IRR)
  vec3 e = max(nxIrrV, vec3(0.0));
  #elif defined(NX_PROBE)
  vec3 e = nxCube(n);
  #else
  vec3 e = vec3(0.4);
  #endif
  #ifdef NX_PROBE
  const float up = 1.2;      // 人多补一点：站在拱廊、门洞里也要看得出五官和装备，不是一团黑
  #else
  const float up = 0.5;
  #endif
  return e * nxAmb * (1.0 + up * exp(-9.0 * dot(e, vec3(0.3, 0.55, 0.15))));      // 烘焙只算了有限几次反弹，最暗的角落补回后面那些次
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

/* 水面倒影：沿反射方向在上一帧画面里找第一个挡住的东西。返回颜色和可信度，找不到就由全景补上 */
export const SSR = (steps) => `
uniform sampler2D nxPrev; uniform mat4 nxPrevVP; uniform float nxPrevOn; float nxFar;     // 反射光线走了多远（米）
vec4 nxTexel(vec2 u){ ivec2 z = textureSize(nxPrev, 0); return texelFetch(nxPrev, clamp(ivec2(u * vec2(z)), ivec2(0), z - 1), 0); }
float nxDeep(vec2 u){ return nxTexel(u).a; }     // 深度不能插值，否则物体边缘会冒出假的命中点
vec4 nxMirror(vec3 p, vec3 r, float j){
  nxFar = 1e3; if (nxPrevOn < 0.5) return vec4(0.0);
  // 在屏幕上等距前进，深度按 1/w 插值；每一步都用整段深度去比，细柱子也不会漏
  vec4 A = nxPrevVP * vec4(p, 1.0), B = nxPrevVP * vec4(p + r * 60.0, 1.0); if (B.w < 0.1 || A.w < 0.05) return vec4(0.0);
  vec3 a = vec3(A.xy / A.w * 0.5 + 0.5, 1.0 / A.w), b = vec3(B.xy / B.w * 0.5 + 0.5, 1.0 / B.w); vec2 u = b.xy - a.xy; u = mix(u, vec2(1e-5), lessThan(abs(u), vec2(1e-5)));
  vec2 l = (step(0.0, u) - a.xy) / u; float m = clamp(min(l.x, l.y), 0.0, 1.0), s0 = 0.0, z0 = A.w, s = 0.0, sure = 1.0, dp = 1e4; bool hit = false, seen = false; vec2 guess = vec2(0.0);
  for (int i = 0; i < ${steps}; i++) {
    float f = (float(i) + 0.3 + 0.7 * j) / ${steps.toFixed(1)}; s = m * f * (0.45 + 0.55 * f); vec3 q = mix(a, b, s); float z = 1.0 / q.z, d = nxDeep(q.xy);
    if (z > d * 1.003 + 0.02 && z0 < d + 0.7) { hit = true; sure = 1.0 - smoothstep(0.15, 0.7, z0 - d); break; }
    if (!seen && z > d + 0.7 && z0 > dp + 0.3 && d > dp + 0.7) { seen = true; guess = q.xy; }      // 从柱子后面钻出来时已经越过了后面的墙：就近取那面墙的颜色
    s0 = s; z0 = z; dp = d;
  }
  vec2 uv;
  if (hit) { for (int i = 0; i < 5; i++) { float n = (s0 + s) * 0.5; vec3 q = mix(a, b, n); uv = q.xy; if (1.0 / q.z > nxDeep(uv) * 1.003 + 0.02) s = n; else s0 = n; } float n = 1.0 / mix(a.z, b.z, s), d = nxDeep(mix(a, b, s).xy); sure *= 1.0 - smoothstep(0.02, 0.05, abs(n - d) / (d + 4.0)); uv = mix(a, b, s).xy; nxFar = 60.0 * s * b.z / mix(a.z, b.z, s); }     // 收敛处深度对不上，就是擦着物体边缘过去的，不算
  else if (seen) { uv = guess; sure = 0.9; nxFar = 20.0; }
  else { vec4 c = nxPrevVP * vec4(r, 0.0); if (c.w <= 0.0) return vec4(0.0); uv = c.xy / c.w * 0.5 + 0.5; if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0))) || nxDeep(uv) < 400.0) return vec4(0.0); }
  vec2 e = smoothstep(vec2(0.0), vec2(0.09), uv) * smoothstep(vec2(0.0), vec2(0.09), 1.0 - uv);
  return vec4(min(hit || seen ? textureLod(nxPrev, uv, 0.0).rgb : nxTexel(uv).rgb, vec3(10.0)), e.x * e.y * sure);
}`

/* 墙面和地面的真实痕迹：大面积明暗不匀、墙脚积灰、地面潮湿和水洼 */
const SURFACE = `
#include <normal_fragment_maps>
{
  vec3 g = inverseTransformDirection(nonPerturbedNormal, viewMatrix), a = abs(g);
  vec2 q = a.y > 0.6 ? nxP.xz : (a.x > a.z ? nxP.zy : nxP.xy);
  vec2 n1 = texture2D(nxNoise, q * 0.045).rg, n2 = texture2D(nxNoise, q * 0.31 + 0.37).rg;
  { vec3 c = diffuseColor.rgb; float m = max(c.r, max(c.g, c.b)), t = 1.0 - min(c.r, min(c.g, c.b)) / max(m, 1e-3); diffuseColor.rgb = mix(c, vec3(dot(c, vec3(0.30, 0.59, 0.11))), smoothstep(0.55, 1.0, t) * (0.26 + 0.16 * n1.g) * smoothstep(0.62, 0.86, roughnessFactor)); }      // 真实的灰泥和砖瓦久经日晒，没有这么艳
  diffuseColor.rgb *= 1.0 + (n1.r * 0.6 + n2.g * 0.4 - 0.5) * 0.36;
  roughnessFactor = clamp(roughnessFactor + (n2.r - 0.5) * 0.16, 0.05, 1.0);
  float foot = (1.0 - smoothstep(0.05, 0.35 + 0.7 * n2.r, nxP.y)) * (1.0 - smoothstep(0.3, 0.7, a.y));
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.60, 0.56, 0.50), foot);
  #if defined(NX_LIGHTMAP)
  float nxOpen = dot(texture2D(nxLmMap, nxLm).rgb, vec3(0.3333));
  #elif defined(NX_VERTEX_IRR)
  float nxOpen = dot(nxIrrV, vec3(0.3333));
  #else
  float nxOpen = 1.0;
  #endif
  if (a.y < 0.3) {                                 // 雨水年复一年冲下来的竖痕，粗细深浅不一，往下渐淡
    vec2 w = vec2(q.x + (n2.g - 0.5) * 0.05, q.y);
    float r = texture2D(nxNoise, vec2(w.x * 0.9, w.y * 0.035 + 0.2)).g * 0.45 + texture2D(nxNoise, vec2(w.x * 3.7, w.y * 0.06)).r * 0.3 + texture2D(nxNoise, q * vec2(1.7, 0.9)).g * 0.25;
    float k = smoothstep(0.48, 0.80, r) * smoothstep(0.17, 0.32, nxOpen) * smoothstep(0.25, 0.75, n1.r + 0.12) * (0.45 + 0.55 * n2.r);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.63, 0.58), k); roughnessFactor = min(1.0, roughnessFactor + 0.08 * k);
  }
  float near = 1.0 - smoothstep(1.2, 5.0, distance(nxP, cameraPosition));
  if (near > 0.01) {                               // 贴近看时补上细颗粒和微小起伏，贴图不会糊成一片
    vec2 u = q * 2.9, e = vec2(0.0035, 0.0); float h0 = textureLod(nxNoise, u, 0.0).g, m = textureLod(nxNoise, q * 9.7, 0.0).g;
    diffuseColor.rgb *= 1.0 + (h0 * 0.45 + m * 0.55 - 0.5) * 0.30 * near;
    vec2 d = vec2(textureLod(nxNoise, u + e.xy, 0.0).g, textureLod(nxNoise, u + e.yx, 0.0).g) - h0;
    vec3 w = a.y > 0.6 ? vec3(d.x, 0.0, d.y) : (a.x > a.z ? vec3(0.0, d.y, d.x) : vec3(d.x, d.y, 0.0));
    normal = normalize(normal - (viewMatrix * vec4(w, 0.0)).xyz * 0.9 * near);
  }
  #ifdef NX_SLAB
  if (a.y > 0.6) {                                 // 大块混凝土：浇筑缝、每块深浅不一、裂纹、油渍
    float seam = 0.0;
    #if NX_SLAB > 0
    vec2 z = q / float(NX_SLAB), c = floor(z + 0.5), e = abs(z - c) * float(NX_SLAB), fw = fwidth(q) * 0.7; float tone = fract(sin(dot(floor(z), vec2(12.9898, 78.233))) * 43758.5453);
    vec2 w = 0.011 + 0.02 * smoothstep(0.55, 0.8, vec2(n2.g, n2.r)); vec2 l = (1.0 - smoothstep(w, w + fw + 0.006, e)) * w / (w + fw); seam = max(l.x, l.y); diffuseColor.rgb *= 0.90 + 0.17 * tone;
    #endif
    float ck = abs(texture2D(nxNoise, q * 0.11 + 0.6).r - 0.5 + (n2.g - 0.5) * 0.09) / (length(fwidth(q)) * 0.10 + 0.0035); seam = max(seam, (1.0 - smoothstep(0.35, 1.0, ck)) * smoothstep(0.50, 0.62, n1.g) * 0.8 / (1.0 + length(fwidth(q)) * 60.0));
    diffuseColor.rgb *= 1.0 - 0.72 * seam; roughnessFactor = min(1.0, roughnessFactor + 0.15 * seam);
    #ifdef NX_BAY
    { vec2 z = (q - vec2(2.6, 1.2)) / vec2(13.4, 6.6), e = abs(z - floor(z + 0.5)) * vec2(13.4, 6.6), fw = fwidth(q) * 0.7 + 0.004; vec2 l = 1.0 - smoothstep(vec2(0.05), 0.05 + fw, e); float k = max(l.x, l.y);      // 堆场的箱位线，车轮磨掉了一部分
      k *= smoothstep(0.36, 0.60, n2.g * 0.55 + n1.r * 0.45) * (0.55 + 0.45 * smoothstep(0.35, 0.6, texture2D(nxNoise, q * 1.7).g)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.42, 0.20) * (0.7 + 0.6 * n2.r), k * 0.85 * (1.0 - seam)); }
    #endif
    float oil = smoothstep(0.66, 0.80, texture2D(nxNoise, q * 0.085 + 0.21).g * 0.75 + n2.r * 0.25); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.46, 0.43, 0.41), oil * 0.85); roughnessFactor *= 1.0 - 0.32 * oil;
  }
  #endif
  #ifdef NX_WET
  float open = smoothstep(0.17, 0.33, dot(texture2D(nxLmMap, nxLm).rgb, vec3(0.3333)));      // 屋檐和室内淋不到雨
  float up = smoothstep(0.93, 0.99, g.y), h = n1.g * 0.72 + n2.r * 0.28 + (dot(normal, nonPerturbedNormal) - 0.97) * 0.8, T = 1.0 - nxWet;
  float damp = smoothstep(T - 0.16, T + 0.02, h) * up * open; float pool = nxPool = smoothstep(T, T + 0.035, h) * up * open;
  diffuseColor.rgb *= mix(1.0, 0.5, damp);
  roughnessFactor = mix(mix(roughnessFactor, roughnessFactor * 0.68, damp), 0.035, pool);
  normal = normalize(mix(normal, nonPerturbedNormal, pool * 0.985));
  #endif
}`

/* 窗户：每块玻璃略有倾斜，倒影各不相同；玻璃后面用光线求交画出一间间房，有的亮着灯 */
const WINDOW = `
#include <normal_fragment_maps>
vec3 nxRoom = vec3(0.0);
{
  vec3 g = inverseTransformDirection(nonPerturbedNormal, viewMatrix), v = normalize(nxP - cameraPosition); if (dot(g, v) > 0.0) g = -g;
  g = abs(g.x) > abs(g.z) ? vec3(sign(g.x), 0.0, 0.0) : vec3(0.0, 0.0, sign(g.z)); vec3 t = vec3(g.z, 0.0, -g.x);
  vec3 S = vec3(3.1, 3.0, 3.8), d = vec3(dot(v, t), v.y, max(dot(v, -g), 0.02)); vec2 p = vec2(dot(nxP, t) + 0.4, nxP.y + 0.05), c = floor(p / S.xy), f = p - c * S.xy;
  vec3 id = vec3(c, dot(nxP, g) > 0.0 ? 1.0 : 2.0) + g * 7.0; float r = nxHash(id), r2 = nxHash(id + 3.7);
  float tx = ((d.x > 0.0 ? S.x : 0.0) - f.x) / (d.x > 0.0 ? max(d.x, 1e-4) : min(d.x, -1e-4)), ty = ((d.y > 0.0 ? S.y : 0.0) - f.y) / (d.y > 0.0 ? max(d.y, 1e-4) : min(d.y, -1e-4)), tz = S.z / d.z, m = min(tz, min(tx, ty));
  vec3 h = vec3(f, 0.0) + d * m, wall = mix(vec3(0.34, 0.30, 0.25), vec3(0.24, 0.28, 0.31), r2);
  vec3 k = m == ty ? (d.y > 0.0 ? vec3(0.42) : vec3(0.13, 0.09, 0.06)) : wall * (m == tz ? 1.0 : 0.72);
  if (m == tz) { vec2 q = abs(h.xy - vec2(S.x * (0.3 + 0.4 * r2), 1.45)); if (q.x < 0.42 && q.y < 0.34) k *= 0.35; if (h.y < 0.95 && abs(h.x - S.x * r) < 0.75) k = vec3(0.07, 0.05, 0.035); }      // 墙上的画、靠墙的柜子
  // 屋里的陈设：书架、立着的植物、吊灯、桌子和椅背；每间随机
  float r3 = nxHash(id + 9.1), r4 = nxHash(id + 5.3);
  if (m != ty && r3 > 0.45) { vec2 q = m == tz ? h.xy : vec2(h.z, h.y); q.x -= 0.5 + r4 * 1.4; if (q.x > 0.0 && q.x < 1.15 && q.y < 2.1) { float row = floor(q.y / 0.35), b = nxHash(vec3(floor(q.x * 17.0), row, r)); k = fract(q.y / 0.35) < 0.1 || q.x < 0.04 || q.x > 1.11 ? vec3(0.09, 0.055, 0.03) : fract(q.y / 0.35) < 0.45 + 0.45 * b ? mix(vec3(0.20, 0.07, 0.05), vec3(0.10, 0.16, 0.20), nxHash(vec3(b, row, 2.0))) * (0.5 + b) : vec3(0.03); } }
  { float z = 1.0 + 1.3 * r4, t0 = z / d.z; if (t0 < m) { vec3 u = vec3(f, 0.0) + d * t0; float x = abs(u.x - S.x * (0.25 + 0.5 * r3)); bool desk = x < 0.7 && u.y < 0.78 && (u.y > 0.72 || x > 0.64), seat = r2 > 0.4 && abs(x - 0.25) < 0.2 && u.y > 0.5 && u.y < 1.05, box = r2 < 0.6 && x < 0.26 && u.y > 0.78 && u.y < 1.16;
    if (desk || seat || box) { k = box ? vec3(0.03, 0.035, 0.04) : seat ? vec3(0.06, 0.05, 0.045) : vec3(0.16, 0.10, 0.055); h = u; m = t0; } } }
  { float t1 = 1.9 / d.z; vec3 u = vec3(f, 0.0) + d * t1; if (t1 < m && ((abs(u.x - S.x * 0.5) < 0.012 && u.y > 2.35) || length((u.xy - vec2(S.x * 0.5, 2.3)) * vec2(1.0, 1.9)) < 0.17 && u.y > 2.24)) { k = r < nxLit ? vec3(2.2) : vec3(0.12); h = vec3(u.xy, 1.75); } }
  bool lit = r < nxLit; float lamp = 1.0 / (0.6 + dot(h - vec3(S.x * 0.5, 2.5, 1.9), h - vec3(S.x * 0.5, 2.5, 1.9)));
  nxRoom = k * (lit ? vec3(1.0, 0.62, 0.30) * lamp * 5.0 : vec3(0.75, 0.85, 1.0) * 0.8 * exp(-h.z * 0.55)) * (0.35 + 0.65 * step(0.03, h.z));
  float cur = 0.42 * r2; if (r2 > 0.35 && (f.x < cur * S.x || f.x > (1.0 - cur * 0.8) * S.x)) nxRoom = mix(vec3(0.42, 0.38, 0.31), vec3(0.30, 0.16, 0.13), step(0.7, r)) * (0.55 + 0.45 * sin(f.x * 38.0)) * (lit ? vec3(0.9, 0.55, 0.28) : vec3(0.22, 0.24, 0.27));
  // 玻璃上的灰和雨点印：边角更脏
  float grime = texture2D(nxNoise, p * 0.7).r * 0.5 + texture2D(nxNoise, vec2(p.x * 2.1, p.y * 0.12)).g * 0.5; nxRoom = mix(nxRoom, vec3(0.16, 0.155, 0.145), smoothstep(0.4, 0.9, grime) * 0.16); roughnessFactor = clamp(roughnessFactor + smoothstep(0.4, 0.9, grime) * 0.07, 0.03, 1.0);
  vec3 pane = floor(vec3(p / vec2(0.62, 0.8), 1.0)); normal = normalize(normal + (viewMatrix * vec4((nxHash(pane) - 0.5) * 0.05 * t + vec3(0.0, (nxHash(pane + 5.0) - 0.5) * 0.05, 0.0), 0.0)).xyz);
}`

const DIR = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  `getDirectionalLightInfo( directionalLight, directLight );
   directLight.color *= nxSunVis(nxGN, dot(nxGN, nxSunW));
   #ifdef NX_SURF      // 阳光擦着墙照过来时，砖缝和石头的坑洼里照不进光
   { float o = clamp(dot(nxWN, nxGN), 0.0, 1.0); directLight.color *= clamp(max(dot(nxWN, nxSunW), 0.0) * 1.15 + 2.0 * o * o - 1.0, 0.0, 1.0); }
   #endif`)

const MAPS = `
#if defined( RE_IndirectDiffuse )
  vec3 nxE = nxAmbient(nxWN);
  #ifdef NX_AO      // 多重采样时，三角形边缘的插值会跑到范围外；负数开方在显卡上是无效值，远处的人会冒白点
  float nxO = mix(1.0, pow(clamp(nxAo, 0.004, 1.0), NX_AOK), 0.92);
  { vec3 a = material.diffuseColor; nxE *= max(vec3(nxO), ((nxO * (2.0404 * a - 0.3324) + (0.6417 - 4.7951 * a)) * nxO + (2.7552 * a + 0.6903)) * nxO); }      // 光在褶皱里来回反弹：浅色衣服和皮肤的缝里不会死黑，还带着自己的颜色
  #endif
  #ifndef NX_PROBE
  // 烘焙只存了几何法线的结果，用细节法线把凹凸感补回来
  nxE *= clamp(1.0 + dot(nxWN - nxGN, vec3(0.0, 0.55, 0.0) + nxGN * 0.9), 0.35, 1.5) * nxContact();
  #endif
  irradiance += nxE * (PI * 1.2);
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
  float nxOcc = clamp(dot(nxE, vec3(0.3, 0.5, 0.2)) * NX_SPEC, 0.02, 1.0);
  vec3 nxR = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
  #ifdef NX_PROBE
  { // 越粗糙的面越该反射身边的环境，不是全景图里的天空：按反射方向取这里的环境光，屋里的人和枪才不会泛着室外的天光
    vec3 l = nxCube(inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix)) * nxAmb; float o = 1.0;
    #ifdef NX_AO
    o = nxO;
    #endif
    nxOcc = clamp(dot(mix(nxE, l * o, 0.6), vec3(0.3, 0.5, 0.2)) * NX_SPEC, 0.02, 1.0); nxR = mix(nxR, l * o * 1.2 / nxOcc, 0.75 * smoothstep(0.3, 0.85, material.roughness));
  }
  #endif
  #ifdef NX_SURF      // 粗糙的面映出的是身边的墙和地，不是远处的天，背阴处才不会整片发蓝
  nxR = mix(nxR, nxE * 1.2 / nxOcc, 0.6 * smoothstep(0.4, 0.85, material.roughness));
  #endif
  #ifdef NX_GORE
  nxR = mix(nxR, vec3(dot(nxR, vec3(0.3, 0.55, 0.15))) * vec3(1.0, 0.93, 0.92), nxGoreK * 0.85);      // 血面上映出的天光不带蓝，否则整滩发紫
  #endif
  #ifdef NX_WET
  nxR = mix(nxR, vec3(dot(nxR, vec3(0.3, 0.55, 0.15))) * vec3(0.92, 0.98, 1.06), nxPool * 0.75);      // 全景只在一处拍，水洼里别映出不在场的颜色
  #ifdef NX_SSR
  #ifdef NX_GORE
  nxPool = max(nxPool, nxGoreP);      // 一滩血和水洼一样，映得出旁边的东西
  #endif
  if (nxPool > 0.02) { vec3 r = reflect(normalize(nxP - cameraPosition), nxWN); r.y = max(r.y, 0.02); vec3 y = vec3(0.0, 0.0022, 0.0), q = nxP + vec3(0.0, 0.01, 0.0); vec4 m = nxMirror(q, normalize(r + y), 0.35), n = nxMirror(q, normalize(r - y), 0.75); m = vec4((m.rgb * m.a + n.rgb * n.a) / max(m.a + n.a, 1e-3), (m.a + n.a) * 0.5); nxR = mix(nxR, m.rgb, m.a * nxPool); nxOcc = mix(nxOcc, 1.0, m.a * nxPool); }
  #endif
  #endif
  #ifdef NX_GLASS
  nxOcc = max(nxOcc, 0.75); totalEmissiveRadiance += nxRoom * (1.0 - pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 4.0) * 0.9);
  #endif
  radiance += nxR * nxOcc;
#endif`

/* 人物近看的细节：布料有经纬线和绒毛感，皮肤有毛孔，光线会在皮肤里散开 */
const BODY = `
#include <normal_fragment_maps>
{
  float n = 1.0 - smoothstep(1.0, 4.5, length(vViewPosition)); vec2 d = vec2(0.0);
  #ifdef NX_SKIN
  { vec3 c = diffuseColor.rgb; float l = dot(c, vec3(0.30, 0.56, 0.14)); c = mix(vec3(l), c, 0.66); diffuseColor.rgb = c * vec3(0.97, 1.02, 1.06) * (1.0 - 0.58 * smoothstep(0.16, 0.36, l) * (1.0 - smoothstep(0.10, 0.28, (c.r - c.b) / max(c.r, 0.01)))); }        // 原贴图偏橙，拉回真实肤色；眼白压暗，免得发亮
  vec2 u = vNormalMapUv * 9.0; if (n > 0.01) { float h = texture2D(nxNoise, u).g; d = (vec2(texture2D(nxNoise, u + vec2(0.006, 0.0)).g, texture2D(nxNoise, u + vec2(0.0, 0.006)).g) - h) * 0.55; roughnessFactor = clamp(roughnessFactor - 0.10 + (h - 0.5) * 0.22, 0.3, 1.0); diffuseColor.rgb *= 1.0 + (h - 0.5) * 0.12 * n; }
  #elif defined( NX_GUN )
  // 枪：表面的细砂感、手摸出来的油光、几道细划痕
  vec2 u = vNormalMapUv; float m = step(0.35, metalnessFactor), h = texture2D(nxNoise, u * 26.0).g, f = texture2D(nxNoise, u * 90.0).g, sm = texture2D(nxNoise, u * 5.3).r * 0.5 + texture2D(nxNoise, u * 14.0 + 0.3).r * 0.5;
  float s = max(smoothstep(0.93, 0.98, texture2D(nxNoise, u * vec2(9.0, 61.0)).g) * smoothstep(0.6, 0.75, sm), smoothstep(0.94, 0.985, texture2D(nxNoise, u * vec2(53.0, 11.0) + 0.4).g) * smoothstep(0.38, 0.25, sm)) * n;
  d = (vec2(texture2D(nxNoise, u * 90.0 + vec2(0.008, 0.0)).g, texture2D(nxNoise, u * 90.0 + vec2(0.0, 0.008)).g) - f) * mix(0.85, 0.22, m);
  diffuseColor.rgb *= 1.0 + ((h - 0.5) * 0.22 + (f - 0.5) * 0.16) * n; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + 0.05 * m, s * 0.35);
  roughnessFactor = clamp(roughnessFactor + ((sm - 0.62) * 0.13 + (h - 0.5) * 0.10) * (1.0 - m * 0.5) - s * 0.08, 0.27, 1.0);
  #elif defined( NX_GEAR )      // 装备自带织纹和车线，只加一点不均匀的脏旧
  { float h = texture2D(nxNoise, vNormalMapUv * float(NX_GEAR)).g; diffuseColor.rgb *= 1.0 + (h - 0.5) * 0.30; roughnessFactor = clamp(roughnessFactor + (h - 0.5) * 0.12, 0.25, 1.0); }
  #else
  #ifdef NX_ARMS
  float sk = smoothstep(0.42, 0.55, (diffuseColor.r - diffuseColor.b) / max(diffuseColor.r, 0.01)) * smoothstep(0.10, 0.2, diffuseColor.r);
  #else
  float sk = 0.0;
  #endif
  float cloth = smoothstep(0.55, 0.78, roughnessFactor) * (1.0 - sk);
  #ifndef NX_ARMS
  { // 军装：颜色洗旧，褶皱处明暗分明，深浅不一的汗渍和灰
    vec3 c = diffuseColor.rgb; float l = dot(c, vec3(0.30, 0.59, 0.11)), vivid = smoothstep(0.35, 0.6, c.r - c.b); c = mix(vec3(l) * vec3(1.03, 1.0, 0.93), c, mix(0.62, 0.86, vivid));
    #ifdef NX_BARE
    float bare = texture2D(roughnessMap, vRoughnessMapUv).b;      // 露在外面的手和小臂不是布，贴图里标好了
    c = mix(c, mix(vec3(l), diffuseColor.rgb, 0.8), bare); cloth *= 1.0 - bare; roughnessFactor = mix(roughnessFactor, 0.55, bare);
    #endif
    vec2 g = vNormalMapUv * vec2(6.5, 3.6) + texture2D(nxNoise, vNormalMapUv * 1.7).rg * 0.30, e = vec2(0.012, 0.0);
    #define nxFold(p) (1.0 - abs(textureLod(nxNoise, p, 3.4).g * 2.0 - 1.0))
    float h = nxFold(g), s = texture2D(nxNoise, vNormalMapUv * 2.3 + 0.7).r; vec2 b = vec2(nxFold(g + e.xy), nxFold(g + e.yx)) - h;
    normal = normalize(normal - (tbn[0] * b.x + tbn[1] * b.y) * 1.25 * NX_FOLD * cloth);
    diffuseColor.rgb = c * mix(1.0, mix(0.87, 1.04, smoothstep(0.35, 0.95, h)) * mix(0.86, 1.06, smoothstep(0.3, 0.7, s)), cloth * mix(0.4, 1.0, NX_FOLD));
  }
  #endif
  vec2 q = vNormalMapUv * 1500.0, w = fwidth(q); float k = n * cloth * (1.0 - smoothstep(0.6, 2.2, max(w.x, w.y)));
  vec2 t = vec2(sin(q.x + q.y), sin(q.x - q.y)); d = t * 0.16 * k; diffuseColor.rgb *= 1.0 + (t.x * t.y * 0.16 + (texture2D(nxNoise, vNormalMapUv * 5.0).g - 0.5) * 0.24) * n * cloth;
  #endif
  normal = normalize(normal + (tbn[0] * d.x + tbn[1] * d.y) * n);
}`
const BODY_END = `
{ float v = 1.0 - clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0), l = dot(geometryNormal, directLight.direction);
  #if defined( NX_GUN )
  #elif defined( NX_SKIN )
  reflectedLight.directDiffuse += directLight.color * BRDF_Lambert(material.diffuseColor) * (clamp((l + 0.4) / 1.4, 0.0, 1.0) - clamp(l, 0.0, 1.0)) * vec3(1.0, 0.40, 0.27) * 0.8;
  reflectedLight.indirectDiffuse += nxE * material.diffuseColor * vec3(0.34, 0.26, 0.23);                    // 帽檐下的脸也要看得清五官
  #else
  reflectedLight.indirectDiffuse += (nxE * 0.9 + directLight.color * max(l, 0.0) * 0.10) * (material.diffuseColor * 0.7 + 0.03) * v * v * v * smoothstep(0.5, 0.8, material.roughness);
  #endif
}`

/* 墙和地面上的血。按位置查出这里有哪几块血迹，把厚度叠起来，再当成一层液体改掉材质：
 * 薄的地方透出底下的颜色（红光透得过，蓝绿光被吸掉），厚的地方近黑；湿的光滑反光并填平细小的凹凸，干了变哑发褐 */
/* 查找表的排法：先是每格 12 个编号（世界按一米一格，每 32 米、高 4 米循环一次），再是每块血迹 4 个数，最后并排放着几块血泊的厚度 */
export const GORE_W = 1024, GORE_PER = 12, GORE_CELLS = 32 * 32 * 4, GORE_BASE = GORE_CELLS * GORE_PER / 4, GORE_ROWS = 20
const GORE_PARS = `
#define NX_GORE
uniform sampler2D nxGore; uniform highp sampler2D nxGoreD; uniform float nxGoreT; float nxGoreK = 0.0, nxGoreP = 0.0;
vec4 nxGoreAt(int i){ return texelFetch(nxGoreD, ivec2(i & ${GORE_W - 1}, i / ${GORE_W}), 0); }
float nxGoreN(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(rand(i), rand(i + vec2(1, 0)), f.x), mix(rand(i + vec2(0, 1)), rand(i + vec2(1, 1)), f.x), f.y) - 0.5; }
float nxGoreH(vec2 u, vec2 cell, vec2 gx, vec2 gy, float front){ vec2 t = textureGrad(nxGore, (cell + clamp(u, 0.004, 0.996)) * 0.25, gx, gy).rg; return t.r * smoothstep(0.0, 0.04, front - t.g); }
// 血泊的厚度：每个点存了相邻四格，读一次就能插值
float nxGoreF(vec2 u, int slot){ vec2 p = clamp(u * 128.0 - 0.5, 0.0, 126.0), i = floor(p), f = p - i; vec4 t = texelFetch(nxGoreD, ivec2((slot & 7) * 128 + int(i.x), ${GORE_ROWS} + (slot >> 3) * 128 + int(i.y)), 0); return mix(mix(t.x, t.y, f.x), mix(t.z, t.w, f.x), f.y); }`
const GORE = `
{ vec3 gX = dFdx(nxP), gY = dFdy(nxP); ivec3 c = ivec3(floor(nxP)); int b = ((c.x & 31) + (c.z & 31) * 32 + (c.y & 3) * 1024) * ${GORE_PER / 4}; vec4 w = nxGoreAt(b);
  if (w.x > 0.5) {
    vec3 gn = inverseTransformDirection(nonPerturbedNormal, viewMatrix), S = vec3(0.0); float H = 0.0, F = 0.0, wick = 0.0, old = 0.0, gap = 0.0, near = 1.0 - smoothstep(4.0, 9.0, length(vViewPosition));
    #ifdef USE_ROUGHNESSMAP
    gap = clamp((0.86 - texelRoughness.r) * 2.2, 0.0, 1.0);      // 砖缝、石缝
    #endif
    for (int i = 0; i < ${GORE_PER}; i++) {
      if (i > 0 && (i & 3) == 0) w = nxGoreAt(b + i / 4);
      float id = w[i & 3]; if (id < 0.5) break;
      int k = ${GORE_BASE} + (int(id + 0.5) - 1) * 4; vec4 P = nxGoreAt(k), X = nxGoreAt(k + 1), Y = nxGoreAt(k + 2), M = nxGoreAt(k + 3); float age = nxGoreT - P.w; if (age < 0.0 || age > X.w) continue;
      vec3 d = nxP - P.xyz, x = normalize(X.xyz), y = normalize(Y.xyz), n = cross(x, y); vec2 q = vec2(dot(d, X.xyz), dot(d, Y.xyz)); n *= sign(dot(n, gn)); bool pool = M.x > 15.5; if (max(abs(q.x), abs(q.y)) > 0.5 || (pool ? d.y > (M.w > 0.5 ? 0.35 : 0.13) || d.y < -0.8 : abs(dot(d, n)) > 0.13)) continue;
      vec2 u = vec2(q.x + 0.5, 0.5 - q.y), e = vec2(0.0035, 0.0), g; float h, a = Y.w * (pool ? (smoothstep(0.35, 0.65, gn.y) + (1.0 - smoothstep(0.35, 0.65, abs(gn.y))) * smoothstep(-0.02, -0.05, d.y)) * smoothstep(0.5, 0.44, max(abs(q.x), abs(q.y))) : smoothstep(0.35, 0.65, dot(gn, n))), gone = smoothstep(max(X.w - 16.0, X.w * 0.4), X.w, age), dryT = age, run = nxGoreN(q / vec2(length(X.xyz), length(Y.xyz)) * 26.0);
      if (pool) {
        // 台阶的立面：看上面那一级的边上有没有血，有就分成几道往下淌
        float lip = 1.0 - smoothstep(0.35, 0.65, abs(gn.y)); u -= gn.xz * lip * 0.028 * length(X.xyz);
        int s = int(M.x + 0.5) - 16; vec2 o = vec2(1.0 / 128.0, 0.0); h = nxGoreF(u, s); if (h < 0.004) continue;
        if (lip > 0.5) { float t = dot(nxP, vec3(gn.z, 0.0, -gn.x)); h = min(h, 0.5) * smoothstep(0.08, 0.30, nxGoreN(vec2(t * 24.0 + 0.25 * nxGoreN(vec2(nxP.y * 21.0, t * 9.0)), nxP.y * 0.8)) + 0.45 * nxGoreN(vec2(t * 47.0, nxP.y * 2.0)) + 0.35 * nxGoreN(vec2(t * 5.0, 7.0))); if (h < 0.004) continue; } g = vec2(nxGoreF(u + o.xy, s) - nxGoreF(u - o.xy, s), nxGoreF(u - o.yx, s) - nxGoreF(u + o.yx, s));
        vec2 m = q / vec2(length(X.xyz), length(Y.xyz)); float r = run * 0.5 + (nxGoreN(m * 95.0) * 0.35 + nxGoreN(m * 260.0) * 0.25) * near, edge = smoothstep(0.035, 0.105, h + r * 0.05 + gap * 0.09 * step(0.012, h));      // 边缘是一道清楚的界线，会渗进缝里
        if (M.w > 0.5) { edge = smoothstep(0.03, 0.85, h * 1.25 + r * 0.5); h = (0.10 * smoothstep(0.0, 0.25, edge) + 0.40 * edge * edge) * a; dryT = max(0.0, nxGoreT - M.y) * 0.4; H += h * (1.0 - gone); old += h * dryT; wick = max(wick, edge * a); continue; }      // 雪：血渗进去，边缘洇开，不反光
        S += (x * g.x + y * g.y) * (1.0 - lip) * a * edge * (1.0 + 1.6 * smoothstep(0.55, 0.12, h)) * 0.55; h *= edge; dryT = max(0.0, nxGoreT - M.y); nxGoreP = max(nxGoreP, smoothstep(0.10, 0.28, h) * a); F = max(F, edge * a);
      } else {
        vec2 cell = vec2(mod(M.x + 0.5, 4.0) - 0.5, floor((M.x + 0.5) * 0.25)), gx = vec2(dot(gX, X.xyz), -dot(gX, Y.xyz)) * 0.25, gy = vec2(dot(gY, X.xyz), -dot(gY, Y.xyz)) * 0.25; cell = floor(cell + 0.5);
        float front = M.y > 0.0 ? min((1.0 - exp(-age / M.y)) * 1.08, M.w) : 1.0; a *= min(1.0, age * 24.0 + 0.2);
        h = nxGoreH(u, cell, gx, gy, front); if (h * a < 0.002) continue; S += (x * (nxGoreH(u + e.xy, cell, gx, gy, front) - h) + y * (nxGoreH(u - e.yx, cell, gx, gy, front) - h)) * a;
      }
      h = max(0.0, h * (1.0 - gone * 0.7) - gone * (0.62 + run * 0.7)) * a; H += h; old += h * (dryT * (1.0 + 1.2 * M.z) + 4.0 * M.z + gone * 40.0);      // 到时间后从薄的地方开始一点点退掉
    }
    if (H > 0.002) {
      old /= H;
      H *= 1.0 + 0.7 * gap;                            // 缝里积得更厚
      float full = smoothstep(0.28, 0.80, H), dry = smoothstep(6.0, 42.0, old) * (1.0 - 0.75 * full), cov = 1.0 - exp(-H * 9.0);
      diffuseColor.rgb = diffuseColor.rgb * exp(-H * mix(vec3(mix(2.9, 6.5, F), 17.0, 19.0), vec3(5.5, 14.0, 16.0), dry)) + mix(vec3(mix(0.058, 0.040, F), 0.0011, 0.0009), vec3(0.034, 0.0042, 0.0028), dry) * cov * (1.0 - 0.80 * full);
      roughnessFactor = mix(roughnessFactor, mix(mix(0.26, 0.09, full), 0.62, dry), cov); metalnessFactor *= 1.0 - cov; roughnessFactor = mix(roughnessFactor, 0.72, wick); nxGoreP *= 1.0 - dry;
      nxGoreK = cov; normal = normalize(mix(normal, nonPerturbedNormal, full * mix(0.75, 0.35, gap) * (1.0 - 0.5 * dry)) - (viewMatrix * vec4(S, 0.0)).xyz * 2.6 * (1.0 - 0.65 * dry));
    }
  } }
#include <lights_physical_fragment>
material.specularColor = mix(material.specularColor, vec3(0.026), nxGoreK);`

/* 衣服上的血：子弹在绑定姿势里穿过身体的那条线，前后各留一处。先是布料被浸湿变深，再叠上溅开的血点和往下淌的几道 */
export const WOUNDS = 5
const STAIN_PARS = `
uniform vec4 nxWoundA[${WOUNDS}]; uniform vec4 nxWoundB[${WOUNDS}]; uniform vec2 nxWoundC[${WOUNDS}]; uniform sampler2D nxGore; varying vec3 nxRest;`
const STAIN = `
{ float s = 0.0, H = 0.0, hole = 0.0; vec3 gX = dFdx(nxRest), gY = dFdy(nxRest);
  for (int i = 0; i < ${WOUNDS}; i++) {
    vec4 w = nxWoundA[i]; if (w.w <= 0.0) continue; vec3 d = nxRest - w.xyz, D = nxWoundB[i].xyz; float l = dot(d, D), at = smoothstep(0.38, 0.28, abs(l)) * nxWoundB[i].w; d -= l * D; if (at <= 0.0 || length(d) > w.w * 6.0) continue;
    vec3 x = normalize(cross(vec3(0.0, 1.0, 0.001), D)), y = cross(D, x); vec2 q = vec2(dot(d, x), dot(d, y)); float r = length(vec2(q.x, q.y < 0.0 ? q.y * 0.6 : q.y));
    float n = texture2D(nxNoise, (nxRest.xy + nxRest.zz * 0.7) * 1.9 + w.xy).g - 0.5, m = texture2D(nxNoise, (nxRest.xy - nxRest.zz * 0.6) * 7.0).r - 0.5; s = max(s, (1.0 - smoothstep(0.25, 0.95, r / w.w + n * 0.75 + m * 0.35)) * at);
    float z = w.w * (l > 0.0 ? 6.4 : 5.0); vec2 u = vec2(q.x, -q.y) / z + vec2(0.5, 0.36); if (max(abs(u.x - 0.5), abs(u.y - 0.5)) < 0.495) { vec2 k = vec2(nxWoundC[i].x, 0.0); vec3 a = x / z * 0.25, b = -y / z * 0.25; vec2 t = textureGrad(nxGore, (k + u) * 0.25, vec2(dot(gX, a), dot(gX, b)), vec2(dot(gY, a), dot(gY, b))).rg; H += t.r * smoothstep(0.0, 0.05, nxWoundC[i].y - t.g) * at; }
    hole = max(hole, smoothstep(0.011, 0.006, length(d) + n * 0.004) * step(0.06, w.w) * at);
  }
  float cov = 1.0 - exp(-H * 8.0); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.40, 0.075, 0.065), s * 0.88); diffuseColor.rgb = diffuseColor.rgb * exp(-H * vec3(2.6, 15.0, 17.0)) + vec3(0.070, 0.0018, 0.0015) * cov + vec3(0.012, 0.0004, 0.0003) * s; diffuseColor.rgb *= 1.0 - 0.9 * hole;
  roughnessFactor = mix(mix(roughnessFactor, 0.45, s * 0.8), 0.20, cov * 0.9); metalnessFactor *= 1.0 - cov; }
#include <lights_physical_fragment>`
/* 一个角色身上的伤：a = [点, 半径]，b = [子弹方向, 浓淡]，c = [图案, 往下淌到哪了]，都在绑定姿势里 */
export const woundUniform = () => { const v = (T) => ({ value: Array.from({ length: WOUNDS }, () => new T()) }); return { a: v(THREE.Vector4), b: v(THREE.Vector4), c: v(THREE.Vector2) } }

const END = `
#include <lights_fragment_end>
#ifdef NX_BODY
${BODY_END}
#endif
#ifdef NX_PROBE
if (nxStage[0].w > 0.0) { float edge = 1.0 - smoothstep(0.16, 0.6, length(fwidth(nxGN)));      // 法线在一两个像素里急转的薄边不打，不然边上会有一串亮点
 for (int i = 0; i < 3; i++) {
  IncidentLight s; s.direction = normalize((viewMatrix * vec4(nxStage[i].xyz, 0.0)).xyz); s.color = nxStageC[i] * edge * smoothstep(-0.05, 0.22, dot(nxGN, nxStage[i].xyz));
  #ifdef NX_AO
  s.color *= smoothstep(0.25, 0.8, nxAo);      // 这几盏灯没有影子，缝隙里用遮蔽压住，不漏光
  #endif
  s.visible = true;
  RE_Direct(s, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
} }
#endif
if (nxFlash.w > 0.0) {
  vec3 l = nxFlash.xyz - nxP; float d2 = dot(l, l);
  reflectedLight.directDiffuse += material.diffuseColor * vec3(1.0, 0.80, 0.58) * nxFlash.w * (0.25 + 0.75 * max(dot(nxWN, l * inversesqrt(d2)), 0.0)) / (d2 + 0.25);
}`

/* 空气透视：远处的东西慢慢融进地平线的颜色，朝太阳方向更亮 */
export const HAZE = `
{ vec3 q = nxP - cameraPosition; float d = length(q), k = 1.0 - exp(-d * nxFog.w);
  outgoingLight = mix(outgoingLight, nxFog.rgb * (1.0 + 0.9 * pow(max(dot(q / d, nxSunW), 0.0), 8.0)), k); }
`

/* 给标准材质装上样板的光照。mode: 'lightmap' | 'vertex' | 'probe' */
const NOAT = { value: new THREE.Vector4() }, NOGRAD = { value: new THREE.Vector3() }
export function patch(mat, mode, { taps = 1, lm = null, probe = null, rim = null, rimK = 1, spec = 2.4, solo = false, surface = false, wet = false, glass = false, sway = false, ssr = 0, ao = 0, body = '', slab = -1, bay = false, wound = null, gore = false, gone = null, extra = null } = {}) {
  mat.defines = { ...mat.defines, NX_TAPS: taps, NX_SPEC: spec.toFixed(2), [{ lightmap: 'NX_LIGHTMAP', vertex: 'NX_VERTEX_IRR', probe: 'NX_PROBE' }[mode]]: '' }
  if (rim) mat.defines.NX_RIM = ''
  if (wet) mat.defines.NX_WET = ''
  if (surface && mode !== 'probe') mat.defines.NX_SURF = ''
  if (slab >= 0) mat.defines.NX_SLAB = slab
  if (bay) mat.defines.NX_BAY = ''
  if (wet && ssr) mat.defines.NX_SSR = ''
  if (ao) { mat.defines.NX_AO = ''; mat.defines.NX_AOK = ao.toFixed(2) }
  if (body) { mat.defines.NX_BODY = ''; if (body === 'skin') mat.defines.NX_SKIN = ''; if (body === 'arms') mat.defines.NX_ARMS = ''; if (body === 'bare' || body === 'street') mat.defines.NX_BARE = ''; if (body === 'gear' || body === 'wrap') mat.defines.NX_GEAR = body === 'gear' ? '3.0' : '0.13'; mat.defines.NX_FOLD = body === 'street' ? '0.25' : '1.0'; if (body === 'gun') mat.defines.NX_GUN = '' }
  if (sway) mat.defines.NX_SWAY = ''
  if (taps >= 10) mat.defines.NX_PCSS = ''
  if (surface || body || glass || wound || extra) U.nxNoise.value ||= noiseTexture()
  if (solo === 2) mat.defines.NX_SELF = ''
  if (solo) mat.defines.NX_NODYN = ''                       // 第一人称模型不接收自己身体的影子
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U)
    if (lm) s.uniforms.nxLmMap = { value: lm }
    if (probe) { s.uniforms.nxProbe = probe; s.uniforms.nxProbeAt = probe.at || NOAT; s.uniforms.nxProbeG = probe.grad || NOGRAD }
    if (rim) s.uniforms.nxRim = rim
    if (extra) Object.assign(s.uniforms, extra.uniforms)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + PARS_V).replace('#include <project_vertex>', SWAY + '#include <project_vertex>' + MAIN_V)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>' + PARS_F + (rim ? '\nuniform vec4 nxRim;' : '') + (body ? '\nuniform sampler2D nxNoise;' : '') + (surface ? '\nuniform sampler2D nxNoise; uniform float nxWet; float nxPool = 0.0;' : '') + (wet && ssr ? SSR(ssr) : '') + (glass ? '\nuniform sampler2D nxNoise;\n#define NX_GLASS\nuniform float nxLit; float nxHash(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }' : '') + (extra ? (surface ? '' : '\nuniform sampler2D nxNoise;') + extra.pars : ''))
      .replace('#include <normal_fragment_maps>', (surface ? SURFACE : body ? BODY : glass ? WINDOW : '#include <normal_fragment_maps>') + (extra ? extra.normal : ''))
      .replace('#include <lights_fragment_begin>', `
        vec3 nxWN = inverseTransformDirection(normal, viewMatrix);
        vec3 nxGN = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
        ${DIR}`)
      .replace('#include <lights_fragment_maps>', extra?.env ? MAPS.replace('  #ifdef NX_GLASS', extra.env + '\n  #ifdef NX_GLASS') : MAPS)
      .replace('#include <opaque_fragment>', (solo ? '' : HAZE) + 'if (any(isnan(outgoingLight)) || any(isinf(outgoingLight))) outgoingLight = vec3(0.0);\noutgoingLight = clamp(outgoingLight, vec3(0.0), vec3(' + (solo ? '6.0' : rim ? '12.0' : '40.0') + '));\n' + (mode === 'probe' ? 'if (nxStage[0].w > 0.0) outgoingLight *= min(1.0, 1.7 / max(max(outgoingLight.r, outgoingLight.g), max(outgoingLight.b, 0.001)));\n' : '') + '#include <opaque_fragment>')      // 棚灯下不留过亮的细边，否则抗锯齿后会断成一串亮点
      .replace('#include <lights_fragment_end>', END + (extra ? extra.end : '') + (rim ? `
        { float f = pow(1.0 - clamp(dot(nonPerturbedNormal, geometryViewDir), 0.0, 1.0), 3.0); totalEmissiveRadiance += nxRim.rgb * nxRim.a * 0.6 * ${rimK.toFixed(2)} * f * clamp(dot(nxE, vec3(0.3, 0.5, 0.2)) * 2.2, 0.5, 1.0); }` : ''))      // 背光处描边跟着变弱，不然整个人泛红光
  }
  if (gore) {
    const f = mat.onBeforeCompile
    mat.onBeforeCompile = (s) => { f(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + GORE_PARS).replace('#include <lights_physical_fragment>', GORE) }
  }
  if (wound) {
    const f = mat.onBeforeCompile
    mat.onBeforeCompile = (s) => {
      f(s); Object.assign(s.uniforms, { nxWoundA: wound.a, nxWoundB: wound.b, nxWoundC: wound.c, nxRestM: wound.rest })
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 nxRestM; varying vec3 nxRest;').replace('#include <project_vertex>', '#include <project_vertex>\nnxRest = (nxRestM * vec4(position, 1.0)).xyz;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + STAIN_PARS + (body ? '' : ' uniform sampler2D nxNoise;')).replace('#include <lights_physical_fragment>', STAIN)
    }
  }
  // 尸体淡出：按像素随机一点点漏掉，不用改成半透明，遮挡关系不会乱
  if (gone) {
    const f = mat.onBeforeCompile
    mat.onBeforeCompile = (s) => { f(s); s.uniforms.nxGone = gone; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float nxGone;').replace('#include <clipping_planes_fragment>', 'if (nxGone > 0.0 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) < nxGone * 1.02) discard;\n#include <clipping_planes_fragment>') }
  }
  mat.customProgramCacheKey = () => (gone ? 'd' : '') + (wound ? 'x' : '') + (gore ? 'k' : '') + mode + taps + spec + (rim ? 'r' + rimK : '') + (solo ? 's' + solo : '') + (surface ? 'f' : '') + (wet ? 'w' : '') + (glass ? 'g' : '') + (sway ? 'y' : '') + (ao ? 'o' : '') + body + 'b' + slab + bay + (extra ? extra.key : '')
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
    if (size >= 4096) {                                     // 同一份深度再画一张不带比较的，给柔影找遮挡物
      this.blk = new THREE.WebGLRenderTarget(2048, 2048, { depthBuffer: true, generateMipmaps: false }); const d = this.blk.depthTexture = new THREE.DepthTexture(2048, 2048, THREE.UnsignedIntType); d.minFilter = d.magFilter = THREE.NearestFilter; U.nxBlk.value = d
    }
    this.over = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }); this.overBone = this.over.clone()      // 带骨骼的单独用一份：同一份材质在两种网格间来回换，每次都要重新查找着色器
  }
  /* 让静态阴影贴图刚好罩住整张地图（含四周建筑），阳光斜射时也不浪费精度 */
  fit([sx, sz], [lo, hi] = [0, 10]) {
    const c = sunCamera(1, 1, 200), v = new THREE.Vector3(), x = sx / 2 + 1.5, z = sz / 2 + 1.5
    c.position.copy(SUN_DIR).multiplyScalar(100); c.lookAt(0, 0, 0); c.updateMatrixWorld()
    const b = new THREE.Box3()
    for (const a of [-x, x]) for (const y of [lo, hi]) for (const d of [-z, z]) b.expandByPoint(v.set(a, y, d).applyMatrix4(c.matrixWorldInverse))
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
      o.material = m.alphaTest ? new THREE.MeshBasicMaterial({ map: m.map, alphaTest: m.alphaTest, side: THREE.DoubleSide, colorWrite: false }) : m.userData.plain ? this.push ||= new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }) : this.over      // 大平面稍微往后推，斜照时不出现条纹
      if (m.transparent || o.userData.noCast) o.visible = false
    })
    this._draw(this.stat, scene, this.cam); if (this.blk) this._draw(this.blk, scene, this.cam)
    for (const [o, m] of swapped) { o.material = m; o.visible = true }
  }
  /* 角色阴影：near 以自己为中心，far 覆盖前方一大片。roots 是要投影的角色 */
  /* placed：场景里各物体的位置这一帧已经推算过，不用再算 */
  renderDynamic(roots, near, far, placed = false) {
    U.nxDynOn.value = roots.length ? 1 : 0
    if (!roots.length) return
    const swap = []
    for (const r of roots) r.matrixWorldAutoUpdate = !(placed && r.parent?.isScene)
    for (const root of roots) root.traverse((o) => { if (o.isMesh) { swap.push([o, o.material, o.visible]); o.material = o.isSkinnedMesh ? this.overBone : this.over; if (o.userData.shadowOnly) o.visible = true; if (o.userData.noShadow) o.visible = false } })
    for (const [t, c, at, mat, half] of [[this.dyn, this.dcam, near, U.nxDynMat, 3.4], [this.dyn2, this.dcam2, far, U.nxDynMat2, 15]]) {
      const h = c === this.dcam ? 14 : 40
      c.position.copy(at).addScaledVector(SUN_DIR, h); c.lookAt(at); c.updateMatrixWorld()
      mat.value.copy(viewProj(c))
      this._draw(t, visible(roots.filter((r) => Math.hypot(r.position.x - at.x, r.position.z - at.z) < half * 1.5 + 1), c), c)
    }
    for (const r of roots) r.matrixWorldAutoUpdate = true
    for (const [o, m, v] of swap) { o.material = m; o.visible = v }
  }
  /* 第一人称的枪和手：以 at 为中心、半径 half 米的一小块 */
  renderSelf(view, at, half) {
    if (!this.self) { this.self = shadowTarget(1024); this.scam = sunCamera(1, 1, 3); U.nxSelfMap.value = this.self.depthTexture }
    const c = this.scam, off = []; Object.assign(c, { left: -half, right: half, top: half, bottom: -half }); c.updateProjectionMatrix()
    c.position.copy(at).addScaledVector(SUN_DIR, 1.5); c.lookAt(at); c.updateMatrixWorld(); U.nxSelfMat.value.copy(viewProj(c))
    view.traverseVisible((o) => { if (o.isMesh) off.push([o, o.material]) })
    for (const [o, m] of off) if (m.transparent) o.visible = false; else o.material = o.isSkinnedMesh ? this.overBone : this.over
    this._draw(this.self, view, c)
    for (const [o, m] of off) { o.material = m; o.visible = true }
  }
  _draw(target, scene, cam) {
    const r = this.r, prev = r.getRenderTarget(), auto = r.autoClear
    r.autoClear = true
    r.setRenderTarget(target); r.clear(); r.autoClear = false; for (const s of Array.isArray(scene) ? scene : [scene]) r.render(s, cam); r.setRenderTarget(prev); r.autoClear = auto
  }
}

/* ---------- 探针网格 ---------- */
export class Probes {
  /* 某处的平均亮度，相对整张地图的中位数；用来模拟眼睛适应明暗 */
  level(x, z, y = 0) { const o = this.tmp ||= Array.from({ length: 6 }, () => new THREE.Vector3()); this.sample(x, z, o, y); let v = 0; for (const c of o) v += c.x * 0.3 + c.y * 0.55 + c.z * 0.15; return v / 6 / this.mid }
  /* 有二楼的地图存两层：楼下一层、楼上一层，split 是两层交界的高度 */
  set(bytes, [w, h], split = 0) {
    this.w = w; this.h = h; this.split = split; this.cut = Array.isArray(split) ? split : null; this.up = bytes.length >= w * h * 36 ? w * h * 18 : 0
    this.d = new Float32Array(bytes.length)
    for (let i = 0; i < bytes.length; i++) { const v = bytes[i] / 255; this.d[i] = v * v * IRR_SCALE }
    const l = []; for (let i = 0; i < this.d.length; i += 18) { let v = 0; for (let k = 0; k < 18; k += 3) v += this.d[i + k] * 0.3 + this.d[i + k + 1] * 0.55 + this.d[i + k + 2] * 0.15; if (v > 0.05) l.push(v / 6) }
    this.lum = new Float32Array(this.d.length / 18); for (let i = 0; i < this.lum.length; i++) { let v = 0; for (let k = 0; k < 18; k += 3) v += this.d[i * 18 + k] * 0.3 + this.d[i * 18 + k + 1] * 0.55 + this.d[i * 18 + k + 2] * 0.15; this.lum[i] = v / 6 }
    this.mid = l.sort((a, b) => a - b)[l.length >> 1] || 1
  }
  /* 站在这里的人用的整套环境光：六个方向，加上明暗往哪边变 */
  body(pos, u) {
    this.sample(pos[0], pos[2], u.value, pos[1]); u.at.value.set(pos[0], pos[1] + 1, pos[2], 1)
    const W = this.w, H = this.h, o = this.up && pos[1] > (this.cut ? 1e9 : this.split + 0.5) ? this.up / 18 : 0, L = this.lum, at = (x, z) => { const gx = Math.min(W - 1.001, Math.max(0, x + W / 2 - 0.5)), gy = Math.min(H - 1.001, Math.max(0, H / 2 - 0.5 - z)), a = gx | 0, b = gy | 0, f = gx - a, g = gy - b, i = o + b * W + a; return (L[i] * (1 - f) + L[i + 1] * f) * (1 - g) + (L[i + W] * (1 - f) + L[i + W + 1] * f) * g }
    const x = pos[0], z = pos[2], l = at(x - 0.6, z), r = at(x + 0.6, z), n = at(x, z - 0.6), s = at(x, z + 0.6), m = Math.max(0.02, (l + r + n + s) / 4), k = (d) => Math.max(-0.9, Math.min(0.9, d / 1.2 / m)); u.grad.value.set(k(r - l), 0, k(s - n))
  }
  sample(x, z, out, y = 0) {
    const W = this.w, H = this.h, gx = Math.min(W - 1.001, Math.max(0, x + W / 2 - 0.5)), gy = Math.min(H - 1.001, Math.max(0, H / 2 - 0.5 - z))
    const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0, D = this.d, row = W * 18, u = this.up ? Math.min(1, Math.max(0, (y - (this.cut ? this.cut[Math.round(gy) * W + Math.round(gx)] : this.split)) / 1.1)) : 0
    for (let f = 0; f < 6; f++) for (let c = 0; c < 3; c++) {
      const i = (y0 * W + x0) * 18 + f * 3 + c
      const at = (i) => (D[i] * (1 - fx) + D[i + 18] * fx) * (1 - fy) + (D[i + row] * (1 - fx) + D[i + row + 18] * fx) * fy
      out[f].setComponent(c, u < 1 ? (u ? at(i) * (1 - u) + at(i + this.up) * u : at(i)) : at(i + this.up))
    }
  }
}
export const probeUniform = () => ({ value: Array.from({ length: 6 }, () => new THREE.Vector3(0.4, 0.4, 0.4)), at: { value: new THREE.Vector4() }, grad: { value: new THREE.Vector3() } })
