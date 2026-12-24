/* 第一人称武器：按枪切换模型与手型，弹簧驱动的后坐、惯性、步伐、开镜、换弹、切出与检视 */
import * as THREE from 'three'
import { LOOK } from './arsenal.js'
import { POSES, Rig, mixPose, supportPose } from './rig.js'
import { patch, probeUniform } from './shading.js'
import { rifleMaterial } from './character.js'
import { clamp, damp, lerp } from '../core/math.js'
import { WEAPONS } from '../core/weapons.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const ease = (t) => t * t * (3 - 2 * t)
const seg = (t, a, b) => ease(clamp((t - a) / (b - a), 0, 1))

class Spring {
  constructor(k, c) { this.k = k; this.c = c; this.x = 0; this.v = 0; this.to = 0 }
  step(dt) { for (let n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n, i = 0; i < n; i++) { this.v += ((this.to - this.x) * this.k - this.v * this.c) * h; this.x += this.v * h } return this.x }
}

const HIP = { p: V(0.116, -0.140, -0.375), r: new THREE.Euler(0.012, 0.035, -0.035) }

export class ViewModel {
  constructor(assets, q, scene) {
    this.probes = assets.probes; this.probe = probeUniform(); this.arsenal = assets.arsenal; this.q = q
    this.root = new THREE.Group(); scene.add(this.root)
    this.gun = new THREE.Group(); this.gun.matrixAutoUpdate = false; this.root.add(this.gun)
    this.arms = assets.arms.scene; this.arms.rotation.y = Math.PI
    this.arms.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.material = patch(o.material, 'probe', { taps: q.taps, probe: this.probe, spec: 1.5, solo: true }); o.material.metalness = 0; o.material.metalnessMap = null } })
    this.root.add(this.arms)
    this.rig = new Rig(this.arms)
    this.armsM = new THREE.Matrix4()
    this.kickZ = new Spring(420, 26); this.kickP = new Spring(330, 20); this.kickR = new Spring(260, 17); this.kickY = new Spring(260, 18)
    this.swayX = new Spring(150, 19); this.swayY = new Spring(150, 19); this.land = new Spring(170, 17); this.strafe = new Spring(90, 16)
    this.bob = 0; this.bobA = 0; this.inspect = 0; this.boltT = 1; this.flash = 0; this.cyc = 9; this.muzzleLocal = V(); this.models = {}
    this._flash()
    this._shells()
    this.equip('nx4')
  }
  /* 换上某把枪：高清版没下载完时先用第三人称的轻量版顶上 */
  equip(id) {
    const L = LOOK[id], hd = this.arsenal.get(id, 'fp'), key = id + (hd ? '' : '.tp')
    if (!hd) this.arsenal.load(id, 'fp').then(() => { if (this.id === id) this.equip(id) }).catch(() => {})
    let m = this.models[key]
    if (!m) {
      m = this.models[key] = { id, group: new THREE.Group(), parts: {} }
      for (const o of (hd || this.arsenal.get(id, 'tp')).children) {
        const c = o.clone(); c.frustumCulled = false
        c.material = o.name === 'rifle_glass' ? this._glass(L) : rifleMaterial(o.material, { taps: this.q.taps }, this.probe, true)
        // 压缩后的网格自带还原变换，活动部件要套一层空节点再移动
        const pivot = new THREE.Group(); pivot.add(c); m.parts[o.name.replace('rifle_', '')] = pivot; m.group.add(pivot)
      }
      this.gun.add(m.group)
    }
    for (const k in this.models) this.models[k].group.visible = this.models[k] === m
    if (this.id !== id) { this.cyc = 9; this.boltT = 1; this.inspect = 0; this.shellBack = 0; for (const k of ['kickZ', 'kickP', 'kickR', 'kickY']) this[k].x = this[k].v = 0 }
    this.id = id; this.m = m; this.parts = m.parts; this.L = L; this.w = WEAPONS[id]
    this.adsP = V(0, -L.sight, L.z); this.hipP = HIP.p.clone().add(V(...(L.hip || [0, 0, 0]))); this.support = supportPose(L); this.magAxis = L.mag ? V(...L.mag.axis).normalize() : null
    this.muzzleLocal.set(...L.muzzle); this.fl.position.copy(this.muzzleLocal); this.gun.add(this.fl)
  }
  /* 释放不在装备栏里的高清枪模，手机显存有限 */
  trim(keep) {
    for (const k in this.models) {
      const m = this.models[k]; if (keep.includes(m.id) || m === this.m) continue
      m.group.traverse((o) => { if (o.isMesh) { if (!k.endsWith('.tp')) for (const t of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) o.material[t]?.dispose(); o.material.dispose() } })
      this.gun.remove(m.group); delete this.models[k]; if (!k.endsWith('.tp')) this.arsenal.drop(m.id, 'fp')
    }
  }
  _glass(L) {
    const col = { value: new THREE.Color(...(L.reticle || [0.12, 1, 0.22])) }
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { col, mid: { value: L.sight } },
      vertexShader: 'varying vec3 p; varying vec3 r; varying vec3 u; varying vec3 f; varying vec3 l; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.0); p = m.xyz; l = position; r = normalize(mat3(modelViewMatrix) * vec3(1,0,0)); u = normalize(mat3(modelViewMatrix) * vec3(0,1,0)); f = normalize(mat3(modelViewMatrix) * vec3(0,0,-1)); gl_Position = projectionMatrix * m; }',
      fragmentShader: `varying vec3 p; varying vec3 r; varying vec3 u; varying vec3 f; varying vec3 l; uniform vec3 col; uniform float mid;
        #include <common>
        void main(){
          vec3 v = normalize(p); float z = max(dot(v, f), 1e-3); vec2 a = vec2(dot(v, r), dot(v, u)) / z; float d = length(a), w = fwidth(d);
          float dotm = 1.0 - smoothstep(0.0030, 0.0030 + w * 1.2, d);
          float ring = 1.0 - smoothstep(0.0011, 0.0011 + w * 1.2, abs(d - 0.0235)); ring *= smoothstep(0.35, 0.5, abs(fract(atan(a.y, a.x) / 1.5707963 + 0.5) - 0.5) + 0.12);
          float k = max(dotm, ring * 0.85);
          vec3 tint = mix(vec3(0.05, 0.10, 0.11), vec3(0.22, 0.12, 0.05), smoothstep(-0.02, 0.02, l.y - mid)) * 0.55;
          gl_FragColor = vec4(mix(tint, col * 4.0, k), max(0.10, min(1.0, k * 1.6)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  }
  _flash() {
    const c = document.createElement('canvas'); c.width = c.height = 256
    const g = c.getContext('2d'); g.translate(128, 128); g.globalCompositeOperation = 'lighter'
    const rnd = (a, b) => a + Math.random() * (b - a)
    for (let i = 0; i < 26; i++) {
      const a = i < 5 ? i * Math.PI * 2 / 5 + rnd(-0.12, 0.12) : rnd(0, 6.28), l = i < 5 ? rnd(80, 122) : rnd(30, 72), w = i < 5 ? 0.16 : 0.12
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, l); gr.addColorStop(0, 'rgba(255,235,190,.5)'); gr.addColorStop(0.35, 'rgba(255,170,80,.35)'); gr.addColorStop(1, 'rgba(255,90,20,0)')
      g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(Math.cos(a - w) * l * 0.6, Math.sin(a - w) * l * 0.6, Math.cos(a) * l, Math.sin(a) * l); g.quadraticCurveTo(Math.cos(a + w) * l * 0.6, Math.sin(a + w) * l * 0.6, 0, 0); g.fill()
    }
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 64); gr.addColorStop(0, 'rgba(255,250,235,1)'); gr.addColorStop(0.3, 'rgba(255,205,130,.55)'); gr.addColorStop(1, 'rgba(255,120,40,0)'); g.fillStyle = gr; g.fillRect(-128, -128, 256, 256)
    this.flashTex = new THREE.CanvasTexture(c); this.flashTex.colorSpace = THREE.SRGBColorSpace
    const m = new THREE.MeshBasicMaterial({ map: this.flashTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, color: new THREE.Color(9, 6.5, 4.5), side: THREE.DoubleSide })
    this.fl = new THREE.Group()
    const a = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), m)
    const b = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.11).rotateY(Math.PI / 2).translate(0, 0, -0.10), m), d = b.clone(); d.rotation.z = Math.PI / 2
    this.fl.add(a, b, d); this.fl.visible = false
  }
  _shells() {
    const brass = new THREE.CylinderGeometry(0.0048, 0.0052, 0.036, 10).rotateX(Math.PI / 2), hull = new THREE.CylinderGeometry(0.0098, 0.0098, 0.058, 12).rotateX(Math.PI / 2)
    const mat = (c, metalness, roughness) => patch(new THREE.MeshStandardMaterial({ color: new THREE.Color(...c), metalness, roughness }), 'probe', { taps: 1, probe: this.probe, spec: 1.8, solo: true })
    const mb = mat([0.75, 0.52, 0.22], 1, 0.3), mh = mat([0.42, 0.035, 0.025], 0, 0.45)
    const make = (g, m) => Array.from({ length: 6 }, () => { const s = new THREE.Mesh(g, m); s.visible = false; s.frustumCulled = false; s.userData = { v: V(), w: V(), t: 9 }; this.root.add(s); return s })
    this.brass = make(brass, mb); this.hulls = make(hull, mh); this.shells = [...this.brass, ...this.hulls]; this.si = 0
  }
  _eject() {
    if (!this.L.eject) return
    const r = (x) => (Math.random() - 0.5) * x, pool = this.L.hull ? this.hulls : this.brass, s = pool[this.si = (this.si + 1) % pool.length], u = s.userData, slow = this.L.cycle ? 0.7 : 1
    s.position.set(...this.L.eject).applyMatrix4(this.gun.matrix); s.quaternion.setFromRotationMatrix(this.gun.matrix); s.scale.setScalar(this.L.shell || 1)
    u.v.set((1.7 + r(0.5)) * slow, (1.35 + r(0.5)) * slow, 0.45 + r(0.5)); u.w.set(r(30), 14 + r(20), r(30)); u.t = 0; s.visible = true
  }
  fire() {
    const a = this.adsK || 0, r = (x) => (Math.random() - 0.5) * x, k = this.L.kick ** 0.62, sup = this.w.loud < 20
    this.kickZ.v += lerp(1.55, 0.95, a) * k; this.kickP.v += lerp(1.5, 0.42, a) * this.L.kick ** 0.9; this.kickR.v += r(lerp(2.4, 0.8, a) * k); this.kickY.v += r(lerp(1.0, 0.25, a) * k)
    this.flash = 0.042; this.fl.rotation.z = Math.random() * 6.28; this.fl.scale.setScalar((sup ? 0.32 : 0.75 + this.L.kick * 0.22) * lerp(1, 0.6, a) * (0.8 + Math.random() * 0.45)); this.boltT = 0; this.inspect = 0
    if (this.L.cycle) { this.cyc = 0; this.ejected = false } else this._eject()
  }
  onMagin(empty) { if (empty && !this.L.cycle) this.boltT = 0 }
  onShell() { this.shellBack = 1 }
  onReload() { this.shellBack = 0 }
  onLand(v) { this.land.v -= clamp(v, 2, 8) * 0.075 }
  startInspect() { if (!this.inspect) this.inspect = 0.001 }

  update(s, look, camera, dt, time) {
    if (s.gun !== this.id) this.equip(s.gun)
    const L = this.L, w = this.w
    this.root.position.copy(camera.position); this.root.quaternion.copy(camera.quaternion)
    this.probes.sample(s.pos[0], s.pos[2], this.probe.value)
    const a = this.adsK = ease(s.ads), free = 1 - a * 0.88
    const sp = Math.hypot(s.vel[0], s.vel[2]) / w.speed, side = (Math.cos(s.yaw) * s.vel[0] - Math.sin(s.yaw) * s.vel[2]) / w.speed
    this.bobA = damp(this.bobA, s.ground ? clamp(sp, 0, 1) : 0, 12, dt); this.bob += dt * lerp(5, 10.6, clamp(sp, 0, 1)) * (sp > 0.06 ? 1 : 0)
    this.swayX.to = clamp(-look.dx * 0.0011, -0.055, 0.055); this.swayY.to = clamp(look.dy * 0.0011, -0.05, 0.05); this.strafe.to = side
    for (const k of ['kickZ', 'kickP', 'kickR', 'kickY', 'swayX', 'swayY', 'land', 'strafe']) this[k].step(dt)
    const p = this.hipP.clone().lerp(this.adsP, a), e = [lerp(HIP.r.x, 0, a), lerp(HIP.r.y, 0, a), lerp(HIP.r.z, 0, a)]
    const b = this.bobA * free
    p.x += Math.cos(this.bob) * 0.0085 * b + this.strafe.x * -0.006 * free; p.y += -Math.abs(Math.sin(this.bob)) * 0.010 * b + Math.sin(time * 1.6) * 0.0014 * free + this.land.x * lerp(1, 0.5, a) - s.crouch * 0.008 * free
    p.z += this.kickZ.x * 0.95 + this.bobA * 0.012 * free
    e[0] += this.kickP.x * 0.75 + this.swayY.x * 0.9 * lerp(1, 0.35, a) + this.land.x * 1.2 + Math.sin(this.bob * 2) * 0.005 * b
    e[1] += this.kickY.x * 0.6 + this.swayX.x * lerp(1, 0.35, a) + Math.cos(this.bob) * 0.008 * b
    e[2] += this.kickR.x * 0.8 + this.swayX.x * 0.8 * free - this.strafe.x * 0.045 * free + s.crouch * -0.05 * free
    p.x += this.swayX.x * 0.10 * free; p.y += this.swayY.x * 0.08 * free

    // 切出
    const eq = 1 - seg(w.equip - s.equipT, 0, w.equip * 0.9); p.y -= eq * 0.2; e[0] -= eq * 0.7; e[2] += eq * 0.4
    // 换弹
    const pose = { r: POSES.grip, l: this.support }, P = this.parts; let mag = 0, magVisible = true
    if (s.reloadT > 0 && w.shell) {                                       // 逐发压弹
      const tot = this.shellBack ? w.shell.each : w.shell.start + w.shell.each, u = clamp((tot - s.reloadT - (this.shellBack ? 0 : w.shell.start)) / w.shell.each, 0, 1), up = this.tilt = damp(this.tilt || 0, 1, 11, dt)
      const push = seg(u, 0.55, 0.92), low = V(...L.shellAt), hold = { ...POSES.shell, p: low.clone().add(V(-0.012, -0.055 + push * 0.045, 0.10 - push * 0.045)).toArray() }
      const away = Math.sin(clamp(u / 0.6, 0, 1) * Math.PI); hold.p[1] -= away * 0.10; hold.p[2] += away * 0.05
      p.x -= up * 0.03; p.y += up * 0.055 + push * (1 - seg(u, 0.92, 1)) * 0.008; e[0] += up * 0.16; e[1] += up * 0.12; e[2] += up * -0.42
      pose.l = mixPose(this.support, hold, up)
    } else if (this.tilt > 0.01) { const up = this.tilt = damp(this.tilt, 0, 11, dt); p.x -= up * 0.03; p.y += up * 0.055; e[0] += up * 0.16; e[1] += up * 0.12; e[2] += up * -0.42; pose.l = mixPose(this.support, { ...POSES.shell, p: [L.shellAt[0], L.shellAt[1] - 0.03, L.shellAt[2] + 0.08] }, up) } else if (s.reloadT > 0 && L.mag) {
      // 所有弹匣枪共用一套节奏，再按各自的换弹时间伸缩
      const t0 = w.reload - s.reloadT, t = t0 < w.reloadCommit ? t0 * 1.65 / w.reloadCommit : 1.65 + (t0 - w.reloadCommit) * 0.7 / (w.reload - w.reloadCommit), cyl = L.mag.cyl
      const tilt = seg(t, 0, 0.28) * (1 - seg(t, 1.8, 2.25)), tug = Math.sin(seg(t, 0.38, 0.6) * Math.PI), tap = Math.sin(seg(t, 1.42, 1.72) * Math.PI), dump = cyl ? Math.sin(seg(t, 0.35, 0.95) * Math.PI) : 0
      p.x += tilt * -0.035; p.y += tilt * 0.075 - tug * 0.012 + tap * 0.014 + (L.pistol ? tilt * 0.02 : 0); p.z += tilt * 0.025
      e[0] += tilt * 0.30 + tap * 0.05 - tug * 0.03 + dump * 0.75; e[1] += tilt * 0.22; e[2] += (tilt * -0.30 + tug * 0.05 - tap * 0.07) * (cyl ? -0.6 : 1)
      const out = seg(t, 0.4, 0.78), back = cyl ? seg(t, 1.45, 1.6) : seg(t, 0.95, 1.5)
      mag = out * (1 - back) * L.mag.pull; magVisible = cyl || !(t > 0.8 && t < 0.93)
      const toMag = seg(t, 0.06, 0.36), toFore = seg(t, 1.72, 2.2), hold = { ...(cyl ? POSES.shell : POSES.mag), p: V(...L.mag.p).addScaledVector(this.magAxis, cyl ? mag * 0.6 : mag).toArray() }
      if (cyl) { const fetch = Math.sin(seg(t, 0.75, 1.35) * Math.PI); hold.p[1] -= fetch * 0.14; hold.p[2] += fetch * 0.05 }
      if (t > 1.5) hold.p[1] -= 0.03 * seg(t, 1.5, 1.6)
      pose.l = toFore > 0 ? mixPose(hold, this.support, toFore) : mixPose(this.support, hold, toMag)
    }
    if (P.mag && L.mag) { P.mag.position.copy(this.magAxis).multiplyScalar(mag); P.mag.visible = magVisible }
    // 泵动、杠杆、拉栓
    this.cyc += dt
    if (L.cycle) {
      const C = L.cycle, [t0, t1] = C.t, k = seg(this.cyc, t0, lerp(t0, t1, 0.45)) * (1 - seg(this.cyc, lerp(t0, t1, 0.55), t1)), part = P[C.part]
      if (part && this.cyc < t1 + 0.4 && k > 0.8 && !this.ejected) { this.ejected = true; this._eject() }
      if (!part) { /* 轻量版没有活动部件 */ } else if (C.kind === 'pump') { part.position.z = k * C.travel; pose.l = { ...pose.l, p: [pose.l.p[0], pose.l.p[1], pose.l.p[2] + k * C.travel] }; e[0] += k * 0.05; e[2] -= k * 0.05 } else if (C.kind === 'lever') {
        const c = V(...C.pivot), rx = k * 0.85, q = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), rx); part.quaternion.copy(q); part.position.copy(c).sub(c.clone().applyQuaternion(q))
        const h = V(...POSES.grip.p).sub(c).applyQuaternion(q).add(c), f = V(...POSES.grip.f).applyQuaternion(q); pose.r = { ...POSES.grip, p: h.toArray(), f: f.toArray(), n: V(...POSES.grip.n).applyQuaternion(q).toArray() }
        e[0] += k * 0.10; e[2] += k * 0.10; p.y -= k * 0.012
      } else {
        const go = seg(this.cyc, t0 - 0.24, t0) * (1 - seg(this.cyc, t1, t1 + 0.22)), knob = { ...POSES.knob, p: [POSES.knob.p[0], POSES.knob.p[1], POSES.knob.p[2] + k * C.travel] }
        part.position.z = k * C.travel; pose.r = go > 0 ? mixPose(POSES.grip, knob, go) : POSES.grip; e[2] += go * 0.14; e[0] += go * 0.04 + k * 0.03; p.x -= go * 0.01; p.y += go * 0.012; p.z -= go * 0.02
      }
    }
    // 检视
    if (this.inspect > 0) {
      this.inspect += dt; const t = this.inspect, i1 = seg(t, 0, 0.5) * (1 - seg(t, 1.5, 1.9)), i2 = seg(t, 1.6, 2.0) * (1 - seg(t, 3.0, 3.5))
      p.x += -0.07 * i1 - 0.05 * i2; p.y += 0.035 * i1 + 0.03 * i2; p.z += -0.02 * i1; e[0] += 0.30 * i1 + 0.25 * i2; e[1] += 0.55 * i1 - 0.62 * i2; e[2] += -0.55 * i1 + 0.62 * i2
      if (t > 3.5 || s.ads > 0 || s.reloadT > 0) this.inspect = 0
    }
    const M = this.gun.matrix.compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(e[0], e[1], e[2], 'YXZ')), V(1, 1, 1))
    this.gun.matrixWorldNeedsUpdate = true
    // 枪机、扳机
    this.boltT = Math.min(1, this.boltT + dt / 0.075)
    if (P.bolt && L.bolt) P.bolt.position.z = (L.pistol && s.mag === 0 && s.reloadT > w.reload - w.reloadCommit ? 1 : Math.sin(this.boltT * Math.PI)) * L.bolt
    // 手臂：肩膀固定在镜头后下方，双手 IK 跟枪
    const A = this.arms
    A.position.set(0.0, -1.60 - a * 0.02, 0.10 - a * 0.02); A.updateMatrix(); this.armsM.copy(A.matrix).invert().multiply(M)
    const R = this.rig; R.begin(null); for (const n of ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head']) R.setD(n, new THREE.Quaternion()); R.fk()
    R.hand('R', pose.r, this.armsM, V(-0.65, -1, -0.25)); R.hand('L', pose.l, this.armsM, V(0.55, -1, -0.1)); R.write()
    // 枪口焰、弹壳
    this.flash -= dt; this.fl.visible = this.flash > 0
    for (const o of this.shells) {
      const u = o.userData; if (!o.visible) continue
      u.t += dt; u.v.y -= 9 * dt; o.position.addScaledVector(u.v, dt)
      const w = u.w.length(); o.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(u.w.clone().divideScalar(w), w * dt)); if (u.t > 0.6) o.visible = false
    }
  }
  /* 枪口在世界镜头里的等效位置（两套视角不同，需要换算） */
  muzzle(camera, vcam, out) {
    out.copy(this.muzzleLocal).applyMatrix4(this.gun.matrix)
    const k = Math.tan(camera.fov * Math.PI / 360) / Math.tan(vcam.fov * Math.PI / 360)
    out.x *= k; out.y *= k
    return out.applyQuaternion(camera.quaternion).add(camera.position)
  }
}
