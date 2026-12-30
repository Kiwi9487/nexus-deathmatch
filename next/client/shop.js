/* 买枪界面：左边一整面枪，右边是指着的那把的细节，底下是队友。排法参考无畏契约。
 * 只画界面；买、退、替队友买、开口要枪都通过 data-do="shop:…" 交给 bomb.js。 */
import { settings } from '../../src/config.js'
import { ARMOR, PRICE, RULES, nextMin } from '../core/rounds.js'
import { budget, noFuture, suggest } from '../core/economy.js'
import { WEAPONS } from '../core/weapons.js'
import { b, incText, kindText } from './bomb-text.js'
import { s } from './strings.js'

const COLS = [['sidearm'], ['smg', 'shotgun'], ['rifle'], ['sniper', 'heavy']]
const cash = (n) => '$' + n.toLocaleString('en-US').replace(',', '\u00a0')
const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const touchy = () => document.body.classList.contains('touch')

export class Shop {
  /* o：gun(id) 枪的剪影，plate 护甲图标，key(动作) 按键标签 */
  constructor(root, o) {
    root.insertAdjacentHTML('beforeend', '<div id="shop" class="layer" hidden><div class="box"><div class="top"><header></header><div class="plan"></div></div><div class="wall"></div><aside></aside><footer></footer></div><div class="cur" hidden></div></div>')
    this.root = root.querySelector('#shop'); this.o = o; this.c = {}; this.el = { head: this.root.querySelector('header'), plan: this.root.querySelector('.plan'), wall: this.root.querySelector('.wall'), side: this.root.querySelector('aside'), foot: this.root.querySelector('footer'), cur: this.root.querySelector('.cur') }
    this.root.addEventListener('click', (e) => { const x = touchy() && e.target.closest('.wall [data-do]'); if (x) this.hot = x.dataset.do.slice(5) }, true)      // 手机上没有指着的那把：点了哪把就看哪把
  }
  _set(k, v, f) { if (this.c[k] !== v) { this.c[k] = v; f(v) } }
  open(on) { this.on = on; document.body.classList.toggle('shopping', on); this.root.hidden = !on; this.c = {}; if (on) { this.el.cur.hidden = true; this.at = { x: innerWidth / 2, y: innerHeight / 2 }; this.hot = null; this.show = null } }

