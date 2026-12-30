/* 雪山基地的材质：雪地、积雪、冰、水泥地。都是接在 shading.js 的 patch() 后面的着色器片段，光照模型不变。
 * 雪地：整张图一份「痕迹」贴图（脚印、车辙、风纹的坡向，踩实程度，雪的厚度），近处再叠雪粒的起伏和闪光。
 * 积雪：露天朝上的面自动盖雪；露不露天查一张从正上方拍的深度图，所以屋檐下、车底下没有雪。
 * 冰：光线折进冰面，在里面两层深度上看见裂面和气泡。 */
import * as THREE from 'three'
import { SSR, U } from './shading.js'

export const W = {      // 全部雪地材质共用
  nsTrail: { value: null }, nsSnow: { value: null }, nsGrav: { value: null }, nsPad: { value: null }, nsIceN: { value: null }, nsIceI: { value: null },
  nsTop: { value: null }, nsTopK: { value: new THREE.Vector4(1, 1, 0, 1) },      // 俯拍深度图：xz 缩放，y = z - w * 深度
  nsBox: { value: new THREE.Vector2(1, 1) }, nsPadC: { value: new THREE.Vector3(0, 0, 10) }, nsWind: { value: new THREE.Vector4(0.95, -0.31, 0.5, 0) },      // 风向 xz、眼下的风力、累计吹过的距离
  nsDoor: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, 0, 0)) }, nxTime: U.nxTime,
  nsRoom: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, nsPaint: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, nsFoot: { value: new Float32Array(6).fill(-99) },      // 室内墙面的漆
}

const PARS = `
uniform sampler2D nsSnow; uniform highp sampler2D nsTop; uniform vec4 nsTopK; uniform vec4 nsWind;
float nsK = 0.0, nsHard = 0.0;
float nsHeight(vec2 w){ return nsTopK.z - nsTopK.w * texture2D(nsTop, w * nsTopK.xy + 0.5).r; }
float nsOpen(vec3 p, float soft){ float v = 0.0; for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 3 ? -1.0 : 1.0) * soft; v += smoothstep(-0.42, -0.16, p.y - nsHeight(p.xz + o)); } return v * 0.25; }
vec3 nsHash(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
/* 雪粒的起伏：大小两层，远处只留大的；z 是凹陷处的明暗 */
vec3 nsGrain(vec2 w, float d){
  vec3 a = texture2D(nsSnow, w * 0.21).xyz, b = texture2D(nsSnow, vec2(w.x * 0.83 - w.y * 0.56, w.x * 0.56 + w.y * 0.83) * 0.74 + 0.3).xyz; float n = 1.0 - smoothstep(3.0, 14.0, d);
  vec3 c = n > 0.01 ? texture2D(nsSnow, w * 2.7 + 0.1).xyz : vec3(0.5);
  return vec3((a.xy - 0.5) * 0.55 + (b.xy - 0.5) * 0.85 + (c.xy - 0.5) * 0.75 * n, a.z * 0.35 + b.z * 0.4 + mix(0.5, c.z, n) * 0.25);
}`

