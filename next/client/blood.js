/* 血：中弹时的血雾和飞溅的血滴，落在墙上、地上的血迹，倒地后慢慢洇开的血泊。
 * 血迹半透明，薄的地方透出墙和地面的纹理；明暗按当地的环境光和太阳影子算，在暗处不会发亮，在阳光下也不会发黑。
 * 每一滴落在哪、什么时候落，在中弹那一刻就用碰撞射线算好，之后每帧只推进时间，几乎不花力气。 */
import * as THREE from 'three'
import { U, noise } from './shading.js'
import { clamp, lerp } from '../core/math.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const rnd = (a, b) => a + Math.random() * (b - a)
const PHONE = globalThis.matchMedia?.('(pointer: coarse)').matches
export const MARKS = PHONE ? 56 : 140, DROPS = PHONE ? 70 : 180
const STAY = PHONE ? 14 : 24, G = 9.8
/* 不同材质上的样子：wet 反光，run 会不会往下流，soak 渗进去多少（边缘更散、颜色更闷） */
const SKIN = { snow: [0.25, 0.15, 0.95], ice: [0.9, 0.9, 0.05], rock: [0.5, 0.55, 0.35], metal: [1, 1, 0], wood: [0.35, 0.35, 0.6], cloth: [0.1, 0.1, 1], plaster: [0.45, 0.8, 0.35], stone: [0.55, 0.6, 0.3], brick: [0.35, 0.5, 0.5], concrete: [0.5, 0.6, 0.4] }

/* 图集，每格一种形状，存的是“厚度”：许多柔边圆点叠加后在着色器里取阈值，相邻的点自然连成一片，像真的液体。
 * 0、1 顺着弹道喷开的一片；2、3 单独的血滴；4 血泊；5 往下流的几道；6、7 血雾 */
