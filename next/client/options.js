/* 玩家可调的全部选项：默认值、合法范围、按键绑定和设置页的排布都在这里，界面照着 PAGES 生成。
 * 灵敏度、视野、音量等老选项仍存在 settings 里，两边用 get/set 统一读写。 */
import { settings } from '../../src/config.js'

export const opt = {
  // 操作
  dpi: 800, sensAds: 1, sensScope: 1, adsMode: 'hold', adsTouch: 'tap', crouchMode: 'hold', walkMode: 'hold', runMode: 'tap', assist: true, btnSize: 1, btnAlpha: 1,
  // 准星
  xLen: 7, xWide: 2, xGap: 3, xAlpha: 1, xDot: 0, xEdge: 1, xEdgeA: 0.55, xDyn: true, xAds: false,
  // 画面
  res: 100, cap: 0, adapt: true, bright: 1, sharp: 0.45, bloom: true, rays: true, grain: true, shadow: 'auto', mirror: 'auto', aa: 'auto', full: false,
  // 武器位置
  side: 'right', gunX: 0, gunY: 0, gunZ: 0, bob: 1,
  // 界面
  hud: 1, feed: true, marker: true, dmg: false, rim: 'red', rimW: 'normal', blood: true, pain: 1,
  // 声音
  hrtf: true, volVoice: 0.9,
}
export const DEFAULTS = Object.freeze({ ...opt })
/* 数值范围：[最小, 最大, 步长]；枚举：可选值 */
export const RANGE = {
  sens: [0.05, 5, 0.01], touchSens: [0.2, 3, 0.05], fov: [80, 115, 1], volume: [0, 1, 0.01], volSfx: [0, 1, 0.01], volUI: [0, 1, 0.01], volMusic: [0, 1, 0.01], volVoice: [0, 1, 0.01],
  dpi: [100, 6400, 50], sensAds: [0.3, 2, 0.01], sensScope: [0.3, 2, 0.01], btnSize: [0.75, 1.4, 0.05], btnAlpha: [0.3, 1.6, 0.05],
  xLen: [0, 20, 1], xWide: [1, 6, 1], xGap: [0, 14, 1], xAlpha: [0.2, 1, 0.05], xDot: [0, 6, 1], xEdge: [0, 3, 1], xEdgeA: [0.1, 1, 0.05],
  res: [50, 150, 5], bright: [0.7, 1.5, 0.02], sharp: [0, 1, 0.05], gunX: [-3, 3, 0.25], gunY: [-3, 3, 0.25], gunZ: [-3, 3, 0.25], bob: [0, 1.5, 0.05], hud: [0.75, 1.3, 0.05], pain: [0, 1, 0.05],
}
export const ENUM = {
  adsMode: ['hold', 'tap'], adsTouch: ['hold', 'tap'], crouchMode: ['hold', 'tap'], walkMode: ['hold', 'tap'], runMode: ['tap', 'hold', 'auto'], cap: [0, 60, 90, 120, 144, 240], shadow: ['auto', 'high', 'medium', 'low'], mirror: ['auto', 'on', 'off'], aa: ['auto', '4', '2', '0'], side: ['right', 'left'], rim: ['red', 'purple', 'yellow', 'green', 'cyan', 'pink', 'off'], rimW: ['thin', 'normal', 'thick'],
}
/* 改了要重新载入页面才生效的选项 */
export const RELOAD = ['shadow', 'mirror', 'aa']
/* 灵敏度为 1 时，每次鼠标计数转过的角度 */
export const YAW = 0.0022 * 180 / Math.PI
export const RIM = { red: [1, 0.10, 0.06], purple: [0.72, 0.12, 1], yellow: [1, 0.82, 0.05], green: [0.12, 1, 0.10], cyan: [0.03, 0.85, 1], pink: [1, 0.16, 0.55], off: [0, 0, 0] }
/* 设置页色块的颜色，和画面里看到的差不多 */
export const RIM_CSS = { red: '#ff4a30', purple: '#c04dff', yellow: '#ffd92e', green: '#4dff45', cyan: '#3fe6ff', pink: '#ff5fae', off: 'transparent' }

export const get = (k) => (k in opt ? opt[k] : settings[k])
export function set(k, v) {
  const r = RANGE[k], o = k in opt ? opt : settings
  if (r) { v = +v; if (!Number.isFinite(v)) return; v = Math.min(r[1], Math.max(r[0], v)) } else if (ENUM[k]) { v = ENUM[k].find((x) => String(x) === String(v)); if (v === undefined) return } else if (typeof o[k] === 'boolean') v = !!v
  o[k] = v
}
export function loadOptions(d) { if (d && typeof d === 'object') for (const k in opt) if (typeof d[k] === typeof opt[k]) set(k, d[k]) }