/* 雪的打光：光在雪里散开，明暗交界发蓝；朝向正好的雪晶一颗颗闪 */
const LIGHT = `
if (nsK > 0.02) {
  float l = dot(nxWN, nxSunW), dv = length(nxP - cameraPosition); vec3 sunC = directLight.color * RECIPROCAL_PI * diffuseColor.rgb * nsK;
  reflectedLight.directDiffuse += sunC * (clamp((l + 0.35) / 1.35, 0.0, 1.0) - clamp(l, 0.0, 1.0)) * vec3(0.34, 0.55, 0.92);
  float gz = 1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0); reflectedLight.directDiffuse += sunC * pow(gz, 4.0) * 0.22 * clamp(dot(nxGN, nxSunW) + 0.3, 0.0, 1.0);
  #if NX_TAPS > 1
  if (dv < 34.0) {
    vec3 H = normalize(nxSunW + normalize(cameraPosition - nxP)); vec2 w = abs(nxGN.y) > 0.55 ? nxP.xz : (abs(nxGN.x) > abs(nxGN.z) ? nxP.zy : nxP.xy); float L = log2(max(dv, 1.4) * 0.62), l0 = floor(L), f = L - l0, s = 0.0;
    for (int i = 0; i < 2; i++) { float z = 0.0052 * exp2(l0 + float(i)); vec2 g = w / z, c = floor(g); vec3 r = nsHash(mod(c, 4096.0) + (l0 + float(i)) * 19.0); vec2 o = g - c - 0.5 - (r.yz - 0.5) * 0.5;
      vec3 n = normalize(nxWN + (nsHash(mod(c, 4096.0) + 57.0) - 0.5) * 1.5); s += smoothstep(0.9955, 0.9995, dot(n, H)) * smoothstep(0.30, 0.08, length(o)) * (i == 0 ? 1.0 - f : f) * (0.4 + r.x); }
    reflectedLight.directSpecular += directLight.color * s * (1.0 - 0.75 * nsHard) * nsK * 2.6 * smoothstep(34.0, 20.0, dv) * smoothstep(0.0, 0.25, l);
  }
  #endif
}`

/* 露天朝上的面盖雪。lo、hi 是开始盖和盖满的朝上程度 */
const cover = (lo, hi, big, all) => `
{
  vec3 g = inverseTransformDirection(nonPerturbedNormal, viewMatrix), wn = inverseTransformDirection(normal, viewMatrix); float dv = distance(nxP, cameraPosition); if (dot(g, cameraPosition - nxP) < 0.0) { g = -g; wn = -wn; }
  vec2 cw = abs(g.y) > 0.5 ? nxP.xz : (abs(g.x) > abs(g.z) ? nxP.zy : nxP.xy);      // 陡面按侧面取样，否则雪的纹理会竖着拉长
  vec3 a = nsGrain(cw, dv); float br = texture2D(nsSnow, cw * 0.09 + 0.05).z - 0.5${big ? ' + (texture2D(nsSnow, cw * 0.023).z - 0.5) * 1.2' : ''};
  float up = mix(wn.y, g.y, ${big ? '0.55' : '0.45'}) + br * ${big ? '0.34' : '0.28'} + (a.z - 0.5) * 0.24, k = smoothstep(${lo.toFixed(2)}, ${hi.toFixed(2)}, up) * smoothstep(0.02, 0.22, g.y);
  ${all ? 'k = 1.0;' : `if (k > 0.004) k *= nsOpen(nxP + vec3(g.x, 0.0, g.z) * ${big ? '0.5' : '0.22'} + vec3(0.0, 0.10, 0.0), ${big ? '0.5' : '0.11'});`}
  ${all || !big ? '' : 'k *= smoothstep(0.24, 0.46, abs(normalize(cross(dFdx(nxP), dFdy(nxP))).y) + br * 0.25);      // 三角面本身是竖的就挂不住雪，不看平滑过的法线'}
  diffuseColor.rgb *= 1.0 - 0.45 * k * (1.0 - k) * 2.0;      // 雪的边沿压着一道浅影，看着有厚度
  k = smoothstep(0.32, 0.62, k); nsK = k;
  ${big ? 'vec3 lg = texture2D(nsSnow, nxP.xz * 0.045 + 0.2).xyz; a.xy += (lg.xy - 0.5) * 0.8;' : ''}
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.83, 0.865, 0.905) * (0.90 + 0.14 * a.z), k); roughnessFactor = mix(roughnessFactor, 0.72, k); metalnessFactor *= 1.0 - k;
  normal = normalize(mix(normal, (viewMatrix * vec4(normalize(g + vec3(a.x, 0.0, -a.y) * 0.55), 0.0)).xyz * sign(dot(nonPerturbedNormal, (viewMatrix * vec4(g, 0.0)).xyz)), k));
}`

