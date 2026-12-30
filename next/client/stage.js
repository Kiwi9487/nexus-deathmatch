/* 舞台：场景、天空、阳光、环境反射、阴影与出图顺序 */
import * as THREE from 'three'
import { Post, TIERS, createRenderer } from './render.js'
import { opt } from './options.js'
import { lineScale } from './outline.js'
import { SUN_DIR, Shadows, U } from './shading.js'
import { Ocean, canOcean } from './water.js'
import { lookDown } from './snow.js'
import { Primer, tick, visible } from './perf.js'

const LINES = { thin: 1.3, normal: 2, thick: 3 }        // 描边在 1080p 下的像素粗细

export class Stage {
  constructor(canvas, tier) {
    this.tier = tier; const q = this.q = { ...TIERS[tier] }
    // 玩家在设置里单独指定的画面选项
    if (opt.shadow !== 'auto') [q.shadow, q.taps] = { high: [4096, 12], medium: [2048, 5], low: [2048, 1] }[opt.shadow]
    if (q.post && opt.mirror !== 'auto') q.ssr = opt.mirror === 'on' ? q.ssr || 12 : 0
    if (q.post && opt.aa !== 'auto') q.msaa = +opt.aa
    if (matchMedia('(pointer: coarse)').matches) this.q.dpr = Math.max(this.q.dpr, 1.7)      // 手机的 CSS 像素很大，1 倍会糊
    this.r = createRenderer(canvas, tier)
    this.scene = new THREE.Scene()
    this.view = new THREE.Scene()                       // 第一人称武器：独立视角，画在世界之上
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.05, 900)
    this.vcam = new THREE.PerspectiveCamera(54, 1, 0.01, 5)
    this.post = this.q.post ? new Post(this.r, this.q) : null
    for (const s of [this.scene, this.view]) {
      const sun = new THREE.DirectionalLight(0xffffff, 9); this.suns = [...(this.suns || []), sun]; s.add(sun, sun.target)
    }
    this.shadows = new Shadows(this.r, this.q.shadow)
    this.eye = 1; this.scale = 1; this.hurt = null; this.dead = 0; this.primer = new Primer(this)
  }
  /* 换上一张地图：几何、天空、阳光、反射环境和静态阴影一起换，旧的释放显存 */
  setMap(m) {
    if (this.map) { this.scene.remove(this.map, this.sky); this.free(); if (this.ocean) { this.scene.remove(this.ocean.mesh); this.ocean.dispose(); this.ocean = null } }
    const { sunDir, sun, fog, ambient, wet, rays, lit } = m.view
    this.map = m.map; this.sky = m.sky; this.free = m.free; this.scene.add(m.map, m.sky)
    const sea = m.map.userData.sea; if (sea && canOcean(this.r)) { this.ocean = new Ocean(sea.skyU, sea.SKY, this.q, sea); this.scene.add(this.ocean.mesh); m.map.children.filter((o) => o.name === 'water').forEach((o) => o.removeFromParent()) }
    SUN_DIR.set(...sunDir).normalize(); U.nxFog.value.set(...fog); U.nxAmb.value = ambient; U.nxWet.value = wet; U.nxLit.value = lit; this.rayC = new THREE.Vector3(...sun.slice(1)).multiplyScalar(rays)
    for (const l of this.suns) { l.color.setRGB(...sun.slice(1)); l.intensity = sun[0]; l.position.copy(SUN_DIR) }
    // 反射环境：离线在地图中央拍好的全景（重拍方法见 next/tools/README.md），这里只做预滤波
    const pm = new THREE.PMREMGenerator(this.r), old = this.env
    this.env = pm.fromEquirectangular(m.env); this.rooms?.forEach((t) => t.dispose()); this.rooms = []
    const envs = m.map.userData.snow?.envs; if (envs) for (const k in envs) { const t = pm.fromEquirectangular(envs[k]); envs[k].dispose(); this.rooms.push(t); m.map.traverse((o) => { if (o.isMesh && (k === 'cave' ? /^ice_(wall|floor)/ : /^floor_/).test(o.material.name)) o.material.envMap = t.texture }) }
    pm.dispose(); m.env.dispose(); old?.dispose()
    this.scene.environment = this.view.environment = this.env.texture
    this.shadows.fit(m.size, m.view.tall); this.top?.dispose(); this.top = m.map.userData.snow ? lookDown(this.r, m.map, m.size) : null; this.mirror = wet > 0 || !!m.map.userData.snow
    this.shadows.renderDynamic([new THREE.Group()], SUN_DIR, SUN_DIR); U.nxDynOn.value = 0
    this.shadows.renderStatic(m.map)
  }
  /* 并行编译全部着色器，避免进场时长时间卡住 */
  async warm() {
    this.r.setRenderTarget(this.post ? this.post.main : null)
    const jobs = [this.r.compileAsync(this.scene, this.camera), this.r.compileAsync(this.view, this.vcam), ...(this.post?.warm() || [])]
    this.r.setRenderTarget(null)
    await Promise.all(jobs)
  }
  resize(w, h, resolution = 100) {
    this.w = w; this.h = h; this.res = resolution
    const pr = Math.min(window.devicePixelRatio || 1, this.q.dpr) * this.scale * resolution / 100
    this.r.setPixelRatio(pr); this.r.setSize(w, h, false)
    this.post?.setSize(Math.max(2, Math.round(w * pr)), Math.max(2, Math.round(h * pr)))
    this.camera.aspect = this.vcam.aspect = w / h
    this.camera.updateProjectionMatrix(); this.vcam.updateProjectionMatrix()
  }
  render(time, { showView = true, casters = [], near = null, far = null, veil = 0, show = null, spot = null, focus = null } = {}) {
    const r = this.r
    r.info.reset(); tick.n++; if (this.todo) { this.todo = false; this.resize(this.w, this.h, this.res) }
    U.nxTime.value = time
    this.camera.updateMatrixWorld(); this.map?.userData.cull?.(this.camera); this.scene.updateMatrixWorld()      // 位置只在这里推算一次，后面画影子和画面都不再重算
    this.shadows.renderDynamic(casters, near, far || near, true)
    if (this.post && (show || showView)) {
      const c = show ? this.vcam : this.camera; show?.(c); c.updateMatrixWorld(); const f = c.getWorldDirection(this._s ||= new THREE.Vector3())
      this.shadows.renderSelf(this.view, f.multiplyScalar(show ? 2.2 : 0.42).add(c.position).addScaledVector(c.up, show ? 0 : -0.1), show ? 0.75 : 0.5); this.view.matrixWorldAutoUpdate = false
    }
    if (this.post) this.post.fm.uniforms.eye.value = this.eye * opt.bright; else r.toneMappingExposure = this.eye * opt.bright
    this.ocean?.update(r, time, this.camera); { const v = r.getDrawingBufferSize(this._b ||= new THREE.Vector2()); lineScale(v.x, v.y, LINES[opt.rimW], 1 / (this.eye * opt.bright)) }
    const mirror = this.q.ssr && U.nxWet.value > 0; this.post?.depth(!!focus || mirror)
    r.setRenderTarget(this.post ? this.post.main : null); this.primer.run()
    r.clear()
    if (focus) focus(); else {
      const near = new Set(visible(casters, this.camera)), off = casters.filter((c) => c.visible && !near.has(c)); for (const c of off) c.visible = false      // 镜头外的人只投影子
      this.scene.matrixWorldAutoUpdate = false; r.render(this.scene, this.camera); this.scene.matrixWorldAutoUpdate = true; for (const c of off) c.visible = true
    }
    if (mirror) { this.post.keep(this.camera); r.setRenderTarget(this.post.main) }
    this.post?.depth(false)                           // 后面画的武器和面板都不再需要世界的深度
    if (veil > 0.01) this._veil(veil, spot)
    if (show) {                                       // 选枪展示：独立机位，放在屋顶上方，保证有阳光
      if (!this.post) { show(this.vcam); this.vcam.updateMatrixWorld() } r.clearDepth(); r.render(this.view, this.vcam)
    } else if (showView) {
      this.vcam.position.copy(this.camera.position); this.vcam.quaternion.copy(this.camera.quaternion); this.vcam.updateMatrixWorld()
      r.clearDepth()
      r.render(this.view, this.vcam)
    }
    this.view.matrixWorldAutoUpdate = true
    if (this.post) {
      const f = SUN_DIR.dot(this.camera.getWorldDirection(this._f ||= new THREE.Vector3())), p = (this._p ||= new THREE.Vector3()).copy(SUN_DIR).multiplyScalar(100).add(this.camera.position).project(this.camera)
      this.post.finish(time, veil < 0.5 && this.hurt ? this.hurt.dull : 0, this.dead, p.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, Math.min(1, Math.max(0, (f - 0.25) / 0.35))), this.rayC)
    }
    if (this.hurt && !show && veil < 0.5) { r.setRenderTarget(null); this.hurt.render(r, this.w / this.h) }
  }
  _veil(k, spot) {
    const r = this.r
    if (this.post) { this.post.veil(k, spot); r.setRenderTarget(this.post.main); return }
    this.dim ||= Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform float k; void main(){ gl_FragColor = vec4(0.055, 0.05, 0.045, k); }', uniforms: { k: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false })), { frustumCulled: false })
    this.dim.material.uniforms.k.value = k * 0.86; r.render(this.dim, this.vcam)
  }
  /* 眼睛适应明暗：走进暗处慢慢看清，回到亮处很快收回来 */
  look(probes, dt) {
    const p = this.camera.position, f = this.camera.getWorldDirection(this._l ||= new THREE.Vector3()), l = probes.level(p.x, p.z, p.y - 1.6) * 0.6 + probes.level(p.x + f.x * 4, p.z + f.z * 4, p.y - 1.6) * 0.4
    const to = Math.min(1.45, Math.max(0.92, Math.max(l, 0.02) ** -0.3)); this.eye += (to - this.eye) * (1 - Math.exp(-dt * (to > this.eye ? 1.6 : 3.2)))
  }
  /* 动态分辨率：掉帧时降，跟得上就升回来。屏幕有 60 也有 180 赫兹，“跟得上”以见过的最短帧间隔为准。
   * 降到底也没变快，说明慢的不是像素（处理器忙、系统限帧），画面白白变糊，就恢复原样 */
  adapt(ms) {
    if (!opt.adapt) { if (this.scale !== 1) this._scale(1); return }
    const a = this.ad ||= { avg: 0, n: 0, lap: 0, k: 0, best: 50, hold: 0, step: 4, up: -99, from: 0, t: 0 }
    a.avg = a.avg * 0.97 + ms * 0.03; a.n++; a.t += ms / 1000; a.lap += ms
    if (++a.k === 30) { a.best = Math.min(a.best, Math.max(4, a.lap / 30)); a.k = a.lap = 0 }
    if (a.n < (a.avg > 28 ? 40 : 120)) return
    a.n = 0
    if (a.avg > 20 && a.t > a.hold) {
      if (this.scale === 1) a.from = a.avg
      if (a.t - a.up < 5) a.step = Math.min(60, a.step * 2)                 // 刚升上去就掉帧：下次隔久一点再试
      if (this.scale > 0.6) this._scale(Math.max(0.6, this.scale - 0.1)); else if (a.avg > a.from * 0.93) { a.hold = a.t + (a.rest = Math.min(900, (a.rest || 30) * 2)); this._scale(1) }
      a.wait = a.t + a.step
    } else if (this.scale < 1 && a.avg < Math.max(11.5, a.best * 1.12) && a.t > (a.wait || 0)) { a.up = a.t; this._scale(Math.min(1, this.scale + 0.05)) }
  }
  /* 换尺寸会清空画布，画完再换就会黑一帧：留到下一帧开画之前 */
  _scale(s) { this.scale = Math.round(s * 100) / 100; this.todo = true }
}
