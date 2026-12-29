/* 世界里的瞬时效果：曳光、弹孔、烟尘、火星、枪口闪光 */
import * as THREE from 'three'
import { U } from './shading.js'
import { clamp, lerp } from '../core/math.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const rnd = (a, b) => a + Math.random() * (b - a)
const PHONE = globalThis.matchMedia?.('(pointer: coarse)').matches
const MAX = 260, HOLES = PHONE ? 160 : 480, STAY = PHONE ? 45 : 75, TRACERS = 48, SHARDS = PHONE ? 48 : 140      // STAY：弹孔留多少秒

const DUST = {
  stone: { c: [0.62, 0.56, 0.48], n: 9, sparks: 3 }, brick: { c: [0.58, 0.44, 0.34], n: 9, sparks: 2 }, plaster: { c: [0.78, 0.72, 0.62], n: 11, sparks: 1 },
  concrete: { c: [0.56, 0.54, 0.50], n: 9, sparks: 3 }, metal: { c: [0.35, 0.33, 0.31], n: 3, sparks: 14 }, wood: { c: [0.42, 0.28, 0.17], n: 8, sparks: 0 }, cloth: { c: [0.35, 0.34, 0.32], n: 7, sparks: 0 }, awning: { c: [0.5, 0.45, 0.38], n: 5, sparks: 0 },
}

/* 弹孔图集里的第几行（tools/art/holes.py），和崩开以后露出来的颜色 */
const ROW = { plaster: 1, metal: 2, wood: 3, cloth: 4, awning: 4 }, FRESH = { stone: [0.52, 0.48, 0.42], brick: [0.44, 0.30, 0.23], concrete: [0.50, 0.49, 0.46], plaster: [0.50, 0.46, 0.40], metal: [0.42, 0.42, 0.43], wood: [0.50, 0.33, 0.18], cloth: [0.30, 0.28, 0.25], awning: [0.30, 0.28, 0.25] }

/* 每把枪的曳光，由枪种、威力、是否消音推出来，新加的枪不用另配。
 * c 颜色；px 屏幕上的粗细（按 1080p）；len 亮头的长度（米）；head 亮头、trail 尾迹的强度；T 尾迹留多久；haze 空气里留下的白痕；every 每几发有一发亮头 */
const HUE = { rifle: [5, 3, 1.25], smg: [5, 3.2, 1.5], sidearm: [5, 3.2, 1.5], shotgun: [5, 2.7, 1], sniper: [4.6, 4.3, 3.7], heavy: [6, 2.3, 0.75] }
export function tracerOf(w) {
  const k = clamp((w.dmg[0][2] - 28) / 90, 0, 1), auto = w.interval < 0.15
  if (w.loud < 20) return { c: [1.5, 1.45, 1.35], px: 1.7, len: 5, head: 0.55, trail: 0.2, T: 0.07, haze: 0.05, every: auto ? 2 : 1 }
  if (w.pellets > 1) return { c: HUE.shotgun, px: 1.7, len: 4, head: 0.7, trail: 0.18, T: 0.07, haze: 0, every: 1 }
  const sn = w.cls === 'sniper'
  return { c: HUE[w.cls] || HUE.rifle, px: lerp(2.3, 3.8, k), len: lerp(8, 16, k), head: 1, trail: lerp(0.3, 0.5, k), T: sn ? 0.16 : 0.1, haze: sn ? lerp(0.2, 0.34, k) : 0, every: w.cls === 'heavy' ? 3 : auto ? 2 : 1 }
}