const GROUND = `
{
  float dv = distance(nxP, cameraPosition); vec2 w = nxP.xz; vec4 T = texture2D(nsTrail, w * nsBox + 0.5); vec2 s = T.rg * 2.0 - 1.0; vec3 N = vec3(s.x, sqrt(max(0.04, 1.0 - dot(s, s))), -s.y), G = nsGrain(w, dv);
  float big = texture2D(nsSnow, w * 0.037 + 0.13).z, comp = T.b, th = T.a + (G.z - 0.5) * 0.30 + (big - 0.5) * 0.10;
  // 顺风的细雪贴着地面一缕一缕地跑
  vec2 q = vec2(dot(w, nsWind.xy), dot(w, vec2(-nsWind.y, nsWind.x))); float st = texture2D(nxNoise, vec2((q.x - nsWind.w) * 0.034, q.y * 0.16)).r * 0.55 + texture2D(nxNoise, vec2((q.x - nsWind.w * 1.35) * 0.09, q.y * 0.43 + 0.3)).g * 0.45, gu = texture2D(nxNoise, vec2((q.x - nsWind.w * 0.7) * 0.006, q.y * 0.011)).g;
  float dr = smoothstep(0.52, 0.86, st) * smoothstep(0.35, 0.8, gu + nsWind.z * 0.5) * nsWind.z;
  float snow = smoothstep(0.24, 0.36, th + dr * 0.18), slush = smoothstep(0.46, 0.30, th);
  N = normalize(vec3(N.x * 1.25, N.y, N.z * 1.25) + vec3(G.x, 0.0, -G.y) * mix(0.95, 0.55, comp) * (1.0 - dr * 0.6)); N = normalize(mix(N, vec3(0.0, 1.0, 0.0), dr * 0.3));
  vec3 c = mix(vec3(0.865, 0.892, 0.925), vec3(0.70, 0.745, 0.80), smoothstep(0.2, 0.95, comp)) * (0.74 + 0.34 * G.z) * (0.95 + 0.1 * big); c = mix(c, vec3(0.42, 0.46, 0.50), slush * 0.62); c = mix(c, vec3(0.90, 0.92, 0.95), dr * 0.75);
  // 雪薄的地方露出底下的碎石；停机坪露出刷了漆的水泥
  if (snow < 0.995) {
    vec2 p = (w - nsPadC.xy) / (nsPadC.z * 2.0) + 0.5; float in_ = step(max(abs(p.x - 0.5), abs(p.y - 0.5)), 0.498), wet = 1.0 - 0.55 * smoothstep(0.0, 0.3, th);
    vec3 b = texture2D(nsGrav, w * 0.42).rgb, pd = texture2D(nsPad, p).rgb; if (in_ > 0.5) b = pd;
    b *= b; b *= mix(0.55, 0.9, wet); vec3 bn = normalize(vec3(s.x * 0.5 + G.x * 0.5, 1.0, -s.y * 0.5 - G.y * 0.5));
    diffuseColor.rgb = mix(b, c, snow); roughnessFactor = mix(mix(0.34, 0.86, wet), mix(0.80, 0.60, comp), snow); N = normalize(mix(bn, N, snow));
  } else { diffuseColor.rgb = c; roughnessFactor = mix(0.80, 0.58, comp); }
  metalnessFactor = 0.0; nsK = snow; nsHard = max(comp * 0.8, slush); normal = normalize((viewMatrix * vec4(N, 0.0)).xyz);
}`

