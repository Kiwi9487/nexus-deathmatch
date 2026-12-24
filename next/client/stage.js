/* 舞台：场景、天空、阳光、环境反射、阴影与出图顺序 */
import * as THREE from 'three'
import { Post, TIERS, createRenderer } from './render.js'
import { SUN_DIR, Shadows, U } from './shading.js'

export class Stage {
  constructor(canvas, tier) {
    this.tier = tier; this.q = { ...TIERS[tier] }
    if (matchMedia('(pointer: coarse)').matches) this.q.dpr = Math.max(this.q.dpr, 1.7)      // 手机的 CSS 像素很大，1 倍会糊
    this.r = createRenderer(canvas, tier)
    this.scene = new THREE.Scene()
    this.view = new THREE.Scene()                       // 第一人称武器：独立视角，画在世界之上
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.05, 120)
    this.vcam = new THREE.PerspectiveCamera(54, 1, 0.01, 5)
    this.post = this.q.post ? new Post(this.r, this.q) : null
    for (const s of [this.scene, this.view]) {
      const sun = new THREE.DirectionalLight(0xffffff, 9)
      sun.color.setRGB(1, 0.86, 0.68); sun.position.copy(SUN_DIR); s.add(sun, sun.target)
    }
    this.scale = 1; this.hurt = 0; this.dead = 0
  }
  setAssets(a) {
    this.map = a.map; this.sky = a.sky
    this.scene.add(a.map, a.sky)
    this.shadows = new Shadows(this.r, this.q.shadow)
    this.shadows.renderStatic(a.map)
    this.shadows.renderDynamic(new THREE.Group(), SUN_DIR)
    // 反射环境：在院子中央实拍一张立方体，再预滤波
    const pm = new THREE.PMREMGenerator(this.r), tm = this.r.toneMapping
    this.r.toneMapping = THREE.NoToneMapping
    const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true })
    const cc = new THREE.CubeCamera(0.1, 100, rt); cc.position.set(4.5, 2.2, 1.5)
    const auto = this.r.autoClear; this.r.autoClear = true
    cc.update(this.r, this.scene)
    this.env = pm.fromCubemap(rt.texture).texture
    this.r.autoClear = auto; this.r.toneMapping = tm
    rt.dispose(); pm.dispose()
    this.scene.environment = this.env; this.view.environment = this.env
  }
  resize(w, h, resolution = 100) {
    this.w = w; this.h = h; this.res = resolution
    const pr = Math.min(window.devicePixelRatio || 1, this.q.dpr) * this.scale * resolution / 100
    this.r.setPixelRatio(pr); this.r.setSize(w, h, false)
    this.post?.setSize(Math.max(2, Math.round(w * pr)), Math.max(2, Math.round(h * pr)))
    this.camera.aspect = this.vcam.aspect = w / h
    this.camera.updateProjectionMatrix(); this.vcam.updateProjectionMatrix()
  }
  render(time, { showView = true, charRoot = null, charAt = null } = {}) {
    const r = this.r
    r.info.reset()
    U.nxTime.value = time
    this.camera.updateMatrixWorld()
    if (charRoot) this.shadows.renderDynamic(charRoot, charAt); else U.nxDynOn.value = 0
    r.setRenderTarget(this.post ? this.post.main : null)
    r.clear()
    r.render(this.scene, this.camera)
    if (showView) {
      this.vcam.position.copy(this.camera.position); this.vcam.quaternion.copy(this.camera.quaternion); this.vcam.updateMatrixWorld()
      r.clearDepth()
      r.render(this.view, this.vcam)
    }
    this.post?.finish(time, this.hurt, this.dead)
  }
  /* 掉帧时先降内部分辨率，再提示降档 */
  adapt(ms) {
    this.acc = (this.acc || 0) * 0.97 + ms * 0.03
    this.wait = (this.wait || 0) + 1
    if (this.wait < 120) return
    const s = this.acc > 20 ? Math.max(0.6, this.scale - 0.1) : this.acc < 11.5 ? Math.min(1, this.scale + 0.05) : this.scale
    if (s !== this.scale) { this.scale = s; this.resize(this.w, this.h, this.res) }
    this.wait = 0
  }
}