export class Effects {
  constructor(scene, flashTex, holes) {
    this.now = 0; this.scene = scene; this.p = []; this.free = 0
    // 粒子：朝向镜头的软片；a.w 为加色程度（火星），可沿速度方向拉长
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3])
    this.aP = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.aC = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.aV = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4)
    for (const a of [this.aP, this.aC, this.aV]) a.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('ip', this.aP); g.setAttribute('ic', this.aC); g.setAttribute('iv', this.aV)
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 ip, ic, iv; varying vec2 q; varying vec4 c; varying float k; varying float s;
        void main(){ q = position.xy; c = ic; k = iv.w; s = ip.w * 7.0 + ip.x; vec4 m = viewMatrix * vec4(ip.xyz, 1.0);
          if (k > 0.5) { vec3 d = mat3(viewMatrix) * iv.xyz; vec2 n = normalize(vec2(-d.y, d.x) + 1e-5); m.xyz += d * position.y * 0.5; m.xy += n * position.x * ip.w; }
          else { float a = iv.x; m.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * ip.w; }
          gl_Position = projectionMatrix * m; }`,
      fragmentShader: `varying vec2 q; varying vec4 c; varying float k; varying float s;
        #include <common>
        float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(rand(i), rand(i + vec2(1,0)), f.x), mix(rand(i + vec2(0,1)), rand(i + vec2(1,1)), f.x), f.y); }
        void main(){ float a;
          if (k > 0.5) { a = (1.0 - q.x * q.x) * (1.0 - q.y * q.y); gl_FragColor = vec4(c.rgb * a * c.a, 0.0); }
          else { float r = length(q); a = smoothstep(1.0, 0.1, r + (n2(q * 2.3 + s) - 0.5) * 0.9 + (n2(q * 5.0 + s) - 0.5) * 0.35) * c.a; gl_FragColor = vec4(c.rgb, 1.0) * a; }
          if (a < 0.002) discard;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    this.pts = new THREE.Mesh(g, m); this.pts.frustumCulled = false; this.pts.renderOrder = 5; scene.add(this.pts); this.geo = g
    // 弹孔：不盖住墙面，而是乘在已经画好的墙上（所以阴影、贴图、远近都对得上），再加上新茬自己的颜色。hc：环境光和图集第几格；hf：新茬的颜色和出现的时间
    const hg = new THREE.PlaneGeometry(1, 1), inst = (k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(HOLES * 4), 4); hg.setAttribute(k, a); return a }; this.aH = inst('hc'); this.aF = inst('hf')
    this.hu = { map: { value: holes }, now: { value: 0 }, nxAmb: U.nxAmb, nxSunW: U.nxSunW, nxSunMap: U.nxSunMap, nxSunMat: U.nxSunMat, sun: { value: V(3, 3, 3) } }
    const hm = new THREE.ShaderMaterial({
      uniforms: this.hu, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: `attribute vec4 hc, hf; uniform float now, nxAmb; uniform vec3 sun; uniform mat4 nxSunMat; uniform highp sampler2DShadow nxSunMap; varying vec2 u, cell; varying vec3 A, S, F, P, X, Y, N; varying float k;
        void main(){ float age = now - hf.w; k = 1.0 - smoothstep(${(STAY - 7).toFixed(1)}, ${STAY.toFixed(1)}, age); if (k <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          u = vec2(uv.x, 1.0 - uv.y); cell = vec2(mod(hc.w, 4.0), floor(hc.w * 0.25)); vec4 w = instanceMatrix * vec4(position, 1.0); P = w.xyz; X = normalize(instanceMatrix[0].xyz); Y = normalize(instanceMatrix[1].xyz); N = normalize(instanceMatrix[2].xyz);
          vec3 z = (nxSunMat * vec4(instanceMatrix[3].xyz + N * 0.03, 1.0)).xyz * 0.5 + 0.5; S = sun * 0.3183 * texture(nxSunMap, z - vec3(0.0, 0.0, 0.0004)); A = mix(vec3(dot(hc.rgb, vec3(0.3, 0.55, 0.15))), hc.rgb, 0.35) * nxAmb; F = hf.rgb; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 nxSunW; varying vec2 u, cell; varying vec3 A, S, F, P, X, Y, N; varying float k;
        vec3 at(vec2 q){ return texture2D(map, (cell + clamp(q, 0.01, 0.99)) * vec2(0.25, 0.2)).rgb; }
        void main(){ vec3 e = normalize(cameraPosition - P); vec2 p = vec2(dot(e, X), -dot(e, Y)) / max(dot(e, N), 0.35) * 0.30, q = u; float far = smoothstep(9.0, 3.0, distance(cameraPosition, P));
          for (int i = 0; i < 3; i++) q = u - p * (0.5 - at(q).r) * far;      // 斜着看时，坑底往后退
          vec3 t = at(q); bool rock = cell.y < 0.5; float b = t.b * (rock ? 0.55 : 1.0); const float d = 0.007; vec2 g = vec2(at(q + vec2(d, 0.0)).r - at(q - vec2(d, 0.0)).r, at(q - vec2(0.0, d)).r - at(q + vec2(0.0, d)).r) * (rock ? 30.0 : 15.0); vec3 n = normalize(N - X * g.x - Y * g.y);
          float cav = clamp(1.0 - (texture2D(map, (cell + q) * vec2(0.25, 0.2), 3.2).r - t.r) * 5.5, 0.35, 1.35), ao = mix(0.22, 1.0, smoothstep(0.12, 0.5, t.r)) * cav, l0 = max(dot(N, nxSunW), 0.0), l = max(dot(n, nxSunW), 0.0); vec3 E0 = A + S * l0, E = A * ao * clamp(1.0 + 0.9 * (n.y - N.y), 0.4, 1.6) + S * l * smoothstep(0.1, 0.42, t.r), Y3 = vec3(0.3, 0.55, 0.15);
          vec3 h = normalize(e + nxSunW); float shine = step(1.5, cell.y) * step(cell.y, 2.5) * t.b; vec3 c = F * E * b + shine * (S * 1.6 * pow(max(dot(n, h), 0.0), 40.0) + A * 0.5 * max(n.y, 0.0));
          gl_FragColor = vec4(c * k, mix(1.0, t.g * 2.0 * (1.0 - b) * (rock ? 1.0 + 0.3 * t.b : 1.0) * dot(E, Y3) / max(dot(E0, Y3), 1e-4), k)); }`,
    })
    this.holes = new THREE.InstancedMesh(hg, hm, HOLES); this.holes.frustumCulled = false; this.holes.count = 0; this.hi = 0; this.holes.renderOrder = 3; scene.add(this.holes)
    // 碎甲崩出来的陶瓷片：一面是浅灰的断口，一面是包着的深色布；落地弹两下，躺几秒再消失
    const sg = new THREE.InstancedBufferGeometry(), pv = [], pn = []; { const O = [[-0.9, -0.3], [-0.2, -0.8], [0.7, -0.5], [0.95, 0.25], [0.1, 0.85], [-0.65, 0.5]], T = 0.16, tri = (...v) => { const [a, b, c] = v.map((q) => V(...q)), n = b.clone().sub(a).cross(c.clone().sub(a)).normalize(); for (const q of [a, b, c]) { pv.push(q.x, q.y, q.z); pn.push(n.x, n.y, n.z) } }
      O.forEach((a, i) => { const b = O[(i + 1) % 6]; tri([0, 0, T * 1.3], [...a, T], [...b, T]); tri([0, 0, -T], [...b, -T], [...a, -T]); tri([...a, -T], [...b, -T], [...b, T]); tri([...a, -T], [...b, T], [...a, T]) }) }
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pv), 3)); sg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pn), 3)); this.aS = ['sp', 'sq', 'sc'].map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(SHARDS * 4), 4); a.setUsage(THREE.DynamicDrawUsage); sg.setAttribute(k, a); return a })
    this.sm = new THREE.Mesh(sg, new THREE.ShaderMaterial({ uniforms: this.hu,
      vertexShader: `attribute vec4 sp, sq, sc; uniform float nxAmb; uniform vec3 sun, nxSunW; uniform mat4 nxSunMat; uniform highp sampler2DShadow nxSunMap; varying vec3 c; vec3 rot(vec3 v){ return v + 2.0 * cross(sq.xyz, cross(sq.xyz, v) + sq.w * v); }
        void main(){ vec3 n = rot(normal), p = sp.xyz + rot(position * vec3(1.0, 0.72, 1.0)) * sp.w; float v = texture(nxSunMap, (nxSunMat * vec4(sp.xyz + vec3(0.0, 0.03, 0.0), 1.0)).xyz * 0.5 + 0.5 - vec3(0.0, 0.0, 0.0004)); vec3 e = normalize(cameraPosition - p);
          vec3 a = normal.z < -0.5 ? vec3(0.055, 0.056, 0.050) : vec3(0.56, 0.55, 0.52) * (0.8 + 0.2 * sc.w); c = a * (sc.rgb * nxAmb * (1.0 + 0.45 * n.y) + sun * 0.3183 * v * max(dot(n, nxSunW), 0.0)) + v * sun * 0.12 * pow(max(dot(n, normalize(e + nxSunW)), 0.0), 24.0) * step(-0.5, normal.z); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: 'varying vec3 c; void main(){ gl_FragColor = vec4(c, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); this.sm.frustumCulled = false; this.sm.visible = false; scene.add(this.sm); this.sh = []
    // 曳光：从枪口到落点的一条细带，亮头沿着它飞，后面留一道很快消失的尾迹。粗细按屏幕算，近大远小时也不会细到看不见
    const tg = new THREE.InstancedBufferGeometry(), tv = [], ti = []
    for (let i = 0; i <= 14; i++) { tv.push(-1, i / 14, 0, 1, i / 14, 0); if (i < 14) ti.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) }
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tv), 3)); tg.setIndex(ti)
    this.aT = ['ta', 'tb', 'tc', 'td'].map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(TRACERS * 4), 4); a.setUsage(THREE.DynamicDrawUsage); tg.setAttribute(k, a); return a })
    const tm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 ta, tb, tc, td; varying float x, m; varying vec4 c, k; varying float s, d;
        void main(){ vec3 A = (viewMatrix * vec4(ta.xyz, 1.0)).xyz, B = (viewMatrix * vec4(tb.xyz, 1.0)).xyz; float t0 = 0.0, t1 = 1.0, n = -0.08;
          if (A.z > n && B.z > n) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          if (A.z > n) t0 = (n - A.z) / (B.z - A.z); else if (B.z > n) t1 = (n - A.z) / (B.z - A.z);
          float t = mix(t0, t1, position.y * position.y * position.y); vec3 P = mix(A, B, t), e = cross(normalize(B - A), A); e /= max(length(e), 1e-5);
          d = distance(A, B); m = t * d; s = ta.w; x = position.x; c = tc; k = vec4(td.xyz, tb.w);
          P += e * position.x * max(0.006, -P.z * tc.w / (projectionMatrix[1][1] * 1080.0)); gl_Position = projectionMatrix * vec4(P, 1.0); }`,
      fragmentShader: `varying float x, m; varying vec4 c, k; varying float s, d;
        void main(){ if (m > s) discard; float w = 1.0 - x * x, core = w * w, head = smoothstep(s - k.w, s, m) * k.x, tail = k.y * smoothstep(0.0, 1.2, m), haze = k.z * w * smoothstep(0.3, 2.5, m);
          float a = min(0.9, (head * 0.85 + min(tail * 2.0, 0.75)) * core + haze); if (a < 0.003) discard;
          gl_FragColor = vec4(c.rgb * (head + tail * vec3(0.72, 0.46, 0.30)) * core + vec3(0.62) * haze, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    this.tm = new THREE.Mesh(tg, tm); this.tm.frustumCulled = false; this.tm.renderOrder = 6; this.tm.visible = false; scene.add(this.tm); this.tr = []
    // 敌人枪口焰
    this.fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: new THREE.Color(9, 6.5, 4.5) })); this.fl.visible = false; this.fl.renderOrder = 6; scene.add(this.fl)
    this.flashT = 0; this.flashA = 0
  }
  _add(o) { if (this.p.length >= MAX) this.p.shift(); this.p.push(o) }
  light(pos, power = 9) { U.nxFlash.value.set(pos.x, pos.y, pos.z, power); this.flashA = 0.05 }
  enemyFlash(pos, k = 1) { this.fl.position.copy(pos); this.fl.material.rotation = Math.random() * 6.28; this.fl.scale.setScalar(rnd(0.34, 0.5) * k); this.fl.visible = true; this.flashT = 0.045; this.light(pos, 3.5 * k) }
  /* 枪口的烟：k 是这把枪的火药量，开镜时淡一些免得挡住目标；连射时（heat 越大）越来越薄，并往枪的外侧（side）散开，不在准星前聚成一团 */
  smoke(at, dir, k, amb, ads = 0, heat = 0, side = null) {
    const L = 0.35 + (amb || 0.5) * 1.1, c = [0.62 * L, 0.61 * L, 0.6 * L], n = k > 1.6 ? 4 : heat > 2 ? 1 : 2, thin = 1 / (1 + heat * 0.18)
    for (let i = 0; i < n; i++) {
      const v = dir.clone().multiplyScalar(rnd(0.8, 3.2) * Math.sqrt(k) * (side ? 0.6 : 1)).add(V(rnd(-0.25, 0.25), rnd(0.05, 0.45), rnd(-0.25, 0.25))); if (side) v.addScaledVector(side, rnd(0.5, 1.3))
      this._add({ p: at.clone(), v, drag: 5, g: -0.25, s: 0.014, grow: rnd(0.10, 0.2) * Math.sqrt(k) * lerp(0.7, 1, thin), c, a: rnd(0.10, 0.17) * (1 - ads * 0.65) * thin, life: rnd(0.45, 0.95) * lerp(0.5, 1, thin), t: 0, r: rnd(0, 6.28), rv: rnd(-0.6, 0.6) })
    }
  }
  /* 打热了的枪管停火后飘出的一缕青烟 */
  wisp(at, amb, a) { const L = 0.35 + (amb || 0.5) * 1.1; this._add({ p: at.clone(), v: V(rnd(-0.03, 0.03), rnd(0.22, 0.36), rnd(-0.03, 0.03)), drag: 0.8, g: -0.1, s: 0.004, grow: rnd(0.03, 0.055), c: [0.62 * L, 0.64 * L, 0.68 * L], a: 0.16 * a, life: rnd(0.7, 1.2), t: 0, r: rnd(0, 6.28), rv: rnd(-1, 1) }) }
  /* own：自己打出的子弹，起点跟着枪口走，免得后坐力抬枪后线和枪口脱开；bright：这一发有没有亮头 */
  tracer(a, b, q, { own = false, bright = true } = {}) {
    const d = a.distanceTo(b)
    if (d < 1.5) return
    if (this.tr.length >= TRACERS) this.tr.shift()
    this.tr.push({ a: a.clone(), b: b.clone(), d, q, own, t: 0, s: own ? 0 : 6, head: bright ? q.head : 0, trail: q.trail * (own ? 1 : 0.6) })
  }
  /* light：这面墙受到的环境光；size：弹头大小；lite：霰弹的其余弹丸，少出一点烟尘 */
  impact(at, n, mat, dir, amb, { light = [0.5, 0.5, 0.5], size = 1, lite = false } = {}) {
    const k0 = DUST[mat] || DUST.stone, k = lite ? { ...k0, n: 2, sparks: k0.sparks >> 2 } : k0, N = V(...n), P = V(...at).addScaledVector(N, 0.01), D = V(...dir), L = (amb || 0.5) * 1.6
    const refl = D.clone().addScaledVector(N, -2 * D.dot(N))
    for (let i = 0; i < k.n; i++) {
      const v = N.clone().multiplyScalar(rnd(0.5, 2.6)).add(V(rnd(-0.6, 0.6), rnd(-0.3, 0.7), rnd(-0.6, 0.6)))
      this._add({ p: P.clone(), v, drag: 5, g: 0.6, s: rnd(0.025, 0.06), grow: rnd(0.25, 0.6), c: k.c.map((x) => x * L), a: rnd(0.35, 0.6), life: rnd(0.35, 0.85), t: 0, r: rnd(0, 6.28), rv: rnd(-1, 1) })
    }
    for (let i = 0; i < (lite ? 1 : 4) && mat !== 'metal'; i++) this._add({ p: P.clone(), v: N.clone().multiplyScalar(rnd(1.5, 4)).add(V(rnd(-1.4, 1.4), rnd(0, 2), rnd(-1.4, 1.4))), drag: 0.4, g: 11, s: rnd(0.006, 0.014), grow: 0, c: k.c.map((x) => x * L * 0.7), a: 1, life: rnd(0.4, 0.7), t: 0, r: 0, rv: 9 })
    for (let i = 0; i < k.sparks; i++) this._add({ p: P.clone(), v: refl.clone().multiplyScalar(rnd(2, 7)).add(V(rnd(-2.5, 2.5), rnd(-1.5, 3), rnd(-2.5, 2.5))), drag: 1.5, g: 9, s: rnd(0.003, 0.006), c: [9, 5, 1.8], a: 1, life: rnd(0.12, 0.4), t: 0, spark: 1 })
    // 斜着打上去的，坑顺着弹道拉长；木头总是顺着木纹裂（木箱、木板多是横纹）
    const row = ROW[mat] || 0, y = D.clone().addScaledVector(N, -D.dot(N)), skim = y.length(), any = mat === 'wood' ? rnd(-0.1, 0.1) : rnd(0, 6.28); if (mat === 'wood') y.set(N.z, 0, -N.x); else if (skim < 0.72) y.set(0, 1, 0).addScaledVector(N, -N.y); if (y.lengthSq() < 1e-3) y.set(1, 0, 0); y.normalize(); if (mat === 'wood' || skim < 0.72) y.applyAxisAngle(N, any)
    const s = (mat === 'metal' ? rnd(0.11, 0.14) : mat === 'wood' ? rnd(0.15, 0.19) : row === 4 ? rnd(0.11, 0.14) : row === 1 ? rnd(0.10, 0.155) : rnd(0.13, 0.20)) * size, long = skim < 0.72 || mat === 'wood' ? 1 : Math.min(2, 1 / Math.max(0.4, Math.sqrt(1 - skim * skim)) * 0.8), x = V().crossVectors(y, N), i = this.hi
    this.holes.setMatrixAt(i, new THREE.Matrix4().makeBasis(x.multiplyScalar(s), y.multiplyScalar(s * long), N).setPosition(P.addScaledVector(N, -0.004)))
    this.aH.setXYZW(i, ...light, row * 4 + (Math.random() * 4 | 0)); this.aF.setXYZW(i, ...(FRESH[mat] || FRESH.stone), this.now); this.aH.needsUpdate = this.aF.needsUpdate = true; this.hi = (i + 1) % HOLES
    this.holes.count = Math.max(this.holes.count, i + 1); this.holes.instanceMatrix.needsUpdate = true; this.holed = this.now
  }
  /* 水花：一圈向上溅开的细水珠，加一小团水雾 */
  splash(at, amb, k = 1) {
    const L = 0.5 + (amb || 0.5) * 1.4, c = [0.72 * L, 0.78 * L, 0.82 * L]
    for (let i = 0; i < 12 * k + 3; i++) { const a = rnd(0, 6.28), r = rnd(0.3, 1.5) * (0.6 + k * 0.4); this._add({ p: V(at[0], at[1] + 0.02, at[2]), v: V(Math.cos(a) * r, rnd(1, 3.4) * (0.45 + k * 0.55), Math.sin(a) * r), drag: 0.6, g: 10, s: rnd(0.005, 0.013), grow: 0, c, a: 0.75, life: rnd(0.3, 0.6), t: 0, r: 0, rv: 0 }) }
    for (let i = 0; i < 3 * k; i++) this._add({ p: V(at[0], at[1] + 0.03, at[2]), v: V(rnd(-0.4, 0.4), rnd(0.8, 2), rnd(-0.4, 0.4)), drag: 4, g: 5, s: 0.04, grow: rnd(0.12, 0.3), c, a: 0.22, life: rnd(0.25, 0.45), t: 0, r: rnd(0, 6.28), rv: 0 })
  }
  /* 子弹打在衣服和护甲上扬起的一点灰；血在 blood.js */
  body(at, dir, zone, amb) {
    const P = V(...at), D = V(...dir), L = (amb || 0.5) * 1.3, n = zone === 'head' ? 1 : 3
    for (let i = 0; i < n; i++) this._add({ p: P.clone(), v: D.clone().multiplyScalar(rnd(-1.2, 2.4)).add(V(rnd(-0.8, 0.8), rnd(-0.2, 1), rnd(-0.8, 0.8))), drag: 5, g: 1.5, s: rnd(0.02, 0.05), grow: rnd(0.15, 0.4), c: [0.42 * L, 0.36 * L, 0.29 * L], a: rnd(0.12, 0.26), life: rnd(0.2, 0.5), t: 0, r: rnd(0, 6.28), rv: rnd(-1, 1) })
  }
  /* 护甲碎了：陶瓷片朝着开枪的人崩出来，带一蓬灰白的粉和几点火星。w：世界，用来量地面 */
  crack(w, at, dir, light, k = 1) {
    const P = V(...at), D = V(...dir), L = (light[0] + light[1] + light[2]) / 3 * 1.5 + 0.15, back = D.clone().negate(), few = PHONE ? 0.5 : 1
    for (let i = 0; i < 34 * k * few; i++) {
      const v = back.clone().multiplyScalar(rnd(0.4, 3.6)).add(V(rnd(-3.4, 3.4), rnd(-0.6, 3.8), rnd(-3.4, 3.4))), s = i % 4 === 0 ? rnd(0.022, 0.040) : i % 4 === 1 ? rnd(0.012, 0.022) : rnd(0.005, 0.012), p = P.clone().addScaledVector(back, 0.05).add(V(rnd(-0.1, 0.1), rnd(-0.12, 0.12), rnd(-0.1, 0.1))), y = w.groundAt(p.x + v.x * 0.45, p.z + v.z * 0.45, p.y)
      if (this.sh.length >= SHARDS) this.sh.shift(); this.sh.push({ p, v, s, y: y + s * 0.2, q: new THREE.Quaternion().random(), a: V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), w: rnd(12, 34), t: 0, life: rnd(6, 10), l: light, r: Math.random() })
    }
    for (let i = 0; i < 7 * k; i++) this._add({ p: P.clone(), v: back.clone().multiplyScalar(rnd(0.4, 2.6)).add(V(rnd(-1.3, 1.3), rnd(-0.3, 1.3), rnd(-1.3, 1.3))), drag: 6, g: 0.7, s: rnd(0.02, 0.04), grow: rnd(0.10, 0.22), c: [0.46 * L, 0.45 * L, 0.42 * L], a: rnd(0.16, 0.30), life: rnd(0.22, 0.45), t: 0, r: rnd(0, 6.28), rv: rnd(-1, 1) })
    for (let i = 0; i < 24 * k; i++) this._add({ p: P.clone(), v: back.clone().multiplyScalar(rnd(1, 6)).add(V(rnd(-4, 4), rnd(-2, 4.5), rnd(-4, 4))), drag: 1.8, g: 9, s: rnd(0.003, 0.006), c: [11, 7, 3], a: 1, life: rnd(0.10, 0.34), t: 0, spark: 1 })
    this._add({ p: P.clone().addScaledVector(back, 0.08), v: V(), drag: 0, g: 0, s: 0.05, grow: 0.5, c: [2.6 * k, 2.3 * k, 1.9 * k], a: 0.8, life: 0.07, t: 0, r: rnd(0, 6.28), rv: 0 }); this.light(P, 1.6 * k)
  }
  _shards(dt) {
    let n = 0; const [A, B, C] = this.aS, Q = this.qt ||= new THREE.Quaternion(); this.sh = this.sh.filter((o) => (o.t += dt) < o.life)
    for (const o of this.sh) {
      if (!o.rest) {
        o.v.y -= 9.8 * dt; o.v.multiplyScalar(Math.exp(-0.5 * dt)); o.p.addScaledVector(o.v, dt); o.q.premultiply(Q.setFromAxisAngle(o.a, o.w * dt))
        if (o.p.y < o.y && o.v.y < 0) { o.p.y = o.y; if (o.v.y > -0.9) { o.rest = 1; const f = V(0, 0, 1).applyQuaternion(o.q); o.q.premultiply(Q.setFromUnitVectors(f, V(0, f.y < 0 ? -1 : 1, 0))).normalize() } else { o.v.set(o.v.x * 0.55, -o.v.y * 0.32, o.v.z * 0.55); o.w *= 0.6 } }
      }
      A.setXYZW(n, o.p.x, o.p.y, o.p.z, o.s * clamp((o.life - o.t) * 1.2, 0, 1)); B.setXYZW(n, o.q.x, o.q.y, o.q.z, o.q.w); C.setXYZW(n++, o.l[0], o.l[1], o.l[2], o.r)
    }
    this.sm.geometry.instanceCount = n; this.sm.visible = n > 0; if (n) A.needsUpdate = B.needsUpdate = C.needsUpdate = true
  }
  /* muzzle：自己枪口现在的位置 */
  update(dt, muzzle = null) {
    this.now += dt; this.hu.now.value = this.now; this.holes.visible = this.holes.count > 0 && this.now - this.holed < STAY; this._shards(dt); let n = 0
    const P = this.aP.array, C = this.aC.array, W = this.aV.array
    this.p = this.p.filter((o) => (o.t += dt) < o.life)
    for (const o of this.p) {
      const k = Math.exp(-o.drag * dt); o.v.multiplyScalar(k); o.v.y -= o.g * dt; o.p.addScaledVector(o.v, dt)
      const u = o.t / o.life, i = n * 4
      P[i] = o.p.x; P[i + 1] = o.p.y; P[i + 2] = o.p.z; P[i + 3] = o.spark ? o.s : o.s + o.grow * (1 - Math.exp(-o.t * 4))
      C[i] = o.c[0]; C[i + 1] = o.c[1]; C[i + 2] = o.c[2]; C[i + 3] = o.spark ? 1 - u : o.a * (1 - u) * (1 - u)
      if (o.spark) { W[i] = o.v.x * 0.022; W[i + 1] = o.v.y * 0.022; W[i + 2] = o.v.z * 0.022; W[i + 3] = 1 } else { W[i] = o.r + o.rv * o.t; W[i + 3] = 0 }
      n++
    }
    this.geo.instanceCount = n; this.pts.visible = n > 0
    this.aP.needsUpdate = this.aC.needsUpdate = this.aV.needsUpdate = true
    this.tr = this.tr.filter((o) => (o.t += dt, o.s += dt * 260, o.t < o.q.T * (o.q.haze ? 2.6 : 1) || o.s - o.q.len < o.d))
    this.tr.forEach((o, i) => {
      if (o.own && muzzle) o.a.copy(muzzle)
      const u = clamp(1 - o.t / o.q.T, 0, 1), h = clamp(1 - o.t / (o.q.T * 2.6), 0, 1), [A, B, C, D] = this.aT, c = o.q.c
      A.setXYZW(i, o.a.x, o.a.y, o.a.z, o.own ? o.s + 6 : o.s); B.setXYZW(i, o.b.x, o.b.y, o.b.z, o.q.len); C.setXYZW(i, c[0], c[1], c[2], o.q.px); D.setXYZW(i, o.head, o.trail * u * u, o.q.haze * h * h, 0)
    })
    this.tm.geometry.instanceCount = this.tr.length; this.tm.visible = this.tr.length > 0; for (const a of this.aT) a.needsUpdate = true
    this.flashT -= dt; if (this.flashT <= 0) this.fl.visible = false
    if (this.flashA > 0) { this.flashA -= dt; if (this.flashA <= 0) U.nxFlash.value.w = 0 }
  }
  clear() { this.p = []; this.sh = []; this.sm.visible = false; this.holes.count = 0; this.hi = 0; this.tr = []; this.tm.visible = false; this.fl.visible = false; U.nxFlash.value.w = 0 }
}
