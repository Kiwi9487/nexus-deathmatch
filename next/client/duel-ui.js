/* 单挑模式的界面：比分和双方血量、倒数、这回合的枪、占领区的标记和进度、计分板。
 * 装在 BombUI 上面用：名牌、横幅、小地图的人和箭头都用它的。 */
import './duel.css'
import * as THREE from 'three'
import { settings } from '../../src/config.js'
import { BODY } from '../core/constants.js'
import { DUEL } from '../core/duel.js'
import { WEAPONS } from '../core/weapons.js'
import { imageUrl } from './assets.js'
import { b } from './bomb-text.js'
import { d } from './duel-text.js'
import { s } from './strings.js'

const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const gun = (id) => `<img class="gi" src="${imageUrl(`gun/${id}.webp`)}" alt="${WEAPONS[id].name}" draggable="false">`
const RING = 2 * Math.PI * 14

export class DuelUI {
  constructor(ui) {
    this.ui = ui; ui.yard = (l) => this.base(l); const R = ui.el.r5; R.insertAdjacentHTML('beforeend', `<div class="deal" hidden></div><div class="cd"></div><div class="cap" hidden><span></span><div><i></i></div></div>
      <div class="spot" hidden><svg viewBox="0 0 34 34" aria-hidden="true"><circle class="bg" cx="17" cy="17" r="14"/><circle class="rail" cx="17" cy="17" r="14"/><circle class="ring" cx="17" cy="17" r="14" stroke-dasharray="${RING}" stroke-dashoffset="${RING}"/><path fill="currentColor" d="M12.4 9.4h1.7v15.2h-1.7zM14.8 10h8l-2.4 3.4 2.4 3.4h-8z"/></svg><b></b></div>`)
    const q = (x) => R.querySelector(x); this.el = { deal: q('.deal'), cd: q('.cd'), cap: q('.cap'), spot: q('.spot') }; this.v = new THREE.Vector3(); this.c = {}
  }
  _set(k, v, f) { if (this.c[k] !== v) { this.c[k] = v; f(v) } }
  clear() { this.c = {}; this.el.deal.hidden = this.el.cap.hidden = this.el.spot.hidden = true; this.el.cd.textContent = '' }

