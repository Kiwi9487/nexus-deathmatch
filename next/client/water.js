/* 海面。浪由三块无缝拼接的波浪贴图叠成（83、19、4.7 米），每块由几十列真实水波的频率和方向相加，每帧在显卡上重算；
 * 顶点按大浪起伏，法线带着细浪。远处看不清的细浪折算成粗糙度，所以阳光会自己铺成一条由密到疏的碎光带。 */
import * as THREE from 'three'
import { SSR, U, noise } from './shading.js'

const TILES = [[83, 9, 0.020, 34, 0.9], [19, 2.1, 0.062, 34, 1.0], [5.3, 0.16, 0.13, 40, 1.1]]      // [边长, 最短波长, 坡度均方根, 波数, 尖峰]
const WIND = 0.95, N = 40
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647)
/* 按风浪谱挑出一组能无缝重复的水波 */
function waves([L, min, slope, n], seed) {
  const r = rng(seed), out = [], K = 2 * Math.PI / L, m = L / min
  for (let guard = 0; out.length < n && guard < 9000; guard++) {
    const len = m ** r(), a = WIND + (r() + r() + r() - 1.5) * 2.1, i = Math.round(Math.cos(a) * len), j = Math.round(Math.sin(a) * len); if (!i && !j) continue
    const k = K * Math.hypot(i, j); out.push({ x: K * i, z: K * j, k, a: (0.4 + r() * 1.2) * (0.35 + 0.65 * Math.cos(a - WIND) ** 2) / k, p: r() * 6.2832, w: Math.sqrt(9.81 * k + 0.000074 * k ** 3) })
  }
  const s = Math.sqrt(out.reduce((q, w) => q + (w.a * w.k) ** 2 / 2, 0)); for (const w of out) w.a *= slope / s
  return out
}
const quad = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); return g }

export function canOcean(r) { return !!(r.extensions.get('EXT_color_buffer_float') || r.extensions.get('EXT_color_buffer_half_float')) }

