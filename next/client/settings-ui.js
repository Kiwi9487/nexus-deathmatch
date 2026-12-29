/* 设置页：左边分页，中间选项，右边实时预览。改动立刻生效；只有画质那几项要重新载入，攒着等玩家点“应用”。
 * 混入 UI 类使用（this 就是界面对象） */
import { keep } from './keep.js'
import { LANGUAGES } from '../../src/i18n.js'
import { settings } from '../../src/config.js'
import { TIERS } from './render.js'
import { TEXT } from './options-text.js'
import { ACTIONS, CROSSES, DEFAULTS, ENUM, FIXED, PAGES, RANGE, RELOAD, RIM, RIM_CSS, YAW, bind, binds, crossCode, drawCross, get, opt, readCross, resetBinds, set } from './options.js'
import { keyName } from './binds.js'
import { prefs, savePrefs } from './prefs.js'
import { MAPS } from '../core/maps/index.js'
import { imageUrl } from './assets.js'
import { s } from './strings.js'

const $ = (q, r = document) => r.querySelector(q)
const T = () => TEXT[settings.lang] || TEXT.en
const touchy = () => document.body.classList.contains('touch')
const shown = (when) => !when || (when === 'touch' ? touchy() : when === 'mouse' ? !touchy() : TIERS[document.body.dataset.tier]?.post !== false)
/* 这几页要看着画面调，右边不虚化 */
const PEEK = ['general', 'foe', 'hold', 'video']
const Q = (k) => s('quality' + k[0].toUpperCase() + k.slice(1))
const SWATCH = ['#ffffff', '#4df3ff', '#6bff7a', '#ffe14d', '#ff7ad9', '#ff5040']
/* 数值怎么显示：[倍数, 小数位, 单位] */
const PCT = [100, 0, '%']
const FMT = { sens: [1, 2, ''], volume: PCT, volSfx: PCT, volUI: PCT, volMusic: PCT, volVoice: PCT, xAlpha: PCT, xEdgeA: PCT, btnSize: PCT, btnAlpha: PCT, bob: PCT, pain: PCT, hud: PCT, bright: PCT, sharp: PCT, res: [1, 0, '%'], fov: [1, 0, '°'], sensAds: [1, 2, '×'], sensScope: [1, 2, '×'], touchSens: [1, 2, ''], gunX: [1, 2, ' cm'], gunY: [1, 2, ' cm'], gunZ: [1, 2, ' cm'] }
const fmt = (k) => FMT[k] || [1, 0, '']
const show = (k) => { const [m, d, u] = fmt(k); return (get(k) * m).toFixed(d) + u }
const label = (k, t = T()) => `<span>${t.o[k]}${t.h[k] ? `<small>${t.h[k]}</small>` : ''}</span>`

