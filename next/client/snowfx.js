/* 雪山的天气和雪上的痕迹：阳光里飘的雪花、贴着地面和屋脊跑的风雪、屋檐落下的雪粉、口中白气、新踩的脚印。
 * 头顶有没有东西查 snow.js 拍好的俯拍深度图，屋里和洞里不会下雪。 */
import * as THREE from 'three'
import { SUN_DIR, U } from './shading.js'
import { W } from './snow.js'

const rnd = (a, b) => a + Math.random() * (b - a), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const HEAD = `uniform highp sampler2D nsTop; uniform vec4 nsTopK; float topAt(vec2 w){ return nsTopK.z - nsTopK.w * texture2D(nsTop, w * nsTopK.xy + 0.5).r; } bool inMap(vec2 w){ vec2 u = abs(w * nsTopK.xy); return max(u.x, u.y) < 0.498; }`
const SUNF = `uniform highp sampler2DShadow nxSunMap; uniform mat4 nxSunMat; float lit(vec3 p){ vec3 s = (nxSunMat * vec4(p, 1.0)).xyz * 0.5 + 0.5; return all(greaterThan(s, vec3(0.0))) && all(lessThan(s, vec3(1.0))) ? texture(nxSunMap, s) : 1.0; }`
const TAIL = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`
const quads = (n, k, f) => {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3])
  const a = new Float32Array(n * k); for (let i = 0; i < n; i++) a.set(f(i), i * k); g.setAttribute('seed', new THREE.InstancedBufferAttribute(a, k)); g.instanceCount = n; return g
}
const FEET = 480

export class Weather {
  constructor(scene, q) {
    this.root = new THREE.Group(); this.root.visible = false; this.root.userData.idle = true; scene.add(this.root); this.q = q; const hi = q.post, S = U.nxSunW, lib = { nsTop: W.nsTop, nsTopK: W.nsTopK, nsWind: W.nsWind, nxSunMap: U.nxSunMap, nxSunMat: U.nxSunMat, nxSunW: S, nxNoise: U.nxNoise, nsTrail: W.nsTrail, nsBox: W.nsBox }
    this.u = { t: { value: 0 }, sunC: { value: V(6, 5, 4) }, skyC: { value: V(0.3, 0.42, 0.62) }, px: { value: 0.001 }, mv: { value: V() }, ...lib }
    const mk = (geo, vs, fs, o = {}) => { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, vertexShader: vs, fragmentShader: fs, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide, ...o })); m.frustumCulled = false; m.renderOrder = 4; this.root.add(m); return m }
    // 雪花：盒子跟着镜头走，出了一边从另一边回来。离镜头太近的淡掉，太小的不缩只变淡，免得闪烁
    this.flakes = mk(quads(hi ? 5200 : 1300, 4, () => [Math.random(), Math.random(), Math.random(), Math.random()]), `
      attribute vec4 seed; uniform float t, px; uniform vec4 nsWind; ${HEAD} varying vec2 q; varying float a, spin; varying vec3 w;
      void main(){ q = position.xy; float big = step(0.35, seed.w); vec3 B = mix(vec3(9.0, 6.0, 9.0), vec3(26.0, 13.0, 26.0), big), v = vec3(nsWind.x, 0.0, nsWind.y) * nsWind.w * (0.75 + 0.5 * seed.x) + vec3(0.0, -t * (0.42 + 0.5 * seed.z), 0.0);
        vec3 o = vec3(sin(t * (0.7 + seed.x) + seed.y * 40.0), cos(t * (0.5 + seed.z) + seed.x * 40.0) * 0.4, cos(t * (0.8 + seed.y) + seed.z * 40.0)) * (0.16 + 0.24 * seed.w);
        w = mod(seed.xyz * B + v + o - cameraPosition + B * 0.5, B) - B * 0.5 + cameraPosition; vec3 e = (w - cameraPosition) / (B * 0.5); float d = distance(w, cameraPosition);
        a = (1.0 - smoothstep(0.7, 1.0, max(abs(e.x), max(abs(e.y), abs(e.z))))) * smoothstep(0.35, 1.3, d); if (inMap(w.xz)) a *= smoothstep(-0.05, 0.1, w.y - topAt(w.xz)); if (big < 0.5) a *= 0.75;
        float s = mix(0.0026, 0.0085, seed.y * seed.y * seed.y), m = d * px * 0.95; a *= min(1.0, (s * s) / (m * m) * 1.2); s = max(s, m); spin = seed.x * 6.28 + t * (seed.z - 0.5) * 4.0;
        if (a < 0.01) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } vec4 c = viewMatrix * vec4(w, 1.0); vec2 k = (viewMatrix * vec4(nsWind.x * (0.9 + 4.6 * nsWind.z * nsWind.z), -0.65, nsWind.y * (0.9 + 4.6 * nsWind.z * nsWind.z), 0.0)).xy; float kl = length(k) + 1e-4; vec2 kd = k / kl; c.xy += (kd * position.y * (s + kl * 0.0045) + vec2(-kd.y, kd.x) * position.x * s); gl_Position = projectionMatrix * c; }`, `
      uniform vec3 sunC, skyC, nxSunW; varying vec2 q; varying float a, spin; varying vec3 w; ${SUNF}
      void main(){ float r = length(q), f = smoothstep(1.0, 0.25, r) * a; if (f < 0.01) discard; float c = max(dot(normalize(w - cameraPosition), nxSunW), 0.0), k = lit(w); vec3 l = skyC * 1.1 + sunC * k * (0.16 + 0.9 * pow(c, 6.0) + 0.10 * pow(abs(sin(spin)), 12.0) * 6.0); gl_FragColor = vec4(l, 1.0) * f * 0.9; ${TAIL} }`)
    // 风雪：贴着地面、翻过屋脊和岩顶的一片片雪雾，底边跟着俯拍图的高度走
    this.drift = mk(quads(hi ? 150 : 44, 4, () => [Math.random(), Math.random(), Math.random(), Math.random()]), `
      attribute vec4 seed; uniform float t; uniform vec4 nsWind; ${HEAD} varying vec2 q; varying float a, k; varying vec3 w;
      void main(){ q = position.xy; vec2 d = nsWind.xy; float B = 76.0; vec2 c = mod(seed.xy * B + d * nsWind.w * (1.05 + 0.5 * seed.z) - cameraPosition.xz + B * 0.5, B) - B * 0.5 + cameraPosition.xz; vec2 e = abs(c - cameraPosition.xz) / (B * 0.5);
        float L = mix(2.4, 5.6, seed.z), H = mix(0.30, 1.15, seed.w * seed.w), g = sin(seed.w * 91.0 + t * 0.23) * 0.5 + 0.5; vec2 at = c + d * position.x * L; float dist = distance(vec3(at.x, cameraPosition.y, at.y), cameraPosition);
        a = (1.0 - smoothstep(0.75, 1.0, max(e.x, e.y))) * smoothstep(1.5, 5.0, dist) * g * nsWind.z; k = seed.x * 7.0 + seed.y;
        float y = inMap(at) ? topAt(at) : -40.0; vec2 A = c - d * L, C = c + d * L; if (y < -20.0 || !inMap(A) || !inMap(C)) a = 0.0; else { float p0 = topAt(A), p1 = topAt(c), p2 = topAt(C); a *= smoothstep(1.6, 0.7, max(abs(p0 - p1), abs(p2 - p1))); }      // 一头在屋顶一头在地上的不画，否则会拉成一道斜光
        w = vec3(at.x, y + (position.y * 0.5 + 0.42) * H, at.y); vec3 s = normalize(cross(vec3(d.x, 0.0, d.y), normalize(w - cameraPosition))); w += s * position.y * H * 0.15;
        gl_Position = a < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(w, 1.0); }`, `
      uniform vec3 sunC, skyC, nxSunW; uniform vec4 nsWind; uniform sampler2D nxNoise; varying vec2 q; varying float a, k; varying vec3 w; ${SUNF}
      void main(){ float n = texture2D(nxNoise, vec2(q.x * 0.16 + k - nsWind.w * 0.02, q.y * 0.10 + k * 1.7)).r * 0.6 + texture2D(nxNoise, vec2(q.x * 0.5 + k * 2.0 - nsWind.w * 0.05, q.y * 0.22 + k)).g * 0.4, f = (1.0 - q.x * q.x) * smoothstep(-1.0, -0.55, q.y) * smoothstep(1.0, -0.4, q.y); f *= smoothstep(0.34, 0.85, n + f * 0.12) * a * 0.32;
        vec3 e = w - cameraPosition; float far = length(e); f *= smoothstep(3.0, 10.0, far) * smoothstep(0.12, 0.5, abs(nsWind.x * e.z - nsWind.y * e.x) / far); if (f < 0.004) discard;      // 贴近镜头、或顺着风看过去时淡掉，不然会糊成一道白光
        float c = max(dot(normalize(w - cameraPosition), nxSunW), 0.0); vec3 l = skyC * 1.15 + sunC * lit(w) * (0.13 + 0.26 * pow(c, 5.0)); gl_FragColor = vec4(l * f, f); ${TAIL} }`)
    // 新脚印：一块贴地的小方片，用算出来的坑的坡向和阳光比明暗，只在有雪的地方显
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3)); g.setIndex([0, 2, 1, 0, 3, 2]); g.instanceCount = 0
    this.aF = ['fp', 'fn'].map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(FEET * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a })
    this.feet = mk(g, `
      attribute vec4 fp, fn; uniform float t; uniform sampler2D nsTrail; uniform vec2 nsBox; varying vec2 q; varying float a; varying vec3 w, X, Y, Z;
      void main(){ q = position.xz * vec2(0.24, 0.13); Y = fn.xyz; X = normalize(vec3(cos(fp.w), 0.0, sin(fp.w)) - Y * dot(vec3(cos(fp.w), 0.0, sin(fp.w)), Y)); Z = cross(X, Y); w = fp.xyz + X * q.x + Z * q.y + Y * 0.004; vec4 T = textureLod(nsTrail, w.xz * nsBox + 0.5, 0.0);
        a = smoothstep(0.30, 0.48, T.a) * (1.0 - 0.45 * T.b) * smoothstep(70.0, 45.0, t - fn.w) * (1.0 - smoothstep(18.0, 30.0, distance(w, cameraPosition))); gl_Position = a < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(w, 1.0); }`, `
      uniform vec3 sunC, skyC, nxSunW; varying vec2 q; varying float a; varying vec3 w, X, Y, Z; ${SUNF}
      float hgt(vec2 p){ vec2 a = (p - vec2(0.055, 0.0)) / vec2(0.105, 0.052), b = (p + vec2(0.085, 0.0)) / vec2(0.060, 0.042); float r = min(dot(a, a), dot(b, b)), i = smoothstep(1.35, 0.75, r); return -0.034 * i * (1.0 + 0.16 * cos(p.x * 175.0)) + 0.011 * exp(-(r - 1.95) * (r - 1.95) * 2.4) * (1.0 - i); }
      void main(){ vec2 e = vec2(0.0035, 0.0); float h = hgt(q); vec2 d = vec2(hgt(q + e.xy) - h, hgt(q + e.yx) - h) / e.x; vec3 n = normalize(Y - X * d.x - Z * d.y); float l = max(dot(n, nxSunW), 0.0) - max(dot(Y, nxSunW), 0.0), s = l * lit(w + Y * 0.03) * 1.15, o = smoothstep(0.0, -0.034, h) * 0.22, edge = smoothstep(0.24, 0.20, abs(q.x)) * smoothstep(0.13, 0.105, abs(q.y));
        float k = s - o; gl_FragColor = k > 0.0 ? vec4(sunC * 0.27 * min(k, 0.6), min(k, 0.6) * 0.5) * a * edge : vec4(skyC * 0.30 * min(-k, 0.85), min(-k * 1.25, 0.85)) * a * edge; ${TAIL} }`, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }); this.feet.renderOrder = 3; this.nf = 0; this.side = {}
    this.gust = 0; this.sift = 3; this.puff = {}
  }
  /* 换图时调用；info 是地图的 snowy 数据，不是雪山就关掉 */
  set(info, view, world) { this.root.visible = !!info; this.root.userData.idle = !info; this.info = info; this.world = world; this.nf = 0; this.feet.geometry.instanceCount = 0; if (info) { this.u.sunC.value.set(...view.sun.slice(1)).multiplyScalar(view.sun[0]); W.nsWind.value.w = 0 } }
  get on() { return this.root.visible }
  /* 踩一脚 */
  step(id, pos, yaw, run) {
    const s = this.side[id] = -(this.side[id] || 1), c = Math.cos(yaw), n = Math.sin(yaw), x = pos[0] + c * 0.1 * s, z = pos[2] - n * 0.1 * s      // yaw 0 朝 -z
    const hit = this.world.raycast([x, pos[1] + 0.35, z], [0, -1, 0], 0.8); if (hit.mat !== 'snow' || !hit.n || hit.n[1] < 0.6) return
    const i = this.nf++ % FEET, y = pos[1] + 0.35 - hit.t; this.aF[0].array.set([x, y, z, Math.atan2(-c, -n) + rnd(-0.06, 0.06) - s * 0.1], i * 4); this.aF[1].array.set([hit.n[0], hit.n[1], hit.n[2], this.u.t.value], i * 4)
    for (const a of this.aF) a.needsUpdate = true; this.feet.geometry.instanceCount = Math.min(this.nf, FEET); return run
  }
  /* people：[{ id, at 嘴的位置, dir 朝向, run }]，只算近处的 */
  update(dt, cam, people, fx, amb, audio) {
    if (!this.on) return; const u = this.u, w = W.nsWind.value, t = (u.t.value += dt); u.px.value = 2 * Math.tan(cam.fov * Math.PI / 360) / innerHeight
    // 阵风：几个不同周期叠起来，平时小，偶尔一阵大的
    const g = Math.sin(t * 0.21) * 0.5 + Math.sin(t * 0.083 + 1.7) * 0.6 + Math.sin(t * 0.57 + 0.4) * 0.22; w.z = 0.30 + 0.70 * Math.min(1, Math.max(0, g * 0.8 + 0.25)); w.w += dt * (0.9 + 4.6 * w.z * w.z); if (w.z > 0.72 && this.gust <= 0.72) audio?.play('gust', { bus: 'amb', gain: 0.9, rate: rnd(0.9, 1.1) }); this.gust = w.z
    const a = amb; u.skyC.value.set(0.55, 0.68, 0.88).multiplyScalar(0.55 + 0.35 * Math.min(1, a))
    for (const p of people) { const k = this.puff[p.id] = (this.puff[p.id] ?? rnd(0.5, 3)) - dt * (p.run ? 1.7 : 1); if (k > 0) continue; this.puff[p.id] = rnd(2.4, 3.4); const L = 0.5 + 0.9 * p.amb; for (let i = 0; i < 3; i++) fx._add({ p: p.at.clone().addScaledVector(p.dir, 0.05 + i * 0.03), v: p.dir.clone().multiplyScalar(rnd(0.45, 0.8)).add(V(w.x * 0.25, 0.10, w.y * 0.25)).add(p.vel), drag: 2.2, g: -0.12, s: 0.022, grow: rnd(0.10, 0.17), c: [0.78 * L, 0.84 * L, 0.92 * L], a: p.own ? 0.014 : 0.15, life: rnd(0.8, 1.3), t: 0, r: rnd(0, 6.28), rv: rnd(-0.6, 0.6) }) }
    // 屋檐上松掉的一捧雪：先掉一小团，再洒下一道雪粉
    if ((this.sift -= dt * (0.4 + w.z)) < 0 && this.info.eaves?.length) {
      const c = cam.position, near = this.info.eaves.filter((e) => Math.hypot((e[0] + e[2]) / 2 - c.x, (e[1] + e[3]) / 2 - c.z) < 34); this.sift = rnd(2.5, 7); if (near.length) { const e = near[Math.random() * near.length | 0], k = Math.random(), L = 1.15; audio?.play('sift', { pos: [e[0] + (e[2] - e[0]) * k, e[4] - 3, e[1] + (e[3] - e[1]) * k], gain: 0.8, delay: 0.7 }); for (let i = 0; i < 9; i++) { const f = k + rnd(-0.5, 0.5) / Math.max(1, Math.hypot(e[2] - e[0], e[3] - e[1])); fx._add({ p: V(e[0] + (e[2] - e[0]) * f, e[4] - rnd(0, 0.2), e[1] + (e[3] - e[1]) * f), v: V(w.x * w.z * 1.2 + rnd(-0.1, 0.1), rnd(-0.6, 0), w.y * w.z * 1.2 + rnd(-0.1, 0.1)), drag: 1.1, g: rnd(2.2, 4.2), s: rnd(0.02, 0.05), grow: rnd(0.12, 0.32), c: [0.82 * L, 0.88 * L, 0.96 * L], a: rnd(0.14, 0.32), life: rnd(1.1, 1.9), t: 0, r: rnd(0, 6.28), rv: rnd(-0.5, 0.5) }) } }
    }
  }
}