const ICE = (floor) => `
{
  vec3 g = inverseTransformDirection(nonPerturbedNormal, viewMatrix), v = normalize(nxP - cameraPosition); if (dot(g, v) > 0.0) g = -g; vec3 a = pow(abs(g), vec3(5.0)); a /= a.x + a.y + a.z; float dv = distance(nxP, cameraPosition);
  #define NS3(t, p, k) (texture2D(t, (p).zy * k) * a.x + texture2D(t, (p).xz * k) * a.y + texture2D(t, (p).xy * k) * a.z)
  ${floor ? `vec3 m = texture2D(nsIceN, nxP.xz * 0.23).xyz - 0.5; vec3 d = vec3(m.x, 0.0, -m.y) * 0.22;`
    : `vec3 mx = texture2D(nsIceN, nxP.zy * vec2(0.30, 0.36)).xyz - 0.5, my = texture2D(nsIceN, nxP.xz * 0.30).xyz - 0.5, mz = texture2D(nsIceN, nxP.xy * vec2(0.30, 0.36)).xyz - 0.5; vec3 d = (vec3(0.0, mx.y, mx.x) * a.x + vec3(my.x, 0.0, my.y) * a.y + vec3(mz.x, mz.y, 0.0) * a.z) * 1.25;`}
  vec3 N = normalize(g + d), r = refract(v, normalize(g + d * 0.5), 0.76); float dn = max(-dot(r, g), 0.22);
  vec4 i0 = NS3(nsIceI, nxP + r * (0.05 / dn), 0.42), i1 = NS3(nsIceI, nxP + r * (0.30 / dn) + 3.7, 0.27), i2 = NS3(nsIceI, nxP + r * (0.95 / dn) + 9.1, 0.16);
  float cl = texture2D(nxNoise, (nxP.xz + nxP.y * 0.7) * 0.09).r, crack = i0.r * 0.55 + i1.r * 0.75 + i2.r * 0.55, bub = i0.g * 0.7 + i1.g * 0.6, mist = i1.b * 0.5 + i2.b * 0.5;
  vec3 deep = mix(vec3(0.018, 0.115, 0.205), vec3(0.075, 0.30, 0.42), smoothstep(0.25, 0.8, mist * 0.6 + cl * 0.4)); vec3 c = deep + vec3(0.50, 0.66, 0.74) * (crack * 0.42 + bub * 0.32) + vec3(0.10, 0.20, 0.25) * smoothstep(0.55, 0.9, mist);
  float rough = 0.10 + 0.22 * i0.b * (1.0 - smoothstep(0.0, 20.0, dv) * 0.4);
  // 表面的霜和吹进来的雪
  vec3 G = nsGrain(nxP.xz, dv); float fr = smoothstep(${floor ? '0.52, 0.74' : '0.60, 0.95'}, cl * 0.6 + G.z * 0.4 + ${floor ? '0.0' : 'max(g.y, 0.0) * 0.5'}), op = nsOpen(nxP, 0.9); ${floor ? 'fr = max(fr * 0.85, smoothstep(0.10, 0.55, op * 0.7 + nsOpen(nxP, 2.4) * 0.6 + (cl - 0.5) * 0.5 + (G.z - 0.5) * 0.35)); op = max(op, fr * 0.6);' : 'fr = max(fr * 0.5, op * smoothstep(0.35, 0.7, g.y + (G.z - 0.5) * 0.6));'}
  c = mix(c, vec3(${floor ? '0.84, 0.875, 0.915' : '0.74, 0.80, 0.86'}) * (0.80 + 0.26 * G.z), fr); rough = mix(rough, 0.62, fr); N = normalize(mix(N, g + vec3(G.x, 0.0, -G.y) * 0.4, fr));
  diffuseColor.rgb = c; roughnessFactor = rough; metalnessFactor = 0.0; nsK = fr * op; nsHard = 0.4; nsIce = (1.0 - fr) * (0.35 + 0.65 * smoothstep(0.3, 0.8, mist)); normal = normalize((viewMatrix * vec4(N, 0.0)).xyz);
}`
/* 天光从冰层背后透过来，越薄越亮 */
const ICE_END = `
{ vec3 e = nxAmbient(nxGN); float th = 1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0);
  totalEmissiveRadiance += (dot(e, vec3(0.2, 0.4, 0.4)) * 0.7 + 0.05) * nsIce * mix(vec3(0.020, 0.150, 0.235), vec3(0.085, 0.31, 0.40), th * th);
  float back = clamp(dot(-nxGN, nxSunW) * 0.6 + 0.4, 0.0, 1.0); totalEmissiveRadiance += directLight.color * nsIce * back * vec3(0.004, 0.022, 0.033); }`

