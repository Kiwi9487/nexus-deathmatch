import '@fontsource/barlow-condensed/latin-500.css'
import '@fontsource/barlow-condensed/latin-600.css'
import '@fontsource/barlow-condensed/latin-700.css'
import './style.css'
import * as THREE from 'three'
import { settings } from '../../src/config.js'
import { input } from '../../src/input.js'
import { BTN, MATCH } from '../core/constants.js'
import { MAPS } from '../core/maps/index.js'
import { WEAPONS, gunOf } from '../core/weapons.js'
import { RAD, clamp, damp, lerp, wrap } from '../core/math.js'
import { eyeHeight, rayPlayer, spreadDeg } from '../core/sim.js'
import { Bomb } from './bomb.js'
import { Duel } from './duel.js'
import { Audio, beats } from './audio.js'
import { Alive } from './alive.js'
import { CAST, loadAssets, loadMap, loadSkin, texturesOf } from './assets.js'
import { Character, prepare, rifleMaterial } from './character.js'
import { Corpses } from './corpses.js'
import { DeathCam, INSIDE, LEAVE } from './deathcam.js'
import { LOOK } from './arsenal.js'
import { Blood } from './blood.js'
import { Effects, tracerOf } from './fx.js'
import { Hurt } from './hurt.js'
import { keep } from './keep.js'
import { keyName, keys } from './binds.js'
import { RIM, binds, opt } from './options.js'
import { enemies, layoutOf, loadPrefs, pickTier, place, prefs, savePrefs } from './prefs.js'
import { LocalSession } from './session.js'
import { Probes, SUN_DIR, U, puddle } from './shading.js'
import { Stage } from './stage.js'
import { huddle } from '../core/crowd.js'
import { headBob } from './gait.js'
import { FALL, HARD_LAND, NOISE, heard, noiseOf } from '../core/noise.js'
import { Lobby } from './lobby.js'
import { s } from './strings.js'
import { touch } from './touch.js'
import { UI } from './ui.js'
import { ViewModel } from './viewmodel.js'
import { Weather } from './snowfx.js'

loadPrefs()
const NAMES = ['VEGA', 'ORION', 'NOX', 'LYRA', 'ATLAS', 'RHEA', 'CORVUS', 'TALOS', 'IRIS']
const canvas = document.getElementById('stage'), audio = new Audio()
// 来电、切后台会让手机把声音挂起：回到页面时、下一次触碰或按键时恢复
for (const t of ['pointerup', 'touchend', 'keydown']) addEventListener(t, () => { if (audio.ctx && (audio.dead || audio.ctx.state !== 'running')) audio.start() }, { passive: true, capture: true })
const game = { state: 'load', pause }                       // touch.js 读取 state 与 pause()
const avatar = { alive: false }
const probes = new Probes()
let five, sides = {}, deck = null, weather, lobby, stage, vm, fx, blood, hurt, alive, ses, kit, mapId, chars = [], body, poser, arsenal, slot = -1, last = 0, time = 0, look = { yaw: 0, pitch: 0 }, dcam = new DeathCam(), corpses, tally = {}, latch = 0, camS = { step: 0, dead: 0, fov: 70 }, fpsN = 0, fpsT = 0, count = 0, low = 0, pant = { t: -1, g: null }

const ui = new UI(document.getElementById('ui'), {
  click: () => { audio.start(); audio.play('click', { bus: 'ui', gain: 0.6 }) },
  play: () => start(), map: (id) => switchMap(id), mode: () => switchMap(place()), shop: (id) => five.shop(id), resume: () => resume(), swap: () => pause('arsenal'), quit: () => toMenu(), renew: () => { if (inMatch()) keep.save(record()); location.reload() }, full: () => { opt.full = !document.fullscreenElement; savePrefs(); fullscreen(opt.full) }, setting: (k) => apply(k), again: () => { ui.result(ses.me, ses.state, five) },
  loadout: (g) => { arsenal?.load(g, 'fp').then(() => vm.trim(prefs.loadout)).catch(() => {}); audio.play('draw', { bus: 'ui', gain: 0.6 }); if (game.state === 'pause') slot = -1 },
})

function fail(e) { console.error(e); ui.fail(s('failed'), true); game.state = 'failed' }
/* 开不了 WebGL：显卡连续中断后，浏览器会把这个网页停用约两分钟，等它放开就自动重来；其余情况多半是浏览器关了图形加速 */
let why = ''
canvas.addEventListener('webglcontextcreationerror', (e) => { why = e.statusMessage || '' })
function noGpu(e, last) {
  if (!/WebGL/.test(e?.message)) return fail(e)
  console.error(e, why); game.state = 'failed'; if (last) keep.save(last)                       // 没打完的那一局先放回去，恢复后还能接上
  if (!/block|loss|lost/i.test(why) && !keep.shaky()) return ui.fail(s('nogl'), true)
  ui.fail(s('gpuWait'), true)
  const t = setInterval(() => { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return; clearInterval(t); g.getExtension('WEBGL_lose_context')?.loseContext(); location.reload() }, 5000)
}

/* 显卡中断（驱动重置、显存不足）：先停住对局并记下来，等显卡恢复后重新载入，接回同一局 */
const inMatch = () => (game.state === 'play' || game.state === 'pause') && ses?.state?.phase !== 'end'
const record = () => ({ map: mapId, mode: ses.state.mode || 'dm', tier: stage.tier, level: prefs.level, tally, state: ses.state })
let broken = false
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault(); if (broken) return; broken = true
  const data = inMatch() ? record() : { tier: document.body.dataset.tier }
  grab++; game.state = 'load'; if (document.pointerLockElement) document.exitPointerLock(); audio.sleep(); ui.battle(false); ui.cover(); ui.loading(0, s('gpuLost'))
  let done = false; const go = () => { if (done) return; done = true; if (!keep.reload(data)) ui.fail(s('gpuDead'), true) }
  canvas.addEventListener('webglcontextrestored', () => setTimeout(go, 300)); setTimeout(go, 6000)
})
/* 接回上一局：状态原样放回去，停在暂停页，等玩家点继续 */
function rejoin(r) {
  prefs.level = r.level; start(r.state); tally = r.tally || {}; pause()
}

async function boot() {
  ui.boot = { ...opt, quality: prefs.quality }; const last = await keep.open(); if (last && MAPS[last.map]) prefs.map = last.map; if (last?.mode) prefs.mode = last.mode
  try { stage = new Stage(canvas, document.body.dataset.tier = pickTier()) } catch (e) { return noGpu(e, last) }
  try {
    let pa = 0, pm = 0; const show = () => ui.loading((pa * 0.3 + pm * 0.7) * 0.92)
    setTimeout(() => audio.prefetch(), 0)
    const [a, m] = await Promise.all([loadAssets(stage.q, (p) => { pa = p; show() }, undefined, [...prefs.loadout, 'knife']), loadMap(place(), layoutOf(place()), stage.q, probes, (p) => { pm = p; show() })])
    kit = { ...a, probes }; arsenal = a.arsenal; vm = new ViewModel(kit, stage.q, stage.view); fx = new Effects(stage.scene, vm.flashTex, a.holes); blood = new Blood(stage.scene, glow, a.blood, stage.r); fx.hu.sun = blood.u.sun; hurt = stage.hurt = new Hurt(blood.map); alive = new Alive(stage.scene, stage.q, stage.suns[0]); ses = new LocalSession()
    { const ctx = { ui, audio, stage, fx, kit, probes, amb, skin: (id) => skinOf(id - 2)?.id }; sides.bomb = five = ui.five = new Bomb(ctx); sides.duel = new Duel(ctx, five) }
    corpses = new Corpses({ max: stage.q.post ? 8 : 4, make: () => { const c = new Character(kit, stage.q); stage.scene.add(c.root); c.ground = (x, z, y) => ses.world.groundAt(x, z, y); c.rimU.value.set(...RIM[opt.rim], 0); return c }, onGone: (c) => blood?.leave(c) })
    body = new Character(kit, stage.q, true); body.root.visible = false; stage.scene.add(body.root)
    input.attach(canvas); touch.init({ game, player: avatar })
    pick(stage.q.tex === 'hi' ? 3 : 2); await enter(m, place())
    ui.loading(1); ui.loaded(); if (last?.state && last.map === mapId) rejoin(last); else toMenu()
    if (last?.lower) ui.toast(s('backLow', { q: s('quality' + stage.tier[0].toUpperCase() + stage.tier.slice(1)) })); else if (last?.state) ui.toast(s('back'))
    requestAnimationFrame(frame); skins()
  } catch (e) { fail(e) }
}
/* 敌人外形：先都用基本款，其余几款在后台逐个下载，贴图分帧上传，不打断菜单和战斗 */
// 警匪各出场三款（低画质两款），一警一匪交替排，任何人数都两边参半；总数不多，手机内存才吃得消
let looks = []
const pick = (n) => { looks = Object.values(CAST).map((l) => l.map((id) => ({ id, src: null, k: id ? Math.random() : -1 })).sort((a, b) => a.k - b.k).slice(0, n)).reduce((a, b) => a.flatMap((x, i) => [x, b[i]])) }
/* 5v5：防守方是警，进攻方是匪，一眼能认出是哪边 */
const skinOf = (i) => { if (!five?.on) return looks[i % looks.length]; const st = ses.state, p = st.players[i + 1]; return looks[(i % (looks.length >> 1)) * 2 + (p && p.team === st.rd.atk ? 1 : 0)] }
const dress = () => chars.forEach((c, i) => { const w = skinOf(i).src || kit.enemy; if (w !== (c.next || c.skin)) c.wear(w) })
const spare = []
async function skins() {
  for (const l of looks) {
    if (!l.id) continue
    try {
      const src = await loadSkin(l.id, stage.q), tex = new Set()
      src.scene.traverse((o) => { if (o.isMesh) for (const k of ['map', 'normalMap', 'roughnessMap']) if (o.material[k]) tex.add(o.material[k]) })
      const calm = () => new Promise((r) => requestAnimationFrame(r)); for (const t of tex) { await calm(); stage.r.initTexture(t) }
      for (const _ of prepare(src, stage.q)) await calm()
      const c = new Character({ ...kit, enemy: src }, stage.q); spare.push(c); await stage.primer.add(c.root)      // 着色器和网格都备好了再换上；样板一直留着，编译好的着色器才不会被回收
      l.src = src; dress()
    } catch (e) { console.warn(e) }                                                                                                 // 没下载到就继续穿基本款
  }
  // 敌人每次重生可能换枪：第三人称的枪也提前传进显存。手机显存紧，还是用到再传
  if (stage.q.post) for (const id of Object.keys(LOOK)) {
    const g = new THREE.Group(), U0 = chars[0].probe; for (const o of arsenal.get(id, 'tp')?.children || []) if (o.name !== 'rifle_glass') { const c = o.clone(); c.material = rifleMaterial(o.material, stage.q, U0); g.add(c) }
    await stage.primer.add(g); g.traverse((o) => { if (o.isMesh) o.material.dispose() })
  }
}

