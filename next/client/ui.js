/* 界面：战斗 HUD、菜单、设置、结算。全部是 DOM，文字走三语词典。 */
import { LANGUAGES } from '../../src/i18n.js'
import { settings } from '../../src/config.js'
import { ONLY, enemies, layoutOf, place, prefs, savePrefs } from './prefs.js'
import { b as t5 } from './bomb-text.js'
import { d as t1 } from './duel-text.js'
import { DUEL } from '../core/duel.js'
import { s } from './strings.js'
import { SettingsPage } from './settings-ui.js'
import { binds, drawCross, opt } from './options.js'
import { keyName } from './binds.js'
import { MATCH, BODY, RUN } from '../core/constants.js'
import { MAPS } from '../core/maps/index.js'
import { WEAPONS, byClass, gunOf } from '../core/weapons.js'
import { imageUrl, url } from './assets.js'

const $ = (q, r = document) => r.querySelector(q)
const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const BAG = '<svg class="gi" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 8h16v11H4z"/><path fill="#14120f" d="M6.500 10.500h6v3h-6zM14.500 10.500h3v1.600h-3zM14.500 13.200h3v1.600h-3zM6.500 15.600h11v1.200h-11z"/><path fill="none" stroke="currentColor" d="M8 8V5h2v3M14 8V3.600h2V8"/></svg>'
const icon = (id) => `<img class="gi" src="${imageUrl(`gun/${id}.webp`)}" alt="${WEAPONS[id].name}" draggable="false">`
const HEAD = '<svg class="hd" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.5v4M10 14.5v4M1.5 10h4M14.5 10h4"/><circle cx="10" cy="10" r="5.6"/><circle class="f" cx="10" cy="10" r="2.1"/></svg>'
/* 击杀徽记：一枚枪矛，每多一杀往外展开一层翼；左右两面一亮一暗，像切面的金属 */
const wing = (k, a, b) => ['', 'scale(-1 1)'].map((t) => `<g transform="${t}"><g class="w w${k}"><path class="${t ? 'l' : 'd'}" d="${a}"/><path class="${t ? 'd' : 'l'}" d="${b}"/></g></g>`).join('')
const BADGE = `<svg viewBox="-64 -64 128 128"><defs><linearGradient id="kl" x2="0" y2="1"><stop stop-color="#fffdf8"/><stop offset="1" stop-color="#cfc6b8"/></linearGradient><linearGradient id="kd" x2="0" y2="1"><stop stop-color="#b3a999"/><stop offset="1" stop-color="#6f675c"/></linearGradient><linearGradient id="hl" x2="0" y2="1"><stop stop-color="#ffe2c4"/><stop offset="1" stop-color="#ff7a33"/></linearGradient><linearGradient id="hd" x2="0" y2="1"><stop stop-color="#e8622a"/><stop offset="1" stop-color="#9c2f12"/></linearGradient></defs>
  <circle class="ring" r="50"/><g class="halo"><path d="M-22.3 -49.1A54 54 0 0 0 -49.1 22.3M22.3 -49.1A54 54 0 0 1 49.1 22.3"/></g>
  ${wing(3, 'M31 -17L47 -36L43.5 -16L27.5 7Z', 'M43.5 -16L39 5L13 33L27.5 7Z')}${wing(2, 'M12.5 -7L27 -25L24.5 -7L11 14Z', 'M24.5 -7L23 5L4.5 36L11 14Z')}
  <g class="w w4"><path class="l" d="M0 -58L-5 -47L0 -39Z"/><path class="d" d="M0 -58L5 -47L0 -39Z"/></g>${wing(4, 'M8.5 -36L16 -51L15.5 -38L10.5 -21Z', 'M15.5 -38L18 -31L10.5 -21Z')}
  <g class="core"><path class="l" d="M0 -34L-9 -6L0 42Z"/><path class="d" d="M0 -34L9 -6L0 42Z"/></g><path class="gem" d="M0 -16L4.6 -5L0 9L-4.6 -5Z"/><path class="slit" d="M-60 -5L0 -6.3L60 -5L0 -3.7Z"/></svg>`
const pct = (a, b) => (b ? Math.round(a / b * 100) : 0) + '%'
/* 排名：击杀多者在前，相同则死亡少者在前 */
const ranked = (state) => [...state.players].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.id - b.id)
const touchy = () => document.body.classList.contains('touch')