/* 以镜头为圆心、由密到疏的圆盘网格，一直铺到地平线 */
function disc(rings, spokes, far) {
  const P = [0, 0, 0], I = []
  for (let i = 1; i <= rings; i++) { const r = 0.3 * i + far * (i / rings) ** 5.2; for (let j = 0; j < spokes; j++) { const a = (j + (i & 1) * 0.5) / spokes * Math.PI * 2; P.push(Math.cos(a) * r, 0, Math.sin(a) * r) } }
  const at = (i, j) => 1 + (i - 1) * spokes + (j + spokes) % spokes
  for (let j = 0; j < spokes; j++) I.push(0, at(1, j + 1), at(1, j))
  for (let i = 1; i < rings; i++) for (let j = 0; j < spokes; j++) { const o = i & 1; I.push(at(i, j), at(i, j + 1), at(i + 1, j + o), at(i, j + 1), at(i + 1, j + 1 + o), at(i + 1, j + o)) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g
}

/* sea: { y 水面高度, wall 码头岸线的 z, hull 船壳参数 } */
export class Ocean {
  constructor(skyU, SKY, q, sea) {
    const size = q.post ? 256 : 128; this.sets = TILES.map((t, i) => waves(t, 11 + i * 97)); this.sea = sea
    this.rt = TILES.map(() => { const t = new THREE.WebGLRenderTarget(size, size, { count: 2, type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }); for (const x of t.textures) { x.wrapS = x.wrapT = THREE.RepeatWrapping; x.generateMipmaps = true; x.minFilter = THREE.LinearMipmapLinearFilter; x.anisotropy = q.post ? 8 : 2 } return t })
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene = new THREE.Scene()
    this.wm = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { W: { value: Array.from({ length: N }, () => new THREE.Vector4()) }, n: { value: 0 }, L: { value: 1 }, chop: { value: 1 } },
      vertexShader: 'out vec2 u; void main(){ u = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `precision highp float; in vec2 u; uniform vec4 W[${N}]; uniform int n; uniform float L, chop; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1;
        void main(){ vec2 p = u * L; vec3 d = vec3(0.0); vec2 s = vec2(0.0); vec3 j = vec3(0.0);
          for (int i = 0; i < n; i++) { vec4 w = W[i]; float a = dot(w.xy, p) + w.w, c = cos(a) * w.z, b = sin(a) * w.z, k = length(w.xy); vec2 e = w.xy / k; d += vec3(-e * b * chop, c).xzy; s -= w.xy * b; j -= vec3(e.x * w.x, e.y * w.y, e.x * w.y) * c * chop; }
          o0 = vec4(d, 1.0); o1 = vec4(s, dot(s, s), (1.0 + j.x) * (1.0 + j.y) - j.z * j.z); }` })
    const m = new THREE.Mesh(quad(), this.wm); m.frustumCulled = false; this.scene.add(m)
    noise()
    const h = sea.hull, T = (i) => `texture2D(s${i}, uv0 / ${TILES[i][0].toFixed(1)})`
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...skyU, nxTime: U.nxTime, nxFog: U.nxFog, nxPrev: U.nxPrev, nxPrevVP: U.nxPrevVP, nxPrevOn: U.nxPrevOn, nxNoise: U.nxNoise, nxSunMap: U.nxSunMap, nxSunMat: U.nxSunMat, d0: { value: this.rt[0].textures[0] }, d1: { value: this.rt[1].textures[0] }, s0: { value: this.rt[0].textures[1] }, s1: { value: this.rt[1].textures[1] }, s2: { value: this.rt[2].textures[1] }, eye: { value: new THREE.Vector2() } },
      vertexShader: `varying vec3 w; varying vec2 uv0; varying float hgt; uniform vec2 eye; uniform sampler2D d0, d1;
        void main(){ vec2 p = position.xz + eye; uv0 = p; float r = length(position.xz), l = log2(1.0 + r * 0.035);
          vec3 d = textureLod(d0, p / 83.0, l * 0.8).xyz + textureLod(d1, p / 19.0, l * 2.0).xyz * (1.0 - smoothstep(20.0, 90.0, r)); d *= 1.0 - smoothstep(200.0, 700.0, r);
          d.xz *= smoothstep(0.0, 2.5, p.y - ${sea.wall.toFixed(2)});
          hgt = d.y; w = vec3(p.x, ${sea.y.toFixed(2)}, p.y) + d; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
      fragmentShader: `varying vec3 w; varying vec2 uv0; varying float hgt; uniform float nxTime; uniform vec4 nxFog; uniform sampler2D s0, s1, s2, nxNoise; uniform highp sampler2DShadow nxSunMap; uniform mat4 nxSunMat; ${SKY} ${q.ssr ? SSR(q.ssr) : ''}
        #include <common>
        float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float shade(vec3 p){ vec3 s = (nxSunMat * vec4(p, 1.0)).xyz * 0.5 + 0.5; return all(greaterThan(s, vec3(0.0))) && all(lessThan(s, vec3(1.0))) ? texture(nxSunMap, s) : 1.0; }
        ${h ? `float hull(vec2 p){ float x = p.x - (${h.x.toFixed(2)}), t = clamp(x / ${h.l.toFixed(2)}, 0.0, 1.0); return x < 0.0 ? length(vec2(x, p.y - ${h.z.toFixed(2)})) : (abs(p.y - ${h.z.toFixed(2)}) - ${h.b.toFixed(2)} * pow(sin(t * 1.5708), 0.82)) * mix(0.55, 1.0, t); }` : ''}
        void main(){
          vec3 v = w - cameraPosition; float dist = length(v); v /= dist;
          float gust = texture2D(nxNoise, uv0 * 0.0031 + nxTime * 0.0012).r, big = texture2D(nxNoise, uv0 * 0.0009 - nxTime * 0.0004).g, kc = mix(0.45, 1.2, smoothstep(0.15, 0.85, gust * 0.65 + big * 0.35));
          vec4 a = ${T(0)}, b = ${T(1)}, c4 = ${T(2)}; 
          // 每层再叠一份转过角度、放大过的自己，远处看不出重复
          mat2 R1 = mat2(0.829, 0.559, -0.559, 0.829), R2 = mat2(0.914, -0.407, 0.407, 0.914); vec4 a2 = texture2D(s0, R1 * uv0 / 134.0), b2 = texture2D(s1, R2 * uv0 / 31.0); a2.xy = a2.xy * R1; b2.xy = b2.xy * R2;
          vec2 s = (a.xy + a2.xy) * 0.74 + (b.xy + b2.xy) * 0.72 * mix(0.8, 1.1, gust) + c4.xy * kc;
          // 缩小后平均掉的坡度变成粗糙度
          float var = (max(0.0, a.z - dot(a.xy, a.xy)) + max(0.0, a2.z - dot(a2.xy, a2.xy)) + max(0.0, b.z - dot(b.xy, b.xy)) + max(0.0, b2.z - dot(b2.xy, b2.xy))) * 0.54 + max(0.0, c4.z - dot(c4.xy, c4.xy)) * kc * kc + 0.0007;
          vec3 n = normalize(vec3(-s.x, 1.0, -s.y)); float nv = dot(-v, n); if (nv < 0.02) { n = normalize(n - v * (0.02 - nv)); nv = 0.02; }
          float sg = sqrt(var), fr = 0.02 + 0.98 * pow(1.0 - nv, 5.0 * exp(-2.69 * sg)) / (1.0 + 22.7 * pow(sg, 1.5)), sh = shade(w + vec3(0.0, 0.05, 0.0));
          // 天空的倒影：按粗糙度在四个方向上取平均
          vec3 sky = vec3(0.0); vec2 f = normalize(v.xz + 1e-4), e = vec2(-f.y, f.x); vec3 r0 = reflect(v, n); r0.y = abs(r0.y) + 0.01; r0 = normalize(r0);
          for (int i = 0; i < 4; i++) { vec2 o = (i < 2 ? f : e) * (i == 0 || i == 2 ? 1.0 : -1.0) * sg * 1.1; vec3 r = reflect(v, normalize(vec3(-s.x + o.x, 1.0, -s.y + o.y))); r.y = abs(r.y) + 0.02 + sg * 0.25; sky += nxSky(normalize(r), 0.0); }
          sky *= 0.25;
          ${q.ssr ? 'if (dist < 160.0) { vec3 rm = reflect(v, normalize(vec3(-s.x, 1.0 + dist * 0.12, -s.y))); rm.y = max(rm.y, 0.02); vec4 mr = nxMirror(vec3(w.x, max(w.y, ' + sea.y.toFixed(2) + ') + 0.12 + dist * 0.004, w.z), rm, 0.5); mr.a *= smoothstep(0.35, 0.8, w.y + rm.y * nxFar + ' + (-sea.y).toFixed(2) + '); if (nxFar > 900.0) mr.rgb = max(mr.rgb, sky * 0.62); sky = mix(sky, mr.rgb, mr.a * (1.0 - smoothstep(90.0, 160.0, dist))); }' : ''}
          // 水体本身的颜色：向下看是深青，浪尖逆光时透出亮绿
          vec3 up = nxSky(vec3(0.0, 1.0, 0.0), 0.0) * 2.4 + sunC.rgb * sunC.w * 0.22 * sh, deep = vec3(0.0042, 0.0185, 0.0215) * up;
          float back = pow(max(dot(normalize(vec3(v.x, 0.0, v.z)), normalize(vec3(sun.x, 0.0, sun.z))), 0.0), 3.0), crest = clamp(hgt * 2.6 + 0.35 + dot(s, -f) * 1.4, 0.0, 1.6);
          deep += vec3(0.0035, 0.019, 0.0175) * sunC.w * (0.05 + 0.40 * back) * crest * crest * (0.35 + 0.65 * sh);
          vec3 c = mix(deep, sky, fr);
          // 阳光：把坡度当成高斯分布的小镜面
          vec3 H = normalize(sun - v); vec2 z = H.xz / max(H.y, 0.05) + s; float vs = var * 0.5 + 0.0004, pd = exp(-dot(z, z) / (2.0 * vs)) / (6.2832 * vs), fh = 0.02 + 0.98 * pow(1.0 - max(dot(-v, H), 0.0), 5.0);
          c += sunC.rgb * sunC.w * sh * min(pd * fh / (4.0 * pow(H.y, 4.0) * max(nv, 0.12)), 60.0) * 0.5;
          // 白沫：浪头翻卷处，以及拍在码头和船壳上的一圈
          float J = a.w + b.w * 1.0 - 1.0, g1 = texture2D(nxNoise, uv0 * 0.21 + s * 0.12 + nxTime * 0.006).r, g2 = texture2D(nxNoise, uv0 * 0.83 - s * 0.2 - nxTime * 0.011).g, lace = g1 * 0.55 + g2 * 0.45;
          float edge = w.z - ${sea.wall.toFixed(2)}; ${h ? 'edge = min(edge, abs(hull(w.xz)) * 1.3);' : ''}
          float lap = 0.32 + 0.34 * texture2D(nxNoise, uv0 * 0.045 + nxTime * 0.013).r + hgt * 1.4, shore = 1.0 - smoothstep(lap * 0.25, lap + 0.55, edge), fo = max((1.0 - smoothstep(0.62, 0.86, J)) * 0.85, shore * 0.95);
          float foam = smoothstep(1.0 - fo, 1.25 - fo * 0.75, lace) * smoothstep(0.0, 0.1, fo) * (1.0 - smoothstep(60.0, 260.0, dist)); foam += shore * 0.10;
          c = mix(c, vec3(0.62, 0.66, 0.66) * (nxSky(vec3(0.0, 1.0, 0.0), 0.0) * 1.6 + sunC.rgb * sunC.w * 0.27 * max(sun.y, 0.25) * sh), clamp(foam, 0.0, 1.0) * 0.85);
          vec3 fog = nxFog.rgb * (1.0 + 0.9 * pow(max(dot(v, sun), 0.0), 8.0)); c = mix(c, fog, 1.0 - exp(-max(dist - 60.0, 0.0) * 0.0016));
          c = mix(c, nxSky(normalize(vec3(v.x, 0.004, v.z)), 0.0), smoothstep(260.0, 820.0, dist));
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    const mesh = this.mesh = new THREE.Mesh(disc(q.post ? 130 : 80, q.post ? 200 : 128, 860), this.mat); mesh.frustumCulled = false; mesh.userData.noCast = true; mesh.renderOrder = 2; mesh.name = 'water'
  }
  /* 每帧先更新波浪贴图 */
  update(r, time, cam) {
    const old = r.getRenderTarget(), u = this.wm.uniforms
    this.sets.forEach((s, i) => { s.forEach((w, k) => u.W.value[k].set(w.x, w.z, w.a, (w.p - w.w * time) % (Math.PI * 2))); u.n.value = s.length; u.L.value = TILES[i][0]; u.chop.value = TILES[i][4]; r.setRenderTarget(this.rt[i]); r.render(this.scene, this.cam) })
    r.setRenderTarget(old); this.mat.uniforms.eye.value.set(cam.position.x, cam.position.z)
  }
  dispose() { for (const t of this.rt) t.dispose(); this.wm.dispose(); this.mat.dispose(); this.mesh.geometry.dispose() }
}