/* ---------- 按键 ---------- */
export const ACTIONS = ['fwd', 'back', 'left', 'right', 'jump', 'sprint', 'crouch', 'walk', 'fire', 'aim', 'reload', 'slot1', 'slot2', 'slot3', 'slot4', 'swap', 'arms', 'inspect', 'board', 'use', 'drop', 'ready', 'chat']
const KEYS = { fwd: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], jump: ['Space', ''], sprint: ['ShiftLeft', ''], crouch: ['KeyC', 'ControlLeft'], walk: ['AltLeft', ''], fire: ['Mouse0', ''], aim: ['Mouse2', ''], reload: ['KeyR', ''], slot1: ['Digit1', ''], slot2: ['Digit2', ''], slot3: ['Digit3', ''], slot4: ['Digit4', ''], swap: ['KeyQ', 'Wheel'], arms: ['KeyB', ''], inspect: ['KeyY', ''], board: ['Tab', ''], use: ['KeyF', ''], drop: ['KeyG', ''], ready: ['KeyP', ''], chat: ['KeyT', ''] }
export const binds = structuredClone(KEYS)
export function resetBinds() { Object.assign(binds, structuredClone(KEYS)) }
export function loadBinds(d) {
  if (!d || typeof d !== 'object') return
  // 旧存档里 Shift 是静步：没改过的换成新的默认键，自己改过的保留
  if (!d.sprint) { d = { ...d }; const same = (a, v) => Array.isArray(d[a]) && d[a].join() === v; if (same('walk', 'ShiftLeft,')) d.walk = KEYS.walk; if (same('crouch', 'ControlLeft,KeyC')) d.crouch = KEYS.crouch; const used = ACTIONS.flatMap((a) => d[a] || []); d.sprint = KEYS.sprint.map((c) => (used.includes(c) ? '' : c)) }
  // 拾取从 E 换到了 F：没改过的跟着换
  if (!d.slot4 && Array.isArray(d.use) && d.use.join() === 'KeyE,' && !ACTIONS.some((a) => a !== 'use' && d[a]?.includes?.('KeyF'))) d = { ...d, use: KEYS.use }
  // 后来新增的动作：默认键已经被玩家用在别处时留空
  { const used = ACTIONS.flatMap((a) => (Array.isArray(d[a]) ? d[a] : [])); for (const a of ['slot3', 'slot4', 'use', 'drop', 'ready', 'chat']) if (!d[a]) binds[a] = KEYS[a].map((c) => (used.includes(c) ? '' : c)) }
  for (const a of ACTIONS) if (Array.isArray(d[a]) && d[a].length === 2 && d[a].every((x) => typeof x === 'string' && /^[A-Za-z0-9]{0,24}$/.test(x))) binds[a] = [...d[a]]
}
/* 绑定一个键：别的动作占用着就让给新的，返回被抢走的动作名 */
export function bind(action, i, code) {
  let lost = null
  if (code) for (const a of ACTIONS) binds[a].forEach((c, j) => { if ((a !== action || j !== i) && (c === code || (c === 'Wheel' && code.startsWith('Wheel')) || (code === 'Wheel' && c.startsWith('Wheel')))) { binds[a][j] = ''; if (a !== action) lost = a } })
  binds[action][i] = code; return lost
}

/* ---------- 准星代码：可以复制给别人 ---------- */
const XK = ['xLen', 'xWide', 'xGap', 'xAlpha', 'xDot', 'xEdge', 'xEdgeA', 'xDyn', 'xAds']
export const crossCode = () => ['NX1', settings.crossColor.slice(1), ...XK.map((k) => (typeof opt[k] === 'boolean' ? +opt[k] : Math.round(opt[k] * (RANGE[k][2] < 1 ? 100 : 1))))].join('-')
export function readCross(code) {
  const p = String(code).trim().split('-'); if (p[0] !== 'NX1' || p.length !== XK.length + 2 || !/^[0-9a-f]{6}$/i.test(p[1]) || p.slice(2).some((x) => !/^\d{1,3}$/.test(x))) return false
  settings.crossColor = '#' + p[1].toLowerCase(); XK.forEach((k, i) => { const v = +p[i + 2]; if (typeof opt[k] === 'boolean') opt[k] = v === 1; else set(k, RANGE[k][2] < 1 ? v / 100 : v) }); return true
}
export const CROSSES = ['NX1-ffffff-7-2-3-100-0-1-55-1-0', 'NX1-4df3ff-4-2-2-100-0-1-60-0-0', 'NX1-6bff7a-0-1-0-100-3-1-70-0-0', 'NX1-ffe14d-5-1-3-100-1-0-55-1-0', 'NX1-ff7ad9-10-2-5-100-2-1-55-1-0']
/* 把准星画进一个容器：四条线加一个点。gap 是散布撑开的像素 */
export function drawCross(el, gap) {
  while (el.children.length < 5) el.append(document.createElement('i'))
  const g = Math.round(opt.xGap + (opt.xDyn ? gap : 0)), L = opt.xLen, W = opt.xWide, D = opt.xDot, e = opt.xEdge ? `box-shadow:0 0 0 ${opt.xEdge}px rgba(0,0,0,${opt.xEdgeA});` : ''
  el.style.color = settings.crossColor; el.style.opacity = opt.xAlpha
  ;[[-g - L, -W / 2, L, W], [g, -W / 2, L, W], [-W / 2, -g - L, W, L], [-W / 2, g, W, L], [-D / 2, -D / 2, D, D]].forEach(([x, y, w, h], i) => { el.children[i].style.cssText = w && h ? `left:${x}px;top:${y}px;width:${w}px;height:${h}px;${e}` : 'display:none' })
}