const LV = ['easy', 'normal', 'hard', 'elite']
export class UI {
  constructor(root, on) {
    this.on = on; this.root = root
    root.innerHTML = `
      <div id="hud" class="layer" hidden>
        <div id="scope" hidden><svg viewBox="-500 -500 1000 1000"><path class="mask" fill-rule="evenodd" d="M-3000 -3000H3000V3000H-3000ZM0 -452A452 452 0 1 0 0 452A452 452 0 1 0 0 -452Z"/><circle class="rim" r="452"/><path class="hair" d="M-452 0H-26M26 0H452M0 26V452M0 -26V-452"/><path class="post" d="M-452 0H-190M190 0H452M0 190V452"/><path class="tick" d="M-60 -7V7M-110 -7V7M60 -7V7M110 -7V7M-7 60H7M-7 110H7M-5 155H5"/><circle class="dot" r="2.6"/></svg></div>
        <div id="cross"></div>
        <svg id="marker" viewBox="0 0 44 44"><path d="M8 8l8 8M36 8l-8 8M8 36l8-8M36 36l-8-8"/></svg>
        <svg id="crack" viewBox="0 0 40 40"><g class="pl"><path d="M18.9 4.3 7 8.5V19c0 8.5 5 13.8 12 17.3L18.4 29l2.3-5.9-4.5-5.2 4.5-6z"/><path class="in" d="M16.6 8.2 10 10.6V19c0 5.7 2.5 9.7 6 12.5"/></g><g class="pr"><path d="M21.1 4.3 33 8.5V19c0 8.5-5 13.8-12 17.3L20.6 29l2.5-6-4.6-5.1 4.5-6z"/><path class="in" d="M24.8 8.7 30 10.6V19c0 5.7-2.5 9.7-6 12.5"/></g></svg>
        <div id="dirs"></div><div id="dmg"></div>
        <div id="top"><div class="s me"><b></b><small></small></div><div id="clock"><b></b><small></small></div><div class="s foe"><b></b><small></small></div></div>
        <div id="stance"><svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.4L12 18.5v-13L7.4 9.5z"/></svg><i></i><i></i><i></i><i></i><span></span><u><b></b></u></div>
        <div id="vital"><b></b><span></span><div class="bar"><div class="hp"><u></u><i></i></div><div class="ar"><i></i></div></div></div>
        <div id="ammo"><small></small><b></b><span></span><em><i></i></em><div class="slots"></div></div>
        <div id="note" hidden><span></span><div class="r"><i></i></div></div>
        <div id="feed"></div><div id="kill">${BADGE}<p></p></div><div id="big" hidden></div><div id="down"><div id="fall" hidden></div><div id="picks" hidden></div></div><div id="vcur" hidden></div><div id="blink"></div><div id="fps" hidden></div><div id="board" hidden></div>
      </div>
      <div id="menu" class="layer" hidden></div><div id="panel" class="layer" hidden></div><div id="ask" class="layer" data-do="no" hidden></div>
      <div id="load" class="layer"><div class="art"></div><h1>NEXUS</h1><div class="foot"><h2></h2><div class="bar"><i></i></div><div class="msg"></div></div></div><div id="toast" role="status" hidden></div>`
    this.el = Object.fromEntries(['hud', 'cross', 'marker', 'crack', 'dirs', 'dmg', 'top', 'clock', 'stance', 'vital', 'ammo', 'note', 'feed', 'kill', 'big', 'fall', 'picks', 'vcur', 'blink', 'fps', 'board', 'menu', 'panel', 'ask', 'load', 'toast', 'scope'].map((k) => [k, $('#' + k, root)]))
    this.cache = {}; this.rev = 0; this.arcs = []; this.mk = 0; this.kt = 0; this.spin = { yaw: 0, pitch: 0, v: 0, drag: false }
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-do], .box'); if (performance.now() - (this.swallow || -999) < 400) { this.swallow = 0; return }
      if (!b?.dataset.do) return      // 改键时按下的左键不算点击
      if (e.detail) b.blur()      // 用鼠标点的不留焦点框，键盘操作的保留
      on.click(); const [a, v] = b.dataset.do.split(':'); this[a] ? this[a](v, b) : on[a]?.(v)
    })
    root.addEventListener('input', (e) => this.typed(e, false)); root.addEventListener('change', (e) => this.typed(e, true))
    root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) e.target.blur() })
    root.addEventListener('contextmenu', (e) => { e.preventDefault(); const b = e.target.closest('[data-do^=rebind]'); if (b) this.clearBind(b.dataset.do.slice(7)) })
    // 选枪页：拖动空白处转动枪
    root.addEventListener('pointerdown', (e) => { if (!e.target.closest('.turn')) return; e.target.setPointerCapture?.(e.pointerId); this.spin.drag = true; this.spin.x = e.clientX; this.spin.y = e.clientY })
    root.addEventListener('pointermove', (e) => { const q = this.spin; if (!q.drag) return; const d = (e.clientX - q.x) * 0.009; q.yaw += d; q.v = d; q.pitch = Math.max(-0.7, Math.min(0.7, q.pitch + (e.clientY - q.y) * 0.006)); q.x = e.clientX; q.y = e.clientY })
    for (const n of ['pointerup', 'pointercancel']) root.addEventListener(n, () => { this.spin.drag = false })
    this.cover()
  }
  loading(p, msg) { $('.bar i', this.el.load).style.transform = `scaleX(${p})`; $('.msg', this.el.load).textContent = msg || s('loading') }
  fail(msg, again = false) { this.loading(0, msg); $('.bar', this.el.load).hidden = true; if (again) $('.msg', this.el.load).insertAdjacentHTML('afterend', `<button class="go" data-do="reload">${s('reloadPage')}</button>`) }
  toast(msg, ms = 9000) { this.el.toast.textContent = msg; this.el.toast.hidden = false; clearTimeout(this.toasting); this.toasting = setTimeout(() => { this.el.toast.hidden = true }, ms) }
  cover() { clearTimeout(this.fade); $('h2', this.el.load).textContent = s('maps')[place()][0]; $('.art', this.el.load).style.backgroundImage = `url(${imageUrl(`map/${place()}/thumb.webp`)})`; this.el.load.hidden = false; this.el.load.style.opacity = 1; this.loading(0) }
  loaded() { this.el.load.style.opacity = 0; this.fade = setTimeout(() => { this.el.load.hidden = true }, 500) }

  _full() { return touchy() || !document.fullscreenEnabled ? '' : `<button class="fs" data-do="full"><span>${s('fullOn')}</span><span>${s('fullOff')}</span></button>` }
  _seg(act, list, cur) { return `<div class="seg">${list.map(([v, l]) => `<button data-do="${act}:${v}" class="${String(v) === String(cur) ? 'on' : ''}" aria-pressed="${String(v) === String(cur)}">${l}</button>`).join('')}</div>` }
  /* 主菜单：上面一条是模式和次要入口，左下是地图，底栏从左到右是对手、武器、开始 */
  menu(show = true) {
    const E = this.el.menu, fresh = E.hidden, was = E.contains(document.activeElement) && document.activeElement.dataset.do
    this.view = show ? 'menu' : null; E.hidden = !show; if (!show) return
    document.documentElement.lang = settings.lang
    const m = layoutOf(place()), five = prefs.mode !== 'dm', duel = prefs.mode === 'duel', [name, about] = s('maps')[place()]
    E.innerHTML = `
      <header><h1>NEXUS</h1><div class="mode" role="group">${(ONLY ? [ONLY] : ['dm', 'bomb', 'duel']).map((k) => `<button data-do="mode:${k}" class="${k === prefs.mode ? 'on' : ''}" aria-pressed="${k === prefs.mode}">${t5(k)}</button>`).join('')}</div>
        <nav>${globalThis.__nxFiles ? '' : `<a class="minor" href="./classic/">${s('classic')}</a>`}<button class="minor" data-do="credits">${s('credits')}</button><button data-do="settings:menu">${s('settings')}</button>${this._full()}<div class="langs">${LANGUAGES.map((l) => `<button data-do="lang:${l.code}" class="${l.code === settings.lang ? 'on' : ''}" aria-pressed="${l.code === settings.lang}" aria-label="${l.label}" lang="${l.code}">${l.code === 'zh' ? '中文' : l.code.toUpperCase()}</button>`).join('')}</div></nav></header>
      <main><h2>${name}</h2><p class="sub">${about}</p>
        ${five ? '' : `<div class="maps" role="group" aria-label="${s('map')}">${Object.keys(MAPS).map((k) => `<button data-do="map:${k}" class="${k === prefs.map ? 'on' : ''}" aria-pressed="${k === prefs.map}"><img src="${imageUrl(`map/${k}/thumb.webp`)}" alt="" draggable="false"><b>${s('maps')[k][0]}</b></button>`).join('')}</div>`}</main>
      <div class="deck"><p class="rotate">${s('rotateHint')}</p>
        ${five ? `<div class="cell"><p>${duel ? t1(prefs.duo ? 'skillD' : 'skill') : t5('skill')}</p>${this._seg('level', LV.map((k, i) => [k, t5('skills')[i]]), prefs.level)}<small>${t5('skillH')[LV.indexOf(prefs.level)]}</small></div>` : `<div class="cell rule"><p>${s('rule')}</p><b>${s('rules', { n: MATCH.firstTo, m: MATCH.timeSec / 60 })}</b><small>${s('goal')}</small></div>`}
        ${duel ? `<div class="cell"><p>${t1('size')}</p>${this._seg('duo', [[0, t1('solo')], [1, t1('duo')]], +prefs.duo)}<small>${t1(prefs.duo ? 'duoH' : 'soloH')}</small></div><div class="cell rule"><p>${t1('rule')}</p><b>${t1('rules', { n: DUEL.first })}</b><small>${t1('ruleH', { t: DUEL.round })}</small></div>` : five ? `<div class="cell"><p>${t5('len')}</p>${this._seg('long', [[0, t5('short')], [1, t5('long')]], +prefs.long)}<small>${t5(prefs.long ? 'longH' : 'shortH')}</small></div><p class="cell tip">${t5('sub')}</p>` : `<div class="cell"><p>${s('enemies')}</p>${this._seg('count', m.enemies.map((k) => [k, k]), enemies())}<small>${s('mixed')}</small></div>
        <button class="cell arms" data-do="arsenal:menu" aria-label="${s('arms')}: ${prefs.loadout.map((g) => WEAPONS[g].name).join(', ')}. ${s('change')}">${prefs.loadout.map((g) => `<i><span>${s(WEAPONS[g].cls)}</span>${icon(g)}<b>${WEAPONS[g].name}</b></i>`).join('')}<em>${s('change')}</em></button>`}
        <button class="go" data-do="play"><span>${s('play')}</span></button></div>`
    E.classList.toggle('in', fresh); if (was) $(`[data-do="${was}"]`, E)?.focus({ preventScroll: true })      // 改选项时整页重排，不重播进场动画，键盘焦点留在原处
  }
  /* 左上角的返回：每个面板都在同一个位置，和 Esc 是一回事 */
  _back() { return `<button class="back" data-do="back"><svg viewBox="0 0 12 20" aria-hidden="true"><path d="M10 2L2 10l8 8"/></svg><span>${s('back1')}</span>${touchy() ? '' : '<kbd>Esc</kbd>'}</button>` }
  /* 退一层：确认框 → 设置或武器 → 暂停菜单 → 战斗；在主菜单里就回主菜单 */
  back() {
    if (!this.el.ask.hidden) return this.no()
    this._guard(() => {
      this._stopBind()
      if (this.view === 'pause' || this.view === 'arsenal' && this.from === 'pause' && !this.up) this.on.resume()
      else if (this.from === 'pause' && this.view !== 'credits') this.paused()
      else this.close()
    })
  }
  /* 暂停菜单：左边几个大按钮，右边是这一局的战绩 */
  paused(me = this.live?.[0], state = this.live?.[1]) {
    this.live = [me, state]; this.from = 'pause'; this.view = 'pause'; this.up = false; this.shown = null; this.el.ask.hidden = true; this.el.panel.hidden = false; this.el.panel.className = 'layer'
    const b = (act, l) => `<button data-do="${act}"><span>${l}</span></button>`, bomb = !!state.rd
    this.el.panel.innerHTML = `<div id="pause" class="${state.mode === 'duel' ? 'duel' : bomb ? 'five' : ''}"><div class="col"><h2>${s('paused')}</h2><p>${s('maps')[place()][0]} · ${bomb ? t5('board', { n: state.rd.first }) : s('sub')}</p><nav>${b('resume', s('resume'))}${bomb ? '' : b('arsenal:hold', s('swapGun'))}${b('settings:pause', s('settings'))}${this._full()}${b('leave', s('toMenu'))}</nav></div><div class="tab">${bomb ? this.five.table(state, me) : this._table(state, me)}</div></div>`
    $('nav button', this.el.panel).focus({ preventScroll: true })      // 按回车就是继续，按下键从这里往下走
  }
  leave() { const [title, text, yes, no] = s('leaveAsk'); this.ask({ title, text, yes, no, act: () => this.on.quit(), safe: true }) }
  /* 上下键在暂停菜单和确认框里换按钮 */
  roam(d) { const l = [...(this.el.ask.hidden ? this.el.panel : this.el.ask).querySelectorAll('#pause nav button, .box button')].filter((e) => e.offsetParent); if (l.length) l[(l.indexOf(document.activeElement) + d + l.length) % l.length].focus() }
  /* 确认框。act：点确认；else：点另一个按钮；按 Esc 或点框外只是关掉。safe：确认会丢东西，键盘焦点先放在另一个按钮上 */
  ask(o) {
    this.asked = o; const E = this.el.ask; E.hidden = false
    E.innerHTML = `<div class="box" role="alertdialog" aria-modal="true" aria-labelledby="ask-t"><h3 id="ask-t">${o.title}</h3><p>${o.text}</p><div class="btns"><button class="go" data-do="yes">${o.yes}</button><button class="alt" data-do="${o.else ? 'other' : 'no'}">${o.no}</button></div></div>`
    $(o.safe ? '.alt' : '.go', E).focus({ preventScroll: true })
  }
  no() { this.el.ask.hidden = true; this.asked = null }
  yes() { const o = this.asked; this.no(); o?.act() }
  other() { const o = this.asked; this.no(); o?.else() }
  /* 选枪：点一把立即生效；战斗中打开时另有“继续”。from 为 hold：从暂停菜单进来的，返回时回到那里 */
  arsenal(from) {
    if (from === 'hold') { this.up = true; from = 'pause' }
    const fresh = this.view !== 'arsenal'; this.from = from; this.view = 'arsenal'; this.el.panel.hidden = false
    const g = this.shown ||= prefs.loadout[0], w = WEAPONS[g], st = s('st'), d = w.dmg[0], n = w.pellets > 1 ? `×${w.pellets}` : '', rate = 1 / w.interval, load = w.shell ? w.shell.start + w.shell.each * w.mag : w.reload
    const dead = from === 'pause' && !this.el.picks.hidden      // 阵亡时打开：选完直接重生
    const card = (k) => { const on = prefs.loadout.includes(k); return `<button data-do="pick:${k}" class="${on ? 'on' : ''}${k === g ? ' cur' : ''}" aria-pressed="${on}">${icon(k)}<b>${WEAPONS[k].name}</b></button>` }
    const bars = [[st[0], `${d[1]}${n}`, d[1] * w.pellets / 260], [st[1], `${d[2]}${n}`, d[2] * w.pellets / 300], [st[2], rate.toFixed(rate < 5 ? 1 : 0) + s('perS'), rate / 14], [st[3], w.mag, Math.sqrt(w.mag / 100)], [st[4], load.toFixed(1) + s('sec'), 1 - load / 5.5], [st[5], w.speed.toFixed(1) + s('mps'), (w.speed - 4) / 1.8]]
    const about = `<h2>${w.name}</h2><p>${s(w.cls)}</p><p>${s('gun')[g]}</p><dl>${bars.map(([a, b, k]) => `<div><dt>${a}</dt><dd>${b}</dd><i style="--k:${Math.max(0.04, Math.min(1, k)).toFixed(3)}"></i></div>`).join('')}</dl>`
    if (!fresh && $('#arsenal', this.el.panel)) {       // 只换选中状态和右侧资料，列表不重建，不会闪
      this.el.panel.querySelectorAll('[data-do^=pick]').forEach((b) => { const k = b.dataset.do.slice(5), on = prefs.loadout.includes(k); b.classList.toggle('on', on); b.classList.toggle('cur', k === g); b.setAttribute('aria-pressed', on) })
      const e = $('.about', this.el.panel); e.innerHTML = about; return
    }
    this.el.panel.className = 'layer'; this.el.panel.innerHTML = `<div id="arsenal"><div class="list"><header>${this._back()}<h2>${s('arms')}</h2><p>${s(dead ? 'pickNext' : touchy() ? 'armsHintT' : 'armsHint', { k: keyName(binds.arms.find(Boolean) || 'KeyB', settings.lang) })}</p></header>
      ${byClass().map(({ cls, guns }) => `<section style="--n:${guns.length}"><h3>${s(cls)}</h3><div>${guns.map(card).join('')}</div></section>`).join('')}</div>
      <div class="show"><div class="turn"></div><div class="about">${about}</div><button class="go" data-do="${from === 'pause' ? 'resume' : 'close'}">${s(dead ? 'again' : from === 'pause' ? 'resume' : 'done')}</button></div></div>`
  }
  /* 展示枪的空位在屏幕上的位置 */
  stand() { return $('.turn', this.el.panel).getBoundingClientRect() }
  pick(g) { prefs.loadout[WEAPONS[g].slot] = g; this.shown = g; this.spin.pop = 0; savePrefs(); this.on.loadout(g); if (!this.el.picks.hidden) this._load(); this.arsenal(this.from) }
  level(v) { prefs.level = v; savePrefs(); this.menu() }
  count(v) { prefs.crowd[prefs.map] = +v; savePrefs(); this.menu() }
  mode(v) { if (v === prefs.mode) return; prefs.mode = v; savePrefs(); this.menu(); this.on.mode() }
  duo(v) { prefs.duo = v === '1'; savePrefs(); this.menu() }
  long(v) { prefs.long = v === '1'; savePrefs(); this.menu() }
  map(v) { if (v === prefs.map) return; prefs.map = v; savePrefs(); this.menu(); this.on.map(v) }
  // 不用 i18n 的 setLanguage：它会改写原版的存档
  lang(v) { settings.lang = v; savePrefs(); window.dispatchEvent(new Event('nexus-language-change')); this.cache = {}; if (!this.el.picks.hidden) this._load(); this.menu(this.view === 'menu' || this.from === 'menu' ? undefined : false); if (this.view !== 'menu') this.settings(this.from) }
  /* 按键一览：显示玩家自己绑定的键 */
  _bound() { const n = (a) => binds[a].filter(Boolean).slice(0, 1).map((c) => keyName(c, settings.lang)).join(''), g = (...l) => l.map(n).filter(Boolean); return [[g('fwd', 'left', 'back', 'right'), s('mv')], [g('fire', 'aim'), s('fa')], [g('sprint'), s('sp')], [g('walk'), s('wk')], [g('crouch'), s('cr')], [g('jump'), s('jp')], [g('slot1', 'slot2', 'slot3', 'swap'), s('sw')], [g('arms'), s('ar')], [g('reload'), s('rl')]] }
  _keys(list) { return list.map(([a, b]) => `<div><dt>${a.map((k) => `<kbd>${k}</kbd>`).join('')}</dt><dd>${b}</dd></div>`).join('') }
  close() { if (this.from === 'end' && this.view === 'arsenal') { this.shown = null; return this.on.again() } this.el.panel.hidden = true; this.shown = null; if (this.from === 'menu' || this.view === 'credits') { this.view = 'menu'; this.menu() } }
  credits() {
    this.view = 'credits'; this.el.panel.hidden = false; this.el.panel.className = 'layer'
    this.el.panel.innerHTML = `<div id="credits">${this._back()}<h2>${s('credits')}</h2>
      <p>Textures, props, sky: <a href="https://polyhaven.com" target="_blank" rel="noopener">Poly Haven</a>, CC0.</p>
      <p>Character and movement clips: <a href="https://github.com/microsoft/Microsoft-Rocketbox" target="_blank" rel="noopener">Microsoft Rocketbox</a>, © 2020 Microsoft, MIT License. Recoloured and re-posed.</p>
      <p>Barlow Condensed: © 2017 The Barlow Project Authors, SIL OFL 1.1.</p><p>Title font: a modified subset of 得意黑 Smiley Sans, © 2022–2024 atelierAnchor, SIL OFL 1.1.</p><p>three.js: MIT License.</p>
      ${globalThis.__nxFiles ? '' : `<p><a href="${url('LICENSES.txt')}" target="_blank">LICENSES.txt</a></p>`}</div>`
  }
  result(me, state, five) {
    this.view = 'end'; this.el.panel.hidden = false; const bomb = !!state.rd, win = state.winner === me.team; this.el.panel.className = 'layer'
    const list = ranked(state), nth = state.winner === me.id ? 1 : Math.max(2, list.indexOf(me) + 1)
    this.el.panel.innerHTML = `<div id="end"><header><h2 class="${bomb ? (win ? 'us' : 'them') : nth === 1 ? 'win' : ''}">${bomb ? t5(win ? 'victory' : 'defeat') : nth === 1 ? s('win') : s('place', { n: nth })}</h2><p>${bomb ? `${state.rd.score[me.team]} : ${state.rd.score[1 - me.team]} · ${s('maps')[place()][0]}` : s('maps')[prefs.map][0]}${bomb ? ` · ${t5('skills')[LV.indexOf(prefs.level)]}` : ''}</p></header>
      <div class="stats">${[[me.kills, s('k')], [me.deaths, s('d')], [pct(me.heads, me.hits), s('hs')], [pct(me.hits, me.shots), s('acc')], [me.best, s('best')]].map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('')}</div>
      <div class="tab">${bomb ? five.table(state, me) : this._table(state, me)}</div>
      <div class="btns"><button class="go" data-do="play">${s('rematch')}</button>${bomb ? '' : `<button class="alt" data-do="arsenal:end">${s('arms')}</button>`}<button class="alt" data-do="quit">${s('toMenu')}</button></div></div>`
  }
  _table(state, me) { return `<table><tr><th></th><th>${s('player')}</th><th>${s('arms')}</th><th>${s('k')}</th><th>${s('d')}</th><th>${s('hs')}</th></tr>${ranked(state).map((p, i) => `<tr class="${p === me ? 'me' : ''}"><td>${i + 1}</td><td>${esc(p === me ? s('you') : p.name)}</td><td>${icon(gunOf(p).id)}</td><td>${p.kills}</td><td>${p.deaths}</td><td>${pct(p.heads, p.hits)}</td></tr>`).join('')}</table>` }

  /* ---------- 战斗中 ---------- */
  battle(on) { this.el.hud.hidden = !on; this.picks(false); if (on) { this.el.fall.hidden = true; this.el.hud.classList.remove('dead'); this.el.feed.innerHTML = ''; this.el.kill.style.opacity = 0; this.el.big.hidden = true; this.arcs.forEach((a) => a.e.remove()); this.arcs = []; this.cache = {}; this.feedN = [] } }
  _set(k, v, f) { if (this.cache[k] !== v) { this.cache[k] = v; f(v) } }
  frame(me, state, view, dt) {
    const w = gunOf(me); this.live = [me, state]
    const E = this.el, set = this._set.bind(this), order = ranked(state), top = order.find((p) => p !== me), place = order.indexOf(me) + 1
    set('mk', me.kills, (v) => { $('.me b', E.top).textContent = v }); set('fk', top.kills, (v) => { $('.foe b', E.top).textContent = v })
    set('mn', [place, !me.kills, settings.lang].join(), () => { $('.me small', E.top).textContent = s('place', { n: place }); E.top.classList.toggle('lead', place === 1 && me.kills > 0); $('small', E.clock).textContent = s('first', { n: MATCH.firstTo }) }); set('fn', top.name, (v) => { $('.foe small', E.top).textContent = v })
    const t = Math.ceil(state.timeLeft); set('t', t, (v) => { $('b', E.clock).textContent = `${v / 60 | 0}:${String(v % 60).padStart(2, '0')}` })
    set('hp', Math.ceil(me.hp), (v) => { $('b', E.vital).textContent = v; for (const e of E.vital.querySelectorAll('.hp i, .hp u')) e.style.transform = `scaleX(${v / BODY.hp})`; E.vital.classList.toggle('low', v <= 35) }); set('ar', Math.ceil(me.armor), (v) => { $('span', E.vital).textContent = v || ''; $('.ar i', E.vital).style.transform = `scaleX(${v / BODY.armor})` })
    set('mag', me.gun + me.mag, () => { const v = me.mag; $('b', E.ammo).textContent = w.mag ? v : ''; $('span', E.ammo).textContent = w.mag ? '/ ' + w.mag : ''; E.ammo.classList.toggle('bare', !w.mag); if (!w.mag) return E.ammo.classList.remove('low', 'empty'); E.ammo.classList.toggle('low', v <= w.mag * 0.28 && v > 0); E.ammo.classList.toggle('empty', !v) })
    const bag = state.rd?.bomb.st === 'held' && state.rd.bomb.id === me.id; set('gun', me.load + me.gun + bag, () => { $('small', E.ammo).textContent = w.mag || w.light ? w.name : ''; $('.slots', E.ammo).innerHTML = [...me.load, bag && 'c4'].map((g, i) => !g ? '' : `<i class="${i === me.cur ? 'on' : ''}"><kbd>${i + 1}</kbd>${g === 'c4' ? BAG : icon(g)}</i>`).join('') })
    // 声音格：现在的动静能传多远（见 core/noise.js），静步时写明；旁边的细条是冲刺的体力
    const mv = Math.hypot(me.vel[0], me.vel[2]) > 0.6 && me.ground, hush = mv && !view.loud && !me.run, lv = !me.alive ? 0 : view.loud ? 1 + (view.loud > 18) + (view.loud > 24) + (view.loud > 31) : 0
    set('nl', (hush ? 'h' : mv || lv ? 'm' : '') + lv, () => { E.stance.className = [mv || lv ? 'on' : '', hush ? 'hush' : '', 'n' + lv].join(' '); $('span', E.stance).textContent = hush ? s('hush') : '' })
    const wind = Math.round((me.dash ?? RUN.dashT) / RUN.dashT * 50) / 50; set('wd', wind, (v) => { E.stance.classList.toggle('tired', v < 1); $('u b', E.stance).style.transform = `scaleX(${v})`; $('u', E.stance).classList.toggle('low', v < 0.25) })
    const hot = w.heat ? Math.round((me.over ? me.over / w.heat.lock : me.heat) * 50) / 50 : 0; set('ht', [hot, !!me.over].join(), () => { const h = $('em', E.ammo); h.className = me.over ? 'over' : hot > w.heat?.warn ? 'warm' : ''; h.style.visibility = hot ? '' : 'hidden'; $('i', h).style.transform = `scaleX(${hot})` })
    const rel = me.reloadT > 0, low = !rel && me.alive && w.mag && me.mag <= Math.min(5, w.mag * 0.25)
    set('note', me.over && w.heat ? 3 : rel ? 1 : low ? 2 : 0, (v) => { E.note.hidden = !v; $('span', E.note).textContent = v === 3 ? s('hot') : v === 1 ? s('reloading') : s('low'); $('.r', E.note).hidden = v !== 1 }); if (rel) $('.r i', E.note).style.transform = `scaleX(${w.shell ? (me.mag + 1 - me.reloadT / w.shell.each) / w.mag : 1 - me.reloadT / w.reload})`
    // 准星：间隙就是真实散布
    const by = view.by || me, sight = gunOf(by), show = by.alive && settings.showCross && (view.ads < 0.5 || (opt.xAds && !sight.scope)); set('xs', show, (v) => { E.cross.style.display = v ? '' : 'none' })
    const sc = by.alive && sight.scope && view.ads > 0.72 ? sight.scope : 0; set('sc', sc, (v) => { E.scope.hidden = !v; E.scope.className = 's' + v })
    if (show) {
      const g = Math.round(Math.min(90, view.gap)); set('g', g + this.rev, () => drawCross(E.cross, g))
    }
    if (this.mk > 0) { this.mk -= dt; E.marker.style.opacity = Math.max(0, Math.min(1, this.mk * 7)); E.marker.style.transform = `scale(${1 + Math.max(0, this.mk - 0.16) * 3})` }
    if (this.kt > 0) { this.kt -= dt; E.kill.style.opacity = Math.max(0, Math.min(1, this.kt * 3)) }
    this.arcs = this.arcs.filter((a) => { a.t -= dt; if (a.t <= 0) { a.e.remove(); return false } a.e.style.opacity = Math.min(1, a.t * 1.4); a.e.style.transform = `rotate(${(view.yaw - Math.atan2(-(a.p[0] - view.pos.x), -(a.p[2] - view.pos.z))) * 57.2958}deg)`; return true })
  }
  /* 打碎了对手的护甲：准星旁一枚裂开的甲片，命中标记也亮一下 */
  cracked() { if (!opt.marker) return; this.mk = 0.34; this.el.marker.setAttribute('class', 'broke'); this._again(this.el.crack, 'on') }
  /* 自己的护甲碎了：护甲条闪白、碎开 */
  bare() { this._again($('.ar', this.el.vital), 'broke') }
  _again(e, k) { e.classList.remove(k); e.getBoundingClientRect(); e.classList.add(k) }
  hitMark(zone, kill, dmg = 0) {
    if (opt.dmg && dmg) this._hurt(zone, Math.round(dmg)); if (!opt.marker) return
    this.mk = kill ? 0.42 : 0.24; const m = this.el.marker; m.setAttribute('class', kill ? 'kill' : zone === 'head' ? 'head' : '') }
  /* beats：五杀连击每一下的秒数，翼跟着一层层展开，最后一下整枚点亮 */
  killed(name, head, streak, beats) {
    const e = this.el.kill, n = Math.min(5, streak), cry = s('streakN')[Math.min(6, streak)] || '', g = $('svg', e); this.kt = beats ? 3.2 : 1.9
    this.beats?.forEach(clearTimeout); this.beats = null
    const show = (k, full) => { e.className = [head && 'hs', ...[2, 3, 4].map((i) => k >= i && 'x' + i), full && 'full'].filter(Boolean).join(' ') }
    $('p', e).innerHTML = `${s('by', { n: `<b>${esc(name)}</b>` })}${cry || head ? `<small>${[cry, head && s('head')].filter(Boolean).join(' · ')}</small>` : ''}`
    e.className = ''; g.getBoundingClientRect(); show(beats ? 1 : n, n === 5 && !beats)
    const punch = (a, ms) => g.animate([{ transform: `scale(${a})` }, { transform: 'scale(.97)', offset: 0.45 }, { transform: 'none' }], { duration: ms, easing: 'cubic-bezier(.2, .8, .3, 1)' })
    if (beats) this.beats = beats.map((t, i) => setTimeout(() => { show(i + 2, i === 3); punch(i < 3 ? 1.1 + i * 0.05 : 1.5, i < 3 ? 130 : 420) }, t * 1000))
    else { g.animate([{ opacity: 0 }, { opacity: 1 }], 60); punch(1.35, 240) }
  }
  from3d(p) { const e = document.createElement('div'); this.el.dirs.append(e); this.arcs.push({ e, p, t: 1.3 }); if (this.arcs.length > 4) this.arcs.shift().e.remove() }
  kill(a, b, head, mine, gun, side) { if (!opt.feed) return; const e = document.createElement('div'); e.className = [mine ? 'mine' : a === s('you') || b === s('you') ? 'hurt' : '', side && 'by-' + side].filter(Boolean).join(' '); e.innerHTML = `<b>${esc(a)}</b> ${icon(gun)}${head ? HEAD : ''} <b>${esc(b)}</b>`; this.el.feed.append(e); setTimeout(() => e.remove(), 4500); while (this.el.feed.children.length > 4) this.el.feed.firstChild.remove() }
  /* 伤害数字：连续命中累加在同一个数字上 */
  _hurt(zone, n) {
    const e = this.el.dmg, now = performance.now(); this.sum = now - (this.sumT || 0) < 900 ? this.sum + n : n; this.sumT = now
    e.textContent = this.sum; e.className = zone === 'head' ? 'head' : ''; e.style.animation = 'none'; e.getBoundingClientRect(); e.style.animation = ''
  }
  big(t, sub = '', extra = '') { this._set('big', t + sub + extra, () => { this.el.big.hidden = !t; this.el.big.className = extra ? 'x' : ''; this.el.big.innerHTML = t ? `<b>${esc(t)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}${extra}` : '' }) }
  /* 开局倒数：顺便看一眼操作 */
  ready(n) { this.big(String(n), s('wait'), touchy() ? `<p>${s('touchTip')}</p>` : `<dl>${this._keys(this._bound())}</dl>`) }
  /* 阵亡面板：被谁、用什么枪击倒，对方剩多少血，这条命里互相打了多少伤害 */
  /* can：可以按键立即复活了；left：还有几秒自动复活 */
  fallen(k, q, how, can, left = 0) {
    this.el.picks.classList.toggle('can', !!can); { const n = Math.max(1, Math.ceil(left)), e = $('.again i', this.el.picks); if (e && e.textContent !== String(n)) e.textContent = n }
    this._set('fall', k ? [k.id, how.lost, Math.ceil(k.hp), Math.ceil(k.armor), settings.lang].join() : '', () => {
      const e = this.el.fall, first = e.hidden; e.hidden = !k; this.el.hud.classList.toggle('dead', !!k); if (!k) return
      const line = (n, d) => (n ? `<b>${Math.round(d)}</b><span>${s('hitsN', { n })}</span>` : '<b>0</b>')
      e.innerHTML = `<div class="who"><p>${s('killedBy')}</p><h2>${esc(k.name)}</h2><div class="bar"><i style="transform:scaleX(${!how.lost ? Math.max(0, k.hp) / BODY.hp : 0})"></i></div><p>${!how.lost ? s('left', { n: Math.ceil(k.hp + k.armor) }) : s('gone')}</p></div>
        <div class="with">${icon(how.gun)}<p>${WEAPONS[how.gun].name}${how.head ? HEAD + s('head') : ''}</p></div>
        <dl><div><dt>${s('dealt')}</dt><dd>${line(q?.outN, q?.out || 0)}</dd></div><div><dt>${s('took')}</dt><dd>${line(q?.inN, q?.in || 0)}</dd></div></dl>`
      if (first) { e.style.animation = 'none'; e.getBoundingClientRect(); e.style.animation = '' }
    })
  }
  /* 阵亡后屏幕底部的一条：下一条命带的枪，点它（或按选枪键）打开完整的选枪页；点别处立即重生 */
  picks(on) {
    const e = this.el.picks; if (e.hidden === !on) return; e.hidden = !on; this.el.vcur.hidden = true; this.moved = 0; this.hot = false; if (!on) return
    this._load(); const r = e.getBoundingClientRect(); this.vc = { x: r.left + r.width / 2, y: r.top - 20 }
  }
  _load() {
    const key = (a, or) => (touchy() ? '' : `<kbd>${keyName(binds[a].find(Boolean) || or, settings.lang)}</kbd>`)
    this.el.picks.innerHTML = `<button class="swap" data-do="swap">${prefs.loadout.map((g) => `<i>${icon(g)}<b>${WEAPONS[g].name}</b><small>${s(WEAPONS[g].cls)}</small></i>`).join('')}<em>${key('arms', 'KeyB')}${s('swapGun')}</em></button><p class="again">${key('fire', 'Space')}${s('again')}<i></i></p>`
  }
  /* 鼠标锁定时自己画的光标：动了鼠标才出现 */
  point(dx, dy) {
    const c = this.vc; if (!c || !(dx || dy)) return
    c.x = Math.max(4, Math.min(innerWidth - 4, c.x + dx)); c.y = Math.max(4, Math.min(innerHeight - 4, c.y + dy)); this.el.vcur.hidden = false; this.el.vcur.style.transform = `translate(${c.x}px, ${c.y}px)`
    const on = this.aimed(); if (on) this.moved = performance.now(); if (on !== this.hot) { this.hot = on; $('.swap', this.el.picks).classList.toggle('hot', on) }
  }
  aimed() { return !!this.vc && !!document.elementFromPoint(this.vc.x, this.vc.y)?.closest('.swap') }
  /* 正要换枪：最近两秒半里指过换枪按钮，先不自动重生 */
  busy() { return performance.now() - (this.moved || -9999) < 2500 }
  /* 压暗整个画面，0 到 1 */
  dim(k) { k = Math.round(k * 50) / 50; if (k === (this.dk || 0)) return; this.dk = k; const e = this.el.blink; e.style.animation = 'none'; e.style.opacity = k * 0.92 }
  /* 重生：从黑里睁开眼 */
  blink() { const e = this.el.blink; e.style.animation = 'none'; e.getBoundingClientRect(); e.style.animation = 'blink .38s ease-out' }
  fps(v) { this.el.fps.hidden = !settings.showFps; this.el.fps.textContent = v + ' FPS' }
  board(on, state, me, five) { this.el.board.hidden = !on; if (on && state.rd) return this._set('bd', state.players.map((p) => [p.kills, p.deaths, p.money, p.alive, p.load]).join() + state.rd.score + settings.lang, () => { this.el.board.innerHTML = `<header><h2>${s('maps')[place()][0]}</h2><p>${t5('board', { n: state.rd.first })}</p></header>${five.table(state, me)}` }); if (on) this._set('bd', state.players.map((p) => [p.kills, p.deaths, p.hits, p.cur, p.gun]).join() + settings.lang, () => { this.el.board.innerHTML = `<header><h2>${s('maps')[prefs.map][0]}</h2><p>${s('first', { n: MATCH.firstTo })}</p></header>${this._table(state, me)}` }) }
}
Object.assign(UI.prototype, SettingsPage)
