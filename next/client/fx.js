/* 世界里的瞬时效果：曳光、弹孔、烟尘、火星、枪口闪光 */
import * as THREE from 'three'
import { U } from './shading.js'
import { clamp } from '../core/math.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const rnd = (a, b) => a + Math.random() * (b - a)
const MAX = 260, HOLES = 120, TRACERS = 20

const DUST = {
  stone: { c: [0.62, 0.56, 0.48], n: 9, sparks: 3 }, brick: { c: [0.55, 0.30, 0.22], n: 9, sparks: 2 }, plaster: { c: [0.78, 0.72, 0.62], n: 11, sparks: 1 },
  concrete: { c: [0.56, 0.54, 0.50], n: 9, sparks: 3 }, metal: { c: [0.35, 0.33, 0.31], n: 3, sparks: 14 }, wood: { c: [0.42, 0.28, 0.17], n: 8, sparks: 0 }, cloth: { c: [0.35, 0.34, 0.32], n: 7, sparks: 0 }, awning: { c: [0.5, 0.45, 0.38], n: 5, sparks: 0 },
}

function holeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); g.translate(64, 64)
  let r = g.createRadialGradient(0, 0, 6, 0, 0, 58); r.addColorStop(0, 'rgba(70,62,54,.85)'); r.addColorStop(0.4, 'rgba(120,110,100,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(-64, -64, 128, 128)
  g.strokeStyle = 'rgba(40,34,30,.5)'
  for (let i = 0; i < 9; i++) { const a = rnd(0, 6.28); g.lineWidth = rnd(0.7, 1.8); g.beginPath(); g.moveTo(Math.cos(a) * 10, Math.sin(a) * 10); g.lineTo(Math.cos(a + 0.2) * rnd(18, 26), Math.sin(a + 0.2) * rnd(18, 26)); g.lineTo(Math.cos(a) * rnd(28, 46), Math.sin(a) * rnd(28, 46)); g.stroke() }
  g.fillStyle = '#171310'; g.beginPath(); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283, q = rnd(10, 15); g.lineTo(Math.cos(a) * q, Math.sin(a) * q) } g.fill()
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4
  return t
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
    // 弹孔：乘法混合，明暗处都自然
    const hm = new THREE.MeshBasicMaterial({ map: holeTexture(), transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: false })
    this.holes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), hm, HOLES); this.holes.frustumCulled = false; this.holes.count = 0; this.hi = 0; this.holes.renderOrder = 3; scene.add(this.holes)
    // 曳光
    const tm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { a: { value: null } },
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 u; void main(){ float x = 1.0 - abs(u.x * 2.0 - 1.0); gl_FragColor = vec4(vec3(5.0, 3.1, 1.5) * x * x * smoothstep(0.0, 0.85, u.y) * smoothstep(1.0, 0.94, u.y), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    })
    this.tr = Array.from({ length: TRACERS }, () => { const o = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), tm); o.visible = false; o.frustumCulled = false; o.renderOrder = 6; scene.add(o); return o }); this.ti = 0
    // 敌人枪口焰
    this.fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: new THREE.Color(9, 6.5, 4.5) })); this.fl.visible = false; this.fl.renderOrder = 6; scene.add(this.fl)
    this.flashT = 0; this.flashA = 0
  }
  _add(o) { if (this.p.length >= MAX) this.p.shift(); this.p.push(o) }
  light(pos, power = 9) { U.nxFlash.value.set(pos.x, pos.y, pos.z, power); this.flashA = 0.05 }
  enemyFlash(pos, k = 1) { this.fl.position.copy(pos); this.fl.material.rotation = Math.random() * 6.28; this.fl.scale.setScalar(rnd(0.34, 0.5) * k); this.fl.visible = true; this.flashT = 0.045; this.light(pos, 3.5 * k) }
  /* 枪口的烟：k 是这把枪的火药量，开镜时淡一些免得挡住目标 */
  smoke(at, dir, k, amb, ads = 0) {
    const L = 0.35 + (amb || 0.5) * 1.1, c = [0.62 * L, 0.61 * L, 0.6 * L], n = k > 1.6 ? 4 : 2
    for (let i = 0; i < n; i++) { const v = dir.clone().multiplyScalar(rnd(0.8, 3.2) * Math.sqrt(k)).add(V(rnd(-0.25, 0.25), rnd(0.05, 0.45), rnd(-0.25, 0.25))); this._add({ p: at.clone(), v, drag: 5, g: -0.25, s: 0.014, grow: rnd(0.10, 0.2) * Math.sqrt(k), c, a: rnd(0.10, 0.17) * (1 - ads * 0.65), life: rnd(0.45, 0.95), t: 0, r: rnd(0, 6.28), rv: rnd(-0.6, 0.6) }) }
  }
  /* 打热了的枪管停火后飘出的一缕青烟 */
  wisp(at, amb, a) { const L = 0.35 + (amb || 0.5) * 1.1; this._add({ p: at.clone(), v: V(rnd(-0.03, 0.03), rnd(0.22, 0.36), rnd(-0.03, 0.03)), drag: 0.8, g: -0.1, s: 0.004, grow: rnd(0.03, 0.055), c: [0.62 * L, 0.64 * L, 0.68 * L], a: 0.16 * a, life: rnd(0.7, 1.2), t: 0, r: rnd(0, 6.28), rv: rnd(-1, 1) }) }
  tracer(a, b, cam) {
    const o = this.tr[this.ti = (this.ti + 1) % TRACERS], d = a.distanceTo(b)
    if (d < 1.5) return
    o.userData = { a: a.clone(), b: b.clone(), d, s: 0 }; o.visible = true; this._place(o, cam)
  }
  _place(o, cam) {
    const u = o.userData, head = Math.min(u.d, u.s + 6), tail = clamp(u.s - 1, 0, u.d), dir = V().subVectors(u.b, u.a).divideScalar(u.d)
    const m = V().copy(u.a).addScaledVector(dir, (head + tail) / 2), side = V().subVectors(cam.position, m).cross(dir).normalize()
    if (tail >= u.d - 0.05) { o.visible = false; return }
    o.matrixAutoUpdate = false; const n = V().crossVectors(side, dir), w = 0.012 + cam.position.distanceTo(m) * 0.0011
    o.matrix.makeBasis(side.multiplyScalar(w * 2), n, dir.clone().multiplyScalar(-(head - tail))).setPosition(m); o.matrixWorldNeedsUpdate = true
  }
  impact(at, n, mat, dir, amb, lite = false) {                 // lite：霰弹的其余弹丸，少出一点烟尘
    const k0 = DUST[mat] || DUST.stone, k = lite ? { ...k0, n: 2, sparks: k0.sparks >> 2 } : k0, N = V(...n), P = V(...at).addScaledVector(N, 0.01), D = V(...dir), L = (amb || 0.5) * 1.6
    const refl = D.clone().addScaledVector(N, -2 * D.dot(N))
    for (let i = 0; i < k.n; i++) {
      const v = N.clone().multiplyScalar(rnd(0.5, 2.6)).add(V(rnd(-0.6, 0.6), rnd(-0.3, 0.7), rnd(-0.6, 0.6)))
      this._add({ p: P.clone(), v, drag: 5, g: 0.6, s: rnd(0.025, 0.06), grow: rnd(0.25, 0.6), c: k.c.map((x) => x * L), a: rnd(0.35, 0.6), life: rnd(0.35, 0.85), t: 0, r: rnd(0, 6.28), rv: rnd(-1, 1) })
    }
    for (let i = 0; i < (lite ? 1 : 4) && mat !== 'metal'; i++) this._add({ p: P.clone(), v: N.clone().multiplyScalar(rnd(1.5, 4)).add(V(rnd(-1.4, 1.4), rnd(0, 2), rnd(-1.4, 1.4))), drag: 0.4, g: 11, s: rnd(0.006, 0.014), grow: 0, c: k.c.map((x) => x * L * 0.7), a: 1, life: rnd(0.4, 0.7), t: 0, r: 0, rv: 9 })
    for (let i = 0; i < k.sparks; i++) this._add({ p: P.clone(), v: refl.clone().multiplyScalar(rnd(2, 7)).add(V(rnd(-2.5, 2.5), rnd(-1.5, 3), rnd(-2.5, 2.5))), drag: 1.5, g: 9, s: rnd(0.003, 0.006), c: [9, 5, 1.8], a: 1, life: rnd(0.12, 0.4), t: 0, spark: 1 })
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), N).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), rnd(0, 6.28))), sz = mat === 'metal' ? rnd(0.05, 0.07) : rnd(0.08, 0.13)
    this.holes.setMatrixAt(this.hi, new THREE.Matrix4().compose(P.addScaledVector(N, -0.004), q, V(sz, sz, sz))); this.hi = (this.hi + 1) % HOLES
    this.holes.count = Math.max(this.holes.count, this.hi || HOLES); this.holes.instanceMatrix.needsUpdate = true
  }
  /* 水花：一圈向上溅开的细水珠，加一小团水雾 */
  splash(at, amb, k = 1) {
    const L = 0.5 + (amb || 0.5) * 1.4, c = [0.72 * L, 0.78 * L, 0.82 * L]
    for (let i = 0; i < 12 * k + 3; i++) { const a = rnd(0, 6.28), r = rnd(0.3, 1.5) * (0.6 + k * 0.4); this._add({ p: V(at[0], at[1] + 0.02, at[2]), v: V(Math.cos(a) * r, rnd(1, 3.4) * (0.45 + k * 0.55), Math.sin(a) * r), drag: 0.6, g: 10, s: rnd(0.005, 0.013), grow: 0, c, a: 0.75, life: rnd(0.3, 0.6), t: 0, r: 0, rv: 0 }) }
    for (let i = 0; i < 3 * k; i++) this._add({ p: V(at[0], at[1] + 0.03, at[2]), v: V(rnd(-0.4, 0.4), rnd(0.8, 2), rnd(-0.4, 0.4)), drag: 4, g: 5, s: 0.04, grow: rnd(0.12, 0.3), c, a: 0.22, life: rnd(0.25, 0.45), t: 0, r: rnd(0, 6.28), rv: 0 })
  }
  body(at, dir, zone, amb) {
    const P = V(...at), D = V(...dir), L = (amb || 0.5) * 1.3, n = zone === 'head' ? 9 : 6
    for (let i = 0; i < n; i++) this._add({ p: P.clone(), v: D.clone().multiplyScalar(rnd(-1.2, 2.4)).add(V(rnd(-0.8, 0.8), rnd(-0.2, 1), rnd(-0.8, 0.8))), drag: 5, g: 1.5, s: rnd(0.02, 0.05), grow: rnd(0.15, 0.4), c: i % 3 ? [0.24 * L, 0.03 * L, 0.02 * L] : [0.5 * L, 0.42 * L, 0.32 * L], a: rnd(0.3, 0.55), life: rnd(0.2, 0.5), t: 0, r: rnd(0, 6.28), rv: rnd(-1, 1) })
  }
  update(dt, cam) {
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
    for (const o of this.tr) if (o.visible) { o.userData.s += dt * 260; this._place(o, cam) }
    this.flashT -= dt; if (this.flashT <= 0) this.fl.visible = false
    if (this.flashA > 0) { this.flashA -= dt; if (this.flashA <= 0) U.nxFlash.value.w = 0 }
  }
  clear() { this.p = []; this.holes.count = 0; this.hi = 0; for (const o of this.tr) o.visible = false; this.fl.visible = false; U.nxFlash.value.w = 0 }
}