/* 进入一张已下载的地图：换场景、碰撞与导航，补足敌人，预编译着色器并各画一帧，避免第一次开枪时卡顿 */
async function enter(m, id) {
  const map = layoutOf(id); mapId = id; stage.setMap(m); blood.u.sun.value.set(...m.view.sun.slice(1)).multiplyScalar(m.view.sun[0]); lobby ||= new Lobby(stage); lobby.set(map.menu); audio.scene(map.sound); ses.setMap(map); weather ||= new Weather(stage.scene, stage.q); weather.set(m.map.userData.snow, m.view, ses.world); resize()
  while (chars.length < ({ bomb: 9, duel: 3 }[map.mode] || Math.max(...map.enemies))) chars.push(corpses.take()); corpses.fill()
  body.ground = (x, z, y) => ses.world.groundAt(x, z, y)                        // 上楼梯时脚踩在台阶上
  apply(); dress(); poser = chars[0]; IDLE.pos = [map.menu.at[0], map.floorAt?.(...map.pose) || 0, map.menu.at[1]]
  for (const c of [...chars, body]) c.root.visible = true
  chars[0].shield(1); chars[0].detail(3)                                         // 护膜的着色器也先编译好
  // 贴图在载入时就分批传进显存：打起来不会边走边传，内存里的副本也能马上释放
  for (let i = 0; i < m.textures.length; i++) { stage.r.initTexture(m.textures[i]); if (i % 12 === 11) await new Promise((r) => setTimeout(r)) }
  await stage.warm(); stage.primer.all(); ui.loading(0.97)
  vm.fl.visible = true; fx.fl.visible = true; fx.impact([0, -5, 0], [0, 1, 0], 'metal', [0, -1, 0]); fx.tracer(new THREE.Vector3(0, -5, 0), new THREE.Vector3(9, -5, 0), tracerOf(WEAPONS[prefs.loadout[0]])); fx.update(0.001)
  blood.burst({ raycast: (o, d, m) => ({ t: m, n: null }) }, [0, -5, 0], [1, 0, 0], 'body', [1, 1, 1]); blood.update(0.001); hurt.hit(1, 0, 1, true); hurt.update(0.001, 1, true, 0)
  vm.equip('knife'); for (const t of texturesOf(vm.m.group)) stage.r.initTexture(t)
  menuScene(0.016); vm.update({ gun: prefs.loadout[0], mag: 1, pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, crouch: 0, ads: 0, ground: true, reloadT: 0, equipT: 0 }, { dx: 0, dy: 0 }, stage.camera, 0.016, 0)
  chars[0].shield(1); chars[0].detail(3); vm.shield(1); stage.render(0, { showView: true, casters: [poser.root, body.root], near: poser.root.position }); fx.clear(); blood.clear(); hurt.wipe(true); vm.flash = 0; chars[0].shield(0); vm.shield(0)
}
async function switchMap(id) {
  if (game.state !== 'menu' || id === mapId) return
  game.state = 'load'; ui.menu(false); ui.cover()
  try { await enter(await loadMap(id, layoutOf(id), stage.q, probes, (p) => ui.loading(p * 0.92)), id); ui.loaded() } catch (e) {
    console.error(e); prefs.mode = layoutOf(mapId).mode || 'dm'; if (MAPS[mapId]) prefs.map = mapId; savePrefs(); ui.loading(0, s('mapFail')); await new Promise((r) => setTimeout(r, 1600)); ui.loaded()      // 断网等：留在原来的地图
  }
  toMenu()
}

function resize() { stage?.resize(innerWidth, innerHeight, opt.res) }
/* 设置改动后立刻生效 */
function apply(k) {
  audio.volumes(); ui.rev++; if (k === 'res' || k === 'adapt' || k === 'all') resize(); if (k === 'full' || k === 'all' && document.fullscreenElement && !touch.enabled) fullscreen(opt.full)
  const b = document.documentElement.style; b.setProperty('--hud', opt.hud); b.setProperty('--btn', opt.btnSize); b.setProperty('--btn-a', opt.btnAlpha)
  for (const c of [...chars, ...corpses.free, ...corpses.list]) c.rimU.value.set(...RIM[opt.rim], c.rimU.value.w)
}
addEventListener('resize', resize)
addEventListener('orientationchange', () => setTimeout(resize, 250))

/* ---------- 流程 ---------- */
function toMenu() {
  keep.clear()
  five.stop(); corpses.clear(chars); game.state = 'menu'; avatar.alive = false; ui.battle(false); ui.el.panel.hidden = ui.el.ask.hidden = true; ui.menu(true); fx.clear(); blood.clear(); hurt.wipe(true)
  chars.forEach((c, i) => { c.revive(); c.root.visible = i === 0 }); body.root.visible = false; stage.dead = 0; U.nxChars.value.forEach((v) => { v.w = 0 })
  if (document.pointerLockElement) document.exitPointerLock()
}
/* back：崩溃前记下的对局状态，有就从那里接着打 */
function start(back) {
  corpses.clear(chars); corpses.keep = prefs.mode === 'bomb'; slot = -1; picking = rise = false; const bomb = !!sides[prefs.mode]; if (bomb && five !== sides[prefs.mode]) { five.stop(); five = ui.five = sides[prefs.mode] }
  if (prefs.mode === 'duel') { const n = back ? back.rd.size : prefs.duo ? 2 : 1, l = NAMES.slice(0, n * 2 - 1); ses.startDuel({ name: s('you'), mates: l.slice(0, n - 1), enemies: l.slice(n - 1), level: prefs.level, west: Math.random() < 0.5 ? 0 : 1, deck }, back); deck = ses.state.rd.deck } else if (bomb) ses.startRounds({ name: s('you'), mates: NAMES.slice(0, 4), enemies: NAMES.slice(4, 9), level: prefs.level, first: prefs.long ? 13 : 7, atk: Math.random() < 0.5 ? 0 : 1 }, back)
  else ses.start({ name: s('you'), enemies: back ? back.players.slice(1).map((p) => p.name) : NAMES.slice(0, enemies()), load: prefs.loadout }, back); body.revive(); slot = -1; low = 0
  chars.forEach((c, i) => { c.revive(); c.root.visible = i < ses.state.players.length - 1 })
  look.yaw = ses.me.yaw; look.pitch = back ? ses.me.pitch : 0; latch = 0; camS = { step: 0, dead: 0, fov: 70 }; count = 0; fx.clear(); blood.clear(); hurt.wipe(true)
  tally = {}; ui.menu(false); ui.el.panel.hidden = true; ui.battle(true); if (bomb) five.start(ses, layoutOf(mapId)); else five.stop(); dress(); audio.fresh(); audio.clear()
  game.state = 'play'; if (!back) capture(true).then((ok) => { if (!ok && game.state === 'play') pause() })
}
let grab = 0, paused = 0
/* 优先用不带系统加速的鼠标输入，平台不支持就用普通的 */
async function lockMouse() {
  try { await canvas.requestPointerLock({ unadjustedMovement: true }); return true } catch (e) {
    if (e?.name === 'NotSupportedError') { try { await canvas.requestPointerLock(); return true } catch { /* 由调用的地方重试 */ } }
    return false
  }
}
async function capture(fresh = false) {
  const t0 = performance.now()
  if (touch.enabled) {
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) { try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape') } catch { /* iOS 等不支持时照常玩 */ } }
    return true
  }
  if (fresh && opt.full) { await lockMouse(); await fullscreen(true) }      // 进全屏会用掉这次点击的授权，所以先锁鼠标，否则一开局就停在暂停页
  // 刚按 Esc 松开鼠标后的一秒多里，浏览器会拒绝重新锁定：悄悄重试，不弹回菜单
  for (const my = ++grab; my === grab;) {
    if (document.pointerLockElement === canvas || await lockMouse()) return true
    if (performance.now() - t0 > 1900) return false
    await new Promise((r) => setTimeout(r, 120))
  }
  return false
}
/* 全屏时锁住键盘：短按 Esc 就由游戏处理，不用长按，蹲着前进也不会触发浏览器的 Ctrl+W */
async function fullscreen(on) {
  try { if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); else if (!on && document.fullscreenElement) await document.exitFullscreen(); if (on && navigator.keyboard?.lock) { await navigator.keyboard.lock(); keys.guard(!!document.fullscreenElement) } } catch { /* 不支持时照常玩 */ }
}
document.addEventListener('fullscreenchange', () => { document.body.classList.toggle('full', !!document.fullscreenElement); if (!document.fullscreenElement) keys.guard(false) })
function pause(view) { if (game.state !== 'play') return; game.state = 'pause'; paused = performance.now(); grab++; tog.aim = false; keys.clear(); if (view === 'arsenal') { ui.up = false; ui.arsenal('pause') } else ui.paused(ses.me, ses.state); if (document.pointerLockElement) document.exitPointerLock() }
async function resume() {
  audio.fresh(); ui.el.panel.classList.add('busy'); const ok = await capture(); ui.el.panel.classList.remove('busy'); if (!ok || game.state !== 'pause') return
  rise = !ses.me.alive && ui.view === 'arsenal'; ui.el.panel.hidden = true; ui.view = null; ui.shown = null; keys.clear(); game.state = 'play'; if (!touch.enabled && document.pointerLockElement !== canvas) pause()
}
document.addEventListener('pointerlockchange', () => { const on = document.pointerLockElement === canvas; if (!touch.enabled) input.setLocked(on); if (!on && game.state === 'play' && !touch.enabled) pause() })
addEventListener('pointerdown', (e) => { if (touch.enabled && game.state === 'play' && camS.dead && !e.target.closest?.('.swap')) latch |= BTN.FIRE })      // 触屏：阵亡后点一下立刻重生
addEventListener('beforeunload', (e) => { if (game.state === 'play' && !touch.enabled) { e.preventDefault(); e.returnValue = true } })      // 蹲着前进时误按 Ctrl+W，先问一声再关
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); audio.sleep() } else if (!broken) audio.wake() })
const isArms = (c) => c && binds.arms.includes(c)
/* 窗口模式下 Ctrl 加 W 会关掉标签页，再带上 Shift 就关掉整个浏览器，网页拦不住；所以这时 Ctrl 不起作用，提示改用别的键 */
let warned = 0
addEventListener('keydown', (e) => { if (!e.repeat && /^Control/.test(e.code) && !keys.safe && !touch.enabled && game.state === 'play' && warned++ < 3) ui.toast(s('ctrl', { k: binds.crouch.filter((c) => c && !/^Control/.test(c)).map((c) => keyName(c, settings.lang))[0] || 'C' })) })
addEventListener('keydown', (e) => { if (e.repeat) return
  const esc = e.code === 'Escape', typing = esc && document.activeElement?.matches('.num')
  if (typing) document.activeElement.blur()                      // 正在填数字：先收下这个数
  else if (/^Arrow(Up|Down)$/.test(e.code) && (ui.view === 'pause' && game.state === 'pause' || !ui.el.ask.hidden)) { e.preventDefault(); ui.roam(e.code === 'ArrowUp' ? -1 : 1) }
  else if (game.state === 'play' && five.on && isArms(e.code)) return five.toggleShop()
  if (game.state === 'play' && five.ui.shopOn && e.code === 'Escape') return five.toggleShop()
  if (game.state === 'pause' && performance.now() - paused > 250 && !ui.want && esc) ui.back()
  else if (game.state === 'pause' && isArms(e.code) && ui.view === 'arsenal') resume()
  else if (game.state === 'play' && esc && !touch.enabled) pause()
  else if (game.state === 'play' && isArms(e.code) && (ses.me.alive || picking)) pause('arsenal')
  else if (game.state === 'menu' && esc && !ui.want && ui.view) { if (ui.view === 'menu') ui.settings('menu'); else ui.back() }
  else if (game.state === 'end' && esc && ui.view === 'arsenal') ui.back()
  if (game.state === 'play' && (e.ctrlKey || e.altKey || /^(Space|Tab|Arrow|F\d|Alt|Quote|Slash)/.test(e.code))) e.preventDefault() })