/* 水泥地：门口踩进来的雪化成水，越靠门越湿；抛光面掠射时有倒影 */
const FLOOR = `
{
  vec3 g = inverseTransformDirection(nonPerturbedNormal, viewMatrix); float up = smoothstep(0.9, 0.98, g.y), near = 0.0;
  for (int i = 0; i < 12; i++) { vec4 q = nsDoor[i]; if (q.w > 0.0 && abs(nxP.y - q.y) < 1.8) near = max(near, 1.0 - distance(nxP.xz, q.xz) / q.w); }
  vec2 n1 = texture2D(nxNoise, nxP.xz * 0.07).rg, n2 = texture2D(nxNoise, nxP.xz * 0.33 + 0.37).rg; float h = n1.g * 0.55 + n2.r * 0.45, T = 0.90 - 0.62 * smoothstep(0.0, 0.9, near);
  float damp = smoothstep(T - 0.20, T, h) * up, pool = nsPool = smoothstep(T, T + 0.05, h) * up;
  #ifdef USE_MAP
  diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(map, vMapUv, 7.0).rgb, 0.42 * up);      // 压一压斑驳，免得比人还抢眼
  #endif
  diffuseColor.rgb *= mix(1.0, 0.46, damp); roughnessFactor = mix(mix(min(roughnessFactor, 0.62) * mix(0.72, 1.0, n2.g), 0.30, damp * 0.8), 0.04, pool);
  normal = normalize(mix(normal, nonPerturbedNormal, max(pool * 0.985, 0.35 * up)));
}`
/* 室内墙面：下半截刷漆，漆面磨亮、边角掉漆，墙根蹭脏。每间屋一个盒子，w 是漆面顶高，负数表示只刷一道色带 */
const WALL = `
{
  vec3 g = inverseTransformDirection(nonPerturbedNormal, viewMatrix); vec4 c = vec4(0.0); float foot = 0.0;
  for (int i = 0; i < 6; i++) { vec4 r = nsRoom[i]; if (nxP.x > r.x && nxP.z > r.y && nxP.x < r.z && nxP.z < r.w) { c = nsPaint[i]; foot = nsFoot[i]; } }
  if (c.w != 0.0 && abs(g.y) < 0.5) {
    vec2 w = abs(g.x) > abs(g.z) ? nxP.zy : nxP.xy, a = texture2D(nxNoise, w * vec2(0.09, 0.13)).rg, b = texture2D(nxNoise, w * vec2(0.55, 0.47) + 0.31).rg, e = texture2D(nxNoise, w * vec2(2.3, 0.9) + 0.6).rg;
    float top = abs(c.w), y = nxP.y - top + (e.g - 0.5) * 0.006, k = c.w > 0.0 ? smoothstep(0.004, -0.004, y) : smoothstep(0.004, -0.004, abs(y) - 0.075), line = c.w > 0.0 ? smoothstep(0.004, -0.004, abs(y - 0.045) - 0.022) : 0.0;
    float chip = smoothstep(0.665, 0.70, a.g * 0.42 + b.r * 0.36 + e.r * 0.22 + 0.10 * smoothstep(0.5, 0.0, nxP.y - foot)); k = max(k, line) * (1.0 - chip);
    vec3 pc = line > 0.5 ? c.rgb * 0.35 : c.rgb; pc *= 0.86 + 0.24 * a.r + 0.10 * (e.g - 0.5); float lum = dot(diffuseColor.rgb, vec3(0.33)); diffuseColor.rgb = mix(diffuseColor.rgb, pc * (0.75 + 0.8 * lum), k * 0.95); roughnessFactor = mix(roughnessFactor, 0.34 + 0.28 * b.g, k); normal = normalize(mix(normal, nonPerturbedNormal, k * 0.45));
    if (foot > -50.0) diffuseColor.rgb *= 1.0 - 0.42 * smoothstep(0.55 + 0.5 * a.g, 0.0, nxP.y - foot) * (0.5 + b.g);
  }
}`
const MIRROR = (w) => `
{ vec3 vd = normalize(nxP - cameraPosition); float k = ${w}; if (k > 0.03 && nxWN.y > 0.5) { vec3 r = reflect(vd, normalize(mix(nxWN, vec3(0.0, 1.0, 0.0), 0.55))); r.y = max(r.y, 0.02); vec3 q = nxP + vec3(0.0, 0.012, 0.0), y = vec3(0.0, 0.006 + material.roughness * 0.10, 0.0); float j = nxIGN(gl_FragCoord.xy);
  vec4 m = nxMirror(q, normalize(r + y * (j - 0.5) * 2.0), j), n = nxMirror(q, normalize(r - y * j), fract(j + 0.5)); m = vec4((m.rgb * m.a + n.rgb * n.a) / max(m.a + n.a, 1e-3), (m.a + n.a) * 0.5); nxR = mix(nxR, m.rgb, m.a * k); nxOcc = mix(nxOcc, 1.0, m.a * k); } }`

