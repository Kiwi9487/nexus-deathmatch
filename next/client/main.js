import '@fontsource/barlow-condensed/latin-500.css'
import '@fontsource/barlow-condensed/latin-600.css'
import '@fontsource/barlow-condensed/latin-700.css'
import './style.css'
import * as THREE from 'three'
import { settings } from '../../src/config.js'
import { input } from '../../src/input.js'
import { touch } from '../../src/touch.js'
import { BTN, RIFLE } from '../core/constants.js'
import { RAD, clamp, damp, lerp, wrap } from '../core/math.js'
import { eyeHeight, rayPlayer, spreadDeg } from '../core/sim.js'
import { Audio } from './audio.js'
import { loadAssets } from './assets.js'
import { Character } from './character.js'
import { Effects } from './fx.js'
import { loadPrefs, pickTier, prefs } from './prefs.js'
import { LocalSession } from './session.js'
import { U } from './shading.js'
import { Stage } from './stage.js'
import { s } from './strings.js'
import { UI } from './ui.js'
import { ViewModel } from './viewmodel.js'

loadPrefs()
const NAMES = ['VEGA', 'ORION', 'NOX']
const canvas = document.getElementById('stage'), audio = new Audio()
// 来电、切后台会让手机把声音挂起，下一次触碰或按键时恢复
for (const t of ['pointerup', 'touchend', 'keydown']) addEventListener(t, () => { if (audio.ctx && audio.ctx.state !== 'running') audio.start() }, { passive: true, capture: true })
const game = { state: 'load', pause }                       // touch.js 读取 state 与 pause()
const avatar = { alive: false }
let stage, vm, fx, ses, chars = [], poser, last = 0, time = 0, look = { yaw: 0, pitch: 0 }, latch = 0, camS = { step: 0, dead: 0, fov: 70 }, fpsN = 0, fpsT = 0, count = 0

const ui = new UI(document.getElementById('ui'), {
  click: () => { audio.start(); audio.play('click', { bus: 'ui', gain: 0.6 }) },
  play: () => start(), resume: () => resume(), quit: () => toMenu(), setting: () => audio.volumes(),
})

function fail(e) { console.error(e); ui.fail(s(stage ? 'failed' : 'nogl')); game.state = 'failed' }

async function boot() {
  try { stage = new Stage(canvas, pickTier()) } catch (e) { return fail(e) }
  try {
    const a = await loadAssets(stage.q, (p) => ui.loading(p * 0.92))
    stage.setAssets(a); resize()
    vm = new ViewModel(a, stage.q, stage.view); fx = new Effects(stage.scene, vm.flashTex); ses = new LocalSession()
    chars = NAMES.map(() => { const c = new Character(a, stage.q); c.root.visible = false; stage.scene.add(c.root); return c })
    poser = chars[0]
    input.attach(canvas); touch.init({ game, player: avatar })
    // 预编译着色器并各画一帧，避免第一次开枪时卡顿
    chars.forEach((c) => { c.root.visible = true })
    await stage.warm(); ui.loading(0.97)
    vm.fl.visible = true; fx.fl.visible = true; fx.impact([0, -5, 0], [0, 1, 0], 'metal', [0, -1, 0]); fx.tracer(new THREE.Vector3(0, -5, 0), new THREE.Vector3(9, -5, 0), stage.camera); fx.update(0.001, stage.camera)
    menuScene(0.016); vm.update({ pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, crouch: 0, ads: 0, ground: true, reloadT: 0, equipT: 0 }, { dx: 0, dy: 0 }, stage.camera, 0.016, 0)
    stage.render(0, { showView: true, charRoot: poser.root, charAt: poser.root.position }); fx.clear(); vm.flash = 0
    ui.loading(1); ui.loaded(); toMenu()
    requestAnimationFrame(frame)
  } catch (e) { fail(e) }
}

function resize() { stage?.resize(innerWidth, innerHeight, settings.resolution) }
addEventListener('resize', resize)
addEventListener('orientationchange', () => setTimeout(resize, 250))

