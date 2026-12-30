/* 触屏操作：左边浮动摇杆移动，右边滑动转视角，右下角一组按钮。
 * 每根手指单独记账：按住任何一个战斗按钮以后继续拖动，也会转视角，所以开火的同时能一直调准星。
 * 原版的触屏层在 src/touch.js，两边互不影响。 */
import { input } from '../../src/input.js'
import { s } from './strings.js'
import { b as t5 } from './bomb-text.js'
import { label } from './chat-text.js'

const LOOK = 1.8                         // 手指每移动 1 像素折算成多少鼠标计数
const R = 56, FOLLOW = 1.5               // 摇杆半径；手指超出半径的这个倍数后，底座跟着走，回拉时马上有反应
const RUN = 0.62                         // 轻推（不到这么多）是静步，没有脚步声；推过了就跑
const RUSH = 1.3                         // 往上推出圈外这么多倍半径就冲刺，拉回圈里停下
const DEAD = 0.2, SLANT = Math.sin(Math.PI / 8)      // 八个方向各占 45 度，稍微推歪仍然是直走
const SLOP = 6                           // 按钮上先拖过这么多像素才开始转视角，点一下不会带偏准星
const CLUSTER = ['fire', 'aim', 'jump', 'crouch', 'reload', 'swap', 'inspect']

// 仅在主输入是触屏时启用，带触屏的笔记本仍用键鼠
const coarse = () => matchMedia('(pointer: coarse)').matches || (!matchMedia('(pointer: fine)').matches && navigator.maxTouchPoints > 0)

const ZONES = ['move', 'look']                         // 在空处轻点一下算 tap，圆盘用它换一组
const fingers = new Map(), fresh = new Set(), dirs = new Set()
let game, player, root, base, knob, live = false, lit = {}