export const SettingsPage = {
  settings(from) { this.from = from; this.view = 'settings'; this.tab ||= 'general'; this.el.panel.hidden = false; this._paint() },
  peeks() { return this.view === 'settings' && PEEK.includes(this.tab) },
  page(id) { this.tab = id; this._stopBind(); this._paint() },
  _seg2(k) { const t = T(); return this._seg('opt', ENUM[k].map((v, i) => [k + '.' + v, t.v[k][i]]), k + '.' + get(k)) },
  _row([k, kind, when]) {
    if (!shown(when)) return ''
    const t = T()
    if (kind === 'r') {
      const [a, b, st] = RANGE[k], [m] = fmt(k)
      return `<div class="row">${label(k)}<label><input type="range" aria-label="${t.o[k]}" data-set="${k}" min="${a * m}" max="${b * m}" step="${k === 'sens' ? 'any' : st * m}" value="${get(k) * m}"><input class="num" type="text" inputmode="decimal" aria-label="${t.o[k]}" data-num="${k}" value="${show(k)}"></label></div>`
    }
    if (kind === 'b') return `<div class="row">${label(k)}${this._seg('opt', [[k + '.1', s('on')], [k + '.', s('off')]], k + '.' + (get(k) ? 1 : ''))}</div>`
    if (kind === 'e') return `<div class="row">${label(k)}${this._seg2(k)}</div>`
    if (kind === 'c') return `<div class="row">${label(k)}<div class="sw">${ENUM[k].map((v, i) => `<button data-do="opt:${k}.${v}" aria-label="${t.v[k][i]}" title="${t.v[k][i]}" aria-pressed="${get(k) === v}" class="${v === 'off' ? 'none' : ''}${get(k) === v ? ' on' : ''}" style="background-color:${RIM_CSS[v]}"></button>`).join('')}</div></div>`
    if (k === 'full') return document.fullscreenEnabled ? `<div class="row">${label(k)}${this._seg('opt', [['full.1', t.v.full[0]], ['full.', t.v.full[1]]], 'full.' + (opt.full ? 1 : ''))}</div>` : ''
    if (k === 'turn') return `<div class="row"><span>${t.o.turn}</span><output class="turn-cm">${this._turn()}</output></div>`
    if (k === 'quality') { const now = document.body.dataset.tier; return `<div class="row"><span>${t.o.quality}${prefs.quality !== now && prefs.quality === this.boot?.quality ? `<small>${t.now.replace('{q}', Q(now))}</small>` : ''}</span>${this._seg('quality', [['auto', s('auto')], ...['high', 'medium', 'low'].map((q) => [q, Q(q)])], prefs.quality)}</div>` }
    if (k === 'lang') return `<div class="row"><span>${t.o.lang}</span>${this._seg('lang', LANGUAGES.map((l) => [l.code, l.label]), settings.lang)}</div>`
    return ''
  },
  _bind(a) {
    const t = T(); if (FIXED[a]) return `<div class="row bind"><span>${t.a[a]}</span><div><output>${keyName(FIXED[a], settings.lang)}</output><small>${t.fixed}</small></div></div>`
    const none = !binds[a].some(Boolean)
    return `<div class="row bind"><span>${t.a[a]}</span><div>${[0, 1].map((i) => { const wait = this.want === a + '.' + i, c = binds[a][i]; return `<button data-do="rebind:${a}.${i}" aria-label="${t.a[a]} ${i + 1}" class="${wait ? 'wait' : none && !i ? 'none' : ''}">${wait ? t.press : c ? keyName(c, settings.lang) : none && !i ? t.none : '<em>+</em>'}</button>` }).join('')}</div></div>`
  },
  _turn() { return T().cm.replace('{n}', (360 / (settings.sens * YAW) / opt.dpi * 2.54).toFixed(1)) },
  _paint() {
    const t = T(), pages = PAGES.filter((p) => shown(p.when)), P = pages.find((p) => p.id === this.tab) || pages[0], pause = this.from === 'pause', old = $('#set', this.el.panel), same = old?.dataset.tab === P.id, top = same ? $('.opts', old).scrollTop : 0
    this.tab = P.id
    let body = P.groups.map(([g, rows]) => {
      const inner = rows.map((r) => (typeof r === 'string' ? this._bind(r) : this._row(r))).join('')
      return inner ? `<section><h3>${t.groups[g]}</h3>${inner}</section>` : ''
    }).join('')
    if (P.id === 'cross') body = `<section><h3>${t.look}</h3><div class="pre">${CROSSES.map((c, i) => `<button data-do="preset:${i}" aria-label="${t.preset} ${i + 1}" class="${c === crossCode() ? 'on' : ''}"><i class="cx" data-pre="${i}"></i></button>`).join('')}</div><div class="row"><span>${t.color}</span><div class="sw">${SWATCH.map((c) => `<button data-do="color:${c.slice(1)}" aria-label="${c}" style="background:${c}" class="${settings.crossColor === c ? 'on' : ''}"></button>`).join('')}<input type="color" data-color aria-label="${t.color}" value="${settings.crossColor}" class="${SWATCH.includes(settings.crossColor) ? '' : 'on'}"></div></div>
      <div class="row code"><span>${t.code}</span><div><input type="text" class="num" spellcheck="false" aria-label="${t.code}" value="${crossCode()}"><button class="alt" data-do="xcopy">${t.copy}</button><button class="alt" data-do="xpaste">${t.paste}</button></div></div></section>` + body
    const tip = P.id !== 'keys' ? '' : `<p class="tip${this.want || this.said ? ' say' : ''}" role="status">${this.want ? t.bindNow : this.said || t.bindHint}</p>`
    this.el.panel.className = 'layer' + (this.peeks() ? ' peek' : '')
    this.el.panel.innerHTML = `<div id="set" data-tab="${P.id}"><header>${this._back()}<h2>${s('settings')}</h2>${pause ? `<button class="go" data-do="fight">${s('resume')}</button>` : ''}</header>
      <nav>${pages.map((p) => `<button data-do="page:${p.id}" class="${p === P ? 'on' : ''}" aria-pressed="${p === P}">${t.pages[p.id]}</button>`).join('')}</nav>
      <div class="opts">${tip}${body}<footer><button class="alt" data-do="defaults">${t.reset}</button><button class="alt" data-do="defaultsAll">${t.resetAll}</button></footer></div>
      ${this.pending() ? `<div class="pend" role="status"><p>${pause ? t.pendIn : t.pend}</p><button class="alt" data-do="undo">${t.undo}</button><button class="go" data-do="apply">${t.apply}</button></div>` : ''}
      ${P.id === 'cross' ? `<div class="demo">${Object.keys(MAPS).map((m) => `<div style="background-image:url(${imageUrl(`map/${m}/thumb.webp`)})"><i class="cx"></i></div>`).join('')}</div>` : ''}</div>`
    this.said = ''
    if (old) { $('#set', this.el.panel).style.animation = 'none'; $('.opts', this.el.panel).scrollTop = top }
    const tab = $('nav .on', this.el.panel), nav = tab.parentNode; if (nav.scrollWidth > nav.clientWidth) nav.scrollLeft = tab.offsetLeft - nav.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2      // 手机竖屏：分页是一条横着滑的，选中的要露出来
    if (P.id === 'cross') this._presets()
  },
  /* 要重新载入才生效的改动：画质、阴影、倒影、抗锯齿。lift：显卡出过问题被降了档，玩家又点了一次原来的画质 */
  pending() { return !!this.boot && (this.lift || prefs.quality !== this.boot.quality || RELOAD.some((k) => opt[k] !== this.boot[k])) },
  apply() { if (this.lift || prefs.quality !== this.boot.quality) keep.unlimit(); savePrefs(); this.on.renew() },
  undo() { this._undo(); this._paint() },
  _undo() { for (const k of RELOAD) opt[k] = this.boot[k]; prefs.quality = this.boot.quality; this.lift = false; savePrefs() },
  /* 离开设置前，还没应用的画质改动先问一声 */
  _guard(then) {
    if (this.view !== 'settings' || !this.pending()) return then()
    const [title, text, yes, no] = T().pendAsk; this.ask({ title, text, yes, no, act: () => this.apply(), else: () => { this._undo(); then() } })
  },
  fight() { this._guard(() => this.on.resume()) },
  /* 预设小图：临时换成各自的参数画一遍再换回来 */
  _presets() { const keep = crossCode(); CROSSES.forEach((c, i) => { readCross(c); drawCross($(`[data-pre="${i}"]`, this.el.panel), 0) }); readCross(keep) },
  /* 准星预览：每隔一会儿模拟一次连射，看得到张开的样子 */
  demo(time) { if (this.view !== 'settings' || this.tab !== 'cross') return; const t = time % 2.6, k = t < 0.6 ? t / 0.6 : Math.max(0, 1 - (t - 0.6) / 0.35); for (const e of this.el.panel.querySelectorAll('.demo .cx')) drawCross(e, 3 + k * 16) },
  _changed(k) { savePrefs(); this.on.setting(k) },
  /* 滑条和数字框 */
  typed(e, done) {
    const el = e.target, k = el.dataset.set || el.dataset.num
    if (el.dataset.color !== undefined) { settings.crossColor = el.value; this._changed('crossColor'); if (done) this._paint(); return }
    if (!k || (el.dataset.num && !done)) return
    const [m] = fmt(k), v = parseFloat(el.value.replace(',', '.')); if (Number.isFinite(v)) set(k, v / m)
    const row = el.closest('label'); $('[data-num]', row).value = show(k); if (el.dataset.num) $('[data-set]', row).value = get(k) * m
    this._changed(k); if (k === 'sens' || k === 'dpi') { const c = $('.turn-cm', this.el.panel); if (c) c.textContent = this._turn() }
    const code = $('.code .num', this.el.panel); if (code) code.value = crossCode()
  },
  opt(v) { const i = v.indexOf('.'), k = v.slice(0, i); set(k, v.slice(i + 1)); this._changed(k); this._paint() },
  color(v) { settings.crossColor = '#' + v; this._changed('crossColor'); this._paint() },
  preset(i) { readCross(CROSSES[i]); this._changed('cross'); this._paint() },
  async xcopy() { const e = $('.code .num', this.el.panel); try { await navigator.clipboard.writeText(crossCode()) } catch { e.value = crossCode(); e.select(); document.execCommand('copy') } this.toast(T().copied, 2200) },
  xpaste() { const ok = readCross($('.code .num', this.el.panel).value); if (!ok) return this.toast(T().badCode, 3500); this._changed('cross'); this._paint() },
  quality(v) { this.lift = v === this.boot.quality && v !== 'auto' && v !== document.body.dataset.tier; prefs.quality = v; savePrefs(); this._paint() },
  reload() { savePrefs(); location.reload() },
  defaults() {
    const P = PAGES.find((p) => p.id === this.tab)
    if (P.id === 'keys') resetBinds(); for (const [, rows] of P.groups) for (const r of rows) if (typeof r !== 'string') this._default(r[0])
    if (P.id === 'cross') readCross(CROSSES[0]); this._changed('all'); this._paint()
  },
  defaultsAll() { const [title, text, yes] = T().resetAsk; this.ask({ title, text, yes, no: s('cancel'), act: () => this._defaultsAll() }) },
  _defaultsAll() { for (const k of [...Object.keys(DEFAULTS), ...Object.keys(OLD), 'quality']) this._default(k); readCross(CROSSES[0]); resetBinds(); this._changed('all'); this._paint() },
  _default(k) { if (k === 'quality') { prefs.quality = 'auto'; this.lift = false } else if (k in DEFAULTS) opt[k] = DEFAULTS[k]; else if (k in OLD) settings[k] = OLD[k] },
  /* 改键：点中一格后，下一个键盘键、鼠标键或滚轮就是新绑定 */
  rebind(v) {
    if (this.want) return; this.want = v; this._paint(); const [a, i] = v.split('.'), t0 = performance.now()
    const take = (code) => { const lost = code === null ? null : bind(a, +i, code); this._stopBind(); if (lost) this.said = T().took.replace('{a}', T().a[lost]); if (code !== null) this._changed('binds'); this._paint() }
    const eat = (e) => { e.preventDefault(); e.stopImmediatePropagation() }
    const L = {
      keydown: (e) => { eat(e); if (e.repeat) return; take(e.code === 'Escape' ? null : /^(Meta|F5|F11|F12)/.test(e.code) || !e.code ? null : e.code) },
      mousedown: (e) => { if (performance.now() - t0 < 60) return; eat(e); if (!e.button) this.swallow = performance.now(); take('Mouse' + e.button) },
      wheel: (e) => { eat(e); take(e.deltaY < 0 ? 'WheelUp' : 'WheelDown') },
      contextmenu: eat,
    }
    for (const n in L) addEventListener(n, L[n], { capture: true, passive: false })
    this._unbind = () => { for (const n in L) removeEventListener(n, L[n], { capture: true }) }
  },
  _stopBind() { this._unbind?.(); this._unbind = null; this.want = null },
  clearBind(v) { const [a, i] = v.split('.'); bind(a, +i, ''); this._changed('binds'); this._paint() },
}
/* 老选项的默认值 */
const OLD = { sens: 0.45, touchSens: 1, fov: 103, volume: 0.8, volSfx: 1, volUI: 0.85, volMusic: 0.5, invertY: false, showFps: false }
export { ACTIONS, RIM }