/* ---------- 输入 → 指令 ---------- */
let seq = 0, rise = false                                       // rise：阵亡时选完枪回来，能重生了就立刻重生
/* 点按切换：开镜、下蹲、静步可以各自选“按住”或“点按切换” */
const tog = { aim: false, crouch: false, walk: false }
let go = false, goAt = -9, rush = false, wasSlide = false     // 奔跑：是否开着、上次按下的时刻、是否冲刺
const held = (a, mode) => { if (mode !== 'tap') { tog[a] = false; return keys.on(a) } if (keys.hit(a)) tog[a] = !tog[a]; return tog[a] }
let down = {}, hands = 0                                        // hands：手上正忙什么，1 换弹 2 举枪
/* 每帧读一次按键（一帧可能推进多个逻辑步，切换类按键不能重复计数） */
function sense() {
  const me = ses.me, h = me.reloadT > 0 ? 1 : me.equipT > 0 ? 2 : 0; if (!me.alive) tog.aim = tog.crouch = tog.walk = false
  if (h && h !== hands) tog.aim = false; hands = h      // 开始换弹或换枪时退出瞄准；中途再按一次会记着，手一空就举枪
  const blade = !!gunOf(me).light; if (blade) { tog.aim = false; if (keys.hit('aim')) latch |= BTN.ADS }      // 拿刀时瞄准键是重击：按一下捅一下，不走点按切换
  down = { blade, aim: blade ? keys.on('aim') : held('aim', touch.enabled ? opt.adsTouch : opt.adsMode), crouch: held('crouch', touch.enabled ? 'tap' : opt.crouchMode), walk: held('walk', opt.walkMode) || touch.enabled && touch.push > 0 && touch.push < touch.RUN }; sprint(me); touch.light(down)
  if (keys.hit('jump')) { tog.crouch = false; latch |= BTN.JUMP }
}
/* 奔跑（使命召唤的按法）：按一下跑起来，连按两下冲刺；开火、开镜或松开前进就停。滑铲时按一下立刻起身 */
function sprint(me) {
  const auto = touch.enabled || opt.runMode === 'auto', fwd = keys.on('fwd') && !keys.on('back'), hit = !touch.enabled && keys.hit('sprint')
  if (hit && fwd && tog.aim) tog.aim = down.aim = false      // 点按瞄准时按奔跑，直接收枪跑起来
  if (hit) { if (me.slide) latch |= BTN.RISE; tog.crouch = tog.walk = false; rush = (rush && go) || time - goAt < 0.32 || (opt.runMode === 'auto' && me.run > 0); goAt = time; go = true }
  if (!me.alive || !fwd) { if (time - goAt > 0.25 || !me.alive) go = rush = false }
  else if (opt.runMode === 'tap' && !touch.enabled && (down.aim || keys.on('fire') || down.crouch && !me.slide && !me.run)) go = rush = false
  if (opt.runMode === 'hold' && !touch.enabled && !keys.on('sprint')) go = false
  if (touch.enabled) rush = touch.rush && fwd && !down.crouch && me.dash > (me.run === 2 ? 0 : 0.5)      // 摇杆往上推过圈就冲刺；体力见底后缓一缓才能再冲
  if (rush && me.dash <= 0) rush = false
  if (wasSlide && !me.slide && fwd && tog.crouch) tog.crouch = down.crouch = false      // 滑完自动站起来，点按切换的下蹲要弹回去
  wasSlide = me.slide > 0
  down.sprint = fwd && (auto ? (touch.enabled ? touch.push >= touch.RUN && !down.crouch : !down.walk) : go); down.dash = down.sprint && rush
}
function buttons() {
  const w = gunOf(ses.me), hold = keys.on('fire') && !(touch.enabled && w.mode !== 'auto' && seq & 1)      // 触屏按住即连续点射
  if (picking) return hold && !ui.aimed() ? BTN.FIRE : keys.on('jump') ? BTN.JUMP : 0
  return (keys.on('fwd') ? BTN.FWD : 0) | (keys.on('back') ? BTN.BACK : 0) | (keys.on('left') ? BTN.LEFT : 0) | (keys.on('right') ? BTN.RIGHT : 0) | (keys.on('jump') ? BTN.JUMP : 0) |
    (down.crouch ? BTN.CROUCH : 0) | (down.walk ? BTN.WALK : 0) | (down.sprint ? BTN.SPRINT : 0) | (down.dash ? BTN.DASH : 0) | (hold ? BTN.FIRE : 0) | (down.aim ? BTN.ADS : 0) | (keys.on('reload') ? BTN.RELOAD : 0) | (keys.on('inspect') ? BTN.INSPECT : 0)
}
const MUZZLE = new THREE.Vector3()
const settle = (p, y) => { look.pitch += p; look.yaw = wrap(look.yaw + y) }
function command() { let b = buttons() | latch; latch = 0; if (ses.me.alive) rise = false; else if (rise && ses.me.respawnT < MATCH.respawn - MATCH.skip) b |= BTN.FIRE; const c = { seq: ++seq, buttons: b, yaw: look.yaw, pitch: look.pitch, back: 0, pick: picking && ui.busy(), load: prefs.loadout, slot: slot < 0 ? undefined : slot }; slot = -1; if (five.on) five.command(c); return c }
/* 阵亡后屏幕底部有换枪按钮：鼠标还锁着，画一个自己的光标跟着移动 */
let picking = false
function choose() {
  const { dx, dy } = input.consumeLook(); if (!touch.enabled) ui.point(dx, dy)
  if (keys.hit('fire') && !touch.enabled) { if (ui.aimed()) pause('arsenal'); else latch |= BTN.FIRE }
  return { dx: 0, dy: 0 }
}
const TOUCH_TURN = 0.0021                // 触屏灵敏度为 1 时，在右半屏横划一次约转 105 度；与鼠标灵敏度无关
function aim() {
  if (picking) return choose()
  { const u = five.on && five.sense(input); if (u) { if (u === 'look') sense(); return { dx: 0, dy: 0 } } }      // 圆盘开着时走、跑、跳照常，只是鼠标不转视角
  sense(); if (keys.hit('fire')) latch |= BTN.FIRE
  const own = [0, 1, 2, 3].filter((i) => (i === 3 ? five.on && five.carrying : ses.me.load[i])), cur = own.indexOf(ses.me.cur)
  for (const i of own) if (keys.hit('slot' + (i + 1))) slot = i
  if (keys.hit('swap')) { const d = keys.wheel() || (touch.enabled ? 1 : 0); slot = d ? own[(cur + d + own.length) % own.length] : own.includes(ses.me.last) && ses.me.last !== ses.me.cur ? ses.me.last : own[(cur + 1) % own.length] }      // 滚轮挨个换，Q 回到上一把
  const { dx, dy } = input.consumeLook(), me = ses.me
  let k = (touch.enabled ? settings.touchSens * TOUCH_TURN : settings.sens * 0.0022) * Math.tan(camS.fov * RAD / 2) / Math.tan(baseFov() * RAD / 2) * lerp(1, gunOf(me).scope ? opt.sensScope : opt.sensAds, me.ads)
  // 触屏：准星扫过敌人时放慢，补偿手指精度（只改灵敏度，不会自动瞄准）
  if (touch.enabled && opt.assist) {
    const o = [stage.camera.position.x, stage.camera.position.y, stage.camera.position.z], d = stage.camera.getWorldDirection(new THREE.Vector3()).toArray()
    for (const q of ses.state.players) if (q !== me && q.alive && !(five.on && q.team === me.team)) { const a = Math.hypot(q.pos[0] - o[0], q.pos[2] - o[2]), off = Math.abs(wrap(Math.atan2(-(q.pos[0] - o[0]), -(q.pos[2] - o[2])) - look.yaw)) * a; if (off < 0.9 && ses.world.raycast(o, d, 60).t > a - 1) k *= lerp(0.42, 1, clamp((off - 0.3) / 0.6, 0, 1)) }
  }
  look.yaw = wrap(look.yaw - dx * k); look.pitch = clamp(look.pitch - dy * k * (settings.invertY ? -1 : 1), -1.5, 1.5)
  return { dx, dy }
}
/* 设置里的 FOV 按 16:9 的水平角理解，换算成垂直角，任何屏幕比例下看到的高度一致 */
const baseFov = () => 2 * Math.atan(Math.tan(settings.fov * RAD / 2) * 9 / 16) / RAD

