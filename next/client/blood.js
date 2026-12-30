/* 血：中弹时喷出的血雾和血滴，落在墙上、地上的血迹，倒地后慢慢漫开的血泊。
 * 倒地的人从伤口往外流血（flow.js 当场算流动）：绕开身体、顺着地面，每次的形状都不一样。
 * 血迹不是盖在表面上的贴片：墙和地面的材质自己去查「这个位置有没有血」，有就改掉颜色、粗糙度和起伏，
 * 所以血会顺着砖缝积下去，在暗处不发亮，湿的时候映出天光，干了变暗变哑。没有血的地方每个像素只多读一个数。
 * 素材由 tools/art/blood.py 算出来：spatter 是落在平面上的各种形状，spray 是喷血的连续画面。 */
import * as THREE from 'three'
import { GORE_BASE, GORE_CELLS, GORE_PER, GORE_ROWS, GORE_W, U } from './shading.js'
import { DROP, Flow, N, RISE, SPAN } from './flow.js'
import { clamp, lerp } from '../core/math.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const rnd = (a, b) => a + Math.random() * (b - a)
const PHONE = globalThis.matchMedia?.('(pointer: coarse)').matches
export const MARKS = PHONE ? 240 : 1200, POOLS = PHONE ? 6 : 16, DROPS = PHONE ? 70 : 240, SPRAYS = 32
const STAY = PHONE ? 45 : 75, DRY = PHONE ? 30 : 45, G = 9.8                       // 血迹留多少秒；尸体不在以后血泊再留多少秒
/* 不同材质上的样子：soak 渗进去多少（干得快、不反光），run 往下流得多远 */
const SKIN = { metal: [0, 1], wood: [0.55, 0.45], cloth: [1, 0.15], plaster: [0.3, 0.85], stone: [0.25, 0.7], brick: [0.45, 0.6], concrete: [0.35, 0.75], snow: [1, 0.1], ice: [0, 0.9], rock: [0.35, 0.65] }

const HOLD = { snow: 2, rock: 0.5, ice: 0.35 }      // 斜坡上每处能挂住几毫米厚的血，多的才往下淌；雪会吸进去
const ALL = GORE_ROWS + N * Math.ceil(POOLS / 8)      // 血泊每行放 8 块
const THICK = 2.6                         // 几毫米算「厚」
const LONG = 0.54                         // 喷血画面从头到尾几秒

