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
/* 击杀徽记：菱形枪口焰，每多一杀点亮一片刃 */
const BADGE = `<svg viewBox="-60 -60 120 120"><circle class="ring" r="46"/><g class="blades">${[0, 1, 2, 3, 4].map((i) => `<path transform="rotate(${i * 72 - 144})" d="M0 -54L8 -38L0 -31L-8 -38Z"/>`).join('')}</g><path class="core" d="M0 -26L15 0L0 26L-15 0Z"/><path class="cut" d="M0 -26V26"/><path class="eye" d="M-30 0H30M0 -15V15"/></svg>`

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
        <div id="vital"><b></b><span></span><div class="bar"><i></i></div></div>
        <div id="ammo"><b></b><span></span><small></small><div class="slots"></div></div>
        <div id="note" hidden><span></span><div class="r"><i></i></div></div>
        <div id="feed"></div><div id="kill">${BADGE}<p></p></div><div id="big" hidden></div><div id="fps" hidden></div><div id="board" hidden></div>
      </div>
      <div id="menu" class="layer" hidden></div><div id="panel" class="layer" hidden></div>
      <div id="load" class="layer"><h1>NEXUS</h1><div class="bar"><i></i></div><div class="msg"></div></div>`
    this.el = Object.fromEntries(['hud', 'cross', 'marker', 'dirs', 'top', 'clock', 'vital', 'ammo', 'note', 'feed', 'kill', 'big', 'fps', 'board', 'menu', 'panel', 'load', 'scope'].map((k) => [k, $('#' + k, root)]))
    this.cache = {}; this.arcs = []; this.mk = 0; this.kt = 0
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-do]'); if (!b) return
      on.click(); const [a, v] = b.dataset.do.split(':'); this[a] ? this[a](v, b) : on[a]?.(v)
    })
    root.addEventListener('input', (e) => {
      const k = e.target.dataset.set; if (!k) return
      settings[k] = +e.target.value; e.target.parentNode.querySelector('output').textContent = this._fmt(k); savePrefs(); on.setting(k)
    })
    this.loading(0)
  }
  loading(p, msg) { $('.bar i', this.el.load).style.transform = `scaleX(${p})`; $('.msg', this.el.load).textContent = msg || s('loading') }
  fail(msg) { this.loading(0, msg); $('.bar', this.el.load).hidden = true }
  cover() { clearTimeout(this.fade); this.el.load.hidden = false; this.el.load.style.opacity = 1; this.loading(0) }
  loaded() { this.el.load.style.opacity = 0; this.fade = setTimeout(() => { this.el.load.hidden = true }, 500) }

  _seg(act, list, cur) { return `<div class="seg">${list.map(([v, l]) => `<button data-do="${act}:${v}" class="${String(v) === String(cur) ? 'on' : ''}" aria-pressed="${String(v) === String(cur)}">${l}</button>`).join('')}</div>` }
  menu(show = true) {
    this.view = show ? 'menu' : null; this.el.menu.hidden = !show; if (!show) return
    document.documentElement.lang = settings.lang
    this.el.menu.innerHTML = `<div>
      <h1>NEXUS</h1><p class="sub">${s('sub')} · ${s('first', { n: MATCH.firstTo })}</p><p class="rotate">${s('rotateHint')}</p>
      <div class="row maps"><span>${s('map')}</span><div>${Object.keys(MAPS).map((k) => `<button data-do="map:${k}" class="${k === prefs.map ? 'on' : ''}" aria-pressed="${k === prefs.map}"><img src="${imageUrl(`map/${k}/thumb.webp`)}" alt=""><b>${s('maps')[k][0]}</b><em>${s('maps')[k][1]}</em></button>`).join('')}</div></div>
      <div class="row"><span>${s('diff')}</span>${this._seg('level', ['easy', 'normal', 'hard', 'elite'].map((k) => [k, s(k)]), prefs.level)}<small>${s('d' + prefs.level[0].toUpperCase() + prefs.level.slice(1))}</small></div>
      <div class="row"><span>${s('arms')}</span><button class="arms" data-do="arsenal:menu">${prefs.loadout.map((g) => `<i>${icon(g)}<b>${WEAPONS[g].name}</b></i>`).join('')}<em>${s('change')}</em></button></div>
      <div class="row"><span>${s('enemies')}</span>${this._seg('count', MAPS[prefs.map].enemies.map((k) => [k, k]), enemies())}</div>
      <div class="row lang"><span>${s('language')}</span>${this._seg('lang', LANGUAGES.map((l) => [l.code, l.label]), settings.lang)}</div>
      <div class="row" style="margin:22px 0 0"><button class="go" data-do="play">${s('play')}</button><button class="alt" data-do="settings:menu">${s('settings')}</button><button class="alt" data-do="credits">${s('credits')}</button></div></div>
      <div id="keys">${s('keys').map(([a, b]) => `<b>${a}</b><span>${b}</span>`).join('')}</div>`
  }
  /* 选枪：点一把立即生效；战斗中打开时另有“继续” */
  arsenal(from) {
    this.from = from; this.view = 'arsenal'; this.el.panel.hidden = false
    const card = (g) => { const w = WEAPONS[g], on = prefs.loadout.includes(g); return `<button data-do="pick:${g}" class="${on ? 'on' : ''}" aria-pressed="${on}">${icon(g)}<b>${w.name}</b></button>` }
    const g = this.shown || prefs.loadout[0], w = WEAPONS[g], st = s('st'), d = w.dmg[0], rate = (1 / w.interval).toFixed(w.interval > 0.2 ? 1 : 0), n = w.pellets > 1 ? `×${w.pellets}` : ''
    const stats = [[`${d[1]}${n} / ${d[2]}${n}`, st[0]], [rate + s('perS'), st[1]], [w.mag, st[2]], [(w.shell ? w.shell.start + w.shell.each * w.mag : w.reload).toFixed(1) + s('sec'), st[3]]]
    this.el.panel.innerHTML = `<div id="arsenal"><header><h2>${s('arms')}</h2><p>${s(document.body.classList.contains('touch') ? 'armsHintT' : 'armsHint')}</p></header>
      <div class="cols">${CLASSES.map((c) => `<section class="c-${c}"><h3>${s(c)}</h3><div>${Object.keys(WEAPONS).filter((k) => WEAPONS[k].cls === c).map(card).join('')}</div></section>`).join('')}</div>
      <footer><div class="about"><b>${w.name}</b><p>${s('gun')[g]}</p></div><dl>${stats.map(([a, b]) => `<div><dt>${b}</dt><dd>${a}</dd></div>`).join('')}</dl><button class="go" data-do="${from === 'pause' ? 'resume' : 'close'}">${from === 'pause' ? s('resume') : s('done')}</button></footer></div>`
  }
  pick(g) { prefs.loadout[WEAPONS[g].slot] = g; this.shown = g; savePrefs(); this.on.loadout(g); this.arsenal(this.from) }
  level(v) { prefs.level = v; savePrefs(); this.menu() }
  count(v) { prefs.crowd[prefs.map] = +v; savePrefs(); this.menu() }
  map(v) { if (v === prefs.map) return; prefs.map = v; savePrefs(); this.menu(); this.on.map(v) }
  // 不用 i18n 的 setLanguage：它会改写原版的存档
  lang(v) { settings.lang = v; savePrefs(); window.dispatchEvent(new Event('nexus-language-change')); this.cache = {}; this.view === 'menu' ? this.menu() : this.settings(this.from) }
  _fmt(k) { return k === 'fov' ? settings.fov + '°' : k === 'sens' || k === 'touchSens' ? settings[k].toFixed(2) : k === 'resolution' ? settings[k] + '%' : Math.round(settings[k] * 100) + '%' }
  _range(k, label, a, b, st) { return `<div class="row"><span>${label}</span><label><input type="range" aria-label="${label}" data-set="${k}" min="${a}" max="${b}" step="${st}" value="${settings[k]}"><output>${this._fmt(k)}</output></label></div>` }
  settings(from) {
    this.from = from; this.view = 'settings'; const onoff = (k) => this._seg('tog', [[k + '.1', s('on')], [k + '.', s('off')]], k + '.' + (settings[k] ? 1 : ''))
    const col = [['#ffffff', 'swatchWhite'], ['#4df3ff', 'swatchCyan'], ['#6bff7a', 'swatchGreen'], ['#ffe14d', 'swatchYellow'], ['#ff7ad9', 'swatchPink']]
    this.el.panel.hidden = false
    this.el.panel.innerHTML = `<div><h2>${from === 'pause' ? s('paused') : s('settings')}</h2>
      ${document.body.classList.contains('touch') ? this._range('touchSens', s('setTouchSens'), 0.2, 3, 0.05) : this._range('sens', s('setSens'), 0.05, 4, 0.01)}
      ${this._range('fov', s('setFov'), 80, 115, 1)}${this._range('volume', s('setMaster'), 0, 1, 0.01)}${this._range('volMusic', s('setMusic'), 0, 1, 0.01)}
      <div class="row"><span>${s('setCross')}</span><div class="sw">${col.map(([c, n]) => `<button data-do="color:${c.slice(1)}" aria-label="${s(n)}" style="background:${c}" class="${settings.crossColor === c ? 'on' : ''}"></button>`).join('')}</div></div>
      <div class="row"><span>${s('setInvert')}</span>${onoff('invertY')}</div><div class="row"><span>${s('setFps')}</span>${onoff('showFps')}</div>
      <div class="row"><span>${s('language')}</span>${this._seg('lang', LANGUAGES.map((l) => [l.code, l.label]), settings.lang)}</div>
      ${from === 'menu' ? `<div class="row"><span>${s('setQuality')}</span>${this._seg('quality', [['auto', s('auto')], ['high', s('qualityHigh')], ['medium', s('qualityMedium')], ['low', s('qualityLow')]], prefs.quality)}</div><p class="hint">${s('reloadNote')}</p>` : ''}
      <div class="btns">${from === 'pause' ? `<button class="go" data-do="resume">${s('resume')}</button><button class="alt" data-do="arsenal:pause">${s('arms')}</button><button class="alt" data-do="quit">${s('toMenu')}</button>` : `<button class="go" data-do="close">${s('done')}</button>`}</div></div>`
  }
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
    const win = state.winner === me.id, pct = (a, b) => (b ? Math.round(a / b * 100) : 0) + '%'
    this.el.panel.innerHTML = `<div><h2>${win ? s('win') : s('lose')}</h2><div class="stats">${[[me.kills, s('k')], [me.deaths, s('d')], [pct(me.heads, me.hits), s('hs')], [pct(me.hits, me.shots), s('acc')], [me.best, s('best')]].map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('')}</div>
      <div class="btns"><button class="go" data-do="play">${s('rematch')}</button><button class="alt" data-do="arsenal:end">${s('arms')}</button><button class="alt" data-do="quit">${s('toMenu')}</button></div></div>`
  }

  /* ---------- 战斗中 ---------- */
  battle(on) { this.el.hud.hidden = !on; if (on) { this.el.feed.innerHTML = ''; this.el.kill.style.opacity = 0; this.el.big.hidden = true; this.arcs.forEach((a) => a.e.remove()); this.arcs = []; this.cache = {}; this.feedN = [] } }
  _set(k, v, f) { if (this.cache[k] !== v) { this.cache[k] = v; f(v) } }
  frame(me, state, view, dt) {
    const w = gunOf(me)
    const E = this.el, set = this._set.bind(this), top = state.players.filter((p) => p !== me).sort((a, b) => b.kills - a.kills)[0]
    set('mk', me.kills, (v) => { $('.me b', E.top).textContent = v }); set('fk', top.kills, (v) => { $('.foe b', E.top).textContent = v })
    set('mn', s('you'), (v) => { $('.me small', E.top).textContent = v; $('small', E.clock).textContent = s('first', { n: MATCH.firstTo }) }); set('fn', top.name, (v) => { $('.foe small', E.top).textContent = v })
    const t = Math.ceil(state.timeLeft); set('t', t, (v) => { $('b', E.clock).textContent = `${v / 60 | 0}:${String(v % 60).padStart(2, '0')}` })
    set('hp', Math.ceil(me.hp), (v) => { $('b', E.vital).textContent = v; $('.bar i', E.vital).style.transform = `scaleX(${v / BODY.hp})`; E.vital.classList.toggle('low', v <= 35) }); set('ar', Math.ceil(me.armor), (v) => { $('span', E.vital).textContent = v || '' })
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
  kill(a, b, head, mine, gun) { const e = document.createElement('div'); e.className = mine ? 'mine' : ''; e.innerHTML = `${esc(a)} ${icon(gun)}${head ? `<em>${s('head')}</em>` : ''} ${esc(b)}`; this.el.feed.append(e); setTimeout(() => e.remove(), 4500); while (this.el.feed.children.length > 4) this.el.feed.firstChild.remove() }
  big(t, sub = '') { this._set('big', t + sub, () => { this.el.big.hidden = !t; this.el.big.innerHTML = t ? `${esc(t)}${sub ? `<small>${esc(sub)}</small>` : ''}` : '' }) }
  fps(v) { this.el.fps.hidden = !settings.showFps; this.el.fps.textContent = v + ' FPS' }
  board(on, state, me) { this.el.board.hidden = !on; if (on) this.el.board.innerHTML = `<table><tr><th>${s('scoreboard')}</th><th>${s('k')}</th><th>${s('d')}</th><th>${s('hs')}</th></tr>${[...state.players].sort((a, b) => b.kills - a.kills).map((p) => `<tr class="${p === me ? 'me' : ''}"><td>${esc(p === me ? s('you') : p.name)}</td><td>${p.kills}</td><td>${p.deaths}</td><td>${p.hits ? Math.round(p.heads / p.hits * 100) : 0}%</td></tr>`).join('')}</table>` }
}