  frame(me, eye, state, team, cam, dt, marks) {
    const U = this.ui, E = U.el, rd = state.rd, set = this._set.bind(this), us = state.players.filter((p) => p.team === me.team), foes = state.players.filter((p) => p.team !== me.team), z = rd.zone, buy = state.phase === 'buy', lang = settings.lang
    // 对手的血量只有倒没倒下，时间到要比血量时才亮出来，和看不见的信息保持一致
    const shown = state.phase === 'after' && rd.why === 'hp', hp = (p) => Math.ceil(p.alive ? p.hp / BODY.hp * 100 : 0), pips = (l, own) => l.map((p) => `<i class="${p.alive ? '' : 'off'}${p === me ? ' me' : ''}"><u style="--w:${own || shown ? hp(p) : p.alive ? 100 : 0}%"></u></i>`).join('')
    set('us', us.map(hp).join() + lang, () => { E.us.className = 'pips us' + (us.length < 2 ? ' solo' : ''); E.us.innerHTML = pips(us, true) }); set('them', foes.map((p) => (shown ? hp(p) : p.alive)).join(), () => { E.them.className = 'pips them' + (foes.length < 2 ? ' solo' : ''); E.them.innerHTML = pips(foes) })
    set('a', rd.score[me.team], (v) => { E.a.textContent = v }); set('z', rd.score[1 - me.team], (v) => { E.z.textContent = v })
    const t = Math.ceil(buy ? state.phaseT : z ? z.t : state.timeLeft), last = rd.score.some((n) => n === rd.first - 1)
    set('clk', [t, state.phase, !!z, rd.n, last, lang].join(), () => { E.clock.className = 'clock' + (buy ? ' buy' : z ? ' zone' : t <= 10 ? ' late' : ''); E.clock.firstChild.textContent = `${t / 60 | 0}:${String(t % 60).padStart(2, '0')}`; E.clock.lastChild.textContent = buy ? d('ready') : z ? d('ot') : b('round', { n: rd.n }) + (last ? ' · ' + d('point') : '') })
    // 开打前：枪和最后三秒倒数
    set('deal', buy && rd.n ? rd.n + rd.load.join() + lang : '', (v) => { this.el.deal.hidden = !v; if (v) this.el.deal.innerHTML = `<p>${rd.load[0] ? d('deal') : d('deal') + ' · ' + d('pistols')}</p><div>${rd.load.filter(Boolean).map((g) => `<figure>${gun(g)}<b>${WEAPONS[g].name}</b><small>${s(WEAPONS[g].cls)}</small></figure>`).join('')}</div>` })
    set('cd', buy && t <= 3 && t > 0 ? t : '', (v) => { const e = this.el.cd; e.textContent = v; e.classList.remove('pop'); if (v) { e.getBoundingClientRect(); e.classList.add('pop') } })
    // 占领区
    const on = z && state.phase === 'live', who = !on ? '' : z.by === 'both' ? 'both' : z.k > 0 && z.team !== null ? (z.team === me.team ? 'us' : 'them') : ''
    set('cap', who + lang, () => { this.el.cap.hidden = !who; this.el.cap.className = 'cap ' + (who === 'both' ? (z.team === me.team ? 'us' : 'them') : who); if (who && U.bt > 0) { U.bt = 0; E.banner.hidden = true } if (who) this.el.cap.firstChild.textContent = d(who === 'us' ? 'taking' : who === 'them' ? 'losing' : 'both') }); if (who) this.el.cap.querySelector('i').style.transform = `scaleX(${Math.min(1, z.k / DUEL.hold)})`
    this._spot(on, z, who, eye, cam)
    const near = me.alive && !buy && me.near && rd.drops.find((g) => g.uid === me.near); set('hint', near ? near.gun + lang : '', () => { E.hint.innerHTML = near ? U.key('use') + b('grab', { n: WEAPONS[near.gun].name }) : '' }); set('lift', !!near, (v) => document.body.classList.toggle('lift', v))
    const seen = eye !== me && eye.alive; set('watch', seen ? eye.id + lang : me.alive ? '' : 'x', () => { E.watch.hidden = !seen; if (seen) E.watch.innerHTML = `<span>${b('watch')}</span><b>${esc(eye.name)}</b>` })
    U._tags(us, eye, rd.bomb, cam); if ((this.n = (this.n || 0) + 1) % 3 === 0) { U._map(me, eye, state, team, marks); if (on) this._mark(U, z, who) }
    if (U.bt > 0 && (U.bt -= dt) <= 0) E.banner.hidden = true
  }
  /* 场景里的标记：看不见时贴着屏幕边；人在里面就收起来，看上面的进度条 */
  _spot(on, z, who, eye, cam) {
    const e = this.el.spot; let hide = !on; if (on) { const x = eye.pos[0] - z.pos[0], y = eye.pos[2] - z.pos[2]; hide = eye.alive && Math.max(Math.abs(x), Math.abs(y)) < z.half }
    if (e.hidden !== hide) e.hidden = hide; if (hide) return
    const w = innerWidth, h = innerHeight, v = this.v.set(z.pos[0], z.pos[1] + 2.1, z.pos[2]).project(cam); let x = v.x, y = v.y; if (v.z > 1) { x = -x; y = -1 } const m = Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.7, 1); x /= m; y /= m; if (m > 1 && x > 0.6 && document.body.classList.contains('touch')) y = 0.42      // 手机右边全是按钮，标记停在暂停键下面的空位
    const k = +getComputedStyle(document.documentElement).getPropertyValue('--hud') || 1; e.style.transform = `translate(${((x * 0.5 + 0.5) * w / k).toFixed(1)}px, ${((0.5 - y * 0.5) * h / k).toFixed(1)}px)`
    this._set('sc', who, (c) => { e.className = 'spot ' + c }); this._set('sk', Math.round(z.k / DUEL.hold * 40), (n) => { e.querySelector('.ring').style.strokeDashoffset = RING * (1 - n / 40) })
    this._set('sd', Math.round(Math.hypot(eye.pos[0] - z.pos[0], eye.pos[2] - z.pos[2])) + settings.lang, () => { e.lastChild.textContent = `${d('capture')} ${Math.round(Math.hypot(eye.pos[0] - z.pos[0], eye.pos[2] - z.pos[2]))} m` })
  }
  _mark(U, z, who) { const g = U.el.map.getContext('2d'), k = U.mk, [sx, sz] = U.sz, r = z.half * k; g.save(); g.globalAlpha = 0.55 + 0.35 * Math.sin(performance.now() / 180); g.lineWidth = k * 0.35; g.strokeStyle = who === 'us' ? '#8fd0ff' : who === 'them' ? '#ff6a55' : '#ffb35c'; g.strokeRect((z.pos[0] + sx / 2) * k - r, (z.pos[2] + sz / 2) * k - r, r * 2, r * 2); g.restore() }

  /* 小地图的底图：地面、矮掩体、高墙各一种深浅，直接由碰撞盒画出来 */
  base(layout) {
    const U = this.ui, [sx, sz] = layout.size, k = Math.min(2, devicePixelRatio || 1) * 7, c = document.createElement('canvas'), g = c.getContext('2d'); U.mk = k; U.sz = [sx, sz]; U.el.map.width = c.width = sx * k; U.el.map.height = c.height = sz * k; U.base = c
    g.fillStyle = 'rgba(60, 68, 77, .82)'; g.beginPath(); g.roundRect(0, 0, c.width, c.height, k * 0.5); g.fill()
    const [zx, zy, r] = layout.duel.zone; g.fillStyle = 'rgba(255, 179, 92, .2)'; g.fillRect((zx - r) * k, (sz - zy - r) * k, r * 2 * k, r * 2 * k)
    for (const q of [...layout.colliders].sort((a, b) => a.c[2] + a.h[2] - b.c[2] - b.h[2])) {
      const top = q.c[2] + q.h[2], low = q.c[2] - q.h[2]; if (top < 0.35 || low > 1.6 || q.h[0] > 14 || Math.min(q.h[0], q.h[1]) < 0.1) continue
      g.save(); g.translate(q.c[0] * k, (sz - q.c[1]) * k); g.rotate(-q.yaw); g.fillStyle = top > 1.8 ? 'rgba(205, 212, 219, .95)' : top > 0.78 ? 'rgba(146, 156, 166, .9)' : 'rgba(96, 106, 116, .9)'; g.fillRect(-q.h[0] * k, -q.h[1] * k, q.h[0] * 2 * k, q.h[1] * 2 * k); g.restore()
    }
  }

  table(state, me) {
    const end = state.phase === 'end', pct = (a, n) => (n ? Math.round(a / n * 100) : 0) + '%', row = (p) => `<tr class="${p === me ? 'me' : ''}${p.alive || end ? '' : ' off'}"><td>${esc(p === me ? s('you') : p.name)}</td><td>${p.kills}</td><td>${p.deaths}</td><td>${pct(p.heads, p.hits)}</td><td>${pct(p.hits, p.shots)}</td></tr>`
    return `<div class="log">${state.rd.log.map(([t]) => `<i class="${t === me.team ? 'w' : 'l'}"></i>`).join('')}</div>` + [me.team, 1 - me.team].map((t) => `<table class="${t === me.team ? 'us' : 'them'}"><tr><th><b>${state.rd.score[t]}</b>${b(t === me.team ? 'us' : 'them')}</th><th>${s('k')}</th><th>${s('d')}</th><th>${s('hs')}</th><th>${s('acc')}</th></tr>${state.players.filter((p) => p.team === t).sort((x, y) => y.kills - x.kills || x.deaths - y.deaths).map(row).join('')}</table>`).join('')
  }
}