function stick(f, x, y) {
  let dx = x - f.x, dy = y - f.y, len = Math.hypot(dx, dy)
  if (len > R * FOLLOW) { const k = 1 - R * FOLLOW / len; f.x += dx * k; f.y += dy * k; dx = x - f.x; dy = y - f.y; len = R * FOLLOW }
  touch.rush = -dy > R * (touch.rush ? 1.05 : RUSH) && -dy > Math.abs(dx) * 1.3; base.className = touch.rush ? 'rush' : len > R * DEAD && len < R * RUN ? 'hush' : ''
  const k = len > R ? R / len : 1, ux = dx / (len || 1), uy = dy / (len || 1)
  touch.push = Math.min(1, len / R); dirs.clear()
  if (touch.push > DEAD) { if (uy < -SLANT) dirs.add('fwd'); if (uy > SLANT) dirs.add('back'); if (ux < -SLANT) dirs.add('left'); if (ux > SLANT) dirs.add('right') }
  base.style.opacity = 1; base.style.transform = `translate(${f.x - R}px, ${f.y - R}px)`; knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`
}
function drop(id) {
  const f = fingers.get(id); if (!f) return
  fingers.delete(id); if (f.act === 'move') { dirs.clear(); touch.push = 0; touch.rush = false; base.style.opacity = 0 }
}
function release() { for (const id of [...fingers.keys()]) drop(id); fresh.clear() }

function down(e) {
  const act = e.target.dataset?.btn || e.target.dataset?.zone; if (!act || !live) return
  e.preventDefault()
  if (act === 'pause') return game.pause()
  if (act === 'move' && [...fingers.values()].some((f) => f.act === 'move')) return
  const f = { act, x: e.clientX, y: e.clientY, look: act === 'look', wait: CLUSTER.includes(act), t: e.timeStamp, x0: e.clientX, y0: e.clientY }
  fingers.set(e.pointerId, f); fresh.add(act); if (act === 'move') stick(f, f.x, f.y)
}
function move(e) {
  const f = fingers.get(e.pointerId); if (!f) return
  if (f.act === 'move') return stick(f, e.clientX, e.clientY)
  const dx = e.clientX - f.x, dy = e.clientY - f.y; if (f.act === 'chat') { touch.slide.x += dx; touch.slide.y += dy }
  if (f.wait) { if (Math.hypot(dx, dy) < SLOP) return; f.wait = false; f.look = true } else if (f.look && live) input.setLook(dx * LOOK, dy * LOOK)
  f.x = e.clientX; f.y = e.clientY
}

export const touch = {
  enabled: false, push: 0, RUN,          // push：摇杆推了多少，0 到 1
  rush: false,                           // 推到圈外，冲刺
  slide: { x: 0, y: 0 },                 // 按住“消息”的手指拖了多远，给圆盘用
  init(o) {
    game = o.game; player = o.player; this.enabled = coarse(); if (!this.enabled) return
    document.body.classList.add('touch'); input.enableTouch(); root = document.getElementById('touch-ui'); this.build()
    root.addEventListener('pointerdown', down); addEventListener('pointermove', move); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => { const f = fingers.get(e.pointerId); if (n === 'pointerup' && ZONES.includes(f?.act) && e.timeStamp - f.t < 260 && Math.hypot(e.clientX - f.x0, e.clientY - f.y0) < 14) fresh.add('tap'); drop(e.pointerId) })
    root.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault() }, { passive: false })      // 不让浏览器弹出放大镜、选字，也不会在松手时误点到刚打开的面板
    addEventListener('nexus-language-change', () => { this.build(); this.place() }); addEventListener('resize', () => this.place())
  },
  build() {
    const b = (act, key) => `<button class="tbtn" data-btn="${act}">${s(key)}</button>`
    root.innerHTML = `<div id="move-zone" data-zone="move"></div><div id="look-zone" data-zone="look"></div><div id="board-zone" data-btn="board"></div><div id="gun-zone" data-btn="inspect"></div><div id="joy-base"><em></em><svg viewBox="0 0 24 14"><path d="M3 12l9-8 9 8"/></svg><div id="joy-knob"></div></div>
      <div id="action-cluster">${b('fire', 'ctlFire')}${b('aim', 'ctlAim')}${b('jump', 'ctlJump')}${b('crouch', 'ctlCrouch')}${b('reload', 'ctlReload')}${b('swap', 'ctlSwitch')}</div>${b('pause', 'ctlPause')}${['use', 'arms', 'chat', 'drop'].map((k) => `<button class="tbtn b5" data-btn="${k}">${k === 'chat' ? label('chat') : t5({ use: 'use', arms: 'shop', drop: 'give' }[k])}</button>`).join('')}`
    base = root.querySelector('#joy-base'); knob = root.querySelector('#joy-knob')
  },
  /* 弹药数字那一块点一下就检视手里的枪，跟着界面大小和横竖屏走 */
  place() {
    const a = document.getElementById('ammo').getBoundingClientRect(), z = root.querySelector('#gun-zone').style, w = Math.max(96, a.width + 20), h = Math.max(48, a.height + 14)
    z.left = `${a.left + (a.width - w) / 2}px`; z.top = `${Math.min(innerHeight - h, a.top + (a.height - h) / 2)}px`; z.width = `${w}px`; z.height = `${h}px`
  },
  /* 每帧一次：暂停时放开所有手指；阵亡时只是不起作用，没松开的摇杆重生后接着用 */
  update() {
    if (!this.enabled) return
    if (game.state !== 'play' && fingers.size) release()
    const on = game.state === 'play' && player.alive; if (on !== live) { live = on; fresh.clear(); root.classList.toggle('active', on); if (on) this.place() }
    for (const e of root.querySelectorAll('.tbtn')) e.classList.toggle('on', this.on(e.dataset.btn) || !!lit[e.dataset.btn])
  },
  /* 开着的状态（瞄准、下蹲）让按钮保持亮着 */
  light(state) { if ((state.blade !== lit.blade || state.both !== lit.both) && root) for (const [k, name] of [['aim', state.blade ? 'ctlStab' : state.both ? 'ctlTri' : 'ctlAim'], ['fire', state.blade ? 'ctlSlash' : 'ctlFire']]) root.querySelector(`[data-btn=${k}]`).textContent = s(name); lit = state },
  on(a) { if (!live) return false; if (dirs.has(a) || fresh.has(a)) return true; for (const f of fingers.values()) if (f.act === a) return true; return false },
  hit: (a) => live && fresh.has(a),
  end() { fresh.clear() },
}