/* ---------- 事件 → 表现 ---------- */
const V = (a) => new THREE.Vector3(a[0], a[1], a[2])
const amb = (p) => { const o = Array.from({ length: 6 }, () => new THREE.Vector3()); chars[0].probes.sample(p[0], p[2], o, p[1]); return (o[2].x + o[2].y + o[2].z) / 3 }
function covered(p) { const c = stage.camera.position, d = new THREE.Vector3(p[0] - c.x, p[1] + 0.2 - c.y, p[2] - c.z), l = d.length(); d.divideScalar(l || 1); return ses.world.raycast([c.x, c.y, c.z], [d.x, d.y, d.z], l).t < l - 0.3 }
const ground = (p) => ses.world.raycast([p[0], p[1] + 0.3, p[2]], [0, -1, 0], 0.6).mat
/* 头顶有遮挡就淋不到雨；open 是周围的开阔程度，决定用屋里还是户外的回声 */
const roofed = (p) => ses.world.raycast([p[0], p[1] + 0.3, p[2]], [0, 1, 0], 14).t < 13
/* 踩进喷泉的水池，或者踩在水洼上 */
const wetAt = (p) => ground(p) === 'water' || p[1] < 1.2 && puddle(p[0], p[2]) && !roofed(p)
const SKY = [[0, 1, 0, 3], [0.5, 0.86, 0, 1.4], [-0.5, 0.86, 0, 1.4], [0, 0.86, 0.5, 1.4], [0, 0.86, -0.5, 1.4], [0.82, 0.57, 0, 0.6], [-0.82, 0.57, 0, 0.6], [0, 0.57, 0.82, 0.6], [0, 0.57, -0.82, 0.6]]
let skyI = 0, skyV = SKY.map(() => 1)
function openness(p) { const d = SKY[skyI]; skyV[skyI] = Math.min(1, ses.world.raycast([p.x, p.y, p.z], d, 14).t / 13); skyI = (skyI + 1) % SKY.length; let a = 0, w = 0; SKY.forEach((q, i) => { a += skyV[i] * q[3]; w += q[3] }); return Math.min(clamp((a / w - 0.25) / 0.45, 0, 1), clamp((probes.level(p.x, p.z) - 0.25) / 0.4, 0, 1)) }      // 有些屋顶不参与碰撞，再用亮度判断
const IMPACT = { metal: 'metal', wood: 'wood', cloth: 'wood', awning: 'wood', snow: 'hitSnow', ice: 'hitIce' }, STEP = { stone: 'stepStone', brick: 'stepStone', metal: 'stepMetal', wood: 'stepWood', cloth: 'stepCloth', awning: 'stepCloth', snow: 'stepSnow', ice: 'stepIce' }, LAND = { stone: 'landStone', brick: 'landStone', metal: 'landMetal', wood: 'landWood', cloth: 'landCloth', awning: 'landCloth', snow: 'landSnow' }
/* 某处朝某个方向受到的环境光 */
const lit = (h) => glow(V(h.to).addScaledVector(V(h.n), 0.1), V(h.n))
const UP = new THREE.Vector3(0, 1, 0), GLOW = Array.from({ length: 6 }, () => new THREE.Vector3())
function glow(p, n) { probes.sample(p.x, p.z, GLOW, p.y); const [a, b, c] = [n.x * n.x, n.y * n.y, n.z * n.z], x = GLOW[n.x > 0 ? 0 : 1], y = GLOW[n.y > 0 ? 2 : 3], z = GLOW[n.z > 0 ? 4 : 5]; return ['x', 'y', 'z'].map((k) => a * x[k] + b * y[k] + c * z[k]) }
/* 子弹的力道和散开的程度：霰弹宽，狙击窄 */
const force = (g) => ({ power: !g?.mag ? 0.8 : g.pellets > 1 ? 0.85 : clamp(0.72 + g.dmg[0][2] / 110, 0.8, 1.6), wide: g?.pellets > 1 ? 1.8 : g?.cls === 'sniper' ? 0.65 : 1 })
/* 流血：溅开的血、墙和地上的痕迹、衣服上的血迹。离得太远又看不见的就不算了 */
function bleed(e, who, mine, c) {
  const far = Math.hypot(e.at[0] - stage.camera.position.x, e.at[2] - stage.camera.position.z); if (!mine) fx.body(e.at, e.dir, e.zone, amb(e.at)); if (!opt.blood || (far > 45 && e.by !== ses.me.id)) return
  const k = clamp(0.55 + e.dmg / 110, 0.6, 1.15) * (who.armor > 0 && e.zone !== 'head' ? 0.7 : 1); const g = WEAPONS[ses.state.players.find((p) => p.id === e.by)?.gun]; blood.burst(ses.world, e.at, e.dir, e.zone, glow(V(e.at), UP), k, { self: mine, ...force(g) }); c.wound(e.at, e.dir, e.zone, (e.zone === 'head' ? 0.043 : 0.085) * Math.sqrt(k) * (0.9 + Math.random() * 0.3))
}
/* 自己最近一次动静传多远：界面上的声音格和小地图上的声圈都看它 */
const loud = { far: 0, t: 0, big: 0 }
function react(e) {
  // 5v5 里自己倒下后看的是队友：他开枪、换弹、中弹都当成第一视角来表现
  const self = ses.me, me = e.t !== 'kill' ? viewer() : self, mine = e.id === me.id, who = ses.state.players[e.id - 1], c = mine ? null : chars[e.id - 2], name = (id) => (id === self.id ? s('you') : ses.state.players.find((p) => p.id === id).name)
  const at = (p, o = {}) => ({ pos: p, muffle: covered(p) ? 1500 : 0, ...o })
  if (mine && e.t !== 'step' && e.t !== 'thud') { const n = noiseOf(e, ses.state, ses.world); if (n && (loud.t <= 0 || n.far >= loud.far)) { loud.far = n.far; loud.t = 0.7 } }
  if (five.on) {                                              // 东西离手：地上的那一件从手里的位置接着飞，手做出甩出去的动作
    const id = e.t === 'drop' ? e.gun : e.t === 'bombdrop' ? 'c4' : e.out ? five.gunAt(e.out) : null, soft = !!e.out
    if (id && e.id) { const him = chars[e.id - 2]?.release(id, soft) || null, own = mine ? vm.release(id, stage.camera, stage.vcam, soft) : null; if (e.id === self.id) body.release(id, soft); five.flung(e.uid || e.out || 'bag', own || him) }
  }
  if (five.on && five.react(e, at)) { if (e.t === 'round') { corpses.clear(chars); dress(); fx.clear(); blood.clear(); hurt.wipe(true) } return }
  // 别人的动静：能传多远看 core/noise.js，和电脑对手听到的是同一套规则；静步、轻落地这类没有声音的返回 null。快到边缘时渐渐听不见
  const ear = () => { const c = stage.camera.position; return [c.x, c.y, c.z] }
  const from = (gain, o = {}) => { const n = noiseOf(e, ses.state, ses.world), h = n && heard(n, ear(), ses.world); return h?.k ? at(n.pos, { ...o, gain: gain * Math.min(1, h.k * 3.2) }) : null }
  const say = (name, a, b, o = {}) => { if (mine) audio.play(name, { gain: a, ...o }); else { const q = from(b, o); if (q) audio.play(name, q) } }
  if (e.t === 'shot') {
    strafe(e)
    const from = new THREE.Vector3(), w = WEAPONS[e.gun], quiet = w.loud < 20
    if (mine) {
      vm.fire(e.i); vm.muzzle(stage.camera, stage.vcam, from); audio.shot(e.gun); fx.light(from, quiet ? 0.4 : 1.5); body.fire(); fx.smoke(from, V(e.dir), quiet ? 0.45 : w.pellets > 1 || vm.L.kick > 2 ? 2.2 : 1, amb(e.from), me.ads, camS.heat, new THREE.Vector3(opt.side === 'left' ? -1 : 1, 0.3, 0).applyQuaternion(stage.camera.quaternion)); camS.heat = Math.min(9, (camS.heat || 0) + (w.interval > 0.4 ? 3 : 1)); camS.cool = 0
      if (me.mag < w.mag * 0.25 && me.mag > 0) audio.play('low', { gain: 0.5, rate: 1.25 - me.mag / w.mag })
      const cy = vm.L.cycle; if (cy && cy.kind !== 'bolt' && me.mag > 0) audio.play(cy.kind, { gain: 0.6, delay: Math.max(0, w.work[0] - 0.05), rate: cy.kind === 'lever' ? 1.15 : 1 })      // 栓动枪的几声由手部动作触发，见 CUE
      if (vm.L.eject) audio.play(vm.L.hull ? 'hull' : 'casing', { gain: 0.16, delay: (cy ? lerp(...w.work, 0.4) : 0) + 0.42 + Math.random() * 0.15 })
    } else {
      c.fire(); c.root.updateMatrixWorld(true); c.muzzle(from); fx.enemyFlash(from, quiet ? 0.35 : 1); fx.smoke(from, V(e.dir), quiet ? 0.45 : 1, amb(e.from), 0.8); audio.shot(e.gun, at(e.from))
      const o = stage.camera.position, d = V(e.dir), k = new THREE.Vector3().subVectors(o, from), al = k.dot(d); if (al > 1 && k.addScaledVector(d, -al).length() < 1.2 && me.alive) audio.play('whiz', { gain: 0.35 })
    }
    const q = tracerOf(w), line = { own: mine, bright: !mine || e.i % q.every === 0 }; fx.tracer(from, V(e.to), q, line)
    if (e.n && (e.mat === 'water' || e.n[1] > 0.9 && wetAt(e.to))) { fx.splash(e.to, amb(e.to), 1.3); audio.play('splash', at(e.to, { gain: 0.5, delay: 0.02 })) } else if (e.n) { fx.impact(e.to, e.n, e.mat, e.dir, amb(e.to), { light: lit(e), size: w.pellets > 1 ? 0.75 : clamp(0.78 + w.dmg[0][2] / 160, 0.9, 1.5) }); audio.play(IMPACT[e.mat] || 'stone', at(e.to, { gain: 0.95, delay: 0.02 })); if (Math.random() < (e.mat === 'metal' ? 0.3 : 0.06)) audio.play('ricochet', at(e.to, { gain: 0.3, delay: 0.03 })) }
    e.more?.forEach((r, i) => { if (r.n && (r.mat === 'water' || r.n[1] > 0.9 && wetAt(r.to))) fx.splash(r.to, amb(r.to), 0.5); else if (r.n) fx.impact(r.to, r.n, r.mat, r.dir, amb(r.to), { light: lit(r), size: 0.75, lite: true }); if (i % (mine ? 2 : 4) === 0) fx.tracer(from, V(r.to), q, line) })
  } else if (e.t === 'swing') audio.play(e.k ? 'knifeHeavy' : 'knifeSwing', mine ? { gain: 0.6 } : at(who.pos, { gain: 1.2 }))
  else if (e.t === 'cut') {
    if (e.mat === 'flesh') audio.play(e.k || e.behind ? 'knifeDeep' : 'knifeFlesh', at(e.to, { gain: mine ? 0.9 : 1.2 }))
    else if (e.mat) { fx.scratch(ses.world, e.to, e.n, e.mat, e.dir, amb(e.to), e.k, lit(e)); audio.play('knifeWall', at(e.to, { gain: mine ? 0.6 : 1 })); if (mine) vm.clang() }
  } else if (e.t === 'hit') {
    if (!e.block && e.by && (e.id === self.id || e.by === self.id)) { const q = tally[mine ? e.by : e.id] ||= { out: 0, outN: 0, in: 0, inN: 0 }; if (mine) { q.in += e.dmg; q.inN++ } else { q.out += e.dmg; q.outN++ } }
    if (e.by === me.id && !e.block) { ui.hitMark(e.zone, e.kill, e.dmg); if (!e.kill) audio.play(e.zone === 'head' ? 'head' : 'hit', { bus: 'ui', gain: e.zone === 'head' ? 0.95 : 1.35 }); if (WEAPONS[me.gun].mag) audio.play('flesh', at(e.at, { gain: 0.9 })); c.hit(e.dir, e.zone) }
    if (!e.block) bleed(e, who, mine, e.id === self.id ? body : chars[e.id - 2])
    if (e.crack) {      // 护甲被打碎
      const own = e.by === me.id && !mine; audio.crack({ mine, own, kill: e.kill, at: at(e.at) }); if (own && !e.kill) ui.cracked(); if (mine) { hurt.jolt(); ui.bare(); if (navigator.vibrate) navigator.vibrate([20, 30, 45]) }
    }
    if (mine && !e.block) { const yw = look.yaw; hurt.hit(-e.dir[0] * Math.cos(yw) + e.dir[2] * Math.sin(yw), e.dir[0] * Math.sin(yw) + e.dir[2] * Math.cos(yw), clamp(e.dmg / 90, 0, 1), opt.blood, e.kill); audio.play('hurt', { gain: 0.8 }); if (e.by) ui.from3d(ses.state.players.find((p) => p.id === e.by).pos.slice()); vm.kickR.v += (Math.random() - 0.5) * 2; vm.kickP.v -= 0.5; if (navigator.vibrate) navigator.vibrate(25) }
  } else if (e.t === 'kill') {
    if (e.by) ui.kill(name(e.by), name(e.id), e.zone === 'head', e.by === me.id, e.gun, five.on && (ses.state.players[e.by - 1].team === me.team ? 'us' : 'them'))
    if (e.by === me.id) { ui.killed(name(e.id), e.zone === 'head', me.streak, beats(me.streak)); audio.kill(me.streak, e.zone === 'head'); if (navigator.vibrate) navigator.vibrate(beats(me.streak) ? [45, 80, 45, 220, 45, 65, 220] : me.streak > 2 ? [30, 30, 45] : 35) }
    const by = ses.state.players[e.by - 1], how = { gun: e.gun || 'c4', zone: e.zone || 'body', at: e.at, heavy: !!by?.swing?.k, dist: by ? Math.hypot(by.pos[0] - who.pos[0], by.pos[2] - who.pos[2]) : 3 }
    if (c) { c.root.visible = true; c.update(who, 0, time); c.die(ses.world, who, e.dir, how); corpses.add(c); lie(c); audio.play('body', at(who.pos, { gain: 0.9, delay: 0.42 })) } else {
      camS.dead = 0.0001; camS.killer = e.by; camS.how = { gun: e.gun, head: e.zone === 'head' }; camS.tally = { ...tally[e.by] }; camS.shut = camS.out = false; audio.fall(e.zone === 'head')
      const w = { ...who, yaw: look.yaw, pitch: look.pitch }, b = camS.corpse = corpses.take(body.skin); b.revive(); b.hurts = body.hurts; b.update(w, 0, time); b.die(ses.world, w, e.dir, how); corpses.add(b); lie(b); dcam.start(stage.camera, b, by && by !== who ? by : null, e.dir, e.zone === 'head', ses.world, ses.state.players.filter((p) => p.alive && p.id !== who.id))
      audio.play('body', { gain: 0.8, delay: 0.3 }) }
    if (five.on) five.fell(who, c || camS.corpse)
  } else if (e.t === 'spawn') { if (e.id !== self.id) { rise1(e.id - 2); delete tally[e.id] } else { tally = {}; body.revive(); camS.corpse = null; ui.fallen(null); ui.blink(); audio.clear(); look.yaw = five.on && !five.duel ? (me.team === ses.state.rd.atk ? -Math.PI / 2 : Math.PI / 2) : me.yaw; look.pitch = 0; camS.dead = 0; camS.step = 0; hurt.wipe(true); audio.play('gear', { gain: 0.8 }); audio.play('draw', { gain: 0.6, delay: 0.1 }) } } else if (e.t === 'step') {
    if (mine && e.loud) { const n = noiseOf(e, ses.state, ses.world); loud.far = n.far; loud.t = 0.55 }
    const m = ground(e.pos), wet = wetAt(e.pos), n = wet ? 'stepWet' : audio.has(STEP[m]) ? STEP[m] : 'step'
    if (wet && e.loud) fx.splash(e.pos, amb(e.pos), 0.35); if (weather.on) { const p = ses.state.players.find((q) => q.id === e.id); if (p) weather.step(e.id, e.pos, Math.hypot(p.vel[0], p.vel[2]) > 0.8 ? Math.atan2(-p.vel[0], -p.vel[2]) : p.yaw, e.loud) }
    // 静步和蹲走时别人听不到，自己只剩一点鞋底的声音
    const k = [1, 1.15, 1.45][e.run || 0]; say(n, e.loud ? 0.30 * k : 0.07, 1.7 * k); if (e.loud && Math.random() < 0.45 + 0.25 * (e.run || 0)) say('gear', 0.12 * k, 0.4 * k)
    if (e.loud && e.run === 2) say('cloth', 0.16, 0.3)
  } else if (e.t === 'land') {
    if (mine) vm.onLand(e.v); if (wetAt(e.pos)) { fx.splash(e.pos, amb(e.pos), 1); say('splash', 0.5, 1) }
    const k = e.v < HARD_LAND ? 0.4 : e.v > FALL ? 1.4 : 1; { const l = LAND[ground(e.pos)]; say(audio.has(l) ? l : 'land', 0.4 * k, 1.1 * k) }
  } else if (e.t === 'reload') {
    if (mine) vm.onReload(e.empty); say('cloth', 0.5, 0.8); const w = gunOf(who); if (!w.shell && !mine) { const q = from(0.9, { delay: w.reload * 0.17 }); if (q) audio.part('magout', e.gun || w.id, q) }
  } else if (e.t === 'shell') { if (mine) vm.onShell(); say('shell', 0.6, 0.95) } else if (e.t === 'magin') {
    const w = gunOf(who); if (w.shell) { if (mine) audio.part('pump', w.id, { gain: 0.35, rate: 1.15 }) } else if (!mine) { const q = from(1.1); if (q) audio.part('magin', w.id, q) }
  } else if (e.t === 'draw') say(e.gun === 'knife' ? 'knifeDraw' : 'draw', 0.55, 0.9)
  else if (e.t === 'bolt') { if (!mine) { const w = gunOf(who), L = w.work[1] - w.work[0], q = (g, d) => from(g, { delay: d }); if (w.id === 'x50' || w.id === 'm91') for (const [n, g, u] of [['dry', 0.8, 0.05], ['bolt', 1.2, 0.36], ['slide', 1.1, 0.78]]) { const o = q(g, L * u); if (o) audio.part(n, w.id, o) } else { const o = q(1, 0); if (o) audio.play(w.id === 'l7' ? 'lever' : 'pump', o) } } }
  else if (e.t === 'spin') { if (mine) vm.onSpin(); say('gear', 0.35, 0.9, { rate: 1.25 }) }
  else if (e.t === 'overheat') { if (mine) { vm.onOverheat(); if (navigator.vibrate) navigator.vibrate([20, 40, 20]) } audio.hiss(mine ? null : who.pos); say('dry', 0.7, 0.9, { rate: 0.7 }) }
  else if (e.t === 'cooled') { if (mine) { audio.part('bolt', me.gun, { gain: 0.4, rate: 1.15 }); vm.onCooled() } }
  else if (e.t === 'dry' && mine) audio.play('dry', { gain: 0.6 })
  else if (e.t === 'jump') { if (mine) { vm.onJump(); audio.play('gear', { gain: 0.3 }) } }
  else if (e.t === 'slide') { if (mine) vm.onSlide(); say(ground(e.pos) === 'snow' ? 'skidSnow' : 'skid', 0.5, 1.5); if (wetAt(e.pos)) { fx.splash(e.pos, amb(e.pos), 1.2); say('splash', 0.45, 1) } if (ground(e.pos) === 'metal') say('stepMetal', 0.3, 1.2, { rate: 0.8 }) }
  else if (e.t === 'climb') say('climb', 0.6, 1.3)
  else if (e.t === 'go') { audio.play('go', { bus: 'ui', gain: 0.6 }); count = -1 } else if (e.t === 'end') finish()
}
/* 尸体刚倒下：血从伤口流出来（blood.js），以后都跟着它走 */
function lie(c) { if (opt.blood) blood.lie(ses.world, c) }
/* 复活：死斗里尸体还躺着，就换一个新的角色上场 */
function rise1(i) {
  const c = chars[i]; if (!c.dead) return c.revive(); if (five.on) corpses.drop(c); else if (corpses.list.includes(c)) { const n = corpses.take(c.next || c.skin); if (n === c) corpses.drop(c); chars[i] = n; n.rimU.value.copy(c.rimU.value); c.rimU.value.w = 0; if (poser === c) poser = n }
  chars[i].revive(); chars[i].setVisible(true)
}
/* 现在从谁的眼睛里看：活着是自己；阵亡后镜头飞到了就是击杀者；5v5 里再往后是队友 */
/* 死后镜头经过别人身边时，会不会钻进他身体里 */
const inside = (p, c) => Math.hypot(p.pos[0] - c.x, p.pos[2] - c.z) < 0.75 && c.y > p.pos[1] - 0.2 && c.y < p.pos[1] + 2.1
const hunter = () => (camS.dead && !dcam.lost && camS.killer ? ses.state.players.find((p) => p.id === camS.killer && p.alive) : null)
function viewer() { const h = camS.dead && dcam.inside && hunter(); return h || (five.on ? five.eye() : ses.me) }
/* 子弹扫到地上的尸体：身体会动一下，也会溅血 */
function strafe(e) {
  if (!corpses.list.length) return
  for (const r of [e, ...(e.more || [])]) { const d = r.dir, o = e.from, l = Math.hypot(r.to[0] - o[0], r.to[1] - o[1], r.to[2] - o[2]), h = corpses.ray(o, d, l); if (!h) continue; const at = o.map((v, i) => v + d[i] * h.t), w = WEAPONS[e.gun]; h.c.poke(at, d, w.cls === 'sniper' ? 2.6 : w.pellets > 1 ? 0.5 : 1.1); fx.body(at, d, 'body', amb(at)); if (opt.blood) blood.burst(ses.world, at, d, 'body', glow(V(at), UP), 0.45, force(w)) }
}
const won = () => ses.state.winner === (five.on ? ses.me.team : ses.me.id)
function finish() { game.state = 'end'; keep.clear(); audio.play(won() ? 'win' : 'lose', { bus: 'ui', gain: 0.7, delay: 0.5, fixed: true }); avatar.alive = false; if (document.pointerLockElement) document.exitPointerLock(); setTimeout(() => { if (game.state === 'end') { ui.battle(false); ui.result(ses.me, ses.state, five) } }, five.on ? 2200 : 900) }