/* ---------- 流程 ---------- */
function toMenu() {
  game.state = 'menu'; avatar.alive = false; ui.battle(false); ui.el.panel.hidden = true; ui.menu(true); fx.clear()
  chars.forEach((c, i) => { c.revive(); c.root.visible = i === 0 }); stage.hurt = stage.dead = 0; U.nxChars.value.forEach((v) => { v.w = 0 })
  if (document.pointerLockElement) document.exitPointerLock()
}
function start() {
  ses.start({ name: s('you'), enemies: NAMES.slice(0, prefs.enemies), level: prefs.level })
  chars.forEach((c, i) => { c.revive(); c.root.visible = i < prefs.enemies })
  look.yaw = ses.me.yaw; look.pitch = 0; latch = 0; camS = { step: 0, dead: 0, fov: 70 }; count = 0; fx.clear()
  ui.menu(false); ui.el.panel.hidden = true; ui.battle(true); audio.start()
  game.state = 'play'; capture()
}
async function capture() {
  if (touch.enabled) {
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) { try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape') } catch { /* iOS 等不支持时照常玩 */ } }
    return
  }
  try { await canvas.requestPointerLock({ unadjustedMovement: true }) } catch (e) {
    if (e?.name === 'NotSupportedError') { try { await canvas.requestPointerLock() } catch { if (game.state === 'play') pause() } } else if (game.state === 'play') pause()
  }
}
function pause() { if (game.state !== 'play') return; game.state = 'pause'; input.mouse.left = input.mouse.right = false; ui.settings('pause'); if (document.pointerLockElement) document.exitPointerLock() }
function resume() { ui.el.panel.hidden = true; ui.view = null; game.state = 'play'; audio.start(); capture() }
document.addEventListener('pointerlockchange', () => { const on = document.pointerLockElement === canvas; if (!touch.enabled) input.setLocked(on); if (!on && game.state === 'play' && !touch.enabled) pause() })
document.addEventListener('visibilitychange', () => { if (document.hidden) pause() })
addEventListener('keydown', (e) => { if (e.code === 'Escape' && game.state === 'pause' && !e.repeat) resume(); if (game.state === 'play' && (e.ctrlKey || ['Space', 'Tab'].includes(e.code))) e.preventDefault() })

/* ---------- 输入 → 指令 ---------- */
let seq = 0
function buttons() {
  const k = input.keys, m = input.mouse
  return (k.KeyW || k.ArrowUp ? BTN.FWD : 0) | (k.KeyS || k.ArrowDown ? BTN.BACK : 0) | (k.KeyA || k.ArrowLeft ? BTN.LEFT : 0) | (k.KeyD || k.ArrowRight ? BTN.RIGHT : 0) | (k.Space ? BTN.JUMP : 0) |
    (k.ControlLeft || k.KeyC ? BTN.CROUCH : 0) | (k.ShiftLeft ? BTN.WALK : 0) | (m.left ? BTN.FIRE : 0) | (m.right ? BTN.ADS : 0) | (k.KeyR ? BTN.RELOAD : 0) | (k.KeyY ? BTN.INSPECT : 0)
}
function command() { const b = buttons() | latch; latch = 0; return { seq: ++seq, buttons: b, yaw: look.yaw, pitch: look.pitch, back: 0 } }
function aim() {
  if (input.leftEdge) latch |= BTN.FIRE
  const { dx, dy } = input.consumeLook(), me = ses.me
  let k = settings.sens * 0.0022 * Math.tan(camS.fov * RAD / 2) / Math.tan(baseFov() * RAD / 2)
  // 触屏：准星扫过敌人时放慢，补偿手指精度（只改灵敏度，不会自动瞄准）
  if (touch.enabled) {
    k *= 1.15
    const o = [stage.camera.position.x, stage.camera.position.y, stage.camera.position.z], d = stage.camera.getWorldDirection(new THREE.Vector3()).toArray()
    for (const q of ses.state.players) if (q !== me && q.alive) { const a = Math.hypot(q.pos[0] - o[0], q.pos[2] - o[2]), off = Math.abs(wrap(Math.atan2(-(q.pos[0] - o[0]), -(q.pos[2] - o[2])) - look.yaw)) * a; if (off < 0.9 && ses.world.raycast(o, d, 60).t > a - 1) k *= lerp(0.42, 1, clamp((off - 0.3) / 0.6, 0, 1)) }
  }
  look.yaw = wrap(look.yaw - dx * k); look.pitch = clamp(look.pitch - dy * k * (settings.invertY ? -1 : 1), -1.5, 1.5)
  return { dx, dy }
}
/* 设置里的 FOV 按 16:9 的水平角理解，换算成垂直角，任何屏幕比例下看到的高度一致 */
const baseFov = () => 2 * Math.atan(Math.tan(settings.fov * RAD / 2) * 9 / 16) / RAD

