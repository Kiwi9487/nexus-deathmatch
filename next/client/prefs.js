/* 设置：起点沿用原版的存档（灵敏度、语言、音量…），但只写自己的键，不影响线上原版 */
import { loadSettings, settings } from '../../src/config.js'
import { DEFAULT_MAP, MAPS } from '../core/maps/index.js'
import { BOMB_MAPS } from '../core/maps/bomb.js'
import { DUEL_MAPS } from '../core/maps/duel.js'
import { binds, loadBinds, loadOptions, opt, set } from './options.js'
import { DEFAULT_LOADOUT, validLoadout } from '../core/weapons.js'
import { keep } from './keep.js'
const KEY = 'nexus-next-settings'
const FIELDS = ['lang', 'touchSens', 'sens', 'fov', 'volume', 'volSfx', 'volUI', 'volMusic', 'crossColor', 'showCross', 'invertY', 'showFps']
export const prefs = { mode: 'dm', long: false, duo: false, level: 'normal', quality: 'auto', map: DEFAULT_MAP, crowd: {}, loadout: [...DEFAULT_LOADOUT] }
/* 试玩文件可以只带一种模式，见 tools/standalone.mjs */
export const ONLY = globalThis.__nxOnly || ''
/* 现在要玩的地图：5v5 和单挑各用自己的一套 */
const OWN = { bomb: BOMB_MAPS, duel: DUEL_MAPS }
export const place = () => (OWN[prefs.mode] ? Object.keys(OWN[prefs.mode])[0] : prefs.map)
export const layoutOf = (id) => MAPS[id] || BOMB_MAPS[id] || DUEL_MAPS[id]
/* 每张地图各记各的敌人数量 */
export const enemies = () => { const m = MAPS[prefs.map], n = prefs.crowd[prefs.map]; return m.enemies.includes(n) ? n : m.crowd }

export function loadPrefs() {
  const had = (() => { try { return !!localStorage.getItem('nexus-dm-settings') } catch { return false } })()
  loadSettings(); settings.showFps = false
  if (!had) settings.sens = 0.45      // 800 DPI 下转一圈约 20 厘米，原版的 1.0 对新玩家太快
  if (!had) { const l = (navigator.language || 'en').slice(0, 2); settings.lang = ['zh', 'es'].includes(l) ? l : 'en' }
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || '{}')
    for (const k of FIELDS) if (k in d && typeof d[k] === typeof settings[k]) settings[k] = d[k]
    for (const k in prefs) if (typeof d[k] === typeof prefs[k]) prefs[k] = d[k]
    // 以前触屏灵敏度还要乘上鼠标灵敏度：调过的人换算成新刻度，手感不变
    if (d.touchSens && d.touchSens !== 1 && !d.opt?.adsTouch) set('touchSens', d.touchSens * settings.sens * 1.2)
    loadOptions(d.opt); loadBinds(d.binds)
    if (!validLoadout(prefs.loadout)) prefs.loadout = [...DEFAULT_LOADOUT]
    if (!['easy', 'normal', 'hard', 'elite'].includes(prefs.level)) prefs.level = 'normal'
    if (!MAPS[prefs.map]) prefs.map = DEFAULT_MAP
    if (!OWN[prefs.mode]) prefs.mode = 'dm'
  } catch { /* 存档损坏时用默认值 */ }
  if (ONLY) prefs.mode = ONLY
}
export function savePrefs() {
  try { localStorage.setItem(KEY, JSON.stringify({ ...Object.fromEntries(FIELDS.map((k) => [k, settings[k]])), ...prefs, opt, binds })) } catch { /* 隐私模式 */ }
}
export function pickTier() {
  const q = new URLSearchParams(location.search).get('q')
  return keep.limit(['high', 'medium', 'low'].includes(q) ? q : prefs.quality !== 'auto' ? prefs.quality : guess())
}
function guess() {
  const coarse = matchMedia('(pointer: coarse)').matches
  if (coarse || navigator.deviceMemory <= 4) return 'low'      // 内存 4 GB 以下的电脑放不下高清贴图
  const c = document.createElement('canvas').getContext('webgl2'), e = c?.getExtension('WEBGL_debug_renderer_info'), n = e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''
  c?.getExtension('WEBGL_lose_context')?.loseContext()
  if (/swiftshader|llvmpipe|software|basic render/i.test(n)) return 'low'
  if (/intel|uhd|iris|mali|adreno/i.test(n) && !/arc/i.test(n)) return 'medium'
  return 'high'
}