export class Blood {
  /* light(点, 法线)：返回那里的环境光颜色；art：两张素材；gl：渲染器，用来只更新查找表里变了的一块 */
  constructor(scene, light, art, gl) {
    this.gl = gl; this.light = light; this.map = art.spatter; this.now = 0; this.p = []; this.m = []; this.i = 0; this.j = 0; this.dirty = false; this.cells = new Map(); this.rows = new Uint8Array(GORE_ROWS)
    this.data = new THREE.DataTexture(new Float32Array(GORE_W * ALL * 4), GORE_W, ALL, THREE.RGBAFormat, THREE.FloatType); this.data.needsUpdate = true
    this.pools = Array.from({ length: POOLS }, () => ({ f: new Flow(), on: false, end: 0 })); this.bodies = []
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
    const x = V().crossVectors(y, n), [soak, run] = SKIN[mat] || SKIN.stone, i = this.i; this.i = (i + 1) % MARKS; if (Math.random() < 0.5 && cell < 16) x.negate()      // 左右翻转，多一倍花样
    const o = P.clone().addScaledVector(y, -c * sy), t = this.now + wait; stay *= rnd(0.85, 1.15)
    this._put(i, { o, end: t + stay, size: Math.max(sx, sy), r: V(Math.abs(x.x) * sx + Math.abs(y.x) * sy, Math.abs(x.y) * sx + Math.abs(y.y) * sy, Math.abs(x.z) * sx + Math.abs(y.z) * sy).multiplyScalar(0.5).addScalar(0.13) })
    x.divideScalar(sx); y.divideScalar(sy); this.data.image.data.set([o.x, o.y, o.z, t, x.x, x.y, x.z, stay, y.x, y.y, y.z, a, cell, grow, soak, run], (GORE_BASE + i * 4) * 4)
  }
  /* 登记第 i 块血迹在哪几格里，顶掉原来的第 i 块。只改动、只上传碰到的那几行 */
  _put(i, m) {
    const old = this.m[i], touch = new Set(); if (old) for (const k of old.keys) { const l = this.cells.get(k), n = l.indexOf(i); if (n >= 0) l.splice(n, 1); touch.add(k) }
    this.m[i] = m; if (m) { const { o, r } = m; m.keys = []; for (let y = Math.floor(o.y - r.y); y <= o.y + r.y; y++) for (let z = Math.floor(o.z - r.z); z <= o.z + r.z; z++) for (let x = Math.floor(o.x - r.x); x <= o.x + r.x; x++) { const k = (x & 31) + (z & 31) * 32 + (y & 3) * 1024; let l = this.cells.get(k); if (!l) this.cells.set(k, l = []); if (!l.includes(i)) { l.push(i); m.keys.push(k); touch.add(k) } } }
    const d = this.data.image.data
    for (const k of touch) {      // 一格放不下时留大的；已经退掉的不占位置
      const l = this.cells.get(k), at = k * GORE_PER; let s = l; if (l.length > GORE_PER) s = l.filter((a) => this.m[a].end > this.now).sort((a, b) => this.m[b].size - this.m[a].size)
      for (let n = 0; n < GORE_PER; n++) d[at + n] = n < s.length ? s[n] + 1 : 0; this.rows[at / 4 / GORE_W | 0] = 1
    }
    this.rows[(GORE_BASE + i * 4) / GORE_W | 0] = 1; this.dirty = true
  }
  _upload() { this.dirty = false; for (let y = 0; y < GORE_ROWS; y++) if (this.rows[y]) { let e = y; while (e < GORE_ROWS && this.rows[e]) this.rows[e++] = 0; this._send(0, y, GORE_W, e - y); y = e } }
  /* 把查找表里的一块送到显卡。three.js 的 copyTextureToTexture 每次都要向显卡问五个状态，等回答比上传本身慢十几倍，所以直接传 */
  _send(x, y, w, h) {
    const r = this.gl, g = r.getContext(), p = r.properties.get(this.data); if (!p.__webglTexture) return      // 还没上过显卡，第一次画的时候会整张传
    r.state.bindTexture(g.TEXTURE_2D, p.__webglTexture); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); g.pixelStorei(g.UNPACK_ALIGNMENT, 4); g.pixelStorei(g.UNPACK_ROW_LENGTH, GORE_W)
    g.texSubImage2D(g.TEXTURE_2D, 0, x, y, w, h, g.RGBA, g.FLOAT, this.data.image.data, (y * GORE_W + x) * 4); g.pixelStorei(g.UNPACK_ROW_LENGTH, 0)
  }
  /* 一滴血的去向：按抛物线分段找落点，落地时留下痕迹。返回飞行时间 */
  _fly(w, p, v, big = 0) {
    const a = p.clone(), u = v.clone(), h = 0.06, d = V()
    for (let t = 0; t < 0.9; t += h) {
      d.copy(u).multiplyScalar(h); const l = d.length() || 1e-4; d.divideScalar(l); const hit = w.raycast([a.x, a.y, a.z], [d.x, d.y, d.z], l)
      if (hit.n) {
        const slant = clamp(1 / Math.max(0.3, Math.abs(d.x * hit.n[0] + d.y * hit.n[1] + d.z * hit.n[2])), 1, 2.4), T = t + hit.t / l * h, at = a.addScaledVector(d, hit.t)
        if (big) this._mark(6 + (Math.random() * 6 | 0), at, hit.n, d, big * rnd(0.7, 1.05), big * Math.min(1.7, slant) * rnd(0.85, 1.15), hit.mat, { wait: T, c: -0.24 })
        else {      // 飞得快的打散成细小的长点，慢慢落下来的是又大又圆的一滴
          const fast = clamp((u.length() - 2) / 6, 0, 1), many = Math.random() < 0.3 + 0.4 * fast, r = many ? rnd(0.22, 0.46) : rnd(0.05, 0.13) * lerp(1.15, 0.65, fast), long = slant > 1.35; this._mark(long ? (many ? 15 : 14) : many ? 13 : 12, at, hit.n, d, r, r * (long ? slant * 0.75 : 1), hit.mat, { wait: T }) }
        return T
      }
      a.addScaledVector(d, l); u.multiplyScalar(0.965); u.y -= G * h
    }
    return 0.9
  }
  /* 中弹：at 弹着点，dir 子弹方向，light 当地的环境光。血大多顺着子弹从背后喷出去，身前也会溅回来一团。
   * k 血量（护甲挡下时少一些）；power 子弹的力道，越大喷得越远越细；wide 散开的程度（霰弹宽，狙击窄）；self：打中的是自己，不在眼前喷雾，只看到血滴从身上飞出去 */
  burst(w, at, dir, zone, light, k = 1, { self = false, power = 1, wide = 1 } = {}) {
    const P = V(...at), D = V(...dir), hit = w.raycast(at, dir, 3.5), head = zone === 'head', legs = zone === 'legs', out = P.clone().addScaledVector(D, Math.min(head ? 0.22 : legs ? 0.16 : 0.32, Math.max(0, hit.t - 0.04))), few = PHONE ? 0.55 : 1      // 背靠着墙时，出口就在墙面前
    const X = V().crossVectors(D, Math.abs(D.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize(), Y = V().crossVectors(X, D), cone = (a, v) => { const q = rnd(0, 6.283), r = Math.sqrt(Math.random()) * a * wide; return D.clone().addScaledVector(X, Math.cos(q) * r).addScaledVector(Y, Math.sin(q) * r).multiplyScalar(v) }
    if (!self) {
      const a = Math.min(1, 0.55 + k * 0.45), big = Math.sqrt(k) * Math.pow(power, 0.4)
      this._spray(out, D.clone().add(V(rnd(-0.2, 0.2), rnd(-0.05, 0.25), rnd(-0.2, 0.2))).normalize(), (head ? 1.45 : legs ? 0.85 : 1.2) * big * rnd(0.9, 1.15), a, light)
      this._spray(P, D.clone().negate().add(V(rnd(-0.35, 0.35), rnd(0, 0.4), rnd(-0.35, 0.35))).normalize(), (head ? 0.74 : legs ? 0.45 : 0.62) * big * rnd(0.9, 1.15), a * 0.9, light)
    }
    const drop = (p, v, s, life) => { if (this.p.length >= DROPS) this.p.shift(); this.p.push({ p: p.clone(), v, s, c: light, life, t: 0 }) }
    const n = Math.round((head ? 24 : legs ? 13 : 18) * k * few), traced = Math.round((head ? 11 : 8) * k * few)
    for (let i = 0; i < n; i++) {
      const back = i % 5 > 2 && !self, v = back ? D.clone().multiplyScalar(-rnd(0.8, 3)).add(V(rnd(-2, 2), rnd(-0.6, 2.6), rnd(-2, 2))) : cone(0.42, rnd(2, 8.5) * power).add(V(0, rnd(-0.4, 1.8), 0)), p = back ? P : out
      drop(p, v, rnd(0.0022, 0.006), i < traced ? this._fly(w, p, v) : rnd(0.25, 0.5))
    }
    for (let i = 0; i < (head ? 14 : 9) * k * few; i++) { const v = cone(0.22, rnd(9, 15) * power); drop(out, v, rnd(0.0011, 0.0022), Math.min(rnd(0.10, 0.22), Math.max(0.03, (hit.t - 0.3) / v.length()))) }      // 冲在最前面的一束极细的血线，一闪就过
    // 主要的一片：近处有墙就喷在墙上，否则落在身后的地上；旁边再甩出一两片小的，每次的组合都不一样
    const s = Math.sqrt(k) * rnd(0.72, 1.2) * (head ? 1.15 : 1)
    if (hit.n) {
      const far = hit.t / 3.5, on = P.clone().addScaledVector(D, hit.t), slant = clamp(1 / Math.max(0.35, Math.abs(D.x * hit.n[0] + D.y * hit.n[1] + D.z * hit.n[2])), 1, 2), z = lerp(0.72, 1.4, far) * s * Math.sqrt(wide), a = lerp(1, 0.55, far)
      if (Math.abs(hit.n[1]) < 0.5 && slant < 1.5) this._mark((head || k > 0.95 ? 3 : 0) + (Math.random() * 3 | 0), on, hit.n, V(0, 1, 0), z * slant * rnd(0.85, 1.15), z * rnd(0.9, 1.15), hit.mat, { wait: hit.t / 13, c: 0.14, a, grow: rnd(1.8, 3.2) })
      else this._mark(6 + (Math.random() * 6 | 0), on, hit.n, D, z * 0.8 * rnd(0.8, 1.15), z * slant * 0.8, hit.mat, { wait: hit.t / 13, c: -0.24, a })
    } else this._fly(w, out, cone(0.10, rnd(4.2, 6) * power).add(V(0, rnd(0.2, 1), 0)), rnd(0.75, 1.05) * s)
    for (let i = Math.round(rnd(0, head ? 3 : 2) * few * wide); i-- > 0;) this._fly(w, out, cone(0.40, rnd(3, 7.5) * power).add(V(0, rnd(-0.5, 1.2), 0)), rnd(0.22, 0.55) * s)
  }
  /* 有人死了。c.P：尸体各关节的世界坐标（p），会一直读到 leave(c)；c.wounds()：[{ p, dir, zone, k }]，伤口现在的位置 */
  lie(w, c) { this.bodies = this.bodies.filter((b) => b.c !== c); this.bodies.push({ w, c, t: 0, last: [], press: 0, calm: 0 }) }
  /* 尸体不在了：血不再流，慢慢变干，最后退掉 */
  leave(c) { for (const b of this.bodies) if (b.c === c) this._stop(b); this.bodies = this.bodies.filter((b) => b.c !== c) }
  _stop(b) { const q = b.pool; if (q && q.c === b.c) { q.c = null; q.dry ??= this.now; q.end = this.now + DRY * rnd(0.9, 1.15); this._note(q) } }
  /* 血泊的位置和时间写进查找表 */
  _note(q) {
    const i = MARKS + this.pools.indexOf(q), born = q.t0, stay = q.end === Infinity ? 1e5 : (q.end - born)
    this.data.image.data.set([q.o.x, q.o.y, q.o.z, born, 1 / SPAN, 0, 0, stay, 0, 0, -1 / SPAN, 1, 16 + i - MARKS, q.dry ?? 1e9, q.soak, q.snow], (GORE_BASE + i * 4) * 4)
    const low = q.low = Math.min(0, q.f.deep), up = q.snow ? RISE : 0.13, down = low - 0.13; this._put(i, { o: V(q.o.x, q.o.y + (down + up) / 2, q.o.z), end: q.end, size: 9, r: V(SPAN / 2, (up - down) / 2, SPAN / 2) })
  }
  _slot(q) { const s = this.pools.indexOf(q); return [(s & 7) * N, GORE_ROWS + (s >> 3) * N] }
  _open(b, at) {
    const w = b.w, y = w.groundAt(at.x, at.z, at.y + 0.2), r = w.raycast([at.x, y + 0.2, at.z], [0, -1, 0], 0.4); if (y < -5 || r.mat === 'water') return null
    let q = this.pools.find((p) => !p.on) || this.pools.reduce((a, p) => ((p.c ? 1e6 : 0) + p.t0 < (a.c ? 1e6 : 0) + a.t0 ? p : a)); for (const o of this.bodies) if (o.pool === q) o.pool = null
    Object.assign(q, { on: true, c: b.c, o: V(at.x, y, at.z), t0: this.now, end: Infinity, dry: null, still: 0, soak: (SKIN[r.mat] || SKIN.stone)[0], snow: r.mat === 'snow' ? 1 : 0, sent: 0, low: 0 })
    q.f.start(at.x, at.z, (x, z) => { const g = w.groundAt(x, z, y + 0.35); return g < y - DROP ? null : w.blocked(x, z, g + 0.03, g + 0.25, 1e-3) ? 9 : g - y }, HOLD[r.mat], !!q.snow)
    const [X, Y] = this._slot(q), d = this.data.image.data; for (let j = 0; j < N; j++) d.fill(0, ((Y + j) * GORE_W + X) * 4, ((Y + j) * GORE_W + X + N) * 4)
    this._send(X, Y, N, N); this._note(q)
    // 快用完了：让最旧的几摊提前开始退，免得被新的突然顶掉
    const rest = this.pools.filter((p) => p.on && !p.c && p.end - this.now > 9).sort((a, b) => a.t0 - b.t0); for (let n = this.pools.filter((p) => !p.on || p.end - this.now <= 9).length; n < 2 && rest.length; n++) { const o = rest.shift(); o.end = this.now + 9; this._note(o) }
    return q
  }
  /* 尸体的血：还在倒下时从伤口甩出血滴，挨着地面以后往外渗，被拖动时留下一道擦痕 */
  _seep(b, dt) {
    b.t += dt; if (b.t > 28) return; const { w, c } = b, P = c.P, W = c.wounds(); if (!W.length || !P?.pel) return
    let moved = 0; b.down ??= W.map(() => 0)
    W.forEach((h, i) => {
      const g = w.groundAt(h.p.x, h.p.z, h.p.y + 0.15), up = h.p.y - g, was = b.last[i], go = was ? Math.hypot(h.p.x - was.x, h.p.z - was.z) : 0; moved = Math.max(moved, was ? h.p.distanceTo(was) : 0); (b.last[i] ||= V()).copy(h.p)
      if (up > 0.42 && b.t < 2.5) {      // 还在半空：断断续续地甩出几滴
        if (Math.random() < dt * 26 * h.k) { const v = V(rnd(-0.5, 0.5), rnd(-0.3, 0.7), rnd(-0.5, 0.5)); if (was && dt) v.add(V().subVectors(h.p, was).setLength(Math.min(3, go / dt))); if (this.p.length >= DROPS) this.p.shift(); this.p.push({ p: h.p.clone(), v, s: rnd(0.0025, 0.006), c: b.light ||= this.light(h.p, V(0, 1, 0)), life: this._fly(w, h.p, v), t: 0 }) }
        return
      }
      if (!b.pool) { if (b.tried) return; b.tried = true; b.pool = this._open(b, h.p.clone().lerp(P.pel.p, 0.3).lerp(P.chest.p, 0.15)) ; if (!b.pool) return }
      if (b.pool.c !== c) return
      // 出血量：头和躯干多，腿少；一开始涌得急，跟着最后几下心跳起伏，后来越来越慢
      const [ml, tau] = h.zone === 'head' ? [900, 3.8] : h.zone === 'legs' ? [380, 5] : [720, 4.8], t = b.down[i] += dt, F = b.pool.f, share = 1 / (1 + 0.45 * (W.length - 1)), beat = 1 + 0.7 * Math.exp(-t * 0.3) * Math.sin(t * 7.2)
      if (up < 0.42) { if (go > 0.004) F.add(h.p.x, h.p.z, go * 26 * h.k, 0.05); const q = ml * h.k * share / tau * Math.exp(-t / tau) * beat * dt; if (q > 0.001) F.add(h.p.x, h.p.z, q, 0.022) }
    })
    const q = b.pool; if (!q || q.c !== c) return
    b.calm = moved < 0.002 ? b.calm + dt : 0; b.press -= dt
    if (b.press < 0 && b.calm < 0.6) {
      b.press = 0.12; const y = q.o.y, L = [['pel', 'chest', 0.135], ['chest', 'neck', 0.10], ['neck', 'head', 0.095], ['ls', 'le', 0.055], ['le', 'lh', 0.045], ['rs', 're', 0.055], ['re', 'rh', 0.045], ['lp', 'lk', 0.08], ['lk', 'lf', 0.055], ['rp', 'rk', 0.08], ['rk', 'rf', 0.055]]
      q.f.press(L.filter(([a, e]) => P[a] && P[e]).map(([a, e, r]) => { const A = P[a].p, B = P[e].p; return [A.x, A.z, A.y - y, B.x, B.z, B.y - y, r] }))
    }
  }
  /* 流动每秒算六十步，送到显卡十五次就够。血离开身体几秒以后开始凝，越来越稠，流得越来越慢 */
  _flow(q, dt) {
    if (q.end < this.now) { q.on = false; return }
    if (q.still > 1) return
    const f = q.f, age = this.now - q.t0, thin = age < 7 ? 1 : Math.exp((7 - age) / 7); f.run(dt * thin); if (age > 26) { q.still = 2; if (!q.dry) { q.dry = this.now; this._note(q) } }
    q.sum = (q.sum || 0) + f.moved; if ((q.sent -= dt) > 0 || q.sum < 40 || f.box[2] < f.box[0]) return; q.sum = 0
    q.sent = 1 / (age < 3 ? 15 : 9 * thin); if (f.deep < q.low - 0.02) this._note(q); const [X, Y] = this._slot(q), [a, b, c, e] = f.box, i0 = Math.max(0, a - 2), j0 = Math.max(0, b - 2), i1 = Math.min(N - 2, c + 1), j1 = Math.min(N - 2, e + 1), d = this.data.image.data, h = f.h, k = 1 / THICK
    for (let j = j0; j <= j1; j++) for (let i = i0, o = ((Y + j) * GORE_W + X + i0) * 4, m = i0 + j * N; i <= i1; i++, m++, o += 4) { d[o] = h[m] * k; d[o + 1] = h[m + 1] * k; d[o + 2] = h[m + N] * k; d[o + 3] = h[m + N + 1] * k }
    this._send(X + i0, Y + j0, i1 - i0 + 1, j1 - j0 + 1)
  }
  update(dt) {
    this.now += dt; U.nxGoreT.value = this.now; let n = 0
    const P = this.aP.array, K = this.aC.array, Q = this.aV.array; this.p = this.p.filter((o) => (o.t += dt) < o.life)
    for (const o of this.p) {
      o.v.multiplyScalar(Math.exp(-0.6 * dt)); o.v.y -= G * dt; o.p.addScaledVector(o.v, dt); const i = n++ * 4
      P[i] = o.p.x; P[i + 1] = o.p.y; P[i + 2] = o.p.z; P[i + 3] = o.s; K[i] = o.c[0]; K[i + 1] = o.c[1]; K[i + 2] = o.c[2]; K[i + 3] = 1; Q[i] = o.v.x * 0.012; Q[i + 1] = o.v.y * 0.012; Q[i + 2] = o.v.z * 0.012
    }
    this.air.geometry.instanceCount = n; this.air.visible = n > 0; if (n) this.aP.needsUpdate = this.aC.needsUpdate = this.aV.needsUpdate = true
    this.spray.visible = this.now - this.last < LONG
    for (const b of this.bodies) this._seep(b, dt); for (const q of this.pools) if (q.on) this._flow(q, dt); if (this.dirty) this._upload()
  }
  clear() { this.p = []; this.m = []; this.bodies = []; for (const q of this.pools) { q.on = false; q.c = null; q.still = 0 } this.i = 0; this.last = -9; this.sP.array.fill(0); this.sP.needsUpdate = true; this.air.visible = this.spray.visible = false; this.cells.clear(); this.data.image.data.fill(0, 0, GORE_ROWS * GORE_W * 4); this.rows.fill(1); this._upload() }
}
