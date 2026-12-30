/* 第一人称武器：按枪切换模型与手型，弹簧驱动的后坐、惯性、步伐、开镜、换弹、切出与检视 */
import * as THREE from 'three'
import { LOOK } from './arsenal.js'
import { POSES, Rig, arcPose, mixPose, supportPose } from './rig.js'
import { FP, INSPECT, mix, sample, strike } from './blade.js'
import { opt } from './options.js'
import { refine } from './skin.js'
import { Inspect } from './inspect.js'
import { FIT } from './inspect-fit.js'
import { JOINT, cartridge, dismantle } from './joints.js'
import { boltPose } from './bolt.js'
import { Gait } from './gait.js'
import { Rotor, glowOf, hotBarrel } from './mg.js'
import { CODE, HANDS, defusing, gripTool, planting, screen, seg as cseg, toolAt, twist } from './c4.js'
import { cutters } from './props.js'
import { shareBones } from './perf.js'
import { patch, probeUniform } from './shading.js'
import { rifleMaterial } from './character.js'
import { shieldMaterial } from './shield.js'
import { clamp, damp, lerp } from '../core/math.js'
import { WEAPONS } from '../core/weapons.js'
import { RUN } from '../core/constants.js'
import { stride } from '../core/sim.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const ease = (t) => t * t * (3 - 2 * t)
const lin = (t, a, b) => clamp((t - a) / (b - a), 0, 1), seg = (t, a, b) => ease(lin(t, a, b))
const out3 = (x) => 1 - (1 - x) ** 3, back = (x) => { const y = x - 1; return 1 + 2.4 * y * y * y + 1.4 * y * y }      // 减速停下；略微冲过头再回来

class Spring {
  constructor(k, c) { this.k = k; this.c = c; this.x = 0; this.v = 0; this.to = 0 }
  step(dt) { for (let n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n, i = 0; i < n; i++) { this.v += ((this.to - this.x) * this.k - this.v * this.c) * h; this.x += this.v * h } return this.x }
}

/* 换弹时手在枪外侧绕行的弧度，以及摸新弹匣的位置（相对弹匣原位，在画面外） */
const OUT = [-0.085, -0.035, 0.02], RIGHT = [0.05, 0.02, 0.02], AWAY = [-0.15, -0.30, 0.17]
/* 手型跟着零件走：h 是零件在原位时量好的手型 */
const along = (h, q, at) => ({ ...h, p: V(...h.p).applyQuaternion(q).add(at).toArray(), f: V(...h.f).applyQuaternion(q).toArray(), n: V(...h.n).applyQuaternion(q).toArray() })
const REST = [0.06, 0.12, 0.10], ZERO3 = [0, 0, 0], ID = new THREE.Quaternion(), ZERO = new THREE.Vector3()
const HIP = { p: V(0.116, -0.140, -0.375), r: new THREE.Euler(0.012, 0.035, -0.035) }
/* 长枪平时端得更近、更靠右、和视线平行，画面里才有真枪的分量（位置照无畏契约的幻象量的）；瞄具高的枪再低一点，不挡视线。
 * 换弹和检视时退回 HIP：那些动作的取景和手的绕行都是按 HIP 量的 */
export const LONG = { p: V(0.157, -0.125, -0.316), r: new THREE.Euler(0.004, 0, -0.012) }