/* ---------- 画面 ---------- */
/* 离镜头最近的几个角色在脚下留接触阴影 */
function contacts(list, eye) {
  const N = U.nxChars.value; N.forEach((v) => { v.w = 0 })
  list.map((c) => ({ c, d: c.root.position.distanceToSquared(eye) })).sort((a, b) => a.d - b.d).slice(0, N.length).forEach(({ c }, i) => { const p = c.root.position; N[i].set(p.x, p.y - (c.dead ? 0.12 : 0), p.z, c.dead ? 1 - c.goneU.value : 1) })
}
/* 近处会呼白气的人 */
const breathers = (cam, me, chars) => {
  const f = cam.getWorldDirection(new THREE.Vector3()), out = me.alive ? [{ id: me.id, own: true, run: me.run > 0.5, at: cam.position.clone().addScaledVector(f, 0.24).add(new THREE.Vector3(0, -0.13, 0)), dir: f, vel: new THREE.Vector3(...me.vel), amb: amb(me.pos) }] : []
  ses.state.players.forEach((p, i) => { if (!i || !p.alive || p === me || Math.hypot(p.pos[0] - cam.position.x, p.pos[2] - cam.position.z) > 22) return; const d = new THREE.Vector3(-Math.sin(p.yaw), 0, -Math.cos(p.yaw)); out.push({ id: p.id, run: p.run > 0.5, at: new THREE.Vector3(p.pos[0], p.pos[1] + eyeHeight(p) - 0.09, p.pos[2]).addScaledVector(d, 0.2), dir: d, vel: new THREE.Vector3(...p.vel).multiplyScalar(0.7), amb: amb(p.pos) }) })
  return out
}
/* 护膜还剩多少：最后三分之一秒散开 */
const guard = (p) => (p.alive && p.invuln > 0 && ses.state.phase === 'live' ? clamp(p.invuln / 0.33, 0, 1) : 0)
const NECK = 0.2, V3 = new THREE.Vector3(), FACE = new THREE.Vector3()
const mid = (p, t) => (!p.prev ? { ...p } : { ...p, pos: [lerp(p.prev.x, p.pos[0], t), lerp(p.prev.y, p.pos[1], t), lerp(p.prev.z, p.pos[2], t)], crouch: lerp(p.prev.crouch, p.crouch, t), ads: lerp(p.prev.ads, p.ads, t), low: lerp(p.prev.low, p.low, t), swing: p.swing && { ...p.swing, t: Math.max(0, p.swing.t - (1 - t) / 64) }, climb: p.climb && { ...p.climb, t: p.climb.t - (1 - t) / 64 }, yaw: p.prev.yaw + wrap(p.yaw - p.prev.yaw) * t, pitch: lerp(p.prev.pitch, p.pitch, t), recP: lerp(p.prev.recP, p.recP, t), recY: lerp(p.prev.recY, p.recY, t) })
/* 自己换弹、举枪时的机械声，由手部动作在碰到零件的那一刻触发 */
const CUE = { lift: ['dry', 0.42, 0.82], rack: ['bolt', 0.62, 0.96], home: ['slide', 0.55, 1.05], lock: ['drop', 0.42, 1.2], magout: ['magout', 0.55], magin: ['magin', 0.7], tap: ['gear', 0.5], bolt: ['bolt', 0.5], slide1: ['drop', 0.5], pump: ['pump', 0.5, 1.15], shell: ['shell', 0.6], lever: ['lever', 0.5], cloth: ['cloth', 0.5], click: ['dry', 0.35], twist: ['gear', 0.32, 1.3], catch: ['gear', 0.55, 1.3] }
/* 暂停时打开“敌人描边”：请一个活着的敌人站到镜头前，改颜色和粗细马上看得到；关掉后它回到原处 */
function model(cam) {
  const me = ses.me, i = ses.state.players.findIndex((p, k) => k && p.alive && !chars[k - 1].dead); if (i < 0 || !me.alive || innerWidth < innerHeight) return null
  const off = Math.atan(Math.tan(cam.fov * RAD / 2) * innerWidth / innerHeight * 0.54), right = look.yaw - off, d = [-Math.sin(right), 0, -Math.cos(right)], o = [cam.position.x, cam.position.y - 0.5, cam.position.z], far = Math.min(3.3, ses.world.raycast(o, d, 5).t - 0.5); if (far < 1.4) return null
  const x = o[0] + d[0] * far, z = o[2] + d[2] * far; return { i, s: { ...IDLE, pos: [x, ses.world.groundAt(x, z, me.pos[1] + 0.5), z], yaw: look.yaw + Math.PI - off, gaze: null, gun: gunOf(ses.state.players[i]).id } }
}
/* 阵亡时手里没有枪，贴着墙时面前站不下人：这两种情况改用主菜单的镜头来预览 */
function studied(dt, over) {
  if (game.state !== 'pause' || !over.peek || ses.me.alive && (ui.tab !== 'foe' || model(stage.camera))) return false
  if (ui.tab !== 'foe' && ui.tab !== 'hold') return false
  const c = chars.find((q, i) => !q.dead && ses.state.players[i + 1]?.alive); if (!c) return false
  const was = poser, grey = stage.dead; poser = c; stage.dead = 0; hurt.lens.visible = false; body.root.visible = false
  stage.render(time, { ...menuScene(dt, over.hand, true), ...over }); poser = was; stage.dead = grey; return true
}
function battle(dt, over) {
  const real = dt, foe = over.peek && ui.tab === 'foe'
  const playing = game.state === 'play', mv = playing ? aim() : { dx: 0, dy: 0 }, cam = stage.camera
  let t = 1, me = ses.me
  if (game.state !== 'pause') { t = ses.advance(dt, command, settle); if (ses.me.ads > 0.6 && !camS.scoped && gunOf(ses.me).scope) audio.play('scope', { gain: 0.5 }); camS.scoped = ses.me.ads > 0.6; for (const e of ses.drain()) react(e) }
  if (game.state === 'pause') { dt = 0; t = ses.acc * 64 }
  avatar.alive = me.alive; if (me.alive && picking) { picking = false; ui.picks(false) }
  if (five.on) { if (five.follow(dt, me.alive ? 0 : camS.dead ? dcam.t : 9, dcam.stay)) { if (!me.alive) { camS.dead = 0; camS.y = undefined; camS.step = 0; ui.fallen(null); ui.blink(); audio.clear() } } me = five.eye() }
  // 阵亡后：镜头离开身体时，目标就是击杀者的第一视角；飞进他眼睛以后，手里的枪、准星、声音也都换成他的
  const hunt = hunter(), fly = !!hunt && dcam.t + dt >= LEAVE; if (fly) { if (!camS.fly) { camS.fly = true; camS.y = undefined; camS.step = 0 } me = hunt } else camS.fly = false
  const watch = me !== ses.me, m = mid(me, t), gaze = watch ? { yaw: m.yaw, pitch: m.pitch } : look
  // 看别人的视角时，手里的枪只跟着他自己转头，和我的鼠标无关
  if (watch) { const o = camS.gaze?.id === me.id ? camS.gaze : gaze, k = 833; mv.dx = clamp(-wrap(gaze.yaw - o.yaw) * k, -60, 60); mv.dy = clamp(-(gaze.pitch - o.pitch) * k, -60, 60); camS.gaze = { id: me.id, yaw: gaze.yaw, pitch: gaze.pitch } } else camS.gaze = null
  if (me.use) m.work = five.work
  // 镜头：台阶平滑、后坐力直接作用于视线，准星指哪打哪
  camS.step = damp(camS.step + (me.ground && Math.abs(m.pos[1] - (camS.y ?? m.pos[1])) > 0.03 && Math.abs(m.pos[1] - (camS.y ?? 0)) < 0.5 ? (camS.y - m.pos[1]) : 0), 0, 14, dt); camS.y = m.pos[1]
  cam.position.set(m.pos[0], m.pos[1] + eyeHeight(m) + clamp(camS.step, -0.4, 0.4) + vm.land.x * 0.25, m.pos[2])
  let zoom = 1
  if (!camS.dead || fly) cam.rotation.set(gaze.pitch + m.recP * RAD * (me.alive ? 1 : 0), gaze.yaw + m.recY * RAD * (me.alive ? 1 : 0), 0, 'YXZ')
  // 奔跑、滑铲、攀爬时镜头跟着身体走：视野略微张开，滑铲侧倾，攀爬时先抬头再压过边沿；晃动幅度跟随“镜头晃动”设置
  { const al = me.alive, q = clamp(1 - m.ads * 1.4, 0, 1), cl = al && m.climb ? clamp(m.climb.t / m.climb.T, 0, 1) : 0, B = vm.bobA * opt.bob * q
    camS.wide = damp(camS.wide || 0, !al ? 0 : me.slide ? 1.6 : [0, 0.8, 2.1][me.run], me.run === 2 ? 5 : 7, dt); camS.tilt = damp(camS.tilt || 0, al && me.slide ? 1 : 0, me.slide ? 10 : 7, dt); camS.jog = damp(camS.jog || 0, al ? Math.min(1, me.run) : 0, 8, dt); camS.rush = damp(camS.rush || 0, al && me.run === 2 ? 1 : 0, me.run === 2 ? 6 : 9, dt)
    if (!camS.dead || fly) { const h = headBob(vm.bob, camS.jog, camS.rush, B, vm.gait.breath, al ? vm.gait.wind * clamp(1 - m.ads, 0, 1) : 0); cam.rotation.y += h.ry; cam.rotation.z += camS.tilt * 0.052 * q + h.rz + Math.sin(cl * Math.PI) * 0.055 * opt.bob; cam.rotation.x += (Math.sin(cl * Math.PI * 2) * 0.05 - Math.sin(cl * Math.PI) * 0.20 * clamp(1 + gaze.pitch * 1.2, 0, 1)) * Math.min(1, opt.bob) + h.rx; cam.position.y += h.y } }
  corpses.update(dt, (c) => chars.includes(c))
  for (const c of corpses.list) if (c.clack) { const p = c.gunP.toArray(); audio.thud(c.gunId, { v: c.clack, mat: ground(p) }, { pos: p, muffle: covered(p) ? 1500 : 0 }); c.clack = 0 }      // 倒下的人手里松开的枪落地
  if (camS.dead && camS.corpse) {
    camS.dead += dt; zoom = dcam.update(dt, cam, { alive: !!hunt, corpse: chars[camS.killer - 2] })
    if (dcam.out && !camS.out) { camS.out = true; hurt.wipe() }
    if (dcam.t > LEAVE && !dcam.lost && !camS.shut) { camS.shut = true; audio.play('freeze', { bus: 'ui', gain: 0.85 }) }
    if (fly && dcam.inside) { const w = gunOf(me); m.equipT = Math.max(m.equipT, w.equip * clamp(1 - (dcam.t - INSIDE + 0.1) / 0.42, 0, 1)) }      // 进到他眼里时，枪从下面举上来
  }
  const eyes = me.alive && (!camS.dead || fly && dcam.inside), seen = eyes ? me : ses.me; ui.dim(camS.dead ? dcam.dark : 0)      // eyes：现在是第一人称
  cam.rotation.z += hurt.update(dt, camS.dead ? 0 : me.hp, me.alive && !camS.dead, time)
  const b = baseFov(), a = m.ads * m.ads * (3 - 2 * m.ads) * (fly ? clamp((dcam.u - 0.8) / 0.2, 0, 1) : 1)
  camS.fov = 2 * Math.atan(Math.tan(b * RAD / 2) / lerp(1, gunOf(me).adsZoom, me.alive ? a : 0) * zoom * (1 + 0.032 * camS.wide * (1 - a))) / RAD; cam.fov = camS.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld()
  stage.vcam.fov = lerp(54, 50, a); stage.vcam.updateProjectionMatrix()
  if (keys.hit('inspect') && me.alive && !watch) vm.startInspect()
  if (!over.show) { vm.update({ ...m, yaw: gaze.yaw }, mv, cam, dt, time); vm.shield(guard(me)) }
  if (camS.heat > 0 && dt) {
    if (!gunOf(me).mag) camS.heat = 0; camS.cool += dt; if (camS.cool > 0.18) { if (camS.heat > 4 && me.alive && !over.show && m.ads < 0.5 && (camS.puff = (camS.puff || 0) - dt) <= 0) { camS.puff = 0.045; const q = new THREE.Vector3(); vm.muzzle(cam, stage.vcam, q); fx.wisp(q, amb(m.pos), Math.min(1, (camS.heat - 4) / 3)) } camS.heat -= dt * 3.5 }
  }
  // 机枪电机的声音跟着转速走；过热时枪口冒白汽
  for (const q of ses.state.players) { const own = q === me, W = WEAPONS[q.gun].spin; if (W || audio.motors?.has(q.id)) { const h = !own && W && q.spin > 0 && q.alive ? heard({ pos: q.pos, far: NOISE.spin, kind: 'spin' }, [cam.position.x, cam.position.y, cam.position.z], ses.world).k : 1; audio.motor(q.id, dt && W && q.alive ? (own ? vm.rotor.v : q.spin * (0.55 + 0.45 * q.rev)) * Math.min(1, h * 3) : 0, own ? null : q.pos, q.gun === 'h6') } }
  if (vm.steam > 0 && dt && me.alive && (camS.puff = (camS.puff || 0) - dt) <= 0) { camS.puff = 0.03; const q = new THREE.Vector3(); vm.muzzle(cam, stage.vcam, q); fx.wisp(q, amb(m.pos), Math.min(1, vm.steam) * 1.6) }
  for (const k of vm.cues.splice(0)) { const [n, g, r = 1] = CUE[k]; audio.part(n, gunOf(me).id, { gain: g, rate: r }) }
  // 自己的身体：低头能看见胸前和腿，影子投在地上。蹲下、奔跑时上身会前倾，所以按脖子的位置摆：脖子始终在眼睛后面一点，胸口不会挡到眼前
  const feet = clamp(-gaze.pitch, 0, 1.4), cast = [], own = camS.own ||= { b: 0.2, r: 0 }
  body.root.visible = eyes
  if (eyes) {
    const sy = Math.sin(gaze.yaw), cy = Math.cos(gaze.yaw)
    body.update({ ...m, yaw: gaze.yaw, pitch: Math.max(gaze.pitch, -0.45), pos: [m.pos[0] + sy * own.b - cy * own.r, m.pos[1] + camS.step, m.pos[2] + cy * own.b + sy * own.r] }, dt, time); cast.push(body)
    const n = body.rig.by.Neck.p; own.b = damp(own.b, clamp(NECK + feet * 0.05 + n.z, 0.1, 0.6), 22, dt); own.r = damp(own.r, clamp(-n.x, -0.2, 0.2), 22, dt)
  }
  // 敌人
  const show = foe && model(cam)
  ses.state.players.forEach((p, i) => {
    if (!i) return
    const c = chars[i - 1]; if (show?.i === i) { c.update(show.s, real, time); c.rimU.value.w = opt.rim === 'off' ? 0 : 0.5; c.detail(3); c.root.visible = true; cast.push(c); return }
    if (c.dead) return                                        // 倒下的归 corpses 管
    c.root.visible = p.alive && !(eyes && p === me) && !(camS.dead && !eyes && p !== hunt && inside(p, cam.position)); c.shield(guard(p)); c.rimU.value.set(...(five.on && five.rim(p) || RIM[opt.rim]), c.rimU.value.w); c.update(p.use || huddle(p, ses.state.players) ? { ...mid(p, t), low: p.use ? 0 : 1, work: p.use && five.work } : mid(p, t), dt, time); c.rimU.value.w = (opt.rim === 'off' ? 0 : 0.42) * clamp(c.root.position.distanceTo(cam.position) / 14, 0.2, 1); const far = c.root.position.distanceTo(cam.position); c.detail(far * cam.fov / baseFov(), far < 3 || V3.copy(c.root.position).sub(cam.position).dot(cam.getWorldDirection(FACE)) > far * 0.3); if (c.root.visible) cast.push(c)
  })
  for (const c of corpses.list) { const far = c.root.position.distanceTo(cam.position), ahead = V3.copy(c.root.position).sub(cam.position).dot(cam.getWorldDirection(FACE)); c.rimU.value.w = 0; c.setVisible(c.goneU.value < 1 && ahead > -1.6 && !(c === camS.corpse && camS.dead && !dcam.out && !dcam.inside)); c.detail(far * cam.fov / baseFov()); if (c.goneU.value < 0.5) cast.push(c) }
  const casters = cast.map((c) => c.root); contacts(cast, cam.position); if (five.on) casters.push(...five.shadows())
  if (weather.on) weather.update(dt, cam, breathers(cam, me, chars), fx, 1, audio)
  fx.update(dt, eyes ? vm.muzzle(cam, stage.vcam, MUZZLE) : null); audio.listener(cam); audio.space(openness(cam.position), dt, cam.position); if (dt) audio.life(dt, cam.position)
  // 快撑不住了：心跳越来越急，喘着粗气，外面的声音像隔了一层；回血以后这口气自己停下来
  const weak = me.alive && !camS.dead && me.hp <= 35 ? 1 - me.hp / 35 : -1, ache = Math.min(1, 0.35 + 0.65 * opt.pain); audio.strain(weak < 0 ? 0 : (0.45 + 0.55 * weak) * Math.min(1, opt.pain))
  if (weak < 0) { low = 0; if (pant.g) { pant.g.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.12); pant.g = null } pant.t = -1 } else if (dt) {
    if ((low -= dt) < 0) { low = lerp(0.92, 0.60, weak); audio.play('beat', { gain: lerp(0.55, 0.85, weak) * ache }); hurt.beat() }
    if (pant.t === -1) { pant.t = 0.55; audio.play('gasp', { gain: 0.9 * ache }) } else if ((pant.t -= dt) < 0) { const k = lerp(0.96, 1.12, weak); pant.g = audio.play('pant', { gain: lerp(0.7, 1.25, weak) * ache, rate: k }); pant.t = lerp(1.15, 0.92, weak) * (0.94 + Math.random() * 0.12) }
  }
  blood.update(dt)
  stage.dead = damp(stage.dead, eyes ? 0 : 0.2, 9, dt)
  // 界面
  const gap = gunOf(me).light ? innerHeight * 0.007 : Math.tan(spreadDeg(me) * RAD) / Math.tan(cam.fov * RAD / 2) * innerHeight / 2
  loud.t = Math.max(0, loud.t - dt); audio.rush(me.alive && !watch ? camS.rush || 0 : 0, me.alive ? vm.gait.wind : 0, dt)
  ui.frame(five.on ? seen : ses.me, ses.state, { by: seen, loud: loud.t > 0 ? loud.far : 0, ads: m.ads, gap, yaw: cam.rotation.y, pos: cam.position }, dt)
  const cd = Math.ceil(ses.state.phaseT)
  if (ses.state.phase === 'countdown') { if (cd !== count) { count = cd; audio.play('beep', { bus: 'ui', gain: 0.8 }) } ui.ready(cd) } else if (five.on) { const q = !ses.me.alive && camS.dead && dcam.t > 0.35 && camS.how?.gun ? ses.state.players.find((p) => p.id === camS.killer) : null; ui.fallen(q, camS.tally, q && { ...camS.how, lost: dcam.lost }, false) } else if (!ses.me.alive && game.state !== 'end') { const me = ses.me; ui.fallen(dcam.t > 0.35 ? ses.state.players.find((p) => p.id === me.killer) : null, camS.tally, { ...camS.how, lost: dcam.lost }, me.respawnT < MATCH.respawn - MATCH.skip, me.respawnT); const on = dcam.t > 0.35; if (on !== picking) { picking = on; ui.picks(on) } ui.big('') } else ui.big('')
  ui.board(keys.on('board'), ses.state, ses.me, five); if (five.on) five.ui.noise = five.watching || !me.alive ? null : loud; if (five.on) five.frame(dt, cam, game.state === 'play')
  const scoped = eyes && gunOf(me).scope && m.ads > 0.72, ahead = cam.getWorldDirection(new THREE.Vector3()).setY(0).normalize()
  alive.update(dt); stage.look(probes, dt)
  stage.render(time, { showView: eyes && !scoped && !over.veil && !foe, casters, near: camS.dead && !eyes && camS.corpse ? camS.corpse.root.position.clone() : new THREE.Vector3(m.pos[0], m.pos[1] + 0.6, m.pos[2]), far: new THREE.Vector3(m.pos[0], m.pos[1] + 1, m.pos[2]).addScaledVector(ahead, 9), ...over })
}
const IDLE = { pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, pitch: 0, crouch: 0, ads: 0, ground: true, reloadT: 0 }
/* 主菜单的镜头：人物胯部以上占满右半边，侧身抱枪、看着镜头；机位和站位每张地图单独选（core/maps 的 menu），左边要留出干净的背景放标题。
 * 鼠标移动时镜头和视线跟着轻轻偏一点 */