const C = 256
export function bloodTexture() {
  const c = document.createElement('canvas'); c.width = C * 4; c.height = C * 2; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'lighter'
  const dot = (x, y, r, a = 1, sy = 1, rot = 0) => { g.save(); g.translate(x, y); g.rotate(rot); g.scale(1, sy); const f = g.createRadialGradient(0, 0, 0, 0, 0, r); f.addColorStop(0, `rgba(255,255,255,${a})`); f.addColorStop(0.45, `rgba(255,255,255,${a * 0.62})`); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.restore() }
  const cell = (i, f) => { g.save(); g.beginPath(); g.rect((i % 4) * C, (i >> 2) * C, C, C); g.clip(); g.translate((i % 4) * C + C / 2, (i >> 2) * C + C / 2); f(); g.restore() }
  // 画布的上方对应飞溅的前方
  for (const i of [0, 1]) cell(i, () => {
    for (let k = 0; k < 26; k++) { const a = rnd(0, 6.28), d = Math.abs(rnd(-1, 1) * rnd(0, 1)) * 34; dot(Math.cos(a) * d, 34 + Math.sin(a) * d, rnd(7, 19), rnd(0.35, 0.75)) }
    for (let k = 0; k < 120; k++) { const q = Math.random() ** 1.5, a = -Math.PI / 2 + rnd(-1, 1) * rnd(0.25, 1.25), d = 26 + q * 116, r = lerp(8, 2.6, q) * rnd(0.6, 1.25); dot(Math.cos(a) * d * 0.92, 36 + Math.sin(a) * d, r, rnd(0.75, 1), rnd(1.2, 2.8), a + Math.PI / 2) }
    for (let k = 0; k < 6; k++) { const a = -Math.PI / 2 + rnd(-0.8, 0.8), d = rnd(40, 95); for (let j = 0; j < 9; j++) dot(Math.cos(a) * (18 + d * j / 9), 36 + Math.sin(a) * (18 + d * j / 9), lerp(8, 3, j / 9), 0.6, 1.8, a + Math.PI / 2) }
  })
  for (const i of [2, 3]) cell(i, () => {
    const many = i === 3
    for (let n = 0; n < (many ? 5 : 1); n++) { const x = many ? rnd(-62, 62) : 0, y = many ? rnd(-62, 62) : 0, R = many ? rnd(13, 30) : 62; dot(x, y, R * 1.25, 1); dot(x, y, R, 0.8); for (let k = 0; k < 15; k++) { const a = rnd(0, 6.28), d = R * rnd(0.62, 0.95); dot(x + Math.cos(a) * d, y + Math.sin(a) * d, R * rnd(0.12, 0.3), 0.75, rnd(1, 2), a + Math.PI / 2); if (k < 7) dot(x + Math.cos(a) * d * rnd(1.4, 1.9), y + Math.sin(a) * d * rnd(1.4, 1.9), R * rnd(0.06, 0.14), 1, rnd(1, 1.8), a + Math.PI / 2) } }
  })
  cell(4, () => { dot(0, 0, 122, 0.8); for (let k = 0; k < 46; k++) { const a = rnd(0, 6.28), d = rnd(15, 78); dot(Math.cos(a) * d, Math.sin(a) * d, rnd(14, 38), rnd(0.1, 0.3)) } })
  cell(5, () => { for (const x of [-50, -12, 14, 48]) { const l = rnd(70, 212), w = rnd(7, 13); let q = x; for (let y = 0; y < l; y += 3) { q += rnd(-0.5, 0.5); dot(q, -118 + y, w * (0.8 + 0.25 * Math.sin(y * 0.13 + x)), 0.42) } dot(q, -118 + l, w * 1.6, 0.9, 1.5) } })
  for (const i of [6, 7]) cell(i, () => {
    for (let k = 0; k < 70; k++) { const a = rnd(0, 6.28), d = rnd(0, 1) ** 0.8 * 78; dot(Math.cos(a) * d, Math.sin(a) * d, rnd(12, 34), rnd(0.06, 0.17)) }
    for (let k = 0; k < 34; k++) { const a = rnd(0, 6.28), d = rnd(30, 104); dot(Math.cos(a) * d, Math.sin(a) * d, rnd(3, 8), rnd(0.18, 0.5), rnd(2, 5), a + Math.PI / 2) }
  })
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.colorSpace = THREE.NoColorSpace; return t
}
/* 图集里第 k 格的贴图坐标；k 经过插值会差一点点，先取整 */
export const CELL_UV = 'vec2 nxCell(vec2 u, float k){ k = floor(k + 0.5); return (vec2(mod(k, 4.0), 1.0 - floor(k * 0.25)) + clamp(u, 0.012, 0.988)) * vec2(0.25, 0.5); }'