  frame(me, state) {
    const mates = state.players.filter((p) => p.team === me.team && p !== me), t = Math.ceil(state.phaseT), E = this.el, own = (k) => me.bag.some((x) => x.item === k), lang = settings.lang
    const back = (slot) => me.bag.find((x) => x.slot === slot)?.cost || 0
    this._set('head', [me.money, nextMin(state, me), me.ready, lang].join('|'), () => {
      E.head.innerHTML = `<div class="money"><strong>${cash(me.money)}</strong><small>${b('nextMin', { n: cash(nextMin(state, me)) })}</small></div><div class="time"><span>${b('time')}</span><time></time></div><div class="acts"><button data-do="shop:ready" class="${me.ready ? 'on' : ''}">${this.o.key('ready')}${b(me.ready ? 'readyOn' : 'ready')}</button><button data-do="shop:close">${this.o.key('arms')}${b('close')}</button></div>`; this.c.t = null
    })
    this._set('t', t, (v) => { E.head.querySelector('time').textContent = `0:${String(v).padStart(2, '0')}`; E.head.classList.toggle('late', v <= 5) })
    // 这回合是什么局、为什么、照着买要多少钱；对方有没有钱（按上一回合看到的估计）
    const kind = state.rd.kind?.[me.team] || 'full', foe = state.rd.kind?.[1 - me.team] || 'full', rec = suggest(state, me, kind, { rifle: this.fav, more: true }), sum = rec.reduce((a, k) => a + PRICE[k], 0), last = noFuture(state, me.team); this.rec = rec
    this._set('plan', [kind, foe, rec, budget(state, me), JSON.stringify(me.earn), lang].join('|'), () => {
      const [n, term, tip] = kindText(kind, last, cash(Math.floor(budget(state, me) / 50) * 50)), inc = Object.entries(me.earn || {})
      E.plan.innerHTML = `<b class="k ${kind}">${n}${term ? `<small>${term}</small>` : ''}</b><p>${tip}${inc.length ? `<small>${b('income')} ${inc.map(([k, v]) => `<i>+${cash(v)}</i> ${incText(k)}`).join('<u></u>')}</small>` : ''}</p><span>${b('foeKind')}<b>${kindText(foe)[0]}</b></span><button data-do="shop:auto" class="${rec.length ? '' : 'poor'}">${rec.length ? b('auto') : b('autoNo')}${rec.length ? `<em>${rec.map((k) => WEAPONS[k]?.name || b(k + '_')).join(' + ')} ${cash(sum)}</em>` : ''}</button>`
    })
    this._set('wall', [rec, me.money, me.load, me.armor, me.bag.map((x) => x.item), me.ask, lang].join('|'), () => {
      const card = (id, name, icon, has, price, can) => { const n = own(id); return `<button data-do="shop:${id}" class="${has ? 'on' : ''}${n ? ' new' : ''}${!has && !can ? ' poor' : ''}${me.ask === id ? ' ask' : ''}${rec.includes(id) ? ' rec' : ''}">${icon}<b>${name}</b><span>${has && !n ? b('owned') : price ? cash(price) : b('free')}</span>${n ? `<em>${b(touchy() ? 'sellT' : 'sell')}</em>` : me.ask === id ? `<em>${b('asked')}</em>` : rec.includes(id) ? `<em>${b('rec')}</em>` : ''}</button>` }
      const guns = (cls) => `<h3>${s(cls)}</h3>${Object.keys(WEAPONS).filter((g) => WEAPONS[g].cls === cls && g in PRICE).sort((x, y) => PRICE[x] - PRICE[y]).map((g) => { const k = WEAPONS[g].slot; return card(g, WEAPONS[g].name, this.o.gun(g), me.load[k] === g, PRICE[g], me.money + back(k) >= PRICE[g]) }).join('')}`
      const armor = ['light', 'heavy'].map((k) => card(k, b(k + '_'), `<i class="plate">${this.o.plate[k]}</i>`, me.armor >= ARMOR[k] && (k === 'heavy' || me.armor < ARMOR.heavy), PRICE[k], me.money + back(undefined) >= PRICE[k])).join('')
      E.wall.innerHTML = COLS.map((c, i) => `<section class="c${i}">${c.map(guns).join('')}</section>`).join('') + `<section class="c4"><h3>${b('armor')}</h3>${armor}</section>`; this._hot(true)
    })
    this._set('mates', [mates.map((p) => [p.money, p.load, p.armor, p.ask, p.ask && me.money >= PRICE[p.ask]]), lang].join('|'), () => {
      E.foot.innerHTML = mates.map((p) => `<div class="mate${p.ask ? ' wants' : ''}"><b>${esc(p.name)}</b><small>${cash(p.money)}</small><p>${this.o.gun(p.load[0] || p.load[1] || 'k9')}<i class="plate${p.armor ? '' : ' no'}">${this.o.plate[p.armor > ARMOR.light ? 'heavy' : 'light']}</i></p>${p.ask ? `<button data-do="shop:give.${p.id}.${p.ask}" class="${me.money >= PRICE[p.ask] ? '' : 'poor'}">${b('buyFor', { n: WEAPONS[p.ask]?.name || b(p.ask) })}<span>${cash(PRICE[p.ask])}</span></button>` : ''}</div>`).join('') + `<p class="help">${touchy() ? b('shopTipT') : `<span><kbd>${b('rmb')}</kbd>${b('refund')}</span><span>${this.o.key('use')}${b('askTip')}</span>`}</p>`
    })
    this._detail(me)
  }
  /* 右边：指着哪把就看哪把；没指着就看手里的主武器 */
  _detail(me) {
    const id = this.hot && (WEAPONS[this.hot] || this.hot in ARMOR) ? this.hot : this.show || me.load[0] || me.load[1] || 'nx4'; this.show = id
    this._set('side', id + settings.lang, () => {
      const w = WEAPONS[id], E = this.el.side; if (!w) { E.innerHTML = `<i class="plate big">${this.o.plate[id]}</i><h2>${b(id)}</h2><small>${cash(PRICE[id])}</small><p>${b('armorTip', { n: ARMOR[id] })}</p>`; return }
      const bar = (name, v, max, txt) => `<li><span>${name}</span><b>${txt}</b><i style="--v:${Math.round(Math.min(1, v / max) * 100)}%"></i></li>`, st = s('st'), mul = w.pellets > 1 ? `<small>×${w.pellets}</small>` : ''
      E.innerHTML = `${this.o.gun(id)}<h2>${w.name}</h2><small>${s(w.cls)}<em>${PRICE[id] ? cash(PRICE[id]) : b('free')}</em></small>
        <ul>${bar(b('rate'), 1 / w.interval, 16, (1 / w.interval).toFixed(1))}${bar(b('magSize'), w.mag, 60, w.mag)}${bar(b('speed'), w.speed - 4, 2, w.speed.toFixed(1))}</ul>
        <table><tr><th>${b('range')}</th><th>${b('zHead')}</th><th>${b('zBody')}</th><th>${b('zLegs')}</th></tr>${w.dmg.map((d, i) => `<tr><td>${d[0]}${w.dmg[i + 1] ? '–' + w.dmg[i + 1][0] : '+'} m</td><td>${d[1]}${mul}</td><td>${d[2]}</td><td>${d[3]}</td></tr>`).join('')}</table>${w.alt ? `<p>${s('gun')[id]}</p>` : ''}`; void st
    })
  }
  /* 鼠标还锁着：画一个自己的光标 */
  point(dx, dy) { if (!(dx || dy)) return; const c = this.at, e = this.el.cur; c.x = Math.max(4, Math.min(innerWidth - 4, c.x + dx)); c.y = Math.max(4, Math.min(innerHeight - 4, c.y + dy)); e.hidden = false; e.style.transform = `translate(${c.x}px, ${c.y}px)`; this._hot() }
  _hot(again) {
    if (this.el.cur.hidden) return; const e = this.at && document.elementFromPoint(this.at.x, this.at.y)?.closest('#shop [data-do]'), was = this.hot
    this.root.querySelectorAll('.hot').forEach((x) => x !== e && x.classList.remove('hot')); e?.classList.add('hot'); this.hot = e?.dataset.do.slice(5) || null; if (this.hot !== was && this.hot && !again) this.o.tick?.()
  }
}
