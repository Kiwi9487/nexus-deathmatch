import * as THREE from 'three'
import { ENV_MAX, loadAssets, loadMap, loadSkin } from '../client/assets.js'
import { Probes } from '../client/shading.js'
import { MAPS } from '../core/maps/index.js'
import { BOMB_MAPS } from '../core/maps/bomb.js'
import { DUEL_MAPS } from '../core/maps/duel.js'
import { Weather } from '../client/snowfx.js'
import { Effects } from '../client/fx.js'
import { createWorld as worldOf } from '../core/world.js'
import { Stage } from '../client/stage.js'
import { Alive } from '../client/alive.js'
const P = new URLSearchParams(location.search)
const st = new Stage(document.getElementById('c'), P.get('t') || 'high')
window.st = st; window.THREE = THREE
const t0 = performance.now()
const probes = new Probes(), id = P.get('map') || 'yard', MAP = MAPS[id] || BOMB_MAPS[id] || DUEL_MAPS[id]
Promise.all([loadAssets(st.q, () => {}, '/next/'), loadMap(id, MAP, st.q, probes, () => {})]).then(([a, m]) => {
  window.a = { ...a, probes }; st.setMap(m); window.fx = new Effects(st.scene, null); window.wx = new Weather(st.scene, st.q); wx.set(m.map.userData.snow, m.view, worldOf(MAP));
  window.blow = (p, t, n = 200) => { st.camera.position.set(...p); st.camera.lookAt(...t); st.camera.updateMatrixWorld(); for (let i = 0; i < n; i++) { wx.update(1 / 30, st.camera, [], fx, 1); fx.update(1 / 30) } }      // 让雪飘一会儿再拍 window.alive = new Alive(st.scene, st.q, st.suns[0]); alive.update(3); st.resize(innerWidth, innerHeight)
  window.shot = (p, t, o = {}) => { st.camera.fov = o.fov || 70; st.camera.position.set(...p); st.camera.lookAt(...t); st.camera.updateProjectionMatrix(); st.render(1, { showView: false, ...o }) }
  window.ready = performance.now() - t0
}).catch((e) => { console.error(e); window.ready = -1 })
import { Character } from '../client/character.js'
import { createWorld } from '../core/world.js'
window.mk = async (skin) => {
  const c = window.ch = new Character(window.a, st.q); if (skin) c._dress(await loadSkin(skin, st.q)); st.scene.add(c.root); window.world = createWorld(MAP)
  window.S = { gun: 'nx4', pos: [-1, 0, -7.5], yaw: 0, pitch: 0, vel: [0, 0, 0], crouch: 0, ads: 0, ground: true, reloadT: 0 }
  window.pose = (o, n = 40) => { Object.assign(S, o); for (let i = 0; i < n; i++) c.update(S, 1 / 60, i / 60); c.root.updateMatrixWorld(true) }
  window.cshot = (d, yaw, o = {}) => { const [x, y, z] = S.pos; shot([x - Math.sin(yaw) * d, y + (o.h || 1.4), z - Math.cos(yaw) * d], [x, y + (o.th ?? 1.0), z], { fov: 40, casters: [c.root], near: c.root.position.clone().setY(.9), ...o }) }
}
import { ViewModel } from '../client/viewmodel.js'
window.mv = () => {
  const vm = window.vm = new ViewModel(window.a, st.q, st.view)
  window.G = { gun: 'nx4', mag: 9, pos: [-1, 0, -7.5], yaw: 0, pitch: 0, vel: [0, 0, 0], crouch: 0, ads: 0, ground: true, reloadT: 0, equipT: 0 }
  window.vshot = (o, at = [-1, 1.62, -7.5], t = [3, 1.5, 0], n = 60, fire = 0) => { Object.assign(G, o); G.pos = [at[0], 0, at[2]]; st.camera.fov = o.ads ? 57 : 70.5; st.camera.position.set(...at); st.camera.lookAt(...t); st.camera.updateProjectionMatrix(); st.camera.updateMatrixWorld()
    for (let i = 0; i < n; i++) vm.update(G, { dx: 0, dy: 0 }, st.camera, 1 / 60, i / 60)
    if (fire) { vm.fire(0); vm.update(G, { dx: 0, dy: 0 }, st.camera, 0.012, 1) } st.render(1, {}) }
}

window.capture = (at = [4.5, 2.2, 1.5]) => {
  const r = st.r, rt = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cc = new THREE.CubeCamera(0.1, 700, rt); cc.position.set(...at)
  st.map.traverse((o) => { if (o.userData.vista) o.visible = true }); r.autoClear = true; cc.update(r, st.scene)
  const W = 512, H = 256, o = new THREE.WebGLRenderTarget(W, H), m = new THREE.ShaderMaterial({ uniforms: { t: { value: rt.texture } }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'varying vec2 v; uniform samplerCube t; void main(){ float a = (v.x - 0.5) * 6.2831853, b = (v.y - 0.5) * 3.14159265; vec3 d = vec3(cos(a) * cos(b), sin(b), sin(a) * cos(b)); gl_FragColor = vec4(sqrt(clamp(textureLod(t, d, 0.5).rgb / ' + ENV_MAX.toFixed(1) + ', 0.0, 1.0)), 1.0); }' })
  const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m)); r.setRenderTarget(o); r.render(s, new THREE.Camera()); const px = new Uint8Array(W * H * 4); r.readRenderTargetPixels(o, 0, 0, W, H, px); r.setRenderTarget(null); r.autoClear = false
  let q = ''; for (let i = 0; i < px.length; i += 32768) q += String.fromCharCode(...px.subarray(i, i + 32768)); return btoa(q)
}

/* 枪械侧视图（透明底）：选枪界面和击杀栏共用 */
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
window.icon = async (id) => {
  const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder); const g = (await L.loadAsync(`/next/gun/${id}.hi.glb`)).scene, sc = new THREE.Scene(); sc.add(g)
  g.traverse((o) => { if (o.name === 'rifle_glass') o.visible = false; if (o.isMesh) o.material.side = THREE.DoubleSide })
  sc.environment = st.env; sc.environmentIntensity = 1.5; const k = new THREE.DirectionalLight(0xfff0dd, 4); k.position.set(2, 3, -1); const f = new THREE.DirectionalLight(0xcfe0ff, 1.6); f.position.set(2, -1.5, 1.5); sc.add(k, f)
  const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), z = b.getSize(new THREE.Vector3()), W = 640, w = z.z * 1.03, H = Math.round(W * z.y * 1.06 / w), cam = new THREE.OrthographicCamera(-w / 2, w / 2, w * H / W / 2, -w * H / W / 2, 0.01, 10)
  cam.position.set(3, c.y, c.z); cam.lookAt(0, c.y, c.z)
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setSize(W, H); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05
  const e = new THREE.PMREMGenerator(r), rs = new THREE.Scene(); rs.background = new THREE.Color(0.35, 0.36, 0.38); const lamp = new THREE.Mesh(new THREE.BoxGeometry(3, 0.1, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 9, 9) })); lamp.position.set(3, 4, 0); rs.add(lamp); sc.environment = e.fromScene(rs).texture
  r.setClearColor(0, 0); r.render(sc, cam); const u = r.domElement.toDataURL('image/webp', 0.86); r.dispose(); return u.split(',')[1]
}
