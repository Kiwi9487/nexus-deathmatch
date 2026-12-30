/* 渲染管线。高/中画质：HDR + MSAA → 泛光 → 调色；低画质：直接画到屏幕，用同一条色调曲线。 */
import * as THREE from 'three'
import { opt } from './options.js'
import { U } from './shading.js'

export const TIERS = {
  high: { dpr: 1.6, tex: 'hi', shadow: 4096, taps: 12, post: true, msaa: 4, aniso: 8, ssr: 22, fine: true },
  medium: { dpr: 1.25, tex: 'hi', shadow: 2048, taps: 5, post: true, msaa: 4, aniso: 4, ssr: 12, fine: true },
  low: { dpr: 1.0, tex: 'lo', shadow: 2048, taps: 1, post: false, msaa: 0, aniso: 2 },
}

export const EXPOSURE = 0.74
const VEIL = '0.17'
/* 曲线：中间调保持自然、亮部柔和收束，暗部留一点冷色，亮部偏暖 */
const TONE = `
vec3 nxTone(vec3 c){
  c *= ${EXPOSURE.toFixed(3)};
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(mix(vec3(l), c, 1.10), 0.0);
  const float a = 2.51, b = 0.05, d = 2.43, e = 0.60, f = 0.12;
  vec3 t = clamp((c * (a * c + b)) / (c * (d * c + e) + f), 0.0, 1.0);
  t = mix(t, vec3(dot(t, vec3(0.2126, 0.7152, 0.0722))), smoothstep(0.75, 1.0, l * 0.25) * 0.3);
  float m = dot(t, vec3(0.3333));
  t *= mix(vec3(0.965, 1.0, 1.045), vec3(1.02, 1.0, 0.972), smoothstep(0.02, 0.55, m));
  return t;
}`

export function createRenderer(canvas, tier) {
  const q = TIERS[tier]
  if (!q.post) {
    THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', TONE + '\nvec3 CustomToneMapping( vec3 color ) { return nxTone(color * toneMappingExposure); }')
  }
  const r = new THREE.WebGLRenderer({ canvas, antialias: !q.post, powerPreference: 'high-performance', stencil: !q.post, depth: true, alpha: false })
  r.toneMapping = q.post ? THREE.NoToneMapping : THREE.CustomToneMapping
  r.outputColorSpace = THREE.SRGBColorSpace
  r.autoClear = false
  r.info.autoReset = false
  return r
}

const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)))
quad.frustumCulled = false
const qcam = new THREE.Camera()
const VS = 'varying vec2 v; void main(){ v = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const mk = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false })