function menuScene(dt, hand = false, peek = false) {
  const cam = stage.camera, w = innerWidth / innerHeight, t = time * 0.07, tall = w < 1, M = layoutOf(mapId).menu, [mx, my] = lobby.update(dt, time)
  const D = tall ? 4.6 : peek ? 3.4 : 2.75, yw = M.yaw + Math.sin(t) * 0.03 - mx * 0.035, sx = -Math.sin(yw), sz = -Math.cos(yw)
  cam.position.set(IDLE.pos[0] + sx * D, IDLE.pos[1] + (tall ? 1.24 : 1.36) + Math.sin(t * 0.7) * 0.02 + my * 0.03, IDLE.pos[2] + sz * D)
  cam.fov = 28; const at = tall ? 0 : peek ? 0.6 : clamp(0.30 + w * 0.05, 0.36, 0.42), off = at * w * Math.tan(cam.fov * RAD / 2) * D      // at：人物偏离画面中心多少（半宽为 1）
  cam.lookAt(IDLE.pos[0] - sz * off, IDLE.pos[1] + (tall ? 0.97 : 1.3), IDLE.pos[2] + sx * off); cam.updateProjectionMatrix(); cam.updateMatrixWorld()
  const turn = 0.62; IDLE.yaw = M.yaw + turn; IDLE.gaze = [-turn + 0.10 - mx * 0.10 + Math.sin(time * 0.23) * 0.03, 0.06 + my * 0.05]; IDLE.low = 1; IDLE.pitch = 0; IDLE.gun = prefs.loadout[0]
  poser.root.visible = true; poser.rimU.value.w = opt.rim === 'off' || !(hand || ui.tab === 'foe' && peek) ? 0 : 0.5; poser.detail(3); poser.update(IDLE, dt, time)
  contacts([poser], cam.position); if (weather.on) weather.update(dt, cam, [{ id: 0, at: cam.position.clone().lerp(poser.root.position.clone().setY(cam.position.y + 0.1), 0.86), dir: new THREE.Vector3(-Math.sin(IDLE.yaw), 0, -Math.cos(IDLE.yaw)), vel: new THREE.Vector3(), amb: 0.6 }], fx, 1); fx.update(dt); alive.update(dt); stage.look(probes, dt)
  // 调持枪位置时，在菜单里也把枪拿出来
  if (hand) { stage.vcam.fov = 54; stage.vcam.updateProjectionMatrix(); vm.update({ gun: prefs.loadout[0], mag: 1, pos: IDLE.pos, vel: [0, 0, 0], yaw: 0, crouch: 0, ads: 0, ground: true, reloadT: 0, equipT: 0 }, { dx: 0, dy: 0 }, cam, dt, time); vm.cues.length = 0 }
  return { showView: hand, casters: [poser.root], near: new THREE.Vector3(IDLE.pos[0], IDLE.pos[1] + 0.9, IDLE.pos[2]), focus: peek ? null : () => lobby.render(poser.root, D, cam) }      // 调画面的设置页要看清背景，不打棚灯
}
function frame(now) {
  requestAnimationFrame(frame)
  if (window.__nx?.frozen || game.state === 'load') { last = now; return }
  if (opt.cap && now - last < 1000 / opt.cap - 1.5) return
  step(Math.min(0.1, (now - last) / 1000 || 0.016), now - last); last = now
}
/* 面板打开时世界虚化；选枪页在面板留出的空位里展示真实的枪 */
let veil = 0
function overlay(dt) {
  const v = ui.view, on = v === 'pause' || v === 'arsenal' || v === 'settings' || v === 'credits' || v === 'end', peek = ui.peeks()
  document.body.classList.toggle('open', on); document.body.classList.toggle('hudon', v === 'settings' && ui.tab === 'general')      // 面板打开时收起战斗界面，只有调界面大小时留着看
  // 调持枪位置时把枪挪到面板右边，别被选项挡住
  if (peek && ui.tab === 'hold' && innerWidth > innerHeight) stage.vcam.setViewOffset(innerWidth, innerHeight, -innerWidth * (opt.side === 'left' ? 0.5 : 0.1), 0, innerWidth, innerHeight); else if (stage.vcam.view?.enabled) stage.vcam.clearViewOffset()
  veil = on && !peek ? Math.min(1, veil + dt * 6) : Math.max(0, veil - dt * 7); if (v !== 'arsenal') return { veil, peek, hand: peek && ui.tab === 'hold' }
  const r = ui.stand(); const w = innerWidth, h = innerHeight; return { veil, spot: [(r.left + r.width / 2) / w, 1 - (r.top + r.height * 0.5) / h, h / w, Math.min(1, veil)], show: (cam) => vm.show(ui.shown, r, ui.spin, cam, SUN_DIR, studio(), dt) }
}
/* 展示台的环境光取地图里人物站位的那一份 */
const studio = () => { const o = Array.from({ length: 6 }, () => new THREE.Vector3()); probes.sample(IDLE.pos[0], IDLE.pos[2], o, IDLE.pos[1]); for (const v of o) v.multiplyScalar(1.7); return o }
function step(dt, ms = 16) {
  time += dt; touch.update(); const over = overlay(dt)
  if (game.state === 'menu') stage.render(time, { ...menuScene(dt, over.hand, over.peek), ...over }); else if (!studied(dt, over)) battle(dt, over)
  input.endFrame(); keys.end(); ui.demo(time); if (inMatch()) keep.tick(dt, record)
  fpsN++; fpsT += ms; if (fpsT > 500) { ui.fps(Math.round(fpsN * 1000 / fpsT)); fpsN = fpsT = 0 }
  if (ms < 250) stage.adapt(ms)
}
// 自动测试用的把手：冻结循环后可逐帧推进
window.__nx = { frozen: false, step, game, look, input, rayPlayer, get ses() { return ses }, get five() { return five }, get stage() { return stage }, get vm() { return vm }, get chars() { return chars }, get corpses() { return corpses }, get dcam() { return dcam }, get camS() { return camS }, get body() { return body }, get blood() { return blood }, get hurt() { return hurt }, get lobby() { return lobby }, get fx() { return fx }, react, IDLE, prefs, ui, start, audio }
boot()
