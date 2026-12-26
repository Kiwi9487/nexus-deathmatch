/* 主菜单的布景：人物像在摄影棚里一样单独打光，背景虚化、压暗、调色，空中飘着被照亮的灰尘。
 * 只在主菜单用；进了对局这些灯和滤镜都不存在 */
import * as THREE from 'three'
import { U } from './shading.js'

const TAPS = (n, r) => `for (int i = 1; i < ${n}; i++) { float q = sqrt(float(i) / ${n}.0), a = float(i) * 2.39996; ${r} }`
/* 背景调色：整体压暗染色，人物背后留一团光，画面上下再收一点 */
export const GRADE = `
uniform vec3 tint, glow; uniform vec4 at;
vec3 nxGrade(vec3 c, vec2 v){
  vec2 e = (v - at.xy) * vec2(at.z, 1.0); float g = exp(-dot(e, e) * 3.2), l = dot(c, vec3(0.3, 0.59, 0.11));
  return mix(vec3(l), c, 0.82) * tint * (0.62 + 0.75 * g) + glow * (g * 0.6 + exp(-dot(e, e) * 14.0) * 0.4) * at.w;
}`

export class Lobby {
  constructor(stage) {
    this.stage = stage
    this.grade = { tint: { value: new THREE.Vector3(1, 1, 1) }, glow: { value: new THREE.Vector3() }, at: { value: new THREE.Vector4(0.7, 0.6, 1.8, 1) } }
    this.mouse = [0, 0]; this.m = [0, 0]
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.mouse = [e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1] })
    this.still = matchMedia('(prefers-reduced-motion: reduce)')
    this._motes()
  }
  /* 灰尘：离镜头近的大而虚，远的小而亮 */
  _motes(n = 70) {
    const a = new Float32Array(n * 3), k = new Float32Array(n); for (let i = 0; i < n; i++) { a[i * 3] = Math.random(); a[i * 3 + 1] = Math.random(); a[i * 3 + 2] = Math.random(); k[i] = Math.random() }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(a, 3)).setAttribute('k', new THREE.BufferAttribute(k, 1))
    const u = this.mu = { time: { value: 0 }, col: { value: new THREE.Vector3(1, 0.7, 0.4) }, h: { value: 900 } }
    this.motes = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: `attribute float k; uniform float time, h; varying float a;
        void main(){ vec3 p = fract(position + vec3(sin(time * 0.05 + k * 40.0) * 0.05 + time * 0.004, time * (0.006 + k * 0.010), 0.0)); float d = mix(0.7, 5.0, p.z * p.z);
          vec4 q = vec4((p.x * 2.0 - 1.0) * d * 0.62, (p.y * 2.0 - 1.0) * d * 0.34, -d, 1.0); float blur = abs(1.0 - 2.7 / d), r = 0.0035 + blur * 0.011;
          a = smoothstep(0.0, 0.15, p.y) * smoothstep(1.0, 0.8, p.y) * (0.45 + 0.55 * sin(time * (0.4 + k) + k * 60.0)) * 1.1 * min(1.0, 0.00002 / (r * r)); a *= smoothstep(-0.5, 0.35, p.x * 2.0 - 1.0);
          gl_Position = projectionMatrix * q; gl_PointSize = max(1.5, r * h / d * 2.4); }`,
      fragmentShader: `uniform vec3 col; varying float a; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(col * max(a, 0.0) * smoothstep(1.0, 0.7, r), 1.0); }` }))
    this.motes.frustumCulled = false; this.motes.visible = false
  }
  /* 换地图时换一套灯。方向以镜头为准：x 向右、y 向上、z 朝镜头 */
  set({ light: L }) { this.L = L; this.grade.tint.value.set(...L.tint); this.grade.glow.value.set(...L.glow); this.mu.col.value.set(...L.rim).multiplyScalar(0.5) }
  update(dt, time) {
    const e = 1 - Math.exp(-dt * 2.5); for (const i of [0, 1]) this.m[i] += ((this.still.matches ? 0 : this.mouse[i]) - this.m[i]) * e
    this.mu.time.value = time; return this.m
  }
  /* 先画世界、铺背景，再单独给人物打光画在上面 */
  render(who, dist, cam) {
    const s = this.stage, r = s.r, scene = s.scene, L = this.L, all = scene.children.filter((o) => !o.isLight && o.visible)
    who.visible = false; r.render(scene, cam)
    const w = who.position, p = (this._v ||= new THREE.Vector3()).set(w.x, w.y + 1.45, w.z).project(cam); this.grade.at.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, cam.aspect, 1)
    if (s.post) { s.post.focus(cam, dist, this.grade, GRADE); r.setRenderTarget(s.post.main) } else this._soft(r)
    for (const o of all) o.visible = false
    who.visible = true; if (!this.motes.parent) scene.add(this.motes); this.motes.visible = true; this.mu.h.value = r.getDrawingBufferSize(this._s ||= new THREE.Vector2()).y
    const sun = s.suns[0], I = sun.intensity, A = U.nxAmb.value, E = scene.environmentIntensity, at = U.nxStage.value, col = U.nxStageC.value; sun.intensity = I * L.sun; scene.environmentIntensity = L.env; U.nxAmb.value = A * L.amb
    for (const [i, [dir, c, k]] of [[L.a, L.rim, L.ak], [L.b, L.cool, L.bk], [L.k, L.key, L.kk]].entries()) { at[i].set(...dir, 0).applyMatrix4(cam.matrixWorld).normalize().w = 1; col[i].setRGB(...c).multiplyScalar(k) }
    r.render(scene, cam)
    sun.intensity = I; scene.environmentIntensity = E; U.nxAmb.value = A; for (const v of at) v.w = 0
    this.motes.visible = false; for (const o of all) o.visible = true
  }
  /* 低画质没有后期：把画好的背景从屏幕上拷下来，虚化、调色后铺回去 */
  _soft(r) {
    const { x, y } = r.getDrawingBufferSize(this._s ||= new THREE.Vector2())
    if (!this.shot || this.shot.image.width !== x || this.shot.image.height !== y) { this.shot?.dispose(); this.shot = new THREE.FramebufferTexture(x, y); this.shot.generateMipmaps = true; this.shot.minFilter = THREE.LinearMipmapLinearFilter; this.shot.magFilter = THREE.LinearFilter }
    const g = r.getContext(); r.copyFramebufferToTexture(this.shot); r.state.bindTexture(g.TEXTURE_2D, r.properties.get(this.shot).__webglTexture); g.generateMipmap(g.TEXTURE_2D); r.state.unbindTexture()
    this.back ||= Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { t: { value: null }, ...this.grade },
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 v; uniform sampler2D t; ${GRADE}
        void main(){ vec3 c = texture2D(t, v, 3.0).rgb; ${TAPS(28, 'c += texture2D(t, v + vec2(cos(a) / at.z, sin(a)) * q * 0.017, 2.6).rgb;')} c /= 28.0; gl_FragColor = vec4(pow(max(nxGrade(c * c, v), 0.0), vec3(0.5)), 1.0); }` })), { frustumCulled: false })
    this.back.material.uniforms.t.value = this.shot; r.render(this.back, this.stage.vcam); r.clearDepth()
  }
}