/* ---------- 设置页排布 ----------
 * 分页照主流 FPS 的习惯：常规、鼠标（触屏设备是触屏）、按键、准星、敌人描边、持枪视角、画面、声音，一页只管一件事。
 * 每行：[键, 种类]；种类 r 滑条、b 开关、e 枚举、c 颜色，其余由界面单独处理。when: touch / mouse / post 表示只在触屏、键鼠、中高画质下出现。
 * 按键页的 holds 是普通选项，其余组写动作名；FIXED 是改不了的键，只列出来给玩家看 */
export const FIXED = { menu: 'Escape' }
export const PAGES = [
  { id: 'general', groups: [['game', [['lang', 'x'], ['blood', 'b'], ['pain', 'r']]], ['info', [['hud', 'r'], ['feed', 'b'], ['marker', 'b'], ['dmg', 'b']]]] },
  { id: 'mouse', when: 'mouse', groups: [['sens', [['sens', 'r'], ['sensAds', 'r'], ['sensScope', 'r'], ['invertY', 'b']]], ['ruler', [['dpi', 'r'], ['turn', 'x']]]] },
  { id: 'touch', when: 'touch', groups: [['sens', [['touchSens', 'r'], ['sensAds', 'r'], ['sensScope', 'r'], ['invertY', 'b'], ['assist', 'b']]], ['buttons', [['adsTouch', 'e'], ['btnSize', 'r'], ['btnAlpha', 'r']]]] },
  { id: 'keys', when: 'mouse', groups: [['holds', [['adsMode', 'e'], ['runMode', 'e'], ['crouchMode', 'e'], ['walkMode', 'e']]], ['move', ['fwd', 'back', 'left', 'right', 'jump', 'sprint', 'crouch', 'walk']], ['fight', ['fire', 'aim', 'reload', 'slot1', 'slot2', 'slot3', 'swap', 'inspect']], ['other', ['arms', 'board', 'menu']], ['bomb', ['use', 'slot4', 'drop', 'ready', 'chat']]] },
  { id: 'cross', groups: [['lines', [['xLen', 'r'], ['xWide', 'r'], ['xGap', 'r'], ['xAlpha', 'r'], ['xDyn', 'b'], ['xAds', 'b']]], ['dot', [['xDot', 'r'], ['xEdge', 'r'], ['xEdgeA', 'r']]]] },
  { id: 'foe', groups: [['foe', [['rim', 'c'], ['rimW', 'e']]]] },
  { id: 'hold', groups: [['hands', [['side', 'e'], ['gunX', 'r'], ['gunY', 'r'], ['gunZ', 'r'], ['bob', 'r']]]] },
  { id: 'video', groups: [['screen', [['full', 'x', 'mouse'], ['fov', 'r'], ['bright', 'r'], ['cap', 'e'], ['showFps', 'b']]], ['quality', [['quality', 'x'], ['res', 'r'], ['adapt', 'b'], ['sharp', 'r', 'post']]],
    ['detail', [['shadow', 'e'], ['mirror', 'e', 'post'], ['aa', 'e', 'post'], ['bloom', 'b', 'post'], ['rays', 'b', 'post'], ['grain', 'b', 'post']]]] },
  { id: 'sound', groups: [['mix', [['volume', 'r'], ['volSfx', 'r'], ['volUI', 'r'], ['volVoice', 'r'], ['volMusic', 'r']]], ['space', [['hrtf', 'b']]]] },
]