/* kind → 接到 patch() 里的片段 */
export function snowKind(kind, q) {
  const ssr = q.post && q.ssr && (kind === 'floor' || kind === 'icefloor') ? q.ssr : 0, u = { ...W }
  const k = { ground: { normal: GROUND, pars: 'uniform sampler2D nsTrail, nsGrav, nsPad; uniform vec2 nsBox; uniform vec3 nsPadC;', end: LIGHT }, cover: { normal: cover(0.46, 0.80), end: LIGHT }, cap: { normal: cover(0, 0.1, false, true), end: LIGHT }, rock: { normal: cover(0.36, 0.66), end: LIGHT }, hill: { normal: cover(0.50, 0.74, true), end: LIGHT },
    ice: { normal: ICE(false), pars: 'uniform sampler2D nsIceN, nsIceI; float nsIce = 0.0;', end: LIGHT + ICE_END }, icefloor: { normal: ICE(true), pars: 'uniform sampler2D nsIceN, nsIceI; float nsIce = 0.0;', end: LIGHT + ICE_END, env: ssr ? MIRROR('(1.0 - smoothstep(0.25, 0.55, material.roughness))') : '' },
    wall: { normal: WALL, pars: 'uniform vec4 nsRoom[6], nsPaint[6]; uniform float nsFoot[6];', end: '' }, floor: { normal: FLOOR, pars: 'uniform vec4 nsDoor[12]; float nsPool = 0.0;', end: '', env: ssr ? MIRROR('max(nsPool, 0.55 * (1.0 - smoothstep(0.35, 0.75, material.roughness)))') : '' } }[kind]
  return { key: kind + (ssr || ''), uniforms: u, pars: PARS + (k.pars || '') + (ssr ? SSR(ssr) : ''), normal: k.normal, end: k.end, env: k.env || '' }
}

/* 从正上方拍一张深度图：积雪、飘雪都查它，判断头顶有没有东西 */
export function lookDown(r, root, [sx, sz], top = 45, range = 90) {
  const t = new THREE.WebGLRenderTarget(2048, 1536, { depthBuffer: true, generateMipmaps: false }), d = t.depthTexture = new THREE.DepthTexture(2048, 1536, THREE.UnsignedIntType); d.minFilter = d.magFilter = THREE.NearestFilter
  const c = new THREE.OrthographicCamera(-sx / 2, sx / 2, sz / 2, -sz / 2, 0, range), over = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false }), old = [], prev = r.getRenderTarget(), auto = r.autoClear
  c.up.set(0, 0, -1); c.position.set(0, top, 0); c.lookAt(0, 0, 0); c.updateMatrixWorld()
  root.traverse((o) => { if (o.isMesh) { old.push([o, o.material, o.visible]); if (o.userData.noCast || o.material.transparent || /metal_dark|icicle|fabric|_glass|litter/.test(o.material.name)) o.visible = false; o.material = over } })
  r.autoClear = true; r.setRenderTarget(t); r.clear(); r.render(root, c); r.setRenderTarget(prev); r.autoClear = auto; for (const [o, m, v] of old) { o.material = m; o.visible = v }
  W.nsTop.value = d; W.nsTopK.value.set(1 / sx, -1 / sz, top, range)
  return t
}