export class ViewModel {
  constructor(assets, q, scene) {
    this.probes = assets.probes; this.probe = probeUniform(); this.arsenal = assets.arsenal; this.q = q
    this.root = new THREE.Group(); scene.add(this.root)
    this.gun = new THREE.Group(); this.gun.matrixAutoUpdate = false; this.root.add(this.gun)
    this.arms = assets.arms.scene; this.arms.rotation.y = Math.PI
    this.arms.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; if (q.fine && o.isSkinnedMesh) o.geometry = refine(o.geometry, 0.75); o.material = patch(o.material, 'probe', { taps: q.taps, probe: this.probe, spec: 1.5, solo: q.post ? 2 : 1, body: q.post ? 'arms' : '' }); o.material.metalness = 0; o.material.metalnessMap = null } })
    this.root.add(this.arms); shareBones(this.arms)
    this.rig = new Rig(this.arms)
    this.armsM = new THREE.Matrix4()
    this.kickZ = new Spring(420, 26); this.kickP = new Spring(330, 20); this.kickR = new Spring(260, 17); this.kickY = new Spring(260, 18)
    this.swayX = new Spring(150, 19); this.swayY = new Spring(150, 19); this.land = new Spring(170, 17); this.strafe = new Spring(90, 16); this.air = new Spring(120, 15); this.duck = new Spring(130, 15)
    this.lo = this.up = this.sld = 0      // 奔跑放低、冲刺竖枪、滑铲侧倾的程度
    this.cues = []; this.run = 0; this.trig = 0; this.rt = 9; this.dt = 9; this.locked = false; this.sw = 0
    this.bob = 0; this.bobA = 0; this.inspect = 0; this.boltT = 1; this.flash = 0; this.cyc = 9; this.muzzleLocal = V(); this.models = {}
    this._flash()
    this._shells()
    this.insp = new Inspect(); this.rotor = new Rotor(); this.gait = new Gait(); this.glow = { value: 0 }; this.steam = 0
    this._smear()
    this.ghosts = []; this.magP = V(); this.magQ = new THREE.Quaternion()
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
        c.material = o.name === 'rifle_glass' ? this._glass(L) : rifleMaterial(o.material, this.q, this.probe, true)
        // 压缩后的网格自带还原变换，活动部件要套一层空节点再移动
        const pivot = new THREE.Group(); pivot.add(c); m.parts[o.name.replace('rifle_', '')] = pivot; m.group.add(pivot)
        if (L.hot && o.name !== 'rifle_glass') { o.updateMatrix(); hotBarrel(c.material, o, L.hot, this.glow) }
      }
      if (m.parts.drum && m.parts.mag) m.parts.mag.add(m.parts.drum)      // 弹鼓上会转的那一圈跟着弹匣一起抽出来
      if (hd) dismantle(id, m, this.steel, this.brassM)
      this.gun.add(m.group)
    }
    for (const k in this.models) this.models[k].group.visible = this.models[k] === m
    if (this.id !== id) { this.cyc = 9; this.boltT = 1; this.inspect = 0; this.insp.reset(); this.shellBack = this.tilt = 0; this.locked = false; this.dt = 0; this.rt = 9; for (const k of ['kickZ', 'kickP', 'kickR', 'kickY']) this[k].x = this[k].v = 0 }
    this.rotor.v = 0; this.id = id; this.m = m; this.parts = m.parts; this.L = L; this.w = WEAPONS[id]
    this.adsP = V(0, -L.sight, L.z); this.hipP = HIP.p.clone().add(V(...(L.hip || [0, 0, 0]))); this.long = L.pistol || L.knife || L.prop ? null : LONG.p.clone().add(V(0, -0.8 * Math.max(0, L.sight - 0.055), 0)).add(V(...(L.long || [0, 0, 0]))); this.near = this.long ? 1 : 0; this.support = { ...supportPose(L), ...FIT[id]?.sup }; this.grip = L.knife ? POSES.saber : { ...POSES.grip, ...L.grip, ...FIT[id]?.grip }; this.J = hd ? JOINT[id] || {} : {}; this.rack = L.rack || null; this.magAxis = L.mag ? V(...L.mag.axis).normalize() : null
    this.muzzleLocal.set(...L.muzzle); this.fl.position.copy(this.muzzleLocal); this.gun.add(this.fl)
  }
  /* 释放不在装备栏里的高清枪模，手机显存有限 */
  trim(keep) {
    for (const k in this.models) {
      const m = this.models[k]; if (keep.includes(m.id) || !WEAPONS[m.id].mag || m === this.m) continue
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
    const mat = (c, metalness, roughness) => patch(new THREE.MeshStandardMaterial({ color: new THREE.Color(...c), metalness, roughness }), 'probe', { taps: 1, probe: this.probe, spec: 1.8, solo: 1 })
    const mb = mat([0.75, 0.52, 0.22], 1, 0.3), mh = mat([0.42, 0.035, 0.025], 0, 0.45)
    const make = (g, m) => Array.from({ length: 6 }, () => { const s = new THREE.Mesh(g, m); s.visible = false; s.frustumCulled = false; s.userData = { v: V(), w: V(), t: 9 }; this.root.add(s); return s })
    this.brassM = mb; this.redM = mh; this.steel = mat([0.16, 0.165, 0.175], 0.95, 0.34); this.copper = mat([0.62, 0.27, 0.13], 1, 0.28); this.rounds = []
    this.brass = make(brass, mb); this.hulls = make(hull, mh); this.shells = [...this.brass, ...this.hulls]; this.si = 0
    this.held = [brass, hull].map((g, i) => { const m = new THREE.Mesh(g, i ? mh : mb), o = new THREE.Group(); if (i) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.0101, 0.0101, 0.013, 12).rotateX(Math.PI / 2).translate(0, 0, 0.0235), mb); c.frustumCulled = false; o.add(c) } m.frustumCulled = false; o.add(m); o.visible = false; this.gun.add(o); return o })      // 手里正要装进去的那一发
    this.loader = new THREE.Group(); { const k = mat([0.05, 0.05, 0.055], 0.6, 0.4), d = new THREE.CylinderGeometry(0.0165, 0.0165, 0.012, 20).rotateX(Math.PI / 2).translate(0, 0, 0.024), g = [new THREE.Mesh(d, k)]; for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(brass, mb); m.position.set(Math.cos(i * Math.PI / 3) * 0.0112, Math.sin(i * Math.PI / 3) * 0.0112, 0); g.push(m) } for (const m of g) m.frustumCulled = false; this.loader.add(...g); this.loader.visible = false; this.gun.add(this.loader) }
  }
  /* 检视时捏在手里的那一发，用到才做 */
  round(k) { return this.rounds[k] ||= (() => { const o = cartridge(k, this.brassM, this.copper, this.redM); this.gun.add(o); return o })() }
  _eject() {
    if (!this.L.eject) return
    const r = (x) => (Math.random() - 0.5) * x, pool = this.L.hull ? this.hulls : this.brass, s = pool[this.si = (this.si + 1) % pool.length], u = s.userData, slow = this.L.cycle ? 0.7 : 1
    s.position.set(...this.L.eject).applyMatrix4(this.gun.matrix); s.quaternion.setFromRotationMatrix(this.gun.matrix); s.scale.setScalar(this.L.shell || 1)
    u.v.set((1.7 + r(0.5)) * slow, (1.35 + r(0.5)) * slow, 0.45 + r(0.5)); u.w.set(r(30), 14 + r(20), r(30)); u.t = 0; s.visible = true
  }
  fire() {
    const a = this.adsK || 0, r = (x) => (Math.random() - 0.5) * x, k = this.L.kick ** 0.62, sup = this.w.loud < 20
    this.kickZ.v += lerp(1.55, 0.95, a) * k; this.kickP.v += lerp(1.5, 0.42, a) * this.L.kick ** 0.9; this.kickR.v += r(lerp(2.4, 0.8, a) * k); this.kickY.v += r(lerp(1.0, 0.25, a) * k)
    this.flash = 0.042; this.fl.rotation.z = Math.random() * 6.28; this.fl.scale.setScalar((sup ? 0.32 : 0.75 + this.L.kick * 0.22) * lerp(1, 0.6, a) * (0.8 + Math.random() * 0.45)); this.boltT = 0; this.inspect = 0; this.trig = 1
    if (this.L.cycle) { this.cyc = 0; this.ejected = false } else if (!this.L.brk) this._eject()
  }
  /* 逐发装填时把枪翻过来，装弹口朝着自己 */
  _present(p, e, k) { const v = this.L.load; p.x += v[0] * k; p.y += v[1] * k; p.z += v[2] * k; e[0] += v[3] * k; e[1] += v[4] * k; e[2] += v[5] * k }
  /* 复活后的无敌护膜：手和枪上也裹一层，自己看得见还剩多久 */
  shield(k) {
    if (!k && !this.film) return; const wrap = (root) => { const l = []; root.traverse((o) => { if (o.isMesh && !o.material.transparent) l.push(o) }); return l.map((o) => { const c = o.clone(false); if (o.isSkinnedMesh) c.skeleton = o.skeleton; c.material = this.film; c.renderOrder = 8; o.parent.add(c); return c }) }
    this.film ||= shieldMaterial(this.shieldU = { value: 0 }, { swell: 0.0016, attr: 'normal', thin: { value: 0.13 } }); this.shieldU.value = k; if (k) { this.armFilm ||= wrap(this.arms); this.m.film ||= wrap(this.m.group) }
    for (const o of [...(this.armFilm || []), ...(this.m.film || [])]) o.visible = k > 0
  }
  onShell() { this.shellBack = 1; this._jolt(0.10, 0.35, 0.5) }
  onReload(empty) { this.shellBack = 0; this.empty = empty; this.rt = 0 }
  /* 手碰到枪的那一下：给弹簧一个冲量，枪会真的晃一晃 */
  _jolt(z, p, r = 0, y = 0) { this.kickZ.v += z; this.kickP.v += p; this.kickR.v += r; this.kickY.v += y }
  /* 空弹匣脱手落下 */
  _drop() {
    if (!this.parts.mag) return
    const g = this.ghosts.length > 1 ? this.ghosts.shift() : new THREE.Group(); if (!g.parent) this.root.add(g); g.clear(); for (const c of this.parts.mag.children) g.add(c.clone())
    this.gun.matrix.decompose(g.position, g.quaternion, g.scale); g.userData = { v: this.magAxis.clone().multiplyScalar(1.3).applyQuaternion(g.quaternion), free: this.L.mag.gate / 1.3, w: V(1.5 + Math.random() * 2, Math.random() - 0.5, 2.5), t: 0 }; g.visible = true; this.ghosts.push(g)
  }
  /* 机枪：电机带动转管的一下反扭；过热停转 */
  onSpin() { this._jolt(0.05, 0.25, 1.5); this.inspect = 0 }
  onOverheat() { this._jolt(0.25, 1.1, -1.8); this.steam = 1.9; this.inspect = 0 }
  onCooled() { this._jolt(-0.10, -0.5, 0.6); this.steam = 0 }
  onJump() { this.land.v -= 0.22; this.kickP.v -= 0.35 }
  onSlide() { this.land.v -= 0.35; this.kickR.v -= 1.6; this.kickP.v += 0.5 }
  onLand(v) { this.land.v -= clamp(v, 2, 8) * 0.075 }
  startInspect() { if (!this.inspect && (this.L.knife || this.insp.start(this.id))) this.inspect = 0.001 }

  /* 选枪页的展示台：只画枪，跟着面板里那块空位走，可以拖着转 */
  show(id, rect, spin, cam, sun, light, dt) {
    if (this.id !== id) { this.equip(id); spin.pop = 0 }
    for (const o of this.rounds) if (o) o.visible = false
    this.arms.visible = this.fl.visible = this.held[0].visible = this.held[1].visible = this.loader.visible = this.smear.visible = false; for (const o of [...this.shells, ...this.ghosts]) o.visible = false
    for (const k in this.parts) { const p = this.parts[k]; p.position.set(0, 0, 0); p.quaternion.identity(); p.visible = true }
    if (!this.m.box) { this.gun.updateMatrixWorld(true); const inv = this.gun.matrixWorld.clone().invert(), b = new THREE.Box3(), q = new THREE.Box3(); this.m.group.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); b.union(q.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld.clone().premultiply(inv))) } }); this.m.box = b }
    if (!spin.drag) { spin.v = damp(spin.v, 0.0035, 2.5, dt); spin.yaw += spin.v * dt * 60; spin.pitch = damp(spin.pitch, 0, 1.2, dt) }
    spin.pop = Math.min(1, (spin.pop || 0) + dt * 2.6)
    // 机位放在地图上空，太阳从左上方照过来
    cam.fov = 26; cam.position.set(0, 60, 0); cam.rotation.set(0, Math.atan2(sun.x, sun.z) + 0.75, 0, 'YXZ'); cam.updateProjectionMatrix()
    this.probe.value.forEach((v, i) => v.copy(light[i]))
    const H = innerHeight, k = 2 * Math.tan(cam.fov * Math.PI / 360), D = 2.2, unit = k * D / H, size = this.m.box.getSize(V()), mid = this.m.box.getCenter(V()), long = Math.max(size.z, 0.42)
    const scale = Math.min(rect.width * unit * 0.92 / long, rect.height * unit * 0.8 / size.y) * (0.9 + 0.1 * out3(spin.pop)), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(spin.pitch + 0.10, Math.PI / 2 + 0.32 + spin.yaw, 0, 'XYZ'))
    const at = V((rect.left + rect.width / 2 - innerWidth / 2) * unit, (H / 2 - rect.top - rect.height / 2) * unit, -D).sub(mid.multiplyScalar(scale).applyQuaternion(q))
    this.root.position.copy(cam.position); this.root.quaternion.copy(cam.quaternion); this.root.scale.x = 1
    this.gun.matrix.compose(at, q, V(scale, scale, scale)); this.gun.matrixWorldNeedsUpdate = true
  }
  update(s, look, camera, dt, time) {
    this.arms.visible = true; this.root.scale.x = opt.side === 'left' ? -1 : 1
    // 换枪：先把旧枪压下去，再把新枪举上来
    if (s.gun !== this.id) { if (s.equipT > 0 && this.id && this.sw < 0.1) this.sw += dt; else { this.equip(s.gun); this.sw = 0 } } else this.sw = 0
    const L = this.L, w = this.w
    this.root.position.copy(camera.position); this.root.quaternion.copy(camera.quaternion)
    this.probes.sample(s.pos[0], s.pos[2], this.probe.value, s.pos[1])
    const a = this.adsK = ease(s.ads), free = 1 - a * 0.88
    const sp = Math.hypot(s.vel[0], s.vel[2]) / w.speed, side = (Math.cos(s.yaw) * s.vel[0] - Math.sin(s.yaw) * s.vel[2]) / w.speed
    this.bobA = damp(this.bobA, s.ground && !s.slide ? clamp(sp, 0, 1) : 0, 12, dt); const b0 = Math.floor(this.bob / Math.PI); this.bob += dt * sp * w.speed * Math.PI / stride(sp)          // 和脚步声同一个步幅
    if (Math.floor(this.bob / Math.PI) !== b0 && s.ground) { this.land.v -= 0.10 * clamp(sp, 0, 1) * free * opt.bob; this.kickR.v += (b0 & 1 ? 0.12 : -0.12) * free }
    this.run = damp(this.run, sp > 0.8 && !s.ads && s.reloadT <= 0 && s.equipT <= 0 && this.trig < 0.05 && !s.run && !s.slide ? 1 : 0, 7, dt); this.trig = Math.max(0, this.trig - dt * 1.4); this.air.to = s.ground ? 0 : clamp(-s.vel[1] * 0.010, -0.05, 0.05)
    this.swayX.to = clamp(-look.dx * 0.0011, -0.055, 0.055); this.swayY.to = clamp(look.dy * 0.0011, -0.05, 0.05); this.strafe.to = side; this.duck.to = s.crouch
    for (const k of ['kickZ', 'kickP', 'kickR', 'kickY', 'swayX', 'swayY', 'land', 'strafe', 'air', 'duck']) this[k].step(dt)
    this.smear.visible = false; if (L.knife) return this._blade(s, dt, time, a, camera)
    if (this.long) this.near = damp(this.near, s.reloadT > 0 || this.inspect > 0 || this.tilt > 0.05 ? 0 : 1, 7, dt); const nr = this.near, hr = (k) => lerp(lerp(HIP.r[k], LONG.r[k], nr), 0, a)
    const p = this.hipP.clone().lerp(this.long || this.hipP, nr).lerp(this.adsP, a), e = [hr('x'), hr('y'), hr('z')]
    p.x += opt.gunX * 0.01 * (1 - a); p.y += opt.gunY * 0.01 * (1 - a); p.z += opt.gunZ * 0.01 * (1 - a)      // 玩家自定的持枪位置，开镜时回到正中
    const b = this.bobA * free * opt.bob
    p.x += Math.cos(this.bob) * 0.0085 * b + this.strafe.x * -0.006 * free; p.y += -Math.abs(Math.sin(this.bob)) * 0.010 * b + Math.sin(time * 1.6) * 0.0014 * free + this.land.x * lerp(1, 0.5, a) - s.crouch * 0.008 * free
    p.z += this.kickZ.x * 0.95 + this.bobA * 0.012 * free
    e[0] += this.kickP.x * 0.75 + this.swayY.x * 0.9 * lerp(1, 0.35, a) + this.land.x * 1.2 + Math.sin(this.bob * 2) * 0.005 * b
    e[1] += this.kickY.x * 0.6 + this.swayX.x * lerp(1, 0.35, a) + Math.cos(this.bob) * 0.008 * b
    e[2] += this.kickR.x * 0.8 + this.swayX.x * 0.8 * free - this.strafe.x * 0.045 * free + s.crouch * -0.05 * free
    const rn = this.run * (L.pistol ? 0.5 : 1); p.y += this.air.x * free - rn * 0.012; p.x -= rn * 0.012; e[0] += this.air.x * 1.4 * free - rn * 0.055; e[1] += rn * 0.10; e[2] += rn * 0.07
    p.x += this.swayX.x * 0.10 * free; p.y += this.swayY.x * 0.08 * free
    // 机枪转起来以后整把枪细细地抖，转得越快越密；过热时枪口垂下来，等它凉
    if (L.whirl) { const v = this.rotor.v * lerp(1, 0.45, a), j = (Math.sin(time * 211) + Math.sin(time * 157 + 1)) * 0.5, i = (Math.sin(time * 183 + 2) + Math.sin(time * 241)) * 0.5; p.x += j * 0.0007 * v; p.y += i * 0.0008 * v; e[2] += j * 0.0045 * v; e[0] += i * 0.0025 * v; this.hang = damp(this.hang || 0, s.over > 0.25 ? 1 : 0, 6, dt); e[0] -= this.hang * 0.09 * free; p.y -= this.hang * 0.016 * free; e[2] += this.hang * 0.10 * free }

    // 奔跑：枪斜抱在胸前；冲刺：右手把枪竖起来，左手空出来摆臂；滑铲：枪身侧倾，人往后仰。low 由规则推进，枪抬起来的那一刻正好能开火
    const low = s.climb ? 0 : s.low || 0, far = 1 - Math.exp(-dt * 26); this.lo += (ease(clamp(low, 0, 1)) - this.lo) * far; this.up += (ease(clamp(low - 1, 0, 1)) - this.up) * far; this.sld = damp(this.sld, s.slide ? 1 : 0, s.slide ? 14 : 8, dt)
    const ru = this.lo * (1 - this.up), da = this.up, ph = this.bob, B = this.bobA * (0.4 + 0.6 * opt.bob), rl = s.reloadT > 0 ? 0.35 : 1
    { const g = this.gait.step(w.cls, dt, ru * rl, da * rl, ph, this.bobA * (0.35 + 0.65 * opt.bob), (s.dash ?? RUN.dashT) / RUN.dashT, s.run || 0); p.x += g[0] * free; p.y += g[1] * free; p.z += g[2] * free; e[0] += g[3] * free; e[1] += g[4] * free; e[2] += g[5] * free }      // 见 gait.js
    if (this.sld > 0.002) { const k = this.sld * free, j = (Math.sin(time * 71) + Math.sin(time * 97 + 1)) * 0.5; p.x -= k * 0.022; p.y += k * (0.012 + j * 0.0011); p.z += k * 0.02; e[0] += k * (0.05 + j * 0.004); e[1] += k * 0.05; e[2] += k * -0.24 }
    { const d = this.duck.x - s.crouch, v = this.duck.v; p.y += (d * 0.05 - clamp(v, -6, 6) * 0.0022) * free; e[0] += clamp(v, -6, 6) * 0.006 * free }

    // 举枪：从右下方甩上来，略微冲过头再稳住；左手晚一拍搭上护木，手枪拉一下套筒，霰弹枪泵一下
    const T = w.equip, u = s.equipT > 0 && !this.sw ? clamp((T - s.equipT - 0.08) / (T - 0.08), 0, 1) : 1, du = this.dt; this.dt = u
    const eq = this.sw ? seg(this.sw, 0, 0.1) : 1 - back(lin(u, 0, 0.62)), hit = (k) => du < k && u >= k
    p.y -= eq * 0.23; p.x += eq * 0.05; p.z += eq * 0.03; e[0] -= eq * 0.75; e[1] -= eq * 0.25; e[2] += eq * (this.sw ? -0.3 : 0.55)
    if (hit(0.42) && L.cycle && L.cycle.kind !== 'bolt' && s.mag > 0) { this.cyc = w.work[0]; this.ejected = true; this.cues.push('pump') }
    if (hit(0.6)) { this._jolt(0.08, 0.3, 0.6); this.cues.push('tap') }
    this.slug = this.six = null
    const GR = this.grip, pose = { r: GR, l: this.support }, P = this.parts, FT = FIT[this.id] || {}, way = (k, d) => FT['load>' + k] || d; let mag = 0, magVisible = true, rack = 0; this.magP.set(0, 0, 0); this.magQ.identity()
    if (s.reloadT > 0 && w.shell) {                                       // 逐发压弹
      const tot = this.shellBack ? w.shell.each : w.shell.start + w.shell.each, u = clamp((tot - s.reloadT - (this.shellBack ? 0 : w.shell.start)) / w.shell.each, 0, 1), up = this.tilt = damp(this.tilt || 0, 1, 11, dt)
      // 枪身翻过来露出装弹口：手从下面摸一发，对准，用拇指推进弹仓
      const push = seg(u, 0.58, 0.88), done = seg(u, 0.90, 1), at = V(...L.shellAt), reach = 1 - seg(u, 0.10, 0.56) + done * 0.55, bump = push * (1 - seg(u, 0.88, 1))
      const hold = this._load(at.clone().add(V(-0.012 - reach * 0.05, -0.066 - reach * 0.17 + push * 0.016, 0.098 + reach * 0.07 - push * 0.045)), FT)
      hold.thumb = [0.55 + push * 0.25, 0.45, 0.3, 0.2 - push * 0.1]
      this._present(p, e, up); p.y += bump * 0.010; e[0] += bump * 0.035; e[2] += bump * 0.03
      this.slug = u < 0.90 ? at.clone().add(V(-reach * 0.05, -0.014 - reach * 0.17 + push * 0.020, 0.012 + reach * 0.07 - push * 0.072)) : null
      pose.l = mixPose(this.support, hold, up)
    } else if (this.tilt > 0.01) { const up = this.tilt = damp(this.tilt, 0, 11, dt); this._present(p, e, up); pose.l = mixPose(this.support, { ...POSES.shell, p: [L.shellAt[0], L.shellAt[1] - 0.03, L.shellAt[2] + 0.08] }, up) } else if (s.reloadT > 0 && L.mag) {
      // 所有弹匣枪共用一套节奏，再按各自的换弹时间伸缩：1.65 是弹匣到位的时刻
      const t0 = w.reload - s.reloadT, t = t0 < w.reloadCommit ? t0 * 1.65 / w.reloadCommit : 1.65 + (t0 - w.reloadCommit) * 0.7 / (w.reload - w.reloadCommit), was = this.rt, at = (k) => was < k && t >= k, E = this.empty, R = this.rack; this.rt = t
      if (L.brk) {
        /* 双管：拨开闩，枪管折下去，空壳弹出来，摸两发新的推进膛里，再把枪管抬上去合拢 */
        const tilt = seg(t, 0, 0.26) * (1 - seg(t, 1.72, 2.2)), open = back(lin(t, 0.26, 0.44)) * (1 - lin(t, 1.48, 1.62) ** 2), a = -L.brk.open * open, pv = V(...L.brk.pivot), q = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), a), turn = (v) => v.sub(pv).applyQuaternion(q).add(pv)
        p.x += tilt * -0.02; p.y += tilt * 0.035; p.z += tilt * -0.09; e[0] += tilt * 0.30 + open * 0.10; e[1] += tilt * 0.12; e[2] += tilt * -0.10
        this.brkQ = q; this.brkP = pv.clone().sub(pv.clone().applyQuaternion(q)); this.brk = open
        const fore = { ...this.support, p: turn(V(...this.support.p)).toArray(), f: V(...this.support.f).applyQuaternion(q).toArray(), n: V(...this.support.n).applyQuaternion(q).toArray() }
        // 两发弹和手一起动：先沿枪管方向对准膛口，再推进去
        const out = V(0, 0, 1).applyQuaternion(q), come = out3(lin(t, 0.86, 1.18)), push = lin(t, 1.24, 1.38) ** 2, sh = out.clone().multiplyScalar((L.mag.gate + 0.012) * (1 - push)).add(V(-0.12, -0.26, 0.12).multiplyScalar(1 - come))
        const feed = { ...POSES.feed, p: turn(V(-0.125, 0.030, 0.118)).add(sh).toArray(), f: [0.84, -0.10, -0.54], n: [0.12, -0.98, 0.10] }      // 手从左侧伸过来，小臂不挡住膛口
        magVisible = t < 0.40 || t > 0.86; this.magQ.copy(q); this.magP.copy(this.brkP).add(t > 0.86 ? sh : V())
        pose.l = t < 0.46 ? fore : t < 0.98 ? arcPose(fore, feed, seg(t, 0.46, 0.94), OUT) : t < 1.38 ? feed : arcPose(feed, fore, seg(t, 1.38, 1.50), [-0.05, -0.04, 0.02])
        if (at(0.28)) { this.cues.push('magout'); this._jolt(0.02, -0.9, 0.5) } if (at(0.40)) { this._eject(); this._eject(); this._jolt(0.03, 0.4, -0.4) } if (at(1.36)) { this.cues.push('shell'); this._jolt(0.05, 0.4, 0.2) } if (at(1.61)) { this.cues.push('magin'); this._jolt(-0.1, 1.3, -0.5) }
      } else if (L.mag.cyl) {
        const tilt = seg(t, 0, 0.28) * (1 - seg(t, 1.8, 2.25)), tap = Math.sin(seg(t, 1.42, 1.72) * Math.PI), dump = Math.sin(seg(t, 0.35, 0.95) * Math.PI)
        p.x += tilt * -0.035; p.y += tilt * 0.095 + tap * 0.014; p.z += tilt * 0.025; e[0] += tilt * 0.30 + tap * 0.05 + dump * 0.75; e[1] += tilt * 0.22; e[2] += (tilt * -0.30 - tap * 0.07) * -0.6
        const sw = seg(t, 0.34, 0.5) * (1 - seg(t, 1.5, 1.62)), cr = this.J.crane, piv = cr && V(...cr.at, 0); if (cr) { this.magQ.setFromAxisAngle(V(0, 0, 1), cr.swing * Math.PI / 180 * sw); this.magP.copy(piv).sub(piv.clone().applyQuaternion(this.magQ)) } else mag = sw * L.mag.pull
        // 左手始终在枪的左下方：从下面托住弹巢往外推，按退壳杆倒掉空壳，摸出快速装弹器从后面一次压进六发，再从左边合上
        const cy = cr ? V(...cr.axis, L.mag.p[2]).applyQuaternion(this.magQ).add(this.magP) : V(...L.mag.p).addScaledVector(this.magAxis, mag), down = 1 - seg(t, 1.02, 1.36), ld = cy.clone().add(V(-down * 0.10, -down * 0.27, 0.058 + down * 0.06 - seg(t, 1.36, 1.46) * 0.030))
        const full = cr && new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), cr.swing * Math.PI / 180), qo = cr && this.magQ.clone().multiply(full.clone().invert()), open = cr && FT['l:cyl'] ? along({ ...POSES.mag, ...FT['l:cyl'] }, qo, piv.clone().sub(piv.clone().applyQuaternion(qo))) : { ...POSES.mag, p: cy.clone().add(V(-0.042, -0.088 - dump * 0.012, 0.072)).toArray(), f: [0.30, 0.48, -0.82], n: [0.74, 0.58, 0.34] }, feed = this._load(ld.clone().add(V(-0.018, -0.072, 0.088)), FT)
        const hold = t < 0.98 ? arcPose(open, feed, seg(t, 0.70, 0.98), way('feed', [-0.03, -0.05, 0.02])) : t > 1.48 ? arcPose(feed, open, seg(t, 1.48, 1.62), way('shut', [-0.03, -0.02, 0.01])) : feed
        this.six = t > 0.98 && t < 1.47 ? ld : null
        if (at(0.36)) { this.cues.push('magout'); this._jolt(0, 0.4, -1.2) } if (at(1.44)) { this.cues.push('shell'); this._jolt(0.05, 0.4, 0) } if (at(1.58)) { this.cues.push('magin'); this._jolt(0.1, 0.7, 2.2) }
        const toFore = seg(t, 1.66, 2.1); pose.l = toFore > 0 ? arcPose(hold, this.support, toFore, way('fore', ZERO3)) : arcPose(this.support, hold, seg(t, 0.06, 0.36), way('mag', ZERO3))
      } else {
        const tilt = seg(t, 0, 0.27) * (1 - seg(t, E ? 2.02 : 1.76, E ? 2.35 : 2.2)), tug = Math.sin(lin(t, 0.36, 0.52) * Math.PI), look = seg(t, 0.45, 0.8) * (1 - seg(t, 1.42, 1.72)), pi = L.pistol ? 1 : 0
        p.x += tilt * -0.035 - look * 0.008; p.y += tilt * (0.075 + pi * 0.03) - tug * 0.010 + look * 0.046; p.z += tilt * 0.025
        e[0] += tilt * 0.28 - tug * 0.03 + look * 0.09; e[1] += tilt * 0.20 + look * 0.05; e[2] += tilt * -0.28 + tug * 0.05 - look * 0.10
        if (L.view) { const v = L.view, k = tilt * (1 - seg(t, 1.7, 2.0)); p.x += v[0] * k; p.y += v[1] * k; p.z += v[2] * k; e[0] += v[3] * k; e[1] += v[4] * k; e[2] += v[5] * k }      // 弹匣在枪托里的枪要抬得更高，才看得到装填
        /* 弹匣和手是一个整体：先顺着弹匣井直着抽出 gate 这么远，完全离开枪身后才允许倾斜、平移；
         * 装入时反过来，先在井口下方摆正，再直着推进去。 */
        const gate = L.mag.gate, c = V(...L.mag.p), low = V(...AWAY), stage = this.magAxis.clone().multiplyScalar(gate + 0.014), shift = V(), rot = V()
        if (at(0.44)) { this.cues.push('magout'); this._jolt(0.03, -0.5, E ? 1.4 : 0.6); if (E) this._drop() }
        const slap = Math.sin(lin(t, 1.52, 1.66) * Math.PI), wind = t > 1.46 ? 0.028 * lin(t, 1.46, 1.54) * (1 - lin(t, 1.58, 1.62)) : 0
        if (t < 0.44) shift.copy(this.magAxis).multiplyScalar(tug * 0.004)
        else if (t < 0.84) { const out = seg(t, 0.44, 0.56), go = lin(t, 0.55, 0.82) ** 2; shift.copy(stage).multiplyScalar(out).lerp(low, go); rot.set(0.45 * go, 0, -0.5 * go) }
        else { const come = out3(lin(t, 0.86, 1.26)), k = 1 - seg(t, 0.90, 1.20); shift.copy(low).lerp(stage, come).multiplyScalar(1 - lin(t, 1.33, 1.45) ** 2); rot.set(0.45 * k, 0, -0.5 * k) }
        if (L.mag.over && t > 0.44) { const k = t < 0.84 ? lin(t, 0.55, 0.82) ** 2 : 1 - out3(lin(t, 0.86, 1.26)); shift.x -= Math.sin(Math.min(1, k * 1.15) * Math.PI) * 0.13 }      // 弹匣在枪顶上：从左侧绕过枪身，不从中间穿过去
        magVisible = !(E && t > 0.44 && t < 0.84) && !(t > 0.82 && t < 0.86)
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot.x, 0, rot.z)); this.magQ.copy(q); this.magP.copy(c).add(shift).sub(c.clone().applyQuaternion(q))
        if (at(1.38)) this.cues.push('magin'); if (at(1.45)) this._jolt(0.10, 0.9, 0.7, 0.3); if (at(1.62)) { this.cues.push('tap'); this._jolt(0.05, 0.6, -0.4) }
        const hold = { ...POSES.mag, p: c.toArray(), ...(L.mag.f ? { f: L.mag.f, n: L.mag.n } : {}), ...FT['l:mag'] }, at0 = (sh) => along(hold, q, sh.clone().add(c).sub(c.clone().applyQuaternion(q)).addScaledVector(this.magAxis, (FT['l:mag'] ? 0 : slap * -0.012) + wind)), held = at0(shift)
        const grab = E ? arcPose(this.support, at0(low), seg(t, 0.08, 0.78), way('away', OUT)) : arcPose(this.support, held, seg(t, 0.05, 0.32), way('mag', OUT))      // 打空时弹匣自己掉，手直接去摸新的
        if (t < 0.84) pose.l = grab
        else if (E && R && t > 1.66) {                                  // 空仓：再拉一下拉机柄（手枪按空仓释放）
          const reach = seg(t, 1.66, 1.88), pull = out3(lin(t, 1.88, 1.98)) * (1 - lin(t, 2.00, 2.03)), home = seg(t, 2.02, 2.35); rack = pull * R.travel
          if (R.right) {                                                // 拉机柄在右侧：右手松开握把去拉，左手回护木
            const h = along({ ...POSES.hook, p: R.at, ...(FT['r:bolt'] || FT['r:rack']) }, ID, V(0, 0, pull * R.travel)); pose.l = arcPose(held, this.support, seg(t, 1.66, 2.02), way('fore', OUT)); pose.r = home > 0 ? arcPose(h, GR, home, way('grip', RIGHT)) : arcPose(GR, h, reach, way('bolt', RIGHT))
          } else {
            const hit = FT['l:slap'], h = R.travel ? along({ ...POSES.rack, p: R.at, ...FT['l:lrack'] }, ID, V(0, 0, pull * R.travel + 0.02 * lin(t, 2, 2.05))) : along({ ...POSES.mag, p: R.at, ...hit }, ID, V(-0.03 * (1 - lin(t, 1.93, 2.0)), 0, 0)); pose.l = home > 0 ? arcPose(h, this.support, home, way('home', OUT)) : arcPose(held, h, reach, way('rack', OUT))
          }
          e[2] += (R.right ? 0.10 : 0.16) * reach * (1 - home); p.y += 0.012 * reach * (1 - home)
          if (at(R.travel ? 1.88 : 1.98)) { this.cues.push('bolt'); this._jolt(0.12, 0.4, 0.3) } if (at(2.02)) { this.locked = false; this._jolt(-0.35, -0.9, 0.5) }
        } else {
          const toFore = seg(t, 1.70, 2.12); pose.l = toFore > 0 ? arcPose(held, this.support, toFore, way('fore', OUT)) : held
          if (this.locked && at(1.82)) { this.locked = false; this.cues.push('slide1'); this._jolt(-0.3, -0.8, 0.3) } if (at(2.0)) this._jolt(0.04, 0.25, 0.4)
        }
      }
    }
    // 换弹时肘和肩让开枪托、弹匣
    if (s.reloadT > 0 && FT['load:arm']) { const T = w.shell ? 1 : w.reload, k = w.shell ? this.tilt || 0 : seg(T - s.reloadT, 0, 0.3) * seg(s.reloadT, 0, 0.3), [lp, ls, rp, rs] = FT['load:arm']; for (const [h, a, b] of [['l', lp, ls], ['r', rp, rs]]) pose[h] = { ...pose[h], pole: lerp(pose[h].pole || 0, a, k), shrug: lerp(pose[h].shrug || 0, b, k) } }
    // 举枪时左手的动作
    if (u < 1 && !this.sw) {
      const far = { ...this.support, p: [this.support.p[0] - 0.10, this.support.p[1] - 0.26, this.support.p[2] + 0.14] }
      pose.l = mixPose(far, this.support, out3(lin(u, 0.25, 0.7)))
    }
    // 蹲下装包：把炸弹转过来露出键盘，按完密码放到地上
    this.set = damp(this.set || 0, s.use?.k === 'plant' ? 1 : 0, s.use ? 9 : 6, dt); if (this.set > 0.002 && L.both) this._plant(s, p, e, pose)
    // 攀爬：枪收到右下方，左手撑住边沿，把身体按上去
    let vault = 0; if (s.climb) { const c = s.climb, k = Math.min(1, c.t / c.T); this.clb = { ...c, k }; vault = seg(k, 0, 0.16) * (1 - seg(k, 0.80, 1)) } else if (this.clb) { this.clb = null; this.land.v -= 0.12 }
    this.vlt = damp(this.vlt || 0, s.climb ? 1 : 0, s.climb ? 20 : 11, dt); if (this.vlt > 0.002) { const k = this.vlt, u = this.clb ? Math.sin(this.clb.k * Math.PI) : 0; p.x += k * 0.045; p.y += k * -0.075 - u * 0.02; p.z += k * 0.05; e[0] += k * -0.40; e[1] += k * 0.42; e[2] += k * 0.35 + u * 0.12 }
    this.loader.visible = !!this.six; if (this.six) this.loader.position.copy(this.six)
    this.held.forEach((o, i) => { o.visible = !!this.slug && !!L.hull === !!i; if (o.visible) { o.position.copy(this.slug); o.scale.setScalar(L.hull ? 1 : 1.35) } })
    if (L.brk) { const on = this.brk > 0.001; if (P.charge) { P.charge.quaternion.copy(on ? this.brkQ : ID); P.charge.position.copy(on ? this.brkP : ZERO) } if (s.reloadT <= 0) this.brk = 0 }
    if (P.mag && L.mag) { P.mag.position.copy(this.magAxis).multiplyScalar(mag).add(this.magP); P.mag.quaternion.copy(this.magQ); P.mag.visible = magVisible }
    // 泵动、杠杆、拉栓
    this.cyc += dt
    if (L.cycle) {
      const C = L.cycle, [t0, t1] = w.work, part = P[C.part], bolt = C.kind === 'bolt', k = bolt ? 0 : seg(this.cyc, t0, lerp(t0, t1, 0.45)) * (1 - seg(this.cyc, lerp(t0, t1, 0.55), t1))
      if (part && this.cyc < t1 + 0.4 && !this.ejected && (bolt ? this.cyc > lerp(t0, t1, 0.40) : k > 0.8)) { this.ejected = true; this._eject() }
      if (!part) { /* 轻量版没有活动部件 */ } else if (C.kind === 'pump') { part.position.z = k * C.travel; pose.l = { ...pose.l, p: [pose.l.p[0], pose.l.p[1], pose.l.p[2] + k * C.travel] }; e[0] += k * 0.05; e[2] -= k * 0.05 } else if (C.kind === 'lever') {
        const c = V(...C.pivot), rx = k * 0.85, q = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), rx); part.quaternion.copy(q); part.position.copy(c).sub(c.clone().applyQuaternion(q))
        const h = V(...GR.p).sub(c).applyQuaternion(q).add(c), f = V(...GR.f).applyQuaternion(q); pose.r = { ...GR, p: h.toArray(), f: f.toArray(), n: V(...GR.n).applyQuaternion(q).toArray() }
        const go = seg(this.cyc, t0 - 0.08, t0 + 0.08) * (1 - seg(this.cyc, t1 - 0.04, t1 + 0.16)); e[0] += k * 0.12 + go * 0.10; e[1] += go * 0.10; e[2] += k * 0.08 + go * 0.20; p.x -= go * 0.02; p.y += go * 0.03 - k * 0.014; p.z -= go * 0.01
      } else {
        // 栓动枪：枪往左翻过来露出枪机，右手松开握把去抬柄、拉、推、压；每一下枪身都跟着受力
        const u = clamp((this.cyc - t0) / (t1 - t0), 0, 1), was = clamp((this.cyc - dt - t0) / (t1 - t0), 0, 1), at = (x) => was < x && u >= x, B = boltPose(this.id, L, u)
        const go = seg(this.cyc, t0 - 0.17, t0) * (1 - seg(this.cyc, t1, t1 + 0.20)), cant = seg(this.cyc, t0 - 0.20, t0 + 0.06) * (1 - seg(this.cyc, t1 - 0.06, t1 + 0.26)), [x, y, z, rx, ry, rz] = C.show, tug = B.z / C.travel
        part.quaternion.copy(B.turn); part.position.copy(B.c).sub(B.c.clone().applyQuaternion(B.turn)); part.position.z += B.z
        if (go > 0) pose.r = arcPose(GR, B.hand, go, RIGHT)
        p.x += cant * x; p.y += cant * y; p.z += cant * z + tug * 0.012; e[0] += cant * rx + tug * 0.035; e[1] += cant * ry - tug * 0.02; e[2] += cant * rz + B.lift * 0.05
        if (this.cyc < t1 + 0.1) { if (at(0.05)) { this.cues.push('lift'); this._jolt(0, 0.12, 0.7) } if (at(0.40)) { this.cues.push('rack'); this._jolt(0.26, 0.5, 0.2) } if (at(0.80)) { this.cues.push('home'); this._jolt(-0.30, -0.6, -0.3) } if (at(0.97)) { this.cues.push('lock'); this._jolt(0, -0.1, -0.7) } }
      }
    }
    // 检视
    if (this.inspect > 0 && (s.ads > 0 || s.reloadT > 0 || s.equipT > 0 || s.gun !== this.id || s.climb || low > 0.05)) this.inspect = 0
    if (!(this.inspect > 0)) this.insp.stop()
    this.insp.body(this, s, dt, p, e)
    const M = this.gun.matrix.compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(e[0], e[1], e[2], 'YXZ')), V(1, 1, 1))
    this.insp.hands(this, M, pose, dt)
    this.gun.matrixWorldNeedsUpdate = true
    // 空出来的左手：先在镜头坐标里定位置，再换算到枪的坐标
    const loose = this.gait.one
    if ((loose > 0.01 && s.reloadT <= 0 && !L.both) || vault > 0.01) {
      const inv = M.clone().invert(), turn = new THREE.Quaternion().setFromRotationMatrix(inv), put = (h, at, f, n) => ({ ...h, p: at.applyMatrix4(inv).toArray(), f: V(...(f || h.f)).applyQuaternion(turn).toArray(), n: V(...(n || h.n)).applyQuaternion(turn).toArray() })
      if (loose > 0.01 && !L.both) { const g = this.gait.arm(ph, B); pose.l = arcPose(pose.l, put(POSES.fist, V(...g.p), g.f), loose, [-0.05, -0.05, 0]) }
      if (vault > 0.01 && this.clb) {
        const g = this._ledge(); pose.l = arcPose(pose.l, put(POSES.palm, g.at, g.f, g.n), vault, [-0.03, 0.03, 0])
      }
    }
    // 机枪：转起来的部件、发红的枪管
    this.glow.value = L.hot ? damp(this.glow.value, glowOf(s), s.over ? 9 : 3, dt) : 0; this.steam = Math.max(0, this.steam - dt)
    if (L.whirl) { this.rotor.step(dt, s.spin, s.rev); this.rotor.turn(P[L.whirl.part], L.whirl, dt) }
    // 枪机、扳机
    this.boltT = Math.min(1, this.boltT + dt / 0.075)
    if (L.hold && s.mag === 0 && s.reloadT <= 0 && s.equipT <= 0) this.locked = true
    if (P.bolt && L.bolt) P.bolt.position.z = Math.max(this.locked ? L.bolt : 0, Math.sin(this.boltT * Math.PI) * L.bolt, L.pistol || L.rack?.part === 'bolt' ? rack : rack * 0.9)
    if (P.charge && !L.cycle && L.rack) P.charge.position.z = rack
    this.insp.parts(this)
    // 右手食指：平时搭在护圈外，开火时扣下
    { const f = pose.r.fingers[0], k = this.trig > 0.86 ? 1 : 0, off = this.inspect > 0 || s.reloadT > 0 || u < 0.9 || this.run > 0.5 || this.lo > 0.3 || this.vlt > 0.3 ? 1 : 0; this.idx = damp(this.idx || 0, off, 14, dt); pose.r = { ...pose.r, fingers: [f.map((x, i) => lerp(x, (GR.rest || REST)[i], this.idx * (1 - this.insp.busy)) + k * 0.13), ...pose.r.fingers.slice(1)] } }
    this.hold = pose      // 量手型的工具要看
    // 手臂：肩膀固定在镜头后下方，双手 IK 跟枪
    const A = this.arms
    A.position.set(0.0, -1.60 - a * 0.02, 0.10 - a * 0.02); this.insp.lean(this, pose, M); A.updateMatrix(); this.armsM.copy(A.matrix).invert().multiply(M)
    const R = this.rig; R.begin(null); for (const n of ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head']) R.setD(n, new THREE.Quaternion()); R.fk()
    const I = this.insp; for (const [s, h, b] of [['R', pose.r, V(-0.65, -1, -0.25)], ['L', pose.l, V(0.55, -1, -0.1)]]) R.hand(s, h, this.armsM, I.pole(b, R.arm[s].A.p, h, this.armsM)); if (!this._defuse(s, dt, camera)) R.write()
    for (const g of this.ghosts) { const o = g.userData; if (!g.visible) continue; o.t += dt; g.position.addScaledVector(o.v, dt); if (o.t < o.free) continue; o.v.y -= 9 * dt; const l = o.w.length(); g.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(o.w.clone().divideScalar(l), l * dt)); if (o.t > 0.7) g.visible = false }
    // 枪口焰、弹壳
    this.flash -= dt; this.fl.visible = this.flash > 0
    for (const o of this.shells) {
      const u = o.userData; if (!o.visible) continue
      u.t += dt; u.v.y -= 9 * dt; o.position.addScaledVector(u.v, dt)
      const w = u.w.length(); o.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(u.w.clone().divideScalar(w), w * dt)); if (u.t > 0.6) o.visible = false
    }
  }
  /* 捏着子弹往里送的手：load:fix 是量好的微调 [右, 上, 后, 三个转角] */
  _load(at, FT) { const x = FT['load:fix'], h = { ...POSES.load, p: at.toArray() }; if (!x) return h; const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x[3], x[4], x[5])); return { ...h, p: h.p.map((v, i) => v + x[i]), f: V(...h.f).applyQuaternion(q).toArray(), n: V(...h.n).applyQuaternion(q).toArray() } }
  /* 装包：键盘朝着自己，食指一位一位按；按完双手往下放，松手 */
  _plant(s, p, e, pose) {
    if (s.use?.k === 'plant') this.useT = s.use.t; const k = this.set, a = planting(this.useT || 0), up = 1 - a.down
    if (!this.code) this.code = screen(); if (this.code.parent !== this.m.group) this.m.group.add(this.code); this.code.show(CODE.slice(0, a.n).join(''))
    p.lerp(V(0.0, -0.128 - a.down * 0.36 - a.hit * 0.0035, -0.455 - a.down * 0.06), k); e[0] += (0.92 * up + 0.10 - e[0]) * k + a.hit * 0.012; e[1] += (0.10 * up - e[1]) * k; e[2] += (-0.05 * up - e[2]) * k
    pose.r = mixPose(pose.r, this.rig.poke('R', HANDS.type, a.tip), k * a.type)
    if (a.off > 0) for (const h of ['l', 'r']) { const q = pose[h], d = h === 'l' ? -1 : 1; pose[h] = { ...q, p: [q.p[0] + d * 0.05 * a.off, q.p[1] + 0.05 * a.off, q.p[2] + 0.10 * a.off] } }
  }
  /* 拆包：枪放下去，两只手伸向地上的包。手画在眼睛和包之间的连线上，看起来就正好落在包上；头转开时手留在画面下沿 */
  _defuse(s, dt, camera) {
    const on = s.use?.k === 'defuse' && s.work; this.fix = damp(this.fix || 0, on ? 1 : 0, on ? 8 : 7, dt); if (this.tool) this.tool.visible = this.fix > 0.12
    if (this.fix < 0.004) return false; if (on) { this.useT = s.use.t; this.bag = s.work } if (!this.bag) return false
    if (!this.tool) { this.tool = cutters(); this.tool.traverse((o) => { o.frustumCulled = false; if (o.isMesh) o.material = patch(o.material.clone(), 'probe', { taps: 1, probe: this.probe, spec: 1.6, solo: 1 }) }); this.tool.matrixAutoUpdate = false; this.root.add(this.tool) }
    const wide = Math.tan(27 * Math.PI / 180) / Math.tan(camera.fov * Math.PI / 360)      // 手和场景用的视野不一样，换算过来才对得上
    const k = this.fix, a = defusing(this.useT || 0), B = this.bag, iq = this.root.quaternion.clone().invert(), turn = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), B.yaw || 0)
    const see = (v) => { const q = v.clone().applyQuaternion(turn).add(V(B.pos[0], B.pos[1] + 0.043, B.pos[2])).sub(this.root.position).applyQuaternion(iq); if (this.root.scale.x < 0) q.x *= -1; q.x *= wide; q.y *= wide; return q }
    const c = see(V()), far = Math.max(0.3, c.length()), z = 0.60 / far, mid = c.clone().multiplyScalar(z); if (c.z > -0.05) mid.set(Math.sign(c.x || 1) * 0.2, -0.3, -0.4)
    const hold = V(clamp(mid.x, -0.15, 0.15), clamp(mid.y, -0.30, -0.04), clamp(mid.z, -0.60, -0.44)), at = (v) => see(v).sub(c).multiplyScalar(Math.max(z, 0.55)).add(hold)
    // 枪退到画面外
    const M = new THREE.Matrix4().makeTranslation(k * 0.10, -k * 0.42, k * 0.10).multiply(this.gun.matrix); this.gun.matrix.copy(M); this.gun.matrixWorldNeedsUpdate = true
    let r = twist(HANDS.tool, Math.sin(cseg(a.turn % 1, 0, 1) * Math.PI) * 0.9 * (a.turn % 1 ? 1 : 0)); r = gripTool(r, at(a.at)); const l = this.rig.poke('L', HANDS.press, at(V(-0.03, 0.055, 0.03)).add(V(-0.035, 0.005 + a.bite * 0.002, 0)))
    const inA = new THREE.Matrix4().copy(this.arms.matrix).invert(), iA = new THREE.Quaternion().setFromRotationMatrix(inA), arm = (q) => ({ ...q, p: V(...q.p).applyMatrix4(inA).toArray(), f: V(...q.f).applyQuaternion(iA).toArray(), n: V(...q.n).applyQuaternion(iA).toArray() })
    const R = this.rig; R.fk(); const none = new THREE.Matrix4(), hr = R.held('R', HANDS.tool), hl = R.held('L', HANDS.press); for (const h of [hr, hl]) h.p[1] -= Math.sin(k * Math.PI) * 0.10
    R.hand('R', hr, none, V(-0.65, -1, -0.25), arm(r), k); R.hand('L', hl, none, V(0.55, -1, -0.1), arm(l), k); R.write()
    toolAt(r, this.tool.matrix); this.tool.matrix.elements[13] -= (1 - k) * 0.35; this.tool.matrixWorldNeedsUpdate = true; this.tool.open(1 - a.bite)
    return true
  }
  /* 攀爬时左手撑在哪：镜头坐标 */
  _ledge() {
    const c = this.clb, d = V(c.b[0] - c.a[0], 0, c.b[2] - c.a[2]).normalize(), rt = V(-d.z, 0, d.x), iq = this.root.quaternion.clone().invert()
    // 翻栏杆时手按在栏杆顶上
    const at = (c.hop ? V(c.a[0], c.b[1] + 0.02, c.a[2]).addScaledVector(d, 0.6) : V(c.b[0], c.b[1] + 0.035, c.b[2]).addScaledVector(d, -0.24)).addScaledVector(rt, -0.24)
    at.sub(this.root.position).applyQuaternion(iq); if (this.root.scale.x < 0) at.x = -at.x - 0.1
    at.x = Math.min(at.x, -0.25); at.y = Math.min(at.y, -0.15); at.z = Math.min(at.z, -0.36)      // 手不举到眼前：边沿比眼睛高时，小臂会挡住大半个画面
    const L1 = 0.60, sh = V(-0.22, -0.34, 0.06), r = at.clone().sub(sh); if (r.length() > L1) at.copy(sh).addScaledVector(r.normalize(), L1)
    const f = V(d.x, 0, d.z).applyQuaternion(iq), n = V(0, -1, 0).applyQuaternion(iq); f.x += 0.25; return { at, f: f.toArray(), n: n.toArray() }
  }
  /* 挥刀时刀刃扫过的一道淡淡的残影：一帧里刀走得太远，没有它动作会一格一格地跳 */
  _smear() {
    const g = new THREE.BufferGeometry(), N = 14, idx = []; for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3)); g.setAttribute('k', new THREE.BufferAttribute(new Float32Array(N * 4), 2)); g.setIndex(idx)
    this.smear = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color() } },
      vertexShader: 'attribute vec2 k; varying vec2 v; void main(){ v = k; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 c; varying vec2 v; void main(){ float a = v.x * v.x * smoothstep(0.0, 0.55, v.y) * (0.55 + 0.45 * smoothstep(0.8, 1.0, v.y)) * smoothstep(1.0, 0.9, v.y) * 0.6; if (a < 0.003) discard; gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }` })); this.smear.frustumCulled = false; this.smear.visible = false; this.smear.renderOrder = 2; this.root.add(this.smear)
  }
  _trail(g, off) {
    const S = this.smear, P = S.geometry.attributes.position, A = S.geometry.attributes.k, N = P.count / 2, span = 0.045, a = V(), b = V(), tip = V(); let far = 0
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), K = strike(g, Math.max(0, g.t - span * u)), y = -0.004; a.set(0, y - 0.010, -0.02).applyQuaternion(K.q).add(K.p).add(off); b.set(0, y, -0.168).applyQuaternion(K.q).add(K.p).add(off)
      if (i) far += b.distanceTo(tip); tip.copy(b); P.setXYZ(i * 2, a.x, a.y, a.z); P.setXYZ(i * 2 + 1, b.x, b.y, b.z); A.setXY(i * 2, 1 - u, 0); A.setXY(i * 2 + 1, 1 - u, 1)
    }
    const k = clamp((far - 0.10) / 0.25, 0, 1); for (let i = 0; i < N * 2; i++) A.setX(i, A.getX(i) * k); P.needsUpdate = A.needsUpdate = true; S.visible = k > 0.01
    const L = this.probe.value, l = (i) => (L[0].getComponent(i) + L[2].getComponent(i) + L[4].getComponent(i)) / 3; S.material.uniforms.c.value.setRGB(l(0) * 0.9 + 0.02, l(1) * 0.95 + 0.02, l(2) + 0.02)
  }
  /* 刀划到硬东西上：弹一下 */
  clang() { this._jolt(0.55, 0.9, -1.4, (Math.random() - 0.5) * 0.8) }
  /* 刀：右手握着，左手半握护在身前。姿态全在镜头坐标里，见 blade.js */
  _blade(s, dt, time, a, camera) {
    const w = this.w, g = s.swing, T = w.equip, u = s.equipT > 0 && !this.sw ? clamp(1 - s.equipT / T, 0, 1) : 1, B = this.bobA * opt.bob, ph = this.bob, low = s.climb ? 0 : clamp(s.low || 0, 0, 2) / 2
    let K = FP.rest, spin = 0, open = 0, lift = 0
    this.lo += (low - this.lo) * (1 - Math.exp(-dt * 16)); this.up = this.sld = 0
    if (this.lo > 0.002) { const k = this.lo, j = Math.sin(ph) * B; K = mix(K, FP.run, k); K.p.x += j * 0.018 * k; K.p.y += Math.sin(ph * 2 + 0.6) * 0.016 * B * k; K.p.z += j * 0.060 * k; K.x[2] -= j * 0.085 * k; K.x[1] += Math.max(0, j) * 0.05 * k }
    if (u < 1) { const t = u * 0.45, r = out3(lin(t, 0.04, 0.34)); K = sample(FP.draw, t); spin = -(1 - r) * 3.7; open = 1 - seg(t, 0.18, 0.34) }
    if (this.inspect > 0) {
      this.inspect += dt; const t = this.inspect, h = lin(t, 1.50, 1.98); K = sample(FP.inspect, t); spin = -h * Math.PI * 2; lift = h * (1 - h) * 4 * 0.20; open = seg(t, 1.40, 1.52) * (1 - seg(t, 1.90, 2.02))
      if (t - dt < 1.96 && t >= 1.96) { this.kickP.v -= 0.5; this.land.v -= 0.06; this.cues.push('catch') }
      if (t > INSPECT || g || u < 1 || s.climb || low > 0.1) this.inspect = 0
    }
    if (g) {                                       // 新的一下从手现在的位置起手，连着挥也不会跳回原位
      if (this.gn !== g.n) { this.gn = g.n; this.from = this.pose || K }
      const k = seg(g.t, 0, g.k ? 0.12 : 0.06), S = strike(g); K = k < 1 ? mix(this.from, S, k) : S
    } else this.gn = null
    this.pose = K
    // 攀爬：刀收到右下，左手撑住边沿
    let vault = 0; if (s.climb) { const c = s.climb, k = Math.min(1, c.t / c.T); this.clb = { ...c, k }; vault = seg(k, 0, 0.16) * (1 - seg(k, 0.80, 1)) } else if (this.clb) { this.clb = null; this.land.v -= 0.12 }
    this.vlt = damp(this.vlt || 0, s.climb ? 1 : 0, s.climb ? 20 : 11, dt)
    // 步伐、转头、落地、蹲下带来的晃动
    const p = K.p.clone(), swing = g ? 0.3 : 1, dk = this.duck.x - s.crouch, dv = clamp(this.duck.v, -6, 6)
    const eq = this.sw ? seg(this.sw, 0, 0.1) : 0
    p.x += opt.gunX * 0.01 + Math.cos(ph) * 0.0085 * B * swing - this.strafe.x * 0.006 + this.swayX.x * 0.10 + this.vlt * 0.05 + eq * 0.04
    p.y += opt.gunY * 0.01 - Math.abs(Math.sin(ph)) * 0.010 * B * swing + Math.sin(time * 1.6) * 0.0018 + this.land.x + this.swayY.x * 0.08 + this.air.x - s.crouch * 0.008 + dk * 0.05 - dv * 0.0022 - this.vlt * 0.10 - eq * 0.26
    p.z += opt.gunZ * 0.01 + this.kickZ.x * 0.95 + this.vlt * 0.05
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.kickP.x * 0.75 + this.swayY.x * 0.9 + this.land.x * 1.2 + this.air.x * 1.4 + dv * 0.006 - eq * 0.8, this.kickY.x * 0.6 + this.swayX.x + Math.cos(ph) * 0.008 * B, this.kickR.x * 0.8 + this.swayX.x * 0.8 - this.strafe.x * 0.045 - s.crouch * 0.05 + (s.slide ? -0.1 : 0) - this.vlt * 0.3, 'YXZ')).multiply(K.q)
    const H = new THREE.Matrix4().compose(p, q, V(1, 1, 1)), M = this.gun.matrix.copy(H)
    if (g && !g.k && g.t < 0.24 && g.t > 0.05) this._trail(g, p.clone().sub(K.p)); else this.smear.visible = false
    if (spin) M.multiply(new THREE.Matrix4().makeRotationX(spin)); if (lift) M.premultiply(new THREE.Matrix4().makeTranslation(-lift * 0.05, lift, -lift * 0.25))
    this.gun.matrixWorldNeedsUpdate = true; this.loader.visible = this.held[0].visible = this.held[1].visible = this.fl.visible = false
    const [lx, ly, lz, reach] = K.x, up = this.lo, sw = Math.sin(ph) * B
    let left = mixPose(POSES.guard, POSES.fist, up); left.p = [lx + this.swayX.x * 0.06 + Math.cos(ph) * 0.006 * B, ly + this.land.x * 0.8 + this.air.x * 0.8 + Math.sin(time * 1.6 + 0.7) * 0.002 - eq * 0.12 + Math.sin(ph) * 0.007 * B - s.crouch * 0.006, lz + sw * 0.01]
    if (vault > 0.01 && this.clb) { const c = this._ledge(); left = mixPose(left, { ...POSES.palm, p: c.at.toArray(), f: c.f, n: c.n }, vault) }
    const A = this.arms; A.position.set(0, -1.60, 0.10 - (reach || 0)); A.updateMatrix(); const inv = new THREE.Matrix4().copy(A.matrix).invert(); this.armsM.copy(inv).multiply(H)
    const R = this.rig; R.arm.R.A.off = R.arm.L.A.off = null; R.begin(null); for (const n of ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head']) R.setD(n, new THREE.Quaternion()); R.fk()
    R.hand('R', open > 0 ? mixPose(this.grip, POSES.loose, open) : this.grip, this.armsM, V(-0.65, -1, -0.25)); R.hand('L', left, inv, V(0.65, -1, -0.1)); if (!this._defuse(s, dt, camera)) R.write()
    for (const o of [...this.shells, ...this.ghosts]) o.visible = false
  }
  /* 枪口在世界镜头里的等效位置（两套视角不同，需要换算） */
  muzzle(camera, vcam, out) {
    out.copy(this.muzzleLocal).applyMatrix4(this.gun.matrix)
    const k = Math.tan(camera.fov * Math.PI / 360) / Math.tan(vcam.fov * Math.PI / 360)
    out.x *= opt.side === 'left' ? -k : k; out.y *= k
    return out.applyQuaternion(camera.quaternion).add(camera.position)
  }
}
