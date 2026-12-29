/* 世界里的瞬时效果：曳光、弹孔、烟尘、火星、枪口闪光 */
import * as THREE from 'three'
import { U } from './shading.js'
import { clamp, lerp } from '../core/math.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const rnd = (a, b) => a + Math.random() * (b - a)
const MAX = 260, HOLES = 160, TRACERS = 48

const DUST = {
  stone: { c: [0.62, 0.56, 0.48], n: 9, sparks: 3 }, brick: { c: [0.58, 0.44, 0.34], n: 9, sparks: 2 }, plaster: { c: [0.78, 0.72, 0.62], n: 11, sparks: 1 },
  concrete: { c: [0.56, 0.54, 0.50], n: 9, sparks: 3 }, metal: { c: [0.35, 0.33, 0.31], n: 3, sparks: 14 }, wood: { c: [0.42, 0.28, 0.17], n: 8, sparks: 0 }, cloth: { c: [0.35, 0.34, 0.32], n: 7, sparks: 0 }, snow: { c: [0.62, 0.66, 0.72], n: 13, sparks: 0 }, ice: { c: [0.55, 0.68, 0.76], n: 6, sparks: 0 }, rock: { c: [0.44, 0.44, 0.45], n: 9, sparks: 3 }, awning: { c: [0.5, 0.45, 0.38], n: 5, sparks: 0 },
}

