/* 5v5 爆破的界面：比分和存活、小地图、金钱、商店、装拆弹进度、队友名牌、报点、指令、回合结果。
 * 只在选了 5v5 时出现；血量、弹药、准星、击杀信息沿用 ui.js。 */
import './bomb.css'
import * as THREE from 'three'
import { settings } from '../../src/config.js'
import { RULES, isAtk, total } from '../core/rounds.js'
import { WEAPONS } from '../core/weapons.js'
import { imageUrl } from './assets.js'
import { keyName } from './binds.js'
import { b, lang, incText } from './bomb-text.js'
import { binds } from './options.js'
import { Shop } from './shop.js'
import { s } from './strings.js'

const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const gun = (id) => `<img class="gi" src="${imageUrl(`gun/${id}.webp`)}" alt="${WEAPONS[id].name}" draggable="false">`
const I = (d, box = 24) => `<svg viewBox="0 0 ${box} ${box}" aria-hidden="true">${d}</svg>`
export const BOMB = I('<path d="M4 8h16v11H4z"/><path class="c" d="M6.5 10.5h6v3h-6zM14.5 10.5h3v1.6h-3zM14.5 13.2h3v1.6h-3zM6.5 15.6h11v1.2h-11z"/><path d="M8 8V5h2v3M14 8V3.6h2V8"/>')
const KIT = I('<path d="M12 2.6 4.4 5.4v6.2c0 4.6 3.1 8.3 7.6 9.8 4.5-1.5 7.6-5.2 7.6-9.8V5.4z"/>'), PLATE = { light: KIT, heavy: KIT.replace('</svg>', '<path class="c" d="M12 6v12M7.4 11.6h9.2" stroke="#14120f" stroke-width="2.2"/></svg>') }
const cash = (n) => '$' + n.toLocaleString('en-US').replace(',', ' ')

export class BombUI {
  constructor(hud, root, tick) {
    hud.insertAdjacentHTML('beforeend', `<div id="r5" hidden>
      <div class="score"><div class="pips us"></div><b class="us"></b><div class="clock"><b></b><small></small></div><b class="them"></b><div class="pips them"></div></div>
      <canvas class="map"></canvas><div class="talk"></div><div class="tags"></div>
      <div class="earn"></div><div class="cash"><b></b><span></span></div>
      <div class="hint"></div><div class="work" hidden><span></span><div><i></i></div></div>
      <div class="banner" hidden></div><div class="watch" hidden></div></div>`)
    this.shop = new Shop(root, { gun, plate: PLATE, key: (a) => this.key(a), tick })
    const q = (x) => hud.querySelector('#r5 ' + x); this.el = { hud, r5: hud.querySelector('#r5'), us: q('.pips.us'), them: q('.pips.them'), a: q('b.us'), z: q('b.them'), clock: q('.clock'), map: q('.map'), talk: q('.talk'), tags: q('.tags'), cash: q('.cash'), earn: q('.earn'), hint: q('.hint'), work: q('.work'), banner: q('.banner'), watch: q('.watch') }
    this.c = {}; this.v = new THREE.Vector3(); this.names = []
  }
  _set(k, v, f) { if (this.c[k] !== v) { this.c[k] = v; f(v) } }
  key(a) { return document.body.classList.contains('touch') ? (a === 'use' || a === 'slot4' ? `<kbd>${b('use')}</kbd>` : '') : `<kbd>${keyName(binds[a].find(Boolean) || '', settings.lang)}</kbd>` }
  show(on, layout) {
    this.el.r5.hidden = !on; document.body.classList.toggle('bomb', on); document.body.classList.toggle('duel', on && !!layout.duel); this.c = {}; this.el.talk.innerHTML = this.el.tags.innerHTML = ''; this.names = []; this.el.banner.hidden = true; this.open(false); if (on) this._base(layout)
  }

