/* 血：中弹时喷出的血雾和血滴，落在墙上、地上的血迹，倒地后慢慢漫开的血泊。
 * 血迹不是盖在表面上的贴片：墙和地面的材质自己去查「这个位置有没有血」，有就改掉颜色、粗糙度和起伏，
 * 所以血会顺着砖缝积下去，在暗处不发亮，湿的时候映出天光，干了变暗变哑。没有血的地方每个像素只多读一个数。
 * 素材由 tools/art/blood.py 算出来：spatter 是落在平面上的各种形状，spray 是喷血的连续画面。 */
import * as THREE from 'three'
import { U } from './shading.js'
import { clamp, lerp } from '../core/math.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const rnd = (a, b) => a + Math.random() * (b - a), pick = (...a) => a[Math.random() * a.length | 0]
const PHONE = globalThis.matchMedia?.('(pointer: coarse)').matches
export const MARKS = PHONE ? 72 : 160, DROPS = PHONE ? 60 : 170, SPRAYS = 32
const STAY = PHONE ? 16 : 32, G = 9.8
/* 不同材质上的样子：soak 渗进去多少（干得快、不反光），run 往下流得多远 */
const SKIN = { metal: [0, 1], wood: [0.55, 0.45], cloth: [1, 0.15], plaster: [0.3, 0.85], stone: [0.25, 0.7], brick: [0.45, 0.6], concrete: [0.35, 0.75], snow: [1, 0.1], ice: [0, 0.9], rock: [0.35, 0.65] }

/* 查找表：世界按一米一格分块（每 32 米、高 4 米循环一次），每格记最多 8 块血迹的编号；后面是每块血迹的位置、方向和时间 */
const W = 128, CELLS = 32 * 32 * 4, BASE = CELLS * 2, ROWS = BASE / W + Math.ceil(MARKS * 4 / W)
const LONG = 0.54                         // 喷血画面从头到尾几秒

