/* 按键绑定 → 动作。键盘、鼠标侧键、滚轮一视同仁；触屏按钮的状态由 touch.js 提供。 */
import { input } from '../../src/input.js'
import { binds } from './options.js'
import { touch } from './touch.js'

const held = new Set(), fresh = new Set()
const match = (set, a) => binds[a].some((c) => c && (keys.safe || !/^Control/.test(c)) && (set.has(c) || (c === 'Wheel' && (set.has('WheelUp') || set.has('WheelDown')))))

/* 浏览器快捷键会不会抢走 Ctrl：苹果电脑用的是 Command，一直没事；其他电脑要等全屏并锁住键盘 */
const MAC = /Mac/.test(navigator.platform)

export const keys = {
  safe: MAC, guard(on) { this.safe = MAC || on },
  on: (a) => touch.on(a) || match(held, a) || match(fresh, a),
  hit: (a) => touch.hit(a) || match(fresh, a),
  /* 滚轮这一帧往哪边转；一帧里转了也只算一格 */
  wheel: () => (fresh.has('WheelUp') ? -1 : fresh.has('WheelDown') ? 1 : 0),
  end() { fresh.clear(); touch.end() },
  clear() { held.clear(); fresh.clear() },
}
const press = (c) => { held.add(c); fresh.add(c) }
addEventListener('keydown', (e) => { if (!e.repeat) press(e.code) })
addEventListener('keyup', (e) => held.delete(e.code))
addEventListener('mousedown', (e) => { if (input.locked && !input.touch) { press('Mouse' + e.button); if (e.button > 2) e.preventDefault() } })
addEventListener('mouseup', (e) => { held.delete('Mouse' + e.button); if (input.locked && e.button > 2) e.preventDefault() })      // 侧键默认是浏览器的前进后退
addEventListener('wheel', (e) => { if (input.locked) fresh.add(e.deltaY < 0 ? 'WheelUp' : 'WheelDown') }, { passive: true })
addEventListener('blur', () => keys.clear())

/* 键名：界面上显示的样子 */
const NAME = { Space: ['空格', 'Space', 'Espacio'], Mouse0: ['左键', 'LMB', 'Clic izq.'], Mouse1: ['中键', 'MMB', 'Clic central'], Mouse2: ['右键', 'RMB', 'Clic der.'], Mouse3: ['侧键 1', 'Mouse 4', 'Ratón 4'], Mouse4: ['侧键 2', 'Mouse 5', 'Ratón 5'], Wheel: ['滚轮', 'Wheel', 'Rueda'], WheelUp: ['滚轮上', 'Wheel up', 'Rueda arriba'], WheelDown: ['滚轮下', 'Wheel down', 'Rueda abajo'] }
const SIGN = { Escape: 'Esc', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`', CapsLock: 'Caps' }
export function keyName(c, lang) {
  if (NAME[c]) return NAME[c][lang === 'zh' ? 0 : lang === 'es' ? 2 : 1]
  return SIGN[c] || c.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ').replace(/^Control/, 'Ctrl').replace(/^(Ctrl|Shift|Alt|Meta)(Left|Right)$/, (_, k, d) => (d === 'Left' ? k : k + ' R'))
}