export class Blood {
  /* light(点, 法线)：返回那里的环境光颜色 */
  constructor(scene, light) {
    this.light = light; this.map = bloodTexture(); this.now = 0; this.p = []; this.i = 0
    this.u = { map: { value: this.map }, now: { value: 0 }, nxFog: U.nxFog, nxAmb: U.nxAmb, nxSunW: U.nxSunW, nxSunMap: U.nxSunMap, nxSunMat: U.nxSunMat, nxSunK: U.nxSunK, nxNoise: { value: noise() }, sun: { value: V(3, 3, 3) } }
    // 血迹：at = [格, 出现时刻, 停留秒数, 浓淡]，how = [反光, 渗入, 长开要几秒, 种子]
    const g = new THREE.PlaneGeometry(1, 1), at = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MARKS * 4), 4); g.setAttribute(n, a); return a }
    this.at = at('at'); this.how = at('how'); this.amb = at('amb')      // amb：当地的环境光
    this.marks = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 at, how, amb; uniform float now; varying vec2 u; varying vec3 p, n, tx, ty, lo; varying vec4 a, h; varying float age;
        void main(){ u = uv; a = at; h = how; lo = amb.rgb; age = now - at.y; if (age < 0.0 || age > at.z) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          mat3 m = mat3(instanceMatrix); tx = normalize(m[0]); ty = normalize(m[1]); n = normalize(m[2]); p = (instanceMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform sampler2D map; uniform vec4 nxFog; uniform vec3 sun, nxSunW, nxSunK; uniform float nxAmb; uniform mat4 nxSunMat; uniform highp sampler2DShadow nxSunMap; varying vec2 u; varying vec3 p, n, tx, ty, lo; varying vec4 a, h; varying float age;
        ${CELL_UV}
        uniform sampler2D nxNoise; float n2(vec2 q){ return texture2D(nxNoise, q).g; }
        float deep(vec2 q){ return texture2D(map, nxCell(q, a.x)).r; }
        void main(){
          vec2 w = vec2(dot(p, tx), dot(p, ty)); float pool = step(3.5, a.x) * step(a.x, 4.5), grain = n2(w * 2.3 + h.w) * 0.55 + n2(w * 6.1) * 0.45 - 0.5;
          float grow = 1.0 - exp(-age / h.z), d = deep(u) + grain * mix(0.07, 0.24, h.y) * (1.0 + pool * 0.6);
          if (a.x > 4.5) d *= smoothstep(0.0, 0.06, grow * 1.05 - (1.0 - u.y));                 // 往下流的那几道：前端慢慢往下走
          float th = pool > 0.5 ? mix(1.0, 0.25, grow) : mix(0.55, 0.30, grow), e = max(fwidth(d), mix(0.05, 0.13, h.y));
          float k = smoothstep(th - e, th + e, d); if (k < 0.004) discard;
          float thick = smoothstep(th, th + mix(0.42, 0.26, pool), d), dry = smoothstep(2.0, 16.0, age) * (1.0 - 0.6 * thick);
          vec3 c = mix(vec3(0.25, 0.012, 0.009), vec3(0.092, 0.0036, 0.0028), thick) * (1.0 - pool * 0.45); c = mix(c, vec3(0.105, 0.012, 0.008), dry * 0.6);
          // 湿的地方有反光：厚度的起伏当成表面的坡度
          vec2 s = vec2(deep(u + vec2(0.012, 0.0)) - deep(u - vec2(0.012, 0.0)), deep(u + vec2(0.0, 0.012)) - deep(u - vec2(0.0, 0.012)));
          vec3 N = normalize(n - (tx * s.x + ty * s.y) * 0.9 + (tx * grain + ty * (n2(w * 3.7 + 0.4) - 0.5)) * 0.10), E = normalize(cameraPosition - p), H = normalize(E + nxSunW);
          float wet = h.x * (1.0 - dry) * smoothstep(0.25, 0.8, thick + 0.2);
          float day = max(dot(N, nxSunW), 0.0); if (dot(n, nxSunW) > 0.0) { vec3 q = (nxSunMat * vec4(p + n * 0.03, 1.0)).xyz * 0.5 + 0.5; float v = 0.0; for (int i = 0; i < 6; i++) { float t = float(i) * 2.4 + h.w; v += texture(nxSunMap, vec3(q.xy + vec2(cos(t), sin(t)) * (0.3 + float(i) * 0.14) * nxSunK.xy, q.z - 0.0002)); } day *= v / 6.0; } else day = 0.0;
          vec3 E0 = lo * nxAmb * 1.2; c *= E0 + sun * day * 0.318;
          c += wet * (sun * day * pow(max(dot(N, H), 0.0), 140.0) * 0.55 + E0 * (0.025 + 0.35 * pow(1.0 - max(dot(N, E), 0.0), 4.0)));
          k *= a.w * (1.0 - smoothstep(a.z - 4.0, a.z, age)) * exp(-distance(p, cameraPosition) * nxFog.w);
          k *= mix(0.72 + pool * 0.12, 0.97, thick) * mix(1.0, 0.86, h.y); gl_FragColor = vec4(c * k, k);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }), MARKS)
    this.marks.frustumCulled = false; this.marks.renderOrder = 2; this.marks.count = 0; scene.add(this.marks)
    // 飞在空中的：血雾是会被撕碎的软片，血滴顺着速度方向拉长
    const f = new THREE.InstancedBufferGeometry(); f.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); f.setIndex([0, 1, 2, 0, 2, 3])
    ;[this.aP, this.aC, this.aV] = ['ip', 'ic', 'iv'].map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 4), 4); a.setUsage(THREE.DynamicDrawUsage); f.setAttribute(n, a); return a })
    this.air = new THREE.Mesh(f, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 ip, ic, iv; uniform float nxAmb; uniform vec3 sun; uniform mat4 nxSunMat; uniform highp sampler2DShadow nxSunMap; varying vec2 q; varying vec4 c; varying float k;
        void main(){ q = position.xy; c = ic; k = iv.w; vec4 m = viewMatrix * vec4(ip.xyz, 1.0); float near = smoothstep(0.12, 0.5, -m.z); c.a *= near;
          vec3 z = (nxSunMat * vec4(ip.xyz, 1.0)).xyz * 0.5 + 0.5; c.rgb = (ic.rgb * nxAmb * 1.2 + sun * 0.17 * texture(nxSunMap, vec3(z.xy, z.z - 0.0002))) * (k < 0.0 ? vec3(0.12, 0.0045, 0.0035) : vec3(0.15, 0.0075, 0.0055));
          if (k < 0.0) { vec3 d = mat3(viewMatrix) * iv.xyz; vec2 n = normalize(vec2(-d.y, d.x) + 1e-5); float w = max(ip.w, -m.z / (projectionMatrix[1][1] * 1080.0) * 1.1); c.a *= min(1.0, ip.w / w * 1.6); m.xyz += d * position.y * 0.5; m.xy += n * position.x * w; }
          else { float a = iv.x; m.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * (position.xy * vec2(1.0, iv.y)) * ip.w; }
          gl_Position = projectionMatrix * m; }`,
      fragmentShader: `uniform sampler2D map; varying vec2 q; varying vec4 c; varying float k;
        ${CELL_UV}
        void main(){ float a;
          if (k < 0.0) a = smoothstep(1.0, 0.45, abs(q.x)) * smoothstep(1.0, 0.6, abs(q.y)) * c.a;
          else { float t = floor(k), life = fract(k), d = texture2D(map, nxCell(q * 0.5 + 0.5, t)).r; a = smoothstep(life * 0.62, life * 0.62 + 0.72, d) * c.a; }
          if (a < 0.003) discard; gl_FragColor = vec4(c.rgb * a, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }))
    this.air.frustumCulled = false; this.air.renderOrder = 5.5; this.air.visible = false; scene.add(this.air)
  }
  _add(o) { if (this.p.length >= DROPS) this.p.shift(); this.p.push(o) }

  /* 在表面上留一块血迹：先看四角是不是都贴着同一个面，悬在边沿外就缩小，实在放不下就只留一小滴 */
  _mark(w, cell, P, N, up, sx, sy, mat, { wait = 0, a = 1, slow = 0.05, stay = STAY, center = 0, only = false } = {}) {
    if (mat === 'water') return                                              // 血落在水面上留不住
    const n = V(...N), y = up.clone().addScaledVector(n, -up.dot(n)); if (y.lengthSq() < 1e-4) y.set(n.y, n.z, n.x).addScaledVector(n, -(n.x * n.y + n.y * n.z + n.z * n.x)); y.normalize()
    const x = V().crossVectors(y, n), q = V(), flat = (k) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([i, j]) => { q.copy(P).addScaledVector(x, i * sx * k * 0.36).addScaledVector(y, (j * 0.36 + center) * sy * k).addScaledVector(n, 0.05); const r = w.raycast([q.x, q.y, q.z], [-n.x, -n.y, -n.z], 0.1); return r.n && Math.abs(r.t - 0.05) < 0.02 && r.n[0] * n.x + r.n[1] * n.y + r.n[2] * n.z > 0.9 })
    let k = 1; while (!flat(k)) { k *= 0.62; if (k < 0.3) { if (only) return false; k = Math.min(0.3, 0.05 / Math.max(sx, sy)); break } }
    const [wet, , soak] = SKIN[mat] || SKIN.stone, i = this.i; this.i = (i + 1) % MARKS
    q.copy(P).addScaledVector(y, center * sy * k).addScaledVector(n, 0.004 + (i % 8) * 0.0004)
    this.marks.setMatrixAt(i, new THREE.Matrix4().makeBasis(x.multiplyScalar(sx * k), y.multiplyScalar(sy * k), n).setPosition(q)); this.marks.instanceMatrix.needsUpdate = true
    this.at.setXYZW(i, cell, this.now + wait, stay * rnd(0.85, 1.15), a); this.how.setXYZW(i, wet, soak, slow, rnd(0, 50)); this.amb.setXYZW(i, ...this.light(q, n), 0); this.at.needsUpdate = this.how.needsUpdate = this.amb.needsUpdate = true
    this.marks.count = Math.max(this.marks.count, i + 1); return k
  }
  /* 一滴血的去向：按抛物线分段找落点，落地时留下痕迹。返回飞行时间 */
  _fly(w, p, v, r, big = false) {
    const a = p.clone(), u = v.clone(), h = 0.06, d = V()
    for (let t = 0; t < 0.9; t += h) {
      d.copy(u).multiplyScalar(h); const l = d.length() || 1e-4; d.divideScalar(l); const hit = w.raycast([a.x, a.y, a.z], [d.x, d.y, d.z], l)
      if (hit.n) {
        const slant = clamp(1 / Math.max(0.3, Math.abs(d.x * hit.n[0] + d.y * hit.n[1] + d.z * hit.n[2])), 1, big ? 1.7 : 2.6), T = t + hit.t / l * h
        this._mark(w, big ? Math.random() * 2 | 0 : 2 + (Math.random() < 0.45), a.addScaledVector(d, hit.t), hit.n, d, r, r * slant, hit.mat, { wait: T, center: big ? 0.13 : 0 }); return T
      }
      a.addScaledVector(d, l); u.multiplyScalar(0.965); u.y -= G * h
    }
    return 0.9
  }
  /* 中弹：at 弹着点，dir 子弹方向，light 当地的环境光。血大多顺着子弹从背后喷出去，身前只溅回来一点。
   * k 血量（护甲挡下时少一些）；self：打中的是自己，不在眼前喷雾，只看到血滴从身上飞出去 */
  burst(w, at, dir, zone, light, k = 1, self = false) {
    const P = V(...at), D = V(...dir), hit = w.raycast(at, dir, 3.5), out = P.clone().addScaledVector(D, Math.min(zone === 'head' ? 0.24 : zone === 'legs' ? 0.18 : 0.34, Math.max(0, hit.t - 0.04))), head = zone === 'head'      // 背靠着墙时，出口就在墙面前
    const few = PHONE ? 0.55 : 1
    const puff = (p, v, s, grow, a, life) => this._add({ p: p.clone(), v, drag: 7, g: 1.4, s, grow, c: light, a, life, t: 0, r: rnd(0, 6.28), sy: rnd(0.6, 1), cell: 6 + (Math.random() * 2 | 0) })
    if (!self) {
      for (let i = 0; i < (head ? 4 : 3); i++) puff(out, D.clone().multiplyScalar(rnd(1.2, 4.5)).add(V(rnd(-1.9, 1.9), rnd(-0.3, 1.6), rnd(-1.9, 1.9))), rnd(0.06, 0.1), rnd(0.24, 0.42) * (head ? 1.15 : 1), rnd(0.65, 0.9) * k, rnd(0.3, 0.52))
      for (let i = 0; i < 3; i++) puff(P, D.clone().multiplyScalar(-rnd(0.8, 2.4)).add(V(rnd(-1.5, 1.5), rnd(-0.2, 1.4), rnd(-1.5, 1.5))), 0.045, rnd(0.14, 0.26), 0.9 * k, rnd(0.24, 0.42))
    }
    const n = Math.round((head ? 26 : zone === 'legs' ? 15 : 21) * k * few), traced = Math.round((head ? 9 : 7) * k * few)
    for (let i = 0; i < n; i++) {
      const back = i % 5 > 2 && !self, v = D.clone().multiplyScalar(back ? -rnd(0.8, 3) : rnd(2, 8.5)).add(V(rnd(-2, 2), rnd(-0.6, 2.6), rnd(-2, 2))), p = back ? P : out, r = rnd(0.0035, 0.0085)
      this._add({ p: p.clone(), v, drag: 0.6, g: G, s: r, c: light, a: 1, life: i < traced ? this._fly(w, p, v, rnd(0.035, 0.085)) : rnd(0.25, 0.5), t: 0, drop: true })
    }
    // 主要的一片：近处有墙就喷在墙上，否则落在身后的地上
    if (hit.n) {
      const far = hit.t / 3.5, s = lerp(0.34, 0.85, far) * rnd(0.85, 1.15) * (head ? 1.15 : 1) * Math.sqrt(k), at2 = P.clone().addScaledVector(D, hit.t), slant = clamp(1 / Math.max(0.35, Math.abs(D.x * hit.n[0] + D.y * hit.n[1] + D.z * hit.n[2])), 1, 1.8), wall = Math.abs(hit.n[1]) < 0.5
      const up = wall && slant < 1.15 ? V(rnd(-1, 1), rnd(-0.6, 1), rnd(-1, 1)) : D
      this._mark(w, Math.random() * 2 | 0, at2, hit.n, up, s, s * slant, hit.mat, { wait: hit.t / 13, center: 0.13, a: lerp(1, 0.6, far) })
      const run = (SKIN[hit.mat] || SKIN.stone)[1]
      if (wall && far < 0.6 && Math.random() < run * k) { const l = lerp(0.28, 0.6, run) * rnd(0.8, 1.2); this._mark(w, 5, at2.add(V(0, s * 0.06, 0)), hit.n, V(0, 1, 0), s * rnd(0.32, 0.45), l, hit.mat, { wait: hit.t / 13 + 0.25, slow: 1.7, center: -0.48, a: lerp(1, 0.6, far), only: true }) }
    } else this._fly(w, out, D.clone().multiplyScalar(5).add(V(0, 0.6, 0)), rnd(0.3, 0.46) * Math.sqrt(k), true)
  }
  /* 倒地后身下慢慢洇开的一滩；地面不平或在边沿外就缩小 */
  pool(w, p, size) {
    const r = w.raycast([p.x, p.y + 0.25, p.z], [0, -1, 0], 1.2); if (!r.n || r.n[1] < 0.9) return
    this._mark(w, 4, V(p.x, p.y + 0.25 - r.t, p.z), r.n, V(rnd(-1, 1), 0, rnd(-1, 1)), size, size * rnd(0.75, 0.95), r.mat, { slow: 1.9, stay: STAY + 6 })
  }
  update(dt) {
    this.now += dt; this.u.now.value = this.now; let n = 0
    const P = this.aP.array, K = this.aC.array, W = this.aV.array; this.p = this.p.filter((o) => (o.t += dt) < o.life)
    for (const o of this.p) {
      o.v.multiplyScalar(Math.exp(-o.drag * dt)); o.v.y -= o.g * dt; o.p.addScaledVector(o.v, dt)
      const u = o.t / o.life, i = n++ * 4; P[i] = o.p.x; P[i + 1] = o.p.y; P[i + 2] = o.p.z; P[i + 3] = o.drop ? o.s : o.s + o.grow * (1 - Math.exp(-o.t * 13))
      K[i] = o.c[0]; K[i + 1] = o.c[1]; K[i + 2] = o.c[2]; K[i + 3] = o.drop ? o.a : o.a * (1 - u * u)
      if (o.drop) { W[i] = o.v.x * 0.017; W[i + 1] = o.v.y * 0.017; W[i + 2] = o.v.z * 0.017; W[i + 3] = -1 } else { W[i] = o.r; W[i + 1] = o.sy; W[i + 3] = o.cell + Math.min(0.99, u) }
    }
    this.air.geometry.instanceCount = n; this.air.visible = n > 0; if (n) this.aP.needsUpdate = this.aC.needsUpdate = this.aV.needsUpdate = true
  }
  clear() { this.p = []; this.i = 0; this.marks.count = 0; this.air.visible = false }
}