export class Blood {
  /* light(点, 法线)：返回那里的环境光颜色；art：两张素材 */
  constructor(scene, light, art) {
    this.light = light; this.map = art.spatter; this.now = 0; this.p = []; this.m = []; this.i = 0; this.j = 0; this.dirty = false
    this.data = new THREE.DataTexture(new Float32Array(W * ROWS * 4), W, ROWS, THREE.RGBAFormat, THREE.FloatType); this.data.needsUpdate = true
    U.nxGore.value = this.map; U.nxGoreD.value = this.data
    this.u = { map: { value: art.spray }, now: U.nxGoreT, nxFog: U.nxFog, nxAmb: U.nxAmb, nxSunW: U.nxSunW, nxSunMap: U.nxSunMap, nxSunMat: U.nxSunMat, sun: { value: V(3, 3, 3) } }
    const quad = (n, names) => { const f = new THREE.InstancedBufferGeometry(); f.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); f.setIndex([0, 1, 2, 0, 2, 3]); f.instanceCount = 0; return [f, ...names.map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); f.setAttribute(k, a); return a })] }
    const mesh = (g, vertexShader, fragmentShader, order) => { const o = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader, fragmentShader })); o.frustumCulled = false; o.renderOrder = order; o.visible = false; scene.add(o); return o }
    const SUN = 'vec3 nxZ(vec3 p){ return (nxSunMat * vec4(p, 1.0)).xyz * 0.5 + 0.5; }', TAIL = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n'

    // 喷出的那一团。顺着喷射方向看过去用正面的画面，从旁边看用侧面的，两者之间渐变
    const [s, sp, sa, sl] = quad(SPRAYS, ['at', 'axis', 'lit']); this.sP = sp; this.sA = sa; this.sL = sl
    this.spray = mesh(s, `attribute vec4 at, axis, lit; uniform float now, nxAmb; uniform vec3 sun, nxSunW; uniform mat4 nxSunMat; uniform highp sampler2DShadow nxSunMap; varying vec2 q; varying vec3 c, sc, X, Y, E; varying float f, k, front; ${SUN}
      void main(){ float age = (now - lit.w) / ${LONG.toFixed(2)}, big = abs(axis.w); vec3 e = cameraPosition - at.xyz; float dist = length(e); e /= dist; float al = dot(axis.xyz, e), side = smoothstep(0.93, 0.62, abs(al)); bool face = gl_InstanceID % 2 == 1; front = face ? 1.0 : 0.0;
        k = (face ? 1.0 - side : side) * at.w * smoothstep(0.25, 0.9, dist); if (age < 0.0 || age >= 1.0 || k < 0.01) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        f = pow(age, 0.6667) * 31.0; q = position.xy * 0.5 + 0.5; vec3 up = vec3(0.0, 1.0, 0.0), p;
        if (face) { X = normalize(cross(up, e)); Y = cross(e, X); X *= sign(axis.w); p = at.xyz + axis.xyz * big * 0.12 + (X * (q.x - 0.5) + Y * (q.y - 0.5)) * big * 0.78; }
        else { X = normalize(axis.xyz - e * al); Y = cross(e, X); if (Y.y < 0.0) Y = -Y; p = at.xyz + (X * (q.x - 0.10) * mix(0.72, 1.0, side) + Y * (q.y - 0.5)) * big; }
        p += e * 0.06; q.y = 1.0 - q.y; E = e; vec3 w = at.xyz + axis.xyz * big * 0.25; float v = texture(nxSunMap, nxZ(w) - vec3(0.0, 0.0, 0.0002)); c = lit.rgb * nxAmb * 1.25 + sun * v * (0.22 + 0.30 * pow(max(dot(-e, nxSunW), 0.0), 3.0)); sc = sun * v; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    `uniform sampler2D map; uniform vec3 nxSunW; varying vec2 q; varying vec3 c, sc, X, Y, E; varying float f, k, front;
      vec2 tap(vec2 u, float i){ return texture2D(map, (vec2(mod(i, 8.0), floor(i / 8.0) + front * 4.0) + clamp(u, 0.004, 0.996)) * 0.125).rg; }
      void main(){ float i = floor(f), t = f - i, j = min(i + 1.0, 31.0); vec2 d = mix(tap(q, i), tap(q, j), t); float a = d.r * k; if (a < 0.004) discard;
        // 薄雾透光偏亮，成股的血几乎不透光；液面的起伏带出一点点高光
        float g = tap(q, i).g; vec2 s = vec2(tap(q + vec2(0.008, 0.0), i).g, tap(q - vec2(0.0, 0.008), i).g) - g; vec3 N = normalize(E - (X * s.x + Y * s.y) * 3.5); float wet = smoothstep(0.06, 0.3, d.g);
        vec3 o = c * mix(vec3(0.200, 0.0070, 0.0055), vec3(0.052, 0.0011, 0.0010), smoothstep(0.35, 0.95, d.r)) * (0.75 + 0.5 * max(N.y, 0.0));
        o += wet * (sc * pow(max(dot(N, normalize(E + nxSunW)), 0.0), 60.0) * 0.30 + c * 0.035 * smoothstep(0.2, 0.9, N.y)); gl_FragColor = vec4(o * a, a);${TAIL}}`, 5.5)

    // 单独飞出去的血滴，顺着速度方向拉长
    const [d, p, c, v] = quad(DROPS, ['ip', 'ic', 'iv']); this.aP = p; this.aC = c; this.aV = v
    this.air = mesh(d, `attribute vec4 ip, ic, iv; uniform float nxAmb; uniform vec3 sun; uniform mat4 nxSunMat; uniform highp sampler2DShadow nxSunMap; varying vec2 q; varying vec4 c; ${SUN}
      void main(){ q = position.xy; vec4 m = viewMatrix * vec4(ip.xyz, 1.0); c = vec4(ic.rgb * nxAmb * 1.25 + sun * 0.25 * texture(nxSunMap, nxZ(ip.xyz) - vec3(0.0, 0.0, 0.0002)), ic.a * smoothstep(0.12, 0.5, -m.z));
        vec3 d = mat3(viewMatrix) * iv.xyz; vec2 n = normalize(vec2(-d.y, d.x) + 1e-5), l = vec2(n.y, -n.x); float w = max(ip.w, -m.z / (projectionMatrix[1][1] * 1080.0) * 1.1); c.a *= min(1.0, ip.w / w * 1.6); m.xyz += d * position.y * 0.5; m.xy += l * position.y * w + n * position.x * w; gl_Position = projectionMatrix * m; }`,
    `varying vec2 q; varying vec4 c; void main(){ float r = length(vec2(q.x * (1.0 + 0.5 * max(-q.y, 0.0)), q.y * q.y)), a = smoothstep(1.0, 0.7, r) * c.a; if (a < 0.01) discard; gl_FragColor = vec4(c.rgb * (vec3(0.055, 0.0013, 0.0011) + vec3(0.05, 0.03, 0.03) * smoothstep(0.45, 0.0, length(q - vec2(-0.3, 0.35)))) * a, a);${TAIL}}`, 5.4)
  }
  /* 一团喷血，k 浓淡 */
  _spray(at, dir, size, k, light) {
    const f = Math.random() < 0.5 ? -1 : 1, t = this.now + rnd(-0.012, 0)
    for (let n = 0; n < 2; n++) { const i = this.j; this.j = (i + 1) % SPRAYS; this.sP.setXYZW(i, at.x, at.y, at.z, k); this.sA.setXYZW(i, dir.x, dir.y, dir.z, size * f); this.sL.setXYZW(i, ...light, t) }      // 成对放：偶数是侧面，奇数是正面
    this.sP.needsUpdate = this.sA.needsUpdate = this.sL.needsUpdate = true; this.spray.geometry.instanceCount = SPRAYS; this.last = this.now
  }

  /* 在表面上留一块血迹。P 落点，up 图案的上方；c：落点在图案里的高度（0 正中，正数偏上） */
  _mark(cell, P, N, up, sx, sy, mat, { wait = 0, a = 1, grow = 0, stay = STAY, c = 0 } = {}) {
    if (mat === 'water') return                                              // 血落在水面上留不住
    const n = V(...N), y = up.clone().addScaledVector(n, -up.dot(n)); if (y.lengthSq() < 1e-4) y.set(n.y, n.z, n.x).addScaledVector(n, -(n.x * n.y + n.y * n.z + n.z * n.x)); y.normalize()
    const x = V().crossVectors(y, n), [soak, run] = SKIN[mat] || SKIN.stone, i = this.i; this.i = (i + 1) % MARKS; if (Math.random() < 0.5 && cell < 12) x.negate()      // 左右翻转，多一倍花样
    const o = P.clone().addScaledVector(y, -c * sy), t = this.now + wait; stay *= rnd(0.85, 1.15)
    this.m[i] = { o, end: t + stay, size: Math.max(sx, sy), r: V(Math.abs(x.x) * sx + Math.abs(y.x) * sy, Math.abs(x.y) * sx + Math.abs(y.y) * sy, Math.abs(x.z) * sx + Math.abs(y.z) * sy).multiplyScalar(0.5).addScalar(0.13) }
    x.divideScalar(sx); y.divideScalar(sy); this.data.image.data.set([o.x, o.y, o.z, t, x.x, x.y, x.z, stay, y.x, y.y, y.z, a, cell, grow, soak, cell > 11 ? 1 : run], (BASE + i * 4) * 4); this.dirty = true
  }
  /* 重新登记每一格里有哪些血迹；一格放不下时留大的 */
  _index() {
    const d = this.data.image.data, cells = new Map(); d.fill(0, 0, BASE * 4)
    this.m.forEach((m, i) => { if (!m || m.end < this.now) return; const { o, r } = m; for (let y = Math.floor(o.y - r.y); y <= o.y + r.y; y++) for (let z = Math.floor(o.z - r.z); z <= o.z + r.z; z++) for (let x = Math.floor(o.x - r.x); x <= o.x + r.x; x++) { const k = (x & 31) + (z & 31) * 32 + (y & 3) * 1024, l = cells.get(k); if (l) l.push(i); else cells.set(k, [i]) } })
    for (const [k, l] of cells) { if (l.length > 8) l.sort((a, b) => this.m[b].size - this.m[a].size); for (let n = Math.min(8, l.length); n--;) d[k * 8 + n] = l[n] + 1 }
    this.data.needsUpdate = true; this.dirty = false
  }
  /* 一滴血的去向：按抛物线分段找落点，落地时留下痕迹。返回飞行时间 */
  _fly(w, p, v, big = 0) {
    const a = p.clone(), u = v.clone(), h = 0.06, d = V()
    for (let t = 0; t < 0.9; t += h) {
      d.copy(u).multiplyScalar(h); const l = d.length() || 1e-4; d.divideScalar(l); const hit = w.raycast([a.x, a.y, a.z], [d.x, d.y, d.z], l)
      if (hit.n) {
        const slant = clamp(1 / Math.max(0.3, Math.abs(d.x * hit.n[0] + d.y * hit.n[1] + d.z * hit.n[2])), 1, 2.4), T = t + hit.t / l * h, at = a.addScaledVector(d, hit.t)
        if (big) this._mark(pick(4, 5, 6, 7), at, hit.n, d, big * 0.9, big * Math.min(1.5, slant), hit.mat, { wait: T, c: -0.24 })
        else { const many = Math.random() < 0.55, r = many ? rnd(0.22, 0.46) : rnd(0.045, 0.12), long = slant > 1.35; this._mark(long ? (many ? 11 : 10) : many ? 9 : 8, at, hit.n, d, r, r * (long ? slant * 0.75 : 1), hit.mat, { wait: T }) }
        return T
      }
      a.addScaledVector(d, l); u.multiplyScalar(0.965); u.y -= G * h
    }
    return 0.9
  }
  /* 中弹：at 弹着点，dir 子弹方向，light 当地的环境光。血大多顺着子弹从背后喷出去，身前也会溅回来一团。
   * k 血量（护甲挡下时少一些）；self：打中的是自己，不在眼前喷雾，只看到血滴从身上飞出去 */
  burst(w, at, dir, zone, light, k = 1, self = false) {
    const P = V(...at), D = V(...dir), hit = w.raycast(at, dir, 3.5), head = zone === 'head', legs = zone === 'legs', out = P.clone().addScaledVector(D, Math.min(head ? 0.22 : legs ? 0.16 : 0.32, Math.max(0, hit.t - 0.04))), few = PHONE ? 0.55 : 1      // 背靠着墙时，出口就在墙面前
    if (!self) {
      const a = Math.min(1, 0.55 + k * 0.45)
      this._spray(out, D.clone().add(V(rnd(-0.2, 0.2), rnd(-0.05, 0.25), rnd(-0.2, 0.2))).normalize(), (head ? 1.45 : legs ? 0.85 : 1.2) * Math.sqrt(k) * rnd(0.9, 1.15), a, light)
      this._spray(P, D.clone().negate().add(V(rnd(-0.35, 0.35), rnd(0, 0.4), rnd(-0.35, 0.35))).normalize(), (head ? 0.74 : legs ? 0.45 : 0.62) * Math.sqrt(k) * rnd(0.9, 1.15), a * 0.9, light)
    }
    const n = Math.round((head ? 24 : legs ? 13 : 18) * k * few), traced = Math.round((head ? 9 : 7) * k * few)
    for (let i = 0; i < n; i++) {
      const back = i % 5 > 2 && !self, v = D.clone().multiplyScalar(back ? -rnd(0.8, 3) : rnd(2, 8.5)).add(V(rnd(-2, 2), rnd(-0.6, 2.6), rnd(-2, 2))), p = back ? P : out
      if (this.p.length >= DROPS) this.p.shift(); this.p.push({ p: p.clone(), v, s: rnd(0.0022, 0.006), c: light, life: i < traced ? this._fly(w, p, v) : rnd(0.25, 0.5), t: 0 })
    }
    // 主要的一片：近处有墙就喷在墙上，否则落在身后的地上
    const s = Math.sqrt(k) * rnd(0.88, 1.15) * (head ? 1.15 : 1)
    if (hit.n) {
      const far = hit.t / 3.5, on = P.clone().addScaledVector(D, hit.t), slant = clamp(1 / Math.max(0.35, Math.abs(D.x * hit.n[0] + D.y * hit.n[1] + D.z * hit.n[2])), 1, 2), z = lerp(0.78, 1.4, far) * s, a = lerp(1, 0.55, far)
      if (Math.abs(hit.n[1]) < 0.5 && slant < 1.5) this._mark(head || k > 0.95 ? pick(2, 3) : pick(0, 1), on, hit.n, V(0, 1, 0), z * slant, z, hit.mat, { wait: hit.t / 13, c: 0.14, a, grow: rnd(1.8, 3.2) })
      else this._mark(pick(4, 5, 6, 7), on, hit.n, D, z * 0.8, z * slant * 0.8, hit.mat, { wait: hit.t / 13, c: -0.24, a })
    } else this._fly(w, out, D.clone().multiplyScalar(5).add(V(0, 0.6, 0)), rnd(0.75, 1.05) * s)
  }
  /* 倒地后身下慢慢漫开的一滩 */
  pool(w, p, size) {
    const r = w.raycast([p.x, p.y + 0.25, p.z], [0, -1, 0], 1.2); if (!r.n || r.n[1] < 0.9) return
    this._mark(pick(12, 13, 14, 15), V(p.x, p.y + 0.25 - r.t, p.z), r.n, V(rnd(-1, 1), 0, rnd(-1, 1)), size, size * rnd(0.8, 0.95), r.mat, { grow: 3.4, stay: STAY + 8 })
  }
  update(dt) {
    this.now += dt; U.nxGoreT.value = this.now; let n = 0
    const P = this.aP.array, K = this.aC.array, Q = this.aV.array; this.p = this.p.filter((o) => (o.t += dt) < o.life)
    for (const o of this.p) {
      o.v.multiplyScalar(Math.exp(-0.6 * dt)); o.v.y -= G * dt; o.p.addScaledVector(o.v, dt); const i = n++ * 4
      P[i] = o.p.x; P[i + 1] = o.p.y; P[i + 2] = o.p.z; P[i + 3] = o.s; K[i] = o.c[0]; K[i + 1] = o.c[1]; K[i + 2] = o.c[2]; K[i + 3] = 1; Q[i] = o.v.x * 0.012; Q[i + 1] = o.v.y * 0.012; Q[i + 2] = o.v.z * 0.012
    }
    this.air.geometry.instanceCount = n; this.air.visible = n > 0; if (n) this.aP.needsUpdate = this.aC.needsUpdate = this.aV.needsUpdate = true
    this.spray.visible = this.now - this.last < LONG; if (this.dirty) this._index()
  }
  clear() { this.p = []; this.m = []; this.i = 0; this.last = -9; this.sP.array.fill(0); this.sP.needsUpdate = true; this.air.visible = this.spray.visible = false; this._index() }
}