export class Post {
  constructor(r, q) {
    this.r = r; this.q = q
    const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }
    this.main = new THREE.WebGLRenderTarget(4, 4, { ...o, depthBuffer: true, stencilBuffer: true, resolveStencilBuffer: false, samples: q.msaa })      // 模板只在多重采样缓冲里用。Windows 上还原模板要把整屏读回内存再逐像素转换，每次约 8 毫秒，绝不能打开
    this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedInt248Type, undefined, undefined, undefined, undefined, undefined, undefined, THREE.DepthStencilFormat)      // 模板给敌人描边用
    // 半分辨率的上一帧（alpha 存距离），给水面倒影用
    this.prev = new THREE.WebGLRenderTarget(4, 4, o)
    this.cm = mk(`varying vec2 v; uniform sampler2D t; uniform highp sampler2D d; uniform vec2 nf; void main(){ float z = texture2D(d, v).r * 2.0 - 1.0; gl_FragColor = vec4(min(texture2D(t, v).rgb, vec3(24.0)), 2.0 * nf.x * nf.y / (nf.y + nf.x - z * (nf.y - nf.x))); }`, { t: { value: null }, d: { value: null }, nf: { value: new THREE.Vector2() } })
    this.down = Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(4, 4, o))
    this.up = Array.from({ length: 4 }, () => new THREE.WebGLRenderTarget(4, 4, o))
    this.dm = mk(`varying vec2 v; uniform sampler2D t; uniform vec2 px; uniform float first;
      vec4 s(vec2 o){ vec4 c = min(texture2D(t, v + o * px), vec4(24.0)); if (first > 0.5) { float l = max(c.r, max(c.g, c.b)); c.rgb *= smoothstep(1.2, 4.5, l); } return c; }
      void main(){ gl_FragColor = (s(vec2(0.0)) * 0.25 + (s(vec2(-1.0,-1.0)) + s(vec2(1.0,-1.0)) + s(vec2(-1.0,1.0)) + s(vec2(1.0,1.0))) * 0.125 + (s(vec2(-2.0,0.0)) + s(vec2(2.0,0.0)) + s(vec2(0.0,-2.0)) + s(vec2(0.0,2.0))) * 0.0625); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } })
    this.um = mk(`varying vec2 v; uniform sampler2D t; uniform sampler2D b; uniform vec2 px;
      void main(){ vec3 c = vec3(0.0); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += texture2D(t, v + vec2(x, y) * px).rgb * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0) / 16.0;
      gl_FragColor = vec4(c * 0.85 + texture2D(b, v).rgb, 1.0); }`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() } })
    this.vm = mk(`varying vec2 v; uniform sampler2D t; uniform vec2 px; uniform float k; uniform vec4 spot;
      void main(){ vec3 c = vec3(0.0); for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) c += texture2D(t, v + vec2(x, y) * px * 0.9).rgb * (3.0 - abs(float(x))) * (3.0 - abs(float(y))) / 81.0;
        c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), min(c, vec3(3.0)), 0.75); vec2 e = (v - spot.xy) * vec2(1.0, spot.z); float g = exp(-dot(e, e) * 9.0) * spot.w; gl_FragColor = vec4(c * ${VEIL} * (1.0 + g) + vec3(0.17, 0.162, 0.15) * g, smoothstep(0.0, 1.0, k)); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 0 }, spot: { value: new THREE.Vector4() } }); this.vm.transparent = true
    // 阳光光束：天空的 alpha 是 0，朝太阳方向做两遍径向模糊，被挡住的地方就留下一道道暗影
    this.rays = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { ...o, type: THREE.UnsignedByteType }))
    this.rm = mk(`varying vec2 v; uniform sampler2D t; uniform vec3 sun; uniform float len, first;
      void main(){ vec2 d = (sun.xy - v) * len; float a = 0.0, w = 0.0;
        for (int i = 0; i < 9; i++) { float f = float(i) / 8.0, k = 1.0 - f * 0.55; vec2 q = v + d * f; vec4 c = texture2D(t, clamp(q, 0.001, 0.999)); vec2 e = (q - sun.xy) * vec2(sun.z, 1.0);
          a += k * (first > 0.5 ? (1.0 - c.a) * exp(-dot(e, e) * 5.0) : c.r); w += k; }
        vec2 h = (v - sun.xy) * vec2(sun.z, 1.0); gl_FragColor = vec4(a / w * (first > 0.5 ? 1.0 : exp(-dot(h, h) * 2.6)), 0.0, 0.0, 1.0); }`, { t: { value: null }, sun: { value: new THREE.Vector3() }, len: { value: 1 }, first: { value: 1 } })
    this.fm = mk(`varying vec2 v; uniform sampler2D t; uniform sampler2D b; uniform sampler2D ray; uniform vec3 rayC; uniform vec2 px; uniform float time, low, dead, sharp, eye, glow, grain;
      ${TONE}
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
      vec3 g(vec2 u){ return nxTone((texture2D(t, u).rgb + texture2D(b, u).rgb * glow) * eye + texture2D(ray, u).r * rayC); }
      void main(){
        vec3 c = g(v);
        if (sharp > 0.0) { vec3 n = (g(v + vec2(px.x, 0.0)) + g(v - vec2(px.x, 0.0)) + g(v + vec2(0.0, px.y)) + g(v - vec2(0.0, px.y))) * 0.25; c = clamp(c + clamp(c - n, -0.12, 0.12) * sharp, 0.0, 1.0); }
        vec2 q = v - 0.5; float r2 = dot(q, q);
        if (low > 0.01) {                                  // 血量低：四周发虚、褪色，中间保持原样
          float k = low * smoothstep(0.045, 0.40, r2); vec2 o = q * 0.013 * k, p = vec2(-o.y, o.x) * 0.7;
          vec3 b = (g(v - o) + g(v + o) + g(v - o * 2.0) + g(v + p) + g(v - p)) * 0.2; c = mix(c, b, min(1.0, k * 2.2));
          c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))) * vec3(1.0, 0.95, 0.93), k * 0.85);
        }
        c *= 1.0 - r2 * 0.42;
        c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))) * vec3(0.92, 0.95, 1.0) * 0.8, dead);
        c = pow(c, vec3(1.0 / 2.2));
        c += (h(gl_FragCoord.xy) - 0.5) * grain;
        gl_FragColor = vec4(c, 1.0);
      }`, { t: { value: null }, b: { value: null }, ray: { value: null }, rayC: { value: new THREE.Vector3() }, px: { value: new THREE.Vector2() }, time: { value: 0 }, low: { value: 0 }, dead: { value: 0 }, sharp: { value: 0.45 }, eye: { value: 1 }, glow: { value: 0 }, grain: { value: 0 } })
  }
  /* 主菜单的景深：先画世界，按离对焦点的远近虚化，再把人物清清楚楚地画在上面。第一次用到时才建缓冲 */
  focus(cam, dist, grade, GRADE) {
    if (!this.dofm) {
      this.dofm = mk(`varying vec2 v; uniform sampler2D t; uniform vec2 px; uniform float f; ${GRADE}
        float coc(float d){ return clamp(abs(1.0 - f / d) - 0.12, 0.0, 0.8) * 1.25; }
        void main(){ vec4 m = texture2D(t, v); float r0 = coc(m.a); vec3 c = min(m.rgb, vec3(3.0)); float w = 1.0;
          for (int i = 1; i < 60; i++) { float q = sqrt(float(i) / 60.0), a = float(i) * 2.39996; vec4 s = texture2D(t, v + vec2(cos(a), sin(a)) * q * px * r0);
            float g = s.a > m.a - 0.5 ? 1.0 : smoothstep(q * r0 - 0.15, q * r0 + 0.05, coc(s.a)); c += min(s.rgb, vec3(3.0)) * g; w += g; }
          gl_FragColor = vec4(nxGrade(c / w, v), 1.0); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, f: { value: 4 }, ...grade })
      Object.assign(this.dofm, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor })      // 不动透明通道，天空的光束要用
    }
    const c = this.cm.uniforms, u = this.dofm.uniforms, H = this.main.height; c.t.value = this.main.texture; c.d.value = this.main.depthTexture; c.nf.value.set(cam.near, cam.far); this._pass(this.cm, this.prev)
    u.t.value = this.prev.texture; u.px.value.set(0.0135 * H / this.main.width, 0.0135); u.f.value = dist; this._pass(this.dofm, this.main); this.depth(false)
  }
  /* 平时用不到的几步（朝太阳看的光束、暂停时的虚化）也先编译好，免得打到一半才编译 */
  warm() { for (const t of [this.prev, ...this.rays, ...this.down, ...this.up]) this.r.initRenderTarget(t); return [this.cm, this.dm, this.um, this.vm, this.rm, this.fm].map((m) => { this.r.setRenderTarget(m === this.fm ? null : this.prev); const q = new THREE.Mesh(quad.geometry, m); return this.r.compileAsync(q, qcam) }) }
  setSize(w, h) {
    this.main.setSize(w, h); this.prev.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1)); U.nxPrevOn.value = 0
    for (let i = 0; i < 5; i++) { const s = 2 << i; this.down[i].setSize(Math.max(2, w / s | 0), Math.max(2, h / s | 0)); if (i < 4) this.up[i].setSize(Math.max(2, w / s | 0), Math.max(2, h / s | 0)) }
    this.fm.uniforms.px.value.set(1 / w, 1 / h); for (const t of this.rays) t.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2))
  }
  /* 接下来画进主缓冲的内容，深度要不要留给后面的步骤用（倒影、景深）。不用就不还原，省一遍全屏拷贝 */
  depth(on) { this.main.resolveDepthBuffer = on }
  _pass(m, target) { quad.material = m; this.r.setRenderTarget(target); this.r.render(quad, qcam) }
  /* 世界画完、武器还没画时存一份，下一帧的水面倒影从这里取 */
  keep(cam) { const u = this.cm.uniforms; u.t.value = this.main.texture; u.d.value = this.main.depthTexture; u.nf.value.set(cam.near, cam.far); this._pass(this.cm, this.prev); U.nxPrev.value = this.prev.texture; U.nxPrevVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); U.nxPrevOn.value = 1 }
  _shrink(first) { let src = this.main; this.down.forEach((d, i) => { const u = this.dm.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.first.value = i ? 0 : first; this._pass(this.dm, d); src = d }); return src }
  /* 打开面板时把世界虚化、压暗，选枪时枪再画在上面 */
  veil(k, spot) {
    this._shrink(0)
    const u = this.vm.uniforms, s = this.down[3]; u.t.value = s.texture; u.px.value.set(1 / s.width, 1 / s.height); u.k.value = k; u.spot.value.set(...(spot || [0, 0, 1, 0])); this._pass(this.vm, this.main)
  }
  finish(time, low, dead, sun, sunC) {
    let src = this._shrink(1)
    for (let i = 3; i >= 0; i--) { const u = this.um.uniforms; u.t.value = src.texture; u.b.value = this.down[i].texture; u.px.value.set(1 / src.width, 1 / src.height); this._pass(this.um, this.up[i]); src = this.up[i] }
    const f = this.fm.uniforms, R = this.rm.uniforms
    if (sun.z > 0) {
      R.sun.value.set(sun.x, sun.y, this.main.width / this.main.height)
      R.t.value = this.down[0].texture; R.len.value = 0.8; R.first.value = 1; this._pass(this.rm, this.rays[0])
      R.t.value = this.rays[0].texture; R.len.value = 0.1; R.first.value = 0; this._pass(this.rm, this.rays[1])
    }
    f.ray.value = this.rays[1].texture; f.rayC.value.copy(sunC).multiplyScalar(opt.rays ? Math.max(0, sun.z) : 0)
    f.sharp.value = opt.sharp; f.glow.value = opt.bloom ? 0.055 : 0; f.grain.value = opt.grain ? 0.016 : 0.004
    f.t.value = this.main.texture; f.b.value = src.texture; f.time.value = time % 10; f.low.value = low; f.dead.value = dead
    this._pass(this.fm, null)
  }
}
