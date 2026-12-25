/* 界面：战斗 HUD、菜单、设置、结算。全部是 DOM，文字走三语词典。 */
import { LANGUAGES } from '../../src/i18n.js'
import { settings } from '../../src/config.js'
import { enemies, prefs, savePrefs } from './prefs.js'
import { s } from './strings.js'
import { MATCH, BODY } from '../core/constants.js'
import { MAPS } from '../core/maps/index.js'
import { CLASSES, WEAPONS, gunOf } from '../core/weapons.js'
import { imageUrl } from './assets.js'

const $ = (q, r = document) => r.querySelector(q)
const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const icon = (id) => `<img class="gi" src="${imageUrl(`gun/${id}.webp`)}" alt="${WEAPONS[id].name}" draggable="false">`
const HEAD = '<svg class="hd" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.5v4M10 14.5v4M1.5 10h4M14.5 10h4"/><circle cx="10" cy="10" r="5.6"/><circle class="f" cx="10" cy="10" r="2.1"/></svg>'
/* 击杀徽记：菱形枪口焰，每多一杀点亮一片刃 */
const BADGE = `<svg viewBox="-60 -60 120 120"><circle class="ring" r="46"/><g class="blades">${[0, 1, 2, 3, 4].map((i) => `<path transform="rotate(${i * 72 - 144})" d="M0 -54L8 -38L0 -31L-8 -38Z"/>`).join('')}</g><path class="core" d="M0 -26L15 0L0 26L-15 0Z"/><path class="cut" d="M0 -26V26"/><path class="eye" d="M-30 0H30M0 -15V15"/></svg>`
const pct = (a, b) => (b ? Math.round(a / b * 100) : 0) + '%'
/* 排名：击杀多者在前，相同则死亡少者在前 */
const ranked = (state) => [...state.players].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.id - b.id)
const touchy = () => document.body.classList.contains('touch')