  /* ---------- 每帧 ---------- */
  frame(me, eye, state, team, cam, dt, marks = []) {
    const E = this.el, rd = state.rd, B = rd.bomb, set = this._set.bind(this), mates = state.players.filter((p) => p.team === me.team), foes = state.players.filter((p) => p.team !== me.team), atk = isAtk(state, me)
    const pips = (l, own) => l.map((p) => `<i class="${p.alive ? '' : 'off'}${p === me ? ' me' : ''}">${own ? `<u style="height:${p.alive ? p.hp : 0}%"></u>` : ''}</i>`).join('')
    set('us', mates.map((p) => (p.alive ? Math.ceil(p.hp / 5) : 0)).join(), () => { E.us.innerHTML = pips(mates, true) }); set('them', foes.map((p) => p.alive).join(), () => { E.them.innerHTML = pips(foes) })
    set('a', rd.score[me.team], (v) => { E.a.textContent = v }); set('z', rd.score[1 - me.team], (v) => { E.z.textContent = v })
    const live = B.st === 'live', t = Math.ceil(state.phase === 'buy' ? state.phaseT : live ? B.t : state.timeLeft)
    set('clk', [t, state.phase, live, B.site, settings.lang, rd.n].join(), () => {
      E.clock.className = 'clock' + (live ? ' live' : state.phase === 'buy' ? ' buy' : t <= 15 ? ' late' : ''); E.clock.firstChild.innerHTML = live ? BOMB + B.site : `${t / 60 | 0}:${String(t % 60).padStart(2, '0')}`
      E.clock.lastChild.textContent = state.phase === 'buy' ? b('time') : `${b('round', { n: rd.n })} · ${b(atk ? 'atk' : 'def')}`
    })
    set('cash', me.money, (v) => { E.cash.firstChild.textContent = cash(v) }); set('car', B.st === 'held' && B.id === eye.id && (eye === me ? 'carry' : 'mateBomb') + settings.lang, (v) => { E.cash.lastChild.innerHTML = v ? BOMB + b(eye === me ? 'carry' : 'mateBomb') : '' })
    // 分出胜负后，一笔一笔列出这回合挣了多少
    set('earn', state.phase === 'after' || (state.phase === 'buy' && !this.shopOn) ? JSON.stringify(me.earn || {}) + settings.lang : '', (v) => { E.earn.innerHTML = v ? Object.entries(me.earn || {}).map(([k, n], i) => `<p style="animation-delay:${i * 0.22}s"><b>+${cash(n)}</b>${incText(k)}</p>`).join('') : '' })
    // 提示一次只给一条，按紧急程度
    const bag = me.alive && B.st === 'held' && B.id === me.id, site = bag && this.siteAt?.(me.pos), dist = Math.hypot(me.pos[0] - B.pos[0], me.pos[2] - B.pos[2]), nearGun = me.alive && me.near && rd.drops.find((g) => g.uid === me.near), a = this.key.bind(this)
    let h = ''; const take = nearGun ? a('use') + b('grab', { n: WEAPONS[nearGun.gun].name }) : ''; if (me.alive && !me.use) { const lift = me.nearBag ? a('use') + b('grabBag') : take; if (state.phase === 'after') h = take; else if (state.phase === 'buy') h = lift || `${a('arms') && a('arms') + b('buyHint') + '<em></em>'}${a('ready')}${b(me.ready ? 'readyWait' : 'ready')}`; else if (state.phase === 'live') { if (site) h = a('slot4') + b('plant'); else if (live && !atk && dist < RULES.reach) h = a('slot4') + b('defuse'); else h = lift } }
    set('hint', this.shopOn ? '' : h, (v) => { E.hint.innerHTML = v })
    const u = eye.use, T = u && (u.k === 'plant' ? RULES.plant : RULES.defuse); set('use', u ? u.k : '', (v) => { E.work.hidden = !v; if (v) { E.work.className = 'work ' + v; E.work.firstChild.textContent = b(v === 'plant' ? 'planting' : 'defusing') } }); if (u) E.work.querySelector('i').style.transform = `scaleX(${Math.min(1, u.t / T)})`
    const seen = eye !== me && eye.alive; set('watch', seen ? eye.id + settings.lang : me.alive ? '' : 'x', (v) => { E.watch.hidden = !v; if (v) E.watch.innerHTML = seen ? `<span>${b('watch')}</span><b>${esc(eye.name)}</b>${mates.filter((p) => p.alive).length > 1 ? `<small>${document.body.classList.contains('touch') ? '' : a('fire')}${b('next')}${document.body.classList.contains('touch') ? '' : '<em></em>' + a('aim') + b('prev')}</small>` : ''}` : '' })
    this._tags(mates, eye, B, cam); if ((this.n = (this.n || 0) + 1) % 3 === 0) this._map(me, eye, state, team, marks)
    if (this.bt > 0 && (this.bt -= dt) <= 0) E.banner.hidden = true
    if (this.shopOn) this.shop.frame(me, state)
  }
  /* 队友头顶的名字，隔墙也看得见 */
  _tags(mates, eye, B, cam) {
    const w = innerWidth, h = innerHeight; mates.forEach((p, i) => {
      const e = this.names[i] ||= this.el.tags.appendChild(Object.assign(document.createElement('div'), { innerHTML: '<b></b><i></i>' })), v = this.v.set(p.pos[0], p.pos[1] + 2.05 - p.crouch * 0.45, p.pos[2]).project(cam), on = p.alive && p !== eye && p.isBot && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05
      if (!on) { if (e.style.display !== 'none') e.style.display = 'none'; return }
      const x = (v.x * 0.5 + 0.5) * w, y = (0.5 - v.y * 0.5) * h, near = Math.hypot(x - w / 2, y - h / 2) < h * 0.22, d = Math.hypot(p.pos[0] - eye.pos[0], p.pos[2] - eye.pos[2])
      e.style.display = ''; e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; e.style.opacity = near ? 0.55 : 0.95
      const k = p.name + (B.id === p.id) + (d < 26); if (e.k !== k) { e.k = k; e.firstChild.innerHTML = (B.id === p.id ? BOMB : '') + (d < 26 ? esc(p.name) : '') }
    })
  }
  /* 小地图：底图画一次，人和炸弹每隔几帧画 */
  _base(layout) {
    if (layout.duel) return this.yard(layout)      // 单挑模式的小地图由 duel-ui.js 画
    const [sx, sz] = layout.size, k = Math.min(2, devicePixelRatio || 1) * 2.1, c = document.createElement('canvas'), g = c.getContext('2d'); this.mk = k; this.sz = [sx, sz]; this.el.map.width = c.width = sx * k; this.el.map.height = c.height = sz * k
    const rect = (r, m = 0) => [(r[0] - m) * k, (sz - r[3] - m) * k, (r[2] - r[0] + m * 2) * k, (r[3] - r[1] + m * 2) * k]
    if (layout.plan) this._plan(g, layout.plan, k, sz)
    else {
      g.fillStyle = 'rgba(12,14,17,.62)'; for (const z of layout.zones) g.fillRect(...rect(z.r, 1)); for (const z of layout.zones) { g.fillStyle = z.in ? '#4b535c' : '#7d8791'; g.fillRect(...rect(z.r)) }
      g.fillStyle = 'rgba(16,18,21,.5)'; for (const q of layout.colliders) if (['cover', 'steel', 'pipe', 'heli', 'wall', 'rock'].includes(q.look) && q.c[2] + q.h[2] - layout.floorAt(q.c[0], q.c[1]) > 0.9 && Number.isFinite(layout.floorAt(q.c[0], q.c[1])) && q.c[2] - q.h[2] < layout.floorAt(q.c[0], q.c[1]) + 1.2) g.fillRect(...rect([q.c[0] - q.h[0], q.c[1] - q.h[1], q.c[0] + q.h[0], q.c[1] + q.h[1]]))
    }
    g.font = `700 ${11 * k}px "Barlow Condensed", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'
    for (const [n, r] of Object.entries(layout.sites)) { g.fillStyle = 'rgba(255,164,84,.42)'; g.fillRect(...rect(r)); g.fillStyle = '#fff3e2'; g.fillText(n, (r[0] + r[2]) / 2 * k, (sz - (r[1] + r[3]) / 2) * k) }
    this.base = c; this.box = layout.sites
  }
  /* 地图自带的轮廓：室外、山洞、屋子、塔，各一种深浅，外面描一圈边 */
  _plan(g, P, k, sz) {
    const poly = (l) => { const q = new Path2D(); l.forEach(([x, y], i) => q[i ? 'lineTo' : 'moveTo'](x * k, (sz - y) * k)); q.closePath(); return q }, rect = (r) => poly([[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]])
    const all = [...P.open.map((l) => [poly(l), '#7d8791']), ...P.cave.map((l) => [poly(l), '#565f69']), ...Object.values(P.rooms || {}).map((r) => [Array.isArray(r[0]) ? poly(r) : rect(r.r || r), '#495159'])], t = P.tower; if (t) all.push([Array.isArray(t[0]) ? poly(t) : rect(t.r || t), '#9aa4ad'])
    g.lineJoin = 'round'; g.lineWidth = k * 2.4; g.strokeStyle = 'rgba(12,14,17,.7)'; for (const [q] of all) g.stroke(q); for (const [q, c] of all) { g.fillStyle = c; g.fill(q) }
  }
  _map(me, eye, state, team, marks) {
    const c = this.el.map, g = c.getContext('2d'), k = this.mk, [sx, sz] = this.sz, X = (p) => (p[0] + sx / 2) * k, Y = (p) => (p[2] + sz / 2) * k, B = state.rd.bomb; g.clearRect(0, 0, c.width, c.height); g.drawImage(this.base, 0, 0)
    // 自己刚才的动静能传多远：圈里的敌人在空地上听得到，隔着墙要近一些。静步时没有圈
    const N = this.noise; if (N?.t > 0 && eye.alive) { const u = Math.min(1, N.t / 0.4), shot = N.far > 34 * 1.3; g.save(); g.beginPath(); g.arc(X(eye.pos), Y(eye.pos), N.far * k * (1 - 0.06 * u), 0, 7); g.globalAlpha = u * (shot ? 0.35 : 0.8); g.lineWidth = k * 0.7; g.strokeStyle = '#fff3e2'; g.setLineDash([k * 2.4, k * 1.8]); g.stroke(); if (!shot) { g.globalAlpha = u * 0.10; g.fillStyle = '#fff3e2'; g.fill() } g.restore() }
    const arrow = (p, col, r) => { g.save(); g.translate(X(p.pos), Y(p.pos)); g.rotate(-p.yaw); g.beginPath(); g.moveTo(0, -r * 1.35); g.lineTo(r * 0.95, r * 0.9); g.lineTo(0, r * 0.4); g.lineTo(-r * 0.95, r * 0.9); g.closePath(); g.fillStyle = col; g.fill(); g.lineWidth = k * 0.5; g.strokeStyle = 'rgba(10,12,15,.85)'; g.stroke(); g.restore() }
    const dot = (p, col, r) => { g.beginPath(); g.arc(X(p), Y(p), r, 0, 7); g.fillStyle = col; g.fill(); g.lineWidth = k * 0.5; g.strokeStyle = 'rgba(10,12,15,.85)'; g.stroke() }
    for (const q of team.seen(2.5)) dot(q.pos, `rgba(255,86,66,${Math.max(0.35, 1 - q.age / 2.5)})`, k * 1.9)
    if (B.st === 'loose' && isAtk(state, me) || B.st === 'live') { g.fillStyle = '#ffb35c'; const r = k * (B.st === 'live' ? 2.2 + Math.sin(performance.now() / 120) * 0.5 : 1.9); g.fillRect(X(B.pos) - r, Y(B.pos) - r * 0.75, r * 2, r * 1.5) }
    for (const q of marks) { g.beginPath(); g.arc(X(q.at), Y(q.at), k * (2.6 + (performance.now() / 260) % 2.2), 0, 7); g.lineWidth = k * 0.8; g.strokeStyle = q.k === 'enemy' ? '#ff6a55' : '#8fd0ff'; g.stroke() }
    for (const p of state.players) if (p.team === me.team && p.alive && p !== eye) { arrow(p, '#8fd0ff', k * 2.1); if (B.id === p.id && B.st === 'held') dot(p.pos, '#ffb35c', k * 0.9) }
    if (eye.alive) arrow(eye, '#ffffff', k * 2.7)
  }

  /* ---------- 一次性的消息 ---------- */
  banner(title, sub, tone = '', t = 3.2) { const e = this.el.banner; e.className = 'banner ' + tone; e.innerHTML = `<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`; e.hidden = false; e.style.animation = 'none'; e.getBoundingClientRect(); e.style.animation = ''; this.bt = t }
  say(name, text) { const e = document.createElement('div'); e.innerHTML = `<b>${esc(name)}</b>${esc(text)}`; this.el.talk.append(e); setTimeout(() => e.classList.add('out'), 4600); setTimeout(() => e.remove(), 5000); while (this.el.talk.children.length > 4) this.el.talk.firstChild.remove() }

  /* ---------- 商店 ---------- */
  get shopOn() { return !!this.shop.on }
  get hot() { return this.shop.hot }
  open(on) { this.shop.open(on) }

  /* ---------- 计分板与结算 ---------- */
  table(state, me) {
    const row = (p) => `<tr class="${p === me ? 'me' : ''}${p.alive || state.phase === 'end' ? '' : ' off'}"><td>${esc(p === me ? s('you') : p.name)}</td><td>${p.team === me.team && state.phase !== 'end' ? gun(p.load[0] || p.load[1]) : ''}</td><td>${p.team === me.team && state.phase !== 'end' ? cash(p.money) : ''}</td><td>${p.kills}</td><td>${p.deaths}</td><td>${p.hits ? Math.round(p.heads / p.hits * 100) : 0}%</td></tr>`
    const T = total(state.rd.first) / 2, log = state.rd.log.map(([t, why], i) => `<i class="${t === me.team ? 'w' : 'l'}${i === T ? ' half' : ''}" title="${why}"></i>`).join('')
    return `<div class="log">${log}</div>` + [me.team, 1 - me.team].map((t) => `<table class="${t === me.team ? 'us' : 'them'}"><tr><th><b>${state.rd.score[t]}</b>${b(t === me.team ? 'us' : 'them')}<small>${state.phase === 'end' ? '' : b(state.rd.atk === t ? 'atk' : 'def')}</small></th><th></th><th>${t === me.team && state.phase !== 'end' ? b('money') : ''}</th><th>${s('k')}</th><th>${s('d')}</th><th>${s('hs')}</th></tr>${state.players.filter((p) => p.team === t).sort((x, y) => y.kills - x.kills || x.deaths - y.deaths).map(row).join('')}</table>`).join('')
  }
}
export { lang }
