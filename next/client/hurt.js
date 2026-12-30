/* 自己受伤时的画面：镜头边缘沾上血、朝中弹的方向一晃。血量低时像快要昏过去的人那样，看得见的范围从四周往中间收，
 * 边上先褪色发虚再变黑，跟着心跳一紧一松，再挨一枪会猛地一黑。准星周围始终留出一块干净的画面，镜头只会侧倾，不会把准星推离目标。 */
import * as THREE from 'three'
import { opt } from './options.js'
import { clamp, damp, lerp } from '../core/math.js'

const rnd = (a, b) => a + Math.random() * (b - a)
const MAX = 26

export class Hurt {
  constructor(map) {
    this.x = this.vx = 0; this.low = 0; this.beatK = 0; this.flash = 0; this.surge = 0; this.drip = 0; this.was = 100; this.dir = new THREE.Vector2(); this.d = []; this.now = 0; this.i = 0
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera()
    const over = { transparent: true, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }
    // 四周的暗边与中弹那一侧的红光
    this.v = { dir: { value: this.dir }, flash: { value: 0 }, low: { value: 0 }, beat: { value: 0 }, surge: { value: 0 }, t: { value: 0 } }
    this.edge = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), new THREE.ShaderMaterial({ ...over, uniforms: this.v,
      vertexShader: 'varying vec2 q; void main(){ q = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 q; uniform vec2 dir; uniform float flash, low, beat, surge, t;
        void main(){ float w = atan(q.y, q.x), r = length(q * vec2(0.88, 0.96)) + (sin(w * 3.0 + t * 0.7) + sin(w * 5.0 - t * 0.45)) * 0.018 * low, side = 0.35 + 0.65 * smoothstep(-0.2, 1.0, dot(normalize(q + 1e-4), dir));
          float red = flash * side * smoothstep(0.62, 1.30, r) * 0.62, in0 = mix(1.10, 0.40, low) - low * (0.07 * beat + 0.16 * surge), dark = smoothstep(0.0, 0.12, low) * pow(smoothstep(in0, in0 + 0.80, r), 0.85) * 0.965;      // in0：从哪里开始变暗
          float a = 1.0 - (1.0 - red) * (1.0 - dark); if (a < 0.003) discard; gl_FragColor = vec4(vec3(0.36, 0.012, 0.010) * red * (1.0 - 0.6 * dark) + vec3(0.010, 0.003, 0.003) * dark * (1.0 - red), a); }` }))
    // 镜头上的血点：离眼睛很近，所以边缘是虚的，光能透过来一点
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3])
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); g.setAttribute('a', this.a); g.setAttribute('b', this.b)
    this.u = { map: { value: map }, wide: { value: 1 } }
    this.lens = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...over, uniforms: this.u,
      vertexShader: 'attribute vec4 a, b; uniform float wide; varying vec2 u; varying vec4 c; void main(){ u = position.xy * 0.5 + 0.5; c = b; float s = sin(b.x), k = cos(b.x); gl_Position = vec4(a.xy + mat2(k, s, -s, k) * (position.xy * vec2(1.0, a.w)) * a.z / vec2(wide, 1.0), 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D map; varying vec2 u; varying vec4 c;
        float at(vec2 q, float b){ float k = floor(c.y + 0.5); return texture2D(map, (vec2(mod(k, 4.0), floor(k * 0.25)) + clamp(vec2(q.x, 1.0 - q.y), 0.01, 0.99)) * 0.25, b).r; }
        void main(){ float b = c.w, soft = at(u, b), d = mix(at(u, b + 1.5), soft, 0.6), k = smoothstep(0.03, 0.30, d - (1.0 - c.z) * 0.30), t = smoothstep(0.18, 0.72, d); if (k * c.z < 0.004) discard;
          // 液滴像一片小透镜：边缘最暗，上沿一道天光，中间透出一点红
          vec2 s = vec2(at(u + vec2(0.012, 0.0), b + 0.7) - at(u - vec2(0.012, 0.0), b + 0.7), at(u + vec2(0.0, 0.012), b + 0.7) - at(u - vec2(0.0, 0.012), b + 0.7)); float lit = smoothstep(0.08, 0.5, dot(-s, vec2(-0.45, 0.9))), rim = smoothstep(0.05, 0.45, length(s));
          float o = k * c.z * mix(0.62, 0.93, t); gl_FragColor = vec4((mix(vec3(0.34, 0.014, 0.010), vec3(0.17, 0.004, 0.004), t) * (1.0 - 0.45 * rim) + vec3(0.42, 0.26, 0.24) * lit * 0.55) * o, o); }` }))
    for (const m of [this.edge, this.lens]) { m.frustumCulled = false; this.scene.add(m) }
    this.lens.renderOrder = 1; this.lens.visible = false
  }
  /* 中弹。side、front：子弹来自右边多少、前面多少；k：伤得多重（0 到 1） */
  hit(side, front, k, blood, dead = false) {
    this.dir.set(side, front).normalize(); this.flash = Math.min(1, this.flash + 0.45 + k * 0.5); this.vx += (Math.abs(side) > 0.2 ? Math.sign(side) : Math.random() < 0.5 ? -1 : 1) * lerp(0.35, 0.85, k)
    this.surge = Math.min(1, this.surge + 0.5 + k); if (!blood) return
    const add = (...a) => this._add(...a)
    // 从侧面来就沾在那一侧，从正面或背后来就分在两边；一两道甩过来的，再加零星几滴
    const sideOf = () => Math.abs(side) > 0.45 && Math.random() < 0.8 ? Math.sign(side) : Math.random() < 0.5 ? -1 : 1, n = Math.round(lerp(2, 5, k)) + (dead ? 4 : 0)
    for (let i = 0; i < (k > 0.45 || dead ? 2 : 1); i++) { const s = sideOf(), y = rnd(-0.75, 0.75); add(s * rnd(0.98, 1.1), y, rnd(0.42, 0.62) * lerp(0.8, 1.15, k), rnd(0.9, 1.3), Math.atan2(s, -y * 0.3) + rnd(-0.4, 0.4), 6 + (Math.random() * 6 | 0), rnd(1.4, 2.2) + k * 0.8, 0, 0.6) }
    for (let i = 0; i < n; i++) {
      const s = sideOf(), o = Math.random() < 0.72 ? [s * rnd(0.74, 1.0), rnd(-1, 1) * rnd(0.3, 1)] : [s * rnd(0.3, 0.9), Math.random() < 0.6 ? rnd(-1.0, -0.84) : rnd(0.86, 1.0)], big = i < 1 + k * 2
      add(o[0], o[1], big ? rnd(0.09, 0.19) : rnd(0.10, 0.22), rnd(0.9, 1.2), rnd(0, 6.28), big ? 12 : 13, rnd(1.6, 2.7) + k * 0.8, big ? rnd(0.008, 0.03) : 0, big ? 1.4 : 0.8)
    }
  }
  _add(x, y, z, sy, r, cell, life, run, blur) { this.d[this.i] = { x, y, s: z, sy, r, cell, t: 0, life, run, blur }; this.i = (this.i + 1) % MAX }
  /* 快撑不住时，血不断糊到视野边上：n 片 */
  _smear(n) { for (; n-- > 0;) { const s = Math.random() < 0.5 ? -1 : 1, side = Math.random() < 0.7, x = side ? s * rnd(0.88, 1.08) : rnd(-0.8, 0.8), y = side ? rnd(-0.95, 0.95) : s * rnd(0.92, 1.1); this._add(x, y, rnd(0.30, 0.56), rnd(0.9, 1.3), Math.atan2(x, -y) + rnd(-0.5, 0.5), 6 + (Math.random() * 6 | 0), rnd(4.5, 7), 0.004, 1.2) } }
  /* 护甲碎的那一下：镜头猛地一顿 */
  jolt() { this.vx += (Math.random() < 0.5 ? -1 : 1) * 0.7; this.surge = 1 }
  beat() { this.beatK = 1 }
  /* 镜头离开身体（阵亡）或重生时，血点很快退掉 */
  wipe(now) { this.was = 100; if (now) { this.d = []; this.lens.visible = false; this.i = 0; this.flash = this.low = this.surge = this.x = this.vx = this.beatK = 0 } else for (const o of this.d) o.life = Math.min(o.life, o.t + 0.3) }
  /* hp：0 到 100；返回镜头侧倾的弧度 */
  update(dt, hp, alive, time) {
    this.now += dt; const h = Math.min(dt, 0.033), want = alive ? clamp((50 - hp) / 38, 0, 1) ** 1.2 : 0
    this.low = damp(this.low, want, want > this.low ? 7 : 3.5, dt); this.beatK = damp(this.beatK, 0, 5.5, dt); this.flash = Math.max(0, this.flash - dt * 2.4)
    this.surge = damp(this.surge, 0, 2.2, dt); this.v.t.value = this.now % 1e3
    if (alive && opt.blood && opt.pain > 0) { if (hp <= 35 && this.was > 35) this._smear(4); if (hp <= 35 && (this.drip -= dt) < 0) { this.drip = lerp(1.6, 3.4, clamp(hp / 35, 0, 1)); this._smear(1) } } if (hp > 35 && this.was <= 35) for (const o of this.d) o.life = Math.min(o.life, o.t + 1.2); this.was = alive ? hp : 100
    this.vx += (-this.x * 190 - this.vx * 17) * h; this.x += this.vx * h
    let n = 0; for (const o of this.d) { o.t += dt; if (o.t >= o.life) continue; const u = o.t / o.life; this.a.setXYZW(n, o.x, o.y - o.run * o.t, o.s, o.sy); this.b.setXYZW(n++, o.r, o.cell, Math.min(1, (1 - u) * 2.2) * Math.min(1, o.t * 30 + 0.4), o.blur) }
    this.lens.geometry.instanceCount = n; this.lens.visible = n > 0; if (n) this.a.needsUpdate = this.b.needsUpdate = true
    return (this.x + Math.sin(time * 1.25) * 0.0075 * this.low * (alive ? 1 : 0)) * opt.pain
  }
  /* 给后期用：四周褪色和发虚的程度 */
  get dull() { return this.low * opt.pain }
  render(r, wide) {
    const v = this.v; v.flash.value = this.flash * opt.pain; v.low.value = this.low * opt.pain; v.beat.value = this.beatK; v.surge.value = this.surge; this.u.wide.value = wide
    this.edge.visible = v.flash.value > 0.01 || v.low.value > 0.01; if (this.edge.visible || this.lens.visible) r.render(this.scene, this.cam)
  }
}