export class UI {
  constructor(root, on) {
    this.on = on; this.root = root
    root.innerHTML = `
      <div id="hud" class="layer" hidden>
        <div id="scope" hidden><svg viewBox="-500 -500 1000 1000"><path class="mask" fill-rule="evenodd" d="M-3000 -3000H3000V3000H-3000ZM0 -452A452 452 0 1 0 0 452A452 452 0 1 0 0 -452Z"/><circle class="rim" r="452"/><path class="hair" d="M-452 0H-26M26 0H452M0 26V452M0 -26V-452"/><path class="post" d="M-452 0H-190M190 0H452M0 190V452"/><path class="tick" d="M-60 -7V7M-110 -7V7M60 -7V7M110 -7V7M-7 60H7M-7 110H7M-5 155H5"/><circle class="dot" r="2.6"/></svg></div>
        <div id="cross"><i></i><i></i><i></i><i></i></div>
        <svg id="marker" viewBox="0 0 44 44"><path d="M8 8l8 8M36 8l-8 8M8 36l8-8M36 36l-8-8"/></svg>
        <div id="dirs"></div>
        <div id="top"><div class="s me"><b></b><small></small></div><div id="clock"><b></b><small></small></div><div class="s foe"><b></b><small></small></div></div>
        <div id="vital"><b></b><span></span><div class="bar"><div class="hp"><u></u><i></i></div><div class="ar"><i></i></div></div></div>
        <div id="ammo"><small></small><b></b><span></span><div class="slots"></div></div>
        <div id="note" hidden><span></span><div class="r"><i></i></div></div>
        <div id="feed"></div><div id="kill">${BADGE}<p></p></div><div id="big" hidden></div><div id="fps" hidden></div><div id="board" hidden></div>
      </div>
      <div id="menu" class="layer" hidden></div><div id="panel" class="layer" hidden></div>
      <div id="load" class="layer"><div class="art"></div><h1>NEXUS</h1><div class="foot"><h2></h2><div class="bar"><i></i></div><div class="msg"></div></div></div>`
    this.el = Object.fromEntries(['hud', 'cross', 'marker', 'dirs', 'top', 'clock', 'vital', 'ammo', 'note', 'feed', 'kill', 'big', 'fps', 'board', 'menu', 'panel', 'load', 'scope'].map((k) => [k, $('#' + k, root)]))
    this.cache = {}; this.arcs = []; this.mk = 0; this.kt = 0; this.spin = { yaw: 0, pitch: 0, v: 0, drag: false }
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-do]'); if (!b) return
      on.click(); const [a, v] = b.dataset.do.split(':'); this[a] ? this[a](v, b) : on[a]?.(v)
    })
    root.addEventListener('input', (e) => {
      const k = e.target.dataset.set; if (!k) return
      settings[k] = +e.target.value; e.target.parentNode.querySelector('output').textContent = this._fmt(k); savePrefs(); on.setting(k)
    })
    // 选枪页：拖动空白处转动枪
    root.addEventListener('pointerdown', (e) => { if (!e.target.closest('.turn')) return; e.target.setPointerCapture?.(e.pointerId); this.spin.drag = true; this.spin.x = e.clientX; this.spin.y = e.clientY })
    root.addEventListener('pointermove', (e) => { const q = this.spin; if (!q.drag) return; const d = (e.clientX - q.x) * 0.009; q.yaw += d; q.v = d; q.pitch = Math.max(-0.7, Math.min(0.7, q.pitch + (e.clientY - q.y) * 0.006)); q.x = e.clientX; q.y = e.clientY })
    for (const n of ['pointerup', 'pointercancel']) root.addEventListener(n, () => { this.spin.drag = false })
    this.cover()
  }
  loading(p, msg) { $('.bar i', this.el.load).style.transform = `scaleX(${p})`; $('.msg', this.el.load).textContent = msg || s('loading') }
  fail(msg) { this.loading(0, msg); $('.bar', this.el.load).hidden = true }
  cover() { clearTimeout(this.fade); $('h2', this.el.load).textContent = s('maps')[prefs.map][0]; $('.art', this.el.load).style.backgroundImage = `url(${imageUrl(`map/${prefs.map}/thumb.webp`)})`; this.el.load.hidden = false; this.el.load.style.opacity = 1; this.loading(0) }
  loaded() { this.el.load.style.opacity = 0; this.fade = setTimeout(() => { this.el.load.hidden = true }, 500) }

  _seg(act, list, cur) { return `<div class="seg">${list.map(([v, l]) => `<button data-do="${act}:${v}" class="${String(v) === String(cur) ? 'on' : ''}" aria-pressed="${String(v) === String(cur)}">${l}</button>`).join('')}</div>` }
  menu(show = true) {
    this.view = show ? 'menu' : null; this.el.menu.hidden = !show; if (!show) return
    document.documentElement.lang = settings.lang
    const m = MAPS[prefs.map]
    this.el.menu.innerHTML = `
      <header><h1>NEXUS</h1><nav><button data-do="settings:menu">${s('settings')}</button><button data-do="credits">${s('credits')}</button>${this._seg('lang', LANGUAGES.map((l) => [l.code, l.label]), settings.lang)}</nav></header>
      <main>
        <h2>${s('maps')[prefs.map][0]}</h2><p class="sub">${s('maps')[prefs.map][1]}</p>
        <div class="maps" role="group" aria-label="${s('map')}">${Object.keys(MAPS).map((k) => `<button data-do="map:${k}" class="${k === prefs.map ? 'on' : ''}" aria-pressed="${k === prefs.map}"><img src="${imageUrl(`map/${k}/thumb.webp`)}" alt=""><b>${s('maps')[k][0]}</b></button>`).join('')}</div>
        <div class="opt"><span>${s('diff')}</span>${this._seg('level', ['easy', 'normal', 'hard', 'elite'].map((k) => [k, s(k)]), prefs.level)}<small>${s('d' + prefs.level[0].toUpperCase() + prefs.level.slice(1))}</small></div>
        <div class="opt"><span>${s('enemies')}</span>${this._seg('count', m.enemies.map((k) => [k, k]), enemies())}</div>
        <button class="arms" data-do="arsenal:menu" aria-label="${s('arms')}">${prefs.loadout.map((g) => `<i>${icon(g)}<b>${WEAPONS[g].name}</b></i>`).join('')}<em>${s('change')}</em></button>
        <p class="rotate">${s('rotateHint')}</p>
        <div class="start"><button class="go" data-do="play">${s('play')}</button><p>${s('sub')}<br>${s('first', { n: MATCH.firstTo })}</p></div>
      </main>`
  }
  /* 选枪：点一把立即生效；战斗中打开时另有“继续” */
  arsenal(from) {
    const fresh = this.view !== 'arsenal'; this.from = from; this.view = 'arsenal'; this.el.panel.hidden = false
    const g = this.shown ||= prefs.loadout[0], w = WEAPONS[g], st = s('st'), d = w.dmg[0], n = w.pellets > 1 ? `×${w.pellets}` : '', rate = 1 / w.interval, load = w.shell ? w.shell.start + w.shell.each * w.mag : w.reload
    const card = (k) => { const on = prefs.loadout.includes(k); return `<button data-do="pick:${k}" class="${on ? 'on' : ''}${k === g ? ' cur' : ''}" aria-pressed="${on}">${icon(k)}<b>${WEAPONS[k].name}</b></button>` }
    const bars = [[st[0], `${d[1]}${n}`, d[1] * w.pellets / 260], [st[1], `${d[2]}${n}`, d[2] * w.pellets / 300], [st[2], rate.toFixed(rate < 5 ? 1 : 0) + s('perS'), rate / 14], [st[3], w.mag, Math.sqrt(w.mag / 100)], [st[4], load.toFixed(1) + s('sec'), 1 - load / 5.5], [st[5], w.speed.toFixed(1) + s('mps'), (w.speed - 4) / 1.8]]
    const about = `<h2>${w.name}</h2><p>${s(w.cls)}</p><p>${s('gun')[g]}</p><dl>${bars.map(([a, b, k]) => `<div><dt>${a}</dt><dd>${b}</dd><i style="--k:${Math.max(0.04, Math.min(1, k)).toFixed(3)}"></i></div>`).join('')}</dl>`
    if (!fresh && $('#arsenal', this.el.panel)) {       // 只换选中状态和右侧资料，列表不重建，不会闪
      this.el.panel.querySelectorAll('[data-do^=pick]').forEach((b) => { const k = b.dataset.do.slice(5), on = prefs.loadout.includes(k); b.classList.toggle('on', on); b.classList.toggle('cur', k === g); b.setAttribute('aria-pressed', on) })
      const e = $('.about', this.el.panel); e.innerHTML = about; return
    }
    this.el.panel.innerHTML = `<div id="arsenal"><div class="list"><header><h2>${s('arms')}</h2><p>${s(touchy() ? 'armsHintT' : 'armsHint')}</p></header>
      ${CLASSES.map((c) => { const l = Object.keys(WEAPONS).filter((k) => WEAPONS[k].cls === c); return `<section style="--n:${l.length}"><h3>${s(c)}</h3><div>${l.map(card).join('')}</div></section>` }).join('')}</div>
      <div class="show"><div class="turn"></div><div class="about">${about}</div><button class="go" data-do="${from === 'pause' ? 'resume' : 'close'}">${from === 'pause' ? s('resume') : s('done')}</button></div></div>`
  }
  /* 展示枪的空位在屏幕上的位置 */
  stand() { return $('.turn', this.el.panel).getBoundingClientRect() }
  pick(g) { prefs.loadout[WEAPONS[g].slot] = g; this.shown = g; this.spin.pop = 0; savePrefs(); this.on.loadout(g); this.arsenal(this.from) }
  level(v) { prefs.level = v; savePrefs(); this.menu() }
  count(v) { prefs.crowd[prefs.map] = +v; savePrefs(); this.menu() }
  map(v) { if (v === prefs.map) return; prefs.map = v; savePrefs(); this.menu(); this.on.map(v) }
  // 不用 i18n 的 setLanguage：它会改写原版的存档
  lang(v) { settings.lang = v; savePrefs(); window.dispatchEvent(new Event('nexus-language-change')); this.cache = {}; this.view === 'menu' ? this.menu() : this.settings(this.from) }
  _fmt(k) { return k === 'fov' ? settings.fov + '°' : k === 'sens' || k === 'touchSens' ? settings[k].toFixed(2) : k === 'resolution' ? settings[k] + '%' : Math.round(settings[k] * 100) + '%' }
  _range(k, label, a, b, st) { return `<div class="row"><span>${label}</span><label><input type="range" aria-label="${label}" data-set="${k}" min="${a}" max="${b}" step="${st}" value="${settings[k]}"><output>${this._fmt(k)}</output></label></div>` }
  settings(from) {
    this.from = from; this.view = 'settings'; const onoff = (k) => this._seg('tog', [[k + '.1', s('on')], [k + '.', s('off')]], k + '.' + (settings[k] ? 1 : ''))
    const col = [['#ffffff', 'swatchWhite'], ['#4df3ff', 'swatchCyan'], ['#6bff7a', 'swatchGreen'], ['#ffe14d', 'swatchYellow'], ['#ff7ad9', 'swatchPink']], T = touchy(), pause = from === 'pause'
    const body = `
      <section><h3>${s('secPlay')}</h3>
        ${T ? this._range('touchSens', s('setTouchSens'), 0.2, 3, 0.05) : this._range('sens', s('setSens'), 0.05, 4, 0.01)}${this._range('fov', s('setFov'), 80, 115, 1)}
        <div class="row"><span>${s('setInvert')}</span>${onoff('invertY')}</div>
        <div class="row"><span>${s('setCross')}</span><div class="sw">${col.map(([c, n]) => `<button data-do="color:${c.slice(1)}" aria-label="${s(n)}" style="background:${c}" class="${settings.crossColor === c ? 'on' : ''}"></button>`).join('')}<svg class="xp" viewBox="-20 -20 40 40" style="color:${settings.crossColor}" aria-hidden="true"><path d="M-12 0H-5M5 0H12M0 -12V-5M0 5V12"/></svg></div></div></section>
      <section><h3>${s('secSound')}</h3>${this._range('volume', s('setMaster'), 0, 1, 0.01)}${this._range('volMusic', s('setMusic'), 0, 1, 0.01)}</section>
      <section><h3>${s('secScreen')}</h3>
        ${pause ? '' : `<div class="row"><span>${s('setQuality')}</span>${this._seg('quality', [['auto', s('auto')], ['high', s('qualityHigh')], ['medium', s('qualityMedium')], ['low', s('qualityLow')]], prefs.quality)}</div><p class="hint">${s('reloadNote')}</p>`}
        <div class="row"><span>${s('setFps')}</span>${onoff('showFps')}</div>
        <div class="row"><span>${s('language')}</span>${this._seg('lang', LANGUAGES.map((l) => [l.code, l.label]), settings.lang)}</div></section>`
    const old = $('#set .cols', this.el.panel), top = old ? old.scrollTop : 0
    this.el.panel.hidden = false
    this.el.panel.innerHTML = `<div id="set"><header><h2>${pause ? s('paused') : s('settings')}</h2>${pause ? `<button class="go" data-do="resume">${s('resume')}</button><button class="alt" data-do="arsenal:pause">${s('arms')}</button><button class="alt" data-do="quit">${s('toMenu')}</button>` : `<button class="go" data-do="close">${s('done')}</button>`}</header>
      <div class="cols">${body}${T ? '' : `<section class="keys"><h3>${s('secKeys')}</h3><dl>${this._keys(s('keys'))}</dl></section>`}</div></div>`
    if (old) { $('#set', this.el.panel).style.animation = 'none'; $('#set .cols', this.el.panel).scrollTop = top }
  }
  _keys(list) { return list.map(([a, b]) => `<div><dt>${a.split(' / ').map((g) => (/^(\S )+\S$/.test(g) ? g.split(' ') : [g]).map((k) => `<kbd>${k}</kbd>`).join('')).join('<u>/</u>')}</dt><dd>${b}</dd></div>`).join('') }
  tog(v) { const [k, x] = v.split('.'); settings[k] = !!x; savePrefs(); this.on.setting(k); this.settings(this.from) }
  color(v) { settings.crossColor = '#' + v; savePrefs(); this.settings(this.from) }
  quality(v) { if (v === prefs.quality) return; prefs.quality = v; savePrefs(); location.reload() }
  close() { if (this.from === 'end' && this.view === 'arsenal') { this.shown = null; return this.on.again() } this.el.panel.hidden = true; this.shown = null; if (this.from === 'menu' || this.view === 'credits') { this.view = 'menu'; this.menu() } }
  credits() {
    this.view = 'credits'; this.el.panel.hidden = false
    this.el.panel.innerHTML = `<div id="credits"><h2>${s('credits')}</h2>
      <p>Textures, props, sky: <a href="https://polyhaven.com" target="_blank" rel="noopener">Poly Haven</a>, CC0.</p>
      <p>Character and movement clips: <a href="https://github.com/microsoft/Microsoft-Rocketbox" target="_blank" rel="noopener">Microsoft Rocketbox</a>, © 2020 Microsoft, MIT License. Recoloured and re-posed.</p>
      <p>Barlow Condensed: © 2017 The Barlow Project Authors, SIL OFL 1.1.</p><p>three.js: MIT License.</p>
      ${globalThis.__nxFiles ? '' : '<p><a href="./LICENSES.txt" target="_blank">LICENSES.txt</a></p>'}<div class="btns"><button class="go" data-do="close">${s('done')}</button></div></div>`
  }
  result(me, state) {
    this.view = 'end'; this.el.panel.hidden = false
    const list = ranked(state), place = state.winner === me.id ? 1 : Math.max(2, list.indexOf(me) + 1)
    this.el.panel.innerHTML = `<div id="end"><header><h2 class="${place === 1 ? 'win' : ''}">${place === 1 ? s('win') : s('place', { n: place })}</h2><p>${s('maps')[prefs.map][0]} · ${s(prefs.level)}</p></header>
      <div class="stats">${[[me.kills, s('k')], [me.deaths, s('d')], [pct(me.heads, me.hits), s('hs')], [pct(me.hits, me.shots), s('acc')], [me.best, s('best')]].map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('')}</div>
      <div class="tab">${this._table(state, me)}</div>
      <div class="btns"><button class="go" data-do="play">${s('rematch')}</button><button class="alt" data-do="arsenal:end">${s('arms')}</button><button class="alt" data-do="quit">${s('toMenu')}</button></div></div>`
  }
  _table(state, me) { return `<table><tr><th></th><th>${s('player')}</th><th>${s('arms')}</th><th>${s('k')}</th><th>${s('d')}</th><th>${s('hs')}</th></tr>${ranked(state).map((p, i) => `<tr class="${p === me ? 'me' : ''}"><td>${i + 1}</td><td>${esc(p === me ? s('you') : p.name)}</td><td>${icon(gunOf(p).id)}</td><td>${p.kills}</td><td>${p.deaths}</td><td>${pct(p.heads, p.hits)}</td></tr>`).join('')}</table>` }

  /* ---------- 战斗中 ---------- */
  battle(on) { this.el.hud.hidden = !on; if (on) { this.el.feed.innerHTML = ''; this.el.kill.style.opacity = 0; this.el.big.hidden = true; this.arcs.forEach((a) => a.e.remove()); this.arcs = []; this.cache = {}; this.feedN = [] } }
  _set(k, v, f) { if (this.cache[k] !== v) { this.cache[k] = v; f(v) } }
  frame(me, state, view, dt) {
    const w = gunOf(me)
    const E = this.el, set = this._set.bind(this), order = ranked(state), top = order.find((p) => p !== me), place = order.indexOf(me) + 1
    set('mk', me.kills, (v) => { $('.me b', E.top).textContent = v }); set('fk', top.kills, (v) => { $('.foe b', E.top).textContent = v })
    set('mn', place + !me.kills + settings.lang, () => { $('.me small', E.top).textContent = s('place', { n: place }); E.top.classList.toggle('lead', place === 1 && me.kills > 0); $('small', E.clock).textContent = s('first', { n: MATCH.firstTo }) }); set('fn', top.name, (v) => { $('.foe small', E.top).textContent = v })
    const t = Math.ceil(state.timeLeft); set('t', t, (v) => { $('b', E.clock).textContent = `${v / 60 | 0}:${String(v % 60).padStart(2, '0')}` })
    set('hp', Math.ceil(me.hp), (v) => { $('b', E.vital).textContent = v; for (const e of E.vital.querySelectorAll('.hp i, .hp u')) e.style.transform = `scaleX(${v / BODY.hp})`; E.vital.classList.toggle('low', v <= 35) }); set('ar', Math.ceil(me.armor), (v) => { $('span', E.vital).textContent = v || ''; $('.ar i', E.vital).style.transform = `scaleX(${v / BODY.armor})` })
    set('mag', me.gun + me.mag, () => { const v = me.mag; $('b', E.ammo).textContent = v; $('span', E.ammo).textContent = '/ ' + w.mag; E.ammo.classList.toggle('low', v <= w.mag * 0.28 && v > 0); E.ammo.classList.toggle('empty', !v) })
    set('gun', me.load + me.gun, () => { $('small', E.ammo).textContent = w.name; $('.slots', E.ammo).innerHTML = me.load.map((g, i) => `<i class="${i === me.cur ? 'on' : ''}"><kbd>${i + 1}</kbd>${icon(g)}</i>`).join('') })
    const rel = me.reloadT > 0, low = !rel && me.alive && me.mag <= Math.min(5, w.mag * 0.25)
    set('note', rel ? 1 : low ? 2 : 0, (v) => { E.note.hidden = !v; $('span', E.note).textContent = v === 1 ? s('reloading') : s('low'); $('.r', E.note).hidden = v !== 1 }); if (rel) $('.r i', E.note).style.transform = `scaleX(${w.shell ? (me.mag + 1 - me.reloadT / w.shell.each) / w.mag : 1 - me.reloadT / w.reload})`
    // 准星：间隙就是真实散布
    const show = me.alive && settings.showCross && view.ads < 0.5; set('xs', show, (v) => { E.cross.style.display = v ? '' : 'none' })
    const sc = me.alive && w.scope && view.ads > 0.72 ? w.scope : 0; set('sc', sc, (v) => { E.scope.hidden = !v; E.scope.className = 's' + v })
    if (show) {
      const g = Math.round(Math.max(3, Math.min(90, view.gap))); set('g', g + settings.crossColor, () => { const L = 7, W = 2, q = E.cross.children; E.cross.style.color = settings.crossColor; const r = [[-g - L, -W / 2, L, W], [g, -W / 2, L, W], [-W / 2, -g - L, W, L], [-W / 2, g, W, L]]; r.forEach(([x, y, w, h], i) => { q[i].style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px` }) })
    }
    if (this.mk > 0) { this.mk -= dt; E.marker.style.opacity = Math.max(0, Math.min(1, this.mk * 7)); E.marker.style.transform = `scale(${1 + Math.max(0, this.mk - 0.16) * 3})` }
    if (this.kt > 0) { this.kt -= dt; E.kill.style.opacity = Math.max(0, Math.min(1, this.kt * 3)) }
    this.arcs = this.arcs.filter((a) => { a.t -= dt; if (a.t <= 0) { a.e.remove(); return false } a.e.style.opacity = Math.min(1, a.t * 1.4); a.e.style.transform = `rotate(${(view.yaw - Math.atan2(-(a.p[0] - view.pos.x), -(a.p[2] - view.pos.z))) * 57.2958}deg)`; return true })
  }
  hitMark(zone, kill) { this.mk = kill ? 0.42 : 0.24; const m = this.el.marker; m.setAttribute('class', kill ? 'kill' : zone === 'head' ? 'head' : '') }
  killed(name, head, streak) {
    const e = this.el.kill, n = Math.min(5, streak), cry = s('streakN')[Math.min(6, streak)] || ''; this.kt = 1.9
    e.className = `n${n}${head ? ' hs' : ''}`; $('p', e).innerHTML = `${s('by', { n: esc(name) })}${cry || head ? `<small>${[cry, head && s('head')].filter(Boolean).join(' · ')}</small>` : ''}`
    e.querySelectorAll('.blades path').forEach((b, i) => b.classList.toggle('on', [2, 1, 3, 0, 4].indexOf(i) < n))
    const g = $('svg', e); g.style.animation = 'none'; g.getBoundingClientRect(); g.style.animation = ''
  }
  from3d(p) { const e = document.createElement('div'); this.el.dirs.append(e); this.arcs.push({ e, p, t: 1.3 }); if (this.arcs.length > 4) this.arcs.shift().e.remove() }
  kill(a, b, head, mine, gun) { const e = document.createElement('div'); e.className = mine ? 'mine' : a === s('you') || b === s('you') ? 'hurt' : ''; e.innerHTML = `${esc(a)} ${icon(gun)}${head ? HEAD : ''} ${esc(b)}`; this.el.feed.append(e); setTimeout(() => e.remove(), 4500); while (this.el.feed.children.length > 4) this.el.feed.firstChild.remove() }
  big(t, sub = '', extra = '') { this._set('big', t + sub + extra, () => { this.el.big.hidden = !t; this.el.big.className = extra ? 'x' : ''; this.el.big.innerHTML = t ? `<b>${esc(t)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}${extra}` : '' }) }
  /* 开局倒数：键鼠玩家顺便看一眼按键 */
  ready(n) { this.big(String(n), s('wait'), touchy() ? '' : `<dl>${this._keys(s('keys').slice(0, 8))}</dl>`) }
  /* 被谁、用什么枪击倒，对方还剩多少血 */
  fallen(k) { this.big(s('killed', { n: k.name }), '', `<p>${icon(gunOf(k).id)}<span>${WEAPONS[gunOf(k).id].name}</span><span>${s('left', { n: Math.ceil(k.hp + k.armor) })}</span></p>`) }
  fps(v) { this.el.fps.hidden = !settings.showFps; this.el.fps.textContent = v + ' FPS' }
  board(on, state, me) { this.el.board.hidden = !on; if (on) this._set('bd', state.players.map((p) => [p.kills, p.deaths, p.hits, p.cur, p.gun]).join() + settings.lang, () => { this.el.board.innerHTML = `<header><h2>${s('maps')[prefs.map][0]}</h2><p>${s('first', { n: MATCH.firstTo })}</p></header>${this._table(state, me)}` }) }
}