/* ---------- 事件 → 表现 ---------- */
const V = (a) => new THREE.Vector3(a[0], a[1], a[2])
const amb = (p) => { const o = Array.from({ length: 6 }, () => new THREE.Vector3()); chars[0].probes.sample(p[0], p[2], o); return (o[2].x + o[2].y + o[2].z) / 3 }
function covered(p) { const c = stage.camera.position, d = new THREE.Vector3(p[0] - c.x, p[1] + 0.2 - c.y, p[2] - c.z), l = d.length(); d.divideScalar(l || 1); return ses.world.raycast([c.x, c.y, c.z], [d.x, d.y, d.z], l).t < l - 0.3 }
function react(e) {
  const me = ses.me, mine = e.id === me.id, c = mine ? null : chars[e.id - 2], name = (id) => (id === me.id ? s('you') : ses.state.players.find((p) => p.id === id).name)
  const at = (p, o = {}) => ({ pos: p, muffle: covered(p) ? 1500 : 0, ...o })
  if (e.t === 'shot') {
    const from = new THREE.Vector3()
    if (mine) { vm.fire(e.i); vm.muzzle(stage.camera, stage.vcam, from); audio.play('shot', { gain: 0.95, wet: 0.5 }); audio.play('shell', { gain: 0.16, delay: 0.42 + Math.random() * 0.15 }); fx.light(from, 3.5) } else {
      c.fire(); c.root.updateMatrixWorld(true); c.muzzle(from); fx.enemyFlash(from); audio.play('shot', at(e.from, { gain: 1.5, wet: 0.7, rate: 0.94 }))
      const o = stage.camera.position, d = V(e.dir), k = new THREE.Vector3().subVectors(o, from), al = k.dot(d); if (al > 1 && k.addScaledVector(d, -al).length() < 1.2 && me.alive) audio.play('whiz', { gain: 0.35 })
    }
    if (!mine || e.i % 2 === 0) fx.tracer(from, V(e.to), stage.camera)
    if (e.n) { fx.impact(e.to, e.n, e.mat, e.dir, amb(e.to)); audio.play(e.mat === 'metal' ? 'metal' : e.mat === 'wood' || e.mat === 'cloth' ? 'wood' : 'stone', at(e.to, { gain: 0.45, delay: 0.02 })) }
  } else if (e.t === 'hit') {
    if (e.by === me.id && !e.block) { ui.hitMark(e.zone, e.kill); audio.play(e.zone === 'head' ? 'head' : 'hit', { bus: 'ui', gain: 0.8 }); fx.body(e.at, e.dir, e.zone, amb(e.at)); c.hit(e.dir) }
    if (mine && !e.block) { stage.hurt = Math.min(1, stage.hurt + 0.55); audio.play('hurt', { gain: 0.8 }); ui.from3d(ses.state.players.find((p) => p.id === e.by).pos.slice()); vm.kickR.v += (Math.random() - 0.5) * 2; vm.kickP.v -= 0.5; if (navigator.vibrate) navigator.vibrate(25) }
  } else if (e.t === 'kill') {
    ui.kill(name(e.by), name(e.id), e.zone === 'head', e.by === me.id)
    if (e.by === me.id) { ui.killed(name(e.id), e.zone === 'head'); audio.play('kill', { bus: 'ui', gain: 0.75, delay: 0.05 }) }
    if (c) { c.update(ses.state.players[e.id - 1], 0, time); c.die(ses.world, ses.state.players[e.id - 1], e.dir, e.zone) } else { camS.dead = 0.0001; camS.killer = e.by; audio.play('land', { gain: 0.8, delay: 0.25 }) }
  } else if (e.t === 'spawn') { if (c) c.revive(); else { look.yaw = me.yaw; look.pitch = 0; camS.dead = 0; camS.step = 0; stage.hurt = 0; audio.play('cloth', { gain: 0.8 }); audio.play('bolt', { gain: 0.45, delay: 0.25 }) } } else if (e.t === 'step') audio.play('step', mine ? { gain: e.loud ? 0.3 : 0.1 } : at(e.pos, { gain: e.loud ? 1.15 : 0.28 }))
  else if (e.t === 'land') { if (mine) vm.onLand(e.v); audio.play('land', mine ? { gain: 0.4 } : at(e.pos, { gain: 1.1 })) } else if (e.t === 'reload') { const o = mine ? (x) => x : (x) => at(e.pos || ses.state.players[e.id - 1].pos, x); audio.play('cloth', o({ gain: 0.5 })); audio.play('magout', o({ gain: 0.55, delay: 0.4 })) } else if (e.t === 'magin') audio.play('magin', mine ? { gain: 0.7 } : at(ses.state.players[e.id - 1].pos, { gain: 0.7 }))
  else if (e.t === 'dry' && mine) audio.play('dry', { gain: 0.6 })
  else if (e.t === 'jump' && mine) audio.play('cloth', { gain: 0.35 })
  else if (e.t === 'go') { audio.play('go', { bus: 'ui', gain: 0.6 }); count = -1 } else if (e.t === 'end') finish()
}
function finish() { game.state = 'end'; avatar.alive = false; if (document.pointerLockElement) document.exitPointerLock(); setTimeout(() => { if (game.state === 'end') { ui.battle(false); ui.result(ses.me, ses.state) } }, 900) }