/* 弹孔图集，四格：砖石崩开浅色的茬口，金属翻出一圈亮边，木头顺着纹理劈裂，布料只有一个小洞 */
const CELL = { metal: 1, wood: 2, cloth: 3, awning: 3, snow: 5, ice: 6 }, CHIP = { brick: [0.98, 0.80, 0.66], plaster: [1.05, 1, 0.92], concrete: [0.92, 0.91, 0.88], wood: [1.5, 1.4, 1.25] }
function holeTexture() {
  const c = document.createElement('canvas'); c.width = 896; c.height = 128
  const g = c.getContext('2d')
  const blob = (n, r0, r1, sx = 1, sy = 1) => { g.beginPath(); for (let i = 0; i < n; i++) { const a = i / n * 6.283, q = rnd(r0, r1); g.lineTo(Math.cos(a) * q * sx, Math.sin(a) * q * sy) } g.closePath() }
  const glow = (r, stops) => { const f = g.createRadialGradient(0, 0, 0, 0, 0, r); for (const [k, v] of stops) f.addColorStop(k, v); g.fillStyle = f; g.fillRect(-64, -64, 128, 128) }
  const cell = (i, f) => { g.save(); g.beginPath(); g.rect(i * 128, 0, 128, 128); g.clip(); g.translate(i * 128 + 64, 64); f(); g.restore() }
  cell(0, () => {
    glow(56, [[0, 'rgba(52,46,40,.55)'], [0.5, 'rgba(70,62,54,.28)'], [1, 'rgba(80,72,64,0)']])
    g.fillStyle = 'rgba(206,198,186,.92)'; blob(17, 19, 31); g.fill()
    g.fillStyle = 'rgba(150,141,130,.95)'; blob(15, 14, 21); g.fill(); g.fillStyle = 'rgba(84,76,68,.95)'; blob(13, 10, 15); g.fill(); g.fillStyle = '#14110f'; blob(11, 6, 9); g.fill()
    g.strokeStyle = 'rgba(48,42,36,.6)'
    for (let i = 0; i < 6; i++) { const a = rnd(0, 6.28); g.lineWidth = rnd(0.8, 1.7); g.beginPath(); g.moveTo(Math.cos(a) * 22, Math.sin(a) * 22); g.lineTo(Math.cos(a + 0.18) * rnd(28, 34), Math.sin(a + 0.18) * rnd(28, 34)); g.lineTo(Math.cos(a) * rnd(38, 52), Math.sin(a) * rnd(38, 52)); g.stroke() }
  })
  cell(1, () => {
    glow(44, [[0, 'rgba(20,19,18,.6)'], [0.55, 'rgba(28,26,25,.32)'], [1, 'rgba(30,28,26,0)']])
    g.fillStyle = 'rgba(132,134,138,.9)'; blob(22, 17, 23); g.fill(); g.fillStyle = 'rgba(232,234,238,.95)'; blob(20, 13, 17); g.fill()
    g.fillStyle = 'rgba(60,58,58,1)'; blob(18, 10.5, 12.5); g.fill(); g.fillStyle = '#060606'; blob(16, 8.5, 10); g.fill()
    g.strokeStyle = 'rgba(225,227,230,.7)'; for (let i = 0; i < 7; i++) { const a = rnd(0, 6.28), r = rnd(22, 25); g.lineWidth = rnd(0.7, 1.6); g.beginPath(); g.moveTo(Math.cos(a) * r, Math.sin(a) * r); g.lineTo(Math.cos(a) * (r + rnd(3, 10)), Math.sin(a) * (r + rnd(3, 10))); g.stroke() }
  })
  cell(2, () => {
    glow(40, [[0, 'rgba(40,26,14,.5)'], [1, 'rgba(50,34,20,0)']])
    for (let i = 0; i < 15; i++) { const x = rnd(-13, 13), h = rnd(16, 46) * (1 - Math.abs(x) / 22), o = rnd(-6, 6); g.fillStyle = i % 4 ? `rgba(${222 + rnd(-18, 18) | 0},${182 + rnd(-14, 14) | 0},130,.95)` : 'rgba(58,36,20,.85)'; g.beginPath(); g.moveTo(x - rnd(1.8, 3.6), o); g.lineTo(x + rnd(-1, 1), o - h); g.lineTo(x + rnd(1.8, 3.6), o); g.lineTo(x + rnd(-1, 1), o + h); g.fill() }
    g.fillStyle = 'rgba(66,42,24,.95)'; blob(14, 10, 14, 0.85, 1.15); g.fill(); g.fillStyle = '#120b06'; blob(12, 6.5, 9, 0.85, 1.15); g.fill()
  })
  cell(3, () => {
    glow(24, [[0, 'rgba(24,22,20,.6)'], [1, 'rgba(30,28,26,0)']])
    g.strokeStyle = 'rgba(150,144,134,.6)'; g.lineWidth = 1; for (let i = 0; i < 16; i++) { const a = rnd(0, 6.28); g.beginPath(); g.moveTo(Math.cos(a) * 6, Math.sin(a) * 6); g.lineTo(Math.cos(a + 0.2) * rnd(9, 14), Math.sin(a + 0.2) * rnd(9, 14)); g.stroke() }
    g.fillStyle = '#0d0c0b'; blob(10, 5, 8); g.fill()
  })
  cell(4, () => {                                                    // 刀痕：两头尖的一道口子，边上翻起一点亮茬
    const cut = (w, dy, fill, j = 0) => { g.beginPath(); g.moveTo(-60, dy); for (let i = -11; i <= 11; i++) { const x = i * 5; g.lineTo(x, dy - w * (1 - (x / 60) ** 2) ** 0.7 * rnd(1 - j, 1 + j) + Math.sin(x * 0.03) * 1.5) } g.lineTo(60, dy); for (let i = 11; i >= -11; i--) { const x = i * 5; g.lineTo(x, dy + w * (1 - (x / 60) ** 2) ** 0.7 * rnd(1 - j, 1 + j) + Math.sin(x * 0.03) * 1.5) } g.closePath(); g.fillStyle = fill; g.fill() }
    cut(6, 0, 'rgba(60,54,48,.22)', 0.3); cut(3.4, 0.8, 'rgba(222,216,206,.8)', 0.35); cut(1.7, 0, 'rgba(24,21,19,.95)', 0.25)
  })
  cell(5, () => {      // 雪：一个往里塌的小坑，坑里发蓝，边上翻起一圈浮雪
    glow(52, [[0, 'rgba(120,146,176,.85)'], [0.42, 'rgba(150,172,198,.6)'], [0.62, 'rgba(236,242,250,.5)'], [1, 'rgba(240,246,252,0)']])
    g.fillStyle = 'rgba(92,118,150,.9)'; blob(13, 10, 15); g.fill(); g.fillStyle = 'rgba(54,74,102,.95)'; blob(11, 5, 8); g.fill(); for (let i = 0; i < 22; i++) { const a = rnd(0, 6.28), r = rnd(20, 48); g.fillStyle = i % 2 ? 'rgba(250,252,255,.8)' : 'rgba(130,154,184,.5)'; g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, rnd(1, 3.2), 0, 7); g.fill() }
  })
  cell(6, () => {      // 冰：发白的崩口，向外炸开的裂纹
    glow(58, [[0, 'rgba(236,246,252,.85)'], [0.35, 'rgba(214,234,246,.5)'], [1, 'rgba(210,232,246,0)']]); g.strokeStyle = 'rgba(244,250,255,.85)'
    for (let i = 0; i < 11; i++) { let a = rnd(0, 6.28), x = 0, y = 0; g.lineWidth = rnd(0.7, 2); g.beginPath(); g.moveTo(0, 0); for (let k = 0; k < 4; k++) { a += rnd(-0.35, 0.35); x += Math.cos(a) * rnd(8, 15); y += Math.sin(a) * rnd(8, 15); g.lineTo(x, y) } g.stroke() }
    g.fillStyle = 'rgba(248,252,255,.95)'; blob(15, 9, 15); g.fill(); g.fillStyle = 'rgba(70,112,140,.95)'; blob(11, 4, 7); g.fill()
  })
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace
  return t
}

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
  constructor(scene, flashTex) {
    this.scene = scene; this.p = []; this.free = 0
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
    // 弹孔：hc 是当地的明暗和图集里的第几格
    const hg = new THREE.PlaneGeometry(1, 1); this.aH = new THREE.InstancedBufferAttribute(new Float32Array(HOLES * 4), 4); hg.setAttribute('hc', this.aH)
    const hm = new THREE.ShaderMaterial({
      uniforms: { map: { value: holeTexture() } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: 'attribute vec4 hc; varying vec2 u; varying vec3 c; void main(){ u = vec2((uv.x + hc.w) / 7.0, uv.y); c = hc.rgb; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D map; varying vec2 u; varying vec3 c; void main(){ vec4 t = texture2D(map, u); if (t.a < 0.01) discard; gl_FragColor = vec4(t.rgb * c, t.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    })
    this.holes = new THREE.InstancedMesh(hg, hm, HOLES); this.holes.frustumCulled = false; this.holes.count = 0; this.hi = 0; this.holes.renderOrder = 3; scene.add(this.holes)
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
  impact(at, n, mat, dir, amb, lite = false) {                 // lite：霰弹的其余弹丸，少出一点烟尘
    const k0 = DUST[mat] || DUST.stone, k = lite ? { ...k0, n: 2, sparks: k0.sparks >> 2 } : k0, N = V(...n), P = V(...at).addScaledVector(N, 0.01), D = V(...dir), L = (amb || 0.5) * 1.6
    const chip = CHIP[mat] || [1, 1, 1], refl = D.clone().addScaledVector(N, -2 * D.dot(N))
    for (let i = 0; i < k.n; i++) {
      const v = N.clone().multiplyScalar(rnd(0.5, 2.6)).add(V(rnd(-0.6, 0.6), rnd(-0.3, 0.7), rnd(-0.6, 0.6)))
      this._add({ p: P.clone(), v, drag: 5, g: 0.6, s: rnd(0.025, 0.06), grow: rnd(0.25, 0.6), c: k.c.map((x) => x * L), a: rnd(0.35, 0.6), life: rnd(0.35, 0.85), t: 0, r: rnd(0, 6.28), rv: rnd(-1, 1) })
    }
    for (let i = 0; i < (lite ? 1 : 4) && mat !== 'metal'; i++) this._add({ p: P.clone(), v: N.clone().multiplyScalar(rnd(1.5, 4)).add(V(rnd(-1.4, 1.4), rnd(0, 2), rnd(-1.4, 1.4))), drag: 0.4, g: 11, s: rnd(0.006, 0.014), grow: 0, c: k.c.map((x) => x * L * 0.7), a: 1, life: rnd(0.4, 0.7), t: 0, r: 0, rv: 9 })
    for (let i = 0; i < k.sparks; i++) this._add({ p: P.clone(), v: refl.clone().multiplyScalar(rnd(2, 7)).add(V(rnd(-2.5, 2.5), rnd(-1.5, 3), rnd(-2.5, 2.5))), drag: 1.5, g: 9, s: rnd(0.003, 0.006), c: [9, 5, 1.8], a: 1, life: rnd(0.12, 0.4), t: 0, spark: 1 })
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), N).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), mat === 'wood' ? rnd(-0.12, 0.12) : rnd(0, 6.28))), sz = { metal: rnd(0.09, 0.12), wood: rnd(0.15, 0.2), cloth: rnd(0.08, 0.11) }[mat] || rnd(0.11, 0.17)
    this.holes.setMatrixAt(this.hi, new THREE.Matrix4().compose(P.addScaledVector(N, -0.004), q, V(sz, sz, sz))); this.aH.array.set([...chip.map((x) => x * L * 0.85), CELL[mat] || 0], this.hi * 4); this.aH.needsUpdate = true; this.hi = (this.hi + 1) % HOLES
    this.holes.count = Math.max(this.holes.count, this.hi || HOLES); this.holes.instanceMatrix.needsUpdate = true
  }
  /* 刀划在墙上：一道口子，铁上带一溜火星；k 为 1 是捅，口子短而深 */
  scratch(w, at, n, mat, dir, amb, k) {
    const m = DUST[mat] || DUST.stone, N = V(...n), P = V(...at).addScaledVector(N, 0.006), D = V(...dir), L = (amb || 0.5) * 1.6, along = D.clone().addScaledVector(N, -D.dot(N)); if (along.lengthSq() < 0.01) along.set(N.y, N.z, N.x).addScaledVector(N, -(N.x * N.y + N.y * N.z + N.z * N.x)); along.normalize()
    // 墙角、窗边放不下整道口子：往里收，不让刀痕悬在空中
    const on = (t) => w.raycast(P.clone().addScaledVector(along, t).addScaledVector(N, 0.05).toArray(), n.map((v) => -v), 0.09).n, reach = (d) => { let t = 0; while (t < 0.16 && on((t + 0.02) * d)) t += 0.02; return t }, r1 = k ? 0.045 : reach(1), r0 = k ? 0.045 : reach(-1), len = Math.min(k ? rnd(0.07, 0.09) : rnd(0.24, 0.32), r0 + r1); P.addScaledVector(along, clamp(0, len / 2 - r0, r1 - len / 2)); if (len < 0.03) return
    const soft = mat === 'cloth' || mat === 'awning', chip = CHIP[mat] || [1, 1, 1]
    for (let i = 0; i < (soft ? 2 : 5); i++) this._add({ p: P.clone().addScaledVector(along, rnd(-0.4, 0.4) * len), v: N.clone().multiplyScalar(rnd(0.4, 1.4)).addScaledVector(along, rnd(0, 1.2)), drag: 5, g: 1, s: rnd(0.012, 0.03), grow: rnd(0.1, 0.25), c: m.c.map((x) => x * L), a: rnd(0.2, 0.4), life: rnd(0.3, 0.6), t: 0, r: rnd(0, 6.28), rv: rnd(-1, 1) })
    if (mat === 'metal') for (let i = 0; i < 14; i++) this._add({ p: P.clone().addScaledVector(along, rnd(-0.4, 0.5) * len), v: along.clone().multiplyScalar(rnd(1.5, 5)).addScaledVector(N, rnd(0.4, 2)).add(V(rnd(-0.8, 0.8), rnd(-0.5, 1.4), rnd(-0.8, 0.8))), drag: 1.5, g: 9, s: rnd(0.002, 0.004), c: [9, 5, 1.8], a: 1, life: rnd(0.1, 0.3), t: 0, spark: 1 })
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, V().crossVectors(N, along), N))
    this.holes.setMatrixAt(this.hi, new THREE.Matrix4().compose(P.addScaledVector(N, -0.003), q, V(len, k ? 0.09 : rnd(0.10, 0.14), 1))); this.aH.array.set([...chip.map((x) => x * L * 0.85), 4], this.hi * 4); this.aH.needsUpdate = true; this.hi = (this.hi + 1) % HOLES
    this.holes.count = Math.max(this.holes.count, this.hi || HOLES); this.holes.instanceMatrix.needsUpdate = true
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
  /* muzzle：自己枪口现在的位置 */
  update(dt, muzzle = null) {
    let n = 0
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
  clear() { this.p = []; this.holes.count = 0; this.hi = 0; this.tr = []; this.tm.visible = false; this.fl.visible = false; U.nxFlash.value.w = 0 }
}