/* ---------- 画面 ---------- */
const mid = (p, t) => ({ ...p, pos: [lerp(p.prev.x, p.pos[0], t), lerp(p.prev.y, p.pos[1], t), lerp(p.prev.z, p.pos[2], t)], crouch: lerp(p.prev.crouch, p.crouch, t), ads: lerp(p.prev.ads, p.ads, t), yaw: p.prev.yaw + wrap(p.yaw - p.prev.yaw) * t, pitch: lerp(p.prev.pitch, p.pitch, t), recP: lerp(p.prev.recP, p.recP, t), recY: lerp(p.prev.recY, p.recY, t) })
function battle(dt) {
  const playing = game.state === 'play', mv = playing ? aim() : { dx: 0, dy: 0 }, cam = stage.camera, me = ses.me
  let t = 1
  if (game.state !== 'pause') { t = ses.advance(dt, command); for (const e of ses.drain()) react(e) }
  if (game.state === 'pause') { dt = 0; t = ses.acc * 64 }
  avatar.alive = me.alive
  const m = mid(me, me.prev ? t : 1)
  // 镜头：台阶平滑、后坐力直接作用于视线，准星指哪打哪
  camS.step = damp(camS.step + (me.ground && Math.abs(m.pos[1] - (camS.y ?? m.pos[1])) > 0.03 && Math.abs(m.pos[1] - (camS.y ?? 0)) < 0.5 ? (camS.y - m.pos[1]) : 0), 0, 14, dt); camS.y = m.pos[1]
  cam.position.set(m.pos[0], m.pos[1] + eyeHeight(m) + clamp(camS.step, -0.4, 0.4) + vm.land.x * 0.25, m.pos[2])
  let roll = 0
  if (camS.dead) {
    camS.dead = Math.min(1, camS.dead + dt * 2.2); const k = 1 - (1 - camS.dead) ** 3, q = ses.state.players.find((p) => p.id === camS.killer)
    cam.position.y = lerp(cam.position.y, m.pos[1] + 0.34, k); roll = k * 0.32
    if (q) { const want = Math.atan2(-(q.pos[0] - cam.position.x), -(q.pos[2] - cam.position.z)); look.yaw += wrap(want - look.yaw) * (1 - Math.exp(-3.5 * dt)); look.pitch = damp(look.pitch, 0.12, 4, dt) }
  }
  cam.rotation.set(look.pitch + m.recP * RAD * (me.alive ? 1 : 0), look.yaw + m.recY * RAD * (me.alive ? 1 : 0), roll, 'YXZ')
  const b = baseFov(), a = m.ads * m.ads * (3 - 2 * m.ads)
  camS.fov = 2 * Math.atan(Math.tan(b * RAD / 2) / lerp(1, RIFLE.adsZoom, a)) / RAD; cam.fov = camS.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld()
  stage.vcam.fov = lerp(54, 50, a); stage.vcam.updateProjectionMatrix()
  if (input.down.KeyY && me.alive) vm.startInspect()
  vm.update({ ...m, yaw: look.yaw }, mv, cam, dt, time)
  // 敌人
  let near = null, nd = 1e9; U.nxChars.value.forEach((v) => { v.w = 0 })
  ses.state.players.forEach((p, i) => {
    if (!i) return
    const c = chars[i - 1]; c.update(mid(p, p.prev ? t : 1), dt, time); if (!c.root.visible) return
    const d = c.root.position.distanceTo(cam.position); if (d < nd) { nd = d; near = c }
    if (i <= 2) U.nxChars.value[i - 1].set(p.alive ? p.pos[0] : c.P?.pel.p.x ?? 0, p.alive ? p.pos[1] : (c.P?.pel.p.y ?? 0) - 0.12, p.alive ? p.pos[2] : c.P?.pel.p.z ?? 0, 1)
  })
  fx.update(dt, cam); audio.listener(cam)
  stage.hurt = Math.max(0, stage.hurt - dt * 1.9); stage.dead = damp(stage.dead, me.alive ? 0 : 0.75, 7, dt)
  // 界面
  const gap = Math.tan(spreadDeg(me) * RAD) / Math.tan(cam.fov * RAD / 2) * innerHeight / 2
  ui.frame(me, ses.state, { ads: m.ads, gap, yaw: cam.rotation.y, pos: cam.position }, dt)
  const cd = Math.ceil(ses.state.phaseT)
  if (ses.state.phase === 'countdown') { if (cd !== count) { count = cd; audio.play('beep', { bus: 'ui', gain: 0.45 }) } ui.big(String(cd), s('wait')) } else if (!me.alive && game.state !== 'end') { const k = ses.state.players.find((p) => p.id === me.killer); ui.big(k ? s('killed', { n: k.name }) : '') } else ui.big('')
  ui.board(!!input.keys.Tab, ses.state, me)
  const at = near ? (near.dead ? near.P.pel.p : near.root.position.clone().setY(near.root.position.y + 0.9)) : null
  stage.render(time, { showView: me.alive, charRoot: near?.root, charAt: at })
}
const IDLE = { pos: [-1.2, 0, -7.4], vel: [0, 0, 0], yaw: 0, pitch: 0, crouch: 0, ads: 0, ground: true, reloadT: 0 }
function menuScene(dt) {
  const cam = stage.camera, w = innerWidth / innerHeight, t = time * 0.07, tall = w < 1
  const yw = 0.62 + Math.sin(t) * 0.05, sx = -Math.sin(yw), sz = -Math.cos(yw)                 // 镜头在人物正前偏侧
  cam.position.set(IDLE.pos[0] + sx * 3.5, 1.38 + Math.sin(t * 0.7) * 0.05, IDLE.pos[2] + sz * 3.5)
  cam.fov = tall ? 58 : 40; const off = tall ? 0 : 1.05; cam.lookAt(IDLE.pos[0] - sz * off, tall ? 0.7 : 1.2, IDLE.pos[2] + sx * off); cam.updateProjectionMatrix(); cam.updateMatrixWorld()
  IDLE.yaw = 0.95; IDLE.pitch = -0.12; poser.root.visible = true; poser.update(IDLE, dt, time)
  U.nxChars.value[0].set(IDLE.pos[0], 0, IDLE.pos[2], 1); fx.update(dt, cam)
  return { showView: false, charRoot: poser.root, charAt: new THREE.Vector3(IDLE.pos[0], 0.9, IDLE.pos[2]) }
}
function frame(now) {
  requestAnimationFrame(frame)
  if (window.__nx?.frozen) return
  step(Math.min(0.1, (now - last) / 1000 || 0.016), now - last); last = now
}
function step(dt, ms = 16) {
  time += dt; touch.update()
  if (game.state === 'menu') stage.render(time, menuScene(dt)); else battle(dt)
  input.endFrame()
  fpsN++; fpsT += ms; if (fpsT > 500) { ui.fps(Math.round(fpsN * 1000 / fpsT)); fpsN = fpsT = 0 }
  if (ms < 250) stage.adapt(ms)
}
// 自动测试用的把手：冻结循环后可逐帧推进
window.__nx = { frozen: false, step, game, look, input, rayPlayer, get ses() { return ses }, get stage() { return stage }, get vm() { return vm }, get chars() { return chars }, start, audio }
boot()
